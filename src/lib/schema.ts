import { z } from 'astro/zod';

const imagePath = z.string().regex(/^\/products\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpe?g|png)$/);

const addedDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Invalid added date');

export const shopSchema = z.object({
  name: z.string().min(1),
  tagline: z.string().min(1),
  etsyShopUrl: z.string().url(),
  pinterestUrl: z.string().url(),
  remindersBaseUrl: z.string().url(),
});

export const productSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().min(1),
  subtitle: z.string().min(1),
  category: z.string().min(1),
  price: z.number().positive(),
  blurb: z.string().min(1),
  highlights: z.array(z.string().min(1)).min(1),
  image: imagePath,
  gallery: z.array(imagePath),
  etsyUrl: z.union([z.literal(''), z.string().url()]),
  etsyListingId: z.number().int().positive().optional(),
  reminders: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .nullable(),
  demoUrl: z.string().url().nullable().optional(),
  featured: z.boolean(),
  added: addedDate,
});

export const catalogSchema = z.object({
  shop: shopSchema,
  products: z.array(productSchema).min(1),
});

export type Shop = z.infer<typeof shopSchema>;
export type Product = z.infer<typeof productSchema>;
export type Catalog = z.infer<typeof catalogSchema>;

export function assertUniqueSlugs(products: Product[]): void {
  const seen = new Set<string>();
  for (const product of products) {
    if (seen.has(product.slug)) {
      throw new Error(`Duplicate product slug "${product.slug}" in products.json`);
    }
    seen.add(product.slug);
  }
}
