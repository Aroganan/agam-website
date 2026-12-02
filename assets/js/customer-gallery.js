import { supabase, supabaseConfigured } from './supabase-client.js';

const section = document.querySelector('#customer-gallery');
const grid = document.querySelector('#customerGalleryGrid');

if (section && grid && supabaseConfigured) {
  const { data, error } = await supabase
    .from('customer_gallery')
    .select('storage_path, caption, alt_text, is_pinned, pinned_at, created_at')
    .eq('is_published', true)
    .eq('permission_confirmed', true)
    .order('is_pinned', { ascending: false })
    .order('pinned_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(9);

  if (error) {
    console.error('Unable to load the customer gallery:', error.message);
  } else if (data.length) {
    data.forEach((item) => {
      const card = document.createElement('figure');
      card.className = 'customer-gallery-card';

      const image = document.createElement('img');
      image.src = supabase.storage.from('site-media').getPublicUrl(item.storage_path).data.publicUrl;
      image.alt = item.alt_text;
      image.loading = 'lazy';
      image.decoding = 'async';
      card.append(image);

      if (item.is_pinned) {
        const badge = document.createElement('span');
        badge.className = 'customer-gallery-badge';
        badge.textContent = 'Featured';
        card.append(badge);
      }

      if (item.caption) {
        const caption = document.createElement('figcaption');
        caption.textContent = item.caption;
        card.append(caption);
      }

      grid.append(card);
    });
    section.hidden = false;
  }
}
