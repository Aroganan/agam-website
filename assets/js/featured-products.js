import { supabase, supabaseConfigured } from './supabase-client.js';
import { buildProductSlugMap } from './product-slugs.js';

const productGrid = document.querySelector('#featuredProductsGrid');
const productsStatus = document.querySelector('#featuredProductsStatus');

function formatPrice(amount, currency) {
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-LK', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function activeDiscount(product, now = Date.now()) {
  const startsAt = product.discount_start_at ? new Date(product.discount_start_at).getTime() : null;
  const endsAt = product.discount_end_at ? new Date(product.discount_end_at).getTime() : null;
  const inPeriod = (startsAt === null || startsAt <= now) && (endsAt === null || endsAt >= now);
  const amount = Number(product.discount_value) || 0;
  if (!inPeriod || amount <= 0) return null;

  const originalPrice = Number(product.price_amount);
  const discountedPrice = product.discount_type === 'fixed'
    ? Math.max(0, originalPrice - amount)
    : originalPrice * (1 - Math.min(amount, 100) / 100);
  return discountedPrice < originalPrice ? { originalPrice, discountedPrice } : null;
}

function renderProduct(product, productSlugs) {
  const link = document.createElement('a');
  link.className = 'marketplace-product-card featured-product-card';
  const slug = productSlugs.get(String(product.id));
  if (!slug) throw new Error(`Missing product URL slug for ${product.id}.`);
  // Keep the link relative to the site root. This works both when the site is
  // hosted at a domain and when it is previewed directly from the workspace.
  const productUrl = new URL('product.html', window.location.href);
  productUrl.searchParams.set('slug', slug);
  link.href = productUrl.toString();
  link.setAttribute('aria-label', `View ${product.name} in the Marketplace`);

  const imageFrame = document.createElement('div');
  imageFrame.className = 'marketplace-product-image-frame';
  const image = document.createElement('img');
  image.src = supabase.storage.from('site-media').getPublicUrl(product.image_path).data.publicUrl;
  image.alt = product.name;
  image.loading = 'lazy';
  image.decoding = 'async';
  const discount = activeDiscount(product);
  if (discount) {
    const badge = document.createElement('span');
    badge.className = 'marketplace-discount-badge';
    badge.textContent = 'Special price';
    imageFrame.append(image, badge);
  } else {
    imageFrame.append(image);
  }

  const details = document.createElement('div');
  details.className = 'marketplace-product-details';
  const title = document.createElement('h3');
  title.textContent = product.name;
  details.append(title);
  if (product.short_description) {
    const description = document.createElement('p');
    description.className = 'marketplace-product-description';
    description.textContent = product.short_description;
    details.append(description);
  }
  const price = document.createElement('p');
  price.className = 'marketplace-product-price';
  if (discount) {
    const originalPrice = document.createElement('del');
    originalPrice.textContent = formatPrice(discount.originalPrice, product.currency_code);
    const discountedPrice = document.createElement('strong');
    discountedPrice.textContent = formatPrice(discount.discountedPrice, product.currency_code);
    price.append(originalPrice, discountedPrice);
  } else {
    price.textContent = formatPrice(product.price_amount, product.currency_code);
  }
  details.append(price);
  link.append(imageFrame, details);
  productGrid.append(link);
}

async function loadFeaturedProducts() {
  if (!supabaseConfigured) {
    productsStatus.textContent = 'New Marketplace products will appear here soon.';
    return;
  }

  const allProducts = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('marketplace_products')
      .select('id, name, short_description, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, image_path, created_at')
      .eq('is_published', true)
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .range(from, from + 999);

    if (error) {
      console.error('Unable to load featured Marketplace products:', error.message);
      productsStatus.textContent = 'Recent products are temporarily unavailable. Browse the Marketplace for updates.';
      return;
    }

    allProducts.push(...data);
    if (data.length < 1000) break;
  }

  productGrid.replaceChildren();
  if (!allProducts.length) {
    productsStatus.textContent = 'New Marketplace products will appear here soon.';
    return;
  }

  const productSlugs = buildProductSlugMap(allProducts);
  allProducts.slice(0, 3).forEach((product) => renderProduct(product, productSlugs));
  productsStatus.hidden = true;
}

if (productGrid && productsStatus) loadFeaturedProducts();
