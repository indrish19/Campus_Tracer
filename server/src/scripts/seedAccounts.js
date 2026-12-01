import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { ensureServerlessDb } from "../config/serverlessDb.js";
import { Staff } from "../models/Staff.js";
import { AuditLog } from "../models/AuditLog.js";

async function upsertStaffAccount({ username, name, email, password, role, department }) {
  if (!username || !password) {
    console.log(`[SEED SKIP] Skipping '${role}' account because credentials env vars are not set.`);
    return null;
  }

  if (password.length < 12) {
    throw new Error(`Password for '${username}' (${role}) must be at least 12 characters.`);
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  let account = await Staff.findOne({ $or: [{ username }, { email }] });

  if (account) {
    account.username = username;
    account.email = email;
    account.name = name;
    account.password = hashedPassword;
    account.role = role;
    account.department = department;
    account.mustChangePassword = false;
    account.failedLoginAttempts = 0;
    account.lockUntil = null;
    account.isActive = true;
    await account.save();
    console.log(`[SEED SUCCESS] Updated '${username}' (${role}).`);
  } else {
    account = await Staff.create({
      username,
      name,
      email,
      password: hashedPassword,
      role,
      department,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockUntil: null,
      isActive: true,
    });
    console.log(`[SEED SUCCESS] Created '${username}' (${role}).`);
  }

  await AuditLog.create({
    actorId: account._id,
    actorRole: account.role,
    action: "SEED_STAFF_ACCOUNT",
    targetType: "Staff",
    targetId: account._id.toString(),
    details: { username, email, role },
  });

  return account;
}

async function main() {
  const conn = await ensureServerlessDb();

  const accounts = [
    {
      username: (process.env.FACULTY_USERNAME || "campus_faculty").trim().toLowerCase(),
      email: (process.env.FACULTY_EMAIL || "faculty@gmrit.edu.in").trim().toLowerCase(),
      name: "Dr. Faculty Mentor",
      password: process.env.FACULTY_PASSWORD || "",
      role: "faculty",
      department: "CSE",
    },
    {
      username: (process.env.COORDINATOR_USERNAME || "campus_coordinator").trim().toLowerCase(),
      email: (process.env.COORDINATOR_EMAIL || "coordinator@gmrit.edu.in").trim().toLowerCase(),
      name: "Department Coordinator",
      password: process.env.COORDINATOR_PASSWORD || "",
      role: "coordinator",
      department: "CSE",
    },
  ];

  for (const acc of accounts) {
    await upsertStaffAccount(acc);
  }

  await conn.close();
  console.log("[SEED] Completed staff account seeding.");
  process.exit(0);
}

main().catch((err) => {
  console.error("[SEED FAILED]", err);
  process.exit(1);
});
