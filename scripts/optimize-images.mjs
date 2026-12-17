import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const PIPELINE = '3';
const root = process.cwd();
const dataPath = path.join(root, 'src/data/products.json');
const outRoot = path.join(root, 'public/opt');
const genDir = path.join(root, 'src/generated');
const manifestPath = path.join(genDir, 'images.json');
const stampPath = path.join(genDir, 'stamp.json');
const fullWidths = [480, 800, 1200];
const cardWidths = [480, 800];

const data = JSON.parse(readFileSync(dataPath, 'utf8'));
const jobs = [];

for (const product of data.products) {
  jobs.push({ src: product.image, card: true });
  for (const image of product.gallery ?? []) jobs.push({ src: image, card: false });
}

function hashFile(file) {
  return createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 10);
}

const signature = {
  pipeline: PIPELINE,
  files: jobs.map((job) => {
    const abs = path.join(root, 'public', ...job.src.split('/').filter(Boolean));
    if (!existsSync(abs)) throw new Error(`Missing product image: ${job.src}`);
    return `${job.src}:${job.card}:${hashFile(abs)}`;
  }),
};

if (existsSync(stampPath) && existsSync(manifestPath) && existsSync(outRoot)) {
  const previous = JSON.parse(readFileSync(stampPath, 'utf8'));
  if (JSON.stringify(previous) === JSON.stringify(signature)) {
    console.log('product images are up to date');
    process.exit(0);
  }
}

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(genDir, { recursive: true });

function outputPath(src, folder, hash) {
  const parts = src.split('/').filter(Boolean);
  const filename = parts.pop().replace(/\.(webp|jpe?g|png)$/i, '');
  const rel = path.posix.join('opt', folder, ...parts, `${filename}-${hash}.webp`);
  return {
    rel,
    abs: path.join(root, 'public', ...rel.split('/')),
    url: `/${rel}`,
  };
}

async function writeWebp(input, abs, resize) {
  mkdirSync(path.dirname(abs), { recursive: true });
  await sharp(input).resize(resize).webp({ quality: 80, effort: 5 }).toFile(abs);
  return sharp(abs).metadata();
}

const manifest = {};

for (const job of jobs) {
  const input = path.join(root, 'public', ...job.src.split('/').filter(Boolean));
  const hash = hashFile(input);
  const meta = await sharp(input).metadata();
  const widths = [...new Set(fullWidths.map((width) => Math.min(width, meta.width)))].sort((a, b) => a - b);
  const variants = [];

  for (const width of widths) {
    const out = outputPath(job.src, `w${width}`, hash);
    const saved = await writeWebp(input, out.abs, { width, withoutEnlargement: true });
    variants.push({ url: out.url, width: saved.width });
  }

  const entry = {
    src: variants.at(-1).url,
    srcset: variants.map((variant) => `${variant.url} ${variant.width}w`).join(', '),
    width: meta.width,
    height: meta.height,
  };

  const thumb = outputPath(job.src, 'thumb', hash);
  const thumbMeta = await writeWebp(input, thumb.abs, {
    width: 144,
    height: 144,
    fit: 'cover',
    position: 'centre',
  });
  entry.thumb = {
    src: thumb.url,
    srcset: `${thumb.url} ${thumbMeta.width}w`,
    width: thumbMeta.width,
    height: thumbMeta.height,
  };

  if (job.card) {
    const cards = [];
    for (const width of cardWidths) {
      const height = Math.round((width * 5) / 4);
      const out = outputPath(job.src, `card${width}`, `${hash}-p${PIPELINE}`);
      const saved = await writeWebp(input, out.abs, {
        width,
        height,
        fit: 'cover',
        position: 'attention',
      });
      cards.push({ url: out.url, width: saved.width, height: saved.height });
    }
    const largest = cards.at(-1);
    entry.card = {
      src: largest.url,
      srcset: cards.map((variant) => `${variant.url} ${variant.width}w`).join(', '),
      width: largest.width,
      height: largest.height,
    };
  }

  manifest[job.src] = entry;
}

writeFileSync(manifestPath, JSON.stringify(manifest));
writeFileSync(stampPath, JSON.stringify(signature));
console.log(`optimized ${Object.keys(manifest).length} product images`);
