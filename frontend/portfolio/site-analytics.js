(() => {
  // Until the year ends in Berlin the pages show the prices of 2026 (.n26), after that those of 2027 (.n27). Dead after 2027-01-01: take it out with the .n26 parts.
  if (Date.now() < Date.UTC(2026, 11, 31, 23)) document.documentElement.classList.add("y26");
  const GOOGLE_ANALYTICS_ID = "G-YHP3VVZ6GN";
  const CONSENT_KEY = "studio-mean-analytics-consent";
  const MAP_CONSENT_KEY = "studio-mean-google-map-consent";
  const VALID_ANALYTICS_ID = /^G-[A-Z0-9]+$/i.test(GOOGLE_ANALYTICS_ID) && GOOGLE_ANALYTICS_ID !== "G-XXXXXXXXXX";

  if (VALID_ANALYTICS_ID) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("set", "linker", {
      domains: ["studio-mean.com", "booking.studio-mean.com"]
    });
    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
      wait_for_update: 500
    });
    window.gtag("js", new Date());
    window.gtag("config", GOOGLE_ANALYTICS_ID, {
      anonymize_ip: true,
      send_page_view: false
    });
  }

  /* Resolved on every read: pages that switch language client-side update
     <html lang> after this script has already run. */
  function currentLang() {
    return (document.documentElement.lang || "de").slice(0, 2).toLowerCase();
  }
  const CONSENT_COPY = {
    de: {
      text: "Wir verwenden Google Analytics nur mit Ihrer Zustimmung, um die Website zu verbessern.",
      accept: "Akzeptieren",
      decline: "Ablehnen",
      privacy: "Datenschutz"
    },
    en: {
      text: "We use Google Analytics only with your consent to improve the website.",
      accept: "Accept",
      decline: "Decline",
      privacy: "Privacy"
    },
    ko: {
      text: "웹사이트 개선을 위해 동의하신 경우에만 Google Analytics를 사용합니다.",
      accept: "동의",
      decline: "거부",
      privacy: "개인정보"
    }
  };

  function texts() {
    return CONSENT_COPY[currentLang()] || CONSENT_COPY.de;
  }

  function readConsent(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return "";
    }
  }

  function writeConsent(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Consent state is best-effort; analytics still only sends after a click.
    }
  }

  function injectConsentStyles() {
    if (document.getElementById("studio-mean-consent-style")) return;
    const style = document.createElement("style");
    style.id = "studio-mean-consent-style";
    style.textContent = `
      .studio-consent-banner {
        position: fixed; z-index: 30; right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom));
        width: min(400px, calc(100vw - 32px)); padding: 16px 18px 12px; background: #fff; color: #15151a; border-radius: 3px;
        box-shadow: 0 0 0 1px #dcdce2, 0 20px 44px -14px rgba(26, 26, 46, .4); font: 400 15px/1.45 "Schibsted Grotesk", "Noto Sans KR", system-ui, sans-serif;
      }
      .studio-consent-banner p { margin: 0 0 10px; }
      .studio-consent-actions { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
      .studio-consent-actions button { min-height: 44px; padding: 0 16px; border: 1px solid #15151a; border-radius: 3px; background: #fff; color: inherit; font: inherit; font-weight: 500; cursor: pointer; }
      .studio-consent-actions button:hover { background: #f5f5f7; }
      .studio-consent-actions a { display: inline-flex; align-items: center; min-height: 44px; margin-left: auto; color: #55555e; text-underline-offset: 4px; }
      @media (max-width: 899px) { .studio-consent-banner { left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); width: auto; padding: 12px 14px 8px; font-size: 14px; } }
    `;
    document.head.appendChild(style);
  }

  function grantAnalyticsConsent() {
    if (!VALID_ANALYTICS_ID || !window.gtag) return;
    window.gtag("consent", "update", {
      analytics_storage: "granted"
    });
    const tag = document.createElement("script"); // Google's script is asked for only now, as /datenschutz/ says
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + GOOGLE_ANALYTICS_ID;
    document.head.appendChild(tag);
  }

  function sendAnalyticsPageView() {
    if (!VALID_ANALYTICS_ID || window.__studioMeanAnalyticsLoaded || !window.gtag) return;
    window.__studioMeanAnalyticsLoaded = true;
    window.gtag("event", "page_view", {
      page_title: document.title,
      page_location: window.location.href,
      send_to: GOOGLE_ANALYTICS_ID
    });
  }

  function showAnalyticsBanner() {
    if (!VALID_ANALYTICS_ID || readConsent(CONSENT_KEY)) return;
    injectConsentStyles();
    const banner = document.createElement("aside");
    banner.className = "studio-consent-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Google Analytics consent");
    const t = texts();
    banner.innerHTML = `
      <p>${t.text}</p>
      <div class="studio-consent-actions">
        <button type="button" data-consent-accept>${t.accept}</button>
        <button type="button" data-consent-decline>${t.decline}</button>
        <a href="/datenschutz/">${t.privacy}</a>
      </div>
    `;
    banner.querySelector("[data-consent-accept]").addEventListener("click", () => {
      writeConsent(CONSENT_KEY, "accepted");
      banner.remove();
      grantAnalyticsConsent();
      sendAnalyticsPageView();
    });
    banner.querySelector("[data-consent-decline]").addEventListener("click", () => {
      writeConsent(CONSENT_KEY, "declined");
      if (VALID_ANALYTICS_ID && window.gtag) {
        window.gtag("consent", "update", {
          analytics_storage: "denied"
        });
      }
      banner.remove();
    });
    document.body.appendChild(banner);

    /* Pages that switch language client-side (booking, select) dispatch this
       so an already-visible consent prompt follows the chosen language. */
    document.addEventListener('studiomean:langchange', () => {
      if (!banner.isConnected) return;
      const next = texts();
      banner.querySelector('p').textContent = next.text;
      banner.querySelector('[data-consent-accept]').textContent = next.accept;
      banner.querySelector('[data-consent-decline]').textContent = next.decline;
      banner.querySelector('.studio-consent-actions a').textContent = next.privacy;
    });
  }

  function initMaps() {
    document.querySelectorAll("[data-google-map-src]").forEach((holder) => {
      const source = holder.getAttribute("data-google-map-src");
      const title = holder.getAttribute("data-google-map-title") || "Google Maps";
      const shouldLoad = readConsent(MAP_CONSENT_KEY) === "accepted";

      const renderMap = () => {
        if (!source || holder.querySelector("iframe")) return;
        writeConsent(MAP_CONSENT_KEY, "accepted");
        holder.innerHTML = "";
        const frame = document.createElement("iframe");
        frame.title = title;
        frame.src = source;
        frame.loading = "lazy";
        frame.referrerPolicy = "no-referrer-when-downgrade";
        frame.allowFullscreen = true;
        holder.appendChild(frame);
      };

      if (shouldLoad) {
        renderMap();
        return;
      }

      const button = holder.querySelector("[data-google-map-load]");
      if (button) button.addEventListener("click", renderMap);
    });
  }

  if (VALID_ANALYTICS_ID && readConsent(CONSENT_KEY) === "accepted") {
    grantAnalyticsConsent();
    sendAnalyticsPageView();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      showAnalyticsBanner();
      initMaps();
    });
  } else {
    showAnalyticsBanner();
    initMaps();
  }
})();
