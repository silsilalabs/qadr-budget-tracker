import type { CapacitorConfig } from "@capacitor/cli";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Name and colours come from the brand/ folder (see BRANDING.md). Capacitor runs from
// the repo root, and plain fs reads keep this file free of imports its loader can't follow.
const brand = JSON.parse(readFileSync(resolve(process.cwd(), "brand/brand.config.json"), "utf8")) as {
  fullName: string;
};
const theme = readFileSync(resolve(process.cwd(), "brand/theme.css"), "utf8");
const lightStart = theme.indexOf(":root {");
const lightTheme = theme.slice(lightStart, theme.indexOf("}", lightStart));
const canvas = lightTheme.match(/--sl-canvas:\s*(#[0-9a-fA-F]{6})/)?.[1] ?? "#FBF7F1";

const config: CapacitorConfig = {
  // The Android package id stays com.silsilalabs.qadr: changing it would make a separate
  // app that can't update the installed one or keep its Play Store listing.
  appId: "com.silsilalabs.qadr",
  appName: brand.fullName,
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  android: {
    backgroundColor: canvas,
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: canvas,
    contentInset: "automatic",
    scheme: "Qadr",
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT",
      backgroundColor: canvas,
    },
  },
};

export default config;
