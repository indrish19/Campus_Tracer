import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import axios from "axios";
import { createTestContext } from "./testHelper.js";
import { Staff } from "../src/models/Staff.js";
import { Student } from "../src/models/Student.js";
import { AuditLog } from "../src/models/AuditLog.js";
import { authService } from "../src/modules/auth/auth.service.js";

test("Step 5: CSV Import, Faculty Management, Audit Logs & Full Role Boundary Tests", async (t) => {
  const { baseUrl, teardown } = await createTestContext();

  let adminCookie = "";
  let facultyCookie = "";
  let studentCookie = "";
  let studentA;
  let studentB;

  // Generates 3-digit random numbers for valid roll numbers (e.g., 24CS101)
  const rollSuffixA = Math.floor(100 + Math.random() * 400).toString();
  const rollSuffixB = Math.floor(500 + Math.random() * 400).toString();
  const testSuffix = Math.floor(1000 + Math.random() * 9000).toString();

  t.before(async () => {
    // 1. Ensure Admin exists and get admin session cookie
    let admin = await Staff.findOne({ username: "campus_admin" });
    if (!admin) {
      const hashed = await bcrypt.hash("CampusAdmin#2026!Secured", 12);
      admin = await Staff.create({
        username: "campus_admin",
        name: "Campus Administrator",
        email: "campus_admin@campus.edu",
        password: hashed,
        role: "admin",
      });
    }

    const adminLoginRes = await fetch(`${baseUrl}/api/auth/staff/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "campus_admin",
        password: "CampusAdmin#2026!Secured",
      }),
    });
    adminCookie = adminLoginRes.headers
      .get("set-cookie")
      .split(",")
      .map((c) => c.split(";")[0].trim())
      .join("; ");

    // 2. Ensure Faculty exists and get faculty session cookie
    let faculty = await Staff.findOne({ username: "faculty_step5_test" });
    if (!faculty) {
      const hashed = await bcrypt.hash("FacultyPassword#2026", 12);
      faculty = await Staff.create({
        username: "faculty_step5_test",
        name: "Prof. Charles Babbage",
        email: `faculty-step5-${testSuffix}@campus.edu`,
        password: hashed,
        role: "faculty",
      });
    }

    const facultyLoginRes = await fetch(`${baseUrl}/api/auth/staff/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: faculty.username,
        password: "FacultyPassword#2026",
      }),
    });
    facultyCookie = facultyLoginRes.headers
      .get("set-cookie")
      .split(",")
      .map((c) => c.split(";")[0].trim())
      .join("; ");

    // 3. Create Student A and Student B for isolation tests (using valid roll number regex: 2 digits, 2 letters, 3 digits)
    studentA = await Student.create({
      rollNumber: `24CS${rollSuffixA}`,
      fullName: "Student Alpha",
      universityEmail: `student-alpha-${testSuffix}@campus.edu`,
      department: "CSE",
      batch: "2024-2028",
      githubUsername: `octo-alpha-${testSuffix}`,
      githubId: `gh_alpha_${testSuffix}`,
      githubVerified: true,
      status: "active",
      registeredBy: admin._id,
    });

    studentB = await Student.create({
      rollNumber: `24CS${rollSuffixB}`,
      fullName: "Student Beta",
      universityEmail: `student-beta-${testSuffix}@campus.edu`,
      department: "CSE",
      batch: "2024-2028",
      githubUsername: `octo-beta-${testSuffix}`,
      githubId: `gh_beta_${testSuffix}`,
      githubVerified: true,
      status: "active",
      registeredBy: admin._id,
    });

    // Create session token for Student A using studentSchema method
    const studentToken = studentA.generateAuthToken("15m");
    studentCookie = `token=${studentToken}`;
  });

  t.after(async () => {
    await Student.deleteMany({
      universityEmail: {
        $in: [
          `student-alpha-${testSuffix}@campus.edu`,
          `student-beta-${testSuffix}@campus.edu`,
          `valid1-${testSuffix}@campus.edu`,
          `valid2-${testSuffix}@campus.edu`,
        ],
      },
    });
    await Staff.deleteMany({
      username: new RegExp(`faculty_import_|faculty_step5_`),
    });
    await teardown();
  });

  // TEST 1: CSV Dry-run validation
  await t.test("1. CSV Dry-run identifies valid and invalid rows without inserting", async () => {
    const csvContent = [
      "rollNumber,fullName,universityEmail,department,batch,githubUsername",
      `24CS901,Valid Student One,valid1-${testSuffix}@campus.edu,CSE,2024-2028,octo-valid1-${testSuffix}`,
      `INVALID_ROLL,Bad Roll,bad-roll-${testSuffix}@campus.edu,CSE,2024-2028,octo-bad1`,
      `24CS902,Bad Email Domain,bad-domain-${testSuffix}@gmail.com,ECE,2024-2028,octo-bad2`,
      `24CS903,Bad Dept,bad-dept-${testSuffix}@campus.edu,UNKNOWN_DEPT,2024-2028,octo-bad3`,
      `24CS904,Valid Student Two,valid2-${testSuffix}@campus.edu,AIDS,2023-2027,octo-valid2-${testSuffix}`,
    ].join("\n");

    const res = await fetch(`${baseUrl}/api/admin/students/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        csvContent,
        dryRun: true,
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    const report = body.data || body;

    assert.equal(report.dryRun, true);
    assert.equal(report.totalRows, 5);
    assert.equal(report.validCount, 2);
    assert.equal(report.errorCount, 3);

    // Verify nothing was saved to DB in dry run
    const inDb = await Student.findOne({ rollNumber: "24CS901" });
    assert.equal(inDb, null);
  });

  // TEST 2: CSV Bulk Import execution & Audit Logging
  await t.test("2. CSV Bulk Import commits valid records and creates audit log", async () => {
    const csvContent = [
      "rollNumber,fullName,universityEmail,department,batch,githubUsername",
      `24CS901,Valid Student One,valid1-${testSuffix}@campus.edu,CSE,2024-2028,octo-valid1-${testSuffix}`,
      `24CS904,Valid Student Two,valid2-${testSuffix}@campus.edu,AIDS,2023-2027,octo-valid2-${testSuffix}`,
    ].join("\n");

    const res = await fetch(`${baseUrl}/api/admin/students/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        csvContent,
        dryRun: false,
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    const report = body.data || body;

    assert.equal(report.dryRun, false);
    assert.equal(report.importedCount, 2);

    // Verify records exist in DB
    const student1 = await Student.findOne({ rollNumber: "24CS901" });
    assert.ok(student1);
    assert.equal(student1.fullName, "Valid Student One");
    assert.equal(student1.department, "CSE");

    // Verify AuditLog was created
    const log = await AuditLog.findOne({
      action: "STUDENT_BULK_IMPORTED",
    }).sort({ createdAt: -1 });
    assert.ok(log);
    assert.equal(log.details.validCount, 2);
  });

  // TEST 3: Duplicate CSV import rejection (in DB duplicate)
  await t.test("3. CSV import flags duplicate roll number and email already in DB", async () => {
    const csvContent = [
      "rollNumber,fullName,universityEmail,department,batch,githubUsername",
      `24CS901,Duplicate Roll,other-email-${testSuffix}@campus.edu,CSE,2024-2028,octo-new-${testSuffix}`,
    ].join("\n");

    const res = await fetch(`${baseUrl}/api/admin/students/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        csvContent,
        dryRun: true,
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    const report = body.data || body;

    assert.equal(report.validCount, 0);
    assert.equal(report.errorCount, 1);
    assert.ok(report.results[0].errors.some((e) => e.includes("already registered")));
  });

  // TEST 4: Faculty Management Lifecycle (Create, List, Toggle Status, Delete)
  let createdFacultyId = "";
  await t.test("4. Faculty Management: Admin creates faculty with mustChangePassword=true", async () => {
    const res = await fetch(`${baseUrl}/api/admin/faculty`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        name: "Dr. Grace Hopper",
        email: `grace-hopper-${testSuffix}@campus.edu`,
        username: `faculty_import_${testSuffix}`,
        tempPassword: "TemporaryPass#123",
        department: "CSE",
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    const faculty = body.data || body;

    assert.equal(faculty.username, `faculty_import_${testSuffix}`);
    assert.equal(faculty.mustChangePassword, true);
    assert.equal(faculty.role, "faculty");
    createdFacultyId = faculty._id || faculty.id;

    // Verify AuditLog for faculty creation
    const log = await AuditLog.findOne({
      action: "FACULTY_ACCOUNT_CREATED",
      targetId: createdFacultyId,
    });
    assert.ok(log);
  });

  await t.test("5. Faculty Management: Admin lists faculty members", async () => {
    const res = await fetch(`${baseUrl}/api/admin/faculty?search=${testSuffix}`, {
      method: "GET",
      headers: { Cookie: adminCookie },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    const items = body.data?.faculty || body.data?.items || body.faculty || body.items || [];
    assert.ok(items.length >= 1);
    assert.ok(items.some((f) => f.username === `faculty_import_${testSuffix}`));
  });

  await t.test("6. Faculty Management: Admin toggles faculty status and deletes", async () => {
    // 1. Deactivate
    const toggleRes = await fetch(`${baseUrl}/api/admin/faculty/${createdFacultyId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(toggleRes.status, 200);
    const toggleBody = await toggleRes.json();
    const updated = toggleBody.data || toggleBody;
    assert.equal(updated.isActive, false);

    // 2. Delete
    const deleteRes = await fetch(`${baseUrl}/api/admin/faculty/${createdFacultyId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(deleteRes.status, 200);

    const deletedInDb = await Staff.findById(createdFacultyId);
    assert.equal(deletedInDb, null);
  });

  // TEST 7: Audit Logs Query Endpoint
  await t.test("7. Admin queries Audit Logs with action filter", async () => {
    const res = await fetch(`${baseUrl}/api/admin/audit-logs?action=STUDENT_BULK_IMPORTED`, {
      method: "GET",
      headers: { Cookie: adminCookie },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    const items = body.data?.logs || body.data?.items || body.logs || body.items || [];
    assert.ok(Array.isArray(items));
    assert.ok(items.length >= 1);
    assert.equal(items[0].action, "STUDENT_BULK_IMPORTED");
  });

  // TEST 8: Faculty blocked from admin mutating routes (403 Forbidden)
  await t.test("8. Faculty is blocked (403) from CSV import and faculty management", async () => {
    // Faculty tries CSV import
    const importRes = await fetch(`${baseUrl}/api/admin/students/import`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: facultyCookie,
      },
      body: JSON.stringify({ csvContent: "header", dryRun: true }),
    });
    assert.equal(importRes.status, 403);

    // Faculty tries to create a faculty account
    const createFacultyRes = await fetch(`${baseUrl}/api/admin/faculty`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: facultyCookie,
      },
      body: JSON.stringify({
        name: "Unauthorized Faculty",
        email: "unauth@campus.edu",
        username: "unauth_fac",
        tempPassword: "Password123!",
      }),
    });
    assert.equal(createFacultyRes.status, 403);

    // Faculty tries to delete a student
    const deleteStudentRes = await fetch(`${baseUrl}/api/admin/students/${studentA._id}`, {
      method: "DELETE",
      headers: { Cookie: facultyCookie },
    });
    assert.equal(deleteStudentRes.status, 403);
  });

  // TEST 9: Student blocked from accessing other students' data or admin routes
  await t.test("9. Student is blocked (403) from admin endpoints and other students' telemetry", async () => {
    // Student tries admin students list
    const adminStudentsRes = await fetch(`${baseUrl}/api/admin/students`, {
      method: "GET",
      headers: { Cookie: studentCookie },
    });
    assert.equal(adminStudentsRes.status, 403);

    // Student A tries to read Student B's profile
    const studentBRes = await fetch(`${baseUrl}/api/students/${studentB._id}/profile`, {
      method: "GET",
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentBRes.status, 403);
  });

  // TEST 10: Unregistered student GitHub OAuth callback rejection
  await t.test("10. Unregistered GitHub username is rejected with not_registered", async () => {
    const originalPost = axios.post;
    const originalGet = axios.get;

    const fakeUnregisteredLogin = `ghost-${Date.now()}`;
    axios.post = async () => ({
      data: { access_token: "mock_gho_token_123", expires_in: 28800 },
    });
    axios.get = async () => ({
      data: {
        id: 99887766,
        login: fakeUnregisteredLogin,
        name: "Ghost User",
        email: "ghost@example.com",
      },
    });

    try {
      const result = await authService.handleGithubCallback(
        "mock_code",
        "mock_state",
        "mock_state",
        "mock_verifier",
        { ip: "127.0.0.1", userAgent: "TestAgent/1.0" }
      );
      assert.equal(result.redirectError, "not_registered");

      const inDb = await Student.findOne({ githubUsername: fakeUnregisteredLogin });
      assert.equal(inDb, null);
    } finally {
      axios.post = originalPost;
      axios.get = originalGet;
    }
  });

  // TEST 11: Duplicate student 409 conflict validation
  await t.test("11. Duplicate roll number returns 409 Conflict with clear message", async () => {
    const res = await fetch(`${baseUrl}/api/admin/students`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        rollNumber: studentA.rollNumber,
        fullName: "Another Student",
        universityEmail: `unique-${testSuffix}@campus.edu`,
        department: "CSE",
        batch: "2024-2028",
        githubUsername: "octocat",
      }),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.ok(
      body.message.includes("already registered") ||
        body.message.includes("already exists") ||
        body.message.includes("Duplicate")
    );
  });
});
