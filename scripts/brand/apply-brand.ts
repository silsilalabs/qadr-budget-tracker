// `npm run brand`: writes every file that carries the app's name, logo and colours from
// the brand/ folder. Text files are always written. PNG icons, splash screens and the
// link preview image are drawn with rsvg-convert (librsvg) when it is installed; the
// "Brand assets" GitHub workflow runs this with it and commits the images for you.
//
//   npm run brand                    write everything it can
//   npm run brand -- --images        fail if the images can't be drawn here
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  ROOT,
  STAMP_PATH,
  rasterInputsHash,
  readBrand,
  readThemeColors,
  textOutputs,
  type Brand,
  type ThemeColors,
} from "./brandAssets.ts";

const requireImages = process.argv.includes("--images");

function write(path: string, content: string | Buffer): boolean {
  const full = join(ROOT, path);
  let current: Buffer | null = null;
  try {
    current = readFileSync(full);
  } catch {
    current = null;
  }
  const next = typeof content === "string" ? Buffer.from(content) : content;
  if (current && current.equals(next)) return false;
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, next);
  return true;
}

let changed = 0;
for (const [path, content] of textOutputs()) {
  if (write(path, content)) {
    changed += 1;
    console.log(`updated ${path}`);
  }
}

const stampPath = join(ROOT, STAMP_PATH);
const hash = rasterInputsHash();
let stamp = "";
try {
  stamp = readFileSync(stampPath, "utf8").trim();
} catch {
  stamp = "";
}

const hasRsvg = spawnSync("rsvg-convert", ["--version"], { encoding: "utf8" }).status === 0;

if (stamp === hash) {
  console.log(changed ? `Brand files updated (${changed}). Images already match.` : "Brand files already up to date.");
  process.exit(0);
}

if (!hasRsvg) {
  const message =
    "The logo, colours or name changed, so the PNG icons need redrawing, but rsvg-convert isn't installed here.\n" +
    "Push the change and the \"Brand assets\" GitHub workflow redraws and commits them, or install librsvg\n" +
    "(apt install librsvg2-bin, brew install librsvg, or choco install rsvg-convert) and run `npm run brand` again.";
  if (requireImages) {
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
  process.exit(0);
}

drawImages(readBrand(), readThemeColors());
writeFileSync(stampPath, `${hash}\n`);
console.log("Redrew icons, splash screens and the link preview image.");

function drawImages(brand: Brand, colors: ThemeColors) {
  const logo = readFileSync(join(ROOT, "brand", brand.logo), "utf8");
  const maskable = readFileSync(join(ROOT, "brand", brand.logoMaskable), "utf8");
  const temp = mkdtempSync(join(tmpdir(), "brand-"));
  try {
    const render = (path: string, svg: string, width: number, height = width) => {
      const input = join(temp, "in.svg");
      writeFileSync(input, svg);
      const output = join(ROOT, path);
      mkdirSync(dirname(output), { recursive: true });
      const result = spawnSync("rsvg-convert", ["-w", String(width), "-h", String(height), "-o", output, input], {
        encoding: "utf8",
      });
      if (result.status !== 0) throw new Error(`rsvg-convert failed for ${path}: ${result.stderr}`);
    };

    // Web: install icons, home screen icon on iPhone.
    render("public/icons/icon-192.png", logo, 192);
    render("public/icons/icon-512.png", logo, 512);
    render("public/icons/icon-maskable-192.png", maskable, 192);
    render("public/icons/icon-maskable-512.png", maskable, 512);
    render("public/icons/apple-touch-icon.png", maskable, 180);

    // Link preview (1200x630): logo over the page colour with the full name under it.
    render(
      "public/og.png",
      canvas(1200, 630, colors.canvas, [
        place(logo, 495, 105, 210),
        `<text x="600" y="445" text-anchor="middle" font-family="Inter, 'DejaVu Sans', Arial, sans-serif" font-size="56" font-weight="500" fill="${colors.iconBg}">${escapeText(brand.fullName)}</text>`,
      ]),
      1200,
      630,
    );

    // Android launcher icons: legacy square, round, and the adaptive foreground. The
    // foreground draws the maskable logo at 82.5 of 108dp so its safe zone fills the
    // part every launcher mask shows; brand/theme.css --sl-icon-bg fills behind it.
    const densities: [string, number][] = [
      ["mdpi", 1],
      ["hdpi", 1.5],
      ["xhdpi", 2],
      ["xxhdpi", 3],
      ["xxxhdpi", 4],
    ];
    for (const [density, scale] of densities) {
      const dir = `android/app/src/main/res/mipmap-${density}`;
      render(`${dir}/ic_launcher.png`, logo, 48 * scale);
      render(`${dir}/ic_launcher_round.png`, round(maskable), 48 * scale);
      render(`${dir}/ic_launcher_foreground.png`, canvas(108, 108, null, [place(maskable, 12.75, 12.75, 82.5)]), 108 * scale);
    }

    // Android splash screens: logo in the middle of the page colour.
    const splash: [string, number, number][] = [
      ["drawable", 480, 320],
      ["drawable-land-mdpi", 480, 320],
      ["drawable-land-hdpi", 800, 480],
      ["drawable-land-xhdpi", 1280, 720],
      ["drawable-land-xxhdpi", 1600, 960],
      ["drawable-land-xxxhdpi", 1920, 1280],
      ["drawable-port-mdpi", 320, 480],
      ["drawable-port-hdpi", 480, 800],
      ["drawable-port-xhdpi", 720, 1280],
      ["drawable-port-xxhdpi", 960, 1600],
      ["drawable-port-xxxhdpi", 1280, 1920],
    ];
    for (const [dir, width, height] of splash) {
      const size = Math.round(Math.min(width, height) * 0.25);
      render(
        `android/app/src/main/res/${dir}/splash.png`,
        canvas(width, height, colors.canvas, [place(logo, (width - size) / 2, (height - size) / 2, size)]),
        width,
        height,
      );
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Puts an SVG document inside another at (x, y), size x size. */
function place(svg: string, x: number, y: number, size: number): string {
  const body = svg.replace(/<\?xml[^>]*\?>/, "").trim();
  return body.replace(/<svg\b([^>]*)>/, (_whole, attrs: string) => {
    const cleaned = attrs.replace(/\s(width|height|x|y)="[^"]*"/g, "");
    return `<svg${cleaned} x="${x}" y="${y}" width="${size}" height="${size}">`;
  });
}

function canvas(width: number, height: number, background: string | null, children: string[]): string {
  const fill = background ? `<rect width="${width}" height="${height}" fill="${background}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${fill}${children.join("")}</svg>`;
}

function round(svg: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs><clipPath id="brand-round"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#brand-round)">${place(svg, 0, 0, 100)}</g></svg>`;
}
