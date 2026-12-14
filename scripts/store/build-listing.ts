// `npm run store:listing`: writes the Play Store listing text, filled in with the app's
// current name, to store/out/listing/<language>/ as plain text files ready to paste into
// Play Console. Fails if any text breaks Google Play's limits.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../brand/brandAssets.ts";
import { LIMITS, currentListing, length, listingProblems } from "./listing.ts";

const listing = currentListing();
const problems = listingProblems(listing);
if (problems.length) {
  console.error(`Store listing problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}

const dir = join(ROOT, "store/out/listing", listing.language);
mkdirSync(dir, { recursive: true });
const files: [string, string][] = [
  ["title.txt", listing.title],
  ["short_description.txt", listing.shortDescription],
  ["full_description.txt", listing.fullDescription],
  ["release_notes.txt", listing.releaseNotes],
];
for (const [name, text] of files) writeFileSync(join(dir, name), text + "\n");

console.log(`Wrote ${dir}`);
console.log(`  title             ${length(listing.title)}/${LIMITS.title}  ${listing.title}`);
console.log(`  short description ${length(listing.shortDescription)}/${LIMITS.shortDescription}`);
console.log(`  full description  ${length(listing.fullDescription)}/${LIMITS.fullDescription}`);
console.log(`  release notes     ${length(listing.releaseNotes)}/${LIMITS.releaseNotes}`);
