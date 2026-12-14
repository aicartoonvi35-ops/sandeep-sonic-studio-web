/* Sandeep Sonic Studio — Shared Real Authentication, OTP, OAuth, YouTube Subscribe & Nested Menu Engine */
(function () {
  "use strict";

  const SESSION_KEY = "sss_auth_session_v1";
  const CFG = window.SSS_CONFIG || {};

  const authState = {
    session: loadStoredSession(),
    providers: {
      dbReady: false,
      googleEnabled: false,
      emailOtpEnabled: false,
      smsOtpEnabled: false,
      youtubeOAuthEnabled: false,
    },
    subscription: {
      checked: false,
      verified: false,
      subscribed: null,
      status: "unlinked_google",
    },
    resolveBaseFn: null,
    onAuthChangeCallbacks: [],
    pendingCallback: null,
    pendingEmailForOtp: "",
    pendingPhoneForOtp: "",
    resetEmailTarget: "",
  };

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token && parsed.user) return parsed;
    } catch {
      // ignore invalid JSON
    }
    return null;
  }

  function saveStoredSession(session) {
    authState.session = session || null;
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore storage quota
    }
  }

  function validatePasswordPair(pw, confirmPw) {
    const p = String(pw || "");
    const c = String(confirmPw || "");
    if (p.length < 8 || p.length > 128) {
      return "Password must be at least 8 characters long.";
    }
    if (!/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/\d/.test(p) || !/[^A-Za-z0-9]/.test(p)) {
      return "Password must mix uppercase (A-Z), lowercase (a-z), number (0-9), and special character (@#$!...).";
    }
    if (p !== c) {
      return "Passwords do not match. Please enter the same password twice.";
    }
    return "";
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function getApiBase() {
    if (typeof authState.resolveBaseFn === "function") {
      const b = await authState.resolveBaseFn();
      return String(b || "").replace(/\/+$/, "");
    }
    return (CFG.DEFAULT_WORKER_URL || "https://sandeepsonicstudio.aicartoonvi35.workers.dev").replace(/\/+$/, "");
  }

  async function authFetch(path, options = {}) {
    const base = await getApiBase();
    const url = base ? `${base}${path}` : path;
    const headers = { ...(options.headers || {}) };
    if (authState.session?.token) {
      headers.Authorization = `Bearer ${authState.session.token}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && path !== "/api/auth/login") {
        // Clear expired/invalid session automatically
        if (authState.session && path === "/api/auth/me") {
          setSessionAndNotify(null);
        }
      }
      const err = new Error(data.error || data.message || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function setSessionAndNotify(session) {
    saveStoredSession(session);
    if (!session) {
      authState.subscription = {
        checked: false,
        verified: false,
        subscribed: null,
        status: "unlinked_google",
      };
    }
    updateAccountButtonsUI();
    syncSubscribeButtons();
    authState.onAuthChangeCallbacks.forEach((cb) => {
      try {
        cb(session);
      } catch {
        // ignore listener failure
      }
    });
  }

  function ensureAuthStylesAndDom() {
    if (!document.getElementById("sssAuthStyles")) {
      const st = document.createElement("style");
      st.id = "sssAuthStyles";
      st.textContent = `
        .sss-submenu-list { display: flex; flex-direction: column; gap: 10px; }
        .sss-menu-group { border: 1px solid rgba(246,196,83,0.2); border-radius: 14px; background: rgba(255,255,255,0.03); overflow: hidden; }
        [data-theme="light"] .sss-menu-group, [data-book-theme="parchment"] .sss-menu-group { background: rgba(0,0,0,0.03); border-color: rgba(180,120,24,0.28); }
        .sss-menu-cat-btn { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; background: transparent; border: none; color: inherit; font: inherit; font-weight: 700; font-size: 0.94rem; cursor: pointer; text-align: left; }
        .sss-menu-cat-left { display: inline-flex; align-items: center; gap: 10px; }
        .sss-menu-chevron { transition: transform 0.2s ease; font-size: 0.85rem; opacity: 0.8; }
        .sss-menu-group.open .sss-menu-chevron { transform: rotate(90deg); }
        .sss-submenu-items { display: none; padding: 0 10px 10px 10px; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 7px; }
        .sss-menu-group.open .sss-submenu-items { display: grid; }
        .sss-submenu-item { display: flex; align-items: center; gap: 8px; padding: 9px 11px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: inherit; font: inherit; font-size: 0.84rem; font-weight: 600; cursor: pointer; text-align: left; }
        .sss-submenu-item:hover { border-color: #f6c453; background: rgba(246,196,83,0.14); }
        .sss-submenu-item.active { border-color: #ff8c1a; background: rgba(255,140,26,0.18); }
        [data-book-theme="parchment"] .sss-submenu-item { border-color: rgba(120,70,20,0.22); background: rgba(255,255,255,0.6); }

        .btn-account-pill { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px; border: 1.5px solid rgba(246,196,83,0.68); background: linear-gradient(135deg, rgba(99,102,241,0.34) 0%, rgba(168,85,247,0.28) 100%); color: #fff8e7; font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; white-space: nowrap; box-shadow: 0 4px 14px rgba(124,58,237,0.24), inset 0 1px 0 rgba(255,255,255,0.24); transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease; }
        .btn-account-pill:hover { transform: translateY(-1.5px); border-color: #f6c453; background: linear-gradient(135deg, rgba(124,58,237,0.52) 0%, rgba(246,196,83,0.34) 100%); box-shadow: 0 7px 18px rgba(124,58,237,0.35), inset 0 1px 0 rgba(255,255,255,0.3); }
        [data-theme="light"] .btn-account-pill, [data-interface-design="lotus_daylight"] .btn-account-pill, [data-book-theme="parchment"] .btn-account-pill { background: linear-gradient(135deg, #3b1d70 0%, #6d28d9 100%); color: #fffaf0; border-color: rgba(246,196,83,0.85); box-shadow: 0 4px 12px rgba(76,29,149,0.22); }
        .btn-subscribe.is-subscribed { background: linear-gradient(135deg, #1b7f4b, #159957) !important; color: #ffffff !important; border-color: rgba(72,224,138,0.6) !important; }

        .sss-auth-overlay { position: fixed; inset: 0; z-index: 260; display: flex; align-items: center; justify-content: center; padding: 16px; }
        .sss-auth-overlay.hidden { display: none !important; }
        .sss-auth-backdrop { position: fixed; inset: 0; background: rgba(4,7,18,0.78); backdrop-filter: blur(8px); }
        .sss-auth-card { position: relative; z-index: 1; width: min(440px, 100%); max-height: 92vh; overflow-y: auto; border-radius: 20px; padding: 22px; background: #101638; color: #f5f2eb; border: 1px solid rgba(246,196,83,0.38); box-shadow: 0 24px 64px rgba(0,0,0,0.55); }
        [data-theme="light"] .sss-auth-card, [data-book-theme="parchment"] .sss-auth-card { background: #fbf6eb; color: #2b180b; border-color: rgba(168,108,24,0.38); }
        .sss-auth-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
        .sss-auth-head h3 { margin: 0; font-size: 1.15rem; }
        .sss-auth-close { border: 1px solid rgba(255,255,255,0.2); background: transparent; color: inherit; border-radius: 10px; width: 34px; height: 34px; cursor: pointer; font-size: 1rem; }
        .sss-auth-tabs { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; padding: 5px; border-radius: 14px; background: rgba(255,255,255,0.05); border: 1px solid rgba(246,196,83,0.24); }
        [data-theme="light"] .sss-auth-tabs, [data-book-theme="parchment"] .sss-auth-tabs { background: rgba(140,90,25,0.08); }
        .sss-auth-tab { flex: 1; padding: 9px 10px; border-radius: 10px; border: 1px solid transparent; background: transparent; color: inherit; font-weight: 700; font-size: 0.83rem; cursor: pointer; transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease; white-space: nowrap; }
        .sss-auth-tab:hover { background: rgba(246,196,83,0.14); }
        .sss-auth-tab.active { background: linear-gradient(135deg, #ff8c1a, #f6c453); color: #190d02; box-shadow: 0 4px 12px rgba(246,196,83,0.3); }
        .sss-auth-form { display: flex; flex-direction: column; gap: 10px; }
        .sss-auth-input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(246,196,83,0.28); background: rgba(0,0,0,0.24); color: inherit; font: inherit; font-size: 0.92rem; }
        [data-theme="light"] .sss-auth-input, [data-book-theme="parchment"] .sss-auth-input { background: #ffffff; border-color: rgba(140,90,25,0.28); }
        .sss-auth-submit { width: 100%; padding: 11px 14px; border-radius: 12px; border: none; background: linear-gradient(135deg, #ff8c1a, #f6c453); color: #1a0e02; font-weight: 700; font-size: 0.94rem; cursor: pointer; box-shadow: 0 5px 16px rgba(246,196,83,0.24); transition: transform 0.16s ease, box-shadow 0.16s ease; }
        .sss-auth-submit:hover { transform: translateY(-1px); box-shadow: 0 8px 20px rgba(246,196,83,0.35); }
        .sss-auth-submit:disabled { opacity: 0.6; cursor: not-allowed; }
        .sss-google-btn { width: 100%; display: flex; align-items: center; justify-content: center; gap: 11px; padding: 11px 16px; border-radius: 12px; border: 1.5px solid rgba(246,196,83,0.55); background: linear-gradient(180deg, #ffffff 0%, #f8f9fc 100%); color: #1f2937; font-weight: 700; font-size: 0.93rem; cursor: pointer; margin-bottom: 12px; box-shadow: 0 6px 18px rgba(0,0,0,0.22), inset 0 1px 0 #ffffff; transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease; }
        .sss-google-btn:hover { transform: translateY(-1.5px); border-color: #f6c453; box-shadow: 0 10px 24px rgba(246,196,83,0.28), 0 4px 12px rgba(0,0,0,0.18); }
        [data-theme="light"] .sss-google-btn, [data-book-theme="parchment"] .sss-google-btn { box-shadow: 0 4px 14px rgba(28,16,4,0.12); border-color: rgba(180,108,12,0.35); }
        .sss-auth-divider { display: flex; align-items: center; gap: 10px; margin: 6px 0 12px; font-size: 0.78rem; opacity: 0.75; }
        .sss-auth-divider::before, .sss-auth-divider::after { content: ""; flex: 1; height: 1px; background: currentColor; opacity: 0.25; }
        .sss-auth-msg { font-size: 0.85rem; padding: 9px 11px; border-radius: 10px; margin-bottom: 10px; line-height: 1.4; }
        .sss-auth-msg.err { background: rgba(235,64,52,0.16); border: 1px solid rgba(235,64,52,0.45); color: #ffb4ad; }
        .sss-auth-msg.ok { background: rgba(34,197,94,0.16); border: 1px solid rgba(34,197,94,0.45); color: #a7f3d0; }
        [data-theme="light"] .sss-auth-msg.err, [data-book-theme="parchment"] .sss-auth-msg.err { color: #991b1b; }
        [data-theme="light"] .sss-auth-msg.ok, [data-book-theme="parchment"] .sss-auth-msg.ok { color: #14532d; }
        .sss-auth-link-btn { background: none; border: none; color: #f6c453; text-decoration: underline; cursor: pointer; font-size: 0.84rem; padding: 2px 0; text-align: left; }
        [data-theme="light"] .sss-auth-link-btn, [data-book-theme="parchment"] .sss-auth-link-btn { color: #9a4d00; }
        .sss-auth-reason { font-size: 0.84rem; opacity: 0.85; margin: 0 0 12px; }
      `;
      document.head.appendChild(st);
    }

    if (!document.getElementById("sssAuthModal")) {
      const wrap = document.createElement("div");
      wrap.id = "sssAuthModal";
      wrap.className = "sss-auth-overlay hidden";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.setAttribute("aria-label", "Account Authentication");
      wrap.innerHTML = `
        <div class="sss-auth-backdrop" id="sssAuthBackdrop"></div>
        <div class="sss-auth-card" id="sssAuthCard"></div>
      `;
      document.body.appendChild(wrap);
      wrap.querySelector("#sssAuthBackdrop").addEventListener("click", closeAuthModal);
    }
  }

  function closeAuthModal() {
    const el = document.getElementById("sssAuthModal");
    if (el) el.classList.add("hidden");
    authState.pendingCallback = null;
  }

  function getGoogleReturnToUrl() {
    const ua = navigator.userAgent || "";
    if (ua.includes("SandeepSonicMusicApp")) return "sandeepsonicstudiomusic://auth";
    if (ua.includes("SandeepSonicBookApp")) return "sandeepsonicstudiobook://auth";
    const clean = new URL(window.location.href);
    clean.searchParams.delete("authTicket");
    clean.searchParams.delete("authError");
    return clean.toString();
  }

  async function startGoogleLogin() {
    await refreshProviders();
    if (!authState.providers.googleEnabled) {
      renderAuthModal("login", "", {
        type: "err",
        text: "Google Sign-In / YouTube OAuth is not configured on the backend yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET required).",
      });
      return;
    }
    const base = await getApiBase();
    const returnTo = encodeURIComponent(getGoogleReturnToUrl());
    window.location.href = `${base}/api/auth/google/start?returnTo=${returnTo}`;
  }

  async function handleSubscribeClick(e) {
    // Check live YouTube subscription status if logged in with Google, or link directly to YouTube Subscribe
    if (authState.subscription.verified && authState.subscription.subscribed === true) {
      return; // Official anchor href already visits channel cleanly
    }
    // Wait: allow clicking official YouTube Subscribe link, and when user returns to tab re-check API!
    if (authState.session?.token) {
      setTimeout(() => {
        if (document.visibilityState === "visible") checkSubscribeStatus();
      }, 4000);
      const onVis = () => {
        if (document.visibilityState === "visible") {
          document.removeEventListener("visibilitychange", onVis);
          checkSubscribeStatus();
        }
      };
      document.addEventListener("visibilitychange", onVis);
    }
  }

  function syncSubscribeButtons() {
    const els = document.querySelectorAll("[data-yt-subscribe-btn]");
    els.forEach((el) => {
      const labelEl = el.querySelector("[data-sub-label]") || el.querySelector("span") || el;
      const isConfirmed =
        Boolean(authState.session) &&
        authState.subscription.verified === true &&
        authState.subscription.subscribed === true;

      if (isConfirmed) {
        el.classList.add("is-subscribed");
        labelEl.textContent = "Already Subscribed";
        el.title = "Verified via YouTube API: Subscribed to @SandeepSonicStudio";
      } else {
        el.classList.remove("is-subscribed");
        const defaultLabel = el.dataset.defaultLabel || "Subscribe";
        labelEl.textContent = defaultLabel;
        el.title =
          authState.subscription.status === "private_or_forbidden"
            ? "YouTube subscriptions are private — Subscribe or Visit Channel"
            : "Subscribe to @SandeepSonicStudio on YouTube";
      }
      if (!el.dataset.subBound) {
        el.dataset.subBound = "1";
        el.addEventListener("click", handleSubscribeClick);
      }
    });
  }

  function updateAccountButtonsUI() {
    document.querySelectorAll("[data-account-btn]").forEach((btn) => {
      if (authState.session?.user) {
        const first = (authState.session.user.name || authState.session.user.email).split(" ")[0].slice(0, 14);
        btn.textContent = `👤 ${first}`;
        btn.title = `Signed in as ${authState.session.user.email}`;
      } else {
        btn.textContent = btn.dataset.guestLabel || "🔐 Sign In";
        btn.title = "Sign In or Create Verified Account";
      }
    });
  }

  function renderAuthModal(mode = "login", reason = "", notice = null) {
    ensureAuthStylesAndDom();
    const overlay = document.getElementById("sssAuthModal");
    const card = document.getElementById("sssAuthCard");
    overlay.classList.remove("hidden");

    const p = authState.providers;

    // Signed-in Profile View
    if (authState.session?.user && mode === "profile") {
      const u = authState.session.user;
      const subState = authState.subscription;
      let subBadgeText = "Sign in with Google to verify YouTube subscription status.";
      if (subState.verified && subState.subscribed === true) {
        subBadgeText = "✓ Official YouTube API Verified: Already Subscribed to @SandeepSonicStudio";
      } else if (subState.verified && subState.subscribed === false) {
        subBadgeText = "Official YouTube API check: Not subscribed yet.";
      } else if (subState.status === "private_or_forbidden") {
        subBadgeText = "Your YouTube subscriptions are Private, so status cannot be confirmed automatically.";
      }

      card.innerHTML = `
        <div class="sss-auth-head">
          <h3>👤 Your Account</h3>
          <button type="button" class="sss-auth-close" id="sssAuthCloseBtn" aria-label="Close">✕</button>
        </div>
        ${notice ? `<div class="sss-auth-msg ${notice.type}">${esc(notice.text)}</div>` : ""}
        <div style="padding:12px;border-radius:12px;border:1px solid rgba(246,196,83,0.28);margin-bottom:14px;">
          <div style="font-weight:700;font-size:1rem;">${esc(u.name)}</div>
          <div style="font-size:0.86rem;opacity:0.85;">${esc(u.email)} ${u.emailVerified ? "✅ Verified" : ""}</div>
          <div style="font-size:0.8rem;opacity:0.75;margin-top:4px;">Methods: ${esc((u.authProviders || []).join(", ") || "email")}</div>
        </div>
        <div style="padding:10px 12px;border-radius:12px;border:1px solid rgba(246,196,83,0.22);margin-bottom:14px;font-size:0.84rem;">
          <strong>YouTube Subscription Status:</strong><br/>
          <span>${esc(subBadgeText)}</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${!u.hasGoogleLinked || subState.status === "unlinked_google"
              ? `<button type="button" class="sss-auth-submit" id="sssLinkGoogleYtBtn" style="padding:7px 10px;font-size:0.82rem;">Verify via Google / YouTube</button>`
              : `<button type="button" class="sss-auth-tab" id="sssRecheckSubBtn">↻ Re-check YouTube Subscription</button>`}
            <a class="sss-auth-tab" style="text-align:center;text-decoration:none;" href="${esc(CFG.SUBSCRIBE_URL || "https://www.youtube.com/@SandeepSonicStudio?sub_confirmation=1")}" target="_blank" rel="noopener noreferrer">Open Channel</a>
          </div>
        </div>
        <button type="button" class="sss-auth-submit" id="sssLogoutBtn" style="background:#dc2626;color:#fff;">Sign Out</button>
      `;
      card.querySelector("#sssAuthCloseBtn").addEventListener("click", closeAuthModal);
      card.querySelector("#sssLinkGoogleYtBtn")?.addEventListener("click", startGoogleLogin);
      card.querySelector("#sssRecheckSubBtn")?.addEventListener("click", async () => {
        await checkSubscribeStatus();
        renderAuthModal("profile", "", { type: "ok", text: "YouTube subscription status refreshed." });
      });
      card.querySelector("#sssLogoutBtn").addEventListener("click", async () => {
        await logout();
        closeAuthModal();
      });
      return;
    }

    const reasonHtml = reason ? `<p class="sss-auth-reason">${esc(reason)}</p>` : "";
    const msgHtml = notice ? `<div class="sss-auth-msg ${notice.type}">${esc(notice.text)}</div>` : "";
    const modeTitles = {
      login: "🔐 Sandeep Sonic Studio Account",
      register: "✨ Create New Account",
      verify_otp: "📧 Verify Email OTP",
      forgot: "🔑 Forgot Password",
      reset_confirm: "🔑 Reset Password",
      phone: "📱 Phone Verification",
      verify_phone_otp: "📱 Verify SMS OTP",
    };
    const modalTitle = modeTitles[mode] || "🔐 Sandeep Sonic Studio Account";

    const googleHtml = `
      <button type="button" class="sss-google-btn" id="sssGoogleAuthBtn">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"/>
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z"/>
          <path fill="#FBBC05" d="M5.28 14.27a7.2 7.2 0 0 1 0-4.54V6.62H1.27a12 12 0 0 0 0 10.76l4.01-3.11Z"/>
          <path fill="#EA4335" d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.27 6.62l4.01 3.11C6.23 6.89 8.88 4.78 12 4.78Z"/>
        </svg>
        <span>Continue with Google</span>
      </button>
      <div class="sss-auth-divider">OR WITH VERIFIED EMAIL</div>
    `;

    let bodyHtml = "";
    if (mode === "login") {
      bodyHtml = `
        ${googleHtml}
        <form class="sss-auth-form" id="sssLoginForm">
          <input type="email" class="sss-auth-input" id="sssLoginEmail" placeholder="Email Address" required autocomplete="email" />
          <input type="password" class="sss-auth-input" id="sssLoginPass" placeholder="Password" required autocomplete="current-password" />
          <button type="submit" class="sss-auth-submit" id="sssLoginSubmitBtn">Sign In</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssGoForgotBtn">Forgot Password?</button>
          <button type="button" class="sss-auth-link-btn" id="sssGoRegBtn">Create New Account</button>
          ${p.smsOtpEnabled ? `<button type="button" class="sss-auth-link-btn" id="sssGoPhoneBtn">Phone OTP</button>` : ""}
        </div>
      `;
    } else if (mode === "register") {
      bodyHtml = `
        ${googleHtml}
        <form class="sss-auth-form" id="sssRegForm">
          <input type="text" class="sss-auth-input" id="sssRegName" value="${esc(authState.draftRegName || "")}" placeholder="Full Name" required maxlength="80" autocomplete="name" />
          <input type="email" class="sss-auth-input" id="sssRegEmail" value="${esc(authState.draftRegEmail || "")}" placeholder="Email Address (1 Email = 1 Account)" required autocomplete="email" />
          <input type="password" class="sss-auth-input" id="sssRegPass" placeholder="Create Password (min 8: A-Z, a-z, 0-9, @#$)" required minlength="8" autocomplete="new-password" />
          <input type="password" class="sss-auth-input" id="sssRegPassConfirm" placeholder="Confirm Password (enter same password again)" required minlength="8" autocomplete="new-password" />
          <div style="font-size:0.78rem;opacity:0.82;line-height:1.4;">Password rule: minimum 8 characters with Capital (A-Z), Small (a-z), Number (0-9) &amp; Special symbol (@#$!%).</div>
          <button type="submit" class="sss-auth-submit" id="sssRegSubmitBtn">Send Real Email Verification OTP</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">← Back to Login</button>
        </div>
      `;
    } else if (mode === "verify_otp") {
      bodyHtml = `
        <form class="sss-auth-form" id="sssVerifyOtpForm">
          <p style="margin:0;font-size:0.86rem;">Enter the 6-digit OTP sent to <strong>${esc(authState.pendingEmailForOtp)}</strong>:</p>
          <input type="text" class="sss-auth-input" id="sssRegOtpCode" placeholder="6-digit OTP" required pattern="\\d{6}" maxlength="6" inputmode="numeric" />
          <button type="submit" class="sss-auth-submit" id="sssVerifyOtpBtn">Verify Email &amp; Create Account</button>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
            <button type="button" class="sss-auth-link-btn" id="sssBackToRegBtn">← Change Email / Back</button>
            <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">Back to Login</button>
          </div>
        </form>
      `;
    } else if (mode === "forgot") {
      bodyHtml = `
        <form class="sss-auth-form" id="sssForgotForm">
          <p style="margin:0;font-size:0.86rem;">Enter your registered email address. We will send a one-time Password Reset OTP.</p>
          <input type="email" class="sss-auth-input" id="sssForgotEmail" placeholder="Registered Email Address" required autocomplete="email" />
          <button type="submit" class="sss-auth-submit">Send Password Reset OTP</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">← Back to Login</button>
        </div>
      `;
    } else if (mode === "reset_confirm") {
      bodyHtml = `
        <form class="sss-auth-form" id="sssResetConfirmForm">
          <p style="margin:0;font-size:0.86rem;">Resetting password for existing account: <strong>${esc(authState.resetEmailTarget)}</strong></p>
          <input type="text" class="sss-auth-input" id="sssResetOtp" placeholder="6-digit Email OTP" required pattern="\\d{6}" maxlength="6" inputmode="numeric" />
          <input type="password" class="sss-auth-input" id="sssResetNewPass" placeholder="New Password (min 8: A-Z, a-z, 0-9, @#$)" required minlength="8" autocomplete="new-password" />
          <input type="password" class="sss-auth-input" id="sssResetNewPassConfirm" placeholder="Confirm New Password (re-enter password)" required minlength="8" autocomplete="new-password" />
          <div style="font-size:0.78rem;opacity:0.82;line-height:1.4;">Password rule: minimum 8 characters with Capital (A-Z), Small (a-z), Number (0-9) &amp; Special symbol (@#$!%).</div>
          <button type="submit" class="sss-auth-submit">Verify OTP &amp; Update Password</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">← Back to Login</button>
        </div>
      `;
    } else if (mode === "phone") {
      bodyHtml = `
        <form class="sss-auth-form" id="sssPhoneRegForm">
          <input type="text" class="sss-auth-input" id="sssPhoneName" placeholder="Full Name" required maxlength="80" />
          <input type="email" class="sss-auth-input" id="sssPhoneEmail" placeholder="Email Address (1 Email = 1 Account)" required />
          <input type="tel" class="sss-auth-input" id="sssPhoneNumber" placeholder="Mobile Number (e.g. +9198XXXXXXXX)" required />
          <input type="password" class="sss-auth-input" id="sssPhonePass" placeholder="Create Password (min 8: A-Z, a-z, 0-9, @#$)" required minlength="8" />
          <input type="password" class="sss-auth-input" id="sssPhonePassConfirm" placeholder="Confirm Password (enter same password again)" required minlength="8" />
          <button type="submit" class="sss-auth-submit">Send Real SMS OTP</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">← Back to Login</button>
        </div>
      `;
    } else if (mode === "verify_phone_otp") {
      bodyHtml = `
        <form class="sss-auth-form" id="sssVerifyPhoneOtpForm">
          <p style="margin:0;font-size:0.86rem;">Enter SMS OTP sent to <strong>${esc(authState.pendingPhoneForOtp)}</strong>:</p>
          <input type="text" class="sss-auth-input" id="sssPhoneOtpCode" placeholder="6-digit SMS OTP" required pattern="\\d{6}" maxlength="6" inputmode="numeric" />
          <button type="submit" class="sss-auth-submit">Verify Phone &amp; Activate Account</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <button type="button" class="sss-auth-link-btn" id="sssBackToLoginBtn">← Back to Login</button>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="sss-auth-head">
        <h3>${modalTitle}</h3>
        <button type="button" class="sss-auth-close" id="sssAuthCloseBtn" aria-label="Close">✕</button>
      </div>
      ${reasonHtml}
      ${msgHtml}
      ${bodyHtml}
    `;

    card.querySelector("#sssAuthCloseBtn").addEventListener("click", closeAuthModal);
    card.querySelector("#sssGoogleAuthBtn")?.addEventListener("click", startGoogleLogin);
    card.querySelector("#sssGoForgotBtn")?.addEventListener("click", () => renderAuthModal("forgot", reason));
    card.querySelector("#sssGoRegBtn")?.addEventListener("click", () => renderAuthModal("register", reason));
    card.querySelector("#sssGoPhoneBtn")?.addEventListener("click", () => renderAuthModal("phone", reason));
    card.querySelector("#sssBackToRegBtn")?.addEventListener("click", () => renderAuthModal("register", reason));
    card.querySelector("#sssBackToLoginBtn")?.addEventListener("click", () => renderAuthModal("login", reason));

    const onAuthenticated = (res) => {
      const cb = authState.pendingCallback;
      setSessionAndNotify({ token: res.token, user: res.user });
      closeAuthModal();
      checkSubscribeStatus();
      if (typeof cb === "function") cb(res.user);
    };

    card.querySelector("#sssLoginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await authFetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: card.querySelector("#sssLoginEmail").value,
            password: card.querySelector("#sssLoginPass").value,
          }),
        });
        onAuthenticated(res);
      } catch (err) {
        renderAuthModal("login", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssRegForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = card.querySelector("#sssRegName").value.trim();
      const email = card.querySelector("#sssRegEmail").value.trim();
      const password = card.querySelector("#sssRegPass").value;
      const confirmPassword = card.querySelector("#sssRegPassConfirm").value;
      authState.draftRegName = name;
      authState.draftRegEmail = email;
      const pwErr = validatePasswordPair(password, confirmPassword);
      if (pwErr) {
        renderAuthModal("register", reason, { type: "err", text: pwErr });
        return;
      }
      try {
        const res = await authFetch("/api/auth/register/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            email,
            password,
            confirmPassword,
          }),
        });
        authState.pendingEmailForOtp = email;
        renderAuthModal("verify_otp", reason, { type: "ok", text: res.message });
      } catch (err) {
        renderAuthModal("register", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssVerifyOtpForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await authFetch("/api/auth/register/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: authState.pendingEmailForOtp,
            otp: card.querySelector("#sssRegOtpCode").value,
          }),
        });
        onAuthenticated(res);
      } catch (err) {
        renderAuthModal("verify_otp", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssForgotForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = card.querySelector("#sssForgotEmail").value.trim();
      try {
        const res = await authFetch("/api/auth/password/request-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        authState.resetEmailTarget = email;
        renderAuthModal("reset_confirm", reason, { type: "ok", text: res.message });
      } catch (err) {
        renderAuthModal("forgot", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssResetConfirmForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const newPassword = card.querySelector("#sssResetNewPass").value;
      const confirmPassword = card.querySelector("#sssResetNewPassConfirm").value;
      const pwErr = validatePasswordPair(newPassword, confirmPassword);
      if (pwErr) {
        renderAuthModal("reset_confirm", reason, { type: "err", text: pwErr });
        return;
      }
      try {
        const res = await authFetch("/api/auth/password/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: authState.resetEmailTarget,
            otp: card.querySelector("#sssResetOtp").value,
            newPassword,
            confirmPassword,
          }),
        });
        renderAuthModal("login", reason, { type: "ok", text: res.message });
      } catch (err) {
        renderAuthModal("reset_confirm", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssPhoneRegForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const phone = card.querySelector("#sssPhoneNumber").value.trim();
      const password = card.querySelector("#sssPhonePass").value;
      const confirmPassword = card.querySelector("#sssPhonePassConfirm").value;
      const pwErr = validatePasswordPair(password, confirmPassword);
      if (pwErr) {
        renderAuthModal("phone", reason, { type: "err", text: pwErr });
        return;
      }
      try {
        const res = await authFetch("/api/auth/phone/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: card.querySelector("#sssPhoneName").value,
            email: card.querySelector("#sssPhoneEmail").value,
            phone,
            password,
            confirmPassword,
          }),
        });
        authState.pendingPhoneForOtp = phone;
        renderAuthModal("verify_phone_otp", reason, { type: "ok", text: res.message });
      } catch (err) {
        renderAuthModal("phone", reason, { type: "err", text: err.message });
      }
    });

    card.querySelector("#sssVerifyPhoneOtpForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await authFetch("/api/auth/phone/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: authState.pendingPhoneForOtp,
            otp: card.querySelector("#sssPhoneOtpCode").value,
          }),
        });
        onAuthenticated(res);
      } catch (err) {
        renderAuthModal("verify_phone_otp", reason, { type: "err", text: err.message });
      }
    });
  }

  async function refreshProviders() {
    try {
      const p = await authFetch("/api/auth/providers");
      authState.providers = p;
    } catch {
      // keep existing flags
    }
    return authState.providers;
  }

  async function checkSubscribeStatus() {
    if (!authState.session?.token) {
      authState.subscription = { checked: false, verified: false, subscribed: null, status: "unlinked_google" };
      syncSubscribeButtons();
      return authState.subscription;
    }
    try {
      const res = await authFetch("/api/youtube/subscription-status");
      authState.subscription = res;
    } catch {
      authState.subscription = { checked: false, verified: false, subscribed: null, status: "error" };
    }
    syncSubscribeButtons();
    return authState.subscription;
  }

  async function logout() {
    try {
      if (authState.session?.token) {
        await authFetch("/api/auth/logout", { method: "POST" });
      }
    } catch {
      // clear local session regardless
    }
    setSessionAndNotify(null);
  }

  function openAuthModal(opts = {}) {
    authState.pendingCallback = opts.onSuccess || null;
    const mode = opts.mode || (authState.session?.user ? "profile" : "login");
    renderAuthModal(mode, opts.reason || "");
  }

  function requireAuth(reason, onSuccess) {
    if (authState.session?.token && authState.session?.user) {
      if (typeof onSuccess === "function") onSuccess(authState.session.user);
      return true;
    }
    openAuthModal({ mode: "login", reason, onSuccess });
    return false;
  }

  function renderNestedMenu(containerEl, groups, onItemClick, activeCheckFn) {
    if (!containerEl) return;
    containerEl.className = "sss-submenu-list";
    containerEl.innerHTML = "";
    groups.forEach((group, idx) => {
      const hasActiveChild = group.items.some((it) => typeof activeCheckFn === "function" && activeCheckFn(it.id));
      const box = document.createElement("div");
      box.className = `sss-menu-group ${hasActiveChild || idx === 0 ? "open" : ""}`;

      const catBtn = document.createElement("button");
      catBtn.type = "button";
      catBtn.className = "sss-menu-cat-btn";
      catBtn.setAttribute("aria-expanded", box.classList.contains("open") ? "true" : "false");
      catBtn.innerHTML = `
        <span class="sss-menu-cat-left"><span>${group.icon || "📁"}</span><span>${esc(group.title)}</span></span>
        <span class="sss-menu-chevron">▸</span>
      `;
      catBtn.addEventListener("click", () => {
        const isOpen = box.classList.toggle("open");
        catBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      });

      const subWrap = document.createElement("div");
      subWrap.className = "sss-submenu-items";
      group.items.forEach((item) => {
        const subBtn = item.href ? document.createElement("a") : document.createElement("button");
        if (item.href) {
          subBtn.href = item.href;
          subBtn.target = "_blank";
          subBtn.rel = "noopener noreferrer";
          subBtn.style.textDecoration = "none";
        } else {
          subBtn.type = "button";
        }
        if (item.isSubscribeBtn) {
          subBtn.setAttribute("data-yt-subscribe-btn", "");
          subBtn.setAttribute("data-default-label", item.label);
        }
        const active = typeof activeCheckFn === "function" && activeCheckFn(item.id);
        subBtn.className = `sss-submenu-item ${item.isSubscribeBtn ? "btn-subscribe" : ""} ${active ? "active" : ""}`;
        subBtn.innerHTML = `<span>${item.icon || "•"}</span><span ${item.isSubscribeBtn ? "data-sub-label" : ""}>${esc(item.label)}</span>`;
        subBtn.addEventListener("click", () => onItemClick(item.id));
        subWrap.appendChild(subBtn);
      });

      box.append(catBtn, subWrap);
      containerEl.appendChild(box);
    });
  }

  async function processUrlOAuthTicket() {
    const u = new URL(window.location.href);
    const ticket = u.searchParams.get("authTicket");
    const authErr = u.searchParams.get("authError");
    if (!ticket && !authErr) return;

    u.searchParams.delete("authTicket");
    u.searchParams.delete("authError");
    window.history.replaceState({}, document.title, u.toString());

    if (authErr) {
      openAuthModal({ mode: "login" });
      renderAuthModal("login", "", { type: "err", text: authErr });
      return;
    }
    if (ticket) {
      try {
        const res = await authFetch("/api/auth/google/exchange-ticket", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket }),
        });
        setSessionAndNotify({ token: res.token, user: res.user });
        checkSubscribeStatus();
      } catch (err) {
        openAuthModal({ mode: "login" });
        renderAuthModal("login", "", { type: "err", text: err.message });
      }
    }
  }

  async function init(options = {}) {
    authState.resolveBaseFn = options.resolveBase || null;
    if (typeof options.onAuthChange === "function") {
      authState.onAuthChangeCallbacks.push(options.onAuthChange);
    }
    ensureAuthStylesAndDom();
    document.querySelectorAll("[data-account-btn]").forEach((btn) => {
      if (!btn.dataset.accBound) {
        btn.dataset.accBound = "1";
        btn.addEventListener("click", () => openAuthModal());
      }
    });
    updateAccountButtonsUI();
    syncSubscribeButtons();

    await refreshProviders();
    await processUrlOAuthTicket();

    if (authState.session?.token) {
      try {
        const me = await authFetch("/api/auth/me");
        saveStoredSession({ token: authState.session.token, user: me.user });
        updateAccountButtonsUI();
        await checkSubscribeStatus();
      } catch {
        // handled by authFetch
      }
    }
    if (typeof options.onReady === "function") {
      options.onReady(authState.session);
    }
  }

  window.SSSAuth = {
    init,
    isLoggedIn: () => Boolean(authState.session?.token && authState.session?.user),
    getUser: () => authState.session?.user || null,
    getToken: () => authState.session?.token || "",
    authFetch,
    openAuthModal,
    closeAuthModal,
    requireAuth,
    logout,
    checkSubscribeStatus,
    syncSubscribeButtons,
    renderNestedMenu,
    refreshProviders,
    getSubscriptionState: () => authState.subscription,
  };
})();
