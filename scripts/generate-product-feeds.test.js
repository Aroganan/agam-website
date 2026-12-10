import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMerchantFeed,
  buildCategoryPage,
  buildLegacyProductRedirect,
  buildProductPage,
  buildSitemap,
  buildStaticProductLinks,
} from './generate-product-feeds.js';

const product = {
  id: 'product-123',
  name: 'USB & C Adapter',
  brand: 'AGAM',
  short_description: 'A practical adapter.',
  description: 'Works with <USB-C> devices.',
  price_amount: 1200,
  currency_code: 'LKR',
  image_path: 'products/adapter image.png',
  is_available: true,
  created_at: '2026-12-01T10:00:00.000Z',
};

test('sitemap contains a shareable URL and last modification date for each product', () => {
  const sitemap = buildSitemap([product]);

  assert.match(sitemap, /xmlns:xsi="http:\/\/www\.w3\.org\/2001\/XMLSchema-instance"/);
  assert.match(sitemap, /xsi:schemaLocation="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9 http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9\/sitemap\.xsd"/);
  assert.match(sitemap, /\/products\/usb-c-adapter\.html/);
  assert.match(sitemap, /<lastmod>2026-12-01T10:00:00\.000Z<\/lastmod>/);
  assert.doesNotMatch(sitemap, /product-123/);
});

test('homepage and Marketplace fallback links are static and crawlable', () => {
  const links = buildStaticProductLinks([product]);

  assert.match(links, /href="https:\/\/agam3dsol\.com\.lk\/products\/usb-c-adapter\.html"/);
  assert.match(links, /<h3>USB &amp; C Adapter<\/h3>/);
  assert.match(links, /A practical adapter\./);
});

test('Merchant Center feed escapes product text and includes required listing fields', () => {
  const feed = buildMerchantFeed([product]);

  assert.match(feed, /<g:title>USB &amp; C Adapter<\/g:title>/);
  assert.match(feed, /<g:description>Works with &lt;USB-C&gt; devices\.<\/g:description>/);
  assert.match(feed, /<g:link>https:\/\/agam3dsol\.com\.lk\/products\/usb-c-adapter\.html<\/g:link>/);
  assert.match(feed, /<g:image_link>https:\/\/[^<]+\/storage\/v1\/object\/public\/site-media\/products\/adapter%20image\.png<\/g:image_link>/);
  assert.match(feed, /<g:availability>in_stock<\/g:availability>/);
  assert.match(feed, /<g:price>1200\.00 LKR<\/g:price>/);
});

test('static product page contains crawlable product content and safe metadata', () => {
  const page = buildProductPage({
    ...product,
    name: '<Adapter>',
    description: 'Works with <USB-C> devices.',
    is_available: false,
  });

  assert.match(page, /<title>&lt;Adapter&gt; \| AGAM 3D Solutions<\/title>/);
  assert.match(page, /<h1>&lt;Adapter&gt;<\/h1>/);
  assert.match(page, /"brand":\{"@type":"Brand","name":"AGAM"\}/);
  assert.match(page, /type="image\/svg\+xml" href="\/favicon\.svg\?v=4"/);
  assert.match(page, /sizes="48x48" href="\/favicon-48\.png\?v=4"/);
  assert.match(page, /href="\/favicon\.ico"/);
  assert.match(page, /Works with &lt;USB-C&gt; devices\./);
  assert.match(page, /https:\/\/schema\.org\/OutOfStock/);
  assert.match(page, /<link rel="canonical" href="https:\/\/agam3dsol\.com\.lk\/products\/adapter\.html"/);
  assert.match(page, /"priceCurrency":"LKR"/);
  assert.match(page, /"hasMerchantReturnPolicy":\{"@type":"MerchantReturnPolicy","applicableCountry":"LK","returnPolicyCategory":"https:\/\/schema.org\/MerchantReturnNotPermitted"\}/);
  assert.match(page, /"shippingDetails":\{"@type":"OfferShippingDetails","shippingDestination":\{"@type":"DefinedRegion","addressCountry":"LK"\},"shippingRate":\{"@type":"MonetaryAmount","value":"0.00","currency":"LKR"\}\}/);
  assert.match(page, /"@type":"BreadcrumbList"/);
  assert.doesNotMatch(page, /<script>alert/);
});

test('product pages include verified ratings only when rating data exists', () => {
  const page = buildProductPage({ ...product, rating: 4.5, rating_count: 12 });
  assert.match(page, /"@type":"AggregateRating"/);
  assert.match(page, /"ratingValue":4\.5/);
  assert.match(page, /"ratingCount":12/);
});

test('static descriptions preserve supported formatting while removing unsafe markup', () => {
  const page = buildProductPage({
    ...product,
    description: '<p style="text-align:center;line-height:1.8" onclick="alert(1)"><strong>Bold</strong><script>alert(2)</script></p>',
  });

  assert.match(page, /<p style="line-height:1\.8;text-align:center"><strong>Bold<\/strong><\/p>/);
  assert.doesNotMatch(page, /onclick|alert\(1\)|alert\(2\)/);
});

test('merchant feed and static page include up to five gallery photos', () => {
  const galleryProduct = {
    ...product,
    image_paths: [
      product.image_path,
      'products/side.png',
      'products/back.png',
      'products/detail.png',
      'products/packaging.png',
      'products/ignored.png',
    ],
  };
  const feed = buildMerchantFeed([galleryProduct]);
  const page = buildProductPage(galleryProduct);

  assert.equal((page.match(/<img src=/g) || []).length, 5);
  assert.equal((feed.match(/<g:additional_image_link>/g) || []).length, 4);
  assert.doesNotMatch(page, /ignored\.png/);
});

test('product pages show category-related products and centered image controls', () => {
  const related = {
    ...product,
    id: 'product-456',
    name: 'USB-C Audio Adapter',
    category: 'Adapters',
    image_path: 'products/audio.png',
  };
  const page = buildProductPage({
    ...product,
    category: 'Adapters',
    image_paths: [product.image_path, 'products/side.png'],
  }, [product, related]);

  assert.match(page, /class="seo-product-image-stage"/);
  assert.match(page, /class="seo-product-thumbnail"[^>]+aria-pressed="false"/);
  assert.match(page, /More in Adapters/);
  assert.match(page, /USB-C Audio Adapter/);
  assert.match(page, /href="https:\/\/agam3dsol\.com\.lk\/products\/usb-c-audio-adapter\.html"/);
});

test('duplicate product names receive stable unique slugs', () => {
  const first = { ...product, id: 'one-123', name: 'Same product' };
  const second = { ...product, id: 'two-456', name: 'Same product' };
  const links = buildStaticProductLinks([first, second]);

  assert.match(links, /\/products\/same-product-one123\.html/);
  assert.match(links, /\/products\/same-product-two456\.html/);
});

test('category sitemap links and category pages expose crawlable product links', () => {
  const categorizedProduct = { ...product, category: 'Adapters' };
  const categories = new Map([['Adapters', 'adapters']]);
  const products = new Map([[categorizedProduct.id, 'usb-c-adapter']]);
  const links = buildStaticProductLinks([categorizedProduct], { includeCategories: true });
  const page = buildCategoryPage('Adapters', [categorizedProduct], products, categories);
  const sitemap = buildSitemap([categorizedProduct]);

  assert.match(links, /href="https:\/\/agam3dsol\.com\.lk\/categories\/adapters\.html">Adapters<\/a>/);
  assert.match(page, /<h1>Adapters Products<\/h1>/);
  assert.match(page, /href="https:\/\/agam3dsol\.com\.lk\/products\/usb-c-adapter\.html"/);
  assert.match(sitemap, /\/categories\/adapters\.html/);
});

test('legacy UUID product pages redirect and declare the clean canonical URL', () => {
  const page = buildLegacyProductRedirect(product, 'https://agam3dsol.com.lk/products/usb-c-adapter.html');

  assert.match(page, /http-equiv="refresh"/);
  assert.match(page, /rel="canonical" href="https:\/\/agam3dsol\.com\.lk\/products\/usb-c-adapter\.html"/);
});
