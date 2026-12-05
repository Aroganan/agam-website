export const PRICING = {
  currency: 'LKR',
  materialCostPerKg: {
    PLA: 4700,
    PETG: 4700,
    ABS: 5000,
    TPU: 8000,
  },
  printerCostPerHour: 280,
  setupFee: 0,
};

export function formatEstimatedCost(amount) {
  const currency = PRICING.currency.trim();
  if (currency === 'LKR' && amount > 1200) {
    const format = (value) => new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(value);
    return `${currency} ${format(amount - 250)} – ${currency} ${format(amount + 250)}`;
  }
  return `${currency} ${amount.toFixed(2)}`;
}
