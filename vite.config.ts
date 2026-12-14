import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fillHtml, htmlValues, readBrand, readThemeColors } from "./scripts/brand/brandAssets.ts";

/** Fills the %BRAND_…% placeholders in index.html from the brand/ folder. */
function brandHtml(): Plugin {
  let root = process.cwd();
  return {
    name: "brand-html",
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml(html) {
      return fillHtml(html, htmlValues(readBrand(root), readThemeColors(root)));
    },
  };
}

export default defineConfig({
  plugins: [react(), brandHtml()],
  server: { allowedHosts: ["terminal.local"] },
});
