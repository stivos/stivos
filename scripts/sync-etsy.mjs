import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const catalogPath = path.join(root, 'src/data/products.json');
const statePath = path.join(root, 'src/data/etsy-state.json');
const productsRoot = path.join(root, 'public/products');
const apiBase = 'https://openapi.etsy.com/v3/application';
const pagesApi = 'https://api.github.com/repos/stivos/stivos.github.io/contents';

loadEnvFiles(['.env', '.env.local']);

const apiKey = requiredEnv('ETSY_API_KEY');
if (!apiKey.includes(':')) {
  throw new Error('ETSY_API_KEY must be keystring:shared_secret');
}

const shopName = process.env.ETSY_SHOP_NAME?.trim() || 'Stivos';
const previousCatalog = readJson(catalogPath, { shop: defaultShop(shopName), products: [] });
const previousState = readJson(statePath, { listings: {} });
const previousByListingId = indexPreviousProducts(previousCatalog.products, previousState);

const shopId = await resolveShopId();
const [listings, sections, reminderFolders, demoFolders] = await Promise.all([
  fetchActiveListings(shopId),
  fetchShopSections(shopId),
  listGithubFolders('r'),
  listGithubFolders('demo'),
]);

if (listings.length === 0) {
  throw new Error(`No active listings found for shop ${shopId}`);
}

const sectionNames = new Map(sections.map((section) => [section.shop_section_id, section.title]));
const previousMatches = matchPreviousProducts(listings, previousByListingId, previousCatalog.products);
const reminderPages = await loadReminderPages(reminderFolders);
// Keep addresses already published. A newer listing with the same short name must not take them.
const reservedSlugs = new Set();
const reservedNames = new Set();
for (const listing of listings) {
  const previous = previousMatches.get(listing.listing_id);
  if (previous?.slug) reservedSlugs.add(previous.slug);
  if (previous?.name) reservedNames.add(previous.name);
}
const usedSlugs = new Set(reservedSlugs);
const usedNames = new Set(reservedNames);
const nextState = { shopId, syncedAt: new Date().toISOString(), listings: {} };
const products = [];
const listingById = new Map(listings.map((listing) => [listing.listing_id, listing]));
const shortNameCounts = new Map();
for (const listing of listings) {
  const shortName = listingCopy(listing).name;
  shortNameCounts.set(shortName, (shortNameCounts.get(shortName) || 0) + 1);
}
const shortNameOwner = new Map();
for (const listing of [...listings].sort((a, b) => listingDate(a).localeCompare(listingDate(b)) || a.listing_id - b.listing_id)) {
  const shortName = listingCopy(listing).name;
  if ((shortNameCounts.get(shortName) || 0) > 1 && !shortNameOwner.has(shortName)) {
    shortNameOwner.set(shortName, listing.listing_id);
  }
}

for (const listing of listings) {
  const previous = previousMatches.get(listing.listing_id) || null;
  const copy = listingCopy(listing);
  const name = listingName(listing, copy.name, previous, usedNames, shortNameOwner);
  usedNames.add(name);
  const slugBase =
    previous?.slug ||
    (name === copy.name ? slugFromTitle(name) : slugFromTitle(`${copy.name} ${name}`));
  const slug = previous?.slug || uniqueSlug(slugBase, listing.listing_id, usedSlugs);
  const images = await syncListingImages(listing, slug, previousState.listings?.[String(listing.listing_id)]);
  const extras = await productExtras({
    listing,
    slug,
    previous,
    demoFolders,
  });

  products.push({
    slug,
    name,
    subtitle: copy.subtitle,
    category: listingCategory(listing, sectionNames),
    price: listingPrice(listing),
    blurb: copy.blurb,
    highlights: copy.highlights,
    image: images.cover,
    gallery: images.gallery,
    etsyUrl: listing.url,
    etsyListingId: listing.listing_id,
    reminders: extras.reminders,
    ...(extras.demoUrl ? { demoUrl: extras.demoUrl } : {}),
    featured: true,
    added: listingDate(listing),
  });

  nextState.listings[String(listing.listing_id)] = {
    slug,
    updated: listing.updated_timestamp || listing.last_modified_timestamp || null,
    images: images.ids,
  };
}

assignReminderFolders(products, listingById, reminderPages);

products.sort((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name));
removeStaleProductFolders(new Set(products.map((product) => product.slug)));

const catalog = {
  shop: {
    ...defaultShop(shopName),
    ...previousCatalog.shop,
    etsyShopUrl: previousCatalog.shop?.etsyShopUrl || `https://www.etsy.com/shop/${shopName}`,
  },
  products,
};

writeJson(catalogPath, catalog);
writeJson(statePath, nextState);
console.log(`synced ${products.length} Etsy listings into src/data/products.json`);

function defaultShop(name) {
  return {
    name: 'Stivos',
    tagline: 'Calm, organized living.',
    etsyShopUrl: `https://www.etsy.com/shop/${name}`,
    pinterestUrl: 'https://www.pinterest.com/stivos_shop/',
    remindersBaseUrl: 'https://stivos.github.io/r/',
  };
}

function loadEnvFiles(files) {
  for (const file of files) {
    const abs = path.join(root, file);
    if (!existsSync(abs)) continue;
    for (const line of readFileSync(abs, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Set ${name} in .env. See .env.example.`);
  }
  return value;
}

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function listingIdFromUrl(url) {
  const match = String(url || '').match(/\/listing\/(\d+)/);
  return match ? Number(match[1]) : null;
}

function indexPreviousProducts(products, state) {
  const map = new Map();
  for (const product of products) {
    const listingId = product.etsyListingId || listingIdFromUrl(product.etsyUrl);
    if (listingId) map.set(listingId, product);
  }
  for (const [listingId, entry] of Object.entries(state.listings || {})) {
    const product = products.find((item) => item.slug === entry.slug);
    if (product) map.set(Number(listingId), product);
  }
  return map;
}

function matchPreviousProducts(listings, byListingId, products) {
  const matches = new Map();
  const used = new Set();

  for (const listing of listings) {
    const previous = byListingId.get(listing.listing_id);
    if (!previous) continue;
    matches.set(listing.listing_id, previous);
    used.add(previous.slug);
  }

  const unmatchedListings = listings.filter((listing) => !matches.has(listing.listing_id));
  const unmatchedProducts = products.filter((product) => !used.has(product.slug));
  const candidates = [];

  for (const listing of unmatchedListings) {
    for (const product of unmatchedProducts) {
      const score = previousMatchScore(listing, product);
      if (score >= 6) candidates.push({ listingId: listing.listing_id, slug: product.slug, score, product });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const claimedListings = new Set(matches.keys());
  const claimedSlugs = new Set(used);

  for (const candidate of candidates) {
    if (claimedListings.has(candidate.listingId) || claimedSlugs.has(candidate.slug)) continue;
    matches.set(candidate.listingId, candidate.product);
    claimedListings.add(candidate.listingId);
    claimedSlugs.add(candidate.slug);
  }

  return matches;
}

function previousMatchScore(listing, product) {
  const title = normalize(listing.title);
  const description = normalize(listing.description);
  const name = normalize(product.name);
  const blurbStart = normalize(product.blurb).split(' ').slice(0, 6).join(' ');
  let score = 0;

  if (blurbStart.length > 12 && description.includes(blurbStart)) score += 10;
  if (name && (title.includes(name) || name.includes(title))) score += 8;

  const titleTokens = new Set(title.split(' ').filter((token) => token.length > 3));
  for (const token of name.split(' ').filter((item) => item.length > 3)) {
    if (titleTokens.has(token)) score += 1;
  }

  try {
    if (Math.abs((product.price || 0) - listingPrice(listing)) < 0.001) score += 1;
  } catch {
    // Ignore listings with incomplete price data during matching.
  }

  return score;
}

function listingCategory(listing, sectionNames) {
  const sectionId = listing.shop_section_id;
  const section = sectionId == null ? null : sectionNames.get(sectionId);
  // The Etsy section may still use the old "Home Prints" title.
  if (section === 'Wall Art' || section === 'Home Prints') return 'Wall Art';
  if (section === 'Journals' || section === 'Trackers') return section;

  const lead = normalize(cleanText(listing.title).split(',')[0]);
  if (/\bjournals?\b/.test(lead)) return 'Journals';
  if (/\btrackers?\b/.test(lead)) return 'Trackers';
  if (/\bwall art\b/.test(lead)) return 'Wall Art';

  if (section === 'Planners') return 'Planners';

  if (!section) {
    console.warn(
      `Listing ${listing.listing_id} (${listing.title || 'untitled'}) has no shop section; using Planners`,
    );
    return 'Planners';
  }

  console.warn(
    `Listing ${listing.listing_id} (${listing.title || 'untitled'}) is in "${section}"; using Planners`,
  );
  return 'Planners';
}

async function resolveShopId() {
  const fromEnv = process.env.ETSY_SHOP_ID?.trim();
  if (fromEnv) return Number(fromEnv);

  const data = await etsyGet('/shops', { shop_name: shopName, limit: '25' });
  const shops = data.results || [];
  const exact = shops.find((shop) => shop.shop_name?.toLowerCase() === shopName.toLowerCase());
  const shop = exact || shops[0];
  if (!shop?.shop_id) {
    throw new Error(`Could not find Etsy shop "${shopName}"`);
  }
  return shop.shop_id;
}

async function fetchActiveListings(shopId) {
  const listings = [];
  let offset = 0;
  const limit = 100;

  // Etsy's default order can omit a listing that other sorts still return.
  const seen = new Set();
  let expected = 0;
  for (const sortOrder of ['desc', 'asc']) {
    offset = 0;
    while (true) {
      const page = await etsyGet(`/shops/${shopId}/listings/active`, {
        limit: String(limit),
        offset: String(offset),
        sort_on: 'created',
        sort_order: sortOrder,
      });
      expected = Math.max(expected, page.count || 0);
      const batch = page.results || [];
      for (const listing of batch) {
        if (seen.has(listing.listing_id)) continue;
        seen.add(listing.listing_id);
        listings.push(listing);
      }
      if (batch.length < limit) break;
      offset += limit;
    }
  }

  if (listings.length < expected) {
    console.warn(`Etsy reported ${expected} active listings but returned ${listings.length}`);
  }

  const detailed = [];
  for (let index = 0; index < listings.length; index += 100) {
    const ids = listings.slice(index, index + 100).map((listing) => listing.listing_id);
    const page = await etsyGet('/listings/batch', {
      listing_ids: ids.join(','),
      includes: ['Images'],
    });
    detailed.push(...(page.results || []));
  }

  const byId = new Map(detailed.map((listing) => [listing.listing_id, listing]));
  return listings
    .map((listing) => byId.get(listing.listing_id) || listing)
    .filter((listing) => listing.state === 'active' || !listing.state);
}

async function fetchShopSections(shopId) {
  const data = await etsyGet(`/shops/${shopId}/sections`);
  return data.results || [];
}

async function loadReminderPages(folders) {
  const pages = [];
  for (const folder of folders) {
    try {
      const response = await fetch(`https://stivos.github.io/r/${folder}/`);
      const html = response.ok ? await response.text() : '';
      const title = html.match(/<title>([^<]+)/i)?.[1]?.replace(/\s*·\s*Reminders\s*$/i, '').trim() || '';
      pages.push({ folder, title });
    } catch {
      pages.push({ folder, title: '' });
    }
  }
  return pages;
}

async function listGithubFolders(dir) {
  try {
    const response = await fetch(`${pagesApi}/${dir}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'stivos-catalog-sync' },
    });
    if (!response.ok) return [];
    const entries = await response.json();
    return entries.filter((entry) => entry.type === 'dir').map((entry) => entry.name);
  } catch {
    return [];
  }
}

async function etsyGet(endpoint, query = {}) {
  const url = new URL(`${apiBase}${endpoint}`);
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, item);
    } else if (value != null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'x-api-key': apiKey,
      },
    });

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after') || '1');
      await wait((Number.isFinite(retryAfter) ? retryAfter : 1) * 1000);
      continue;
    }

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Etsy ${response.status} for ${url.pathname}: ${body.slice(0, 300)}`);
    }

    await wait(120);
    return response.json();
  }

  throw new Error(`Etsy rate limit persisted for ${url.pathname}`);
}

async function syncListingImages(listing, slug, previousImages) {
  const images = [...(listing.images || [])].sort((a, b) => (a.rank || 0) - (b.rank || 0));
  if (images.length === 0) {
    const fallback = await etsyGet(`/listings/${listing.listing_id}/images`);
    images.push(...[...(fallback.results || [])].sort((a, b) => (a.rank || 0) - (b.rank || 0)));
  }
  if (images.length === 0) {
    throw new Error(`Listing ${listing.listing_id} has no images`);
  }

  const dir = path.join(productsRoot, slug);
  mkdirSync(dir, { recursive: true });

  const written = [];
  const ids = [];
  for (const [index, image] of images.entries()) {
    const stem = index === 0 ? 'cover' : String(index + 1).padStart(2, '0');
    const webpName = `${stem}.webp`;
    const webpPath = path.join(dir, webpName);
    const previous = previousImages?.images?.find((item) => item.listing_image_id === image.listing_image_id);
    const unchanged = previous?.file === webpName && existsSync(webpPath);

    if (!unchanged) {
      const source = image.url_fullxfull || image.url_570xN;
      if (!source) throw new Error(`Listing ${listing.listing_id} image ${image.listing_image_id} has no URL`);
      const buffer = await download(source);
      await sharp(buffer).webp({ quality: 82, effort: 5 }).toFile(webpPath);
      if (index === 0) {
        await sharp(buffer).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(dir, 'cover.jpg'));
      }
    } else if (index === 0 && !existsSync(path.join(dir, 'cover.jpg'))) {
      await sharp(webpPath).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(dir, 'cover.jpg'));
    }

    written.push(`/products/${slug}/${webpName}`);
    ids.push({ listing_image_id: image.listing_image_id, file: webpName });
  }

  for (const file of readdirSync(dir)) {
    const keep = file === 'cover.jpg' || written.some((src) => src.endsWith(`/${file}`));
    if (!keep) rmSync(path.join(dir, file));
  }

  return {
    cover: written[0],
    gallery: written.slice(1),
    ids,
  };
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not download image ${url}: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

function listingCopy(listing) {
  const name = displayName(listing.title);
  const description = cleanText(listing.description || '');
  const paragraphs = description
    .split(/\n{2,}/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const bullets = description
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^([•\-\*]|\d+[.)])\s+/.test(line))
    .map((line) => clip(line.replace(/^([•\-\*]|\d+[.)])\s+/, ''), 110))
    .filter(Boolean);

  const blurb = clip(paragraphs.find((part) => !/^([•\-\*]|\d+[.)])\s+/.test(part)) || name, 240);
  const subtitle = displaySubtitle(blurb, name);
  const highlights = (bullets.length ? bullets : (listing.tags || []).map((tag) => clip(cleanText(tag), 90)))
    .filter(Boolean)
    .slice(0, 4);

  return {
    name,
    subtitle: subtitle || name,
    blurb: blurb || name,
    highlights: highlights.length ? highlights : ['Instant download on Etsy'],
  };
}

function displayName(title) {
  const cleaned = cleanText(title) || 'Untitled listing';
  const first = cleaned.split(',')[0].trim();
  return clip(first || cleaned, 60);
}

function displaySubtitle(blurb, name) {
  const sentences = String(blurb || '')
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  let subtitle = '';
  for (const sentence of sentences) {
    subtitle = subtitle ? `${subtitle} ${sentence}` : sentence;
    if (subtitle.length >= 28) break;
  }
  return clip(subtitle || name, 80);
}

function listingPrice(listing) {
  const amount = Number(listing.price?.amount);
  const divisor = Number(listing.price?.divisor) || 100;
  const price = amount / divisor;
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Listing ${listing.listing_id} has no usable price`);
  }
  return Math.round(price * 100) / 100;
}

function listingDate(listing) {
  const seconds = listing.original_creation_timestamp || listing.created_timestamp || listing.creation_timestamp;
  const date = seconds ? new Date(seconds * 1000) : new Date();
  return date.toISOString().slice(0, 10);
}

async function productExtras({ listing, slug, previous, demoFolders }) {
  const description = listing.description || '';
  const reminderFromCopy = description.match(/stivos\.github\.io\/r\/([a-z0-9-]+)/i)?.[1] || null;
  const demoFromCopy = description.match(/https:\/\/stivos\.github\.io\/demo\/[a-z0-9-]+\/?/i)?.[0] || null;

  let reminders = previous?.reminders ?? null;
  if (!reminders) reminders = reminderFromCopy;
  else if (reminderFromCopy) reminders = reminderFromCopy;

  let demoUrl = previous?.demoUrl || null;
  if (!demoUrl) {
    const folder =
      demoFolders.find((name) => name === slug || slug.includes(name) || name.includes(slug)) || null;
    if (demoFromCopy) demoUrl = demoFromCopy.endsWith('/') ? demoFromCopy : `${demoFromCopy}/`;
    else if (folder) demoUrl = `https://stivos.github.io/demo/${folder}/`;
  }

  return { reminders, demoUrl };
}

function assignReminderFolders(products, listingById, reminderPages) {
  const claimed = new Set(products.map((product) => product.reminders).filter(Boolean));
  const openPages = () => reminderPages.filter((page) => !claimed.has(page.folder));

  const assign = (product, folder) => {
    if (!folder || claimed.has(folder)) return;
    product.reminders = folder;
    claimed.add(folder);
  };

  for (const product of products) {
    if (product.reminders) continue;
    const listing = listingById.get(product.etsyListingId);
    const haystack = listingHaystack(listing, product.slug);
    const titleMatches = openPages().filter((page) => page.title && haystack.includes(normalize(page.title)));
    if (titleMatches.length === 1) assign(product, titleMatches[0].folder);
  }

  for (const product of products) {
    if (product.reminders) continue;
    const listing = listingById.get(product.etsyListingId);
    const words = new Set(listingHaystack(listing, product.slug).split(' '));
    const wordMatches = openPages().filter((page) => {
      const tokens = normalize(page.title).split(' ').filter((token) => token.length > 3);
      return tokens.length >= 3 && tokens.every((token) => words.has(token));
    });
    if (wordMatches.length === 1) assign(product, wordMatches[0].folder);
  }

  for (const product of products) {
    if (product.reminders) continue;
    const listing = listingById.get(product.etsyListingId);
    const words = new Set(listingHaystack(listing, product.slug).split(' '));
    const tokenMatches = openPages().filter((page) => {
      const tokens = page.folder.split('-').filter((token) => token.length > 2);
      const generic = new Set(['planner', 'digital', 'goal', 'tracker', 'journal', 'habit', 'printable']);
      return (
        tokens.length > 0 &&
        tokens.some((token) => !generic.has(token)) &&
        tokens.every((token) => words.has(token))
      );
    });
    if (tokenMatches.length === 1) assign(product, tokenMatches[0].folder);
  }
}

function listingHaystack(listing, slug) {
  return normalize(`${slug} ${listing?.title || ''} ${(listing?.tags || []).join(' ')} ${listing?.description || ''}`);
}

function listingName(listing, copyName, previous, usedNames, shortNameOwner) {
  const owner = shortNameOwner.get(copyName);
  if (!owner || owner === listing.listing_id) return copyName;
  if (previous?.name && previous.name !== copyName && !usedNames.has(previous.name)) return previous.name;
  return distinctName(listing, copyName, usedNames);
}

function distinctName(listing, name, usedNames) {
  if (!usedNames.has(name)) return name;
  const extra = cleanText(listing.title).split(',')[1]?.trim();
  if (extra && !usedNames.has(extra)) return clip(extra, 60);
  return name;
}

function uniqueSlug(base, listingId, used) {
  let slug = slugify(base) || `listing-${listingId}`;
  if (used.has(slug)) slug = `${slug}-${listingId}`;
  used.add(slug);
  return slug;
}

function slugFromTitle(title) {
  return slugify(cleanText(title).split('|')[0]);
}

function slugify(value) {
  const slug = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug.length <= 60) return slug;
  return slug.slice(0, 60).replace(/-[^-]*$/, '').replace(/-$/g, '');
}

function removeStaleProductFolders(activeSlugs) {
  if (!existsSync(productsRoot)) return;
  for (const entry of readdirSync(productsRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && !activeSlugs.has(entry.name)) {
      rmSync(path.join(productsRoot, entry.name), { recursive: true, force: true });
    }
  }
}

function cleanText(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\r/g, '')
    .trim();
}

function clip(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const sliced = text.slice(0, max - 1);
  const clipped = sliced.replace(/\s+\S*$/, '').trim() || sliced.trim();
  return `${clipped}…`;
}

function normalize(value) {
  return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
