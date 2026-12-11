import { supabase, supabaseConfigured } from './supabase-client.js';

const loginPanel = document.querySelector('#loginPanel');
const productsApp = document.querySelector('#productsApp');
const loginForm = document.querySelector('#loginForm');
const loginStatus = document.querySelector('#loginStatus');
const signOutButton = document.querySelector('#signOutButton');
const money = (value) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(Number(value || 0));
const status = (message, error = false) => { loginStatus.textContent = message; loginStatus.classList.toggle('is-error', error); };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

async function loadProducts() {
  const { data, error } = await supabase.from('marketplace_products').select('id, name, category, price_amount, currency_code, is_available, is_published, rating').order('created_at', { ascending: false });
  if (error) throw error;
  document.querySelector('#productCount').textContent = `${data.length} PRODUCT${data.length === 1 ? '' : 'S'}`;
  const list = document.querySelector('#productTable');
  if (!data.length) { list.innerHTML = '<div class="table-empty">No marketplace products yet.</div>'; return; }
  list.innerHTML = `<div class="table-row table-head"><span>PRODUCT</span><span>CATEGORY</span><span>PRICE</span><span>STATUS</span></div>${data.map((product) => `<div class="table-row"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.category || 'Uncategorised')}</span><span>${money(product.price_amount)}</span><span class="status-pill ${product.is_available ? 'available' : 'unavailable'}">${product.is_available ? 'Available' : 'Unavailable'}${product.is_published ? '' : ' · Draft'}</span></div>`).join('')}`;
}

async function verifyAdmin(user) {
  const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!data) { await supabase.auth.signOut(); throw new Error('This account does not have admin access.'); }
  loginPanel.hidden = true; productsApp.hidden = false; signOutButton.hidden = false; await loadProducts();
}

if (!supabaseConfigured) status('Configure Supabase before signing in.', true);
else {
  loginForm.addEventListener('submit', async (event) => { event.preventDefault(); const values = new FormData(loginForm); status('Signing in…'); const { data, error } = await supabase.auth.signInWithPassword({ email: values.get('email'), password: values.get('password') }); if (error) { status(error.message, true); return; } try { await verifyAdmin(data.user); } catch (loadError) { status(loadError.message, true); } });
  signOutButton.addEventListener('click', async () => { await supabase.auth.signOut(); productsApp.hidden = true; loginPanel.hidden = false; signOutButton.hidden = true; loginForm.reset(); });
  supabase.auth.getSession().then(({ data }) => { if (data.session) verifyAdmin(data.session.user).catch((error) => status(error.message, true)); });
}
