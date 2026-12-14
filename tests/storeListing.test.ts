import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { ROOT, readBrand } from "../scripts/brand/brandAssets.ts";
import { LIMITS, currentListing, listingProblems, readListingSource, renderListing } from "../scripts/store/listing.ts";

test("the Play Store listing fits Google Play's limits with the current name", () => {
  assert.deepEqual(listingProblems(currentListing()), []);
});

test("the listing still fits after a rename to a longer name", () => {
  const listing = renderListing(readListingSource(), { name: "Mizaniyati", fullName: "Mizaniyati Budget Tracker" });
  assert.deepEqual(listingProblems(listing), []);
  assert.ok([...listing.title].length <= LIMITS.title);
});

test("the listing text never hard-codes the app's name", () => {
  const raw = readFileSync(join(ROOT, "store/listing.json"), "utf8");
  const { name } = readBrand();
  assert.ok(!new RegExp(`\\b${name}\\b`).test(raw), `store/listing.json should use {app} instead of "${name}"`);
});

test("the pasted listing files match the listing source", () => {
  const listing = currentListing();
  const dir = join(ROOT, "store/out/listing", listing.language);
  const read = (file: string) => readFileSync(join(dir, file), "utf8").replace(/\n$/, "");
  assert.equal(read("title.txt"), listing.title, "run npm run store:listing");
  assert.equal(read("short_description.txt"), listing.shortDescription, "run npm run store:listing");
  assert.equal(read("full_description.txt"), listing.fullDescription, "run npm run store:listing");
  assert.equal(read("release_notes.txt"), listing.releaseNotes, "run npm run store:listing");
});

test("a too-long title falls back to a shorter one", () => {
  const listing = renderListing(readListingSource(), { name: "A".repeat(20), fullName: "B".repeat(20) });
  assert.equal(listing.title, "B".repeat(20));
});
