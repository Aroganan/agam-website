// Shared by the main admin and the marketplace dashboard so both treat stock,
// dates and sales totals the same way.

const SALES_PAGE_SIZE = 500;

// The shop runs on Sri Lankan time, whatever the device or UTC date is.
export function shopToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export async function readStock(supabase, productId) {
  const { data, error } = await supabase.from('marketplace_products').select('stock_quantity').eq('id', productId).single();
  if (error) throw new Error(`inventory could not be read: ${error.message}`);
  return Number(data.stock_quantity || 0);
}

export async function adjustStock(supabase, productId, change) {
  if (!change) return;
  const quantity = Math.max(0, await readStock(supabase, productId) + change);
  const { error } = await supabase.from('marketplace_products').update({ stock_quantity: quantity, is_available: quantity > 0, updated_at: new Date().toISOString() }).eq('id', productId);
  if (error) throw new Error(`inventory could not be updated: ${error.message}`);
}

// Reads every sale, newest first, in pages so that totals are never cut short.
export async function fetchAllSales(supabase) {
  const sales = [];
  for (;;) {
    const { data, error } = await supabase.from('marketplace_sales')
      .select('id, product_id, quantity_sold, buy_price, sold_price, currency_code, sold_at, notes, created_at, marketplace_products(name)')
      .order('sold_at', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(sales.length, sales.length + SALES_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    sales.push(...data);
    if (data.length < SALES_PAGE_SIZE) return { data: sales, error: null };
  }
}

// Adds amounts up separately for each currency.
export function sumByCurrency(items, amount) {
  return items.reduce((totals, item) => {
    const currency = item.currency_code || 'LKR';
    totals[currency] = (totals[currency] || 0) + amount(item);
    return totals;
  }, {});
}

export function potentialSalesValue(products, now = Date.now()) {
  const availableProducts = products.filter((product) => product.is_published && product.is_available && Number(product.stock_quantity) > 0);
  return sumByCurrency(availableProducts, (product) => customerFacingPrice(product, now) * Number(product.stock_quantity));
}

export function customerFacingPrice(product, now = Date.now()) {
  const originalPrice = Number(product.price_amount);
  const startsAt = product.discount_start_at ? new Date(product.discount_start_at).getTime() : null;
  const endsAt = product.discount_end_at ? new Date(product.discount_end_at).getTime() : null;
  const inPeriod = (startsAt === null || startsAt <= now) && (endsAt === null || endsAt >= now);
  const amount = Number(product.discount_value) || 0;
  if (!inPeriod || amount <= 0) return originalPrice;

  const discountedPrice = product.discount_type === 'fixed'
    ? Math.max(0, originalPrice - amount)
    : originalPrice * (1 - Math.min(amount, 100) / 100);
  return discountedPrice < originalPrice ? discountedPrice : originalPrice;
}

export function profitTotalsByCurrency(sales, expenses) {
  const totals = sumByCurrency(sales, (sale) => (Number(sale.sold_price) - Number(sale.buy_price)) * Number(sale.quantity_sold));
  Object.entries(sumByCurrency(expenses, (expense) => Number(expense.amount))).forEach(([currency, amount]) => {
    totals[currency] = (totals[currency] || 0) - amount;
  });
  return totals;
}

// Values stock at the buying price of each product's most recent sale.
// Products in stock that have never been sold have no known buying price.
export function inventoryAtCost(products, salesNewestFirst) {
  const latestSale = new Map();
  salesNewestFirst.forEach((sale) => { if (!latestSale.has(sale.product_id)) latestSale.set(sale.product_id, sale); });
  const inStock = products.filter((product) => Number(product.stock_quantity) > 0);
  const costed = inStock.filter((product) => latestSale.has(product.id)).map((product) => {
    const sale = latestSale.get(product.id);
    return { currency_code: sale.currency_code, cost: Number(sale.buy_price) * Number(product.stock_quantity) };
  });
  return { totals: sumByCurrency(costed, (item) => item.cost), missing: inStock.length - costed.length };
}
