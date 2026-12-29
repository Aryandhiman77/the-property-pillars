import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";

assert(["localhost", "127.0.0.1", "::1"].includes(new URL(env.DATABASE_URL).hostname), "Local database only");
try {
  const records = await prisma.workspaceItem.findMany({where: {collection: "LOAN_INQUIRIES"}, orderBy: {id: "asc"}});
  const events = await prisma.workspaceEvent.findMany({where: {item: {collection: "LOAN_INQUIRIES"}}, orderBy: {id: "asc"}});
  const snapshot = JSON.stringify({records, events});
  const path = "tmp/home-finance-before.json";
  if (process.argv.includes("--verify")) {
    assert.deepEqual(JSON.parse(snapshot), JSON.parse(await readFile(path, "utf8")));
    console.log(`PASS ${records.length} original loan enquiries and ${events.length} activity events unchanged.`);
  } else {
    await writeFile(path, snapshot, {flag: "wx"});
    await writeFile("tmp/home-finance-rates-before.ts", await readFile("frontend/src/config/home-loan-rates.ts"), {flag: "wx"});
    console.log(JSON.stringify({scope: "local only", enquiries: records.length, events: events.length,
      types: [...new Set(records.map(row => (row.data as Record<string, unknown>).loanType))]}));
  }
} finally {await prisma.$disconnect();}
