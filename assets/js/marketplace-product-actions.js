function productImagePaths(product) {
  const paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
  return [...new Set([product.image_path, ...paths].filter(Boolean))];
}

export async function permanentlyDeleteProduct(supabase, product) {
  const confirmed = window.confirm(
    `Permanently delete "${product.name}"? Past sales will keep their saved product names, and any combo offers containing it will be unpublished. Product images will also be removed.`,
  );
  if (!confirmed) return null;

  const { error } = await supabase.from('marketplace_products').delete().eq('id', product.id).select('id').single();
  if (error) throw new Error(`Could not permanently delete product: ${error.message}`);

  const paths = productImagePaths(product);
  if (paths.length) {
    const { error: imageError } = await supabase.storage.from('site-media').remove(paths);
    if (imageError) {
      return `Product deleted, but one or more stored images could not be removed: ${imageError.message}`;
    }
  }
  return 'Product, costs and images deleted. Historical sales were retained.';
}
