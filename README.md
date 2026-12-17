# Stivos

Static site for the Stivos shop. Purchases happen on Etsy.

## Run locally

```bash
npm install
npm run dev
```

The dev server is http://localhost:4321.

```bash
npm run build
npm run preview
```

`dev` and `build` optimize product images first. The static site is written to `dist/`.

`public/opt/` and `src/generated/` are created by that image step. Do not edit them.

## Deploy

Canonical URLs and the sitemap use `site` in `astro.config.mjs`, which is `https://stivos.com`. Change it only if the domain changes.

Vercel serves the static build with no extra configuration. Build command: `npm run build`. Output directory: `dist`.

## Add a product

1. Create `public/products/<slug>/`.
2. Add `cover.webp` and `cover.jpg`. The jpg is the social share image. Add gallery files such as `02.webp`, `03.webp`, and `04.webp`.
3. Add one object to the `products` array in `src/data/products.json`.
4. Run `npm run dev` or `npm run build`.

Products are listed newest first, using `added` (`YYYY-MM-DD`). The homepage hero is the newest product with `featured` set to `true`. Categories come from the product data.

Leave `etsyUrl` as `""` to send Buy to the Etsy shop until a listing URL is ready. Set `reminders` to the folder name on the reminders site, or `null`.

Reminder files live at `https://stivos.github.io/r/<folder>/`. This site only links there. Do not copy them into this repo.

Colors, type, and logo files are in `BRAND.md`.
