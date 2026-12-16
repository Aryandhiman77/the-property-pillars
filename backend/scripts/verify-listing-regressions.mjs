// A disposable local database keeps the legacy M3/M4 rehearsals away from user data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { prisma } from "../src/database/prisma.ts";
import { env } from "../src/config/env.ts";
const require = createRequire(import.meta.url),
  url = new URL(env.DATABASE_URL);
assert.ok(
  ["127.0.0.1", "localhost"].includes(url.hostname),
  "Local PostgreSQL only.",
);
const database = "tpp_rehearsal_" + Date.now();
assert.match(database, /^tpp_rehearsal_\d+$/);
url.pathname = "/" + database;
const childEnv = {
  ...process.env,
  DATABASE_URL: url.toString(),
  NODE_ENV: "test",
  JWT_SECRET: "test-only-jwt-secret-never-use-outside-automated-tests-2026",
  RUN_PROPERTY_REHEARSAL: "1",
  RUN_PROJECT_REHEARSAL: "1",
  RUN_PROJECT_WIZARD_CHECK: "1",
};
let created = false;
try {
  await prisma.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
  created = true;
  const migration = spawnSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy"],
    { env: childEnv, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  );
  if (migration.status !== 0) {
    console.log(migration.stdout, migration.stderr);
    throw Error("Disposable database migrations failed.");
  }
  console.log(
    "Applied existing migrations to the disposable regression database.",
  );
  const check = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--test",
      "tests/property-rehearsal.test.ts",
      "tests/project-rehearsal.test.ts",
      "tests/builder-wizard-api.test.ts",
      "tests/builder-wizard-model.test.ts",
    ],
    { env: childEnv, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  );
  console.log(
    check.stdout
      ?.split(/\r?\n/)
      .filter((line) => !line.startsWith('{"level"'))
      .join("\n"),
  );
  if (check.stderr) console.log(check.stderr);
  process.exitCode = check.status ?? 1;
} finally {
  if (created) {
    await prisma.$executeRawUnsafe(`DROP DATABASE "${database}" WITH (FORCE)`);
    console.log("Removed disposable listing-regression database.");
  }
  await prisma.$disconnect();
}
