import { supabase, supabaseConfigured } from './supabase-client.js';

if (supabaseConfigured) {
  const { data, error } = await supabase
    .from('site_content')
    .select('content_key, content_value')
    .eq('is_published', true);

  if (error) {
    console.error('Unable to load published site content:', error.message);
  } else {
    const content = new Map(data.map(({ content_key, content_value }) => [content_key, content_value]));

    document.querySelectorAll('[data-content]').forEach((element) => {
      const value = content.get(element.dataset.content);
      if (value !== undefined) {
        element.textContent = value;
        if (element.hasAttribute('data-hero-heading-accent')) {
          document.dispatchEvent(new CustomEvent('hero-heading-accent-update', { detail: value }));
        }
      }
    });

    document.querySelectorAll('[data-content-image]').forEach((element) => {
      const value = content.get(element.dataset.contentImage);
      if (value && element instanceof HTMLImageElement) {
        element.src = value;
        element.hidden = false;
      }
    });

    document.querySelectorAll('[data-content-href]').forEach((element) => {
      const value = content.get(element.dataset.contentHref);
      if (!value || !(element instanceof HTMLAnchorElement)) return;
      const protocol = new URL(value, window.location.href).protocol;
      if (['https:', 'mailto:', 'tel:'].includes(protocol)) element.href = value;
      else console.error(`Ignoring unsupported link protocol for ${element.dataset.contentHref}.`);
    });
  }
}
