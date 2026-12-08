/**
 * Blood Donate Connect — Application Bootstrapper
 */
window.BDC = window.BDC || {};

window.BDC.app = (() => {
  function formatNumber(num) {
    return new Intl.NumberFormat('en-IN').format(num);
  }

  async function hydrateKpis() {
    try {
      const kpis = await window.BDC.api.getKpis();

      const activeEl = document.getElementById('kpi-active-donors');
      const eligibleEl = document.getElementById('kpi-eligible-today');
      const banksEl = document.getElementById('kpi-partner-banks');
      const responseEl = document.getElementById('kpi-avg-response');

      if (activeEl) activeEl.textContent = formatNumber(kpis.activeDonors);
      if (eligibleEl) eligibleEl.textContent = formatNumber(kpis.eligibleToday);
      if (banksEl) banksEl.textContent = formatNumber(kpis.partnerBloodBanks);
      if (responseEl) responseEl.textContent = kpis.avgResponseTime;
    } catch (err) {
      console.error('Failed to hydrate KPI metrics:', err);
    }
  }

  async function init() {
    window.BDC.router.init();
    await Promise.allSettled([
      window.BDC.sos.init(),
      hydrateKpis(),
      window.BDC.donors.init(),
      window.BDC.bloodBanks.init(),
    ]);
    window.BDC.registration?.init();
  }

  document.addEventListener('DOMContentLoaded', init);

  return { init, hydrateKpis };
})();
