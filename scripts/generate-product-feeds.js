import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../assets/js/supabase-config.js';

const SITE_URL = 'https://agam3dsol.com.lk';
const PAGE_PATHS = [
  '/',
  '/printing.html',
  '/marketplace.html',
  '/pcb.html',
  '/order.html',
  '/pcb-order.html',
  '/about.html',
  '/contact.html',
];
const PAGE_SIZE = 1000;
const OUTPUT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function productUrl(product) {
  const url = new URL('/marketplace.html', SITE_URL);
  url.searchParams.set('product', product.id);
  return url.toString();
}

function productImageUrl(product) {
  const imagePath = String(product.image_path)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `${SUPABASE_URL}/storage/v1/object/public/site-media/${imagePath}`;
}

function validLastModified(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function buildSitemap(products) {
  const urls = PAGE_PATHS.map((route) => `  <url><loc>${escapeXml(new URL(route, SITE_URL).toString())}</loc></url>`);
  products.forEach((product) => {
    const lastModified = validLastModified(product.updated_at || product.created_at);
    urls.push([
      '  <url>',
      `    <loc>${escapeXml(productUrl(product))}</loc>`,
      lastModified ? `    <lastmod>${lastModified}</lastmod>` : '',
      '  </url>',
    ].filter(Boolean).join('\n'));
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildMerchantFeed(products) {
  const items = products.map((product) => {
    const fields = [
      ['g:id', product.id],
      ['g:title', product.name],
      ['g:description', product.description || product.short_description],
      ['g:link', productUrl(product)],
      ['g:image_link', productImageUrl(product)],
      ['g:availability', product.is_available ? 'in_stock' : 'out_of_stock'],
      ['g:price', `${Number(product.price_amount).toFixed(2)} ${product.currency_code}`],
      ['g:condition', 'new'],
    ];
    if (product.brand) fields.push(['g:brand', product.brand]);

    return `    <item>\n${fields.map(([name, value]) => `      <${name}>${escapeXml(value)}</${name}>`).join('\n')}\n    </item>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    '    <title>AGAM 3D Solutions Marketplace</title>',
    `    <link>${SITE_URL}/marketplace.html</link>`,
    '    <description>Published products from AGAM 3D Solutions in Sri Lanka.</description>',
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

async function fetchPublishedProducts() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY in assets/js/supabase-config.js before generating product feeds.');
  }

  const products = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const url = new URL('/rest/v1/marketplace_products', SUPABASE_URL);
    url.searchParams.set('select', 'id,name,brand,short_description,description,price_amount,currency_code,image_path,is_available,created_at,updated_at');
    url.searchParams.set('is_published', 'eq.true');
    url.searchParams.set('order', 'created_at.desc');

    const response = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Range-Unit': 'items',
        Range: `${offset}-${offset + PAGE_SIZE - 1}`,
      },
    });
    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Supabase product query failed (${response.status}): ${details}`);
    }

    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('Supabase returned an unexpected product response.');
    products.push(...page);
    if (page.length < PAGE_SIZE) return products;
  }
}

async function generateProductFeeds() {
  const products = await fetchPublishedProducts();
  await Promise.all([
    writeFile(path.join(OUTPUT_DIR, 'sitemap.xml'), buildSitemap(products), 'utf8'),
    writeFile(path.join(OUTPUT_DIR, 'google-merchant-feed.xml'), buildMerchantFeed(products), 'utf8'),
  ]);
  console.log(`Generated sitemap.xml and google-merchant-feed.xml for ${products.length} published products.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await generateProductFeeds();
}
