/**
 * Optimizes every image under a target directory (default
 * src/assets/collections/): caps dimensions at 1200px on the long edge and
 * re-encodes as WebP, replacing the original file. Run this after adding raw
 * images (from Pinterest or anywhere else) and before importing them —
 * update those imports to the resulting .webp filenames.
 *
 * Usage: node scripts/optimize-collection-images.cjs [dir]
 * Requires the `sharp` devDependency (already in package.json).
 */
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const targetDir = process.argv[2] || "src/assets/collections";
const SOURCE_EXTENSIONS = /\.(jpe?g|png)$/i;

function walk(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walk(p));
    else if (SOURCE_EXTENSIONS.test(entry.name)) out.push(p);
  }
  return out;
}

(async () => {
  const files = walk(targetDir);
  let totalBefore = 0;
  let totalAfter = 0;
  for (const file of files) {
    const before = fs.statSync(file).size;
    const buf = await sharp(file)
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const webpPath = file.replace(SOURCE_EXTENSIONS, ".webp");
    // Write to a temp file then rename over the target — writing straight
    // back to the path sharp just read from can hit a Windows file-lock
    // error since the read handle isn't always released by then.
    const tmp = webpPath + ".tmp";
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, webpPath);
    if (webpPath !== file) fs.unlinkSync(file);
    totalBefore += before;
    totalAfter += buf.length;
    console.log(
      file,
      (before / 1024).toFixed(0) + "KB -> " + (buf.length / 1024).toFixed(0) + "KB (webp)",
    );
  }
  console.log("---");
  console.log(
    "TOTAL",
    (totalBefore / 1024 / 1024).toFixed(2) +
      "MB -> " +
      (totalAfter / 1024 / 1024).toFixed(2) +
      "MB",
  );
})();
