const pageIcons = document.querySelectorAll(
  '.proof-icon, .service-icon, .detail-icon, .card-arrow, .round-link, .order-prep li > span, .nav-cta > span, .link-btn > span, .text-link > span, .footer-bottom a > span'
);

const menuButton = document.querySelector('.menu-toggle');
const primaryNavigation = document.querySelector('#primary-navigation');
const heroHeading = document.querySelector('[data-hero-heading]');

if (heroHeading) {
  const accent = heroHeading.querySelector('[data-hero-heading-accent]');
  const phrases = ['real.', 'useful.', 'personal.', 'possible.'];
  let phraseIndex = 0;
  let visibleCharacters = 0;
  const showCharacters = (phrase, count) => {
    accent.textContent = phrase.slice(0, count);
  };
  const schedule = (callback, delay) => {
    window.setTimeout(() => {
      if (document.hidden) {
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) callback();
        }, { once: true });
        return;
      }
      callback();
    }, delay);
  };

  document.addEventListener('hero-heading-accent-update', (event) => {
    const updatedAccent = event.detail;
    if (typeof updatedAccent !== 'string' || !updatedAccent.trim()) return;
    phrases[0] = updatedAccent;
    if (phraseIndex === 0) showCharacters(phrases[0], visibleCharacters);
  });

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const typeNextCharacter = () => {
      const phrase = phrases[phraseIndex];
      if (visibleCharacters < phrase.length) {
        visibleCharacters += 1;
        showCharacters(phrase, visibleCharacters);
        schedule(typeNextCharacter, 70);
        return;
      }
      schedule(eraseNextCharacter, 1400);
    };

    const eraseNextCharacter = () => {
      if (visibleCharacters > 0) {
        visibleCharacters -= 1;
        showCharacters(phrases[phraseIndex], visibleCharacters);
        schedule(eraseNextCharacter, 35);
        return;
      }
      phraseIndex = (phraseIndex + 1) % phrases.length;
      schedule(typeNextCharacter, 300);
    };

    showCharacters(phrases[phraseIndex], 0);
    schedule(typeNextCharacter, 250);
  }
}

if (menuButton && primaryNavigation) {
  const closeMenu = () => {
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Open navigation menu');
    primaryNavigation.classList.remove('is-open');
  };

  menuButton.addEventListener('click', () => {
    const isOpen = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!isOpen));
    menuButton.setAttribute('aria-label', isOpen ? 'Open navigation menu' : 'Close navigation menu');
    primaryNavigation.classList.toggle('is-open', !isOpen);
  });

  primaryNavigation.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) closeMenu();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });
}

if (pageIcons.length && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const iconObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.35, rootMargin: '0px 0px -24px 0px' });

  pageIcons.forEach((icon, index) => {
    icon.classList.add('icon-reveal');
    icon.style.setProperty('--reveal-delay', `${(index % 3) * 65}ms`);
    iconObserver.observe(icon);
  });
}
