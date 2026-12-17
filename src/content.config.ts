import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { assertUniqueSlugs, catalogSchema, productSchema } from './lib/schema';

const products = defineCollection({
  loader: file('src/data/products.json', {
    parser: (text) => {
      const data = catalogSchema.parse(JSON.parse(text));
      assertUniqueSlugs(data.products);
      return data.products.map((product) => ({
        ...product,
        id: product.slug,
      }));
    },
  }),
  schema: productSchema.extend({
    id: productSchema.shape.slug.optional(),
  }),
});

export const collections = { products };
