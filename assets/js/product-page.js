import { buildCategorySlugMap, buildProductSlugMap } from './product-slugs.js';

function bindGallery(container, mainImage) {
  container.addEventListener('click', (event) => {
    const thumbnail = event.target.closest('[data-product-image]');
    if (!(thumbnail instanceof HTMLButtonElement)) return;

    const imageUrl = thumbnail.dataset.productImage;
    if (!imageUrl) return;

    mainImage.src = imageUrl;
    mainImage.alt = thumbnail.dataset.productAlt || mainImage.alt;
    container.querySelectorAll('[data-product-image]').forEach((item) => {
      item.setAttribute('aria-pressed', String(item === thumbnail));
    });
  });
}

document.querySelectorAll('[data-product-thumbnails]').forEach((container) => {
  const mainImage = document.querySelector('[data-product-main-image]');
  if (mainImage) bindGallery(container, mainImage);
});

function imagePathsFor(product) {
  const paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
  return [...new Set([product.image_path, ...paths].filter(Boolean))].slice(0, 5);
}

async function queryProducts(supabase, includeGallery, includeStock = true) {
  const fields = `id,name,brand,category,short_description,description,keywords,price_amount,currency_code,image_path,is_available,${includeStock ? 'stock_quantity,' : ''}rating,rating_count,created_at`;
  const selectedFields = includeGallery ? `${fields},image_paths` : fields;
  const products = [];

  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('marketplace_products')
      .select(selectedFields)
      .eq('is_published', true)
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .range(from, from + 999);

    if (error) return { data: null, error };
    products.push(...data);
    if (data.length < 1000) return { data: products, error: null };
  }
}

async function loadPublishedProducts(supabase) {
  let result = await queryProducts(supabase, true);
  if (result.error?.code === '42703' && /image_paths/i.test(result.error.message)) {
    result = await queryProducts(supabase, false);
  }
  if (result.error?.code === '42703' && /stock_quantity/i.test(result.error.message)) {
    result = await queryProducts(supabase, false, false);
  }
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

function setMetadata(product, canonical, description, images) {
  document.title = `${product.name} | AGAM 3D Solutions`;
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('link[rel="canonical"]').href = canonical;
  document.querySelector('meta[property="og:title"]').content = document.title;
  document.querySelector('meta[property="og:description"]').content = description;
  document.querySelector('meta[property="og:url"]').content = canonical;
  document.querySelector('meta[property="og:image"]').content = images[0] || '';
  document.querySelector('meta[name="robots"]')?.remove();

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description,
    image: images,
    sku: String(product.id),
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: product.currency_code || 'LKR',
      price: Number(product.price_amount).toFixed(2),
      availability: `https://schema.org/${product.is_available ? 'InStock' : 'OutOfStock'}`,
      itemCondition: 'https://schema.org/NewCondition',
    },
  };
  if (product.brand) structuredData.brand = { '@type': 'Brand', name: product.brand };
  if (product.category) structuredData.category = product.category;

  let schemaScript = document.querySelector('[data-product-schema]');
  if (!schemaScript) {
    schemaScript = document.createElement('script');
    schemaScript.type = 'application/ld+json';
    schemaScript.dataset.productSchema = '';
    document.head.append(schemaScript);
  }
  schemaScript.textContent = JSON.stringify(structuredData);
}

function renderThumbnails(container, product, images) {
  if (images.length < 2) return;

  images.forEach((image, index) => {
    const button = document.createElement('button');
    button.className = 'seo-product-thumbnail';
    button.type = 'button';
    button.dataset.productImage = image;
    button.dataset.productAlt = `${product.name} image ${index + 1}`;
    button.setAttribute('aria-label', `Show product image ${index + 1}`);
    button.setAttribute('aria-pressed', String(index === 0));
    const thumbnailImage = document.createElement('img');
    thumbnailImage.src = image;
    thumbnailImage.alt = '';
    thumbnailImage.loading = 'lazy';
    thumbnailImage.decoding = 'async';
    button.append(thumbnailImage);
    container.append(button);
  });
}

function renderRelatedProducts(container, products, currentProduct, productSlugs, supabase) {
  const keywords = new Set(Array.isArray(currentProduct.keywords) ? currentProduct.keywords : []);
  const others = products.filter((product) => product.id !== currentProduct.id);
  const matchingProducts = others.filter((product) => (
    (currentProduct.category && product.category === currentProduct.category)
    || (Array.isArray(product.keywords) && product.keywords.some((keyword) => keywords.has(keyword)))
  ));
  const related = (matchingProducts.length ? matchingProducts : others).slice(0, 4);
  if (!related.length) return;

  const list = container.querySelector('[data-related-products-list]');
  related.forEach((product) => {
    const slug = productSlugs.get(String(product.id));
    if (!slug) return;
    const link = document.createElement('a');
    link.className = 'marketplace-related-product';
    link.href = `/products/${encodeURIComponent(slug)}.html`;
    link.setAttribute('aria-label', `View ${product.name}`);
    const image = document.createElement('img');
    image.src = supabase.storage.from('site-media').getPublicUrl(product.image_path).data.publicUrl;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    const details = document.createElement('span');
    details.className = 'marketplace-related-details';
    const name = document.createElement('strong');
    name.textContent = product.name;
    const category = document.createElement('small');
    category.textContent = product.category || 'AGAM Marketplace';
    details.append(name, category);
    link.append(image, details);
    list.append(link);
  });

  if (list.childElementCount) {
    container.querySelector('h2').textContent = currentProduct.category
      ? `More in ${currentProduct.category}`
      : 'You might also like';
    container.hidden = false;
  }
}

async function loadDynamicProductPage(root) {
  const status = root.querySelector('[data-product-status]');
  const slug = new URLSearchParams(window.location.search).get('slug');
  if (!slug) {
    status.textContent = 'This product link is missing its slug.';
    return;
  }

  const [{ supabase, supabaseConfigured }, { richHtmlToText, sanitizeRichHtml }] = await Promise.all([
    import('./supabase-client.js'),
    import('./rich-text.js'),
  ]);
  if (!supabaseConfigured || !supabase) {
    throw new Error('The marketplace is not connected yet.');
  }

  const products = await loadPublishedProducts(supabase);
  const productSlugs = buildProductSlugMap(products);
  const product = products.find((item) => productSlugs.get(String(item.id)) === slug);
  if (!product) {
    status.textContent = 'This product is unavailable or no longer published.';
    return;
  }

  const images = imagePathsFor(product)
    .map((imagePath) => supabase.storage.from('site-media').getPublicUrl(imagePath).data.publicUrl);
  const description = String(product.short_description || richHtmlToText(product.description) || `Shop ${product.name} from AGAM 3D Solutions in Sri Lanka.`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  const canonical = new URL(`/products/${encodeURIComponent(slug)}.html`, window.location.origin).toString();
  setMetadata(product, canonical, description, images);

  const content = root.querySelector('[data-product-content]');
  const mainImage = content.querySelector('[data-product-main-image]');
  const thumbnails = content.querySelector('[data-product-thumbnails]');
  mainImage.src = images[0] || '';
  mainImage.alt = product.name;
  thumbnails.replaceChildren();
  renderThumbnails(thumbnails, product, images);

  content.querySelector('[data-product-name]').textContent = product.name;
  const brand = content.querySelector('[data-product-brand]');
  brand.textContent = product.brand || '';
  brand.hidden = !product.brand;

  const category = content.querySelector('[data-product-category]');
  if (product.category) {
    const categorySlugs = buildCategorySlugMap(products.map((item) => item.category));
    const categoryLink = category.querySelector('a');
    categoryLink.href = `/categories/${encodeURIComponent(categorySlugs.get(String(product.category).trim()))}.html`;
    categoryLink.textContent = product.category;
    category.hidden = false;
  }

  const currency = product.currency_code || 'LKR';
  content.querySelector('[data-product-price]').textContent = `${currency} ${Number(product.price_amount).toFixed(2)}`;
  const shortDescription = content.querySelector('[data-product-short-description]');
  shortDescription.textContent = product.short_description || '';
  shortDescription.hidden = !product.short_description;
  const fullDescription = content.querySelector('[data-product-description]');
  fullDescription.innerHTML = sanitizeRichHtml(product.description || '');
  fullDescription.hidden = !product.description;

  const availability = content.querySelector('[data-product-availability]');
  availability.textContent = !product.is_available ? 'Currently unavailable' : Number(product.stock_quantity) === 1 ? 'Only 1 in stock — order soon' : 'Available to order';
  availability.classList.toggle('is-unavailable', !product.is_available);
  availability.classList.toggle('is-low-stock', product.is_available && Number(product.stock_quantity) === 1);
  const orderLink = content.querySelector('[data-product-order]');
  orderLink.textContent = product.is_available ? 'Order on WhatsApp' : 'Ask about availability';
  orderLink.href = `https://wa.me/94716889450?text=${encodeURIComponent(`Hello, I would like to order "${product.name}" (${currency} ${Number(product.price_amount).toFixed(2)}). Please share the next steps.`)}`;

  renderRelatedProducts(root.querySelector('[data-product-related]'), products, product, productSlugs, supabase);
  status.hidden = true;
  content.hidden = false;
}

const dynamicProductRoot = document.querySelector('[data-dynamic-product-page]');
if (dynamicProductRoot) {
  loadDynamicProductPage(dynamicProductRoot).catch((error) => {
    console.error('Unable to load product details:', error);
    const status = dynamicProductRoot.querySelector('[data-product-status]');
    status.textContent = 'Product details could not be loaded. Please try again later.';
  });
}
