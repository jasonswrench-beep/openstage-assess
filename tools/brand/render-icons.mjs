// Draws brand/icons from brand/OpenAssess.svg with a local Chrome or Edge, and writes nothing unless every size is the icon.
//
//   node tools/brand/render-icons.mjs            # writes brand/icons
//   node tools/brand/render-icons.mjs --check    # draws and checks, writes nothing
//
// The set that came with phase 1 (October 2026) was a browser's broken-picture box at every size: a transparent square with
// a grey border and the small torn-page glyph at the top left, which is what a browser draws for an <img> whose file failed
// to load, captured as though it were the picture. Nothing looked at the result, and every viewer that shows transparency
// as white showed an empty square. So this script loads the SVG from its own text (a Blob in the page, never a path the
// browser has to find), waits for the image to decode and stops if it does not, and then holds every file it is about to
// write to what the artwork is: transparent outer corners, the navy tile across the middle, and the orange of the mark.
//
// The browser is the only renderer on a machine with nothing but Node and Windows, which is why one is used at all. Set
// OPENASSESS_BROWSER to its path if it is not in the usual place.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const svgPath = join(root, "brand", "OpenAssess.svg");
const outDir = join(root, "brand", "icons");
const checkOnly = process.argv.includes("--check");

// Every size is drawn from the vector at its own size, except 16, which is reduced from 256 by halving: at 16 the three
// answer rows are thinner than a pixel, and reducing a larger drawing keeps the clipboard and the tick as an even blur
// rather than whichever strokes happen to land on a pixel.
const DIRECT = [24, 32, 48, 64, 128, 256, 512, 1024];
const PNG_FILES = [
  ["16x16.png", 16],
  ["32x32.png", 32],
  ["48x48.png", 48],
  ["128x128.png", 128],
  ["128x128@2x.png", 256],
  ["256x256.png", 256],
  ["512x512.png", 512],
  ["icon.png", 1024],
];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function findBrowser() {
  const named = process.env.OPENASSESS_BROWSER;
  if (named) {
    if (!existsSync(named)) throw new Error(`OPENASSESS_BROWSER names ${named}, which is not there.`);
    return named;
  }
  const candidates = [
    join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) throw new Error("No Chrome or Edge found. Set OPENASSESS_BROWSER to the browser's path.");
  return found;
}

function pageFor(svgText) {
  // The SVG travels as a JSON string inside the script, so the browser never resolves a file name for it.
  return `<!doctype html><meta charset="utf-8"><pre id="out">pending</pre><script>
(async () => {
  const out = document.getElementById("out");
  try {
    const url = URL.createObjectURL(new Blob([${JSON.stringify(svgText)}], { type: "image/svg+xml" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.naturalWidth !== 1024 || img.naturalHeight !== 1024) throw new Error("the SVG decoded at " + img.naturalWidth + " by " + img.naturalHeight + ", not 1024 square");
    const canvases = {};
    const draw = (size, source) => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(source, 0, 0, size, size);
      return c;
    };
    for (const size of ${JSON.stringify(DIRECT)}) canvases[size] = draw(size, img);
    let c = canvases[256];
    for (const size of [128, 64, 32, 16]) c = draw(size, c);
    canvases[16] = c;
    const result = {};
    for (const [size, canvas] of Object.entries(canvases)) result[size] = canvas.toDataURL("image/png");
    out.textContent = "OK" + JSON.stringify(result);
  } catch (error) {
    out.textContent = "FAIL" + String(error && error.message || error);
  }
})();
</script>`;
}

function renderAll(svgText) {
  const work = mkdtempSync(join(tmpdir(), "openassess-icons-"));
  try {
    const page = join(work, "render.html");
    writeFileSync(page, pageFor(svgText));
    const dom = execFileSync(
      findBrowser(),
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${join(work, "profile")}`,
        "--virtual-time-budget=20000",
        "--dump-dom",
        pathToFileURL(page).href,
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
    );
    const start = dom.indexOf('<pre id="out">') + '<pre id="out">'.length;
    // The end of the element, and not a marker word: base64 can hold any word of capitals, and once held "END".
    const end = dom.indexOf("</pre>", start);
    const text = dom.slice(start, end).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    if (text.startsWith("FAIL")) throw new Error(`The browser could not draw the SVG: ${text.slice(4)}`);
    if (!text.startsWith("OK")) throw new Error(`The browser did not finish drawing (the page said "${text.slice(0, 40)}").`);
    const urls = JSON.parse(text.slice(2));
    const pngs = new Map();
    for (const [size, url] of Object.entries(urls)) pngs.set(Number(size), Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
    return pngs;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// A plain PNG reader for what a canvas writes (8-bit RGBA, not interlaced), so the check reads the bytes that will be
// written and not the browser's own account of them.
function decodePng(png) {
  if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("not a PNG");
  let offset = 8;
  let width = 0;
  let height = 0;
  const data = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    if (type === "IHDR") {
      width = png.readUInt32BE(offset + 8);
      height = png.readUInt32BE(offset + 12);
      if (png[offset + 16] !== 8 || png[offset + 17] !== 6 || png[offset + 20] !== 0) throw new Error("not 8-bit RGBA, or interlaced");
    }
    if (type === "IDAT") data.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x];
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const corner = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const pl = Math.abs(p - left);
        const pu = Math.abs(p - up);
        const pc = Math.abs(p - corner);
        predicted = pl <= pu && pl <= pc ? left : pu <= pc ? up : corner;
      }
      pixels[y * stride + x] = (value + predicted) & 255;
    }
  }
  return { width, height, pixels };
}

// What the artwork is, in numbers that a broken-picture box, an empty canvas or a drawing flattened onto white all fail.
function checkIcon(size, image) {
  const problems = [];
  if (image.width !== size || image.height !== size) problems.push(`it is ${image.width} by ${image.height}`);
  const at = (x, y) => image.pixels.subarray((y * size + x) * 4, (y * size + x) * 4 + 4);
  // The tile's corner radius is 16 percent of its side, so at 16 and 24 px the curve still covers a little of the corner
  // pixel and a correct drawing leaves it faintly opaque. A quarter is the most it can be; a flattened drawing has all.
  for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
    if (at(x, y)[3] > 64) problems.push(`the corner at ${x},${y} is not transparent (alpha ${at(x, y)[3]})`);
  }
  let opaque = 0;
  let navy = 0;
  let orange = 0;
  for (let i = 0; i < image.pixels.length; i += 4) {
    const [r, g, b, a] = image.pixels.subarray(i, i + 4);
    if (a === 255) opaque++;
    if (a > 200 && r < 40 && g < 50 && b > 30 && b < 80) navy++;
    if (a > 200 && r > 200 && g > 100 && g < 190 && b < 120) orange++;
  }
  const area = size * size;
  const percent = (n) => Math.round((100 * n) / area);
  // At 16 px most of the mark's strokes are thinner than a pixel and blend with the navy, so less of it is pure orange.
  const orangeLeast = size < 24 ? 0.02 : 0.05;
  if (opaque < area * 0.9) problems.push(`only ${percent(opaque)} percent of it is opaque, where the tile fills nearly all`);
  if (navy < area * 0.4) problems.push(`only ${percent(navy)} percent of it is the navy of the tile`);
  if (orange < area * orangeLeast) problems.push(`only ${percent(orange)} percent of it is the orange of the mark`);
  const middle = at(size >> 1, size >> 1);
  if (middle[3] !== 255) problems.push("the middle is not opaque");
  if (process.argv.includes("--verbose")) {
    console.log(`${size} px: ${percent(opaque)}% opaque, ${percent(navy)}% navy, ${percent(orange)}% orange, corner alpha ${at(0, 0)[3]}`);
  }
  return problems;
}

function bmpEntry(image) {
  // A 32-bit BMP icon image: the header gives twice the height (colour and mask), the rows run bottom up in BGRA, and the
  // one-bit mask follows, set where the pixel is fully transparent, for anything that ignores the alpha channel.
  const size = image.width;
  const maskStride = Math.ceil(size / 32) * 4;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(size * size * 4 + maskStride * size, 20);
  const colour = Buffer.alloc(size * size * 4);
  const mask = Buffer.alloc(maskStride * size);
  for (let y = 0; y < size; y++) {
    const row = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = (row * size + x) * 4;
      colour[to] = image.pixels[from + 2];
      colour[to + 1] = image.pixels[from + 1];
      colour[to + 2] = image.pixels[from];
      colour[to + 3] = image.pixels[from + 3];
      if (image.pixels[from + 3] === 0) mask[row * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([header, colour, mask]);
}

function buildIco(pngs, images) {
  // The sizes below 256 as BMP and 256 as PNG, the layout Windows has read since Vista and installers expect.
  const entries = ICO_SIZES.map((size) => (size === 256 ? pngs.get(256) : bmpEntry(images.get(size))));
  const directory = Buffer.alloc(6 + 16 * entries.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(entries.length, 4);
  let offset = directory.length;
  ICO_SIZES.forEach((size, i) => {
    const at = 6 + 16 * i;
    directory[at] = size === 256 ? 0 : size;
    directory[at + 1] = size === 256 ? 0 : size;
    directory.writeUInt16LE(1, at + 4);
    directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(entries[i].length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += entries[i].length;
  });
  return Buffer.concat([directory, ...entries]);
}

const pngs = renderAll(readFileSync(svgPath, "utf8"));
const images = new Map();
const failures = [];
for (const [size, png] of pngs) {
  const image = decodePng(png);
  images.set(size, image);
  const problems = checkIcon(size, image);
  if (problems.length > 0) failures.push(`${size} px: ${problems.join("; ")}`);
}
if (failures.length > 0) {
  console.error("Nothing was written, because the drawing is not the icon:\n  " + failures.join("\n  "));
  process.exit(1);
}

const ico = buildIco(pngs, images);
if (checkOnly) {
  console.log(`Every size draws as the icon (${[...pngs.keys()].sort((a, b) => a - b).join(", ")} px). Nothing was written.`);
} else {
  for (const [name, size] of PNG_FILES) writeFileSync(join(outDir, name), pngs.get(size));
  writeFileSync(join(outDir, "icon.ico"), ico);
  console.log(`Wrote ${PNG_FILES.length} PNGs and icon.ico (${ICO_SIZES.join(", ")}) to brand/icons, each checked as the icon.`);
}
