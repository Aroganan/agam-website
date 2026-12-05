const mainImage = document.querySelector('[data-product-main-image]');
const thumbnails = document.querySelectorAll('[data-product-image]');

if (mainImage) {
  thumbnails.forEach((thumbnail) => {
    thumbnail.addEventListener('click', () => {
      const imageUrl = thumbnail.dataset.productImage;
      if (!imageUrl) return;

      mainImage.src = imageUrl;
      mainImage.alt = thumbnail.dataset.productAlt || mainImage.alt;
      thumbnails.forEach((item) => item.setAttribute('aria-pressed', String(item === thumbnail)));
    });
  });
}
