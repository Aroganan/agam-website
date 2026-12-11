import { supabase, supabaseConfigured } from './supabase-client.js';

const loginPanel = document.querySelector('#loginPanel');
const marketplaceApp = document.querySelector('#marketplaceApp');
const loginForm = document.querySelector('#loginForm');
const loginStatus = document.querySelector('#loginStatus');
const signOutButton = document.querySelector('#signOutButton');
const mobileNavToggle = document.querySelector('#mobileNavToggle');
const mobileNavBackdrop = document.querySelector('#mobileNavBackdrop');
const money = (value) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(Number(value || 0));
const setStatus = (element, message, error = false) => { element.textContent = message; element.classList.toggle('is-error', error); };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

function renderProducts(products) {
  const list = document.querySelector('#productTable');
  document.querySelector('#productCount').textContent = `${products.length} PRODUCT${products.length === 1 ? '' : 'S'}`;
  if (!products.length) { list.innerHTML = '<div class="table-empty">No marketplace products yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT</span><span>CATEGORY</span><span>PRICE</span><span>STATUS</span></div>${products.map((product) => `<div class="table-row"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.category || 'Uncategorised')}</span><span>${money(product.price_amount)}</span><span class="status-pill ${product.is_available ? 'available' : 'unavailable'}">${product.is_available ? 'Available' : 'Unavailable'}</span></div>`).join('')}`;
}

function renderSales(sales) {
  const list = document.querySelector('#salesTable');
  document.querySelector('#salesCount').textContent = `${sales.length} RECORD${sales.length === 1 ? '' : 'S'}`;
  if (!sales.length) { list.innerHTML = '<div class="table-empty">No sales recorded yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT</span><span>DATE</span><span>REVENUE</span><span>PROFIT</span></div>${sales.slice(0, 20).map((sale) => { const revenue = Number(sale.sold_price) * Number(sale.quantity_sold); const profit = (Number(sale.sold_price) - Number(sale.buy_price)) * Number(sale.quantity_sold); return `<div class="table-row"><strong>${escapeHtml(sale.marketplace_products?.name || 'Deleted product')}</strong><span>${sale.sold_at || '—'}</span><span>${money(revenue)}</span><span class="profit-text">${money(profit)}</span></div>`; }).join('')}`;
}

async function loadMarketplace() {
  const [{ data: products, error: productsError }, { data: sales, error: salesError }] = await Promise.all([
    supabase.from('marketplace_products').select('id, name, category, price_amount, currency_code, is_available, is_published').order('created_at', { ascending: false }),
    supabase.from('marketplace_sales').select('id, product_id, quantity_sold, buy_price, sold_price, sold_at, marketplace_products(name)').order('sold_at', { ascending: false }).limit(200),
  ]);
  if (productsError) throw productsError;
  if (salesError) throw salesError;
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
  document.querySelector('#inventoryCost').textContent = money(0);
  document.querySelector('#inventoryCount').textContent = `${activeProducts.length} active product${activeProducts.length === 1 ? '' : 's'}`;
  document.querySelector('#potentialValue').textContent = money(totalPotential);
  document.querySelector('#salesToday').textContent = todaySales.length;
  document.querySelector('#activeProducts').textContent = activeProducts.length;
  document.querySelector('#recordedSales').textContent = sales.length;
  document.querySelector('#grossRevenue').textContent = money(totalRevenue);
  document.querySelector('#overviewMessage').textContent = sales.length ? `${sales.length} recorded sale${sales.length === 1 ? '' : 's'}` : 'No sales data yet';
  renderProducts(products); renderSales(sales);
}

async function verifyAdmin(user) {
  const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!data) { await supabase.auth.signOut(); throw new Error('This account does not have admin access.'); }
  loginPanel.hidden = true; marketplaceApp.hidden = false; signOutButton.hidden = false;
  await loadMarketplace();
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
