import {readFile, writeFile} from "node:fs/promises";
import {createRequire} from "node:module";

const root = new URL("../", import.meta.url);
const require = createRequire(new URL("apps/api/package.json", root));
const {PrismaClient} = require("@prisma/client");
const db = new PrismaClient();
let input = "";
for await (const chunk of process.stdin) input += chunk;
const photos = Object.fromEntries(Object.entries(JSON.parse(input)).map(([id, images]) => [id, images.filter(image =>
  /registered office|corporate office|head office|headquarters|our office/i.test(image.alt || "") &&
  !/illustration|icon|logo|stock|office space|for (sale|rent)/i.test(image.alt || "") &&
  !/\.svg(?:\?|$)|pexels\.com|unsplash\.com/i.test(image.url)
)]));
const officeCorrections = {
  "builder-35b8bc416e3aba1c": {
    address: "9th Floor, Ramky Grandiose, Ramky Towers, Gachibowli, Hyderabad – 500 032",
    website: "https://www.ramkyestates.com/",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Ramky Grandiose, Ramky Towers, Gachibowli, Hyderabad 500032"),
    source: "https://www.ramkyestates.com/contact-us",
  },
};
let updated = 0;
try {
  for (const [profileId, images] of Object.entries(photos)) {
    const correction = images.length ? officeCorrections[profileId] : undefined;
    if (correction) {
      const domain = await db.domainProfile.findFirst({where: {userId: "seed-account-" + profileId}, select: {id: true}});
      if (domain) await db.builderProfile.updateMany({where: {profileId: domain.id}, data: {address: correction.address, latitude: null, longitude: null}});
    }
    const rows = await db.workspaceItem.findMany({
      where: {ownerId: "seed-account-" + profileId, collection: "PROPERTIES"},
      select: {id: true},
    });
    for (const row of rows) {
      // Update only office photos. Preserve concurrent changes to listing details.
      const count = await db.$executeRaw`UPDATE "WorkspaceItem"
        SET data = jsonb_set(data, '{sourceListing,publisherOffice,images}', ${JSON.stringify(images)}::jsonb)
        WHERE id = ${row.id} AND jsonb_typeof(data#>'{sourceListing,publisherOffice}') = 'object'`;
      updated += count;
      if (correction) {
        await db.$executeRaw`UPDATE "WorkspaceItem" SET data = jsonb_set(data, '{sourceListing,publisherOffice}',
          ((data#>'{sourceListing,publisherOffice}') - 'coordinates' - 'embed') || ${JSON.stringify(correction)}::jsonb)
          WHERE id = ${row.id} AND jsonb_typeof(data#>'{sourceListing,publisherOffice}') = 'object'`;
      }
    }
  }
  for (const name of ["registration.json", "phone-listed/registration.json", "property-pillars.json"]) {
    const path = new URL("seed-data/" + name, root);
    const document = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
    const profiles = document.registrations?.map(item => item.profile) ?? [...(document.dealers ?? []), ...(document.builders ?? [])];
    for (const profile of profiles) {
      if (photos[profile.id] && profile.businessOffice) {
        profile.businessOffice.images = photos[profile.id];
        const correction = photos[profile.id].length && officeCorrections[profile.id];
        if (correction) {
          Object.assign(profile.businessOffice, correction);
          delete profile.businessOffice.coordinates;
          delete profile.businessOffice.embed;
        }
      }
    }
    await writeFile(path, JSON.stringify(document, null, 2) + "\n");
  }
  console.log(JSON.stringify({profilesWithOfficeImages: Object.values(photos).filter(images => images.length).length, listingsUpdated: updated}));
} finally {
  await db.$disconnect();
}
