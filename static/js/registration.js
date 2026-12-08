/**
 * Blood Donate Connect — Donor Registration, Email OTP & Eligibility Calculator
 */
window.BDC = window.BDC || {};

window.BDC.registration = (() => {
  const COOLDOWN_DAYS = 90;
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let emailVerified = false;
  let verifiedEmail = '';

  function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatEligibleDate(lastDonationStr) {
    const [y, m, d] = lastDonationStr.split('-').map(Number);
    const eligibleDate = new Date(y, m - 1, d + COOLDOWN_DAYS);
    return eligibleDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function extractIndianDigits10(rawPhone) {
    let digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return /^[6-9]\d{9}$/.test(digits) ? digits : null;
  }

  function showFormError(message) {
    const errorBox = document.getElementById('reg-form-error');
    if (!errorBox) return;
    if (!message) {
      errorBox.classList.add('hidden');
      errorBox.textContent = '';
      return;
    }
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function setSubmitEnabled(enabled) {
    const submitBtn = document.getElementById('reg-submit-btn');
    if (!submitBtn) return;
    submitBtn.disabled = !enabled;
    submitBtn.classList.toggle('opacity-50', !enabled);
    submitBtn.classList.toggle('cursor-not-allowed', !enabled);
    submitBtn.classList.toggle('cursor-pointer', enabled);
  }

  function resetOtpState() {
    emailVerified = false;
    verifiedEmail = '';
    document.getElementById('reg-otp-row')?.classList.add('hidden');
    document.getElementById('reg-email-verified-badge')?.classList.add('hidden');
    const otpInput = document.getElementById('reg-otp-input');
    if (otpInput) otpInput.value = '';
    setSubmitEnabled(false);
  }

  function renderPreviewBanner(state, message) {
    const banner = document.getElementById('reg-eligibility-banner');
    if (!banner) return;

    if (state === 'hidden') {
      banner.className = 'hidden rounded-2xl border p-4 text-sm font-medium';
      banner.innerHTML = '';
      return;
    }

    if (state === 'eligible') {
      banner.className =
        'rounded-2xl border border-teal-200 bg-teal-50/90 text-[#0D9488] p-4 flex items-start gap-3 text-sm font-semibold';
      banner.innerHTML = `
        <svg class="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
          <polyline points="22 4 12 14.01 9 11.01"></polyline>
        </svg>
        <span>${message}</span>
      `;
      return;
    }

    if (state === 'cooldown') {
      banner.className =
        'rounded-2xl border border-amber-200 bg-amber-50/90 text-[#D97706] p-4 flex items-start gap-3 text-sm font-semibold';
      banner.innerHTML = `
        <svg class="w-5 h-5 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <span>${message}</span>
      `;
      return;
    }

    banner.className =
      'rounded-2xl border border-rose-200 bg-rose-50/90 text-[#E11D48] p-4 flex items-start gap-3 text-sm font-semibold';
    banner.innerHTML = `<span>${message}</span>`;
  }

  function updateEligibilityPreview() {
    const firstTime = document.getElementById('reg-first-time')?.checked;
    const dateInput = document.getElementById('reg-last-donation');
    const dateVal = dateInput?.value || '';

    if (firstTime) {
      renderPreviewBanner('eligible', 'You are eligible to donate immediately!');
      return true;
    }

    if (!dateVal) {
      renderPreviewBanner('hidden', '');
      return false;
    }

    const todayIso = getTodayIso();
    if (dateVal > todayIso) {
      renderPreviewBanner('error', 'Last donation date cannot be in the future.');
      return false;
    }

    const result = window.BDC.donors.evaluateEligibility(dateVal);
    if (result.eligible) {
      renderPreviewBanner('eligible', 'You are eligible to donate immediately!');
      return true;
    }

    const eligibleOn = formatEligibleDate(dateVal);
    renderPreviewBanner(
      'cooldown',
      `You are currently in the 90-day recovery window. You will be eligible in ${result.daysLeft} days (${eligibleOn}), and we will list you as available on that date.`
    );
    return false;
  }

  function handleFirstTimeToggle() {
    const firstTime = document.getElementById('reg-first-time')?.checked;
    const dateInput = document.getElementById('reg-last-donation');
    if (!dateInput) return;

    dateInput.disabled = Boolean(firstTime);
    dateInput.classList.toggle('opacity-50', Boolean(firstTime));
    dateInput.classList.toggle('cursor-not-allowed', Boolean(firstTime));
    if (firstTime) {
      dateInput.value = '';
    }

    updateEligibilityPreview();
  }

  async function handleSendOtp() {
    showFormError('');
    const emailInput = document.getElementById('reg-email');
    const sendBtn = document.getElementById('reg-send-otp-btn');
    const email = String(emailInput?.value || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      showFormError('Please enter a valid email address before requesting an OTP.');
      return;
    }

    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending...';
    }

    try {
      const res = await window.BDC.api.sendEmailOtp(email);
      document.getElementById('reg-otp-row')?.classList.remove('hidden');
      document.getElementById('reg-otp-input')?.focus();
      window.BDC.sos.showToast(res.message || `OTP sent to ${email}`, 'success');
    } catch (err) {
      showFormError(err.message || 'Failed to send OTP email.');
    } finally {
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Resend OTP';
      }
    }
  }

  async function handleVerifyOtp() {
    showFormError('');
    const emailInput = document.getElementById('reg-email');
    const otpInput = document.getElementById('reg-otp-input');
    const verifyBtn = document.getElementById('reg-verify-otp-btn');

    const email = String(emailInput?.value || '').trim().toLowerCase();
    const otpCode = String(otpInput?.value || '').trim();

    if (!EMAIL_REGEX.test(email)) {
      showFormError('Please enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(otpCode)) {
      showFormError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    if (verifyBtn) {
      verifyBtn.disabled = true;
      verifyBtn.textContent = 'Verifying...';
    }

    try {
      const res = await window.BDC.api.verifyEmailOtp(email, otpCode);
      if (res.verified) {
        emailVerified = true;
        verifiedEmail = email;
        document.getElementById('reg-otp-row')?.classList.add('hidden');
        document.getElementById('reg-email-verified-badge')?.classList.remove('hidden');
        setSubmitEnabled(true);
        window.BDC.sos.showToast('Email verified via OTP!', 'success');
      }
    } catch (err) {
      showFormError(err.message || 'Invalid or expired OTP code.');
    } finally {
      if (verifyBtn) {
        verifyBtn.disabled = false;
        verifyBtn.textContent = 'Verify OTP';
      }
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    showFormError('');

    const form = event.currentTarget;
    const name = String(document.getElementById('reg-full-name')?.value || '').trim();
    const ageRaw = Number(document.getElementById('reg-age')?.value);
    const bloodGroup = String(document.getElementById('reg-blood-group')?.value || '');
    const phone = String(document.getElementById('reg-phone')?.value || '').trim();
    const email = String(document.getElementById('reg-email')?.value || '').trim().toLowerCase();
    const locality = String(document.getElementById('reg-locality')?.value || '');
    const firstTime = Boolean(document.getElementById('reg-first-time')?.checked);
    const lastDonationDate = String(document.getElementById('reg-last-donation')?.value || '');

    if (name.length < 2) {
      showFormError('Please enter your full name (at least 2 characters).');
      return;
    }

    if (!Number.isFinite(ageRaw) || ageRaw < 18 || ageRaw > 65) {
      showFormError('Donor age must be between 18 and 65 years.');
      return;
    }

    if (!extractIndianDigits10(phone)) {
      showFormError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    if (!emailVerified || verifiedEmail !== email) {
      showFormError('Please verify your email address via OTP before completing registration.');
      return;
    }

    if (!firstTime) {
      if (!lastDonationDate) {
        showFormError('Please select your last donation date or check "First-time Donor".');
        return;
      }
      if (lastDonationDate > getTodayIso()) {
        showFormError('Last donation date cannot be in the future.');
        return;
      }
    }

    const eligibility = window.BDC.donors.evaluateEligibility(
      firstTime ? null : lastDonationDate
    );

    try {
      const newDonor = await window.BDC.api.addDonor({
        name,
        age: ageRaw,
        bloodGroup,
        phone,
        email,
        locality,
        lastDonationDate: firstTime ? null : lastDonationDate,
        isEligibleNow: eligibility.eligible,
      });

      window.BDC.donors.addDonor(newDonor);
      await window.BDC.app.hydrateKpis();

      form.reset();
      resetOtpState();
      handleFirstTimeToggle();
      renderPreviewBanner('hidden', '');

      window.BDC.sos.showToast(
        `Welcome, ${newDonor.name}! You are now listed in the ${newDonor.locality} donor directory.`,
        'success'
      );

      window.BDC.router.navigate('find-donors');
    } catch (err) {
      showFormError(err.message || 'Registration failed. Please check your details.');
    }
  }

  function init() {
    const form = document.getElementById('donor-registration-form');
    const dateInput = document.getElementById('reg-last-donation');
    const firstTimeCheckbox = document.getElementById('reg-first-time');
    const emailInput = document.getElementById('reg-email');

    if (dateInput) {
      dateInput.max = getTodayIso();
      dateInput.addEventListener('change', updateEligibilityPreview);
      dateInput.addEventListener('input', updateEligibilityPreview);
    }

    emailInput?.addEventListener('input', () => {
      if (emailVerified || verifiedEmail) {
        resetOtpState();
      }
    });

    document.getElementById('reg-send-otp-btn')?.addEventListener('click', handleSendOtp);
    document.getElementById('reg-verify-otp-btn')?.addEventListener('click', handleVerifyOtp);
    firstTimeCheckbox?.addEventListener('change', handleFirstTimeToggle);
    form?.addEventListener('submit', handleSubmit);
    setSubmitEnabled(false);
  }

  return { init };
})();
