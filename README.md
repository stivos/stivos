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

The sync writes `src/data/products.json`, `src/data/etsy-state.json`, and the listing photos in `public/products/`. It updates those files only. A running `preview` server, an old `dist/` build, and the live site keep showing the previous catalog until you rebuild.

Shop name, tagline, Pinterest URL, and reminders base URL stay in the `shop` object in `src/data/products.json`. Product names, prices, photos, listing URLs, and categories come from Etsy.

Reminder and demo links are kept when a listing was already on the site. New listings, and listings that still have no reminder link, pick them up from the Etsy description or from matching folders on `stivos.github.io`.

### After you add or change a listing on Etsy

1. Run `npm run sync`.
2. Rebuild the site so the shop can load the new catalog:

```bash
npm run build
npm run preview
```

Use `npm run dev` if you are checking locally instead. Then refresh the browser.

3. Commit the generated catalog and photos, then push so the deploy can pick them up.

If the shop still shows the old products, the sync files are in place and the site still needs that rebuild. If `preview` says another server is already running, stop it with `npx astro preview stop`, then start preview again from the new build.

## Deploy

Canonical URLs and the sitemap use `site` in `astro.config.mjs`, which is `https://stivos.vercel.app`. Change it only if the site moves to another address.

Vercel serves the static build with no extra configuration. Build command: `npm run build`. Output directory: `dist`.

Run `npm run sync`, commit the generated catalog and photos, and push before a deploy that should show new or updated Etsy listings. Vercel builds from those committed files.

Products are listed newest first, using the Etsy creation date. The homepage hero is the newest product. Categories come from Etsy shop sections. During `npm run sync`, each listing's `shop_section_id` is mapped to its section title from `GET /v3/application/shops/{shop_id}/sections`. Wall Art, Journals, and Trackers sections are kept as-is, and a section still titled Home Prints is saved as Wall Art. Other listings use the first part of the Etsy title: `journal` goes to Journals, `tracker` goes to Trackers, `wall art` goes to Wall Art, and everything else stays Planners. A newer listing whose short name matches one already on the site keeps a separate page address, and the older page keeps its address. Listings with no section are saved as Planners and logged as a warning. The shop nav uses Planners, Journals, Trackers, and Wall Art.

Reminder files live at `https://stivos.github.io/r/<folder>/`. This site only links there. Do not copy them into this repo.

Colors, type, and logo files are in `BRAND.md`.
