import test, { mock } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createTestContext } from "./testHelper.js";
import { env } from "../src/config/env.js";
import { Student } from "../src/models/Student.js";
import { GithubAccount } from "../src/models/GithubAccount.js";
import { Staff } from "../src/models/Staff.js";
import { Setting } from "../src/models/Setting.js";
import { AuditLog } from "../src/models/AuditLog.js";
import { OAuthState } from "../src/models/OAuthState.js";
import { authService } from "../src/modules/auth/auth.service.js";

function extractCookieMap(headers) {
  const map = {};
  const setCookies = typeof headers.getSetCookie === "function"
    ? headers.getSetCookie()
    : (headers.get("set-cookie") ? [headers.get("set-cookie")] : []);

  for (const raw of setCookies) {
    const first = raw.split(";")[0];
    const eq = first.indexOf("=");
    if (eq > 0) {
      map[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
    }
  }
  return map;
}

function serializeCookies(cookieMap) {
  return Object.entries(cookieMap)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

test("Self-Registration OAuth, Unified Login Role Redirect, Admin Analytics & Security Guards", async (t) => {
  const { baseUrl, teardown } = await createTestContext();

  const stamp = Date.now().toString().slice(-6);
  const createdStudentIds = [];
  const createdStaffIds = [];
  const createdGithubAccountIds = [];
  const createdAuditIds = [];
  let originalRequireApprovalSetting = null;

  const studentRoll = `24341T${stamp.slice(0, 4)}`;
  const studentEmail = `test.${stamp}@gmrit.edu.in`;
  const studentPassword = `CampusPass#${stamp}`;
  const studentGithubId = `99${stamp}1`;
  const studentGithubUser = `gh_test_${stamp}_a`;

  const pendingRoll = `24341P${stamp.slice(0, 4)}`;
  const pendingEmail = `pending.${stamp}@gmrit.edu.in`;
  const pendingGithubId = `99${stamp}2`;
  const pendingGithubUser = `gh_test_${stamp}_b`;

  const adminUsername = `test_admin_${stamp}`;
  const adminPassword = `AdminPass#${stamp}`;

  t.before(async () => {
    const existingSetting = await Setting.findOne({ key: "require_approval" }).lean();
    originalRequireApprovalSetting = existingSetting ? existingSetting.value : null;

    const hashedAdmin = await bcrypt.hash(adminPassword, 10);
    const staff = await Staff.create({
      username: adminUsername,
      name: "Test Admin Coordinator",
      email: `admin.${stamp}@gmrit.edu.in`,
      password: hashedAdmin,
      role: "admin",
      isActive: true,
    });
    createdStaffIds.push(staff._id);
  });

  t.after(async () => {
    if (originalRequireApprovalSetting === null) {
      await Setting.deleteOne({ key: "require_approval" });
    } else {
      await Setting.findOneAndUpdate(
        { key: "require_approval" },
        { value: originalRequireApprovalSetting }
      );
    }
    if (createdGithubAccountIds.length > 0) {
      await GithubAccount.deleteMany({ _id: { $in: createdGithubAccountIds } });
    }
    await GithubAccount.deleteMany({
      $or: [
        { githubId: { $in: [studentGithubId, pendingGithubId] } },
        ...(createdStudentIds.length > 0 ? [{ studentId: { $in: createdStudentIds } }] : []),
      ],
    });
    await Student.deleteMany({
      $or: [
        { rollNumber: { $in: [studentRoll, pendingRoll] } },
        { githubId: { $in: [studentGithubId, pendingGithubId] } },
        ...(createdStudentIds.length > 0 ? [{ _id: { $in: createdStudentIds } }] : []),
      ],
    });
    if (createdStaffIds.length > 0) {
      await Staff.deleteMany({ _id: { $in: createdStaffIds } });
    }
    if (createdAuditIds.length > 0) {
      await AuditLog.deleteMany({ _id: { $in: createdAuditIds } });
    }
    await OAuthState.deleteMany({
      typedUsername: { $in: [studentGithubUser, `oauth-${stamp}`, `other-${stamp}`, ""] },
    });
    mock.restoreAll();
    await teardown();
  });

  await t.test("GET /api/auth/config exposes allowed domains and registration metadata", async () => {
    const res = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    const cfg = body.data || body;
    assert.ok(Array.isArray(cfg.allowedEmailDomains));
    assert.ok(cfg.allowedEmailDomains.length >= 1);
    assert.equal(typeof cfg.requireApproval, "boolean");
  });

  await t.test("GET /api/auth/github/start handles placeholder credentials without redirecting to github.com 404", async () => {
    const res = await fetch(`${baseUrl}/api/auth/github/start?intent=register&delivery=redirect`, {
      redirect: "manual",
    });
    assert.equal(res.status, 302);
    const loc = res.headers.get("location") || "";
    if (!env.GITHUB_CLIENT_ID || env.GITHUB_CLIENT_ID.startsWith("placeholder_")) {
      assert.ok(loc.includes("/register?step=github&oauthError=github_oauth_unconfigured"));
    } else {
      assert.ok(loc.startsWith("https://github.com/login/oauth/authorize"));
    }

    // Popup mode returns CSP-nonced HTML postMessage when unconfigured
    const popRes = await fetch(`${baseUrl}/api/auth/github/start?intent=register&delivery=popup`, {
      redirect: "manual",
    });
    if (!env.GITHUB_CLIENT_ID || env.GITHUB_CLIENT_ID.startsWith("placeholder_")) {
      assert.equal(popRes.status, 200);
      const html = await popRes.text();
      assert.ok(html.includes("GITHUB_OAUTH_ERROR") && html.includes("OAUTH_UNCONFIGURED"));
    }
  });

  await t.test("OAuth callback rejects tampered CSRF state", async () => {
    const res = await fetch(`${baseUrl}/api/auth/github/callback?code=fake&state=tampered.state`, {
      redirect: "manual",
    });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes("GITHUB_OAUTH_ERROR") && html.includes("STATE_INVALID_OR_REPLAYED"));
  });

  await t.test("POST /api/auth/register blocks spoofed registration without OAuth github_reg_session cookie", async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Spoof Student",
        rollNo: studentRoll,
        email: studentEmail,
        department: "CSE",
        batch: "2024-2028",
        password: studentPassword,
        confirmPassword: studentPassword,
        githubUsername: "torvalds",
        consentAccepted: true,
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, "GITHUB_NOT_VERIFIED");
  });

  const regToken = jwt.sign(
    {
      purpose: "github_self_register",
      githubId: studentGithubId,
      githubUsername: studentGithubUser,
      displayName: "Test Verified Student",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      profileUrl: `https://github.com/${studentGithubUser}`,
      publicRepos: 4,
      followers: 2,
      verifiedAt: new Date().toISOString(),
    },
    env.JWT_SECRET,
    { expiresIn: "30m" }
  );

  await t.test("POST /api/auth/register validates college domain, password match, and consent", async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `github_reg_session=${regToken}`,
      },
      body: JSON.stringify({
        fullName: "Invalid Domain Student",
        rollNo: studentRoll,
        email: `bad.${stamp}@gmail.com`,
        department: "CSE",
        batch: "2024-2028",
        password: studentPassword,
        confirmPassword: studentPassword,
        consentAccepted: true,
      }),
    });
    assert.equal(res.status, 422);
    const body = await res.json();
    assert.ok(body.errors?.email || body.fieldErrors?.email);
  });

  let studentAccessToken = "";
  let studentRefreshCookies = "";
  let studentId = "";

  await t.test("POST /api/auth/register creates verified student and blocks duplicate GitHub ID", async () => {
    await Setting.findOneAndUpdate(
      { key: "require_approval" },
      { value: false },
      { upsert: true }
    );

    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `github_reg_session=${regToken}`,
      },
      body: JSON.stringify({
        fullName: "Self Registered Student",
        rollNo: studentRoll,
        email: studentEmail,
        department: "CSE",
        batch: "2024-2028",
        password: studentPassword,
        confirmPassword: studentPassword,
        consentAccepted: true,
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.student.rollNo, studentRoll);
    assert.equal(body.student.githubVerified, true);
    assert.equal(body.student.status, "active");
    assert.equal(body.redirectTo, "/student/home");

    studentId = body.student.id;
    createdStudentIds.push(studentId);
    studentAccessToken = body.data?.token || body.token;
    const cookies = extractCookieMap(res.headers);
    assert.ok(cookies.token);
    assert.ok(cookies.refreshToken);
    studentRefreshCookies = serializeCookies({ token: cookies.token, refreshToken: cookies.refreshToken });

    // Attempting to reuse same GitHub account must return 409 GITHUB_ALREADY_LINKED
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `github_reg_session=${regToken}`,
      },
      body: JSON.stringify({
        fullName: "Second Student Same GitHub",
        rollNo: `24341Z${stamp.slice(0, 4)}`,
        email: `second.${stamp}@gmrit.edu.in`,
        department: "CSE",
        batch: "2024-2028",
        password: studentPassword,
        confirmPassword: studentPassword,
        consentAccepted: true,
      }),
    });
    assert.equal(dupRes.status, 409);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.code, "GITHUB_ALREADY_LINKED");
  });

  await t.test("Unified POST /api/auth/login ignores wrong portalHint and routes by DB role", async () => {
    // Student enters credentials with portalHint: "staff"
    const studentLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: studentRoll,
        password: studentPassword,
        portalHint: "staff",
      }),
    });
    assert.equal(studentLogin.status, 200);
    const sBody = await studentLogin.json();
    assert.equal(sBody.role, "student");
    assert.equal(sBody.redirectTo, "/student/home");
    assert.equal(sBody.portalMismatch, true);

    // Admin enters credentials with portalHint: "student"
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: adminUsername,
        password: adminPassword,
        portalHint: "student",
      }),
    });
    assert.equal(adminLogin.status, 200);
    const aBody = await adminLogin.json();
    assert.equal(aBody.role, "admin");
    assert.equal(aBody.redirectTo, "/admin/dashboard");
    assert.equal(aBody.portalMismatch, true);
  });

  await t.test("Role & ownership guards: student gets 403 on /admin/* and other students, 200 on /me/*, visible to Admin", async () => {
    const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: adminUsername,
        password: adminPassword,
      }),
    });
    const adminBody = await adminRes.json();
    const adminToken = adminBody.data?.token || adminBody.token;

    // Student blocked from admin endpoints
    const forbiddenAdmin = await fetch(`${baseUrl}/api/admin/students`, {
      headers: { Authorization: `Bearer ${studentAccessToken}` },
    });
    assert.equal(forbiddenAdmin.status, 403);

    // Student blocked from admin settings
    const forbiddenSettings = await fetch(`${baseUrl}/api/admin/settings`, {
      headers: { Authorization: `Bearer ${studentAccessToken}` },
    });
    assert.equal(forbiddenSettings.status, 403);

    // Student blocked from another student's profile
    const otherStudent = await Student.findOne({ _id: { $ne: studentId }, deletedAt: null }).select("_id").lean();
    if (otherStudent) {
      const forbiddenOther = await fetch(`${baseUrl}/api/students/${otherStudent._id}`, {
        headers: { Authorization: `Bearer ${studentAccessToken}` },
      });
      assert.equal(forbiddenOther.status, 403);
    }

    // Student allowed on /api/me/dashboard and /api/me/achievements
    const meDash = await fetch(`${baseUrl}/api/me/dashboard`, {
      headers: { Authorization: `Bearer ${studentAccessToken}` },
    });
    assert.equal(meDash.status, 200);
    const meBody = await meDash.json();
    assert.equal(meBody.success, true);

    const meAch = await fetch(`${baseUrl}/api/me/achievements`, {
      headers: { Authorization: `Bearer ${studentAccessToken}` },
    });
    assert.equal(meAch.status, 200);

    // Admin sees newly self-registered student immediately in admin analytics/directory
    const adminStudents = await fetch(`${baseUrl}/api/admin/students?search=${encodeURIComponent(studentRoll)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminStudents.status, 200);
    const listBody = await adminStudents.json();
    const rows = listBody.data?.students || listBody.students || [];
    assert.ok(rows.some((s) => s.rollNumber === studentRoll || s.rollNo === studentRoll));
  });

  await t.test("Pending approval flow + Admin approve + Password reset + Refresh + Logout everywhere", async () => {
    await Setting.findOneAndUpdate(
      { key: "require_approval" },
      { value: true },
      { upsert: true }
    );

    const pendingRegToken = jwt.sign(
      {
        purpose: "github_self_register",
        githubId: pendingGithubId,
        githubUsername: pendingGithubUser,
        displayName: "Pending Student",
        avatarUrl: "",
        profileUrl: `https://github.com/${pendingGithubUser}`,
        publicRepos: 1,
        followers: 0,
        verifiedAt: new Date().toISOString(),
      },
      env.JWT_SECRET,
      { expiresIn: "30m" }
    );

    const pRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `github_reg_session=${pendingRegToken}`,
      },
      body: JSON.stringify({
        fullName: "Pending Approval Student",
        rollNo: pendingRoll,
        email: pendingEmail,
        department: "CSE",
        batch: "2024-2028",
        password: studentPassword,
        confirmPassword: studentPassword,
        consentAccepted: true,
      }),
    });
    assert.equal(pRes.status, 201);
    const pBody = await pRes.json();
    assert.equal(pBody.pendingApproval, true);
    assert.equal(pBody.student.status, "pending");
    createdStudentIds.push(pBody.student.id);

    // Admin approves pending student
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: adminUsername, password: adminPassword }),
    });
    const adminLoginJson = await adminLogin.json();
    const adminToken = adminLoginJson.data?.token || adminLoginJson.token;

    const approveRes = await fetch(`${baseUrl}/api/admin/students/${pBody.student.id}/approve`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(approveRes.status, 200);
    const approvedStudent = await Student.findById(pBody.student.id).lean();
    assert.equal(approvedStudent.status, "active");

    // Refresh token rotation / renewal
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { Cookie: studentRefreshCookies },
    });
    assert.equal(refreshRes.status, 200);
    const refreshBody = await refreshRes.json();
    assert.ok(refreshBody.data?.token || refreshBody.token);

    // Wait briefly for fire-and-forget direct sync to settle cleanly before teardown disconnects Mongo
    await new Promise((r) => setTimeout(r, 400));

    // Forgot & reset password
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: studentEmail }),
    });
    assert.equal(forgotRes.status, 200);
    const forgotBody = await forgotRes.json();
    const devResetUrl = forgotBody.data?.devResetUrl || forgotBody.devResetUrl;
    assert.ok(devResetUrl);
    const resetToken = new URL(devResetUrl).searchParams.get("token");
    assert.ok(resetToken);

    const nextPass = `NewPass#${stamp}X`;
    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: resetToken,
        password: nextPass,
        confirmPassword: nextPass,
      }),
    });
    assert.equal(resetRes.status, 200);

    // Sign in with new password and invoke logout-all
    const reLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: studentRoll, password: nextPass }),
    });
    assert.equal(reLoginRes.status, 200);
    const reLoginJson = await reLoginRes.json();
    const newBearer = reLoginJson.data?.token || reLoginJson.token;

    const logoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: "POST",
      headers: { Authorization: `Bearer ${newBearer}` },
    });
    assert.equal(logoutAllRes.status, 200);

    // Old bearer with stale tokenVersion must now be rejected (401)
    const staleRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${newBearer}` },
    });
    assert.equal(staleRes.status, 401);
  });

  await t.test("E2E Checklist: /api/github/check, USERNAME_MISMATCH, Replay, ACCESS_DENIED, Tampered Token, ALREADY_LINKED, Login OAuth & Disconnect", async () => {
    const oauthHandle = `oauth-${stamp}`;
    const otherHandle = `other-${stamp}`;
    const oauthGithubId = `88${stamp}9`;
    const oauthRoll = `24341O${stamp.slice(0, 4)}`;
    const oauthEmail = `oauth.${stamp}@gmrit.edu.in`;

    let currentMockLogin = oauthHandle;
    let currentMockId = oauthGithubId;

    const postMock = mock.method(axios, "post", async (url) => {
      if (String(url).includes("github.com/login/oauth/access_token")) {
        return {
          data: {
            access_token: `gho_test_${stamp}`,
            token_type: "bearer",
            scope: "read:user user:email",
          },
        };
      }
      throw new Error(`Unexpected axios.post URL in test: ${url}`);
    });

    const getMock = mock.method(axios, "get", async (url) => {
      const sUrl = String(url);
      if (sUrl.includes(`api.github.com/users/${encodeURIComponent(oauthHandle)}`)) {
        return {
          data: {
            id: Number(oauthGithubId),
            login: oauthHandle,
            name: "OAuth Verified Student",
            avatar_url: "https://avatars.githubusercontent.com/u/10?v=4",
            public_repos: 7,
            followers: 3,
            created_at: "2022-01-15T10:00:00Z",
            bio: "Testing OAuth check",
          },
        };
      }
      if (sUrl === "https://api.github.com/user") {
        return {
          data: {
            id: Number(currentMockId),
            login: currentMockLogin,
            name: "OAuth Student User",
            avatar_url: "https://avatars.githubusercontent.com/u/10?v=4",
            html_url: `https://github.com/${currentMockLogin}`,
            email: null, // private email scenario: must fall back cleanly
            public_repos: 7,
            followers: 3,
            created_at: "2022-01-15T10:00:00Z",
            bio: "Bio",
          },
        };
      }
      if (sUrl === "https://api.github.com/user/emails") {
        // Simulated private emails returning 403/empty: must still succeed cleanly!
        const err = new Error("Forbidden");
        err.response = { status: 403 };
        throw err;
      }
      throw new Error(`Unexpected axios.get URL in test: ${url}`);
    });

    try {
      await Setting.findOneAndUpdate({ key: "require_approval" }, { value: false }, { upsert: true });

      // 1. GET /api/github/check strips '@', URL prefix, spaces & returns exists=true, alreadyLinked=false
      const checkRes = await fetch(
        `${baseUrl}/api/github/check?username=${encodeURIComponent(`https://github.com/@${oauthHandle} `)}`
      );
      assert.equal(checkRes.status, 200);
      const checkBody = await checkRes.json();
      assert.equal(checkBody.data.exists, true);
      assert.equal(checkBody.data.alreadyLinked, false);
      assert.equal(checkBody.data.login, oauthHandle);

      // 2. Typed handle differs from GitHub account -> USERNAME_MISMATCH
      const mismatchStart = await authService.getGithubAuthorizeUrl({
        intent: "register",
        username: oauthHandle,
        delivery: "popup",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      assert.ok(mismatchStart.url.includes("allow_signup=false"));
      currentMockLogin = otherHandle;
      const mismatchCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_mismatch&state=${encodeURIComponent(mismatchStart.state)}`
      );
      assert.equal(mismatchCb.status, 200);
      const mismatchHtml = await mismatchCb.text();
      assert.ok(mismatchHtml.includes("USERNAME_MISMATCH"));
      assert.ok(mismatchHtml.includes(otherHandle));
      assert.ok(mismatchHtml.includes(oauthHandle));

      // 3. Replay callback with the exact same state -> rejected (STATE_INVALID_OR_REPLAYED)
      const replayCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_mismatch&state=${encodeURIComponent(mismatchStart.state)}`
      );
      assert.equal(replayCb.status, 200);
      const replayHtml = await replayCb.text();
      assert.ok(replayHtml.includes("STATE_INVALID_OR_REPLAYED"));

      // 4. Denied access on GitHub -> ACCESS_DENIED
      const deniedStart = await authService.getGithubAuthorizeUrl({
        intent: "register",
        delivery: "popup",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      const deniedCb = await fetch(
        `${baseUrl}/api/auth/github/callback?error=access_denied&state=${encodeURIComponent(deniedStart.state)}`
      );
      assert.equal(deniedCb.status, 200);
      const deniedHtml = await deniedCb.text();
      assert.ok(deniedHtml.includes("ACCESS_DENIED"));

      // 5. Login intent for UNLINKED account -> GITHUB_VERIFIED preloaded for registration
      currentMockLogin = oauthHandle;
      currentMockId = oauthGithubId;
      const loginUnlinkedStart = await authService.getGithubAuthorizeUrl({
        intent: "login",
        delivery: "popup",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      const loginUnlinkedCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_unlinked&state=${encodeURIComponent(loginUnlinkedStart.state)}`
      );
      assert.equal(loginUnlinkedCb.status, 200);
      const loginUnlinkedHtml = await loginUnlinkedCb.text();
      assert.ok(loginUnlinkedHtml.includes("GITHUB_VERIFIED"));
      assert.ok(loginUnlinkedHtml.includes("login_unlinked"));

      // 6. Tampered verification token on POST /api/auth/register -> rejected
      const tamperedReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "Tamper Student",
          rollNo: oauthRoll,
          email: oauthEmail,
          department: "CSE",
          batch: "2024-2028",
          password: studentPassword,
          confirmPassword: studentPassword,
          consentAccepted: true,
          githubVerificationToken: "tampered.jwt.token",
        }),
      });
      assert.equal(tamperedReg.status, 400);
      const tamperedBody = await tamperedReg.json();
      assert.equal(tamperedBody.code, "GITHUB_SESSION_EXPIRED");

      // 7. Valid matching registration callback -> token issued -> register student succeeds!
      const validStart = await authService.getGithubAuthorizeUrl({
        intent: "register",
        username: oauthHandle,
        delivery: "redirect",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      const validCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_ok&state=${encodeURIComponent(validStart.state)}`,
        { redirect: "manual" }
      );
      assert.equal(validCb.status, 302);
      const cbLoc = validCb.headers.get("location") || "";
      assert.ok(cbLoc.includes("/register?step=github&verified=1"));
      // Ensure NO token is leaked in URL
      assert.ok(!cbLoc.includes("githubVerificationToken="));
      const regCookies = extractCookieMap(validCb.headers);
      assert.ok(regCookies.github_reg_session);

      const finalReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `github_reg_session=${regCookies.github_reg_session}`,
        },
        body: JSON.stringify({
          fullName: "E2E Verified Student",
          rollNo: oauthRoll,
          email: oauthEmail,
          department: "CSE",
          batch: "2024-2028",
          password: studentPassword,
          confirmPassword: studentPassword,
          consentAccepted: true,
        }),
      });
      assert.equal(finalReg.status, 201);
      const finalBody = await finalReg.json();
      createdStudentIds.push(finalBody.student.id);
      const e2eBearer = finalBody.data?.token || finalBody.token;

      // 8. Second student using same GitHub account -> ALREADY_LINKED
      const dupStart = await authService.getGithubAuthorizeUrl({
        intent: "register",
        delivery: "popup",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      const dupCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_dup&state=${encodeURIComponent(dupStart.state)}`
      );
      assert.equal(dupCb.status, 200);
      const dupHtml = await dupCb.text();
      assert.ok(dupHtml.includes("ALREADY_LINKED"));

      // 9. Login intent for ALREADY LINKED student -> logs them in & redirects to /student/home
      const linkedStart = await authService.getGithubAuthorizeUrl({
        intent: "login",
        delivery: "redirect",
        callbackOrigin: baseUrl,
        clientOrigin: baseUrl,
      });
      const linkedCb = await fetch(
        `${baseUrl}/api/auth/github/callback?code=c_login&state=${encodeURIComponent(linkedStart.state)}`,
        { redirect: "manual" }
      );
      assert.equal(linkedCb.status, 302);
      assert.ok((linkedCb.headers.get("location") || "").includes("/student/home"));
      const loginCookies = extractCookieMap(linkedCb.headers);
      assert.ok(loginCookies.token);

      // 10. Disconnect revokes verification cleanly while preserving unique githubId
      const discRes = await fetch(`${baseUrl}/api/auth/disconnect`, {
        method: "POST",
        headers: { Authorization: `Bearer ${e2eBearer}` },
      });
      assert.equal(discRes.status, 200);
      const reloaded = await Student.findById(finalBody.student.id).lean();
      assert.equal(reloaded.githubVerified, false);
      assert.equal(reloaded.githubId, oauthGithubId);
    } finally {
      await new Promise((r) => setTimeout(r, 400));
      postMock.mock.restore();
      getMock.mock.restore();
      await Student.deleteMany({ rollNumber: oauthRoll });
      await GithubAccount.deleteMany({ githubId: oauthGithubId });
    }
  });

  await t.test("Admin POST /api/admin/students surfaces Zod v4 field errors and accepts 24341A4231-style roll numbers", async () => {
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: adminUsername, password: adminPassword }),
    });
    const adminBearer = (await adminLoginRes.json()).data?.token;
    assert.ok(adminBearer);

    const adminTestRoll = `24341A${stamp.slice(0, 4)}`;
    const adminTestGh = `adm-${stamp}`;
    const { githubService } = await import("../src/modules/github/github.service.js");
    const verifyMock = mock.method(githubService, "verifyUser", async (u) => ({
      exists: true,
      id: `77${stamp}`,
      login: String(u).toLowerCase(),
      name: "Nithin Test",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      bio: "",
      publicRepos: 2,
      repos: [],
    }));

    try {
      // Invalid batch must return the exact field message (not generic "Validation failed")
      const badRes = await fetch(`${baseUrl}/api/admin/students`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminBearer}`,
        },
        body: JSON.stringify({
          rollNumber: adminTestRoll,
          fullName: "Nithin Test",
          universityEmail: `${adminTestRoll.toLowerCase()}@gmrit.edu.in`,
          department: "CSE",
          batch: "2024", // invalid YYYY-YYYY format
          githubUsername: adminTestGh,
          syncOnRegister: false,
        }),
      });
      assert.equal(badRes.status, 400);
      const badBody = await badRes.json();
      assert.ok(badBody.message.includes("YYYY-YYYY"));
      assert.ok(Array.isArray(badBody.errors) && badBody.errors.length >= 1);

      // Valid submission with 10-char institutional roll number succeeds
      const okRes = await fetch(`${baseUrl}/api/admin/students`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminBearer}`,
        },
        body: JSON.stringify({
          rollNumber: adminTestRoll,
          fullName: "Nithin Test",
          universityEmail: `${adminTestRoll.toLowerCase()}@gmrit.edu.in`,
          department: "CSE",
          batch: "2024-2028",
          githubUsername: adminTestGh,
          syncOnRegister: false,
        }),
      });
      assert.equal(okRes.status, 201);
    } finally {
      verifyMock.mock.restore();
      await Student.deleteMany({ rollNumber: adminTestRoll });
    }
  });
});
