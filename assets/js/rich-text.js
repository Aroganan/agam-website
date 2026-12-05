const ALLOWED_TAGS = new Set(['P', 'DIV', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'UL', 'OL', 'LI', 'H3', 'H4', 'SPAN']);
const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'H3', 'H4']);
const ALLOWED_FONT_SIZES = new Set(['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px']);
const ALLOWED_LINE_HEIGHTS = new Set(['1.2', '1.4', '1.6', '1.8', '2']);
const ALLOWED_TEXT_ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

export function sanitizeRichHtml(html) {
  const parsed = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
  const cleanNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    if (!(node instanceof Element)) return document.createDocumentFragment();
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH'].includes(node.tagName)) {
      return document.createDocumentFragment();
    }

    const children = [...node.childNodes].map(cleanNode);
    if (!ALLOWED_TAGS.has(node.tagName)) {
      const fragment = document.createDocumentFragment();
      children.forEach((child) => fragment.append(child));
      return fragment;
    }

    const clean = document.createElement(node.tagName.toLowerCase());
    children.forEach((child) => clean.append(child));
    if (node.tagName === 'SPAN' || BLOCK_TAGS.has(node.tagName)) {
      const fontSize = node.style.fontSize;
      const lineHeight = node.style.lineHeight;
      const textAlign = node.style.textAlign;
      if (node.tagName === 'SPAN' && ALLOWED_FONT_SIZES.has(fontSize)) clean.style.fontSize = fontSize;
      if (BLOCK_TAGS.has(node.tagName) && ALLOWED_LINE_HEIGHTS.has(lineHeight)) clean.style.lineHeight = lineHeight;
      if (BLOCK_TAGS.has(node.tagName) && ALLOWED_TEXT_ALIGNMENTS.has(textAlign)) clean.style.textAlign = textAlign;
    }
    return clean;
  };

  const result = document.createElement('div');
  [...parsed.body.childNodes].map(cleanNode).forEach((node) => result.append(node));
  return result.innerHTML;
}

export function richHtmlToText(html) {
  const parsed = new DOMParser().parseFromString(sanitizeRichHtml(html), 'text/html');
  return parsed.body.textContent.replace(/\s+/g, ' ').trim();
}
