import { readFileSync } from "node:fs";

/** The app's name and wording from brand/brand.config.json, so tests follow a rename. */
export const BRAND = JSON.parse(
  readFileSync(new URL("../brand/brand.config.json", import.meta.url), "utf8"),
) as { name: string; fullName: string; nameAr: string; fullNameAr: string; description: string };
