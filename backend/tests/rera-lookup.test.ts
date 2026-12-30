import test from "node:test";
import assert from "node:assert/strict";
import {
  registryRecord,
  officialSource,
  verifyRera,
} from "../src/profiles/rera-lookup.js";
import { env } from "../src/config/env.js";

const source =
  "https://www.haryanarera.gov.in/admincontrol/registered_agents/1";
const query = {
  kind: "agent" as const,
  number: "168 of 2017",
  name: "wealth multiplier",
};
const headers = [
  "Registration Certificate No.",
  "Agent Name",
  "District",
  "Category",
  "Certificate Issuing Date",
  "Certificate Expiry Date",
];
const rows = [
  [
    "167 OF 2017",
    "Konexionz",
    "Panchkula",
    "Individual",
    "28-Aug-2017",
    "27-Aug-2027",
  ],
  [
    "168 OF 2017",
    "WEALTH MULTIPLIER",
    "PANCHKULA",
    "Company",
    "28-Aug-2017",
    "27-Aug-2027",
  ],
];
function table(head: string[], data: string[][]) {
  return (
    "<table><tr>" +
    head.map((x) => "<th>" + x + "</th>").join("") +
    "</tr>" +
    data
      .map(
        (row) =>
          "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</table>"
  );
}
const page = table(headers, rows);
test("registration and name must match within the same official record", () => {
  assert.equal(
    registryRecord(page, source, { ...query, number: "167 of 2017" }),
    null,
  );
  assert.equal(
    registryRecord(page, source, { ...query, kind: "project" }),
    null,
  );
  assert.equal(
    registryRecord(page, source, { ...query, state: "Punjab" }),
    null,
  );
});
test("agent expiry is distinct from project completion; unsupported fields stay null", () => {
  const record = registryRecord(page, source, query, "2026-12-30");
  assert.deepEqual(record, {
    id: "6:168 OF 2017",
    reg_no: "168 OF 2017",
    name: "WEALTH MULTIPLIER",
    status: "registered",
    authority: "Haryana RERA",
    type: "Company",
    units: null,
    area_sqm: null,
    state: { lgd: 6, name: "Haryana" },
    district: { lgd: null, name: "PANCHKULA" },
    registered_on: "2017-08-28",
    start_date: null,
    completion_date: null,
    revised_completion: null,
    read_on: "2026-12-30",
  });
  assert.equal(
    registryRecord(page, source, query, "2028-01-01")?.status,
    "expired",
  );
});
test("vertical project registry table preserves zero and rejects malformed dates", () => {
  const html = table(
    ["Project name", "Test Housing"],
    [
      ["Registration Number", "AA11"],
      ["Total units", "0"],
      ["Area (sqm)", "2,020.5"],
      ["Start date", "31/02/2020"],
    ],
  );
  const r = registryRecord(html, "https://up-rera.in/projects", {
    number: "AA11",
    name: "Test Housing",
    kind: "project",
  });
  assert.equal(r?.units, 0);
  assert.equal(r?.area_sqm, 2020.5);
  assert.equal(r?.start_date, null);
});
test("lookup never fetches a model-supplied third-party host", () => {
  for (const url of [
    "http://haryanarera.gov.in",
    "https://www.haryanarera.gov.in.example.org",
    "https://up-rera.in:3000",
    "https://foo@up-rera.in",
  ])
    assert.equal(officialSource(url), null);
});
test("only corroborated fields are returned and unrelated data stays out of the Gemini request", async () => {
  const previous = env.GEMINI_API_KEY;
  env.GEMINI_API_KEY = "fixture";
  try {
    const calls: string[] = [];
    const request: typeof fetch = async (url, init) => {
      calls.push(String(url));
      if (calls.length === 1) {
        assert.match(String(init?.body), /168 of 2017/);
        assert.match(String(init?.body), /wealth multiplier/);
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      result: {
                        reg_no: "168 OF 2017",
                        name: "WEALTH MULTIPLIER",
                        units: 1972,
                      },
                      source_url: source,
                    }),
                  },
                ],
              },
            },
          ],
        });
      }
      assert.equal(String(url), source);
      return new Response(page, { headers: { "content-type": "text/html" } });
    };
    assert.equal((await verifyRera(query, request)).result.units, null);
    assert.equal(calls.length, 2);
    const limited: typeof fetch = async (url) =>
      String(url) === source
        ? new Response(page, { headers: { "content-type": "text/html" } })
        : new Response("", { status: 429 });
    assert.equal(
      (await verifyRera({ ...query, state: "Haryana" }, limited)).result.reg_no,
      "168 OF 2017",
    );
    await assert.rejects(
      verifyRera(
        { ...query, state: "Haryana", number: "167 OF 2017" },
        limited,
      ),
      { code: "RERA_NO_MATCH" },
    );
    await assert.rejects(
      verifyRera(query, async () => new Response("", { status: 429 })),
      { code: "RERA_UNAVAILABLE" },
    );
    await assert.rejects(
      verifyRera(query, async () =>
        Response.json({
          candidates: [{ content: { parts: [{ text: '{"result":null}' }] } }],
        }),
      ),
      { code: "RERA_NO_MATCH" },
    );
  } finally {
    env.GEMINI_API_KEY = previous;
  }
});
