/**
 * Blood Donate Connect — Donor Directory & Smart Blood Compatibility Engine
 */
window.BDC = window.BDC || {};

window.BDC.donors = (() => {
  const COOLDOWN_DAYS = 90;
  const MS_PER_DAY = 1000 * 60 * 60 * 24;

  /**
   * Exact Red Blood Cell (RBC) Recipient -> Compatible Donor Blood Groups.
   * Key: Recipient blood group. Value: Array of compatible donor blood groups.
   */
  const RBC_COMPATIBILITY = {
    'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
    'AB-': ['AB-', 'A-', 'B-', 'O-'],
    'A+': ['A+', 'A-', 'O+', 'O-'],
    'A-': ['A-', 'O-'],
    'B+': ['B+', 'B-', 'O+', 'O-'],
    'B-': ['B-', 'O-'],
    'O+': ['O+', 'O-'],
    'O-': ['O-'],
  };

  let allDonors = [];
  const state = {
    recipientGroup: 'ALL',
    includeCompatible: true,
    locality: 'ALL',
    status: 'all', // 'all' | 'eligible'
  };

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  function parseLocalMidnight(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function evaluateEligibility(lastDonationDate) {
    if (!lastDonationDate) {
      return {
        eligible: true,
        daysElapsed: null,
        daysLeft: 0,
        badgeText: 'Eligible Now',
        metaText: 'First-time donor',
      };
    }

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const lastMidnight = parseLocalMidnight(lastDonationDate);
    const daysElapsed = Math.max(0, Math.floor((todayMidnight - lastMidnight) / MS_PER_DAY));

    if (daysElapsed >= COOLDOWN_DAYS) {
      return {
        eligible: true,
        daysElapsed,
        daysLeft: 0,
        badgeText: 'Eligible Now',
        metaText: `Last donated ${daysElapsed} days ago`,
      };
    }

    const daysLeft = COOLDOWN_DAYS - daysElapsed;
    return {
      eligible: false,
      daysElapsed,
      daysLeft,
      badgeText: `Cooldown: ${daysLeft} days left`,
      metaText: `Last donated ${daysElapsed} days ago`,
    };
  }

  function getMatchType(donorGroup) {
    if (state.recipientGroup === 'ALL') return 'none';
    if (donorGroup === state.recipientGroup) return 'exact';
    if (
      state.includeCompatible &&
      RBC_COMPATIBILITY[state.recipientGroup]?.includes(donorGroup)
    ) {
      return 'compatible';
    }
    return null;
  }

  function getFilteredDonors() {
    return allDonors
      .map((donor) => {
        const matchType = getMatchType(donor.bloodGroup);
        if (matchType === null) return null;

        if (state.locality !== 'ALL' && donor.locality !== state.locality) {
          return null;
        }

        const eligibility = evaluateEligibility(donor.lastDonationDate);
        if (state.status === 'eligible' && !eligibility.eligible) {
          return null;
        }

        return { ...donor, matchType, eligibility };
      })
      .filter(Boolean)
      .sort((a, b) => {
        // Prioritize Exact Match -> Compatible Match, then Eligible -> Cooldown
        const matchRank = { exact: 0, compatible: 1, none: 2 };
        if (matchRank[a.matchType] !== matchRank[b.matchType]) {
          return matchRank[a.matchType] - matchRank[b.matchType];
        }
        if (a.eligibility.eligible !== b.eligibility.eligible) {
          return a.eligibility.eligible ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }

  function renderMatchBadge(matchType) {
    if (matchType === 'exact') {
      return `
        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-[#E11D48] border border-rose-200/80">
          Exact Match
        </span>
      `;
    }
    if (matchType === 'compatible') {
      return `
        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-[#0D9488] border border-teal-200/80">
          Compatible Match
        </span>
      `;
    }
    return '';
  }

  function renderDonorCard(donor) {
    const { eligibility, matchType } = donor;
    const initials = getInitials(donor.name);
    const isEligible = eligibility.eligible;

    const verifiedIcon = donor.verified
      ? `
        <span class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-teal-50 text-[#0D9488]" title="Verified Donor">
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path fill-rule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm4.28 7.47a.75.75 0 0 0-1.06-1.06l-4.47 4.47-1.97-1.97a.75.75 0 1 0-1.06 1.06l2.5 2.5a.75.75 0 0 0 1.06 0l5-5z" clip-rule="evenodd" />
          </svg>
        </span>
      `
      : '';

    const eligibilityBadge = isEligible
      ? `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-[#0D9488] border border-teal-200/80">
          <span class="w-1.5 h-1.5 rounded-full bg-[#0D9488]"></span>
          ${eligibility.badgeText}
        </span>
      `
      : `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-[#D97706] border border-amber-200/80">
          <span class="w-1.5 h-1.5 rounded-full bg-[#D97706]"></span>
          ${eligibility.badgeText}
        </span>
      `;

    const requestBtn = isEligible
      ? `
        <button
          type="button"
          data-action="request-blood"
          data-donor-id="${donor.id}"
          class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#E11D48] hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
        >
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>
          </svg>
          Request Blood
        </button>
      `
      : `
        <button
          type="button"
          disabled
          title="Donor is in 90-day recovery cooldown"
          class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 text-slate-400 border border-slate-200 text-xs font-semibold cursor-not-allowed"
        >
          Request Blood
        </button>
      `;

    const callAction = isEligible
      ? `
        <button
          type="button"
          data-action="reveal-contact"
          data-donor-id="${donor.id}"
          class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold transition cursor-pointer"
          title="Reveal donor phone number"
        >
          <svg class="w-3.5 h-3.5 text-[#0D9488]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
          </svg>
          Call
        </button>
      `
      : `
        <button
          type="button"
          disabled
          class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-50 text-slate-300 border border-slate-200 text-xs font-semibold cursor-not-allowed"
          aria-disabled="true"
        >
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
          </svg>
          Call
        </button>
      `;

    return `
      <article class="saas-card rounded-2xl p-5 flex flex-col justify-between gap-4">
        <!-- Top Row: Avatar + Name + Blood Group Squircle -->
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-full bg-slate-100 border border-[#E2E8F0] flex items-center justify-center text-sm font-bold text-[#0F172A] shrink-0">
              ${initials}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <h3 class="text-sm font-bold text-[#0F172A] truncate">${donor.name}</h3>
                ${verifiedIcon}
              </div>
              <p class="flex items-center gap-1 text-xs text-slate-500 mt-0.5 truncate">
                <svg class="w-3.5 h-3.5 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                  <circle cx="12" cy="10" r="3"></circle>
                </svg>
                ${donor.locality}
              </p>
            </div>
          </div>

          <!-- Blood Group Squircle Badge -->
          <div class="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200/80 flex flex-col items-center justify-center shrink-0">
            <span class="text-sm font-extrabold tracking-tight text-[#E11D48] leading-none">${donor.bloodGroup}</span>
            <span class="text-[9px] font-semibold uppercase tracking-wider text-rose-400 mt-0.5">RBC</span>
          </div>
        </div>

        <!-- Middle Row: Eligibility & Compatibility Badges -->
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-1.5">
            ${eligibilityBadge}
            ${renderMatchBadge(matchType)}
          </div>
          <p class="text-[11px] font-medium text-slate-400">
            ${eligibility.metaText} &bull; <span data-phone-display="${donor.id}">${donor.maskedPhone || '98XXXXXX00'}</span>
          </p>
        </div>

        <!-- Bottom Row: Contact Actions -->
        <div class="flex items-center gap-2 pt-2 border-t border-slate-100">
          ${requestBtn}
          ${callAction}
        </div>
      </article>
    `;
  }

  function render() {
    const grid = document.getElementById('donor-grid');
    const countEl = document.getElementById('donor-results-count');
    const compatHintEl = document.getElementById('compatibility-hint');
    if (!grid) return;

    const filtered = getFilteredDonors();

    if (countEl) {
      countEl.textContent = `Showing ${filtered.length} of ${allDonors.length} donors`;
    }

    if (compatHintEl) {
      if (state.recipientGroup === 'ALL') {
        compatHintEl.textContent = 'Select a recipient blood group to run RBC compatibility matching.';
      } else if (state.includeCompatible) {
        const compatibleList = RBC_COMPATIBILITY[state.recipientGroup]?.join(', ') || state.recipientGroup;
        compatHintEl.textContent = `Recipient ${state.recipientGroup} can receive RBCs from: ${compatibleList}`;
      } else {
        compatHintEl.textContent = `Exact match only: showing ${state.recipientGroup} donors`;
      }
    }

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full saas-card rounded-2xl p-10 text-center">
          <p class="text-base font-bold text-[#0F172A]">No matching donors found</p>
          <p class="text-sm text-slate-500 mt-1 mb-4">
            Try enabling compatible donors, switching locality, or viewing all donation statuses.
          </p>
          <button
            id="empty-reset-filters"
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      `;
      document.getElementById('empty-reset-filters')?.addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = filtered.map(renderDonorCard).join('');
  }

  function resetFilters() {
    state.recipientGroup = 'ALL';
    state.includeCompatible = true;
    state.locality = 'ALL';
    state.status = 'all';

    const bloodSelect = document.getElementById('filter-blood-group');
    const compatToggle = document.getElementById('filter-compatible-toggle');
    const localitySelect = document.getElementById('filter-locality');
    const statusButtons = document.querySelectorAll('[data-status-filter]');

    if (bloodSelect) bloodSelect.value = 'ALL';
    if (compatToggle) compatToggle.checked = true;
    if (localitySelect) localitySelect.value = 'ALL';

    statusButtons.forEach((btn) => {
      const isAll = btn.getAttribute('data-status-filter') === 'all';
      btn.classList.toggle('bg-white', isAll);
      btn.classList.toggle('text-[#0F172A]', isAll);
      btn.classList.toggle('shadow-xs', isAll);
      btn.classList.toggle('text-slate-600', !isAll);
    });

    render();
  }

  let selectedRequestDonor = null;

  function openRequestModal(donor) {
    selectedRequestDonor = donor;
    const modal = document.getElementById('request-blood-modal');
    const form = document.getElementById('request-blood-form');
    const dispatchPanel = document.getElementById('req-dispatch-panel');
    const donorNameEl = document.getElementById('req-donor-name');
    const bloodSelect = document.getElementById('req-blood-group');

    if (!modal) return;
    if (donorNameEl) donorNameEl.textContent = donor.name;
    if (bloodSelect) bloodSelect.value = donor.bloodGroup;
    form?.classList.remove('hidden');
    dispatchPanel?.classList.add('hidden');
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('overflow-hidden');
  }

  function closeRequestModal() {
    const modal = document.getElementById('request-blood-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('overflow-hidden');
    selectedRequestDonor = null;
  }

  async function handleRequestSubmit(event) {
    event.preventDefault();
    if (!selectedRequestDonor) return;

    const form = event.currentTarget;
    const patientName = String(document.getElementById('req-patient-name')?.value || '').trim();
    const bloodGroup = String(document.getElementById('req-blood-group')?.value || selectedRequestDonor.bloodGroup);
    const units = Math.min(6, Math.max(1, Number(document.getElementById('req-units')?.value || 1)));
    const hospital = String(document.getElementById('req-hospital')?.value || '').trim();
    const urgency = String(document.getElementById('req-urgency')?.value || 'Critical - Within 2 Hours');
    const contact = String(document.getElementById('req-contact')?.value || '').trim();

    if (!patientName || !hospital || !contact) {
      window.BDC.sos.showToast('Please fill in Patient Name, Hospital, and Requester Contact.', 'error');
      return;
    }

    try {
      const [savedSos, donorContact] = await Promise.all([
        window.BDC.api.broadcastSos({
          patientName,
          bloodGroup,
          units,
          hospital,
          urgency,
          contact,
        }),
        window.BDC.api.getDonorContact(selectedRequestDonor.id),
      ]);

      // Update live ticker with the saved emergency request
      const tickerEl = document.getElementById('sos-ticker-message');
      if (tickerEl && savedSos?.message) {
        tickerEl.textContent = savedSos.message;
      }

      const donorPhone = donorContact.rawDigits10 || String(donorContact.phone || '').replace(/\D/g, '').slice(-10);
      const urgencyLabel = urgency.startsWith('Critical') ? 'CRITICAL' : 'URGENT';
      const formattedMessage = [
        `Hi ${selectedRequestDonor.name},`,
        `*${urgencyLabel} BLOOD REQUEST — Blood Donate Connect*`,
        `Patient: ${patientName}`,
        `Blood Group Needed: ${bloodGroup}`,
        `Units: ${units}`,
        `Hospital: ${hospital}`,
        `Requester Contact: ${contact}`,
        'Please let us know if you can donate immediately.',
      ].join('\n');

      const encodedMessage = encodeURIComponent(formattedMessage);
      const waHref = `https://wa.me/91${donorPhone}?text=${encodedMessage}`;
      const smsHref = `sms:+91${donorPhone}?body=${encodedMessage}`;

      const waLink = document.getElementById('req-whatsapp-link');
      const smsLink = document.getElementById('req-sms-link');
      if (waLink) waLink.href = waHref;
      if (smsLink) smsLink.href = smsHref;

      form.classList.add('hidden');
      document.getElementById('req-dispatch-panel')?.classList.remove('hidden');
      form.reset();

      window.BDC.sos.showToast('Request saved to Firestore! Choose WhatsApp or SMS to notify the donor.', 'sos');
    } catch (err) {
      window.BDC.sos.showToast(err.message || 'Unable to save blood request', 'error');
    }
  }

  function bindEvents() {
    document.getElementById('filter-blood-group')?.addEventListener('change', (e) => {
      state.recipientGroup = e.target.value;
      render();
    });

    document.getElementById('filter-compatible-toggle')?.addEventListener('change', (e) => {
      state.includeCompatible = e.target.checked;
      render();
    });

    document.getElementById('filter-locality')?.addEventListener('change', (e) => {
      state.locality = e.target.value;
      render();
    });

    document.querySelectorAll('[data-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.status = btn.getAttribute('data-status-filter') || 'all';
        document.querySelectorAll('[data-status-filter]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('bg-white', active);
          b.classList.toggle('text-[#0F172A]', active);
          b.classList.toggle('shadow-xs', active);
          b.classList.toggle('text-slate-600', !active);
        });
        render();
      });
    });

    document.getElementById('reset-filters-btn')?.addEventListener('click', resetFilters);

    document.getElementById('req-modal-close')?.addEventListener('click', closeRequestModal);
    document.getElementById('req-modal-cancel')?.addEventListener('click', closeRequestModal);
    document.getElementById('req-modal-backdrop')?.addEventListener('click', closeRequestModal);
    document.getElementById('req-dispatch-done')?.addEventListener('click', closeRequestModal);
    document.getElementById('request-blood-form')?.addEventListener('submit', handleRequestSubmit);

    document.getElementById('donor-grid')?.addEventListener('click', async (e) => {
      const reqBtn = e.target.closest('[data-action="request-blood"]');
      if (reqBtn) {
        const donorId = reqBtn.getAttribute('data-donor-id');
        const donor = allDonors.find((d) => d.id === donorId);
        if (donor) {
          openRequestModal(donor);
        }
        return;
      }

      const revealBtn = e.target.closest('[data-action="reveal-contact"]');
      if (revealBtn) {
        const donorId = revealBtn.getAttribute('data-donor-id');
        try {
          const contact = await window.BDC.api.getDonorContact(donorId);
          const phoneSpan = document.querySelector(`[data-phone-display="${donorId}"]`);
          if (phoneSpan) phoneSpan.textContent = contact.phone;

          const callLink = document.createElement('a');
          callLink.href = contact.telUri;
          callLink.className =
            'inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#0D9488] border border-teal-200 text-xs font-bold transition';
          callLink.textContent = contact.phone;
          revealBtn.replaceWith(callLink);
        } catch (err) {
          window.BDC.sos.showToast(err.message || 'Unable to reveal contact', 'error');
        }
      }
    });
  }

  function addDonor(newDonor) {
    allDonors.unshift(newDonor);
    render();
  }

  async function init() {
    allDonors = await window.BDC.api.getDonors();
    bindEvents();
    render();
  }

  return {
    init,
    addDonor,
    RBC_COMPATIBILITY,
    evaluateEligibility,
  };
})();
