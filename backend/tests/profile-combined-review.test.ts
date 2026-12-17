import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { zipSync, strToU8 } from "fflate";
import { env } from "../src/config/env.js";
import { uploadDirectory } from "../src/uploads/images.js";
import { reviewWholeProfile } from "../src/profiles/automated-review.js";
test("one Gemini call reviews RERA and every PDF/DOCX together; failures never retry", async (t) => {
  const original = env.GEMINI_API_KEY;
  env.GEMINI_API_KEY = "mock-only-key";
  const root = resolve(
      uploadDirectory,
      "..",
      basename(resolve(uploadDirectory)) + "-profile-private",
    ),
    pdf = randomUUID(),
    docx = randomUUID();
  await mkdir(root, { recursive: true });
  await writeFile(resolve(root, pdf), "%PDF-1.4\nFixture RERA TEST-123\n%%EOF");
  await writeFile(
    resolve(root, docx),
    zipSync({
      "word/document.xml": strToU8(
        "<document><p>Fixture Dealer TEST-123</p></document>",
      ),
    }),
  );
  t.after(async () => {
    env.GEMINI_API_KEY = original;
    await Promise.all([
      unlink(resolve(root, pdf)),
      unlink(resolve(root, docx)),
    ]);
  });
  let calls = 0,
    mode = "ok";
  t.mock.method(
    globalThis,
    "fetch",
    async (input: unknown, init?: RequestInit) => {
      calls++;
      assert.match(
        String(input),
        /^https:\/\/generativelanguage\.googleapis\.com/,
      );
      const body = JSON.parse(String(init?.body)),
        parts = body.contents[0].parts;
      assert(
        parts.some(
          (part: { inlineData?: { mimeType: string } }) =>
            part.inlineData?.mimeType === "application/pdf",
        ),
      );
      assert(
        parts.some((part: { text?: string }) =>
          part.text?.includes("Fixture Dealer TEST-123"),
        ),
      );
      assert.match(
        body.systemInstruction.parts[0].text,
        /NEVER an official registry/,
      );
      if (mode === "outage") return new Response(null, { status: 503 });
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    adult: false,
                    issues: [],
                    documents: [
                      { field: "reraDocument", status: "MATCH" },
                      { field: "resume", status: "MATCH" },
                    ],
                    rera: {
                      status: mode === "mismatch" ? "MISMATCH" : "CONSISTENT",
                      message: "Compare the entered number with the document.",
                    },
                  }),
                },
              ],
            },
          },
        ],
      });
    },
  );
  const source = {
    profile: { role: "DEALER", values: {} },
    user: { profileLogoUrl: null },
    files: [
      {
        field: "reraDocument",
        storageKey: pdf,
        mime: "application/pdf",
        visibility: "PROTECTED",
      },
      {
        field: "resume",
        storageKey: docx,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        visibility: "PROTECTED",
      },
    ],
    fields: { fullName: "Fixture Dealer", reraNumber: "TEST-123" },
  } as unknown as Parameters<typeof reviewWholeProfile>[0];
  assert.deepEqual(await reviewWholeProfile(source), {
    rera: "CONSISTENT",
    documents: 2,
  });
  assert.equal(calls, 1);
  mode = "mismatch";
  await assert.rejects(reviewWholeProfile(source), (error) => {
    assert.equal((error as { code: string }).code, "PROFILE_CHECK_FAILED");
    return true;
  });
  assert.equal(calls, 2);
  mode = "outage";
  await assert.rejects(reviewWholeProfile(source), (error) => {
    assert.equal((error as { statusCode: number }).statusCode, 503);
    return true;
  });
  assert.equal(calls, 3);
});
