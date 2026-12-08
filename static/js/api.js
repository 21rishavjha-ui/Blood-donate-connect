/**
 * Blood Donate Connect — Hardened Flask REST API Client
 *
 * Includes CSRF token header injection on all state-changing requests.
 */
window.BDC = window.BDC || {};

window.BDC.api = (() => {
  const CONFIG = {
    BASE_URL: '/api',
    TIMEOUT_MS: 25000,
  };

  function getCsrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
  }

  async function request(endpoint, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error('Request timed out. Please try again.')),
      CONFIG.TIMEOUT_MS
    );
    const method = (options.method || 'GET').toUpperCase();

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {}),
    };

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const token = getCsrfToken();
      if (token) {
        headers['X-CSRFToken'] = token;
      }
    }

    try {
      const response = await fetch(`${CONFIG.BASE_URL}${endpoint}`, {
        ...options,
        credentials: 'same-origin',
        headers,
        signal: controller.signal,
      });

      const data = await response.json().catch(() => ({}));
      if (data?.csrfToken) {
        document
          .querySelector('meta[name="csrf-token"]')
          ?.setAttribute('content', data.csrfToken);
      }
      if (!response.ok) {
        throw new Error(data.error || `API error ${response.status}`);
      }
      return data;
    } catch (err) {
      if (err?.name === 'AbortError' || err?.message?.includes('timed out')) {
        throw new Error('Server took too long to respond. Please try again.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function getKpis() {
    return request('/kpis');
  }

  function getActiveSos() {
    return request('/sos');
  }

  function broadcastSos(payload) {
    return request('/sos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  function getDonors(filters = {}) {
    const params = new URLSearchParams(filters).toString();
    return request(params ? `/donors?${params}` : '/donors');
  }

  function getDonorContact(donorId) {
    return request(`/donors/${encodeURIComponent(donorId)}/contact`);
  }

  function sendEmailOtp(email) {
    return request('/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  function verifyEmailOtp(email, otp) {
    return request('/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    });
  }

  function addDonor(payload) {
    return request('/donors/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  function getBloodBanks() {
    return request('/blood-banks');
  }

  function getAdminSession() {
    return request('/admin/session');
  }

  function adminLogin(email, password) {
    return request('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  function adminLogout() {
    return request('/admin/logout', {
      method: 'POST',
    });
  }

  function updateBloodBankUnit(bankId, bloodGroup, delta) {
    return request('/inventory/update', {
      method: 'POST',
      body: JSON.stringify({ bankId, bloodGroup, delta }),
    });
  }

  return {
    CONFIG,
    getKpis,
    getActiveSos,
    getDonors,
    getDonorContact,
    sendEmailOtp,
    verifyEmailOtp,
    addDonor,
    getBloodBanks,
    getAdminSession,
    adminLogin,
    adminLogout,
    updateBloodBankUnit,
    broadcastSos,
  };
})();
