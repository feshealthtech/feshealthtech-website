/**
 * Sovereign First-Party Web Inbox Client for FES HealthTech (feshealthtech.com)
 * Zero Third-Party Form Relays / Zero External CDNs — submits directly to FES HealthTech Cloud Functions.
 */
(function (global) {
  'use strict';

  const SUBMIT_ENDPOINT = 'https://us-central1-ai-apps-central.cloudfunctions.net/submitWebInquiry';
  const loadedAtMs = Date.now();

  async function fetchAppCheckTokenWithTimeout(timeoutMs) {
    if (typeof global.getAppCheckToken !== 'function') {
      return '';
    }
    try {
      const tokenPromise = Promise.resolve(global.getAppCheckToken(false)).catch(() => '');
      const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(''), timeoutMs));
      const token = await Promise.race([tokenPromise, timeoutPromise]);
      return typeof token === 'string' ? token.trim() : '';
    } catch (_) {
      return '';
    }
  }

  function readHoneypotValue(formEl) {
    try {
      const scope = formEl || document;
      const hp = scope.querySelector('input[name="websiteUrl"]');
      return hp && typeof hp.value === 'string' ? hp.value : '';
    } catch (_) {
      return '';
    }
  }

  async function submit(payload, opts) {
    const options = opts || {};
    const appCheckToken = await fetchAppCheckTokenWithTimeout(3500);

    const bodyPayload = Object.assign({}, payload, {
      sourcePath: window.location ? window.location.pathname : '/pages/contact.html',
      fillDurationMs: Math.max(0, Date.now() - loadedAtMs),
      websiteUrl: readHoneypotValue(options.formEl),
    });

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (appCheckToken) {
      headers['X-Firebase-AppCheck'] = appCheckToken;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 16000) : null;

    try {
      const response = await fetch(SUBMIT_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        credentials: 'omit',
        signal: controller ? controller.signal : undefined,
      });

      let data = {};
      try {
        data = await response.json();
      } catch (_) {
        data = {};
      }

      if (!response.ok || !data.success) {
        const err = new Error(
          data.message ||
            (response.status === 429
              ? 'Too many submissions recently. Please try again later or email us directly.'
              : 'Unable to send your message right now. Please try again or email us directly.')
        );
        err.code = data.error || ('HTTP_' + response.status);
        err.status = response.status;
        throw err;
      }

      return {
        success: true,
        ticketId: typeof data.ticketId === 'string' ? data.ticketId : '',
        receivedAt: typeof data.receivedAt === 'string' ? data.receivedAt : '',
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const timeoutErr = new Error('Request timed out. Please check your connection or email us directly.');
        timeoutErr.code = 'TIMEOUT';
        throw timeoutErr;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function renderTicketBadge(containerEl, ticketId) {
    if (!containerEl || !ticketId) return;
    let badge = containerEl.querySelector('.m-ticket-ref-pill');
    if (!badge) {
      badge = document.createElement('div');
      badge.className = 'm-ticket-ref-pill';
      badge.style.cssText =
        'display:inline-flex;align-items:center;gap:8px;margin:12px auto 6px;padding:8px 16px;' +
        'border-radius:10px;background:rgba(13,148,136,0.1);border:1px solid rgba(13,148,136,0.35);' +
        'color:#0f766e;font-weight:700;font-size:0.9rem;direction:ltr;';
      const titleEl = containerEl.querySelector('h2, h3, h4');
      if (titleEl && titleEl.parentNode) {
        titleEl.insertAdjacentElement('afterend', badge);
      } else {
        containerEl.prepend(badge);
      }
    }
    badge.textContent = '🎫 Reference Ticket: ' + ticketId;
  }

  global.MurshidWebInbox = {
    endpoint: SUBMIT_ENDPOINT,
    submit,
    renderTicketBadge,
  };
})(window);
