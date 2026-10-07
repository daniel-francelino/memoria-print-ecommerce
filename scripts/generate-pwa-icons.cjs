/**
 * Gera os ícones da PWA a partir do logótipo existente (não regenera o logo):
 * recorta a ilustração (sol, moldura, cato) e assenta-a sobre o fundo Areia.
 * Uso: node scripts/generate-pwa-icons.cjs
 */
const path = require("node:path");
const sharp = require("sharp");

const SOURCE = path.join(__dirname, "../src/assets/logo-memoria-transparent.png");
const OUT = path.join(__dirname, "../public/icons");
const AREIA = { r: 0xf5, g: 0xef, b: 0xe7, alpha: 1 };
// Região da ilustração dentro do logótipo (740x410).
const CROP = { left: 446, top: 25, width: 294, height: 294 };

async function render(size, ratio, file) {
  const inner = Math.round(size * ratio);
  const art = await sharp(SOURCE)
    .extract(CROP)
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: AREIA } })
    .composite([{ input: art, gravity: "center" }])
    .png()
    .toFile(path.join(OUT, file));
  console.log("✓", file);
}

(async () => {
  for (const size of [72, 96, 128, 144, 152, 192, 384, 512]) {
    await render(size, 0.82, `icon-${size}x${size}.png`);
  }
  // Maskable: o conteúdo fica dentro da zona segura (80% central).
  for (const size of [192, 512]) {
    await render(size, 0.62, `icon-maskable-${size}x${size}.png`);
  }
  await render(180, 0.78, "apple-touch-icon.png");
})();
