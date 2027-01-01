import { supabase, supabaseConfigured } from './supabase-client.js';
import { sanitizeRichHtml } from './rich-text.js';
import { adjustStock, fetchAllSales, readStock, shopToday } from './marketplace-stock.js?v=13';
import { permanentlyDeleteProduct } from './marketplace-product-actions.js';

const loginPanel = document.querySelector('#loginPanel');
const dashboard = document.querySelector('#dashboard');
const adminOverview = document.querySelector('#adminOverview');
const adminPanels = [...document.querySelectorAll('.admin-panel-view')];
const loginForm = document.querySelector('#loginForm');
const loginStatus = document.querySelector('#loginStatus');
const signOutButton = document.querySelector('#signOutButton');
const contentForm = document.querySelector('#contentForm');
const contentStatus = document.querySelector('#contentStatus');
const contentList = document.querySelector('#contentList');
const galleryUploadForm = document.querySelector('#galleryUploadForm');
const galleryStatus = document.querySelector('#galleryStatus');
const galleryList = document.querySelector('#galleryList');
const productForm = document.querySelector('#productForm');
const productStatus = document.querySelector('#productStatus');
const productList = document.querySelector('#productList');
const productArchiveFilter = document.querySelector('#productArchiveFilter');
const saveProductButton = document.querySelector('#saveProductButton');
const cancelProductEditButton = document.querySelector('#cancelProductEdit');
const productDescriptionEditor = document.querySelector('#productDescriptionEditor');
const productDescriptionInput = productForm.elements.description;
const enquiryList = document.querySelector('#enquiryList');
const enquiryStatus = document.querySelector('#enquiryStatus');
const salesForm = document.querySelector('#salesForm');
const salesStatus = document.querySelector('#salesStatus');
const salesList = document.querySelector('#salesList');
const salesSummary = document.querySelector('#salesSummary');
const saveSaleButton = document.querySelector('#saveSaleButton');
let editingProduct = null;
let savedDescriptionSelection = null;

function productImagePaths(product) {
  const paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
  return paths.length ? [...new Set([product.image_path, ...paths].filter(Boolean))] : [product.image_path].filter(Boolean);
}

function setProductDescription(html) {
  const safeHtml = sanitizeRichHtml(html);
  productDescriptionEditor.innerHTML = safeHtml;
  productDescriptionInput.value = safeHtml;
}

function applyDescriptionFontSize(size) {
  const selection = window.getSelection();
  const range = savedDescriptionSelection;
  if (!selection || !range || range.collapsed || !productDescriptionEditor.contains(range.commonAncestorContainer)) return;
  const span = document.createElement('span');
  span.style.fontSize = size;
  span.append(range.extractContents());
  range.insertNode(span);
  selection.removeAllRanges();
  selection.addRange(range);
  productDescriptionEditor.dispatchEvent(new Event('input', { bubbles: true }));
}

function applyDescriptionLineHeight(height) {
  const selection = savedDescriptionSelection;
  if (!selection || !productDescriptionEditor.contains(selection.commonAncestorContainer)) return;
  let block = selection.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? selection.commonAncestorContainer
    : selection.commonAncestorContainer.parentElement;
  block = block?.closest('p, div, li, h3, h4');
  if (!block || !productDescriptionEditor.contains(block)) {
    document.execCommand('formatBlock', false, 'p');
    const activeSelection = window.getSelection();
    block = activeSelection?.anchorNode?.parentElement?.closest('p, div, li, h3, h4');
  }
  if (block) {
    block.style.lineHeight = height;
    productDescriptionEditor.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function formatProductPrice(amount, currency) {
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-LK', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function toLocalDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function productLoadErrorMessage(error) {
  if (error.code === '42703' || /column .* does not exist/i.test(error.message)) {
    if (/archived_at|archived_was_published/i.test(error.message)) {
      return 'Product archive database update is required. Run backend/product-archive-migration.sql in Supabase, then refresh this page.';
    }
    return 'Marketplace database needs updating. Run backend/marketplace-enhancements.sql in Supabase, then refresh this page.';
  }
  return `Could not load marketplace products: ${error.message}`;
}

document.querySelectorAll('[data-admin-view]').forEach((button) => {
  button.addEventListener('click', () => {
    const activePanel = adminPanels.find((panel) => panel.id === button.dataset.adminView);
    if (!activePanel) throw new Error(`Unknown admin panel: ${button.dataset.adminView}`);

    adminOverview.hidden = true;
    adminPanels.forEach((panel) => {
      panel.hidden = panel !== activePanel;
    });
    document.querySelectorAll('[data-admin-view]').forEach((viewButton) => {
      viewButton.setAttribute('aria-expanded', String(viewButton === button));
    });
    activePanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

document.querySelectorAll('[data-admin-home]').forEach((button) => {
  button.addEventListener('click', () => {
    adminPanels.forEach((panel) => {
      panel.hidden = true;
    });
    document.querySelectorAll('[data-admin-view]').forEach((viewButton) => {
      viewButton.setAttribute('aria-expanded', 'false');
    });
    adminOverview.hidden = false;
    adminOverview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

function showStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle('is-error', isError);
}

function requireConfiguration() {
  if (!supabaseConfigured) {
    showStatus(loginStatus, 'Add your Supabase project URL and public anon key in assets/js/supabase-config.js, then reload.', true);
    return false;
  }
  return true;
}

function readableContentName(key) {
  return key.split('.')
    .map((part) => part.replace(/[-_]/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase()))
    .join(' / ');
}

async function loadContent() {
  const { data, error } = await supabase
    .from('site_content')
    .select('content_key, content_value, is_published, updated_at')
    .order('content_key');
  if (error) throw error;

  contentList.replaceChildren();
  const contentKeySelect = contentForm.elements.content_key;
  const selectedKey = contentKeySelect.value;
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a page description';
  contentKeySelect.replaceChildren(placeholder);

  data.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.content_key;
    option.textContent = readableContentName(item.content_key);
    contentKeySelect.append(option);

    const row = document.createElement('article');
    row.className = 'admin-content-row';
    const details = document.createElement('div');
    const key = document.createElement('strong');
    key.textContent = readableContentName(item.content_key);
    const technicalKey = document.createElement('small');
    technicalKey.textContent = item.content_key;
    const value = document.createElement('p');
    value.textContent = item.content_value;
    details.append(key, technicalKey, value);

    const edit = document.createElement('button');
    edit.className = 'secondary-btn';
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => {
      contentForm.elements.content_key.value = item.content_key;
      contentForm.elements.content_value.value = item.content_value;
      contentForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    row.append(details, edit);
    contentList.append(row);
  });
  contentKeySelect.value = selectedKey;
}

async function loadGallery() {
  const { data, error } = await supabase
    .from('customer_gallery')
    .select('id, storage_path, caption, alt_text, is_pinned, pinned_at, is_published, created_at')
    .order('is_pinned', { ascending: false })
    .order('pinned_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw error;

  galleryList.replaceChildren();
  if (!data.length) {
    galleryList.textContent = 'No customer photos uploaded yet.';
    return;
  }

  data.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'admin-gallery-card';

    const image = document.createElement('img');
    image.src = supabase.storage.from('site-media').getPublicUrl(item.storage_path).data.publicUrl;
    image.alt = item.alt_text;
    image.loading = 'lazy';
    image.decoding = 'async';

    const details = document.createElement('div');
    details.className = 'admin-gallery-details';
    const caption = document.createElement('strong');
    caption.textContent = item.caption || item.alt_text;
    const state = document.createElement('p');
    state.textContent = `${item.is_published ? 'Published' : 'Hidden'}${item.is_pinned ? ' · Pinned first' : ''}`;
    details.append(caption, state);

    const actions = document.createElement('div');
    actions.className = 'admin-gallery-actions';
    const pinButton = document.createElement('button');
    pinButton.className = 'secondary-btn';
    pinButton.type = 'button';
    pinButton.textContent = item.is_pinned ? 'Unpin' : 'Pin to top';
    pinButton.addEventListener('click', async () => {
      pinButton.disabled = true;
      try {
        const { error: updateError } = await supabase
          .from('customer_gallery')
          .update({ is_pinned: !item.is_pinned })
          .eq('id', item.id);
        if (updateError) throw updateError;
        showStatus(galleryStatus, item.is_pinned
          ? 'Photo unpinned.'
          : 'Photo pinned. If all 9 pin slots were in use, the oldest pin was automatically removed.');
      } catch (error) {
        showStatus(galleryStatus, `Could not update pin: ${error.message}`, true);
      } finally {
        pinButton.disabled = false;
      }
      try {
        await loadGallery();
      } catch (error) {
        showStatus(galleryStatus, `Pin was updated, but the gallery list could not refresh: ${error.message}`, true);
      }
    });

    const deleteButton = document.createElement('button');
    deleteButton.className = 'secondary-btn danger-btn';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete photo';
    deleteButton.addEventListener('click', async () => {
      if (!window.confirm('Delete this photo from the public gallery and image storage?')) return;
      deleteButton.disabled = true;
      try {
        const { error: hideError } = await supabase
          .from('customer_gallery')
          .update({ is_published: false })
          .eq('id', item.id);
        if (hideError) throw new Error(`Could not hide photo before deletion: ${hideError.message}`);

        const { error: storageError } = await supabase.storage.from('site-media').remove([item.storage_path]);
        if (storageError) throw new Error(`Photo is hidden, but its storage file could not be deleted: ${storageError.message}. Retry deletion after checking storage permissions.`);

        const { error: rowError } = await supabase.from('customer_gallery').delete().eq('id', item.id);
        if (rowError) throw new Error(`Image file deleted, but its hidden gallery record could not be removed: ${rowError.message}.`);

        showStatus(galleryStatus, 'Photo and stored image deleted.');
      } catch (error) {
        showStatus(galleryStatus, error.message, true);
      } finally {
        try {
          await loadGallery();
        } catch (loadError) {
          showStatus(galleryStatus, `Gallery could not refresh: ${loadError.message}`, true);
        }
        deleteButton.disabled = false;
      }
    });

    actions.append(pinButton, deleteButton);
    card.append(image, details, actions);
    galleryList.append(card);
  });
}

async function loadProducts() {
  let result = await supabase
    .from('marketplace_products')
    .select('id, name, brand, category, short_description, description, keywords, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, rating, rating_count, image_path, image_paths, is_available, is_published, archived_at, archived_was_published, inventory_location, stock_quantity, created_at')
    .order('created_at', { ascending: false });
  if (result.error?.code === '42703' && /image_paths/i.test(result.error.message)) {
    result = await supabase
      .from('marketplace_products')
      .select('id, name, brand, category, short_description, description, keywords, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, rating, rating_count, image_path, is_available, is_published, archived_at, archived_was_published, inventory_location, stock_quantity, created_at')
      .order('created_at', { ascending: false });
  }
  const { data, error } = result;
  if (error) throw new Error(productLoadErrorMessage(error));
  const { data: costs, error: costsError } = await supabase.from('marketplace_product_costs').select('product_id, purchase_price');
  if (costsError) {
    throw new Error(/marketplace_product_costs|does not exist/i.test(costsError.message)
      ? 'Purchase-cost database update is required. Run backend/marketplace-product-and-combo-migration.sql in Supabase, then refresh this page.'
      : `Could not load purchase costs: ${costsError.message}`);
  }
  const costByProduct = new Map(costs.map((cost) => [cost.product_id, cost.purchase_price]));
  data.forEach((product) => { product.purchase_price = costByProduct.get(product.id) ?? null; });
  const categoryList = document.querySelector('#storeCategories');
  categoryList.replaceChildren(...[...new Set(data.map((product) => product.category?.trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
    .map((category) => new Option(category, category)));

  productList.replaceChildren();
  const showingArchived = productArchiveFilter.value === 'archived';
  const visibleProducts = data.filter((product) => Boolean(product.archived_at) === showingArchived);
  if (!visibleProducts.length) {
    productList.textContent = showingArchived ? 'No archived products.' : 'No active products added yet.';
    return;
  }

  visibleProducts.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'admin-product-card';

    const image = document.createElement('img');
    image.src = supabase.storage.from('site-media').getPublicUrl(item.image_path).data.publicUrl;
    image.alt = item.name;
    image.loading = 'lazy';
    image.decoding = 'async';

    const details = document.createElement('div');
    details.className = 'admin-product-details';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const brand = document.createElement('p');
    brand.textContent = item.brand || 'No brand set';
    const category = document.createElement('p');
    category.textContent = item.category || 'No category';
    const shortDescription = document.createElement('p');
    shortDescription.textContent = item.short_description;
    const price = document.createElement('p');
    price.textContent = `${formatProductPrice(item.price_amount, item.currency_code)}${Number(item.discount_value) > 0 ? ` · ${item.discount_type === 'percentage' ? `${item.discount_value}%` : formatProductPrice(item.discount_value, item.currency_code)} discount` : ''}`;
    const purchaseCost = document.createElement('p');
    purchaseCost.textContent = item.purchase_price === null
      ? 'Purchase cost not entered'
      : `Purchase cost: ${formatProductPrice(item.purchase_price, item.currency_code)}`;
    const stock = document.createElement('p');
    stock.textContent = `Stock: ${Number(item.stock_quantity || 0)} · ${item.inventory_location || 'Jaffna'}`;
    const state = document.createElement('p');
    state.textContent = item.archived_at
      ? 'Archived · Sales history retained'
      : `${item.is_published ? 'Published' : 'Draft'} · ${item.is_available ? 'Available' : 'Unavailable'}`;
    details.append(name, brand, category, shortDescription, price, purchaseCost, stock, state);
    if (item.rating !== null) {
      const rating = document.createElement('p');
      rating.textContent = `★ ${Number(item.rating).toFixed(1)}${item.rating_count ? ` · ${item.rating_count} reviews` : ''}`;
      details.append(rating);
    }
    if (item.description) {
      const description = document.createElement('div');
      description.className = 'admin-product-rich-description';
      description.innerHTML = sanitizeRichHtml(item.description);
      details.append(description);
    }

    const actions = document.createElement('div');
    actions.className = 'admin-product-actions';
    const editButton = document.createElement('button');
    editButton.className = 'secondary-btn';
    editButton.type = 'button';
    editButton.textContent = 'Edit';
    editButton.addEventListener('click', () => {
      editingProduct = item;
      productForm.elements.product_id.value = item.id;
      productForm.elements.name.value = item.name;
      productForm.elements.brand.value = item.brand || '';
      productForm.elements.category.value = item.category || '';
      productForm.elements.short_description.value = item.short_description || '';
      setProductDescription(item.description);
      productForm.elements.keywords.value = Array.isArray(item.keywords) ? item.keywords.join(', ') : '';
      productForm.elements.price_amount.value = item.price_amount;
      productForm.elements.currency_code.value = item.currency_code;
      productForm.elements.discount_type.value = item.discount_type;
      productForm.elements.discount_value.value = item.discount_value;
      productForm.elements.discount_start_at.value = toLocalDateTime(item.discount_start_at);
      productForm.elements.discount_end_at.value = toLocalDateTime(item.discount_end_at);
      productForm.elements.rating.value = item.rating ?? '';
      productForm.elements.rating_count.value = item.rating_count ?? 0;
      productForm.elements.purchase_price.value = item.purchase_price ?? '';
      productForm.elements.stock_quantity.value = item.stock_quantity ?? 0;
      productForm.elements.inventory_location.value = item.inventory_location === 'Colombo' ? 'Colombo' : 'Jaffna';
      productForm.elements.image.value = '';
      productForm.querySelector(`input[name="is_available"][value="${item.is_available ? 'true' : 'false'}"]`).checked = true;
      productForm.elements.is_published.checked = item.is_published;
      saveProductButton.textContent = 'Update product';
      cancelProductEditButton.hidden = false;
      productForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const archiveButton = document.createElement('button');
    archiveButton.className = item.archived_at ? 'secondary-btn' : 'secondary-btn danger-btn';
    archiveButton.type = 'button';
    archiveButton.textContent = item.archived_at ? 'Restore' : 'Archive';
    archiveButton.addEventListener('click', async () => {
      const isArchived = Boolean(item.archived_at);
      if (!isArchived && !window.confirm(`Archive "${item.name}"? It will be hidden from the shop, while its sales history is retained.`)) return;
      archiveButton.disabled = true;
      try {
        const changes = isArchived
          ? {
            archived_at: null,
            archived_was_published: null,
            is_published: item.archived_was_published === true,
            updated_at: new Date().toISOString(),
          }
          : {
            archived_at: new Date().toISOString(),
            archived_was_published: item.is_published,
            is_published: false,
            updated_at: new Date().toISOString(),
          };
        const { error } = await supabase
          .from('marketplace_products')
          .update(changes)
          .eq('id', item.id);
        if (error) throw new Error(`Could not ${isArchived ? 'restore' : 'archive'} product: ${error.message}`);
        showStatus(productStatus, isArchived ? 'Product restored.' : 'Product archived. Sales history and images were retained.');
      } catch (archiveError) {
        showStatus(productStatus, archiveError.message, true);
      } finally {
        try {
          await loadProducts();
        } catch (loadError) {
          showStatus(productStatus, `Products could not refresh: ${loadError.message}`, true);
        }
        archiveButton.disabled = false;
      }
    });

    const deleteButton = document.createElement('button');
    deleteButton.className = 'secondary-btn danger-btn';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete permanently';
    deleteButton.addEventListener('click', async () => {
      deleteButton.disabled = true;
      try {
        const message = await permanentlyDeleteProduct(supabase, item);
        if (message) showStatus(productStatus, message, message.startsWith('Product deleted, but'));
      } catch (deleteError) {
        showStatus(productStatus, deleteError.message, true);
      } finally {
        await loadProducts().catch((loadError) => showStatus(productStatus, `Products could not refresh: ${loadError.message}`, true));
        deleteButton.disabled = false;
      }
    });

    actions.append(editButton, archiveButton, deleteButton);
    card.append(image, details, actions);
    productList.append(card);
  });
}

productArchiveFilter.addEventListener('change', () => {
  loadProducts().catch((loadError) => showStatus(productStatus, loadError.message, true));
});

async function loadEnquiries() {
  const { data, error } = await supabase
    .from('enquiries')
    .select('id, service_type, customer_name, email, whatsapp, project_details, dimensions, quantity, deadline, status, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;

  enquiryList.replaceChildren();
  if (!data.length) {
    enquiryList.textContent = 'No enquiries yet.';
    return;
  }
  data.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'admin-enquiry-card';
    const title = document.createElement('h3');
    title.textContent = `${item.service_type === 'pcb' ? 'PCB design & fabrication' : '3D printing'} · ${item.customer_name}`;
    const details = document.createElement('p');
    details.textContent = `${item.email} · ${item.whatsapp} · ${new Date(item.created_at).toLocaleString()}`;
    const description = document.createElement('p');
    description.textContent = item.project_details;
    const supplemental = [item.dimensions, item.quantity ? `Qty ${item.quantity}` : '', item.deadline ? `Deadline ${item.deadline}` : ''].filter(Boolean).join(' · ');
    const meta = document.createElement('p');
    meta.textContent = supplemental;
    const status = document.createElement('select');
    status.setAttribute('aria-label', `Status for ${item.customer_name}'s request`);
    ['new', 'reviewing', 'quoted', 'completed', 'closed'].forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      option.selected = value === item.status;
      status.append(option);
    });
    status.addEventListener('change', async () => {
      const { error: updateError } = await supabase.from('enquiries').update({ status: status.value }).eq('id', item.id);
      if (updateError) {
        showStatus(enquiryStatus, `Could not update request: ${updateError.message}`, true);
        status.value = item.status;
        return;
      }
      item.status = status.value;
      showStatus(enquiryStatus, 'Request status updated.');
    });
    card.append(title, details, description);
    if (supplemental) card.append(meta);
    card.append(status);
    enquiryList.append(card);
  });
}

function salesErrorMessage(error) {
  if (/product_name_snapshot|combo_offer_id|marketplace_combo_sale_items|marketplace_combo_offers/i.test(error.message)) {
    return 'Marketplace product/combo database update is required. Run backend/marketplace-product-and-combo-migration.sql in Supabase, then refresh this page.';
  }
  if (error.code === '42P01' || error.code === '42703' || /relation .*marketplace_sales|column .* does not exist/i.test(error.message)) {
    return 'Sales dashboard needs its database table. Run backend/marketplace-sales-migration.sql in Supabase, then refresh this page.';
  }
  return `Could not load sales: ${error.message}`;
}

function salesTotalsByCurrency(sales, value) {
  return sales.reduce((totals, item) => {
    const currency = item.currency_code || 'LKR';
    totals[currency] = (totals[currency] || 0) + Number(item[value]) * Number(item.quantity_sold);
    return totals;
  }, {});
}

function formatSalesTotals(totals) {
  const entries = Object.entries(totals);
  return entries.length ? entries.map(([currency, amount]) => formatProductPrice(amount, currency)).join(' · ') : '—';
}

function renderSalesSummary(sales) {
  const units = sales.reduce((total, item) => total + Number(item.quantity_sold), 0);
  const revenue = salesTotalsByCurrency(sales, 'sold_price');
  const cost = salesTotalsByCurrency(sales, 'buy_price');
  const profit = Object.fromEntries(new Set([...Object.keys(revenue), ...Object.keys(cost)]).entries()
    .map(([currency]) => [currency, (revenue[currency] || 0) - (cost[currency] || 0)]));
  const cards = [
    ['Units sold', units.toLocaleString()],
    ['Revenue', formatSalesTotals(revenue)],
    ['Buying cost', formatSalesTotals(cost)],
    ['Gross profit', formatSalesTotals(profit)],
  ];
  salesSummary.replaceChildren(...cards.map(([label, value]) => {
    const card = document.createElement('article');
    card.className = 'admin-sales-stat';
    const valueElement = document.createElement('strong');
    valueElement.textContent = value;
    const labelElement = document.createElement('span');
    labelElement.textContent = label;
    card.append(valueElement, labelElement);
    return card;
  }));
}

async function loadSalesDashboard() {
  const [{ data: products, error: productsError }, { data: costs, error: costsError }, { data: sales, error: salesError }] = await Promise.all([
    supabase.from('marketplace_products').select('id, name, price_amount, currency_code').is('archived_at', null).order('name', { ascending: true }),
    supabase.from('marketplace_product_costs').select('product_id, purchase_price'),
    fetchAllSales(supabase),
  ]);
  if (productsError) throw new Error(salesErrorMessage(productsError));
  if (costsError) throw new Error(/marketplace_product_costs|does not exist/i.test(costsError.message)
    ? 'Purchase-cost database update is required. Run backend/marketplace-product-and-combo-migration.sql in Supabase, then refresh this page.'
    : `Could not load product purchase costs: ${costsError.message}`);
  if (salesError) throw new Error(salesErrorMessage(salesError));

  const costByProduct = new Map(costs.map((cost) => [cost.product_id, cost.purchase_price]));
  const productSelect = salesForm.elements.product_id;
  productSelect.replaceChildren(new Option('Choose a product', ''));
  products.forEach((product) => {
    const option = new Option(`${product.name} · ${formatProductPrice(product.price_amount, product.currency_code)}`, product.id);
    option.dataset.currency = product.currency_code;
    option.dataset.price = product.price_amount;
    option.dataset.purchasePrice = costByProduct.get(product.id) ?? '';
    option.dataset.name = product.name;
    productSelect.append(option);
  });

  renderSalesSummary(sales);
  salesList.replaceChildren();
  if (!sales.length) {
    salesList.textContent = 'No sales recorded yet.';
    return;
  }

  // Totals above cover every sale; the list shows the newest 200.
  sales.slice(0, 200).forEach((item) => {
    const relatedProduct = Array.isArray(item.marketplace_products) ? item.marketplace_products[0] : item.marketplace_products;
    const currency = item.currency_code || 'LKR';
    const revenue = Number(item.sold_price) * Number(item.quantity_sold);
    const cost = Number(item.buy_price) * Number(item.quantity_sold);
    const card = document.createElement('article');
    card.className = 'admin-sale-card';
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = item.combo_name_snapshot || item.product_name_snapshot || relatedProduct?.name || 'Deleted product';
    const meta = document.createElement('p');
    meta.textContent = `${item.sold_at} · ${item.quantity_sold} unit${Number(item.quantity_sold) === 1 ? '' : 's'} · ${formatProductPrice(item.sold_price, currency)} each`;
    const numbers = document.createElement('p');
    numbers.textContent = `Revenue ${formatProductPrice(revenue, currency)} · Cost ${formatProductPrice(cost, currency)} · Profit ${formatProductPrice(revenue - cost, currency)}`;
    details.append(title, meta, numbers);
    if (item.notes) {
      const note = document.createElement('p');
      note.textContent = item.notes;
      details.append(note);
    }
    const deleteButton = document.createElement('button');
    deleteButton.className = 'secondary-btn danger-btn';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', async () => {
      if (!window.confirm(`Delete this sale record for ${title.textContent}?`)) return;
      deleteButton.disabled = true;
      const isComboSale = Boolean(item.combo_offer_id || item.combo_name_snapshot);
      const deleteResult = isComboSale
        ? await supabase.rpc('delete_marketplace_combo_sale', { p_sale_id: item.id })
        : await supabase.from('marketplace_sales').delete().eq('id', item.id);
      if (deleteResult.error) {
        showStatus(salesStatus, `Could not delete sale: ${deleteResult.error.message}`, true);
        deleteButton.disabled = false;
        return;
      }
      if (isComboSale) {
        showStatus(salesStatus, 'Combo sale removed and component stock restored.');
      } else {
        if (!item.product_id) {
          showStatus(salesStatus, 'Sale record deleted. The original product was already deleted, so no stock was changed.');
        } else {
          try {
            await adjustStock(supabase, item.product_id, Number(item.quantity_sold));
            showStatus(salesStatus, 'Sale record deleted.');
          } catch (stockError) {
            showStatus(salesStatus, `Sale was deleted, but ${stockError.message}`, true);
          }
        }
      }
      await loadSalesDashboard();
    });
    card.append(details, deleteButton);
    salesList.append(card);
  });
}

async function verifyAdmin(user) {
  const { data, error } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    await supabase.auth.signOut();
    showStatus(loginStatus, 'This account does not have admin access.', true);
    return;
  }

  loginPanel.hidden = true;
  dashboard.hidden = false;
  signOutButton.hidden = false;
  await Promise.all([
    loadContent().catch((loadError) => showStatus(contentStatus, `Could not load content: ${loadError.message}`, true)),
    loadGallery().catch((loadError) => showStatus(galleryStatus, `Could not load customer photos: ${loadError.message}`, true)),
    loadProducts().catch((loadError) => showStatus(productStatus, loadError.message, true)),
    loadEnquiries().catch((loadError) => showStatus(enquiryStatus, `Could not load enquiries: ${loadError.message}`, true)),
    loadSalesDashboard().catch((loadError) => showStatus(salesStatus, loadError.message, true)),
  ]);
  const requestedPanel = new URLSearchParams(window.location.search).get('panel');
  if (requestedPanel === 'products' || requestedPanel === 'sales') {
    document.querySelector(`[data-admin-view="${requestedPanel}Panel"]`)?.click();
  }
  if (requestedPanel === 'products' && new URLSearchParams(window.location.search).get('action') === 'add') {
    productForm.reset();
    editingProduct = null;
    setProductDescription('');
    saveProductButton.textContent = 'Add product';
    cancelProductEditButton.hidden = true;
    productForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

if (requireConfiguration()) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(loginForm);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.get('email'),
      password: values.get('password'),
    });
    if (error) {
      showStatus(loginStatus, error.message, true);
      return;
    }
    try {
      await verifyAdmin(data.user);
    } catch (loadError) {
      showStatus(loginStatus, loadError.message, true);
    }
  });

  signOutButton.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      showStatus(loginStatus, error.message, true);
      return;
    }
    dashboard.hidden = true;
    loginPanel.hidden = false;
    signOutButton.hidden = true;
    adminPanels.forEach((panel) => {
      panel.hidden = true;
    });
    document.querySelectorAll('[data-admin-view]').forEach((viewButton) => {
      viewButton.setAttribute('aria-expanded', 'false');
    });
    adminOverview.hidden = false;
  });

  contentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(contentForm);
    const record = {
      content_key: values.get('content_key').trim(),
      content_value: values.get('content_value').trim(),
      is_published: true,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('site_content').upsert(record);
    if (error) {
      showStatus(contentStatus, `Could not save content: ${error.message}`, true);
      return;
    }
    showStatus(contentStatus, 'Content saved.');
    try {
      await loadContent();
    } catch (loadError) {
      showStatus(contentStatus, `Content was saved, but the list could not refresh: ${loadError.message}`, true);
    }
  });

  productForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(productForm);
    const productId = values.get('product_id').trim();
    const productName = values.get('name').trim();
    const shortDescription = values.get('short_description').trim();
    const imageFiles = values.getAll('images').filter((file) => file instanceof File && file.size > 0);
    const hasNewImages = imageFiles.length > 0;
    const price = Number(values.get('price_amount'));
    const purchasePriceText = values.get('purchase_price').trim();
    const stockQuantityText = values.get('stock_quantity').trim();
    const purchasePrice = Number(purchasePriceText);
    const stockQuantity = Number(stockQuantityText);
    const discountValue = Number(values.get('discount_value') || 0);
    const currency = values.get('currency_code');
    const ratingValue = values.get('rating').trim();
    const rating = ratingValue ? Number(ratingValue) : null;
    const ratingCount = Number(values.get('rating_count') || 0);
    const discountStart = values.get('discount_start_at');
    const discountEnd = values.get('discount_end_at');
    const previousImagePaths = editingProduct ? productImagePaths(editingProduct) : [];
    const description = sanitizeRichHtml(values.get('description'));

    if (!productName) {
      showStatus(productStatus, 'Enter a product name.', true);
      return;
    }
    if (!shortDescription) {
      showStatus(productStatus, 'A short description is required for every marketplace product.', true);
      return;
    }
    if (!values.get('category').trim()) {
      showStatus(productStatus, 'Choose or enter a product category.', true);
      return;
    }
    const categories = [...document.querySelector('#storeCategories').options].map((option) => option.value.trim().toLocaleLowerCase());
    if (!categories.includes(values.get('category').trim().toLocaleLowerCase()) && categories.length >= 5) {
      showStatus(productStatus, 'The store already has five categories. Reuse an existing category.', true);
      return;
    }
    if (imageFiles.length > 5) {
      showStatus(productStatus, 'Choose no more than five product photos.', true);
      return;
    }
    if (description.length > 5000) {
      showStatus(productStatus, 'The formatted full description is too long. Shorten it before saving.', true);
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      showStatus(productStatus, 'Enter a product price greater than zero.', true);
      return;
    }
    if (!purchasePriceText || !Number.isFinite(purchasePrice) || purchasePrice < 0) {
      showStatus(productStatus, 'Enter the purchase cost for this product (zero is allowed).', true);
      return;
    }
    if (!stockQuantityText || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
      showStatus(productStatus, 'Stock quantity must be a whole number of zero or more.', true);
      return;
    }
    if (!Number.isFinite(discountValue) || discountValue < 0 || (values.get('discount_type') === 'percentage' && discountValue > 100)) {
      showStatus(productStatus, 'Enter a discount from 0 to 100 for percentages, or a non-negative fixed amount.', true);
      return;
    }
    if (values.get('discount_type') === 'fixed' && discountValue > price) {
      showStatus(productStatus, 'A fixed discount cannot be greater than the product price.', true);
      return;
    }
    if (rating !== null && (!Number.isFinite(rating) || rating < 0 || rating > 5)) {
      showStatus(productStatus, 'Customer rating must be between 0 and 5.', true);
      return;
    }
    if (!Number.isInteger(ratingCount) || ratingCount < 0) {
      showStatus(productStatus, 'Review count must be a non-negative whole number.', true);
      return;
    }
    if (discountStart && discountEnd && new Date(discountStart) >= new Date(discountEnd)) {
      showStatus(productStatus, 'The discount end date must be after its start date.', true);
      return;
    }
    if (imageFiles.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      showStatus(productStatus, 'Choose JPEG, PNG or WebP photos smaller than 5 MB each.', true);
      return;
    }
    if (!productId && !hasNewImages) {
      showStatus(productStatus, 'Choose at least one product photo before adding the product.', true);
      return;
    }
    if (!productId && !values.get('is_available')) {
      showStatus(productStatus, 'Choose whether this product is available or out of stock.', true);
      return;
    }

    saveProductButton.disabled = true;
    let uploadedPaths = [];
    let productSaved = false;
    try {
      if (hasNewImages) {
        for (const imageFile of imageFiles) {
          const imagePath = `marketplace/${crypto.randomUUID()}-${imageFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
          const { error: uploadError } = await supabase.storage
            .from('site-media')
            .upload(imagePath, imageFile, { contentType: imageFile.type, upsert: false });
          if (uploadError) throw new Error(`Could not upload product photo: ${uploadError.message}`);
          uploadedPaths.push(imagePath);
        }
      }

      const record = {
        name: productName,
        brand: values.get('brand').trim(),
        category: values.get('category').trim(),
        short_description: shortDescription,
        description,
        keywords: values.get('keywords').split(',').map((keyword) => keyword.trim()).filter(Boolean),
        currency_code: currency,
        price_amount: price,
        price_lkr: currency === 'LKR' ? price : null,
        discount_type: values.get('discount_type'),
        discount_value: discountValue,
        discount_start_at: discountStart ? new Date(discountStart).toISOString() : null,
        discount_end_at: discountEnd ? new Date(discountEnd).toISOString() : null,
        rating,
        rating_count: ratingCount,
        inventory_location: values.get('inventory_location'),
        stock_quantity: stockQuantity,
        is_available: values.get('is_available') === 'true' && stockQuantity > 0,
        is_published: values.has('is_published'),
        updated_at: new Date().toISOString(),
      };
      if (hasNewImages) {
        record.image_path = uploadedPaths[0];
        record.image_paths = uploadedPaths;
      }

      const saveResult = productId
        ? await supabase.from('marketplace_products').update(record).eq('id', productId).select('id').single()
        : await supabase.from('marketplace_products').insert({ ...record, image_path: uploadedPaths[0], image_paths: uploadedPaths }).select('id').single();
      if (saveResult.error) throw new Error(`Could not save product: ${saveResult.error.message}`);
      productSaved = true;

      let cleanupWarning = '';
      const { error: costError } = await supabase.from('marketplace_product_costs').upsert({
        product_id: saveResult.data.id,
        purchase_price: purchasePrice,
        updated_at: new Date().toISOString(),
      });
      if (costError) cleanupWarning = ` Product was saved, but its purchase cost could not be saved: ${costError.message}`;
      if (hasNewImages && previousImagePaths.length) {
        const { error: oldImageError } = await supabase.storage.from('site-media').remove(previousImagePaths);
        if (oldImageError) cleanupWarning += ` Previous images could not be removed: ${oldImageError.message}`;
      }

      const wasEditing = Boolean(productId);
      productForm.reset();
      setProductDescription('');
      editingProduct = null;
      saveProductButton.textContent = 'Add product';
      cancelProductEditButton.hidden = true;
      showStatus(cleanupWarning || (wasEditing ? 'Product updated.' : 'Product added to the marketplace.'), Boolean(cleanupWarning));
      try {
        await loadProducts();
      } catch (loadError) {
        showStatus(productStatus, `Product was saved, but the list could not refresh: ${loadError.message}`, true);
      }
    } catch (saveError) {
      let cleanupWarning = '';
      if (uploadedPaths.length && !productSaved) {
        const { error: cleanupError } = await supabase.storage.from('site-media').remove(uploadedPaths);
        if (cleanupError) cleanupWarning = ` Uploaded images may remain in storage: ${cleanupError.message}`;
      }
      showStatus(productStatus, `${saveError.message}${cleanupWarning}`, true);
    } finally {
      saveProductButton.disabled = false;
    }
  });

  cancelProductEditButton.addEventListener('click', () => {
    productForm.reset();
    setProductDescription('');
    editingProduct = null;
    saveProductButton.textContent = 'Add product';
    cancelProductEditButton.hidden = true;
  });

  productDescriptionEditor.addEventListener('input', () => {
    productDescriptionInput.value = sanitizeRichHtml(productDescriptionEditor.innerHTML);
  });
  productDescriptionEditor.addEventListener('paste', (event) => {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
  });
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && productDescriptionEditor.contains(selection.anchorNode)) {
      savedDescriptionSelection = selection.getRangeAt(0).cloneRange();
    }
  });
  document.querySelectorAll('[data-rich-command]').forEach((button) => {
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      productDescriptionEditor.focus();
      document.execCommand(button.dataset.richCommand, false);
      productDescriptionInput.value = sanitizeRichHtml(productDescriptionEditor.innerHTML);
    });
  });
  document.querySelector('[data-rich-font-size]').addEventListener('change', (event) => {
    if (event.target.value) applyDescriptionFontSize(event.target.value);
    event.target.value = '';
  });
  document.querySelector('[data-rich-line-height]').addEventListener('change', (event) => {
    if (event.target.value) applyDescriptionLineHeight(event.target.value);
    event.target.value = '';
  });

  galleryUploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(galleryUploadForm);
    const file = values.get('image');
    if (!(file instanceof File) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      showStatus(galleryStatus, 'Choose a JPEG, PNG or WebP image smaller than 5 MB.', true);
      return;
    }

    const path = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    const uploadButton = galleryUploadForm.querySelector('button[type="submit"]');
    uploadButton.disabled = true;
    try {
      const { error: uploadError } = await supabase.storage.from('site-media').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw new Error(`Could not upload image: ${uploadError.message}`);

      const { error: insertError } = await supabase.from('customer_gallery').insert({
        storage_path: path,
        caption: values.get('caption').trim(),
        alt_text: values.get('alt_text').trim(),
        is_pinned: values.has('is_pinned'),
        is_published: true,
        permission_confirmed: values.has('permission_confirmed'),
      });
      if (insertError) {
        const { error: cleanupError } = await supabase.storage.from('site-media').remove([path]);
        const cleanupMessage = cleanupError ? ` The uploaded file may remain in storage: ${cleanupError.message}` : '';
        throw new Error(`Image uploaded but could not be added to the gallery: ${insertError.message}.${cleanupMessage}`);
      }

      galleryUploadForm.reset();
      showStatus(galleryStatus, values.has('is_pinned')
        ? 'Photo uploaded and pinned in the home-page gallery. If all 9 pin slots were in use, the oldest pin was automatically removed.'
        : 'Photo uploaded and published in the home-page gallery.');
      try {
        await loadGallery();
      } catch (loadError) {
        showStatus(galleryStatus, `Photo was published, but the gallery list could not refresh: ${loadError.message}`, true);
      }
    } catch (loadError) {
      showStatus(galleryStatus, loadError.message, true);
    } finally {
      uploadButton.disabled = false;
    }
  });

  document.querySelector('#refreshEnquiries').addEventListener('click', async () => {
    try {
      await loadEnquiries();
      showStatus(enquiryStatus, 'Enquiries refreshed.');
    } catch (error) {
      showStatus(enquiryStatus, `Could not load enquiries: ${error.message}`, true);
    }
  });

  salesForm.elements.sold_at.value = shopToday();
  salesForm.elements.product_id.addEventListener('change', (event) => {
    const option = event.target.selectedOptions[0];
    if (!option?.value) return;
    salesForm.elements.sold_price.value = option.dataset.price || '';
    salesForm.elements.buy_price.value = option.dataset.purchasePrice || '';
    salesForm.elements.buy_price.readOnly = option.dataset.purchasePrice === '';
    salesForm.elements.sold_price.dataset.auto = 'true';
  });
  salesForm.elements.sold_price.addEventListener('input', () => {
    salesForm.elements.sold_price.dataset.auto = 'false';
  });
  salesForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = new FormData(salesForm);
    const productOption = salesForm.elements.product_id.selectedOptions[0];
    const quantity = Number(values.get('quantity_sold'));
    const buyPrice = Number(values.get('buy_price'));
    const soldPrice = Number(values.get('sold_price'));
    if (!productOption?.value || productOption.dataset.purchasePrice === '' || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(buyPrice) || buyPrice < 0 || !Number.isFinite(soldPrice) || soldPrice <= 0) {
      showStatus(salesStatus, productOption?.dataset.purchasePrice === ''
        ? 'Enter this product’s actual purchase cost on the product form before recording its sale.'
        : 'Choose a product and enter valid units and prices.', true);
      return;
    }
    saveSaleButton.disabled = true;
    try {
      const stock = await readStock(supabase, productOption.value);
      if (quantity > stock) throw new Error(`only ${stock} in stock. Update the quantity in the marketplace Inventory page first.`);
      const { error } = await supabase.from('marketplace_sales').insert({
        product_id: productOption.value,
        product_name_snapshot: productOption.dataset.name,
        quantity_sold: quantity,
        buy_price: buyPrice,
        sold_price: soldPrice,
        currency_code: productOption.dataset.currency || 'LKR',
        sold_at: values.get('sold_at'),
        notes: values.get('notes').trim(),
      });
      if (error) throw error;
      let stockProblem = '';
      try { await adjustStock(supabase, productOption.value, -quantity); }
      catch (stockError) { stockProblem = stockError.message; }
      salesForm.reset();
      salesForm.elements.sold_at.value = shopToday();
      showStatus(salesStatus, stockProblem ? `Sale was recorded, but ${stockProblem}` : 'Sale recorded.', Boolean(stockProblem));
      await loadSalesDashboard();
    } catch (error) {
      showStatus(salesStatus, `Could not record sale: ${error.message}`, true);
    } finally {
      saveSaleButton.disabled = false;
    }
  });
  document.querySelector('#refreshSales').addEventListener('click', async () => {
    try {
      await loadSalesDashboard();
      showStatus(salesStatus, 'Sales dashboard refreshed.');
    } catch (error) {
      showStatus(salesStatus, error.message, true);
    }
  });

  supabase.auth.getSession().then(({ data, error }) => {
    if (error) {
      showStatus(loginStatus, error.message, true);
      return;
    }
    if (data.session) {
      verifyAdmin(data.session.user).catch((loadError) => showStatus(loginStatus, loadError.message, true));
    }
  });
}
