/**
 * Blood Donate Connect — Client-Side View Router
 *
 * Smoothly switches between core views without page reloads and syncs URL hash.
 */
window.BDC = window.BDC || {};

window.BDC.router = (() => {
  const VALID_VIEWS = ['find-donors', 'blood-banks', 'become-donor', 'hospital-admin'];
  const DEFAULT_VIEW = 'find-donors';

  let currentView = DEFAULT_VIEW;

  function normalizeRoute(route) {
    const clean = String(route || '').replace(/^#/, '').trim();
    return VALID_VIEWS.includes(clean) ? clean : DEFAULT_VIEW;
  }

  function updateNavState(activeRoute) {
    const navButtons = document.querySelectorAll('[data-route-target]');
    navButtons.forEach((btn) => {
      const isMatch = btn.getAttribute('data-route-target') === activeRoute;
      btn.setAttribute('aria-current', isMatch ? 'page' : 'false');

      if (btn.dataset.navVariant === 'mobile') {
        btn.classList.toggle('bg-rose-50', isMatch);
        btn.classList.toggle('text-rose-600', isMatch);
        btn.classList.toggle('font-semibold', isMatch);
        btn.classList.toggle('text-slate-600', !isMatch);
      } else {
        btn.classList.toggle('bg-white', isMatch);
        btn.classList.toggle('text-slate-900', isMatch);
        btn.classList.toggle('shadow-sm', isMatch);
        btn.classList.toggle('ring-1', isMatch);
        btn.classList.toggle('ring-slate-200/80', isMatch);
        btn.classList.toggle('text-slate-600', !isMatch);
        btn.classList.toggle('hover:text-slate-900', !isMatch);
      }
    });
  }

  function closeMobileMenu() {
    const drawer = document.getElementById('mobile-nav-drawer');
    const toggle = document.getElementById('mobile-menu-toggle');
    if (drawer && !drawer.classList.contains('hidden')) {
      drawer.classList.add('hidden');
      toggle?.setAttribute('aria-expanded', 'false');
    }
  }

  function navigate(route, { updateHash = true } = {}) {
    const target = normalizeRoute(route);
    currentView = target;

    const views = document.querySelectorAll('.app-view');
    views.forEach((section) => {
      const isTarget = section.id === `view-${target}`;
      section.classList.toggle('is-active', isTarget);
      section.setAttribute('aria-hidden', String(!isTarget));
    });

    updateNavState(target);
    closeMobileMenu();

    if (updateHash && window.location.hash !== `#${target}`) {
      history.replaceState(null, '', `#${target}`);
    }
  }

  function init() {
    document.querySelectorAll('[data-route-target]').forEach((trigger) => {
      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        const target = trigger.getAttribute('data-route-target');
        navigate(target);
      });
    });

    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const mobileDrawer = document.getElementById('mobile-nav-drawer');
    mobileToggle?.addEventListener('click', () => {
      const isHidden = mobileDrawer?.classList.toggle('hidden');
      mobileToggle.setAttribute('aria-expanded', String(!isHidden));
    });

    window.addEventListener('hashchange', () => {
      navigate(window.location.hash, { updateHash: false });
    });

    const initialRoute = window.location.hash ? normalizeRoute(window.location.hash) : DEFAULT_VIEW;
    navigate(initialRoute, { updateHash: false });
  }

  return {
    init,
    navigate,
    getCurrentView: () => currentView,
  };
})();
