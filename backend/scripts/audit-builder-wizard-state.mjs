import assert from "node:assert/strict";
import { prisma } from "../src/database/prisma.ts";
import { env } from "../src/config/env.ts";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname));
try {
  const fixtures = await prisma.tenant.count({ where: { name: { startsWith: "Temporary five-step project verification" } } });
  const databases = await prisma.$queryRaw`SELECT datname FROM pg_database WHERE datname LIKE 'tpp_rehearsal_%'`;
  console.log(JSON.stringify({temporaryWizardTenants:fixtures, disposableRehearsalDatabases:databases.length, runtimeNodeEnv:env.NODE_ENV}));
  assert.equal(fixtures, 0);
  assert.equal(databases.length, 0);
} finally { await prisma.$disconnect(); }
