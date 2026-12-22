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

export default defineConfig({
  plugins: [silsilaLocales(), react(), brandHtml(), legalPages()],
  server: { allowedHosts: ["terminal.local"] },
});
