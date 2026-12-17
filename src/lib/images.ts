import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface OptimizedImage {
  src: string;
  srcset: string;
  width: number;
  height: number;
}

interface ManifestEntry extends OptimizedImage {
  card?: OptimizedImage;
  thumb: OptimizedImage;
}

export interface PreloadImage extends OptimizedImage {
  sizes: string;
}

export const sizes = {
  hero: '(min-width: 960px) 520px, calc(100vw - 48px)',
  card: '(min-width: 1000px) 360px, (min-width: 700px) 46vw, calc(100vw - 48px)',
  gallery: '(min-width: 960px) 640px, calc(100vw - 48px)',
  thumb: '72px',
} as const;

const manifestPath = path.join(process.cwd(), 'src/generated/images.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, ManifestEntry>;

export function optimizedImage(src: string, crop: 'full' | 'card' | 'thumb' = 'full'): OptimizedImage {
  const image = manifest[src];
  if (!image) {
    throw new Error(`Missing optimized image for ${src}. Run npm run images.`);
  }
  if (crop === 'full') return image;
  const variant = image[crop];
  if (!variant) throw new Error(`Missing ${crop} image for ${src}.`);
  return variant;
}
