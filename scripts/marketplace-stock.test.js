import test from 'node:test';
import assert from 'node:assert/strict';
import { potentialSalesValue, profitTotalsByCurrency } from '../assets/js/marketplace-stock.js';

test('potential sales value uses available stock and active customer-facing discounts', () => {
  const products = [
    { is_published: true, is_available: true, stock_quantity: 3, price_amount: 100, discount_type: 'percentage', discount_value: 10, currency_code: 'LKR' },
    { is_published: true, is_available: true, stock_quantity: 2, price_amount: 50, discount_type: 'fixed', discount_value: 5, currency_code: 'LKR' },
    { is_published: false, is_available: true, stock_quantity: 8, price_amount: 100, currency_code: 'LKR' },
    { is_published: true, is_available: true, stock_quantity: 0, price_amount: 100, currency_code: 'LKR' },
  ];

  assert.deepEqual(potentialSalesValue(products, Date.parse('2027-01-02T00:00:00Z')), { LKR: 360 });
});

test('net profit totals subtract expenses without combining currencies', () => {
  const sales = [
    { sold_price: 30, buy_price: 10, quantity_sold: 2, currency_code: 'LKR' },
    { sold_price: 12, buy_price: 4, quantity_sold: 1, currency_code: 'USD' },
  ];
  const expenses = [
    { amount: 5, currency_code: 'LKR' },
    { amount: 2, currency_code: 'USD' },
    { amount: 3, currency_code: 'LKR' },
  ];

  assert.deepEqual(profitTotalsByCurrency(sales, expenses), { LKR: 32, USD: 6 });
});
