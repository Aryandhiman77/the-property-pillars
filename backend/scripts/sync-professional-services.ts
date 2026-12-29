import assert from "node:assert/strict";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {syncProfessionalCatalogue} from "../src/profiles/professional-catalogue.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
try{console.log(JSON.stringify(await prisma.$transaction(tx=>syncProfessionalCatalogue(tx,env.PUBLIC_TENANT_ID))));}finally{await prisma.$disconnect();}
