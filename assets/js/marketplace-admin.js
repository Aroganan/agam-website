import { supabase, supabaseConfigured } from './supabase-client.js';

const loginPanel = document.querySelector('#loginPanel');
const marketplaceApp = document.querySelector('#marketplaceApp');
const loginForm = document.querySelector('#loginForm');
const loginStatus = document.querySelector('#loginStatus');
const signOutButton = document.querySelector('#signOutButton');
const mobileNavToggle = document.querySelector('#mobileNavToggle');
const mobileNavBackdrop = document.querySelector('#mobileNavBackdrop');
const marketplaceSaleForm = document.querySelector('#marketplaceSaleForm');
const money = (value) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(Number(value || 0));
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
    panel.innerHTML = `<div class="marketplace-title-row"><div><p class="eyebrow">Shop management</p><h1 id="productFormTitle">Add Product</h1><p>Enter the required details to add or update a marketplace product.</p></div></div><div class="marketplace-card marketplace-form-card"><form id="addProductForm" class="form-grid"><label><span>Product name *</span><input name="name" type="text" maxlength="120" required></label><label><span>Category</span><input name="category" type="text" maxlength="80"></label><div class="two-col"><label><span>Inventory code</span><input name="inventory_code" type="text" readonly placeholder="Generated on save"></label><label><span>Inventory location / shelf *</span><input name="inventory_location" type="text" maxlength="80" value="UNASSIGNED" required placeholder="Example: A-01 / Shelf 2"></label></div><label><span>Starting stock quantity *</span><input name="stock_quantity" type="number" min="0" step="1" value="0" required></label><label><span>Short description *</span><textarea name="short_description" rows="3" maxlength="240" required></textarea></label><div class="two-col"><label><span>Currency *</span><select name="currency_code" required><option value="LKR">LKR</option><option value="USD">USD</option></select></label><label><span>Price *</span><input name="price_amount" type="number" min="0.01" step="0.01" required></label></div><label><span>Product photo (JPEG, PNG or WebP; max 5 MB)</span><input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label><label><span>Availability *</span><select name="is_available" required><option value="true">Available</option><option value="false">Out of stock</option></select></label><label class="admin-publish"><input name="is_published" type="checkbox" checked> Publish this product</label><button class="primary-btn" type="submit">Save product</button></form><p id="addProductStatus" class="marketplace-status" role="status" aria-live="polite"></p></div>`;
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
  form.dataset.productId = '';
  document.querySelector('#productFormTitle').textContent = 'Add Product';
  form.querySelector('[type="submit"]').textContent = 'Save product';
  form.elements.image.required = true;
}

function populateProductForm(product) {
  const form = document.querySelector('#addProductForm');
  if (!form) return;
  form.dataset.productId = product.id;
  form.elements.name.value = product.name || '';
  form.elements.category.value = product.category || '';
  form.elements.inventory_code.value = product.inventory_code || '';
  form.elements.inventory_location.value = product.inventory_location || 'UNASSIGNED';
  form.elements.stock_quantity.value = product.stock_quantity ?? 0;
  form.elements.short_description.value = product.short_description || '';
  form.elements.currency_code.value = product.currency_code || 'LKR';
  form.elements.price_amount.value = product.price_amount || '';
  form.elements.image.value = '';
  form.elements.image.required = false;
  form.elements.is_available.value = String(Boolean(product.is_available));
  form.elements.is_published.checked = Boolean(product.is_published);
  document.querySelector('#productFormTitle').textContent = 'Manage Product';
  form.querySelector('[type="submit"]').textContent = 'Update product';
  setStatus(document.querySelector('#addProductStatus'), 'Choose a new photo only if you want to replace the current one.');
}

function showMarketplaceView(view) {
  document.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== view; });
  document.querySelectorAll('[data-view]').forEach((item) => item.classList.toggle('is-active', item.dataset.view === view));
  const label = document.querySelector('#pageLabel');
  if (label) label.textContent = view === 'add-product' ? 'Add Product' : 'Home Dashboard';
}

async function saveNewProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector('#addProductStatus');
  const values = new FormData(form);
  const image = values.get('image');
  const price = Number(values.get('price_amount'));
  const stockQuantity = Number(values.get('stock_quantity'));
  const productId = form.dataset.productId;
  const hasImage = image instanceof File && image.size > 0;
  if ((!productId && !hasImage) || (hasImage && (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || image.size > 5 * 1024 * 1024))) {
    setStatus(status, 'Choose a JPEG, PNG or WebP photo smaller than 5 MB.', true);
    return;
  }
  if (!Number.isFinite(price) || price <= 0) {
    setStatus(status, 'Enter a price greater than zero.', true);
    return;
  }
  if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
    setStatus(status, 'Stock quantity must be a whole number of zero or more.', true);
    return;
  }
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  let imagePath;
  try {
    if (hasImage) {
      imagePath = `marketplace/${crypto.randomUUID()}-${image.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
      const { error: uploadError } = await supabase.storage.from('site-media').upload(imagePath, image, { contentType: image.type, upsert: false });
      if (uploadError) throw new Error(`Could not upload product photo: ${uploadError.message}`);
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
    if (hasImage) { record.image_path = imagePath; record.image_paths = [imagePath]; }
    const result = productId
      ? await supabase.from('marketplace_products').update(record).eq('id', productId)
      : await supabase.from('marketplace_products').insert({ ...record, inventory_code: `AGM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, brand: '', description: '', keywords: [], discount_type: 'percentage', discount_value: 0, rating_count: 0, image_path: imagePath, image_paths: [imagePath] });
    const { error } = result;
    if (error) throw new Error(`Could not save product: ${error.message}`);
    resetProductForm();
    setStatus(status, productId ? 'Product updated.' : 'Product added to the marketplace.');
    await loadMarketplace();
  } catch (error) {
    if (imagePath) await supabase.storage.from('site-media').remove([imagePath]);
    setStatus(status, error.message, true);
  } finally {
    submit.disabled = false;
  }
}

document.querySelector('a.marketplace-action-button[href^="index.html?panel=products"]')?.addEventListener('click', (event) => {
  event.preventDefault();
  openAddProductPanel();
});
document.querySelector('#manageAddProductButton')?.addEventListener('click', () => openAddProductPanel());

function renderProducts(products) {
  const list = document.querySelector('#productTable');
  document.querySelector('#productCount').textContent = `${products.length} PRODUCT${products.length === 1 ? '' : 'S'}`;
  if (!products.length) { list.innerHTML = '<div class="table-empty">No marketplace products yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT / CODE</span><span>CATEGORY</span><span>PRICE</span><span>STATUS / ACTION</span></div>${products.map((product) => `<div class="table-row"><strong>${escapeHtml(product.name)}<small>${escapeHtml(product.inventory_code || '')}</small></strong><span>${escapeHtml(product.category || 'Uncategorised')}</span><span>${money(product.price_amount)}</span><span><span class="status-pill ${product.is_available ? 'available' : 'unavailable'}">${product.is_available ? 'Available' : 'Unavailable'}</span> <button class="marketplace-action-button product-edit-button" type="button" data-product-id="${escapeHtml(product.id)}">Edit</button></span></div>`).join('')}`;
  list.querySelectorAll('.product-edit-button').forEach((button) => button.addEventListener('click', () => {
    const product = products.find((item) => item.id === button.dataset.productId);
    if (product) openAddProductPanel(product);
  }));
}

function renderInventory(products) {
  const table = document.querySelector('#inventoryTable');
  if (!table) return;
  if (!products.length) { table.innerHTML = '<div class="table-empty">No inventory items yet.</div>'; return; }
  table.innerHTML = `<div class="table-row table-head"><span>ITEM / CODE</span><span>LOCATION</span><span>QUANTITY</span><span>ACTION</span></div>${products.map((product) => `<div class="table-row inventory-row" data-search="${escapeHtml(`${product.name} ${product.inventory_code} ${product.inventory_location}`.toLowerCase())}"><strong>${escapeHtml(product.name)}<small>${escapeHtml(product.inventory_code || 'No code')}</small></strong><span>${escapeHtml(product.inventory_location || 'UNASSIGNED')}</span><span class="inventory-quantity${Number(product.stock_quantity) === 1 ? ' inventory-low' : ''}">${Number(product.stock_quantity || 0)}${Number(product.stock_quantity) === 1 ? ' · Only 1 left' : ''}</span><span><button class="marketplace-action-button inventory-quantity-button" type="button" data-product-id="${escapeHtml(product.id)}">Update quantity</button></span></div>`).join('')}`;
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

document.querySelector('#inventorySearch')?.addEventListener('input', (event) => {
  const query = event.currentTarget.value.trim().toLowerCase();
  document.querySelectorAll('.inventory-row').forEach((row) => { row.hidden = query && !row.dataset.search.includes(query); });
});

function renderSales(sales) {
  const list = document.querySelector('#salesTable');
  document.querySelector('#salesCount').textContent = `${sales.length} RECORD${sales.length === 1 ? '' : 'S'}`;
  if (!sales.length) { list.innerHTML = '<div class="table-empty">No sales recorded yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT</span><span>DATE</span><span>REVENUE</span><span>PROFIT / ACTIONS</span></div>${sales.slice(0, 20).map((sale) => { const revenue = Number(sale.sold_price) * Number(sale.quantity_sold); const profit = (Number(sale.sold_price) - Number(sale.buy_price)) * Number(sale.quantity_sold); return `<div class="table-row"><strong>${escapeHtml(sale.marketplace_products?.name || 'Deleted product')}</strong><span>${sale.sold_at || '—'}</span><span>${money(revenue)}</span><span class="profit-text">${money(profit)} <button class="marketplace-action-button sale-edit-button" type="button" data-sale-id="${escapeHtml(sale.id)}">Edit</button> <button class="marketplace-action-button sale-delete-button" type="button" data-sale-id="${escapeHtml(sale.id)}">Remove</button></span></div>`; }).join('')}`;
  list.querySelectorAll('.sale-edit-button').forEach((button) => button.addEventListener('click', () => {
    const sale = sales.find((item) => item.id === button.dataset.saleId);
    if (!sale) return;
    let details = {};
    try { details = JSON.parse(sale.notes || '{}'); } catch { details.note = sale.notes || ''; }
    marketplaceSaleForm.dataset.saleId = sale.id;
    marketplaceSaleForm.dataset.originalQuantity = String(sale.quantity_sold);
    marketplaceSaleForm.dataset.originalProduct = sale.product_id;
    marketplaceSaleForm.dataset.originalQuantity = String(sale.quantity_sold);
    marketplaceSaleForm.dataset.originalProduct = sale.product_id;
    marketplaceSaleForm.elements.product_id.value = sale.product_id;
    marketplaceSaleForm.elements.customer.value = details.customer || '';
    marketplaceSaleForm.elements.quantity_sold.value = sale.quantity_sold;
    marketplaceSaleForm.elements.sold_price.value = sale.sold_price;
    marketplaceSaleForm.elements.buy_price.value = sale.buy_price;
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
    const { error } = await supabase.from('marketplace_sales').delete().eq('id', sale.id);
    if (error) { button.disabled = false; setStatus(document.querySelector('#appStatus'), `Could not remove sale: ${error.message}`, true); return; }
    const { data: stockProduct, error: stockReadError } = await supabase.from('marketplace_products').select('stock_quantity').eq('id', sale.product_id).single();
    if (!stockReadError) await supabase.from('marketplace_products').update({ stock_quantity: Number(stockProduct.stock_quantity || 0) + Number(sale.quantity_sold), is_available: true, updated_at: new Date().toISOString() }).eq('id', sale.product_id);
    const { data: product, error: productError } = await supabase.from('marketplace_products').select('stock_quantity').eq('id', sale.product_id).single();
    if (!productError) await supabase.from('marketplace_products').update({ stock_quantity: Number(product.stock_quantity || 0) + Number(sale.quantity_sold), is_available: true, updated_at: new Date().toISOString() }).eq('id', sale.product_id);
    setStatus(document.querySelector('#appStatus'), 'Sales record removed.');
    await loadMarketplace();
  }));
}

async function loadMarketplace() {
  const [{ data: products, error: productsError }, { data: sales, error: salesError }] = await Promise.all([
    supabase.from('marketplace_products').select('id, name, category, price_amount, currency_code, is_available, is_published, inventory_code, inventory_location, stock_quantity, short_description').order('created_at', { ascending: false }),
    supabase.from('marketplace_sales').select('id, product_id, quantity_sold, buy_price, sold_price, currency_code, sold_at, notes, marketplace_products(name)').order('sold_at', { ascending: false }).limit(200),
  ]);
  if (productsError) throw productsError;
  if (salesError) throw salesError;
  const saleProductSelect = document.querySelector('#marketplaceSaleForm select[name="product_id"]');
  if (saleProductSelect) {
    const selectedId = saleProductSelect.value;
    saleProductSelect.replaceChildren(new Option('Choose a product', ''));
    products.forEach((product) => {
      const option = new Option(`${product.name} · ${money(product.price_amount)}`, product.id);
      option.dataset.currency = product.currency_code || 'LKR';
      option.dataset.price = product.price_amount;
      option.dataset.name = product.name;
      option.dataset.stock = product.stock_quantity ?? 0;
      saleProductSelect.append(option);
    });
    saleProductSelect.value = selectedId;
  }
  renderSales(sales);
  const activeProducts = products.filter((product) => product.is_published && product.is_available);
  const totalPotential = activeProducts.reduce((sum, product) => sum + Number(product.price_amount || 0), 0);
  const totalRevenue = sales.reduce((sum, sale) => sum + Number(sale.sold_price) * Number(sale.quantity_sold), 0);
  const today = new Date().toISOString().slice(0, 10);
  const todaySales = sales.filter((sale) => sale.sold_at === today);
  const todayRevenue = todaySales.reduce((sum, sale) => sum + Number(sale.sold_price) * Number(sale.quantity_sold), 0);
  const todayProfit = todaySales.reduce((sum, sale) => sum + (Number(sale.sold_price) - Number(sale.buy_price)) * Number(sale.quantity_sold), 0);
  document.querySelector('#todayProfit').textContent = money(todayProfit);
  document.querySelector('#todayRevenue').textContent = money(todayRevenue);
  document.querySelector('#todaySaleCount').textContent = `${todaySales.length} completed sale${todaySales.length === 1 ? '' : 's'} today`;
  const inventoryCost = products.reduce((sum, product) => sum + Number(product.stock_quantity || 0) * Number(product.price_amount || 0), 0);
  const inventoryUnits = products.reduce((sum, product) => sum + Number(product.stock_quantity || 0), 0);
  document.querySelector('#inventoryCost').textContent = money(inventoryCost);
  document.querySelector('#inventoryCount').textContent = `${inventoryUnits} item${inventoryUnits === 1 ? '' : 's'} across ${products.length} products`;
  document.querySelector('#potentialValue').textContent = money(totalPotential);
  document.querySelector('#salesToday').textContent = todaySales.length;
  document.querySelector('#activeProducts').textContent = activeProducts.length;
  document.querySelector('#recordedSales').textContent = sales.length;
  document.querySelector('#grossRevenue').textContent = money(totalRevenue);
  document.querySelector('#overviewMessage').textContent = sales.length ? `${sales.length} recorded sale${sales.length === 1 ? '' : 's'}` : 'No sales data yet';
  renderProducts(products); renderInventory(products); renderSales(sales);
}

async function verifyAdmin(user) {
  const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!data) { await supabase.auth.signOut(); throw new Error('This account does not have admin access.'); }
  loginPanel.hidden = true; marketplaceApp.hidden = false; signOutButton.hidden = false;
  try {
    await loadMarketplace();
  } catch (loadError) {
    const needsInventoryMigration = loadError.code === '42703' || /column .* does not exist/i.test(loadError.message);
    setStatus(document.querySelector('#appStatus'), needsInventoryMigration
      ? 'Inventory database update is required. Run backend/inventory-migration.sql in Supabase, then refresh this page.'
      : `Could not load marketplace data: ${loadError.message}`, true);
  }
}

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
  marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Save sale and download bill';
  marketplaceSaleForm.hidden = false;
  marketplaceSaleForm.elements.sold_at.value = new Date().toISOString().slice(0, 10);
  marketplaceSaleForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.querySelector('#cancelSaleButton')?.addEventListener('click', () => { marketplaceSaleForm.hidden = true; marketplaceSaleForm.reset(); delete marketplaceSaleForm.dataset.saleId; delete marketplaceSaleForm.dataset.originalQuantity; delete marketplaceSaleForm.dataset.originalProduct; marketplaceSaleForm.querySelector('[type="submit"]').textContent = 'Save sale and download bill'; });
document.querySelector('#saleProductSearch')?.addEventListener('input', (event) => {
  const query = event.currentTarget.value.trim().toLowerCase();
  const select = marketplaceSaleForm.elements.product_id;
  [...select.options].forEach((option, index) => { if (index) option.hidden = query && !option.text.toLowerCase().includes(query); });
});
marketplaceSaleForm?.elements.product_id.addEventListener('change', (event) => {
  const option = event.currentTarget.selectedOptions[0];
  if (option?.value) {
    marketplaceSaleForm.elements.sold_price.value = option.dataset.price || '';
    marketplaceSaleForm.elements.buy_price.focus();
  }
});
marketplaceSaleForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = new FormData(marketplaceSaleForm);
  const status = document.querySelector('#saleFormStatus');
  const selected = marketplaceSaleForm.elements.product_id.selectedOptions[0];
  const quantity = Number(values.get('quantity_sold'));
  const soldPrice = Number(values.get('sold_price'));
  const buyPrice = Number(values.get('buy_price'));
  if (!selected?.value || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(soldPrice) || soldPrice <= 0 || !Number.isFinite(buyPrice) || buyPrice < 0) {
    setStatus(status, 'Choose a product and enter valid quantity and prices.', true); return;
  }
  const priorSaleQuantity = Number(marketplaceSaleForm.dataset.originalQuantity || 0);
  const priorSaleProduct = marketplaceSaleForm.dataset.originalProduct || '';
  const availableStock = Number(selected.dataset.stock || 0) + (priorSaleProduct === selected.value ? priorSaleQuantity : 0);
  if (quantity > availableStock) { setStatus(status, `Only ${availableStock} item(s) are currently in stock.`, true); return; }
  const button = marketplaceSaleForm.querySelector('[type="submit"]'); button.disabled = true;
  try {
    const notes = JSON.stringify({ customer: values.get('customer').trim(), note: values.get('bill_note').trim() });
    const saleRecord = { product_id: selected.value, quantity_sold: quantity, buy_price: buyPrice, sold_price: soldPrice, currency_code: selected.dataset.currency || 'LKR', sold_at: values.get('sold_at'), notes };
    const existingSaleId = marketplaceSaleForm.dataset.saleId;
    const saveResult = existingSaleId
      ? await supabase.from('marketplace_sales').update(saleRecord).eq('id', existingSaleId).select('id').single()
      : await supabase.from('marketplace_sales').insert(saleRecord).select('id').single();
    const { data: savedSale, error } = saveResult;
    if (error) throw error;
    const stockChanges = new Map();
    stockChanges.set(selected.value, (stockChanges.get(selected.value) || 0) + (priorSaleProduct === selected.value ? priorSaleQuantity - quantity : -quantity));
    if (priorSaleProduct && priorSaleProduct !== selected.value) stockChanges.set(priorSaleProduct, priorSaleQuantity);
    for (const [productId, delta] of stockChanges) {
      if (!delta) continue;
      const { data: stockProduct, error: stockReadError } = await supabase.from('marketplace_products').select('stock_quantity').eq('id', productId).single();
      if (stockReadError) throw new Error(`Sale was saved, but inventory could not be read: ${stockReadError.message}`);
      const newQuantity = Math.max(0, Number(stockProduct.stock_quantity || 0) + delta);
      const { error: stockError } = await supabase.from('marketplace_products').update({ stock_quantity: newQuantity, is_available: newQuantity > 0, updated_at: new Date().toISOString() }).eq('id', productId);
      if (stockError) throw new Error(`Sale was saved, but inventory could not be updated: ${stockError.message}`);
    }
    setStatus(status, existingSaleId ? 'Sale updated. Preparing updated bill PDF…' : 'Sale saved. Preparing bill PDF…');
    const sale = { id: savedSale.id, product_id: selected.value, quantity_sold: quantity, sold_price: soldPrice, buy_price: buyPrice, currency_code: selected.dataset.currency || 'LKR', sold_at: values.get('sold_at'), notes, marketplace_products: { name: selected.dataset.name } };
    downloadSaleBill(sale);
    marketplaceSaleForm.reset();
    delete marketplaceSaleForm.dataset.saleId;
    delete marketplaceSaleForm.dataset.originalQuantity;
    delete marketplaceSaleForm.dataset.originalProduct;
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
