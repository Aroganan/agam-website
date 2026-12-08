export function slugifyProductName(value) {
  const slug = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'product';
}

export function buildProductSlugMap(products) {
  const baseCounts = new Map();
  products.forEach((product) => {
    const base = slugifyProductName(product.name);
    baseCounts.set(base, (baseCounts.get(base) || 0) + 1);
  });

  const used = new Set();
  const slugs = new Map();
  products.forEach((product, index) => {
    const base = slugifyProductName(product.name);
    const id = String(product.id ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const suffix = id.slice(0, 8) || String(index + 1);
    let slug = baseCounts.get(base) > 1 ? `${base}-${suffix}` : base;
    if (used.has(slug)) slug = `${base}-${id || index + 1}`;
    let collision = 2;
    while (used.has(slug)) slug = `${base}-${id || 'product'}-${collision++}`;
    used.add(slug);
    slugs.set(String(product.id), slug);
  });
  return slugs;
}

export function buildCategorySlugMap(categories) {
  const labels = [...new Set(categories.map((category) => String(category || '').trim()).filter(Boolean))]
    .sort();
  const baseCounts = new Map();
  labels.forEach((label) => {
    const base = slugifyProductName(label);
    baseCounts.set(base, (baseCounts.get(base) || 0) + 1);
  });

  const baseIndices = new Map();
  return new Map(labels.map((label) => {
    const base = slugifyProductName(label);
    const index = (baseIndices.get(base) || 0) + 1;
    baseIndices.set(base, index);
    return [label, baseCounts.get(base) > 1 ? `${base}-${index}` : base];
  }));
}
