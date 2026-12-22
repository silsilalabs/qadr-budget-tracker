import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { silsilaLocales } from "@silsilalabs/ui/vite-plugin";
import { fillHtml, htmlValues, readBrand, readThemeColors } from "./scripts/brand/brandAssets.ts";
import { buildLegalPages } from "./scripts/store/legalPages.ts";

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

/** Writes the public privacy policy and account deletion pages (see scripts/store/legalPages.ts). */
function legalPages(): Plugin {
  let root = process.cwd();
  return {
    name: "legal-pages",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    generateBundle() {
      for (const [fileName, source] of buildLegalPages(root)) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

/**
 * Lists every built file under /assets in precache.json, so the service worker
 * (public/sw.js) can keep the whole app for offline use, not only pages visited.
 */
function precacheList(): Plugin {
  return {
    name: "precache-list",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((name) => name.startsWith("assets/") && !name.endsWith(".map"))
        .map((name) => `/${name}`)
        .sort();
      this.emitFile({ type: "asset", fileName: "precache.json", source: JSON.stringify(files) });
    },
  };
}

export default defineConfig({
  plugins: [silsilaLocales(), react(), brandHtml(), legalPages(), precacheList()],
  server: { allowedHosts: ["terminal.local"] },
});
