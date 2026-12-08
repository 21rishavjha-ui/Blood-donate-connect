/**
 * Blood Donate Connect — Live Blood Bank Inventory & Scoped Hospital Admin Console
 */
window.BDC = window.BDC || {};

window.BDC.bloodBanks = (() => {
  const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

  let banks = [];
  let authSession = { authenticated: false };

  function getStockStatus(units) {
    if (units >= 6) {
      return {
        label: 'Adequate',
        cellClasses: 'bg-teal-50/80 border-teal-200/90 text-[#0D9488]',
        pillClasses: 'bg-teal-50 text-[#0D9488] border-teal-200/80',
        dotClass: 'bg-[#0D9488]',
      };
    }
    if (units >= 2) {
      return {
        label: 'Low',
        cellClasses: 'bg-amber-50/80 border-amber-200/90 text-[#D97706]',
        pillClasses: 'bg-amber-50 text-[#D97706] border-amber-200/80',
        dotClass: 'bg-[#D97706]',
      };
    }
    return {
      label: 'Critical',
      cellClasses: 'bg-rose-50/90 border-rose-200/90 text-[#E11D48]',
      pillClasses: 'bg-rose-50 text-[#E11D48] border-rose-200/80',
      dotClass: 'bg-[#E11D48]',
    };
  }

  function renderBankCard(bank) {
    const criticalCount = BLOOD_GROUPS.filter((g) => (bank.inventory[g] ?? 0) <= 1).length;

    const cellsHtml = BLOOD_GROUPS.map((group) => {
      const units = Number(bank.inventory[group] ?? 0);
      const status = getStockStatus(units);
      return `
        <div class="rounded-xl border p-3 flex flex-col justify-between transition-colors ${status.cellClasses}">
          <div class="flex items-center justify-between gap-1">
            <span class="text-sm font-extrabold tracking-tight text-[#0F172A]">${group}</span>
            <span class="w-2 h-2 rounded-full ${status.dotClass}"></span>
          </div>
          <div class="mt-2 flex items-baseline justify-between gap-1">
            <span class="text-xl font-extrabold tracking-tight leading-none">${units}</span>
            <span class="text-[10px] font-bold uppercase tracking-wider">${status.label}</span>
          </div>
        </div>
      `;
    }).join('');

    const criticalBadge =
      criticalCount > 0
        ? `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#E11D48] border border-rose-200/80 shrink-0">
            <span class="w-1.5 h-1.5 rounded-full bg-[#E11D48]"></span>
            ${criticalCount} Critical
          </span>
        `
        : `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-[#0D9488] border border-teal-200/80 shrink-0">
            <span class="w-1.5 h-1.5 rounded-full bg-[#0D9488]"></span>
            All Stable
          </span>
        `;

    return `
      <article class="saas-card rounded-3xl p-6 flex flex-col justify-between gap-5">
        <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div class="min-w-0">
            <h2 class="text-lg font-extrabold tracking-tight text-[#0F172A] leading-snug">
              ${bank.name}
            </h2>
            <p class="text-xs text-slate-500 mt-1 flex items-start gap-1.5">
              <svg class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                <circle cx="12" cy="10" r="3"></circle>
              </svg>
              <span>${bank.address}</span>
            </p>
          </div>
          ${criticalBadge}
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          ${cellsHtml}
        </div>

        <div class="pt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <a
            href="tel:${bank.contact.replace(/\s+/g, '')}"
            class="inline-flex items-center gap-1.5 font-semibold text-[#0F172A] hover:text-[#E11D48] transition"
          >
            <svg class="w-3.5 h-3.5 text-[#0D9488]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
            </svg>
            ${bank.contact}
          </a>
          <span class="text-slate-500 font-medium">
            Updated: <strong class="text-slate-700">${bank.lastUpdated}</strong>
          </span>
        </div>
      </article>
    `;
  }

  function renderLiveGrid() {
    const grid = document.getElementById('blood-banks-grid');
    if (!grid) return;
    grid.innerHTML = banks.map(renderBankCard).join('');
  }

  function renderAdminConsole() {
    const loginPanel = document.getElementById('admin-login-panel');
    const consolePanel = document.getElementById('admin-console-panel');
    if (!loginPanel || !consolePanel) return;

    if (!authSession.authenticated) {
      loginPanel.classList.remove('hidden');
      consolePanel.classList.add('hidden');
      const stepperGrid = document.getElementById('admin-stepper-grid');
      if (stepperGrid) stepperGrid.innerHTML = '';
      return;
    }

    loginPanel.classList.add('hidden');
    consolePanel.classList.remove('hidden');

    const activeBank = banks.find((b) => b.id === authSession.hospitalId);
    if (!activeBank) return;

    const hospitalTitleEl = document.getElementById('admin-scoped-hospital');
    const staffEmailEl = document.getElementById('admin-staff-email');
    const updatedEl = document.getElementById('admin-last-updated');
    const metaEl = document.getElementById('admin-bank-meta');
    const stepperGrid = document.getElementById('admin-stepper-grid');

    if (hospitalTitleEl) hospitalTitleEl.textContent = activeBank.name;
    if (staffEmailEl) staffEmailEl.textContent = authSession.email || '';
    if (updatedEl) updatedEl.textContent = activeBank.lastUpdated;
    if (metaEl) metaEl.textContent = `${activeBank.address} • ${activeBank.contact}`;
    if (!stepperGrid) return;

    stepperGrid.innerHTML = BLOOD_GROUPS.map((group) => {
      const units = Number(activeBank.inventory[group] ?? 0);
      const status = getStockStatus(units);
      const isZero = units <= 0;

      return `
        <div class="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-center text-sm font-extrabold text-[#0F172A] shrink-0">
              ${group}
            </div>
            <div>
              <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Units</p>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border mt-0.5 ${status.pillClasses}">
                ${status.label}
              </span>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-admin-step="-1"
              data-blood-group="${group}"
              ${isZero ? 'disabled' : ''}
              class="w-9 h-9 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-100 text-[#0F172A] font-bold text-base flex items-center justify-center transition ${
                isZero ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
              }"
              aria-label="Decrease ${group} units"
            >
              −
            </button>
            <span class="w-9 text-center text-lg font-extrabold tracking-tight text-[#0F172A]">
              ${units}
            </span>
            <button
              type="button"
              data-admin-step="1"
              data-blood-group="${group}"
              class="w-9 h-9 rounded-xl border border-[#E2E8F0] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-[#E11D48] text-[#0F172A] font-bold text-base flex items-center justify-center transition cursor-pointer"
              aria-label="Increase ${group} units"
            >
              +
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function handleStepClick(event) {
    const btn = event.target.closest('[data-admin-step]');
    if (!btn || !authSession.authenticated) return;

    const delta = Number(btn.getAttribute('data-admin-step'));
    const bloodGroup = btn.getAttribute('data-blood-group');
    if (!bloodGroup || !Number.isFinite(delta)) return;

    try {
      const updatedBank = await window.BDC.api.updateBloodBankUnit(
        authSession.hospitalId,
        bloodGroup,
        delta
      );

      const idx = banks.findIndex((b) => b.id === updatedBank.id);
      if (idx !== -1) {
        banks[idx] = updatedBank;
      }

      renderAdminConsole();
      renderLiveGrid();
    } catch (err) {
      window.BDC.sos.showToast(err.message || 'Unable to update stock', 'error');
      if (err.message?.toLowerCase().includes('authentication')) {
        authSession = { authenticated: false };
        renderAdminConsole();
      }
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    const form = document.getElementById('admin-login-form') || event.currentTarget;
    const errorEl = document.getElementById('admin-login-error');
    if (errorEl) errorEl.classList.add('hidden');

    const email = String(document.getElementById('admin-email')?.value || '').trim();
    const password = String(document.getElementById('admin-password')?.value || '');

    try {
      authSession = await window.BDC.api.adminLogin(email, password);
      if (form) form.reset();
      renderAdminConsole();
      window.BDC.sos.showToast(`Signed in to ${authSession.hospitalName}`, 'success');
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.message || 'Login failed';
        errorEl.classList.remove('hidden');
      }
    }
  }

  async function handleLogout() {
    await window.BDC.api.adminLogout();
    authSession = { authenticated: false };
    renderAdminConsole();
    window.BDC.sos.showToast('Signed out of Hospital Admin console', 'success');
  }

  function bindEvents() {
    document.getElementById('admin-login-form')?.addEventListener('submit', handleLoginSubmit);
    document.getElementById('admin-logout-btn')?.addEventListener('click', handleLogout);
    document.getElementById('admin-stepper-grid')?.addEventListener('click', handleStepClick);
  }

  async function init() {
    const [banksData, sessionData] = await Promise.all([
      window.BDC.api.getBloodBanks(),
      window.BDC.api.getAdminSession(),
    ]);
    banks = banksData;
    authSession = sessionData;

    bindEvents();
    renderLiveGrid();
    renderAdminConsole();
  }

  return { init };
})();
