# Stivos

Static site for the Stivos shop. Purchases happen on Etsy.

The product catalog and photos come from the live Etsy shop. Do not edit `src/data/products.json` or `public/products/` by hand.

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

## Sync the catalog from Etsy

1. Create a Seller App at [etsy.com/developers](https://www.etsy.com/developers/your-apps).
2. Copy `.env.example` to `.env`.
3. Set `ETSY_API_KEY` to `keystring:shared_secret`.
4. Run:

```bash
npm run sync
```

The sync writes `src/data/products.json`, `src/data/etsy-state.json`, and the listing photos in `public/products/`. Then run `npm run build` or `npm run dev`.

Shop name, tagline, Pinterest URL, and reminders base URL stay in the `shop` object in `src/data/products.json`. Product names, prices, photos, listing URLs, and categories come from Etsy.

Reminder and demo links are kept when a listing was already on the site. New listings pick them up from the Etsy description or from matching folders on `stivos.github.io`.

## Deploy

Canonical URLs and the sitemap use `site` in `astro.config.mjs`, which is `https://stivos.com`. Change it only if the domain changes.

Vercel serves the static build with no extra configuration. Build command: `npm run build`. Output directory: `dist`.

Run `npm run sync` and commit the generated catalog before a deploy that should show new or updated Etsy listings.

Products are listed newest first, using the Etsy creation date. The homepage hero is the newest product. Categories come from Etsy shop sections.

Reminder files live at `https://stivos.github.io/r/<folder>/`. This site only links there. Do not copy them into this repo.

Colors, type, and logo files are in `BRAND.md`.
