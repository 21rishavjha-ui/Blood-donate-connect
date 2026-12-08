/**
 * Blood Donate Connect — SOS Ticker, Active Alert Banner & WhatsApp Alert Generator
 */
window.BDC = window.BDC || {};

window.BDC.sos = (() => {
  let currentAlert = null;

  function showToast(message, variant = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const palette =
      variant === 'error'
        ? 'bg-slate-900 text-white border-rose-500/40'
        : variant === 'sos'
          ? 'bg-rose-600 text-white border-rose-400/50'
          : 'bg-slate-900 text-white border-teal-500/40';

    const dotColor =
      variant === 'error'
        ? 'bg-rose-500'
        : variant === 'sos'
          ? 'bg-white'
          : 'bg-teal-400';

    const toast = document.createElement('div');
    toast.className = `toast-enter flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium ${palette}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
      <span class="w-2 h-2 rounded-full ${dotColor} shrink-0"></span>
      <span>${message}</span>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 200ms ease';
      setTimeout(() => toast.remove(), 220);
    }, 3400);
  }

  function renderTicker(alertData) {
    currentAlert = alertData;
    const tickerText = document.getElementById('sos-ticker-message');
    if (tickerText && alertData?.message) {
      tickerText.textContent = alertData.message;
      tickerText.title = alertData.message;
    }
  }

  function buildWhatsAppText(alertData) {
    if (!alertData) return '';
    const appLink = window.location.href.split('#')[0] + '#find-donors';
    const unitsLabel = Number(alertData.units) === 1 ? '1 Unit' : `${alertData.units} Units`;
    return [
      '*BLOOD DONATE CONNECT — EMERGENCY SOS*',
      `Urgency: *${alertData.urgency || 'Urgent - Today'}*`,
      `Patient: ${alertData.patientName || 'Emergency Case'}`,
      `Blood Group Required: *${alertData.bloodGroup}*`,
      `Units Needed: *${unitsLabel}*`,
      `Hospital: ${alertData.hospital}`,
      `Attendant Contact: ${alertData.contact}`,
      `Respond / Verify Eligibility: ${appLink}`,
    ].join('\n');
  }

  async function copyWhatsAppAlert() {
    const text = buildWhatsAppText(currentAlert);
    if (!text) return;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      showToast('Copied to Clipboard — Ready to Paste in WhatsApp', 'success');
    } catch {
      showToast('Could not copy automatically — please copy the alert text manually', 'error');
    }
  }

  function renderActiveAlertBanner(alertData) {
    const banner = document.getElementById('active-sos-banner');
    if (!banner || !alertData) return;

    const isCritical = String(alertData.urgency || '').startsWith('Critical');
    const unitsLabel = Number(alertData.units) === 1 ? '1 Unit' : `${alertData.units} Units`;

    banner.className =
      'mb-6 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-xs';
    banner.innerHTML = `
      <div class="flex items-start gap-3.5 min-w-0">
        <span class="w-10 h-10 rounded-xl bg-[#E11D48] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
        </span>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2 mb-1">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#E11D48] text-white">
              ${isCritical ? 'Critical — Within 2 Hours' : 'Urgent — Today'}
            </span>
            <span class="text-xs font-bold text-[#0F172A]">
              ${alertData.bloodGroup} &bull; ${unitsLabel}
            </span>
          </div>
          <p class="text-sm font-bold text-[#0F172A]">
            Patient: ${alertData.patientName} &mdash; ${alertData.hospital}
          </p>
          <p class="text-xs text-slate-600 mt-0.5">
            Attendant Contact: <a href="tel:${alertData.contact.replace(/\s+/g, '')}" class="font-semibold text-[#0F172A] underline">${alertData.contact}</a>
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          id="banner-whatsapp-btn"
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-rose-200 text-xs font-semibold transition cursor-pointer"
        >
          Share on WhatsApp
        </button>
        <button
          id="dismiss-sos-banner-btn"
          type="button"
          class="p-2 rounded-xl text-rose-500 hover:bg-rose-100 transition cursor-pointer"
          aria-label="Dismiss active SOS banner"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    `;

    document.getElementById('banner-whatsapp-btn')?.addEventListener('click', copyWhatsAppAlert);
    document.getElementById('dismiss-sos-banner-btn')?.addEventListener('click', () => {
      banner.classList.add('hidden');
    });
  }

  function resetModalView() {
    document.getElementById('sos-broadcast-form')?.classList.remove('hidden');
    document.getElementById('sos-confirmation-panel')?.classList.add('hidden');
  }

  function openModal() {
    const modal = document.getElementById('sos-modal');
    if (!modal) return;
    resetModalView();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('overflow-hidden');
  }

  function closeModal() {
    const modal = document.getElementById('sos-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('overflow-hidden');
  }

  async function handleBroadcastSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    const units = Math.min(6, Math.max(1, Number(formData.get('units') || 1)));
    const payload = {
      patientName: String(formData.get('patientName') || '').trim(),
      bloodGroup: String(formData.get('bloodGroup') || 'O-').trim(),
      units,
      hospital: String(formData.get('hospital') || '').trim(),
      urgency: String(formData.get('urgency') || 'Critical - Within 2 Hours').trim(),
      contact: String(formData.get('contact') || '').trim(),
    };

    if (!payload.patientName || !payload.hospital || !payload.contact) {
      showToast('Please fill in Patient Name, Hospital, and Attendant Contact', 'error');
      return;
    }

    try {
      const updated = await window.BDC.api.broadcastSos(payload);
      renderTicker(updated);
      renderActiveAlertBanner(updated);

      const previewEl = document.getElementById('sos-whatsapp-preview');
      if (previewEl) {
        previewEl.textContent = buildWhatsAppText(updated);
      }

      form.classList.add('hidden');
      document.getElementById('sos-confirmation-panel')?.classList.remove('hidden');
      form.reset();

      showToast(`Live SOS broadcasted for ${updated.bloodGroup} at ${updated.hospital}`, 'sos');
    } catch (err) {
      showToast(err.message || 'Unable to broadcast SOS alert', 'error');
    }
  }

  async function init() {
    try {
      const activeSos = await window.BDC.api.getActiveSos();
      renderTicker(activeSos);
    } catch (err) {
      console.info('No active SOS request right now.');
    }

    document.getElementById('copy-whatsapp-btn')?.addEventListener('click', copyWhatsAppAlert);
    document.getElementById('ticker-broadcast-btn')?.addEventListener('click', openModal);
    document.getElementById('nav-sos-btn')?.addEventListener('click', openModal);
    document.getElementById('sos-modal-close')?.addEventListener('click', closeModal);
    document.getElementById('sos-modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('sos-modal-backdrop')?.addEventListener('click', closeModal);
    document.getElementById('sos-broadcast-form')?.addEventListener('submit', handleBroadcastSubmit);
    document.getElementById('sos-confirm-copy-btn')?.addEventListener('click', async () => {
      await copyWhatsAppAlert();
      closeModal();
    });
    document.getElementById('sos-confirm-done-btn')?.addEventListener('click', closeModal);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  return {
    init,
    openModal,
    closeModal,
    showToast,
  };
})();
