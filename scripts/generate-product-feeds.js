import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../assets/js/supabase-config.js';
import { buildCategorySlugMap, buildProductSlugMap } from '../assets/js/product-slugs.js';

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
const PRODUCT_PAGES_DIR = path.join(OUTPUT_DIR, 'products');
const CATEGORY_PAGES_DIR = path.join(OUTPUT_DIR, 'categories');

const MERCHANT_RETURN_POLICY = {
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'LK',
  returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
};

const SHIPPING_DETAILS = {
  '@type': 'OfferShippingDetails',
  shippingDestination: {
    '@type': 'DefinedRegion',
    addressCountry: 'LK',
  },
  shippingRate: {
    '@type': 'MonetaryAmount',
    value: '0.00',
    currency: 'LKR',
  },
};

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function productUrl(product, productSlugs) {
  const slug = productSlugs.get(String(product.id));
  if (!slug) throw new Error(`Missing generated slug for product ${product.id}.`);
  return new URL(`/products/${encodeURIComponent(slug)}.html`, SITE_URL).toString();
}

function categoryUrl(category, categorySlugs) {
  const slug = categorySlugs.get(category);
  if (!slug) throw new Error(`Missing generated slug for category ${category}.`);
  return new URL(`/categories/${encodeURIComponent(slug)}.html`, SITE_URL).toString();
}

function productImageUrl(imagePath) {
  const encodedPath = String(imagePath)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `${SUPABASE_URL}/storage/v1/object/public/site-media/${encodedPath}`;
}

function productImagePaths(product) {
  const paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
  return [...new Set([product.image_path, ...paths].filter(Boolean))].slice(0, 5);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code) => {
    if (code[0] !== '#') return named[code.toLowerCase()] ?? entity;
    const number = code[1].toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(number) && number >= 0 && number <= 0x10ffff
      ? String.fromCodePoint(number)
      : entity;
  });
}

function sanitizeDescriptionMarkup(value) {
  const input = String(value ?? '').replace(/<(script|style|iframe|object|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const allowed = new Set(['p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ul', 'ol', 'li', 'h3', 'h4', 'span']);
  const tags = /<\/?[a-z][^>]*>/gi;
  let output = '';
  let offset = 0;
  let match;
  while ((match = tags.exec(input))) {
    output += escapeHtml(decodeHtmlEntities(input.slice(offset, match.index)));
    const parts = match[0].match(/^<(\/)?([a-z][\w-]*)(?:\s+([^>]*))?\s*\/?>$/i);
    const name = parts?.[2].toLowerCase();
    if (!parts || !allowed.has(name)) {
      output += escapeHtml(decodeHtmlEntities(match[0]));
    } else if (name === 'span' && !parts[1]) {
      const style = parts[3]?.match(/(?:^|\s)style\s*=\s*["']([^"']*)["']/i)?.[1] || '';
      const fontSize = style.match(/(?:^|;)\s*font-size\s*:\s*(12|14|16|18|20|24|28|32)px\s*(?:;|$)/i)?.[1];
      output += fontSize ? `<span style="font-size:${fontSize}px">` : '<span>';
    } else if (['p', 'div', 'li', 'h3', 'h4'].includes(name) && !parts[1]) {
      const style = parts[3]?.match(/(?:^|\s)style\s*=\s*["']([^"']*)["']/i)?.[1] || '';
      const lineHeight = style.match(/(?:^|;)\s*line-height\s*:\s*(1\.2|1\.4|1\.6|1\.8|2)\s*(?:;|$)/i)?.[1];
      const textAlign = style.match(/(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\s*(?:;|$)/i)?.[1];
      const safeStyles = [
        lineHeight ? `line-height:${lineHeight}` : '',
        textAlign ? `text-align:${textAlign}` : '',
      ].filter(Boolean).join(';');
      output += safeStyles ? `<${name} style="${safeStyles}">` : `<${name}>`;
    } else if (parts[1]) {
      output += `</${name}>`;
    } else {
      output += `<${name}>`;
    }
    offset = tags.lastIndex;
  }
  output += escapeHtml(decodeHtmlEntities(input.slice(offset)));
  return output;
}

function plainDescriptionText(value) {
  return decodeHtmlEntities(sanitizeDescriptionMarkup(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h3|h4)>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function productDescription(product) {
  return sanitizeDescriptionMarkup(product.description || product.short_description || '');
}

function buildProductCard(product, productSlugs) {
  const image = productImageUrl(product.image_path);
  const shortDescription = String(product.short_description || '').replace(/\s+/g, ' ').trim();
  return `<a class="marketplace-product-card" href="${escapeHtml(productUrl(product, productSlugs))}" aria-label="View ${escapeHtml(product.name)} product details">
  <div class="marketplace-product-image-frame"><img src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async" /></div>
  <div class="marketplace-product-details">
    <h3>${escapeHtml(product.name)}</h3>
    ${shortDescription ? `<p class="marketplace-product-description">${escapeHtml(shortDescription)}</p>` : ''}
    <span class="marketplace-view-details">View details →</span>
  </div>
</a>`;
}

export function buildStaticProductLinks(products, { includeCategories = false, allProducts = products } = {}) {
  const productSlugs = buildProductSlugMap(allProducts);
  const categories = [...new Set(allProducts.map((product) => String(product.category || '').trim()).filter(Boolean))].sort();
  const categorySlugs = buildCategorySlugMap(categories);
  const categoryNavigation = includeCategories && categories.length
    ? `<nav class="marketplace-category-links" aria-label="Product categories">
${categories.map((category) => `<a href="${escapeHtml(categoryUrl(category, categorySlugs))}">${escapeHtml(category)}</a>`).join('\n')}
</nav>`
    : '';
  return [
    categoryNavigation,
    ...products.map((product) => buildProductCard(product, productSlugs)),
  ].filter(Boolean).join('\n');
}

async function updateGeneratedProductLinks(filePath, products, options) {
  const source = await readFile(filePath, 'utf8');
  const markers = /(<!-- GENERATED_PRODUCT_LINKS_START -->)[\s\S]*?(<!-- GENERATED_PRODUCT_LINKS_END -->)/;
  if (!markers.test(source)) throw new Error(`Missing generated product-link markers in ${path.basename(filePath)}.`);
  const markup = buildStaticProductLinks(products, options);
  const updated = source.replace(markers, (match, start, end) => `${start}\n${markup}\n            ${end}`);
  await writeFile(filePath, updated, 'utf8');
}

function validLastModified(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function buildSitemap(products) {
  const productSlugs = buildProductSlugMap(products);
  const categories = [...new Set(products.map((product) => String(product.category || '').trim()).filter(Boolean))].sort();
  const categorySlugs = buildCategorySlugMap(categories);
  const urls = PAGE_PATHS.map((route) => `  <url><loc>${escapeXml(new URL(route, SITE_URL).toString())}</loc></url>`);
  products.forEach((product) => {
    const lastModified = validLastModified(product.updated_at || product.created_at);
    urls.push([
      '  <url>',
      `    <loc>${escapeXml(productUrl(product, productSlugs))}</loc>`,
      lastModified ? `    <lastmod>${lastModified}</lastmod>` : '',
      '  </url>',
    ].filter(Boolean).join('\n'));
  });
  categories.forEach((category) => {
    urls.push(`  <url><loc>${escapeXml(categoryUrl(category, categorySlugs))}</loc></url>`);
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildMerchantFeed(products) {
  const productSlugs = buildProductSlugMap(products);
  const items = products.map((product) => {
    const [imagePath, ...additionalImagePaths] = productImagePaths(product);
    const fields = [
      ['g:id', product.id],
      ['g:title', product.name],
      ['g:description', plainDescriptionText(product.description || product.short_description || '')],
      ['g:link', productUrl(product, productSlugs)],
      ['g:image_link', productImageUrl(imagePath)],
      ['g:availability', product.is_available ? 'in_stock' : 'out_of_stock'],
      ['g:price', `${Number(product.price_amount).toFixed(2)} ${product.currency_code}`],
      ['g:condition', 'new'],
    ];
    additionalImagePaths.forEach((path) => fields.push(['g:additional_image_link', productImageUrl(path)]));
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

function relatedProducts(product, catalog) {
  const keywords = new Set(Array.isArray(product.keywords) ? product.keywords : []);
  const others = catalog.filter((candidate) => candidate.id !== product.id);
  const related = others.filter((candidate) => (
    (product.category && candidate.category === product.category)
    || (Array.isArray(candidate.keywords) && candidate.keywords.some((keyword) => keywords.has(keyword)))
  ));
  return (related.length ? related : others).slice(0, 4);
}

function buildRelatedProducts(product, catalog, productSlugs) {
  const related = relatedProducts(product, catalog);
  if (!related.length) return '';

  const heading = product.category
    ? `More in ${product.category}`
    : 'You might also like';
  const items = related.map((candidate) => (
    `<a class="marketplace-related-product" href="${escapeHtml(productUrl(candidate, productSlugs))}" aria-label="View ${escapeHtml(candidate.name)}">
  <img src="${escapeHtml(productImageUrl(candidate.image_path))}" alt="" loading="lazy" decoding="async" />
  <span class="marketplace-related-details"><strong>${escapeHtml(candidate.name)}</strong><small>${escapeHtml(candidate.category || 'AGAM Marketplace')}</small></span>
</a>`
  )).join('\n');

  return `<section class="seo-product-related" aria-labelledby="related-products-heading">
  <h2 id="related-products-heading">${escapeHtml(heading)}</h2>
  <div class="marketplace-related-list">${items}</div>
</section>`;
}

export function buildProductPage(product, catalog = [product]) {
  const productSlugs = buildProductSlugMap(catalog);
  const categories = [...new Set(catalog.map((item) => String(item.category || '').trim()).filter(Boolean))].sort();
  const categorySlugs = buildCategorySlugMap(categories);
  const images = productImagePaths(product).map(productImageUrl);
  const description = String(product.short_description || plainDescriptionText(product.description) || `Shop ${product.name} from AGAM 3D Solutions in Sri Lanka.`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const price = Number(product.price_amount).toFixed(2);
  const canonical = productUrl(product, productSlugs);
  const orderUrl = new URL('/product.html', SITE_URL);
  orderUrl.searchParams.set('slug', productSlugs.get(String(product.id)));
  const thumbnailsMarkup = images.length > 1
    ? `<div class="seo-product-thumbnails" role="group" aria-label="More product images">
${images.map((image, index) => `<button class="seo-product-thumbnail" type="button" data-product-image="${escapeHtml(image)}" data-product-alt="${escapeHtml(`${product.name} image ${index + 1}`)}" aria-label="Show product image ${index + 1}" aria-pressed="${index === 0}">
  <img src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async" />
</button>`).join('\n')}
</div>`
    : '';
  const relatedMarkup = buildRelatedProducts(product, catalog, productSlugs);
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: plainDescriptionText(product.description || product.short_description || ''),
    image: images,
    sku: String(product.id),
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: product.currency_code,
      price,
      availability: `https://schema.org/${product.is_available ? 'InStock' : 'OutOfStock'}`,
      itemCondition: 'https://schema.org/NewCondition',
      hasMerchantReturnPolicy: MERCHANT_RETURN_POLICY,
      shippingDetails: SHIPPING_DETAILS,
    },
  };
  if (product.brand) schema.brand = { '@type': 'Brand', name: product.brand };
  if (product.category) schema.category = product.category;
  const rating = Number(product.rating);
  const ratingCount = Number(product.rating_count);
  if (Number.isFinite(rating) && rating >= 0 && rating <= 5 && Number.isInteger(ratingCount) && ratingCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: rating,
      bestRating: 5,
      worstRating: 0,
      ratingCount,
    };
  }
  const schemaJson = JSON.stringify(schema).replace(/</g, '\\u003c');
  const breadcrumbJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Marketplace', item: `${SITE_URL}/marketplace.html` },
      ...(product.category ? [{ '@type': 'ListItem', position: 3, name: product.category, item: categoryUrl(product.category, categorySlugs) }] : []),
      { '@type': 'ListItem', position: product.category ? 4 : 3, name: product.name, item: canonical },
    ],
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:type" content="product" />
    <meta property="og:title" content="${escapeHtml(product.name)} | AGAM 3D Solutions" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:image" content="${escapeHtml(images[0] || '')}" />
    <meta name="twitter:card" content="summary_large_image" />
    <title>${escapeHtml(product.name)} | AGAM 3D Solutions</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=4" />
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png?v=4" />
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="stylesheet" href="../assets/css/styles.css?v=13" />
    <script type="application/ld+json">${schemaJson}</script>
    <script type="application/ld+json">${breadcrumbJson}</script>
  </head>
  <body class="marketing-page">
    <main class="seo-product-page">
      <a class="seo-product-back" href="../marketplace.html">← Back to Marketplace</a>
      <article>
        <section class="seo-product-gallery" aria-label="Product images">
          <div class="seo-product-image-stage">
            <img class="seo-product-main-image" data-product-main-image src="${escapeHtml(images[0] || '')}" alt="${escapeHtml(product.name)}" decoding="async" />
          </div>
${thumbnailsMarkup ? `          ${thumbnailsMarkup.replace('role="group"', 'data-product-thumbnails role="group"')}\n` : ''}
        </section>
        <div class="seo-product-copy">
          <p class="eyebrow">AGAM Marketplace</p>
          <h1>${escapeHtml(product.name)}</h1>
          ${product.brand ? `<p>${escapeHtml(product.brand)}</p>` : ''}
          ${product.category ? `<p class="marketplace-product-category"><a href="../categories/${escapeHtml(categorySlugs.get(String(product.category).trim()) || '')}.html">${escapeHtml(product.category)}</a></p>` : ''}
          <p class="marketplace-product-price">${escapeHtml(product.currency_code)} ${escapeHtml(price)}</p>
          <p class="marketplace-detail-short-description">${escapeHtml(product.short_description || '')}</p>
          ${product.description ? `<div class="marketplace-detail-description">${productDescription(product)}</div>` : ''}
          <p class="marketplace-product-availability${product.is_available ? '' : ' is-unavailable'}">${product.is_available ? 'Available to order' : 'Currently unavailable'}</p>
          <a class="primary-btn link-btn" href="${escapeHtml(orderUrl.toString())}">${product.is_available ? 'Order on WhatsApp' : 'Ask about availability'}</a>
        </div>
      </article>
      ${relatedMarkup}
    </main>
    <script type="module" src="../assets/js/product-page.js?v=2"></script>
  </body>
</html>
`;
}

export function buildLegacyProductRedirect(product, canonicalUrl) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta http-equiv="refresh" content="0;url=${escapeHtml(canonicalUrl)}" />
    <title>${escapeHtml(product.name)} | AGAM 3D Solutions</title>
  </head>
  <body>
    <p>This product has a new address: <a href="${escapeHtml(canonicalUrl)}">${escapeHtml(product.name)}</a>.</p>
    <script>window.location.replace(${JSON.stringify(canonicalUrl)});</script>
  </body>
</html>
`;
}

export function buildCategoryPage(category, products, productSlugs, categorySlugs) {
  const categorySlug = categorySlugs.get(category);
  const canonical = categoryUrl(category, categorySlugs);
  const categoryProducts = products.filter((product) => String(product.category || '').trim() === category);
  const productCards = categoryProducts.map((product) => buildProductCard(product, productSlugs)).join('\n');
  const description = `Browse ${category} products from AGAM 3D Solutions in Sri Lanka. Explore product details and order through WhatsApp.`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(category)} Products | AGAM 3D Solutions" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <title>${escapeHtml(category)} Products | AGAM 3D Solutions</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=4" />
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png?v=4" />
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="stylesheet" href="../assets/css/styles.css?v=13" />
  </head>
  <body class="marketing-page">
    <main class="seo-product-page seo-category-page">
      <a class="seo-product-back" href="../marketplace.html">← Back to Marketplace</a>
      <p class="eyebrow">AGAM Marketplace Category</p>
      <h1>${escapeHtml(category)} Products</h1>
      <p>${escapeHtml(description)}</p>
      <section class="marketplace-product-grid" aria-label="${escapeHtml(category)} products">
        ${productCards}
      </section>
    </main>
  </body>
</html>
`;
}

async function fetchPublishedProducts() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY in assets/js/supabase-config.js before generating product feeds.');
  }

  const products = [];
  let galleryFieldAvailable = true;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const url = new URL('/rest/v1/marketplace_products', SUPABASE_URL);
    url.searchParams.set('is_published', 'eq.true');
    url.searchParams.set('order', 'created_at.desc');

    const requestHeaders = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Range-Unit': 'items',
      Range: `${offset}-${offset + PAGE_SIZE - 1}`,
    };
    const fields = 'id,name,brand,category,short_description,description,keywords,price_amount,currency_code,image_path,is_available,rating,rating_count,created_at,updated_at';
    url.searchParams.set('select', galleryFieldAvailable ? `${fields},image_paths` : fields);

    let response = await fetch(url, { headers: requestHeaders });
    if (!response.ok) {
      let details = await response.text();
      const missingGalleryColumn = response.status === 400
        && /image_paths/i.test(details)
        && /(does not exist|not found|could not find|schema cache)/i.test(details);
      if (!galleryFieldAvailable || !missingGalleryColumn) {
        throw new Error(`Supabase product query failed (${response.status}): ${details}`);
      }

      galleryFieldAvailable = false;
      console.warn('Supabase has no image_paths column yet; generated pages will use each product’s main image. Run backend/marketplace-enhancements.sql to enable galleries.');
      url.searchParams.set('select', fields);
      response = await fetch(url, { headers: requestHeaders });
      if (!response.ok) {
        details = await response.text();
        throw new Error(`Supabase product query failed (${response.status}): ${details}`);
      }
    }

    const page = await response.json();
    if (!Array.isArray(page)) throw new Error('Supabase returned an unexpected product response.');
    products.push(...page);
    if (page.length < PAGE_SIZE) return products;
  }
}

async function generateProductFeeds() {
  const products = await fetchPublishedProducts();
  await mkdir(PRODUCT_PAGES_DIR, { recursive: true });
  await mkdir(CATEGORY_PAGES_DIR, { recursive: true });
  const productSlugs = buildProductSlugMap(products);
  const categories = [...new Set(products.map((product) => String(product.category || '').trim()).filter(Boolean))].sort();
  const categorySlugs = buildCategorySlugMap(categories);
  const generatedFiles = new Set(products.flatMap((product) => [
    `${productSlugs.get(String(product.id))}.html`,
    `${product.id}.html`,
  ]));
  const existingFiles = await readdir(PRODUCT_PAGES_DIR);
  await Promise.all(existingFiles
    .filter((name) => name.endsWith('.html') && !generatedFiles.has(name))
    .map((name) => unlink(path.join(PRODUCT_PAGES_DIR, name))));
  const generatedCategoryFiles = new Set(categories.map((category) => `${categorySlugs.get(category)}.html`));
  const existingCategoryFiles = await readdir(CATEGORY_PAGES_DIR);
  await Promise.all(existingCategoryFiles
    .filter((name) => name.endsWith('.html') && !generatedCategoryFiles.has(name))
    .map((name) => unlink(path.join(CATEGORY_PAGES_DIR, name))));
  await Promise.all([
    writeFile(path.join(OUTPUT_DIR, 'sitemap.xml'), buildSitemap(products), 'utf8'),
    writeFile(path.join(OUTPUT_DIR, 'google-merchant-feed.xml'), buildMerchantFeed(products), 'utf8'),
    updateGeneratedProductLinks(path.join(OUTPUT_DIR, 'index.html'), products.slice(0, 3), { allProducts: products }),
    updateGeneratedProductLinks(path.join(OUTPUT_DIR, 'marketplace.html'), products, { includeCategories: true }),
    ...products.map((product) => writeFile(
      path.join(PRODUCT_PAGES_DIR, `${productSlugs.get(String(product.id))}.html`),
      buildProductPage(product, products),
      'utf8',
    )),
    ...products.map((product) => writeFile(
      path.join(PRODUCT_PAGES_DIR, `${product.id}.html`),
      buildLegacyProductRedirect(product, productUrl(product, productSlugs)),
      'utf8',
    )),
    ...categories.map((category) => writeFile(
      path.join(CATEGORY_PAGES_DIR, `${categorySlugs.get(category)}.html`),
      buildCategoryPage(category, products, productSlugs, categorySlugs),
      'utf8',
    )),
  ]);
  console.log(`Generated sitemap.xml, Google Merchant feed, ${products.length} slug product pages, ${categories.length} category pages, and static homepage/Marketplace links.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await generateProductFeeds();
}
