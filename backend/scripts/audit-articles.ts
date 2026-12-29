import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";

assert(["localhost", "127.0.0.1", "::1"].includes(new URL(env.DATABASE_URL).hostname), "Local database only");
try {
  const articles = await prisma.article.findMany({orderBy: {id: "asc"}, include: {translations: {orderBy: [{locale: "asc"}, {version: "asc"}]}, interactions: {orderBy: [{kind: "asc"}, {key: "asc"}]}}});
  const snapshot = JSON.stringify(articles), path = "tmp/articles-before.json";
  if (process.argv.includes("--verify")) {
    assert.deepEqual(JSON.parse(snapshot), JSON.parse(await readFile(path, "utf8")));
    console.log(`PASS ${articles.length} original articles, slugs, topics, tags, bodies, publication states, translations and interactions unchanged.`);
  } else {
    await writeFile(path, snapshot, {flag: "wx"});
    const counts = (key: "topic" | "status") => articles.reduce((out, row) => {out[row[key]] = (out[row[key]] ?? 0) + 1; return out;}, {} as Record<string, number>);
    console.log(JSON.stringify({scope: "local only", articles: articles.length, statuses: counts("status"), topics: counts("topic"),
      futurePublished: articles.filter(row => row.status === "PUBLISHED" && row.publishedAt && row.publishedAt > new Date()).length,
      tags: [...new Set(articles.flatMap(row => row.tags))].sort()}));
  }
} finally {await prisma.$disconnect();}
