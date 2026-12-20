declare global {
  interface Window {
    __stivosEnhanced?: boolean;
  }
}

function initMenu(): void {
  document.querySelectorAll<HTMLAnchorElement>('.nav-mobile a').forEach((link) => {
    link.addEventListener('click', () => {
      link.closest('details')?.removeAttribute('open');
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll<HTMLDetailsElement>('.nav-mobile[open]').forEach((menu) => {
      menu.open = false;
    });
  });
}

function filterFromPath(pathname: string): string {
  const match = pathname.match(/^\/shop\/([^/]+)\/?$/);
  return match?.[1] || 'all';
}

function initFilters(): void {
  const bar = document.querySelector<HTMLElement>('[data-filters]');
  if (!bar) return;

  const links = [...bar.querySelectorAll<HTMLAnchorElement>('[data-filter]')];
  const cards = [...document.querySelectorAll<HTMLElement>('[data-shop-grid] [data-category]')];
  const status = document.querySelector<HTMLElement>('[data-filter-status]');
  const empty = document.querySelector<HTMLElement>('[data-shop-empty]');
  const heading = document.querySelector<HTMLElement>('.shop h2');

  const apply = (filter: string) => {
    links.forEach((link) => {
      const active = (link.dataset.filter ?? 'all') === filter;
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    let count = 0;
    cards.forEach((card) => {
      const show = filter === 'all' || card.dataset.category === filter;
      card.hidden = !show;
      if (show) count += 1;
    });
    const label = links.find((link) => (link.dataset.filter ?? 'all') === filter)?.textContent?.trim();
    if (heading && label) heading.textContent = filter === 'all' ? 'Shop' : label;
    if (empty) empty.hidden = count > 0;
    if (status) {
      status.textContent =
        filter === 'all' ? `Showing all ${count} products` : `Showing ${count} in ${label || filter}`;
    }
  };

  links.forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      const filter = link.dataset.filter ?? 'all';
      const url = filter === 'all' ? '/#shop' : `/shop/${filter}/`;
      history.pushState({ filter }, '', url);
      apply(filter);
    });
  });

  window.addEventListener('popstate', () => {
    apply(filterFromPath(window.location.pathname));
  });

  apply(filterFromPath(window.location.pathname));
}

function initReveal(): void {
  if (!document.documentElement.classList.contains('reveal')) return;
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
  if (!nodes.length) return;

  const show = (node: HTMLElement) => node.classList.add('is-in');

  const showVisible = () => {
    const cutoff = window.innerHeight * 0.92;
    nodes.forEach((node) => {
      if (node.classList.contains('is-in')) return;
      const rect = node.getBoundingClientRect();
      if (rect.top < cutoff && rect.bottom > 0) show(node);
    });
  };

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          show(entry.target as HTMLElement);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0 },
    );
    nodes.forEach((node) => observer.observe(node));
  }

  showVisible();
  window.addEventListener('scroll', showVisible, { passive: true });
  window.addEventListener('resize', showVisible);
}

function initGallery(): void {
  const desktop = window.matchMedia('(min-width: 960px)');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelectorAll<HTMLElement>('.gallery').forEach((gallery) => {
    const scroller = gallery.querySelector<HTMLElement>('.slides');
    const inputs = [...gallery.querySelectorAll<HTMLInputElement>('.thumbs input')];
    const slides = [...gallery.querySelectorAll<HTMLElement>('.slide')];
    if (!scroller || inputs.length === 0) return;

    let quiet = false;

    const position = (slide: HTMLElement) =>
      slide.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft;

    inputs.forEach((input, index) => {
      input.addEventListener('change', () => {
        if (quiet || !input.checked || desktop.matches || !slides[index]) return;
        scroller.scrollTo({
          left: position(slides[index]),
          behavior: reduce.matches ? 'auto' : 'smooth',
        });
      });
    });

    const sync = () => {
      if (desktop.matches) return;
      let nearest = 0;
      let best = Number.POSITIVE_INFINITY;
      slides.forEach((slide, index) => {
        const distance = Math.abs(position(slide) - scroller.scrollLeft);
        if (distance < best) {
          best = distance;
          nearest = index;
        }
      });
      const input = inputs[nearest];
      if (!input || input.checked) return;
      quiet = true;
      input.checked = true;
      quiet = false;
    };

    scroller.addEventListener(
      'scroll',
      () => {
        window.requestAnimationFrame(sync);
      },
      { passive: true },
    );
  });
}

window.__stivosEnhanced = true;
initMenu();
initFilters();
initReveal();
initGallery();

export {};
