import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {syncWorkerCatalogue} from "../src/profiles/worker-catalogue.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
console.log(JSON.stringify(await prisma.$transaction(tx=>syncWorkerCatalogue(tx,env.PUBLIC_TENANT_ID))));
await prisma.$disconnect();
