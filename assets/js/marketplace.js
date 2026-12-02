import { supabase, supabaseConfigured } from './supabase-client.js';

const productGrid = document.querySelector('#marketplaceProducts');
const marketplaceStatus = document.querySelector('#marketplaceStatus');
const priceFormatter = new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
  maximumFractionDigits: 2,
});

function showStatus(message, isError = false) {
  marketplaceStatus.textContent = message;
  marketplaceStatus.classList.toggle('is-error', isError);
}

function buildWhatsAppOrderLink(product) {
  const configuredLink = document.querySelector('[data-content-href="contact.whatsapp.href"]');
  const baseUrl = configuredLink instanceof HTMLAnchorElement
    ? configuredLink.href
    : 'https://wa.me/94716889450';
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' || !['wa.me', 'api.whatsapp.com'].includes(url.hostname)) {
    throw new Error('The WhatsApp contact link is not configured correctly. Please contact AGAM directly.');
  }

  const price = priceFormatter.format(Number(product.price_lkr));
  url.searchParams.set('text', `Hello, I would like to order "${product.name}" (${price}). Please share the next steps.`);
  return url.toString();
}

function renderProduct(product) {
  const card = document.createElement('article');
  card.className = 'marketplace-product-card';

  const imageFrame = document.createElement('div');
  imageFrame.className = 'marketplace-product-image-frame';
  const image = document.createElement('img');
  image.src = supabase.storage.from('site-media').getPublicUrl(product.image_path).data.publicUrl;
  image.alt = product.name;
  image.loading = 'lazy';
  image.decoding = 'async';
  imageFrame.append(image);

  const details = document.createElement('div');
  details.className = 'marketplace-product-details';
  const title = document.createElement('h3');
  title.textContent = product.name;
  const description = document.createElement('p');
  description.className = 'marketplace-product-description';
  description.textContent = product.description;
  const price = document.createElement('p');
  price.className = 'marketplace-product-price';
  price.textContent = priceFormatter.format(Number(product.price_lkr));
  const availability = document.createElement('p');
  availability.className = `marketplace-product-availability${product.is_available ? '' : ' is-unavailable'}`;
  availability.textContent = product.is_available ? 'Available to order' : 'Currently unavailable';
  const orderLink = document.createElement('a');
  orderLink.className = 'primary-btn link-btn';
  orderLink.href = '#';
  orderLink.target = '_blank';
  orderLink.rel = 'noopener noreferrer';
  orderLink.textContent = product.is_available ? 'Order on WhatsApp' : 'Ask about availability';
  orderLink.addEventListener('click', (event) => {
    try {
      orderLink.href = buildWhatsAppOrderLink(product);
    } catch (error) {
      event.preventDefault();
      showStatus(error.message, true);
    }
  });

  details.append(title);
  if (product.description) details.append(description);
  details.append(price, availability, orderLink);
  card.append(imageFrame, details);
  productGrid.append(card);
}

async function loadProducts() {
  if (!supabaseConfigured) {
    showStatus('The marketplace is not connected yet. Please contact AGAM for product enquiries.', true);
    return;
  }

  const { data, error } = await supabase
    .from('marketplace_products')
    .select('name, description, price_lkr, image_path, is_available, created_at')
    .eq('is_published', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Unable to load marketplace products:', error.message);
    showStatus('Products could not be loaded. Please try again later.', true);
    return;
  }

  productGrid.replaceChildren();
  if (!data.length) {
    showStatus('New products are on the way. Please check back soon.');
    return;
  }

  data.forEach(renderProduct);
  marketplaceStatus.hidden = true;
}

if (productGrid && marketplaceStatus) {
  loadProducts();
}
