import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createTestContext } from "./testHelper.js";
import { env } from "../src/config/env.js";
import { Student } from "../src/models/Student.js";
import { GithubAccount } from "../src/models/GithubAccount.js";
import { Staff } from "../src/models/Staff.js";
import { Setting } from "../src/models/Setting.js";
import { AuditLog } from "../src/models/AuditLog.js";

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

  await t.test("GET /api/auth/github handles placeholder credentials without redirecting to github.com 404", async () => {
    const res = await fetch(`${baseUrl}/api/auth/github?mode=register`, {
      redirect: "manual",
    });
    assert.equal(res.status, 302);
    const loc = res.headers.get("location") || "";
    if (!env.GITHUB_CLIENT_ID || env.GITHUB_CLIENT_ID.startsWith("placeholder_")) {
      assert.ok(loc.includes("/register?step=2&oauthError=github_oauth_unconfigured"));
    } else {
      assert.ok(loc.startsWith("https://github.com/login/oauth/authorize"));
    }
  });

  await t.test("OAuth callback rejects tampered CSRF state", async () => {
    const res = await fetch(`${baseUrl}/api/auth/github/callback?code=fake&state=tampered.state`, {
      redirect: "manual",
    });
    assert.equal(res.status, 302);
    const loc = res.headers.get("location") || "";
    assert.ok(loc.includes("/login") || loc.includes("error="));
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
});
