import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMerchantFeed, buildSitemap } from './generate-product-feeds.js';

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

  assert.match(sitemap, /marketplace\.html\?product=product-123/);
  assert.match(sitemap, /<lastmod>2026-12-01T10:00:00\.000Z<\/lastmod>/);
});

test('Merchant Center feed escapes product text and includes required listing fields', () => {
  const feed = buildMerchantFeed([product]);

  assert.match(feed, /<g:title>USB &amp; C Adapter<\/g:title>/);
  assert.match(feed, /<g:description>Works with &lt;USB-C&gt; devices\.<\/g:description>/);
  assert.match(feed, /<g:link>https:\/\/agam3dsol\.com\.lk\/marketplace\.html\?product=product-123<\/g:link>/);
  assert.match(feed, /<g:image_link>https:\/\/[^<]+\/storage\/v1\/object\/public\/site-media\/products\/adapter%20image\.png<\/g:image_link>/);
  assert.match(feed, /<g:availability>in_stock<\/g:availability>/);
  assert.match(feed, /<g:price>1200\.00 LKR<\/g:price>/);
});
