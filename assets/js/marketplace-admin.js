import { supabase, supabaseConfigured } from './supabase-client.js';
import { adjustStock, customerFacingPrice, fetchAllSales, inventoryValueTotals, potentialSalesValue, profitTotalsByCurrency, shopToday, sumByCurrency } from './marketplace-stock.js?v=13';
import { permanentlyDeleteProduct } from './marketplace-product-actions.js';

const loginPanel = document.querySelector('#loginPanel');
const marketplaceApp = document.querySelector('#marketplaceApp');
const loginForm = document.querySelector('#loginForm');
const loginStatus = document.querySelector('#loginStatus');
const signOutButton = document.querySelector('#signOutButton');
const mobileNavToggle = document.querySelector('#mobileNavToggle');
const mobileNavBackdrop = document.querySelector('#mobileNavBackdrop');
const marketplaceSaleForm = document.querySelector('#marketplaceSaleForm');
let marketplaceProducts = [];
let comboOffers = [];
let marketplaceSales = [];
let marketplaceCategoryNames = [];
let inventoryChartCurrency = 'LKR';
const money = (value, currency = 'LKR') => new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-LK', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value || 0));
const moneyTotals = (totals) => Object.entries(totals).map(([currency, amount]) => money(amount, currency)).join(' + ') || money(0);
const saleRevenue = (sale) => Number(sale.sold_price) * Number(sale.quantity_sold);
const saleProfit = (sale) => (Number(sale.sold_price) - Number(sale.buy_price)) * Number(sale.quantity_sold);
const setStatus = (element, message, error = false) => { element.textContent = message; element.classList.toggle('is-error', error); };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

function openAddProductPanel(product = null) {
  const existingPanel = document.querySelector('[data-panel="add-product"]');
  if (existingPanel) {
    if (product) populateProductForm(product);
    showMarketplaceView('add-product');
  } else {
    const panel = document.createElement('section');
    panel.className = 'marketplace-view';
    panel.dataset.panel = 'add-product';
    panel.innerHTML = `<div class="marketplace-title-row"><div><p class="eyebrow">Shop management</p><h1 id="productFormTitle">Add Product</h1><p>Enter purchase cost separately from the customer selling price.</p></div></div><div class="marketplace-card marketplace-form-card"><form id="addProductForm" class="form-grid"><label><span>Product name *</span><input name="name" type="text" maxlength="120" required></label><label><span>Category (required; five maximum)</span><input name="category" type="text" list="storeCategoriesAdmin" maxlength="80" required><datalist id="storeCategoriesAdmin"></datalist></label><div class="two-col"><label><span>Inventory code</span><input name="inventory_code" type="text" readonly placeholder="Generated on save"></label><label><span>Inventory location *</span><select name="inventory_location" required><option value="Jaffna">Jaffna</option><option value="Colombo">Colombo</option></select></label></div><label><span>Current physical stock quantity *</span><input name="stock_quantity" type="number" min="0" step="1" required></label><label><span>Short description *</span><textarea name="short_description" rows="15" maxlength="240" required></textarea></label><div class="two-col"><label><span>Initial purchase cost per item (what you paid) *</span><input name="purchase_price" type="number" min="0" step="0.01" required></label><label><span>Customer selling price *</span><input name="price_amount" type="number" min="0.01" step="0.01" required></label></div><label><span>Currency *</span><select name="currency_code" required><option value="LKR">LKR</option><option value="USD">USD</option></select></label><label><span>Product photos (1–5 images, JPEG/PNG/WebP; max 5 MB each)</span><input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><label><span>Availability *</span><select name="is_available" required><option value="true">Available</option><option value="false">Out of stock</option></select></label><label class="admin-publish"><input name="is_published" type="checkbox" checked> Publish this product</label><button class="primary-btn" type="submit">Save product</button></form><p id="addProductStatus" class="marketplace-status" role="status" aria-live="polite"></p></div>`;
    panel.querySelector('[name="stock_quantity"]').value = '';
    panel.querySelector('[name="stock_quantity"]').placeholder = 'Enter current physical quantity';
    document.querySelector('.marketplace-content').append(panel);
    panel.querySelector('form').addEventListener('submit', saveNewProduct);
  }
  if (product) populateProductForm(product);
  else resetProductForm();
  showMarketplaceView('add-product');
}

function resetProductForm() {
  const form = document.querySelector('#addProductForm');
  if (!form) return;
  form.reset();
  form.elements.stock_quantity.value = '';
  form.dataset.productId = '';
  document.querySelector('#productFormTitle').textContent = 'Add Product';
  form.querySelector('[type="submit"]').textContent = 'Save product';
  form.elements.images.required = true;
}

function populateProductForm(product) {
  const form = document.querySelector('#addProductForm');
  if (!form) return;
  form.dataset.productId = product.id;
  form.elements.name.value = product.name || '';
  form.elements.category.value = product.category || '';
  form.elements.inventory_code.value = product.inventory_code || '';
  form.elements.inventory_location.value = product.inventory_location === 'Colombo' ? 'Colombo' : 'Jaffna';
  form.elements.stock_quantity.value = product.stock_quantity ?? 0;
  form.elements.short_description.value = product.short_description || '';
  form.elements.currency_code.value = product.currency_code || 'LKR';
  form.elements.price_amount.value = product.price_amount || '';
  form.elements.purchase_price.value = product.purchase_price ?? '';
  form.elements.images.value = '';
  form.elements.images.required = false;
  form.elements.is_available.value = String(Boolean(product.is_available));
  form.elements.is_published.checked = Boolean(product.is_published);
  document.querySelector('#productFormTitle').textContent = 'Manage Product';
  form.querySelector('[type="submit"]').textContent = 'Update product';
  setStatus(document.querySelector('#addProductStatus'), product.purchase_price === null || product.purchase_price === undefined
    ? 'Enter the actual purchase cost per item. This is different from the customer selling price.'
    : 'Choose a new photo only if you want to replace the current one.');
}

function showMarketplaceView(view) {
  document.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== view; });
  document.querySelectorAll('[data-view]').forEach((item) => item.classList.toggle('is-active', item.dataset.view === view));
  const label = document.querySelector('#pageLabel');
  if (label) label.textContent = view === 'add-product' ? 'Add Product' : document.querySelector(`[data-view="${view}"]`)?.textContent.trim() || 'Home Dashboard';
}

async function saveNewProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector('#addProductStatus');
  const values = new FormData(form);
  const imageFiles = values.getAll('images').filter((file) => file instanceof File && file.size > 0);
  const price = Number(values.get('price_amount'));
  const purchasePriceText = values.get('purchase_price').trim();
  const stockQuantityText = values.get('stock_quantity').trim();
  const purchasePrice = Number(purchasePriceText);
  const stockQuantity = Number(stockQuantityText);
  const productId = form.dataset.productId;
  const currentCategories = marketplaceCategoryNames.map((category) => category.toLocaleLowerCase());
  if (!values.get('category').trim()) {
    setStatus(status, 'Choose or enter a product category.', true);
    return;
  }
  if (!currentCategories.includes(values.get('category').trim().toLocaleLowerCase()) && currentCategories.length >= 5) {
    setStatus(status, 'The store already has five categories. Reuse an existing category.', true);
    return;
  }
  if ((!productId && !imageFiles.length) || imageFiles.length > 5 || imageFiles.some((image) => !['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || image.size > 5 * 1024 * 1024)) {
    setStatus(status, 'Add one to five JPEG, PNG or WebP photos smaller than 5 MB each.', true);
    return;
  }
  if (!Number.isFinite(price) || price <= 0) {
    setStatus(status, 'Enter a price greater than zero.', true);
    return;
  }
  if (!purchasePriceText || !Number.isFinite(purchasePrice) || purchasePrice < 0) {
    setStatus(status, 'Enter the actual purchase cost (zero is allowed).', true);
    return;
  }
  if (!stockQuantityText || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
    setStatus(status, 'Stock quantity must be a whole number of zero or more.', true);
    return;
  }
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  const uploadedPaths = [];
  let productSaved = false;
  try {
    for (const image of imageFiles) {
      const imagePath = `marketplace/${crypto.randomUUID()}-${image.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
      const { error: uploadError } = await supabase.storage.from('site-media').upload(imagePath, image, { contentType: image.type, upsert: false });
      if (uploadError) throw new Error(`Could not upload product photo: ${uploadError.message}`);
      uploadedPaths.push(imagePath);
    }
    const currency = values.get('currency_code');
    const record = {
      name: values.get('name').trim(),
      category: values.get('category').trim(),
      short_description: values.get('short_description').trim(),
      currency_code: currency,
      price_amount: price,
      price_lkr: currency === 'LKR' ? price : null,
      inventory_location: values.get('inventory_location').trim(),
      stock_quantity: stockQuantity,
      is_available: values.get('is_available') === 'true' && stockQuantity > 0,
      is_published: values.has('is_published'),
      updated_at: new Date().toISOString(),
    };
    if (uploadedPaths.length) { record.image_path = uploadedPaths[0]; record.image_paths = uploadedPaths; }
    const result = productId
      ? await supabase.from('marketplace_products').update(record).eq('id', productId).select('id').single()
      : await supabase.from('marketplace_products').insert({ ...record, inventory_code: `AGM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, brand: '', description: '', keywords: [], discount_type: 'percentage', discount_value: 0, rating_count: 0, image_path: uploadedPaths[0], image_paths: uploadedPaths }).select('id').single();
    if (result.error) throw new Error(`Could not save product: ${result.error.message}`);
    productSaved = true;
    const { error: costError } = await supabase.from('marketplace_product_costs').upsert({ product_id: result.data.id, purchase_price: purchasePrice, updated_at: new Date().toISOString() });
    let warning = costError ? `Product saved, but its purchase cost could not be saved: ${costError.message}` : '';
    const oldProduct = marketplaceProducts.find((product) => product.id === productId);
    const oldPaths = oldProduct ? [...new Set([oldProduct.image_path, ...(oldProduct.image_paths || [])].filter(Boolean))] : [];
    if (uploadedPaths.length && oldPaths.length) {
      const { error: removeError } = await supabase.storage.from('site-media').remove(oldPaths);
      if (removeError) warning += `${warning ? ' ' : ''}Previous product images could not be removed: ${removeError.message}`;
    }
    resetProductForm();
    setStatus(status, warning || (productId ? 'Product updated.' : 'Product added to the marketplace.'), Boolean(warning));
    await loadMarketplace();
  } catch (error) {
    let cleanup = '';
    if (!productSaved && uploadedPaths.length) {
      const { error: removeError } = await supabase.storage.from('site-media').remove(uploadedPaths);
      if (removeError) cleanup = ` Uploaded image cleanup failed: ${removeError.message}`;
    }
    setStatus(status, `${error.message}${cleanup}`, true);
  } finally {
    submit.disabled = false;
  }
}

document.querySelector('a.marketplace-action-button[href^="index.html?panel=products"]')?.addEventListener('click', (event) => {
  event.preventDefault();
  openAddProductPanel();
});
document.querySelector('#manageAddProductButton')?.addEventListener('click', () => openAddProductPanel());
document.querySelector('#manageAddComboButton')?.addEventListener('click', () => {
  showMarketplaceView('combos');
  document.querySelector('#comboOfferForm')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

function renderProducts(products) {
  const list = document.querySelector('#productTable');
  document.querySelector('#productCount').textContent = `${products.length} PRODUCT${products.length === 1 ? '' : 'S'}`;
  if (!products.length) { list.innerHTML = '<div class="table-empty">No marketplace products yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT / CODE</span><span>CATEGORY</span><span>PRICE / COST</span><span>STATUS / ACTION</span></div>${products.map((product) => `<div class="table-row"><strong>${escapeHtml(product.name)}<small>${escapeHtml(product.inventory_code || '')}</small></strong><span>${escapeHtml(product.category || 'Uncategorised')}</span><span>${money(product.price_amount, product.currency_code || 'LKR')}<small>Cost: ${product.purchase_price === null ? 'not entered' : money(product.purchase_price, product.currency_code || 'LKR')}</small></span><span><span class="status-pill ${product.is_available ? 'available' : 'unavailable'}">${product.is_available ? 'Available' : 'Unavailable'}</span> <button class="marketplace-action-button product-edit-button" type="button" data-product-id="${escapeHtml(product.id)}">Edit</button> <button class="marketplace-action-button danger-btn product-delete-button" type="button" data-product-id="${escapeHtml(product.id)}">Delete</button></span></div>`).join('')}`;
  list.querySelectorAll('.product-edit-button').forEach((button) => button.addEventListener('click', () => {
    const product = products.find((item) => item.id === button.dataset.productId);
    if (product) openAddProductPanel(product);
  }));
  list.querySelectorAll('.product-delete-button').forEach((button) => button.addEventListener('click', async () => {
    const product = products.find((item) => item.id === button.dataset.productId);
    if (!product) return;
    button.disabled = true;
    try {
      const message = await permanentlyDeleteProduct(supabase, product);
      if (message) setStatus(document.querySelector('#appStatus'), message, message.startsWith('Product deleted, but'));
      else button.disabled = false;
      if (message) await loadMarketplace();
    } catch (error) {
      setStatus(document.querySelector('#appStatus'), error.message, true);
      button.disabled = false;
    }
  }));
}

function renderInventory(products) {
  const table = document.querySelector('#inventoryTable');
  if (!table) return;
  if (!products.length) { table.innerHTML = '<div class="table-empty">No inventory items yet.</div>'; return; }
  const allQuantitiesZero = products.every((product) => Number(product.stock_quantity) === 0);
  const stockNotice = allQuantitiesZero ? '<p class="inventory-empty-note">All quantities are currently zero. Set each product to its current physical stock; zero means none is available.</p>' : '';
  table.innerHTML = `${stockNotice}<div class="table-row table-head"><span>ITEM / CODE</span><span>LOCATION</span><span>QUANTITY</span><span>ACTION</span></div>${products.map((product) => `<div class="table-row inventory-row" data-search="${escapeHtml(`${product.name} ${product.inventory_code} ${product.inventory_location}`.toLowerCase())}"><strong>${escapeHtml(product.name)}<small>${escapeHtml(product.inventory_code || 'No code')}</small></strong><span>${escapeHtml(product.inventory_location || 'Jaffna')}</span><span class="inventory-quantity${Number(product.stock_quantity) === 1 ? ' inventory-low' : ''}">${Number(product.stock_quantity || 0)}${Number(product.stock_quantity) === 1 ? ' · Only 1 left' : ''}</span><span><button class="marketplace-action-button inventory-quantity-button" type="button" data-product-id="${escapeHtml(product.id)}">Update quantity</button></span></div>`).join('')}`;
  table.querySelectorAll('.inventory-quantity-button').forEach((button) => button.addEventListener('click', async () => {
    const product = products.find((item) => item.id === button.dataset.productId);
    if (!product) return;
    const entry = window.prompt(`Set total quantity for ${product.name}`, String(product.stock_quantity ?? 0));
    if (entry === null) return;
    const quantity = Number(entry);
    if (!Number.isInteger(quantity) || quantity < 0) { setStatus(document.querySelector('#appStatus'), 'Enter a whole quantity of zero or more.', true); return; }
    button.disabled = true;
    const { error } = await supabase.from('marketplace_products').update({ stock_quantity: quantity, is_available: quantity > 0, updated_at: new Date().toISOString() }).eq('id', product.id);
    if (error) { button.disabled = false; setStatus(document.querySelector('#appStatus'), `Could not update inventory: ${error.message}`, true); return; }
    setStatus(document.querySelector('#appStatus'), 'Inventory quantity updated.');
    await loadMarketplace();
  }));
}

function renderInventoryCost(products) {
  const summary = document.querySelector('#inventoryCostSummary');
  const table = document.querySelector('#inventoryCostTable');
  if (!summary || !table) return;
  const totals = inventoryValueTotals(products);
  const totalText = Object.keys(totals.totals).length ? moneyTotals(totals.totals) : 'Unknown';
  summary.innerHTML = `<article><span>Total recorded purchase cost</span><strong>${escapeHtml(totalText)}</strong><small>${totals.missing} product${totals.missing === 1 ? '' : 's'} with stock have no cost entered (${totals.missingUnits} units).</small></article>`;
  const stocked = products.filter((product) => Number(product.stock_quantity) > 0);
  if (!stocked.length) {
    table.innerHTML = '<div class="table-empty">No stock quantities recorded. Update physical quantities in Inventory.</div>';
    return;
  }
  table.innerHTML = `<div class="table-row table-head inventory-cost-row"><span>PRODUCT</span><span>LOCATION</span><span>QTY × PURCHASE COST</span><span>INVENTORY COST</span><span>COST ENTRY</span></div>${stocked.map((product) => {
    const cost = product.purchase_price === null || product.purchase_price === undefined
      ? 'Unknown — enter the actual cost'
      : money(Number(product.purchase_price) * Number(product.stock_quantity), product.currency_code || 'LKR');
    const unitCost = product.purchase_price === null || product.purchase_price === undefined
      ? 'Not entered'
      : money(product.purchase_price, product.currency_code || 'LKR');
    const costAction = product.purchase_price === null || product.purchase_price === undefined ? 'Add cost' : 'Edit cost';
    return `<div class="table-row inventory-cost-row"><strong>${escapeHtml(product.name)}<small>${escapeHtml(product.inventory_code || '')}</small></strong><span>${escapeHtml(product.inventory_location || 'Jaffna')}</span><span>${Number(product.stock_quantity)} × ${escapeHtml(unitCost)}</span><span>${escapeHtml(cost)}</span><span><button class="marketplace-action-button cost-entry-button" type="button" data-product-id="${escapeHtml(product.id)}">${costAction}</button></span></div>`;
  }).join('')}`;
  table.querySelectorAll('.cost-entry-button').forEach((button) => button.addEventListener('click', () => {
    const product = products.find((item) => item.id === button.dataset.productId);
    if (product) openAddProductPanel(product);
  }));
}

function renderDashboardCharts(products, sales) {
  const monthlyChart = document.querySelector('#monthlySalesChart');
  const categoryChart = document.querySelector('#inventoryCategoryChart');
  if (!monthlyChart || !categoryChart) return;

  const months = [];
  const now = new Date();
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: new Intl.DateTimeFormat('en', { month: 'short' }).format(date), amounts: { LKR: 0, USD: 0 } });
  }
  const monthByKey = new Map(months.map((month) => [month.key, month]));
  sales.forEach((sale) => {
    const month = monthByKey.get(String(sale.sold_at || '').slice(0, 7));
    const currency = sale.currency_code || 'LKR';
    if (month && Object.hasOwn(month.amounts, currency)) month.amounts[currency] += saleRevenue(sale);
  });
  const maxByCurrency = {
    LKR: Math.max(...months.map((month) => month.amounts.LKR), 1),
    USD: Math.max(...months.map((month) => month.amounts.USD), 1),
  };
  monthlyChart.innerHTML = months.map((month) => {
    const value = moneyTotals(Object.fromEntries(Object.entries(month.amounts).filter(([, amount]) => amount > 0)));
    const bars = ['LKR', 'USD'].map((currency) => {
      const amount = month.amounts[currency];
      return `<div class="chart-bar-track ${currency.toLowerCase()}" title="${currency} ${amount.toFixed(2)}"><i style="height:${amount ? Math.max(5, amount / maxByCurrency[currency] * 100) : 0}%"></i></div>`;
    }).join('');
    return `<div class="chart-bar-group"><span class="chart-bar-value" title="${escapeHtml(value || money(0))}">${escapeHtml(value || '—')}</span><div class="chart-bars">${bars}</div><span class="chart-bar-label">${month.label}</span></div>`;
  }).join('');
  monthlyChart.setAttribute('aria-label', `Monthly sales revenue: ${months.map((month) => `${month.label} ${moneyTotals(Object.fromEntries(Object.entries(month.amounts).filter(([, amount]) => amount > 0)))}`).join(', ')}`);

  const categoryTotals = new Map();
  products.filter((product) => !product.archived_at).forEach((product) => {
    const quantity = Number(product.stock_quantity) || 0;
    if (quantity <= 0) return;
    const category = product.category?.trim() || 'Uncategorised';
    const currency = product.currency_code || 'LKR';
    const totals = categoryTotals.get(category) || {};
    totals[currency] = (totals[currency] || 0) + customerFacingPrice(product) * quantity;
    categoryTotals.set(category, totals);
  });
  const selector = document.querySelector('#inventoryChartCurrency');
  const currencies = [...new Set([...categoryTotals.values()].flatMap((totals) => Object.keys(totals)))].sort();
  if (selector) {
    if (!currencies.includes(inventoryChartCurrency)) inventoryChartCurrency = currencies.includes('LKR') ? 'LKR' : currencies[0] || 'LKR';
    selector.replaceChildren(...currencies.map((currency) => new Option(currency, currency)));
    selector.value = inventoryChartCurrency;
    document.querySelector('#inventoryChartTitle').textContent = `Inventory retail value (${inventoryChartCurrency})`;
  }
  const slices = [...categoryTotals.entries()].map(([category, totals]) => [category, totals[inventoryChartCurrency] || 0])
    .filter(([, amount]) => amount > 0).sort((left, right) => right[1] - left[1]);
  const totalValue = slices.reduce((sum, [, amount]) => sum + amount, 0);
  const legend = document.querySelector('#inventoryCategoryLegend');
  if (!totalValue) {
    categoryChart.style.background = 'conic-gradient(#34353a 0 100%)';
    categoryChart.setAttribute('aria-label', `No in-stock ${inventoryChartCurrency} retail value to chart.`);
    legend.innerHTML = '<p class="chart-empty">Add current stock and customer prices to see category totals.</p>';
  } else {
    const palette = ['#ff5962', '#70dcb1', '#aa91ff', '#f1bf5b', '#64b9eb'];
    let position = 0;
    const gradient = slices.map(([, amount], index) => {
      const start = position;
      position += amount / totalValue * 100;
      return `${palette[index % palette.length]} ${start}% ${position}%`;
    }).join(', ');
    categoryChart.style.background = `conic-gradient(${gradient})`;
    categoryChart.setAttribute('aria-label', `${inventoryChartCurrency} inventory retail value by category: ${slices.map(([category, amount]) => `${category}, ${money(amount, inventoryChartCurrency)}`).join('; ')}`);
    legend.innerHTML = [...categoryTotals.entries()].sort((left, right) => (right[1][inventoryChartCurrency] || 0) - (left[1][inventoryChartCurrency] || 0))
      .map(([category, totals], index) => `<span><i style="--legend-color:${palette[index % palette.length]}"></i>${escapeHtml(category)} <b>${escapeHtml(moneyTotals(totals))}</b></span>`).join('');
  }

  const demanded = new Map();
  sales.forEach((sale) => {
    if (String(sale.sold_at || '').slice(0, 7) < months[0].key) return;
    if (sale.product_id) demanded.set(sale.product_id, (demanded.get(sale.product_id) || 0) + Number(sale.quantity_sold || 0));
    const components = Array.isArray(sale.marketplace_combo_sale_items) ? sale.marketplace_combo_sale_items : [];
    components.forEach((component) => {
      if (component.product_id) demanded.set(component.product_id, (demanded.get(component.product_id) || 0) + Number(component.quantity || 0));
    });
  });
  const inStockDemand = products.filter((product) => Number(product.stock_quantity) > 0 && demanded.has(product.id))
    .sort((left, right) => demanded.get(right.id) - demanded.get(left.id)).slice(0, 8);
  const demandedList = document.querySelector('#demandedItemsList');
  demandedList.innerHTML = inStockDemand.length
    ? inStockDemand.map((product) => `<div class="demanded-item"><strong>${escapeHtml(product.name)}</strong><span>${demanded.get(product.id)} sold · ${Number(product.stock_quantity)} in stock</span></div>`).join('')
    : '<p class="chart-empty">No recorded fast-moving items currently have stock.</p>';
}

function installDashboardViews() {
  const dashboardStats = document.querySelectorAll('.marketplace-stats article');
  const statLabels = ['Total net profit', 'Total expenses', 'Inventory total cost', 'Potential sales value'];
  dashboardStats.forEach((card, index) => {
    const label = card.querySelector('small');
    if (label) label.textContent = statLabels[index];
  });
  if (dashboardStats[0]?.querySelector('em')) dashboardStats[0].querySelector('em').textContent = 'Sales profit less all recorded expenses';
  if (dashboardStats[1]?.querySelector('em')) dashboardStats[1].querySelector('em').textContent = 'All recorded business expenses';
  if (dashboardStats[2]?.querySelector('em')) dashboardStats[2].querySelector('em').textContent = 'Physical stock × recorded purchase cost';
  if (dashboardStats[3]?.querySelector('em')) dashboardStats[3].querySelector('em').textContent = 'Current stock × customer-visible price';
  const countLabel = document.querySelector('#todaySaleCount');
  if (countLabel) countLabel.textContent = 'All recorded expenses';

  const summaryLabels = document.querySelectorAll('.marketplace-summary b');
  ['SALES TODAY', 'ACTIVE PRODUCTS', 'RECORDED SALES', 'TOTAL SALES REVENUE'].forEach((label, index) => {
    if (summaryLabels[index]) summaryLabels[index].textContent = label;
  });
  const chartArea = document.querySelector('.marketplace-columns');
  if (chartArea) {
    chartArea.innerHTML = '<article class="marketplace-card"><div class="card-heading"><div><h2>Monthly sales amount</h2><p>Recorded revenue in the last six months</p></div><span class="chart-amount-legend"><i class="lkr"></i>LKR <i class="usd"></i>USD</span></div><div id="monthlySalesChart" class="monthly-sales-chart" role="img"></div></article><article class="marketplace-card"><div class="card-heading"><div><h2 id="inventoryChartTitle">Inventory retail value</h2><p>Current in-stock customer prices by category</p></div><label class="chart-currency"><span>Currency</span><select id="inventoryChartCurrency" aria-label="Inventory chart currency"></select></label></div><div class="inventory-chart-layout"><div id="inventoryCategoryChart" class="inventory-pie-chart" role="img"></div><div id="inventoryCategoryLegend" class="inventory-chart-legend"></div></div></article><article class="marketplace-card demanded-items-card"><div class="card-heading"><div><h2>Demanded items in stock</h2><p>Fast-moving products, including combo components</p></div><span class="muted-label">BEST SELLERS · 6 MONTHS</span></div><div id="demandedItemsList" class="demanded-items-list"></div></article>';
    chartArea.addEventListener('change', (event) => {
      if (event.target.id !== 'inventoryChartCurrency') return;
      inventoryChartCurrency = event.target.value;
      renderDashboardCharts(marketplaceProducts, marketplaceSales);
    });
  }

  if (document.querySelector('#expensesPanel')) return;
  const nav = document.querySelector('#marketplaceNav');
  const expensesNav = document.createElement('button');
  expensesNav.type = 'button';
  expensesNav.dataset.view = 'expenses';
  expensesNav.innerHTML = '＄ <span>Expenses</span>';
  nav.querySelector('[data-view="reports"]').before(expensesNav);

  const panel = document.createElement('section');
  panel.className = 'marketplace-view';
  panel.dataset.panel = 'expenses';
  panel.id = 'expensesPanel';
  panel.innerHTML = `<div class="marketplace-title-row"><div><p class="eyebrow">Business costs</p><h1>Expenses</h1><p>Record additional costs; these are deducted from total and daily profit.</p></div></div><form id="marketplaceExpenseForm" class="marketplace-card form-grid marketplace-expense-form"><div class="two-col"><label><span>Expense category *</span><input name="category" maxlength="80" required placeholder="Delivery, packaging, fees"></label><label><span>Amount *</span><input name="amount" type="number" min="0.01" step="0.01" required></label></div><div class="two-col"><label><span>Currency *</span><select name="currency_code" required><option value="LKR">LKR — Sri Lankan Rupee</option><option value="USD">USD — US Dollar</option></select></label><label><span>Date *</span><input name="expense_date" type="date" required></label></div><label><span>Description (optional)</span><input name="description" maxlength="240" placeholder="What was this expense for?"></label><label><span>Related sale (optional)</span><select name="sale_id"><option value="">General business expense</option></select></label><button class="primary-btn" type="submit">Add expense</button><p id="expenseFormStatus" class="marketplace-status" role="status" aria-live="polite"></p></form><div class="marketplace-card table-card"><div class="card-heading"><h2>Expense records</h2><span id="expenseTotal" class="muted-label">TOTAL: ${money(0)}</span></div><div id="expensesTable" class="marketplace-table"></div></div>`;
  document.querySelector('.marketplace-content').append(panel);
  const expenseForm = panel.querySelector('#marketplaceExpenseForm');
  expenseForm.elements.expense_date.value = shopToday();
  expenseForm.addEventListener('submit', saveExpense);
}

async function saveExpense(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const status = form.querySelector('#expenseFormStatus');
  const amount = Number(values.get('amount'));
  if (!Number.isFinite(amount) || amount <= 0) {
    setStatus(status, 'Enter an expense amount greater than zero.', true);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await supabase.from('marketplace_expenses').insert({
      category: values.get('category').trim(),
      description: values.get('description').trim(),
      amount,
      currency_code: values.get('currency_code'),
      expense_date: values.get('expense_date'),
      sale_id: values.get('sale_id') || null,
    });
    if (error) throw error;
    form.reset();
    form.elements.expense_date.value = shopToday();
    setStatus(status, 'Expense added.');
    await loadMarketplace();
  } catch (error) {
    setStatus(status, `Could not add expense: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

function renderExpenses(expenses, sales) {
  const table = document.querySelector('#expensesTable');
  const total = sumByCurrency(expenses, (expense) => Number(expense.amount));
  document.querySelector('#expenseTotal').textContent = `TOTAL: ${moneyTotals(total)}`;
  const saleNames = new Map(sales.map((sale) => [sale.id, sale.combo_name_snapshot || sale.product_name_snapshot || sale.marketplace_products?.name || 'Sale']));
  const saleSelect = document.querySelector('#marketplaceExpenseForm select[name="sale_id"]');
  const selectedSale = saleSelect.value;
  saleSelect.replaceChildren(new Option('General business expense', ''));
  sales.forEach((sale) => saleSelect.append(new Option(`${sale.sold_at} · ${sale.combo_name_snapshot || sale.product_name_snapshot || sale.marketplace_products?.name || 'Sale'} · ${money(sale.sold_price, sale.currency_code)}`, sale.id)));
  saleSelect.value = selectedSale;
  if (!expenses.length) {
    table.innerHTML = '<div class="table-empty">No expenses recorded yet.</div>';
    return;
  }
  table.innerHTML = `<div class="table-row table-head"><span>EXPENSE</span><span>DATE</span><span>RELATED SALE</span><span>AMOUNT / ACTION</span></div>${expenses.map((expense) => `<div class="table-row"><strong>${escapeHtml(expense.category)}<small>${escapeHtml(expense.description || '')}</small></strong><span>${escapeHtml(expense.expense_date)}</span><span>${escapeHtml(expense.sale_id ? saleNames.get(expense.sale_id) || 'Sale' : 'General')}</span><span>${money(expense.amount, expense.currency_code)} <button class="marketplace-action-button expense-delete-button" type="button" data-expense-id="${escapeHtml(expense.id)}">Remove</button></span></div>`).join('')}`;
  table.querySelectorAll('.expense-delete-button').forEach((button) => button.addEventListener('click', async () => {
    if (!window.confirm('Remove this expense record? This cannot be undone.')) return;
    button.disabled = true;
    const { error } = await supabase.from('marketplace_expenses').delete().eq('id', button.dataset.expenseId);
    if (error) {
      button.disabled = false;
      setStatus(document.querySelector('#appStatus'), `Could not remove expense: ${error.message}`, true);
      return;
    }
    setStatus(document.querySelector('#appStatus'), 'Expense removed.');
    await loadMarketplace();
  }));
}

document.querySelector('#inventorySearch')?.addEventListener('input', (event) => {
  const query = event.currentTarget.value.trim().toLowerCase();
  document.querySelectorAll('.inventory-row').forEach((row) => { row.hidden = query && !row.dataset.search.includes(query); });
});

function renderSales(sales, expenses) {
  const list = document.querySelector('#salesTable');
  document.querySelector('#salesCount').textContent = `${sales.length} RECORD${sales.length === 1 ? '' : 'S'}`;
  if (!sales.length) { list.innerHTML = '<div class="table-empty">No sales recorded yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT / COMBO</span><span>DATE</span><span>QUANTITY</span><span>PROFIT / ACTIONS</span></div>${sales.slice(0, 20).map((sale) => { const currency = sale.currency_code || 'LKR'; const saleExpenses = expenses.filter((expense) => expense.sale_id === sale.id && expense.currency_code === currency).reduce((sum, expense) => sum + Number(expense.amount), 0); const comboSale = Boolean(sale.combo_offer_id || sale.combo_name_snapshot); const editDisabled = (comboSale && !sale.combo_offer_id) || (!comboSale && !sale.product_id); return `<div class="table-row"><strong>${escapeHtml(sale.combo_name_snapshot || sale.product_name_snapshot || sale.marketplace_products?.name || 'Deleted product')}</strong><span>${sale.sold_at || '—'}</span><span>${Number(sale.quantity_sold)}</span><span class="profit-text">${money(saleProfit(sale) - saleExpenses, currency)} <button class="marketplace-action-button sale-edit-button" type="button" data-sale-id="${escapeHtml(sale.id)}" ${editDisabled ? 'disabled title="The original product or combo is no longer available."' : ''}>Edit</button> <button class="marketplace-action-button sale-delete-button" type="button" data-sale-id="${escapeHtml(sale.id)}">Remove</button></span></div>`; }).join('')}`;
  list.querySelectorAll('.sale-edit-button').forEach((button) => button.addEventListener('click', () => {
    const sale = sales.find((item) => item.id === button.dataset.saleId);
    if (!sale) return;
    let details = {};
    try { details = JSON.parse(sale.notes || '{}'); } catch { details.note = sale.notes || ''; }
    marketplaceSaleForm.dataset.saleId = sale.id;
    marketplaceSaleForm.dataset.originalQuantity = String(sale.quantity_sold);
    marketplaceSaleForm.dataset.originalProduct = sale.product_id || '';
    marketplaceSaleForm.dataset.originalCombo = sale.combo_offer_id || '';
    const selectedOption = sale.combo_offer_id ? `combo:${sale.combo_offer_id}` : `product:${sale.product_id}`;
    marketplaceSaleForm.elements.product_id.value = selectedOption;
    if (sale.combo_offer_id || sale.combo_name_snapshot) {
      [...marketplaceSaleForm.elements.product_id.options].forEach((option) => { option.disabled = option.value !== selectedOption && option.value !== ''; });
    } else {
      [...marketplaceSaleForm.elements.product_id.options].forEach((option) => { option.disabled = option.dataset.kind === 'combo'; });
    }
    marketplaceSaleForm.elements.customer.value = details.customer || '';
    marketplaceSaleForm.elements.quantity_sold.value = sale.quantity_sold;
    marketplaceSaleForm.elements.sold_price.value = sale.sold_price;
    marketplaceSaleForm.elements.buy_price.value = sale.buy_price;
    marketplaceSaleForm.elements.buy_price.readOnly = Boolean(sale.combo_offer_id);
    marketplaceSaleForm.elements.sold_at.value = sale.sold_at;
    marketplaceSaleForm.elements.bill_note.value = details.note || '';
    marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Update sale and download bill';
    marketplaceSaleForm.hidden = false;
    marketplaceSaleForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
  list.querySelectorAll('.sale-delete-button').forEach((button) => button.addEventListener('click', async () => {
    const sale = sales.find((item) => item.id === button.dataset.saleId);
    if (!sale || !window.confirm('Remove this sales record? This cannot be undone.')) return;
    button.disabled = true;
    const isComboSale = Boolean(sale.combo_offer_id || sale.combo_name_snapshot);
    if (isComboSale) {
      const { error } = await supabase.rpc('delete_marketplace_combo_sale', { p_sale_id: sale.id });
      if (error) { button.disabled = false; setStatus(document.querySelector('#appStatus'), `Could not remove combo sale: ${error.message}`, true); return; }
      setStatus(document.querySelector('#appStatus'), 'Combo sale removed and component stock restored.');
    } else {
      const { error } = await supabase.from('marketplace_sales').delete().eq('id', sale.id);
      if (error) { button.disabled = false; setStatus(document.querySelector('#appStatus'), `Could not remove sale: ${error.message}`, true); return; }
      if (!sale.product_id) {
        setStatus(document.querySelector('#appStatus'), 'Sale removed. Its product had already been deleted; stock was unchanged.');
      } else {
        try {
          await adjustStock(supabase, sale.product_id, Number(sale.quantity_sold));
          setStatus(document.querySelector('#appStatus'), 'Sales record removed.');
        } catch (stockError) {
          setStatus(document.querySelector('#appStatus'), `Sale was removed, but ${stockError.message}`, true);
        }
      }
    }
    await loadMarketplace();
  }));
}

function addComboComponentRow(productId = '', quantity = 1) {
  const rows = document.querySelector('#comboComponentRows');
  if (!rows || rows.children.length >= 10) return;
  const row = document.createElement('div');
  row.className = 'combo-component-row';
  const productSelect = document.createElement('select');
  productSelect.dataset.comboProduct = '';
  productSelect.required = true;
  productSelect.append(new Option('Choose a product', ''));
  marketplaceProducts.filter((product) => !product.archived_at && product.is_published && product.is_available).forEach((product) => {
    const option = new Option(`${product.name} · ${money(product.price_amount, product.currency_code)}`, product.id);
    option.dataset.currency = product.currency_code;
    productSelect.append(option);
  });
  productSelect.value = productId;
  const quantityInput = document.createElement('input');
  quantityInput.type = 'number';
  quantityInput.min = '1';
  quantityInput.max = '1000';
  quantityInput.step = '1';
  quantityInput.value = String(quantity);
  quantityInput.required = true;
  quantityInput.dataset.comboQuantity = '';
  quantityInput.setAttribute('aria-label', 'Quantity of this product in each combo');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'marketplace-action-button';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => {
    if (rows.children.length <= 2) {
      setStatus(document.querySelector('#comboFormStatus'), 'A combo needs at least two different products.', true);
      return;
    }
    row.remove();
  });
  row.append(productSelect, quantityInput, remove);
  rows.append(row);
}

function refreshComboProductOptions() {
  const rows = [...document.querySelectorAll('.combo-component-row')];
  if (!rows.length) {
    resetComboForm();
    return;
  }
  rows.forEach((row) => {
    const select = row.querySelector('[data-combo-product]');
    const selected = select.value;
    select.replaceChildren(new Option('Choose a product', ''));
    marketplaceProducts.filter((product) => !product.archived_at && product.is_published && product.is_available).forEach((product) => {
      select.append(new Option(`${product.name} · ${money(product.price_amount, product.currency_code)}`, product.id));
    });
    select.value = selected;
  });
}

function resetComboForm() {
  const form = document.querySelector('#comboOfferForm');
  if (!form) return;
  form.reset();
  form.elements.offer_id.value = '';
  const rows = document.querySelector('#comboComponentRows');
  rows.replaceChildren();
  addComboComponentRow();
  addComboComponentRow();
  document.querySelector('#comboFormStatus').textContent = '';
  form.querySelector('[type="submit"]').textContent = 'Save combo offer';
}

function comboOfferItems(offer) {
  return (offer.marketplace_combo_offer_items || []).map((item) => {
    const product = Array.isArray(item.marketplace_products) ? item.marketplace_products[0] : item.marketplace_products;
    return { productId: item.product_id, quantity: item.quantity, name: product?.name || 'Removed product' };
  });
}

function renderComboOffers(offers) {
  const list = document.querySelector('#comboOfferList');
  if (!offers.length) {
    list.innerHTML = '<div class="table-empty">No combo offers created yet.</div>';
    return;
  }
  list.innerHTML = `<div class="table-row table-head"><span>OFFER</span><span>PRODUCTS</span><span>PRICE</span><span>STATUS / ACTION</span></div>${offers.map((offer) => {
    const items = comboOfferItems(offer);
    const itemText = items.map((item) => `${item.quantity} × ${item.name}`).join(', ');
    const hasInactiveProduct = items.some((item) => !marketplaceProducts.some((product) => product.id === item.productId && !product.archived_at && product.is_published && product.is_available));
    const status = hasInactiveProduct ? 'Needs active components' : offer.is_published && offer.is_available ? 'Published' : offer.is_published ? 'Unavailable' : 'Draft';
    return `<div class="table-row"><strong>${escapeHtml(offer.name)}<small>${escapeHtml(offer.description || '')}</small></strong><span>${escapeHtml(itemText || 'No active components')}</span><span>${money(offer.price_amount, offer.currency_code)}</span><span>${escapeHtml(status)} <button class="marketplace-action-button combo-edit-button" type="button" data-offer-id="${escapeHtml(offer.id)}">Edit</button> <button class="marketplace-action-button danger-btn combo-delete-button" type="button" data-offer-id="${escapeHtml(offer.id)}">Delete</button></span></div>`;
  }).join('')}`;
  list.querySelectorAll('.combo-edit-button').forEach((button) => button.addEventListener('click', () => {
    const offer = offers.find((item) => item.id === button.dataset.offerId);
    if (!offer) return;
    const form = document.querySelector('#comboOfferForm');
    form.elements.offer_id.value = offer.id;
    form.elements.name.value = offer.name;
    form.elements.description.value = offer.description || '';
    form.elements.price_amount.value = offer.price_amount;
    form.elements.currency_code.value = offer.currency_code;
    form.elements.starts_at.value = offer.starts_at ? new Date(new Date(offer.starts_at).getTime() - new Date(offer.starts_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    form.elements.ends_at.value = offer.ends_at ? new Date(new Date(offer.ends_at).getTime() - new Date(offer.ends_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    form.elements.is_available.checked = offer.is_available;
    form.elements.is_published.checked = offer.is_published;
    document.querySelector('#comboComponentRows').replaceChildren();
    comboOfferItems(offer).forEach((item) => addComboComponentRow(item.productId, item.quantity));
    while (document.querySelector('#comboComponentRows').children.length < 2) addComboComponentRow();
    form.querySelector('[type="submit"]').textContent = 'Update combo offer';
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
  list.querySelectorAll('.combo-delete-button').forEach((button) => button.addEventListener('click', async () => {
    const offer = offers.find((item) => item.id === button.dataset.offerId);
    if (!offer || !window.confirm(`Delete "${offer.name}"? Past combo sales and their component snapshots will remain.`)) return;
    button.disabled = true;
    const { error } = await supabase.from('marketplace_combo_offers').delete().eq('id', offer.id);
    if (error) {
      button.disabled = false;
      setStatus(document.querySelector('#appStatus'), `Could not delete combo offer: ${error.message}`, true);
      return;
    }
    setStatus(document.querySelector('#appStatus'), 'Combo offer deleted; sales history was preserved.');
    await loadMarketplace();
  }));
}

async function saveComboOffer(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const rows = [...document.querySelectorAll('.combo-component-row')];
  const items = rows.map((row) => ({
    product_id: row.querySelector('[data-combo-product]').value,
    quantity: Number(row.querySelector('[data-combo-quantity]').value),
  }));
  const productIds = items.map((item) => item.product_id);
  const status = document.querySelector('#comboFormStatus');
  if (items.length < 2 || items.length > 10 || items.some((item) => !item.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000)) {
    setStatus(status, 'Choose 2–10 products and enter a positive whole quantity for each.', true);
    return;
  }
  if (new Set(productIds).size !== productIds.length) {
    setStatus(status, 'Each product can only be included once; increase its quantity instead.', true);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await supabase.rpc('save_marketplace_combo_offer', {
      p_offer_id: values.get('offer_id') || null,
      p_name: values.get('name').trim(),
      p_description: values.get('description').trim(),
      p_price_amount: Number(values.get('price_amount')),
      p_currency_code: values.get('currency_code'),
      p_is_available: values.has('is_available'),
      p_is_published: values.has('is_published'),
      p_starts_at: values.get('starts_at') ? new Date(values.get('starts_at')).toISOString() : null,
      p_ends_at: values.get('ends_at') ? new Date(values.get('ends_at')).toISOString() : null,
      p_items: items,
    });
    if (error) throw error;
    resetComboForm();
    setStatus(status, 'Combo offer saved.');
    await loadMarketplace();
  } catch (error) {
    setStatus(status, `Could not save combo offer: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

async function loadMarketplace() {
  const [
    { data: products, error: productsError },
    { data: costs, error: costsError },
    { data: sales, error: salesError },
    { data: expenses, error: expensesError },
    { data: offers, error: offersError },
    { data: categories, error: categoriesError },
  ] = await Promise.all([
    supabase.from('marketplace_products').select('id, name, category, price_amount, currency_code, discount_type, discount_value, discount_start_at, discount_end_at, is_available, is_published, archived_at, inventory_code, inventory_location, stock_quantity, short_description, image_path, image_paths').order('created_at', { ascending: false }),
    supabase.from('marketplace_product_costs').select('product_id, purchase_price'),
    fetchAllSales(supabase),
    supabase.from('marketplace_expenses').select('id, category, description, amount, currency_code, expense_date, sale_id, created_at').order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('marketplace_combo_offers').select('id, name, description, price_amount, currency_code, is_available, is_published, starts_at, ends_at, created_at, marketplace_combo_offer_items(product_id, quantity, marketplace_products(id, name, price_amount, currency_code, stock_quantity, image_path))').order('created_at', { ascending: false }),
    supabase.from('marketplace_products').select('category'),
  ]);
  if (productsError) throw productsError;
  if (costsError) throw new Error(/marketplace_product_costs|does not exist/i.test(costsError.message)
    ? 'Purchase-cost database update is required. Run backend/marketplace-product-and-combo-migration.sql in Supabase, then refresh this page.'
    : `Could not load purchase costs: ${costsError.message}`);
  if (salesError) throw salesError;
  if (expensesError) throw expensesError;
  if (offersError) throw new Error(/marketplace_combo_offers|does not exist/i.test(offersError.message)
    ? 'Combo-offer database update is required. Run backend/marketplace-product-and-combo-migration.sql in Supabase, then refresh this page.'
    : `Could not load combo offers: ${offersError.message}`);
  if (categoriesError) throw new Error(`Could not load product categories: ${categoriesError.message}`);
  const costByProduct = new Map(costs.map((cost) => [cost.product_id, cost.purchase_price]));
  products.forEach((product) => { product.purchase_price = costByProduct.get(product.id) ?? null; });
  marketplaceProducts = products;
  comboOffers = offers;
  marketplaceSales = sales;
  marketplaceCategoryNames = [...new Set(categories.map((item) => item.category?.trim()).filter(Boolean))];
  refreshComboProductOptions();
  const categoryList = document.querySelector('#storeCategoriesAdmin');
  if (categoryList) {
    categoryList.replaceChildren(...marketplaceCategoryNames
      .sort((left, right) => left.localeCompare(right))
      .map((category) => new Option(category, category)));
  }
  const saleProductSelect = document.querySelector('#marketplaceSaleForm select[name="product_id"]');
  if (saleProductSelect) {
    const selectedId = saleProductSelect.value;
    saleProductSelect.replaceChildren(new Option('Choose a product', ''));
    products.filter((product) => !product.archived_at && product.is_published && product.is_available).forEach((product) => {
      const option = new Option(`${product.name} · ${money(customerFacingPrice(product), product.currency_code || 'LKR')}`, `product:${product.id}`);
      option.dataset.kind = 'product';
      option.dataset.productId = product.id;
      option.dataset.currency = product.currency_code || 'LKR';
      option.dataset.price = customerFacingPrice(product);
      option.dataset.purchasePrice = product.purchase_price ?? '';
      option.dataset.name = product.name;
      option.dataset.stock = product.stock_quantity ?? 0;
      saleProductSelect.append(option);
    });
    const now = Date.now();
    offers.filter((offer) => offer.is_available
      && (!offer.starts_at || new Date(offer.starts_at).getTime() <= now)
      && (!offer.ends_at || new Date(offer.ends_at).getTime() >= now))
      .forEach((offer) => {
        const items = comboOfferItems(offer);
        if (items.length < 2) return;
        const option = new Option(`Combo: ${offer.name} · ${money(offer.price_amount, offer.currency_code)}`, `combo:${offer.id}`);
        option.dataset.kind = 'combo';
        option.dataset.offerId = offer.id;
        option.dataset.currency = offer.currency_code;
        option.dataset.price = offer.price_amount;
        option.dataset.name = offer.name;
        option.dataset.stock = String(Math.min(...items.map((item) => {
          const product = (offer.marketplace_combo_offer_items || []).find((row) => row.product_id === item.productId);
          const related = Array.isArray(product?.marketplace_products) ? product.marketplace_products[0] : product?.marketplace_products;
          return Math.floor(Number(related?.stock_quantity || 0) / item.quantity);
        })));
        const totalCost = items.reduce((sum, item) => {
          const product = products.find((candidate) => candidate.id === item.productId);
          return sum + (product?.purchase_price === null || product?.purchase_price === undefined ? NaN : Number(product.purchase_price) * item.quantity);
        }, 0);
        option.dataset.purchasePrice = Number.isFinite(totalCost) ? String(totalCost) : '';
        saleProductSelect.append(option);
      });
    saleProductSelect.value = selectedId;
  }
  const totalPotential = potentialSalesValue(products);
  const netProfit = profitTotalsByCurrency(sales, expenses);
  const today = shopToday();
  const todaySales = sales.filter((sale) => sale.sold_at === today);
  const totalExpenses = sumByCurrency(expenses, (expense) => Number(expense.amount));
  document.querySelector('#todayProfit').textContent = moneyTotals(netProfit);
  document.querySelector('#todayRevenue').textContent = moneyTotals(totalExpenses);
  document.querySelector('#todaySaleCount').textContent = 'All recorded business costs';
  const inventoryCost = inventoryValueTotals(products);
  const inventoryUnits = products.reduce((sum, product) => sum + Number(product.stock_quantity || 0), 0);
  document.querySelector('#inventoryCost').textContent = Object.keys(inventoryCost.totals).length ? moneyTotals(inventoryCost.totals) : 'Unknown';
  document.querySelector('#inventoryCount').textContent = inventoryUnits
    ? `${inventoryUnits} units · ${inventoryCost.missing} product${inventoryCost.missing === 1 ? '' : 's'} without a cost`
    : `${products.length} products · Set current quantities in Inventory`;
  document.querySelector('#potentialValue').textContent = moneyTotals(totalPotential);
  document.querySelector('#salesToday').textContent = todaySales.length;
  document.querySelector('#activeProducts').textContent = products.filter((product) => !product.archived_at && product.is_published && product.is_available).length;
  document.querySelector('#recordedSales').textContent = sales.length;
  document.querySelector('#grossRevenue').textContent = moneyTotals(sumByCurrency(sales, saleRevenue));
  renderProducts(products.filter((product) => !product.archived_at)); renderInventory(products); renderInventoryCost(products); renderComboOffers(offers); renderSales(sales, expenses); renderExpenses(expenses, sales); renderDashboardCharts(products, sales);
}

async function verifyAdmin(user) {
  const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!data) { await supabase.auth.signOut(); throw new Error('This account does not have admin access.'); }
  loginPanel.hidden = true; marketplaceApp.hidden = false; signOutButton.hidden = false;
  try {
    await loadMarketplace();
  } catch (loadError) {
    const needsProductComboMigration = /marketplace-product-and-combo-migration|marketplace_product_costs|marketplace_combo_offers|marketplace_combo_sale_items/i.test(loadError.message);
    const needsArchiveMigration = /archived_at/i.test(loadError.message);
    const needsInventoryMigration = loadError.code === '42703' || /column .* does not exist/i.test(loadError.message);
    const needsExpensesMigration = ['42P01', 'PGRST205'].includes(loadError.code) || /marketplace_expenses.*does not exist/i.test(loadError.message);
    setStatus(document.querySelector('#appStatus'), needsProductComboMigration
      ? 'Product costs and combo offers need a database update. Run backend/marketplace-product-and-combo-migration.sql in Supabase after the sales, inventory and archive migrations.'
      : needsArchiveMigration
      ? 'Product archive database update is required. Run backend/product-archive-migration.sql in Supabase, then refresh this page.'
      : needsExpensesMigration
        ? 'Expenses database update is required. Run backend/marketplace-expenses-migration.sql in Supabase, then refresh this page.'
        : needsInventoryMigration
          ? 'Inventory database update is required. Run backend/inventory-migration.sql in Supabase, then refresh this page.'
          : `Could not load marketplace data: ${loadError.message}`, true);
  }
}

installDashboardViews();
resetComboForm();
document.querySelector('#addComboComponent')?.addEventListener('click', () => addComboComponentRow());
document.querySelector('#cancelComboEdit')?.addEventListener('click', resetComboForm);
document.querySelector('#comboOfferForm')?.addEventListener('submit', saveComboOffer);
document.querySelectorAll('a[href="marketplace-products.html"]').forEach((link) => { link.href = 'marketplace.html?view=manage-products'; });
const productsNavLink = document.querySelector('#marketplaceNav a[href="marketplace.html?view=manage-products"]');
if (productsNavLink) {
  const productsButton = document.createElement('button');
  productsButton.type = 'button'; productsButton.dataset.view = 'manage-products'; productsButton.innerHTML = productsNavLink.innerHTML;
  productsNavLink.replaceWith(productsButton);
}

document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
  const view = button.dataset.view;
  document.querySelectorAll('[data-view]').forEach((item) => item.classList.toggle('is-active', item === button));
  document.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== view; });
  document.querySelector('#pageLabel').textContent = button.textContent.trim();
  document.querySelector('#marketplaceApp')?.classList.remove('nav-open');
  mobileNavToggle?.setAttribute('aria-expanded', 'false');
}));

function closeMobileNav() {
  document.querySelector('#marketplaceApp')?.classList.remove('nav-open');
  mobileNavToggle?.setAttribute('aria-expanded', 'false');
  mobileNavToggle?.setAttribute('aria-label', 'Open menu');
  const label = mobileNavToggle?.querySelector('b');
  if (label) label.textContent = 'Menu';
}

mobileNavToggle?.addEventListener('click', () => {
  const isOpen = document.querySelector('#marketplaceApp')?.classList.toggle('nav-open');
  mobileNavToggle.setAttribute('aria-expanded', String(Boolean(isOpen)));
  mobileNavToggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  const label = mobileNavToggle.querySelector('b');
  if (label) label.textContent = isOpen ? 'Close' : 'Menu';
});
mobileNavBackdrop?.addEventListener('click', closeMobileNav);

const salePanelButton = document.querySelector('#addSaleButton');
salePanelButton?.addEventListener('click', () => {
  marketplaceSaleForm.reset();
  delete marketplaceSaleForm.dataset.saleId;
  delete marketplaceSaleForm.dataset.originalQuantity;
  delete marketplaceSaleForm.dataset.originalProduct;
  delete marketplaceSaleForm.dataset.originalCombo;
  [...marketplaceSaleForm.elements.product_id.options].forEach((option) => { option.disabled = false; });
  marketplaceSaleForm.elements.buy_price.readOnly = true;
  marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Save sale and download bill';
  marketplaceSaleForm.hidden = false;
  marketplaceSaleForm.elements.sold_at.value = shopToday();
  marketplaceSaleForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.querySelector('#cancelSaleButton')?.addEventListener('click', () => {
  marketplaceSaleForm.hidden = true;
  marketplaceSaleForm.reset();
  delete marketplaceSaleForm.dataset.saleId;
  delete marketplaceSaleForm.dataset.originalQuantity;
  delete marketplaceSaleForm.dataset.originalProduct;
  delete marketplaceSaleForm.dataset.originalCombo;
  [...marketplaceSaleForm.elements.product_id.options].forEach((option) => { option.disabled = false; });
  marketplaceSaleForm.elements.buy_price.readOnly = true;
  marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Save sale and download bill';
});
document.querySelector('#saleProductSearch')?.addEventListener('input', (event) => {
  const query = event.currentTarget.value.trim().toLowerCase();
  const select = marketplaceSaleForm.elements.product_id;
  [...select.options].forEach((option, index) => { if (index) option.hidden = query && !option.text.toLowerCase().includes(query); });
});
marketplaceSaleForm?.elements.product_id.addEventListener('change', (event) => {
  const option = event.currentTarget.selectedOptions[0];
  if (option?.value) {
    marketplaceSaleForm.elements.sold_price.value = option.dataset.price || '';
    marketplaceSaleForm.elements.buy_price.value = option.dataset.purchasePrice || '';
    marketplaceSaleForm.elements.buy_price.readOnly = true;
    if (option.dataset.purchasePrice === '') {
      setStatus(document.querySelector('#saleFormStatus'), 'Enter this product’s actual purchase cost before recording its sale.', true);
    }
  }
});
marketplaceSaleForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = new FormData(marketplaceSaleForm);
  const status = document.querySelector('#saleFormStatus');
  const selected = marketplaceSaleForm.elements.product_id.selectedOptions[0];
  const quantity = Number(values.get('quantity_sold'));
  const soldPrice = Number(values.get('sold_price'));
  const buyPrice = Number(selected?.dataset.purchasePrice);
  if (!selected?.value || selected.dataset.purchasePrice === '' || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(soldPrice) || soldPrice <= 0 || !Number.isFinite(buyPrice) || buyPrice < 0) {
    setStatus(status, 'Choose an item with a recorded purchase cost and enter a valid quantity and selling price.', true); return;
  }
  const priorSaleQuantity = Number(marketplaceSaleForm.dataset.originalQuantity || 0);
  const priorSaleProduct = marketplaceSaleForm.dataset.originalProduct || '';
  const priorSaleCombo = marketplaceSaleForm.dataset.originalCombo || '';
  const availableStock = Number(selected.dataset.stock || 0)
    + ((selected.dataset.kind === 'product' && priorSaleProduct === selected.dataset.productId) || (selected.dataset.kind === 'combo' && priorSaleCombo === selected.dataset.offerId) ? priorSaleQuantity : 0);
  if (quantity > availableStock) { setStatus(status, `Only ${availableStock} item(s) are currently in stock.`, true); return; }
  const button = marketplaceSaleForm.querySelector('[type="submit"]'); button.disabled = true;
  try {
    const existingSaleId = marketplaceSaleForm.dataset.saleId;
    const notes = JSON.stringify({ customer: values.get('customer').trim(), note: values.get('bill_note').trim() });
    let savedSaleId;
    if (selected.dataset.kind === 'combo') {
      const { data, error } = await supabase.rpc('record_marketplace_combo_sale', {
        p_sale_id: existingSaleId || null,
        p_combo_offer_id: selected.dataset.offerId,
        p_quantity_sold: quantity,
        p_sold_price: soldPrice,
        p_sold_at: values.get('sold_at'),
        p_customer: values.get('customer').trim(),
        p_note: values.get('bill_note').trim(),
      });
      if (error) throw error;
      savedSaleId = data;
    } else {
      const productId = selected.dataset.productId;
      const saleRecord = {
        product_id: productId,
        product_name_snapshot: selected.dataset.name,
        combo_offer_id: null,
        combo_name_snapshot: '',
        quantity_sold: quantity,
        buy_price: buyPrice,
        sold_price: soldPrice,
        currency_code: selected.dataset.currency || 'LKR',
        sold_at: values.get('sold_at'),
        notes,
      };
      const saveResult = existingSaleId
        ? await supabase.from('marketplace_sales').update(saleRecord).eq('id', existingSaleId).select('id').single()
        : await supabase.from('marketplace_sales').insert(saleRecord).select('id').single();
      if (saveResult.error) throw saveResult.error;
      savedSaleId = saveResult.data.id;
      const stockChanges = new Map();
      stockChanges.set(productId, (stockChanges.get(productId) || 0) + (priorSaleProduct === productId ? priorSaleQuantity - quantity : -quantity));
      if (priorSaleProduct && priorSaleProduct !== productId) stockChanges.set(priorSaleProduct, priorSaleQuantity);
      for (const [productIdToAdjust, delta] of stockChanges) {
        try { await adjustStock(supabase, productIdToAdjust, delta); }
        catch (stockError) { throw new Error(`Sale was saved, but ${stockError.message}`); }
      }
    }
    setStatus(status, existingSaleId ? 'Sale updated. Preparing updated bill PDF…' : 'Sale saved. Preparing bill PDF…');
    const sale = { id: savedSaleId, product_id: selected.dataset.productId || null, product_name_snapshot: selected.dataset.name, combo_name_snapshot: selected.dataset.kind === 'combo' ? selected.dataset.name : '', quantity_sold: quantity, sold_price: soldPrice, buy_price: buyPrice, currency_code: selected.dataset.currency || 'LKR', sold_at: values.get('sold_at'), notes, marketplace_products: { name: selected.dataset.name } };
    downloadSaleBill(sale);
    marketplaceSaleForm.reset();
    delete marketplaceSaleForm.dataset.saleId;
    delete marketplaceSaleForm.dataset.originalQuantity;
    delete marketplaceSaleForm.dataset.originalProduct;
    delete marketplaceSaleForm.dataset.originalCombo;
    [...marketplaceSaleForm.elements.product_id.options].forEach((option) => { option.disabled = false; });
    marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Save sale and download bill';
    await loadMarketplace();
  } catch (error) { setStatus(status, `Could not save sale: ${error.message}`, true); }
  finally { button.disabled = false; }
});

function downloadSaleBill(sale) {
  let details = {};
  try { details = JSON.parse(sale.notes || '{}'); } catch { details.note = sale.notes || ''; }
  const currency = sale.currency_code || 'LKR';
  const lines = ['AGAM 3D SOLUTIONS', 'SALES BILL', `Bill number: ${sale.id}`, `Date: ${sale.sold_at}`, `Customer: ${details.customer || 'Walk-in customer'}`, `Product: ${sale.marketplace_products?.name || 'Product'}`, `Quantity: ${sale.quantity_sold}`, `Unit price: ${currency} ${Number(sale.sold_price).toFixed(2)}`, `Total: ${currency} ${(Number(sale.quantity_sold) * Number(sale.sold_price)).toFixed(2)}`, `Note: ${details.note || ''}`];
  const safe = (value) => String(value).normalize('NFKD').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 12 Tf 50 790 Td 20 TL ${lines.map((line, index) => `${index ? 'T* ' : ''}(${safe(line)}) Tj`).join(' ')} ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a'); link.href = url; link.download = `bill-${sale.id}.pdf`; link.click(); URL.revokeObjectURL(url);
}

const requestedView = new URLSearchParams(window.location.search).get('view');
const normalizedView = requestedView === 'manage=products' ? 'manage-products' : requestedView;
if (normalizedView) {
  const requestedButton = document.querySelector(`[data-view="${normalizedView}"]`);
  requestedButton?.click();
}

if (!supabaseConfigured) setStatus(loginStatus, 'Configure Supabase before signing in.', true);
else {
  loginForm.addEventListener('submit', async (event) => { event.preventDefault(); const values = new FormData(loginForm); setStatus(loginStatus, 'Signing in…'); const { data, error } = await supabase.auth.signInWithPassword({ email: values.get('email'), password: values.get('password') }); if (error) { setStatus(loginStatus, error.message, true); return; } try { await verifyAdmin(data.user); } catch (loadError) { setStatus(loginStatus, loadError.message, true); } });
  signOutButton.addEventListener('click', async () => { await supabase.auth.signOut(); marketplaceApp.hidden = true; loginPanel.hidden = false; signOutButton.hidden = true; loginForm.reset(); });
  supabase.auth.getSession().then(({ data }) => { if (data.session) verifyAdmin(data.session.user).catch((error) => setStatus(loginStatus, error.message, true)); });
}
