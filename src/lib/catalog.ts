import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { assertUniqueSlugs, catalogSchema, type Product, type Shop } from './schema';

function publicFile(urlPath: string): string {
  return path.join(process.cwd(), 'public', ...urlPath.split('/').filter(Boolean));
}

function loadCatalog(): { shop: Shop; products: Product[] } {
  const file = path.join(process.cwd(), 'src/data/products.json');
  const parsed = catalogSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  assertUniqueSlugs(parsed.products);

  for (const product of parsed.products) {
    for (const image of [product.image, ...product.gallery]) {
      if (!existsSync(publicFile(image))) {
        throw new Error(`Missing image for "${product.slug}": ${image}`);
      }
    }
  }

  const products = [...parsed.products].sort((a, b) => b.added.localeCompare(a.added));
  return { shop: parsed.shop, products };
}

const catalog = loadCatalog();

export type { Product, Shop };

export const shop: Shop = catalog.shop;

export const products: Product[] = catalog.products;

export const shopCategories = [
  { name: 'Planners', slug: 'planners' },
  { name: 'Journals', slug: 'journals' },
  { name: 'Trackers', slug: 'trackers' },
  { name: 'Home Prints', slug: 'home-prints' },
] as const;

export type ShopCategory = (typeof shopCategories)[number];
export type ShopCategorySlug = ShopCategory['slug'];

export const categories: string[] = shopCategories.map((category) => category.name);

export function categorySlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function categoryBySlug(slug: string): ShopCategory | undefined {
  return shopCategories.find((category) => category.slug === slug);
}

export function productsInCategory(name: string): Product[] {
  return products.filter((product) => product.category === name);
}

export function buyUrl(product: Pick<Product, 'etsyUrl'>): string {
  const listing = product.etsyUrl.trim();
  return listing || shop.etsyShopUrl;
}

export function reminderFileUrl(folder: string): string {
  const base = shop.remindersBaseUrl.endsWith('/')
    ? shop.remindersBaseUrl
    : `${shop.remindersBaseUrl}/`;
  const url = new URL(`${folder}/`, base);
  if (!url.href.startsWith(base)) {
    throw new Error(`Reminder link must stay on ${base}`);
  }
  return url.href;
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(price);
}

export function cardLine(product: Pick<Product, 'name' | 'subtitle' | 'blurb'>): string {
  const source = (product.blurb || product.subtitle || product.name).replace(/…+$/g, '').trim();
  const sentences = source
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  let line = '';
  for (const sentence of sentences) {
    const next = line ? `${line} ${sentence}` : sentence;
    if (line && next.length > 78) break;
    line = next;
    if (line.length >= 28) break;
  }
  if (line.length > 78) {
    line = line.slice(0, 77).replace(/\s+\S*$/, '').trim();
  }
  return line || product.name;
}

export function featuredProduct(): Product {
  return products.find((product) => product.featured) ?? products[0];
}

export function relatedProducts(slug: string, limit = 3): Product[] {
  const current = products.find((product) => product.slug === slug);
  const others = products.filter((product) => product.slug !== slug);
  if (!current) return others.slice(0, limit);
  const same = others.filter((product) => product.category === current.category);
  const rest = others.filter((product) => product.category !== current.category);
  return [...same, ...rest].slice(0, limit);
}

export function productImages(product: Product): string[] {
  return [product.image, ...product.gallery];
}

export function remindersProducts(): Array<Product & { reminders: string }> {
  return products.filter((product): product is Product & { reminders: string } => product.reminders !== null);
}

export function socialImage(image: string): string {
  if (!image.endsWith('.webp')) return image;
  const jpg = image.replace(/\.webp$/, '.jpg');
  return existsSync(publicFile(jpg)) ? jpg : image;
}
