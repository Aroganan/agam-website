import { supabase, supabaseConfigured } from './supabase-client.js';
import { richHtmlToText, sanitizeRichHtml } from './rich-text.js';
import { buildProductSlugMap } from './product-slugs.js';
import { customerFacingPrice } from './marketplace-stock.js?v=12';

const productGrid = document.querySelector('#marketplaceProducts');
const marketplaceStatus = document.querySelector('#marketplaceStatus');
const searchInput = document.querySelector('#marketplaceSearch');
const sortSelect = document.querySelector('#marketplaceSort');
const categorySelect = document.querySelector('#marketplaceCategory');
const productDialog = document.querySelector('#marketplaceProductDialog');
const productDialogContent = document.querySelector('#marketplaceProductDialogContent');
const closeDialogButton = document.querySelector('#closeMarketplaceDialog');
const marketplaceHeading = document.querySelector('#marketplace-products h1');
const marketplaceIntro = document.querySelector('.marketplace-intro');
const comboOfferSection = document.querySelector('#marketplaceComboOffers');
const comboOfferGrid = document.querySelector('#marketplaceComboGrid');
const defaultHeading = marketplaceHeading.textContent;
const defaultIntro = marketplaceIntro.textContent;
let products = [];
let productSlugs = new Map();
let productsLoaded = false;

function productImagePaths(product) {
  const paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
  return [...new Set([product.image_path, ...paths].filter(Boolean))].slice(0, 5);
}

function publicImageUrl(imagePath) {
  return supabase.storage.from('site-media').getPublicUrl(imagePath).data.publicUrl;
}

function formatPrice(amount, currency) {
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-LK', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function showStatus(message, isError = false) {
  marketplaceStatus.textContent = message;
  marketplaceStatus.classList.toggle('is-error', isError);
  marketplaceStatus.hidden = false;
}

function activeDiscount(product, now = Date.now()) {
  const originalPrice = Number(product.price_amount);
  const discountedPrice = customerFacingPrice(product, now);
  return discountedPrice < originalPrice ? { originalPrice, discountedPrice } : null;
}

function productUrl(product) {
  const slug = productSlugs.get(String(product.id));
  if (!slug) throw new Error(`Missing product URL slug for ${product.id}.`);
  const url = new URL('product.html', window.location.href);
  url.searchParams.set('slug', slug);
  return url;
}

function canonicalProductUrl(product) {
  const slug = productSlugs.get(String(product.id));
  if (!slug) throw new Error(`Missing product URL slug for ${product.id}.`);
  return new URL(`/products/${encodeURIComponent(slug)}.html`, window.location.origin);
}

function setMetaContent(selector, content, attribute = 'content') {
  const element = document.querySelector(selector);
  if (element) element.setAttribute(attribute, content);
}

function updateProductMetadata(product) {
  const url = canonicalProductUrl(product);
  const imagePaths = productImagePaths(product);
  const images = imagePaths.map(publicImageUrl);
  const description = (product.short_description || richHtmlToText(product.description) || `Shop ${product.name} from AGAM 3D Solutions in Sri Lanka.`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const discount = activeDiscount(product);
  const offer = {
    '@type': 'Offer',
    url: url.toString(),
    priceCurrency: product.currency_code,
    price: (discount ? discount.discountedPrice : Number(product.price_amount)).toFixed(2),
    availability: `https://schema.org/${product.is_available ? 'InStock' : 'OutOfStock'}`,
    itemCondition: 'https://schema.org/NewCondition',
  };
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: richHtmlToText(product.description) || product.short_description,
    image: images,
    sku: String(product.id),
    offers: offer,
  };
  if (product.brand) schema.brand = { '@type': 'Brand', name: product.brand };
  if (Number.isFinite(Number(product.rating)) && Number(product.rating_count) > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.rating),
      reviewCount: Number(product.rating_count),
    };
  }

  document.title = `${product.name} – Price in Sri Lanka | AGAM 3D Solutions`;
  marketplaceHeading.textContent = product.name;
  marketplaceIntro.textContent = product.short_description || description;
  setMetaContent('meta[name="description"]', description);
  setMetaContent('link[rel="canonical"]', url.toString(), 'href');
  setMetaContent('meta[property="og:title"]', document.title);
  setMetaContent('meta[property="og:description"]', description);
  setMetaContent('meta[property="og:url"]', url.toString());
  setMetaContent('meta[property="og:image"]', images[0] || '');

  let structuredData = document.querySelector('script[data-product-schema]');
  if (!structuredData) {
    structuredData = document.createElement('script');
    structuredData.type = 'application/ld+json';
    structuredData.dataset.productSchema = '';
    document.head.append(structuredData);
  }
  structuredData.textContent = JSON.stringify(schema);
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

  const discount = activeDiscount(product);
  const price = formatPrice(discount ? discount.discountedPrice : product.price_amount, product.currency_code);
  url.searchParams.set('text', `Hello, I would like to order "${product.name}" (${price}). Please share the next steps.`);
  return url.toString();
}

function makeOrderLink(product) {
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
  return orderLink;
}

function comboWhatsAppLink(offer, items) {
  const configuredLink = document.querySelector('[data-content-href="contact.whatsapp.href"]');
  const baseUrl = configuredLink instanceof HTMLAnchorElement ? configuredLink.href : 'https://wa.me/94716889450';
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' || !['wa.me', 'api.whatsapp.com'].includes(url.hostname)) {
    throw new Error('The WhatsApp contact link is not configured correctly. Please contact AGAM directly.');
  }
  const itemSummary = items.map((item) => `${item.quantity} × ${item.product.name}`).join(', ');
  url.searchParams.set('text', `Hello, I would like to order the "${offer.name}" combo (${itemSummary}) for ${formatPrice(offer.price_amount, offer.currency_code)}. Please share the next steps.`);
  return url.toString();
}

function renderComboOffer(offer) {
  const items = (offer.marketplace_combo_offer_items || []).map((item) => {
    const product = Array.isArray(item.marketplace_products) ? item.marketplace_products[0] : item.marketplace_products;
    return { product, quantity: Number(item.quantity) };
  });
  if (items.length < 2 || items.some(({ product, quantity }) => !product || !product.is_published || !product.is_available || Number(product.stock_quantity) < quantity)) return;

  const card = document.createElement('article');
  card.className = 'marketplace-combo-card';
  const photo = document.createElement('img');
  photo.src = publicImageUrl(items[0].product.image_path);
  photo.alt = '';
  photo.loading = 'lazy';
  photo.decoding = 'async';
  const content = document.createElement('div');
  content.className = 'marketplace-combo-copy';
  const title = document.createElement('h3');
  title.textContent = offer.name;
  const description = document.createElement('p');
  description.textContent = offer.description || 'A special price when you order these products together.';
  const components = document.createElement('ul');
  components.className = 'marketplace-combo-items';
  items.forEach(({ product, quantity }) => {
    const component = document.createElement('li');
    component.textContent = `${quantity} × ${product.name}`;
    components.append(component);
  });
  const originalTotal = items.reduce((total, { product, quantity }) => total + customerFacingPrice(product) * quantity, 0);
  const price = document.createElement('p');
  price.className = 'marketplace-combo-price';
  const currentPrice = document.createElement('strong');
  currentPrice.textContent = formatPrice(offer.price_amount, offer.currency_code);
  price.append(currentPrice);
  if (originalTotal > Number(offer.price_amount)) {
    const regularPrice = document.createElement('del');
    regularPrice.textContent = formatPrice(originalTotal, offer.currency_code);
    price.append(regularPrice);
  }
  const order = document.createElement('a');
  order.className = 'primary-btn link-btn';
  order.href = '#';
  order.target = '_blank';
  order.rel = 'noopener noreferrer';
  order.textContent = 'Order combo on WhatsApp';
  order.addEventListener('click', (event) => {
    try {
      order.href = comboWhatsAppLink(offer, items);
    } catch (error) {
      event.preventDefault();
      showStatus(error.message, true);
    }
  });
  content.append(title, description, components, price, order);
  card.append(photo, content);
  comboOfferGrid.append(card);
}

async function loadComboOffers() {
  if (!supabaseConfigured || !comboOfferGrid || !comboOfferSection) return;
  const { data, error } = await supabase.from('marketplace_combo_offers')
    .select('id, name, description, price_amount, currency_code, marketplace_combo_offer_items(quantity, marketplace_products(id, name, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, image_path, stock_quantity, is_available, is_published, archived_at))')
    .eq('is_published', true)
    .eq('is_available', true)
    .order('created_at', { ascending: false });
  if (error) {
    console.error('Unable to load Marketplace combo offers:', error.message);
    return;
  }
  comboOfferGrid.replaceChildren();
  data.forEach(renderComboOffer);
  comboOfferSection.hidden = !comboOfferGrid.children.length;
}

function renderRating(product) {
  if (product.rating === null || product.rating === undefined) return null;
  const rating = Number(product.rating);
  if (!Number.isFinite(rating)) return null;
  const ratingElement = document.createElement('p');
  ratingElement.className = 'marketplace-product-rating';
  ratingElement.textContent = `★ ${rating.toFixed(1)}${Number(product.rating_count) ? ` · ${product.rating_count} reviews` : ''}`;
  ratingElement.setAttribute('aria-label', `Rated ${rating.toFixed(1)} out of 5`);
  return ratingElement;
}

function renderKeywords(product) {
  const keywords = Array.isArray(product.keywords) ? product.keywords.filter(Boolean) : [];
  if (!keywords.length) return null;

  const section = document.createElement('section');
  section.className = 'marketplace-detail-section';
  const heading = document.createElement('h3');
  heading.textContent = 'Explore by keyword';
  const list = document.createElement('div');
  list.className = 'marketplace-keyword-list';

  [...new Set(keywords)].forEach((keyword) => {
    const button = document.createElement('button');
    button.className = 'marketplace-keyword';
    button.type = 'button';
    button.textContent = keyword;
    button.addEventListener('click', () => {
      searchInput.value = keyword;
      categorySelect.value = '';
      renderProducts();
      productDialog.close();
      document.querySelector('#marketplace-products').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    list.append(button);
  });

  section.append(heading, list);
  return section;
}

function relatedProducts(product) {
  const keywords = new Set(Array.isArray(product.keywords) ? product.keywords : []);
  return products
    .filter((candidate) => candidate.id !== product.id && (
      (product.category && candidate.category === product.category)
      || (Array.isArray(candidate.keywords) && candidate.keywords.some((keyword) => keywords.has(keyword)))
    ))
    .slice(0, 4);
}

function renderRelatedProducts(product) {
  const matches = relatedProducts(product);
  if (!matches.length) return null;

  const section = document.createElement('section');
  section.className = 'marketplace-detail-section';
  const heading = document.createElement('h3');
  heading.textContent = 'You might also like';
  const list = document.createElement('div');
  list.className = 'marketplace-related-list';

  matches.forEach((related) => {
    const link = document.createElement('a');
    link.className = 'marketplace-related-product';
    link.href = productUrl(related).toString();
    link.setAttribute('aria-label', `View ${related.name}`);
    const image = document.createElement('img');
    image.src = supabase.storage.from('site-media').getPublicUrl(related.image_path).data.publicUrl;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    const details = document.createElement('span');
    details.className = 'marketplace-related-details';
    const name = document.createElement('strong');
    name.textContent = related.name;
    const price = document.createElement('small');
    const discount = activeDiscount(related);
    price.textContent = formatPrice(discount ? discount.discountedPrice : related.price_amount, related.currency_code);
    details.append(name, price);
    link.append(image, details);
    list.append(link);
  });

  section.append(heading, list);
  return section;
}

function openProductDetails(product) {
  productDialogContent.replaceChildren();

  const imagePaths = productImagePaths(product);
  const imageUrls = imagePaths.map(publicImageUrl);
  const gallery = document.createElement('div');
  gallery.className = 'marketplace-detail-gallery';
  const image = document.createElement('img');
  image.className = 'marketplace-detail-image';
  image.src = imageUrls[0];
  image.alt = product.name;
  image.decoding = 'async';
  gallery.append(image);
  if (imageUrls.length > 1) {
    const thumbnails = document.createElement('div');
    thumbnails.className = 'marketplace-detail-thumbnails';
    imageUrls.forEach((url, index) => {
      const thumbnail = document.createElement('button');
      thumbnail.className = 'marketplace-detail-thumbnail';
      thumbnail.type = 'button';
      thumbnail.setAttribute('aria-label', `Show product image ${index + 1}`);
      thumbnail.setAttribute('aria-pressed', String(index === 0));
      const thumbnailImage = document.createElement('img');
      thumbnailImage.src = url;
      thumbnailImage.alt = '';
      thumbnailImage.loading = 'lazy';
      thumbnail.append(thumbnailImage);
      thumbnail.addEventListener('click', () => {
        image.src = url;
        thumbnails.querySelectorAll('button').forEach((button) => {
          button.setAttribute('aria-pressed', String(button === thumbnail));
        });
      });
      thumbnails.append(thumbnail);
    });
    gallery.append(thumbnails);
  }

  const content = document.createElement('div');
  content.className = 'marketplace-detail-copy';
  if (product.brand) {
    const brand = document.createElement('p');
    brand.className = 'marketplace-product-brand';
    brand.textContent = product.brand;
    content.append(brand);
  }

  const title = document.createElement('h2');
  title.textContent = product.name;
  content.append(title);
  const priceBlock = document.createElement('div');
  priceBlock.className = 'marketplace-detail-price';
  const discount = activeDiscount(product);
  if (discount) {
    const originalPrice = document.createElement('del');
    originalPrice.textContent = formatPrice(discount.originalPrice, product.currency_code);
    const currentPrice = document.createElement('strong');
    currentPrice.textContent = formatPrice(discount.discountedPrice, product.currency_code);
    priceBlock.append(originalPrice, currentPrice);
  } else {
    const currentPrice = document.createElement('strong');
    currentPrice.textContent = formatPrice(product.price_amount, product.currency_code);
    priceBlock.append(currentPrice);
  }
  content.append(priceBlock);
  if (product.category) {
    const category = document.createElement('p');
    category.className = 'marketplace-product-category';
    category.textContent = product.category;
    content.append(category);
  }
  const rating = renderRating(product);
  if (rating) content.append(rating);

  if (product.short_description) {
    const shortDescription = document.createElement('p');
    shortDescription.className = 'marketplace-detail-short-description';
    shortDescription.textContent = product.short_description;
    content.append(shortDescription);
  }
  if (product.description) {
    const description = document.createElement('div');
    description.className = 'marketplace-detail-description';
    description.innerHTML = sanitizeRichHtml(product.description);
    content.append(description);
  }

  const availability = document.createElement('p');
  availability.className = `marketplace-product-availability${product.is_available ? Number(product.stock_quantity) === 1 ? ' is-low-stock' : '' : ' is-unavailable'}`;
  availability.textContent = !product.is_available ? 'Currently unavailable' : Number(product.stock_quantity) === 1 ? 'Only 1 in stock — order soon' : 'Available to order';
  content.append(priceBlock, availability, makeOrderLink(product));
  productDialogContent.append(gallery, content);
  const keywords = renderKeywords(product);
  const related = renderRelatedProducts(product);
  if (keywords) productDialogContent.append(keywords);
  if (related) productDialogContent.append(related);
  if (!productDialog.open) productDialog.showModal();
  productDialog.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderProduct(product) {
  const card = document.createElement('a');
  card.className = 'marketplace-product-card';
  card.href = productUrl(product).toString();
  card.setAttribute('aria-label', `View ${product.name} product details`);

  const imageFrame = document.createElement('div');
  imageFrame.className = 'marketplace-product-image-frame';
  const image = document.createElement('img');
  image.src = supabase.storage.from('site-media').getPublicUrl(product.image_path).data.publicUrl;
  image.alt = product.name;
  image.loading = 'lazy';
  image.decoding = 'async';
  imageFrame.append(image);
  const discount = activeDiscount(product);
  if (discount) {
    const badge = document.createElement('span');
    badge.className = 'marketplace-discount-badge';
    badge.textContent = 'Special price';
    imageFrame.append(badge);
  }

  const details = document.createElement('div');
  details.className = 'marketplace-product-details';
  if (product.brand) {
    const brand = document.createElement('p');
    brand.className = 'marketplace-product-brand';
    brand.textContent = product.brand;
    details.append(brand);
  }

  const title = document.createElement('h3');
  title.textContent = product.name;
  details.append(title);
  if (product.category) {
    const category = document.createElement('p');
    category.className = 'marketplace-product-category';
    category.textContent = product.category;
    details.append(category);
  }
  if (product.short_description) {
    const description = document.createElement('p');
    description.className = 'marketplace-product-description';
    description.textContent = product.short_description;
    details.append(description);
  }

  const rating = renderRating(product);
  if (rating) details.append(rating);
  const price = document.createElement('p');
  price.className = 'marketplace-product-price';
  if (discount) {
    const originalPrice = document.createElement('del');
    originalPrice.textContent = formatPrice(discount.originalPrice, product.currency_code);
    const currentPrice = document.createElement('strong');
    currentPrice.textContent = formatPrice(discount.discountedPrice, product.currency_code);
    price.append(originalPrice, currentPrice);
  } else {
    price.textContent = formatPrice(product.price_amount, product.currency_code);
  }

  const availability = document.createElement('p');
  availability.className = `marketplace-product-availability${product.is_available ? Number(product.stock_quantity) === 1 ? ' is-low-stock' : '' : ' is-unavailable'}`;
  availability.textContent = !product.is_available ? 'Currently unavailable' : Number(product.stock_quantity) === 1 ? 'Only 1 in stock — order soon' : 'Available to order';
  const viewDetails = document.createElement('span');
  viewDetails.className = 'marketplace-view-details';
  viewDetails.textContent = 'View details →';
  details.append(price, availability, viewDetails);
  card.append(imageFrame, details);
  productGrid.append(card);
}

function sortProducts(items) {
  const sortBy = sortSelect.value;
  return [...items].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'rating') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
    if (sortBy === 'category') return (a.category || '').localeCompare(b.category || '');
    return new Date(b.created_at) - new Date(a.created_at);
  });
}

function renderProducts() {
  if (!productsLoaded) return;
  const query = searchInput.value.trim().toLocaleLowerCase();
  const selectedCategory = categorySelect.value;
  const filtered = products.filter((product) => {
    const searchable = [
      product.name,
      product.brand,
      product.category,
      product.short_description,
      product.description,
      ...(Array.isArray(product.keywords) ? product.keywords : []),
    ].join(' ').toLocaleLowerCase();
    return searchable.includes(query) && (!selectedCategory || product.category === selectedCategory);
  });
  const categoryLinks = productGrid.querySelector('.marketplace-category-links');
  productGrid.replaceChildren();
  if (categoryLinks) productGrid.append(categoryLinks);
  sortProducts(filtered).forEach(renderProduct);
  if (!filtered.length) {
    showStatus(products.length ? 'No products match your search. Try another name or keyword.' : 'New products are on the way. Please check back soon.');
    return;
  }
  marketplaceStatus.hidden = true;
}

async function loadProducts() {
  if (!supabaseConfigured) {
    showStatus('The marketplace is not connected yet. Please contact AGAM for product enquiries.', true);
    return;
  }

  let result = await supabase
    .from('marketplace_products')
    .select('id, name, brand, category, short_description, description, keywords, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, rating, rating_count, image_path, image_paths, is_available, stock_quantity, created_at')
    .eq('is_published', true)
    .is('archived_at', null)
    .order('created_at', { ascending: false });

  if (result.error?.code === '42703' && /image_paths|stock_quantity/i.test(result.error.message)) {
    result = await supabase
      .from('marketplace_products')
      .select('id, name, brand, category, short_description, description, keywords, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, rating, rating_count, image_path, is_available, created_at')
      .eq('is_published', true)
      .is('archived_at', null)
      .order('created_at', { ascending: false });
  }
  const { data, error } = result;
  if (error) {
    console.error('Unable to load marketplace products:', error.message);
    showStatus(error.code === '42703' || /column .* does not exist/i.test(error.message)
      ? 'Product listings are temporarily unavailable during a marketplace update. Please check back soon.'
      : 'Products could not be loaded. Please try again later.', true);
    return;
  }

  products = data;
  productSlugs = buildProductSlugMap(products);
  productsLoaded = true;
  const selectedCategory = categorySelect.value;
  const categories = [...new Set(data.map((product) => product.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  categorySelect.replaceChildren(new Option('All categories', ''));
  categories.forEach((category) => categorySelect.add(new Option(category, category)));
  categorySelect.value = categories.includes(selectedCategory) ? selectedCategory : '';
  renderProducts();

  const requestedProductId = new URLSearchParams(window.location.search).get('product');
  const requestedProduct = products.find((product) => String(product.id) === requestedProductId);
  if (requestedProduct) {
    updateProductMetadata(requestedProduct);
    const newUrl = productUrl(requestedProduct).toString();
    if (window.location.href !== newUrl) window.location.replace(newUrl);
  }
}

searchInput.addEventListener('input', renderProducts);
sortSelect.addEventListener('change', renderProducts);
categorySelect.addEventListener('change', renderProducts);
closeDialogButton.addEventListener('click', () => productDialog.close());
productDialog.addEventListener('close', () => {
  if (!new URLSearchParams(window.location.search).has('product')) {
    document.title = 'Marketplace | AGAM 3D Solutions';
    marketplaceHeading.textContent = defaultHeading;
    marketplaceIntro.textContent = defaultIntro;
  }
});
productDialog.addEventListener('click', (event) => {
  if (event.target === productDialog) productDialog.close();
});

if (productGrid && marketplaceStatus) {
  loadProducts();
  loadComboOffers();
}
