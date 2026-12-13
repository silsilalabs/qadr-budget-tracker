// Fills the Play Store listing text in store/listing.json with the app's name from
// brand/brand.config.json and checks it against Google Play's length limits.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readBrand, type Brand } from "../brand/brandAssets.ts";

/** Google Play store listing limits, in characters. */
export const LIMITS = { title: 30, shortDescription: 80, fullDescription: 4000, releaseNotes: 500 } as const;

export interface ListingSource {
  language: string;
  titles: string[];
  shortDescription: string;
  fullDescription: string[];
  screenshots: { id: string; caption: string }[];
  featureGraphic: { headline: string; subline: string };
  releaseNotes: string;
}

export interface Listing {
  language: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  screenshots: { id: string; caption: string }[];
  featureGraphic: { headline: string; subline: string };
  releaseNotes: string;
}

export function readListingSource(root = ROOT): ListingSource {
  return JSON.parse(readFileSync(join(root, "store/listing.json"), "utf8")) as ListingSource;
}

export function fill(text: string, brand: Pick<Brand, "name" | "fullName">): string {
  return text.replaceAll("{appFull}", brand.fullName).replaceAll("{app}", brand.name);
}

/** Play counts characters as the user sees them, so count code points, not UTF-16 units. */
export function length(text: string): number {
  return [...text].length;
}

export function renderListing(source: ListingSource, brand: Pick<Brand, "name" | "fullName">): Listing {
  const titles = source.titles.map((t) => fill(t, brand));
  const title = titles.find((t) => length(t) <= LIMITS.title) ?? titles[titles.length - 1];
  return {
    language: source.language,
    title,
    shortDescription: fill(source.shortDescription, brand),
    fullDescription: source.fullDescription.map((line) => fill(line, brand)).join("\n"),
    screenshots: source.screenshots.map((s) => ({ id: s.id, caption: fill(s.caption, brand) })),
    featureGraphic: {
      headline: fill(source.featureGraphic.headline, brand),
      subline: fill(source.featureGraphic.subline, brand),
    },
    releaseNotes: fill(source.releaseNotes, brand),
  };
}

/** Returns one line per problem; an empty list means the listing can be pasted into Play Console as is. */
export function listingProblems(listing: Listing): string[] {
  const problems: string[] = [];
  const check = (field: keyof typeof LIMITS, text: string) => {
    if (!text.trim()) problems.push(`${field} is empty`);
    if (length(text) > LIMITS[field]) problems.push(`${field} is ${length(text)} characters (limit ${LIMITS[field]})`);
  };
  check("title", listing.title);
  check("shortDescription", listing.shortDescription);
  check("fullDescription", listing.fullDescription);
  check("releaseNotes", listing.releaseNotes);
  const all = [listing.title, listing.shortDescription, listing.fullDescription, listing.releaseNotes,
    ...listing.screenshots.map((s) => s.caption), listing.featureGraphic.headline, listing.featureGraphic.subline];
  for (const text of all) {
    const left = text.match(/\{[A-Za-z]+\}/);
    if (left) problems.push(`placeholder ${left[0]} was not filled in: "${text.slice(0, 40)}"`);
  }
  // Play's metadata policy rejects ranking and price claims in the title and short description.
  const banned = /\b(best|#1|number one|top|free|sale|discount|new|hot)\b/i;
  for (const [field, text] of [["title", listing.title], ["shortDescription", listing.shortDescription]] as const) {
    const hit = text.match(banned);
    if (hit) problems.push(`${field} uses "${hit[0]}", which Play's metadata policy doesn't allow there`);
  }
  if (/\p{Extended_Pictographic}/u.test(listing.title)) problems.push("title has an emoji");
  if (listing.screenshots.length < 2 || listing.screenshots.length > 8) {
    problems.push(`Play takes 2 to 8 phone screenshots; the listing has ${listing.screenshots.length}`);
  }
  for (const s of listing.screenshots) {
    if (!/^[0-9]{2}-[a-z-]+$/.test(s.id)) problems.push(`screenshot id "${s.id}" should look like 01-home`);
    if (length(s.caption) > 40) problems.push(`caption "${s.caption}" is longer than 40 characters and won't fit on one line`);
  }
  return problems;
}

export function currentListing(root = ROOT): Listing {
  return renderListing(readListingSource(root), readBrand(root));
}
