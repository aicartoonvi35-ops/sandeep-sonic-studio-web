/* Sandeep Sonic Studio — Complete Devotional Streaming Application */
(function () {
  "use strict";

  const CFG = window.SSS_CONFIG || {};
  const CATEGORIES = window.SSS_CATEGORIES || [];
  const CACHE_STORAGE_KEY = "sss_cache_v2";
  const AUTO_REFRESH_MS = 15 * 60 * 1000;

  const state = {
    apiBase: localStorage.getItem("sss_api_base") || "",
    resolvedApiBase: "",
    officialWebsiteUrl: localStorage.getItem("sss_website_url") || CFG.OFFICIAL_WEBSITE_URL || "",
    theme: localStorage.getItem("sss_theme") || "dark",
    interfaceDesign: localStorage.getItem("sss_interface_design") || "royal_midnight",
    channel: null,
    videos: [],
    playlists: [],
    videoToPlaylists: {},
    playlistLatestVideo: {},
    videoCategories: new Map(),
    mediaCatalog: { ...(CFG.AUTHORIZED_MEDIA || {}) },
    activePlaylistDetail: null,
    activeCollectionId: null,
    favorites: new Set(),
    collections: [],
    recentlyPlayed: [],
    progress: {},
    view: "home",
    selectedCategory: "all",
    searchQuery: "",
    searchFilter: "all",
    sortMode: "newest",
    collectionTab: "favorites",
    activeQueue: [],
    currentVideo: null,
    playerMode: "mp4",
    ytPlayer: null,
    ytApiReady: false,
    ytTickTimer: null,
    hasTriggeredPlayForCurrent: false,
    loading: true,
    error: "",
    deferredInstallPrompt: null
  };

  function safeJsonParse(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function persist(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota issues
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatViews(n) {
    const v = Number(n || 0);
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M views`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K views`;
    return `${v.toLocaleString("en-IN")} views`;
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString("en-IN");
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    if (!s) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      });
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function showBanner(msg, isError = false) {
    const el = document.getElementById("statusBanner");
    if (!el) return;
    if (!msg) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    el.classList.remove("hidden");
    el.innerHTML = `
      <div>
        <strong>${isError ? "Notice:" : "Status:"}</strong> ${escapeHtml(msg)}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn-gold-sm" id="bannerRetryBtn">Retry</button>
        <button type="button" class="btn-glass" id="bannerSettingsBtn">Settings</button>
      </div>
    `;
    el.querySelector("#bannerRetryBtn")?.addEventListener("click", () => loadChannelData(true));
    el.querySelector("#bannerSettingsBtn")?.addEventListener("click", () => navigateTo("settings"));
  }

  const INTERFACE_DESIGNS = [
    { id: "royal_midnight", label: "Royal Midnight", theme: "dark" },
    { id: "saffron_temple", label: "Saffron Temple Gold", theme: "dark" },
    { id: "emerald_vrindavan", label: "Vrindavan Emerald", theme: "dark" },
    { id: "lotus_daylight", label: "Sacred Lotus Light", theme: "light" }
  ];

  function applyInterfaceDesign(designId) {
    const found = INTERFACE_DESIGNS.find((d) => d.id === designId) || INTERFACE_DESIGNS[0];
    state.interfaceDesign = found.id;
    document.documentElement.setAttribute("data-interface-design", found.id);
    applyTheme(found.theme);
    localStorage.setItem("sss_interface_design", found.id);
    return found;
  }

  function cycleInterfaceDesign() {
    const idx = INTERFACE_DESIGNS.findIndex((d) => d.id === state.interfaceDesign);
    const next = INTERFACE_DESIGNS[(idx + 1) % INTERFACE_DESIGNS.length];
    applyInterfaceDesign(next.id);
    showToast(`🎨 Design: ${next.label}`);
  }

  function applyTheme(theme) {
    const mode = theme === "light" ? "light" : "dark";
    state.theme = mode;
    document.documentElement.setAttribute("data-theme", mode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", mode === "light" ? "#faf6ee" : "#070b1a");
    localStorage.setItem("sss_theme", mode);
  }

  /* ---------------- Backend Resolution & Fetching ---------------- */

  async function detectApiBase() {
    const explicit = state.apiBase.trim().replace(/\/+$/, "");
    if (explicit) {
      state.resolvedApiBase = explicit;
      return explicit;
    }

    // Static GitHub Pages hosts have no /api backend — go straight to Worker without 404 round-trip
    if (window.location.hostname.endsWith("github.io")) {
      const worker = (CFG.DEFAULT_WORKER_URL || "").trim().replace(/\/+$/, "");
      state.resolvedApiBase = worker;
      return worker;
    }

    // 1. Check same-origin /api/health (Node Express or Cloudflare Pages Functions)
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        const health = await res.json().catch(() => null);
        if (health && health.status === "ok") {
          if (health.officialWebsiteUrl && !localStorage.getItem("sss_website_url")) {
            state.officialWebsiteUrl = health.officialWebsiteUrl;
          }
          state.resolvedApiBase = "";
          return "";
        }
      }
    } catch {
      // Same-origin /api unavailable
    }

    // 2. Fallback to configured Cloudflare Worker URL
    const worker = (CFG.DEFAULT_WORKER_URL || "").trim().replace(/\/+$/, "");
    state.resolvedApiBase = worker;
    return worker;
  }

  function buildApiUrl(path) {
    const base = (state.resolvedApiBase || "").replace(/\/+$/, "");
    return base ? `${base}${path}` : path;
  }

  async function fetchApiJson(path, options = {}) {
    const url = buildApiUrl(path);
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `API request failed (${res.status})`);
    }
    return data;
  }

  function dedupeVideos(list) {
    const seen = new Set();
    const out = [];
    for (const v of list || []) {
      if (!v || !v.id || seen.has(v.id)) continue;
      seen.add(v.id);
      out.push(v);
    }
    return out;
  }

  function rebuildCategoryIndex() {
    state.videoCategories = new Map();
    for (const v of state.videos) {
      const cats = window.classifyVideoCategories(v, state.playlists, state.videoToPlaylists);
      state.videoCategories.set(v.id, cats);
    }
  }

  async function loadChannelData(forceRefresh = false) {
    state.error = "";
    // Instant hydration from localStorage so UI & videos appear immediately without blocking behind splash
    if (!forceRefresh && !state.videos.length) {
      const cached = safeJsonParse(CACHE_STORAGE_KEY, null);
      if (cached && Array.isArray(cached.videos) && cached.videos.length) {
        state.channel = cached.channel || state.channel;
        state.videos = dedupeVideos(cached.videos);
        state.playlists = cached.playlists || [];
        state.videoToPlaylists = cached.videoToPlaylists || {};
        state.playlistLatestVideo = cached.playlistLatestVideo || {};
        rebuildCategoryIndex();
        state.loading = false;
        hideSplash();
        render();
      } else {
        state.loading = true;
        render();
        setTimeout(hideSplash, 320); // Never freeze first-time visitors on splash screen while fetching
      }
    }

    try {
      await detectApiBase();
      const refreshSuffix = forceRefresh ? "&refresh=1" : "";

      const videosPromise = fetchApiJson(`/api/videos/all?maxPages=10${refreshSuffix}`);
      const playlistsPromise = fetchApiJson(`/api/playlists?maxResults=50${forceRefresh ? "&refresh=1" : ""}`).catch(() => ({ items: [] }));
      const mapPromise = fetchApiJson(`/api/playlist-map${forceRefresh ? "?refresh=1" : ""}`).catch(() => ({
        videoToPlaylists: {},
        playlistLatestVideo: {}
      }));
      const mediaPromise = fetchApiJson("/api/media-catalog").catch(() => ({ items: {} }));

      // Render as soon as main catalog arrives without blocking on playlist-map
      const videosRes = await videosPromise;
      state.channel = videosRes.channel || state.channel;
      state.videos = dedupeVideos(videosRes.items || []);
      state.loading = false;
      rebuildCategoryIndex();
      hideSplash();
      showBanner("");
      render();

      const [playlistsRes, mapRes, mediaRes] = await Promise.all([playlistsPromise, mapPromise, mediaPromise]);
      state.playlists = playlistsRes.items || state.playlists;
      state.videoToPlaylists = mapRes.videoToPlaylists || state.videoToPlaylists;
      state.playlistLatestVideo = mapRes.playlistLatestVideo || state.playlistLatestVideo;
      state.mediaCatalog = {
        ...(CFG.AUTHORIZED_MEDIA || {}),
        ...(mediaRes.items || {})
      };

      rebuildCategoryIndex();
      persist(CACHE_STORAGE_KEY, {
        savedAt: Date.now(),
        channel: state.channel,
        videos: state.videos,
        playlists: state.playlists,
        videoToPlaylists: state.videoToPlaylists,
        playlistLatestVideo: state.playlistLatestVideo
      });
      render();
    } catch (err) {
      state.error = err.message || "Unable to connect to the YouTube backend proxy.";
      const cached = safeJsonParse(CACHE_STORAGE_KEY, null);
      if (cached && Array.isArray(cached.videos) && cached.videos.length) {
        state.channel = cached.channel || state.channel;
        state.videos = dedupeVideos(cached.videos);
        state.playlists = cached.playlists || [];
        state.videoToPlaylists = cached.videoToPlaylists || {};
        state.playlistLatestVideo = cached.playlistLatestVideo || {};
        rebuildCategoryIndex();
        showBanner(
          `Showing cached channel data (${state.error}). Live updates will resume once backend is reachable.`,
          true
        );
      } else {
        showBanner(state.error, true);
      }
    } finally {
      state.loading = false;
      hideSplash();
      render();
    }
  }

  function hideSplash() {
    const splash = document.getElementById("splashScreen");
    if (splash && !splash.classList.contains("fade-out")) {
      splash.classList.add("fade-out");
    }
  }

  /* ---------------- Recommendations, Sorting & Filtering ---------------- */

  function getRecentlyPlayedVideos() {
    const byId = new Map(state.videos.map((v) => [v.id, v]));
    return state.recentlyPlayed
      .map((entry) => byId.get(entry.id))
      .filter(Boolean);
  }

  function getRecommendedVideos(limit = 16) {
    if (!state.videos.length) return [];
    const catScores = new Map();
    const interactedIds = new Set();

    for (const id of state.favorites) {
      interactedIds.add(id);
      for (const c of state.videoCategories.get(id) || []) {
        if (c !== "all" && c !== "long_videos" && c !== "shorts") {
          catScores.set(c, (catScores.get(c) || 0) + 4);
        }
      }
    }

    for (const col of state.collections) {
      for (const id of col.videoIds || []) {
        interactedIds.add(id);
        for (const c of state.videoCategories.get(id) || []) {
          if (c !== "all" && c !== "long_videos" && c !== "shorts") {
            catScores.set(c, (catScores.get(c) || 0) + 3);
          }
        }
      }
    }

    for (const entry of state.recentlyPlayed.slice(0, 12)) {
      interactedIds.add(entry.id);
      for (const c of state.videoCategories.get(entry.id) || []) {
        if (c !== "all" && c !== "long_videos" && c !== "shorts") {
          catScores.set(c, (catScores.get(c) || 0) + 2);
        }
      }
    }

    const scored = state.videos.map((v, idx) => {
      let score = 0;
      const cats = state.videoCategories.get(v.id) || [];
      for (const c of cats) {
        score += catScores.get(c) || 0;
      }
      // Gentle boost for popularity and freshness on the real channel
      score += Math.log10(Math.max(1, v.viewCount + 1)) * 1.1;
      score += Math.max(0, 20 - idx) * 0.12;
      if (interactedIds.has(v.id)) score -= 1.5; // prefer fresh discoveries first
      return { video: v, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.video);
  }

  function getVideosForCategory(catId) {
    if (catId === "all") return [...state.videos];
    if (catId === "latest") return [...state.videos];
    if (catId === "most_viewed") {
      return [...state.videos].sort((a, b) => b.viewCount - a.viewCount);
    }
    if (catId === "recommended") {
      return getRecommendedVideos(40);
    }
    if (catId === "recently_played") {
      return getRecentlyPlayedVideos();
    }
    return state.videos.filter((v) => (state.videoCategories.get(v.id) || []).includes(catId));
  }

  function sortVideos(list, mode) {
    const arr = [...list];
    if (mode === "most_viewed") {
      arr.sort((a, b) => b.viewCount - a.viewCount);
    } else if (mode === "oldest") {
      arr.sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
    } else if (mode === "newest" || mode === "recently_added") {
      arr.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    }
    return arr;
  }

  function getDailyDevotionalPick() {
    if (!state.videos.length) return null;
    const pool = state.videos.filter((v) => !v.isShort);
    const list = pool.length ? pool : state.videos;
    const today = new Date();
    const daySeed = today.getFullYear() * 372 + today.getMonth() * 31 + today.getDate();
    return list[daySeed % list.length];
  }

  function getFestivalSpecialVideo() {
    const keys = window.SSS_FESTIVAL_KEYS || [];
    const found = state.videos.find((v) => {
      const hay = `${v.title} ${v.description}`.toLowerCase();
      return keys.some((k) => hay.includes(k.toLowerCase()));
    });
    return found || null;
  }

  function searchVideos(query, filter) {
    let base = [...state.videos];
    if (filter === "shorts") base = base.filter((v) => v.isShort);
    else if (filter === "long") base = base.filter((v) => !v.isShort);
    else if (filter === "latest") base = sortVideos(base, "newest");
    else if (filter === "most_viewed") base = sortVideos(base, "most_viewed");
    else if (filter === "favorites") base = base.filter((v) => state.favorites.has(v.id));

    const q = query.trim().toLowerCase();
    if (!q) return base;

    const matchingCats = CATEGORIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.hindi.toLowerCase().includes(q) ||
        (c.keys || []).some((k) => q.includes(k.toLowerCase()) || k.toLowerCase().includes(q))
    ).map((c) => c.id);

    return base.filter((v) => {
      const hay = `${v.title} ${v.description} ${(v.tags || []).join(" ")}`.toLowerCase();
      if (hay.includes(q)) return true;
      const vCats = state.videoCategories.get(v.id) || [];
      return matchingCats.some((cid) => vCats.includes(cid));
    });
  }

  /* ---------------- Collections & Favorites (Login-Required Sync) ---------------- */

  function clearPrivateUserState() {
    state.favorites = new Set();
    state.collections = [];
    state.recentlyPlayed = [];
    state.progress = {};
    state.activeCollectionId = null;
    updatePlayerFavButton();
  }

  async function loadUserLibraryFromBackend() {
    if (!window.SSSAuth?.isLoggedIn()) {
      clearPrivateUserState();
      render();
      return;
    }
    try {
      const res = await window.SSSAuth.authFetch("/api/user/library");
      const lib = res.library || {};
      state.favorites = new Set(Array.isArray(lib.favorites) ? lib.favorites : []);
      state.collections = Array.isArray(lib.collections) ? lib.collections : [];
      state.recentlyPlayed = Array.isArray(lib.recentlyPlayed) ? lib.recentlyPlayed : [];
      state.progress = lib.progress && typeof lib.progress === "object" ? lib.progress : {};
      updatePlayerFavButton();
      render();
    } catch {
      // keep clean state if token invalid
    }
  }

  let _progressSyncTimer = null;
  function scheduleProgressSync() {
    if (!window.SSSAuth?.isLoggedIn()) return;
    clearTimeout(_progressSyncTimer);
    _progressSyncTimer = setTimeout(() => {
      window.SSSAuth.authFetch("/api/user/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recentlyPlayed: state.recentlyPlayed,
          progress: state.progress
        })
      }).catch(() => {});
    }, 1200);
  }

  async function syncCollectionsToBackend() {
    if (!window.SSSAuth?.isLoggedIn()) return;
    try {
      await window.SSSAuth.authFetch("/api/user/collections", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collections: state.collections })
      });
    } catch (err) {
      showToast(err.message || "Unable to save collection");
    }
  }

  function toggleFavorite(videoId) {
    if (!window.SSSAuth?.requireAuth("Please Sign In or Create an Account to save Favorites.", () => toggleFavorite(videoId))) {
      return;
    }
    const willAdd = !state.favorites.has(videoId);
    if (willAdd) {
      state.favorites.add(videoId);
      showToast("Added to Favorites");
    } else {
      state.favorites.delete(videoId);
      showToast("Removed from Favorites");
    }
    updatePlayerFavButton();
    render();
    window.SSSAuth.authFetch("/api/user/favorites/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId })
    }).catch((err) => {
      showToast(err.message || "Failed to sync favorite");
    });
  }

  function createCollection(name, initialVideoId = null) {
    if (!window.SSSAuth?.requireAuth("Please Sign In or Create an Account to create Personal Collections.")) {
      return null;
    }
    const clean = String(name || "").trim();
    if (!clean) return null;
    const col = {
      id: `col_${Date.now().toString(36)}`,
      name: clean,
      videoIds: initialVideoId ? [initialVideoId] : [],
      createdAt: new Date().toISOString()
    };
    state.collections.unshift(col);
    syncCollectionsToBackend();
    return col;
  }

  function toggleVideoInCollection(colId, videoId) {
    if (!window.SSSAuth?.requireAuth("Please Sign In to manage Collections.")) return;
    const col = state.collections.find((c) => c.id === colId);
    if (!col) return;
    if (col.videoIds.includes(videoId)) {
      col.videoIds = col.videoIds.filter((id) => id !== videoId);
      showToast(`Removed from "${col.name}"`);
    } else {
      col.videoIds.push(videoId);
      showToast(`Saved to "${col.name}"`);
    }
    syncCollectionsToBackend();
  }

  function deleteCollection(colId) {
    if (!window.SSSAuth?.requireAuth("Please Sign In to delete Collections.")) return;
    state.collections = state.collections.filter((c) => c.id !== colId);
    if (state.activeCollectionId === colId) state.activeCollectionId = null;
    syncCollectionsToBackend();
    showToast("Collection deleted");
    render();
  }

  function openCollectionModal(video) {
    if (!video) return;
    if (!window.SSSAuth?.requireAuth("Please Sign In or Create an Account to save videos to your Collections.", () => openCollectionModal(video))) {
      return;
    }
    const modal = document.getElementById("collectionModal");
    const titleEl = document.getElementById("collectionModalVideoTitle");
    const listEl = document.getElementById("collectionChecklist");
    modal.dataset.videoId = video.id;
    titleEl.textContent = video.title;

    const renderList = () => {
      listEl.innerHTML = "";
      if (!state.collections.length) {
        listEl.innerHTML = `<p class="muted" style="margin:6px 0;">No custom collections yet. Create one below!</p>`;
        return;
      }
      state.collections.forEach((col) => {
        const checked = col.videoIds.includes(video.id);
        const row = document.createElement("label");
        row.className = "col-check-row";
        row.innerHTML = `
          <span><strong>${escapeHtml(col.name)}</strong> <small class="muted">(${col.videoIds.length})</small></span>
          <input type="checkbox" ${checked ? "checked" : ""} />
        `;
        row.querySelector("input").addEventListener("change", () => {
          toggleVideoInCollection(col.id, video.id);
          renderList();
          if (state.view === "collection") render();
        });
        listEl.appendChild(row);
      });
    };

    renderList();
    modal.classList.remove("hidden");
  }

  function recordRealPlaybackStart(video) {
    if (!video || !video.id) return;
    if (!window.SSSAuth?.isLoggedIn()) return; // Video plays freely without login; cloud history saves only for signed-in users
    state.recentlyPlayed = [
      { id: video.id, playedAt: new Date().toISOString() },
      ...state.recentlyPlayed.filter((r) => r.id !== video.id)
    ].slice(0, 40);
    scheduleProgressSync();
  }

  function savePlaybackProgress(videoId, currentSec, durationSec) {
    if (!videoId || !durationSec || durationSec < 10) return;
    if (!window.SSSAuth?.isLoggedIn()) return;
    const ratio = Math.min(1, Math.max(0, currentSec / durationSec));
    state.progress[videoId] = {
      seconds: Math.floor(currentSec),
      duration: Math.floor(durationSec),
      ratio
    };
    scheduleProgressSync();
  }

  /* ---------------- Premium Video & Audio Player ---------------- */

  function openPlayer(video, queueList = state.videos, preferredMode = "mp4") {
    if (!video) return;
    state.currentVideo = video;
    state.activeQueue = queueList && queueList.length ? queueList : state.videos;
    state.playerMode = preferredMode;
    state.hasTriggeredPlayForCurrent = false;

    const overlay = document.getElementById("playerOverlay");
    overlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    const thumb = video.highThumbnailUrl || video.thumbnailUrl;
    document.getElementById("playerThumbImg").src = thumb;
    document.getElementById("playerThumbImg").alt = video.title;
    document.getElementById("playerThumbCover").classList.remove("hidden");

    document.getElementById("playerTitle").textContent = video.title;
    document.getElementById("playerSourceBadge").textContent = video.channelTitle || "Sandeep Sonic Studio";
    const idx = state.activeQueue.findIndex((v) => v.id === video.id);
    document.getElementById("playerQueuePos").textContent =
      idx >= 0 ? `Track ${idx + 1} of ${state.activeQueue.length}` : "";

    document.getElementById("playerMeta").innerHTML = `
      <span>👁 ${escapeHtml(formatViews(video.viewCount))}</span>
      <span>👍 ${escapeHtml(formatNumber(video.likeCount))} likes</span>
      <span>📅 ${escapeHtml(formatDate(video.publishedAt))}</span>
      ${video.durationSeconds ? `<span>⏱ ${escapeHtml(formatDuration(video.durationSeconds))}</span>` : ""}
    `;
    document.getElementById("playerDesc").textContent = video.description || "Official devotional release from @SandeepSonicStudio.";
    document.getElementById("openYtPlayerLink").href = video.youtubeUrl;
    document.getElementById("likeYtPlayerLink").href = video.youtubeUrl;
    document.getElementById("fallbackYtLink").href = video.youtubeUrl;

    updatePlayerFavButton();
    renderRelatedVideos(video);
    configureMediaAvailability(video);
    setPlayerMode(preferredMode, false);

    // Clear previous YT tick & stop audio if switching tracks
    clearInterval(state.ytTickTimer);
    const audio = document.getElementById("htmlAudioPlayer");
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }

  function startVideoPlayback() {
    const video = state.currentVideo;
    if (!video) return;
    document.getElementById("playerThumbCover").classList.add("hidden");
    const fallback = document.getElementById("playerFallback");

    if (video.embeddable === false) {
      fallback.classList.remove("hidden");
      return;
    }
    fallback.classList.add("hidden");

    const savedSec = state.progress[video.id]?.seconds || 0;
    const startSec = savedSec > 5 && savedSec < (video.durationSeconds || 99999) - 10 ? savedSec : 0;

    if (!window.YT || !window.YT.Player) {
      document.getElementById("ytPlayerMount").innerHTML = `
        <iframe width="100%" height="100%"
          src="https://www.youtube.com/embed/${encodeURIComponent(video.id)}?autoplay=1&rel=0&start=${startSec}"
          title="${escapeHtml(video.title)}"
          frameborder="0"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen></iframe>`;
      if (!state.hasTriggeredPlayForCurrent) {
        state.hasTriggeredPlayForCurrent = true;
        recordRealPlaybackStart(video);
      }
      if (!hasStandaloneMp3(video)) {
        document.getElementById("mp3PlayPauseBtn").textContent = "Pause Audio";
        document.getElementById("mp3StatusText").textContent = "Playing audio...";
      }
      return;
    }

    if (state.ytPlayer && typeof state.ytPlayer.loadVideoById === "function") {
      state.ytPlayer.loadVideoById({ videoId: video.id, startSeconds: startSec, suggestedQuality: "hd1080" });
      startYtProgressPolling();
      return;
    }

    state.ytPlayer = new window.YT.Player("ytPlayerMount", {
      videoId: video.id,
      playerVars: {
        autoplay: 1,
        rel: 0,
        playsinline: 1,
        start: startSec,
        modestbranding: 1
      },
      events: {
        onReady: (e) => {
          if (e.target.setPlaybackQuality) e.target.setPlaybackQuality("hd1080");
          startYtProgressPolling();
        },
        onStateChange: (e) => {
          if (e.data === window.YT.PlayerState.PLAYING) {
            if (!state.hasTriggeredPlayForCurrent) {
              state.hasTriggeredPlayForCurrent = true;
              recordRealPlaybackStart(state.currentVideo);
            }
            if (!hasStandaloneMp3(state.currentVideo)) {
              document.getElementById("mp3PlayPauseBtn").textContent = "Pause Audio";
              document.getElementById("mp3StatusText").textContent = "Playing audio...";
            }
          } else if (e.data === window.YT.PlayerState.PAUSED) {
            if (!hasStandaloneMp3(state.currentVideo)) {
              document.getElementById("mp3PlayPauseBtn").textContent = "Play Audio";
              document.getElementById("mp3StatusText").textContent = "Paused";
            }
          } else if (e.data === window.YT.PlayerState.ENDED) {
            playNextInQueue();
          }
        },
        onError: () => {
          document.getElementById("playerFallback").classList.remove("hidden");
        }
      }
    });
  }

  function hasStandaloneMp3(video) {
    return Boolean(video && state.mediaCatalog[video.id]?.mp3Url);
  }

  function startYtProgressPolling() {
    clearInterval(state.ytTickTimer);
    state.ytTickTimer = setInterval(() => {
      if (!state.ytPlayer || typeof state.ytPlayer.getCurrentTime !== "function") return;
      const cur = Number(state.ytPlayer.getCurrentTime() || 0);
      const dur = Number(state.ytPlayer.getDuration() || state.currentVideo?.durationSeconds || 0);
      if (dur > 0) {
        const pct = Math.min(100, Math.round((cur / dur) * 100));
        const timeStr = `${formatDuration(cur)} / ${formatDuration(dur)}`;
        const seek = document.getElementById("ytSeekBar");
        if (seek) seek.value = String(pct);
        const disp = document.getElementById("ytTimeDisplay");
        if (disp) disp.textContent = timeStr;
        if (!hasStandaloneMp3(state.currentVideo)) {
          const mp3Seek = document.getElementById("mp3SeekBar");
          if (mp3Seek) mp3Seek.value = String(pct);
          const mp3Disp = document.getElementById("mp3TimeDisplay");
          if (mp3Disp) mp3Disp.textContent = timeStr;
        }
        if (cur > 2 && state.currentVideo) {
          savePlaybackProgress(state.currentVideo.id, cur, dur);
        }
      }
    }, 1000);
  }

  function configureMediaAvailability(video) {
    const media = state.mediaCatalog[video.id] || null;

    // Option 2 (MP4) availability note
    const mp4Note = document.getElementById("mp4DownloadNote");
    if (media && media.mp4Url) {
      mp4Note.innerHTML = `
        <span>Authorized MP4 video file provided by Sandeep Sonic Studio.</span>
        <a href="${escapeHtml(media.mp4Url)}" download class="btn-gold-sm">Download Authorized MP4</a>
      `;
    } else {
      mp4Note.innerHTML = `
        <span>Streaming via the official YouTube embedded player. Authorized direct MP4 downloads are shown only when explicitly provided by the channel owner.</span>
        <a href="${escapeHtml(video.youtubeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-glass">Watch on YouTube</a>
      `;
    }

    // Option 1 (MP3) audio player setup
    document.getElementById("mp3ThumbImg").src = video.highThumbnailUrl || video.thumbnailUrl;
    document.getElementById("mp3TrackTitle").textContent = video.title;
    const mp3Controls = document.getElementById("mp3ControlsBox");
    const mp3Unavail = document.getElementById("mp3UnavailableBox");
    const mp3Status = document.getElementById("mp3StatusText");
    const mp3Dl = document.getElementById("mp3DownloadBtn");
    const mp3Btn = document.getElementById("mp3PlayPauseBtn");
    const mp3Seek = document.getElementById("mp3SeekBar");
    const mp3Time = document.getElementById("mp3TimeDisplay");
    const audio = document.getElementById("htmlAudioPlayer");

    mp3Controls.classList.remove("hidden");
    mp3Btn.textContent = "Play Audio";
    if (mp3Seek) mp3Seek.value = "0";
    if (mp3Time) mp3Time.textContent = `0:00 / ${video.durationSeconds ? formatDuration(video.durationSeconds) : "0:00"}`;

    if (media && media.mp3Url) {
      mp3Status.textContent = "Authorized studio MP3 audio stream ready.";
      audio.src = media.mp3Url;
      if (media.mp3Downloadable !== false) {
        mp3Dl.href = media.mp3Url;
        mp3Dl.classList.remove("hidden");
      } else {
        mp3Dl.classList.add("hidden");
      }
      mp3Unavail.classList.remove("hidden");
      mp3Unavail.innerHTML = `<span>Official authorized audio provided by Sandeep Sonic Studio.</span>`;
    } else {
      mp3Status.textContent = "Ready to play audio";
      audio.removeAttribute("src");
      mp3Dl.classList.add("hidden");
      mp3Unavail.classList.add("hidden");
      mp3Unavail.innerHTML = "";
    }
  }

  function setPlayerMode(mode, autoPlayVideo = false) {
    state.playerMode = mode;
    const mp3Tab = document.getElementById("modeMp3Btn");
    const mp4Tab = document.getElementById("modeMp4Btn");
    const mp3Stage = document.getElementById("mp3Stage");
    const mp4Stage = document.getElementById("mp4Stage");

    if (mode === "mp3") {
      mp3Tab.classList.add("active");
      mp4Tab.classList.remove("active");
      mp3Tab.setAttribute("aria-selected", "true");
      mp4Tab.setAttribute("aria-selected", "false");
      mp3Stage.classList.remove("hidden");

      if (hasStandaloneMp3(state.currentVideo)) {
        mp4Stage.classList.remove("audio-stream-dock");
        mp4Stage.classList.add("hidden");
        if (state.ytPlayer?.pauseVideo) state.ytPlayer.pauseVideo();
      } else {
        // Keep official YouTube player active in compact audio-listening dock so audio plays cleanly
        mp4Stage.classList.remove("hidden");
        mp4Stage.classList.add("audio-stream-dock");
        const isYtPlaying =
          state.ytPlayer?.getPlayerState &&
          state.ytPlayer.getPlayerState() === window.YT?.PlayerState?.PLAYING;
        if (isYtPlaying) {
          document.getElementById("mp3PlayPauseBtn").textContent = "Pause Audio";
          document.getElementById("mp3StatusText").textContent = "Playing audio...";
        }
        if (autoPlayVideo) startVideoPlayback();
      }
    } else {
      mp4Tab.classList.add("active");
      mp3Tab.classList.remove("active");
      mp4Tab.setAttribute("aria-selected", "true");
      mp3Tab.setAttribute("aria-selected", "false");
      mp4Stage.classList.remove("hidden");
      mp4Stage.classList.remove("audio-stream-dock");
      mp3Stage.classList.add("hidden");
      const audio = document.getElementById("htmlAudioPlayer");
      if (audio) audio.pause();
      if (autoPlayVideo) startVideoPlayback();
    }
  }

  function closePlayer() {
    document.getElementById("playerOverlay").classList.add("hidden");
    document.body.style.overflow = "";
    clearInterval(state.ytTickTimer);
    if (state.ytPlayer?.pauseVideo) state.ytPlayer.pauseVideo();
    const audio = document.getElementById("htmlAudioPlayer");
    if (audio) audio.pause();
    if (state.view === "home" || state.view === "recently_played" || state.view === "collection") {
      render();
    }
  }

  function playPrevInQueue() {
    if (!state.currentVideo || !state.activeQueue.length) return;
    const idx = state.activeQueue.findIndex((v) => v.id === state.currentVideo.id);
    if (idx > 0) openPlayer(state.activeQueue[idx - 1], state.activeQueue, state.playerMode);
  }

  function playNextInQueue() {
    if (!state.currentVideo || !state.activeQueue.length) return;
    const idx = state.activeQueue.findIndex((v) => v.id === state.currentVideo.id);
    if (idx >= 0 && idx + 1 < state.activeQueue.length) {
      openPlayer(state.activeQueue[idx + 1], state.activeQueue, state.playerMode);
      startVideoPlayback();
    }
  }

  function updatePlayerFavButton() {
    const btn = document.getElementById("favPlayerBtn");
    if (!btn || !state.currentVideo) return;
    const saved = state.favorites.has(state.currentVideo.id);
    btn.textContent = saved ? "♥ Saved in Favorites" : "♡ Add to Favorites";
    btn.classList.toggle("saved", saved);
  }

  function renderRelatedVideos(video) {
    const listEl = document.getElementById("relatedVideosList");
    const currentCats = new Set(state.videoCategories.get(video.id) || []);
    currentCats.delete("all");
    currentCats.delete("long_videos");
    currentCats.delete("shorts");

    const related = state.videos
      .filter((v) => v.id !== video.id)
      .map((v) => {
        const overlap = (state.videoCategories.get(v.id) || []).filter((c) => currentCats.has(c)).length;
        return { v, overlap };
      })
      .sort((a, b) => b.overlap - a.overlap || b.v.viewCount - a.v.viewCount)
      .slice(0, 14)
      .map((x) => x.v);

    document.getElementById("relatedCount").textContent = `${related.length} tracks`;
    listEl.innerHTML = "";
    related.forEach((rv) => {
      const item = document.createElement("div");
      item.className = "related-item";
      item.innerHTML = `
        <img src="${rv.thumbnailUrl || rv.highThumbnailUrl}" alt="${escapeHtml(rv.title)}" loading="lazy" />
        <div class="related-item-info">
          <h4>${escapeHtml(rv.title)}</h4>
          <span>${escapeHtml(formatViews(rv.viewCount))} • ${escapeHtml(formatDate(rv.publishedAt))}</span>
        </div>
      `;
      item.addEventListener("click", () => {
        openPlayer(rv, related, state.playerMode);
        if (state.playerMode === "mp4") startVideoPlayback();
      });
      listEl.appendChild(item);
    });
  }

  /* ---------------- Cards & Reusable Section Builders ---------------- */

  function shareVideoOnWhatsApp(video) {
    if (!video) return;
    const text = encodeURIComponent(`🙏 ${video.title}\nSandeep Sonic Studio\n${video.youtubeUrl}`);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  }

  function thumbSrc(video) {
    return video?.highThumbnailUrl || video?.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(video?.id || "")}/hqdefault.jpg`;
  }

  function thumbFallbackAttr(video) {
    const fb = video?.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(video?.id || "")}/hqdefault.jpg`;
    return `onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${escapeHtml(fb)}';}"`;
  }

  function renderVideoCard(video, queueList, opts = {}) {
    const { rank = null, showProgress = false, isShortStyle = false } = opts;
    const thumb = thumbSrc(video);
    const isFav = state.favorites.has(video.id);
    const prog = state.progress[video.id];
    const cats = (state.videoCategories.get(video.id) || [])
      .filter((c) => !["all", "long_videos", "shorts"].includes(c))
      .slice(0, 2)
      .map((cid) => CATEGORIES.find((c) => c.id === cid)?.name)
      .filter(Boolean);

    const card = document.createElement("article");
    card.className = `video-card ${isShortStyle || video.isShort ? "is-short" : ""}`;
    card.innerHTML = `
      <div class="thumb-wrap">
        <img src="${thumb}" ${thumbFallbackAttr(video)} alt="${escapeHtml(video.title)}" loading="lazy" />
        ${rank ? `<span class="rank-badge">#${rank}</span>` : ""}
        ${video.isShort ? `<span class="short-badge">SHORT</span>` : ""}
        ${video.durationSeconds ? `<span class="duration-badge">${formatDuration(video.durationSeconds)}</span>` : ""}
        <div class="thumb-play-circle" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
        </div>
        ${showProgress && prog ? `<div class="progress-line"><span style="width:${Math.round(prog.ratio * 100)}%"></span></div>` : ""}
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(video.title)}</h3>
        <div class="card-meta">${escapeHtml(formatViews(video.viewCount))} • ${escapeHtml(formatDate(video.publishedAt))}</div>
        ${cats.length ? `<div class="card-tags">${cats.map((c) => `<span class="card-tag">${escapeHtml(c)}</span>`).join("")}</div>` : ""}
        <div class="card-actions">
          <button type="button" class="btn-gold-sm play-btn">▶ Play</button>
          <button type="button" class="card-btn fav-btn ${isFav ? "saved" : ""}" title="Favorite">${isFav ? "♥" : "♡"}</button>
          <button type="button" class="card-btn col-btn" title="Add to Collection">＋</button>
          <button type="button" class="card-btn wa-btn" title="Share on WhatsApp" aria-label="Share on WhatsApp"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.93 9.93 0 0 0-8.48 15.13L2 22l5-1.31A9.93 9.93 0 1 0 12.04 2Zm5.78 14.07c-.24.67-1.4 1.29-1.94 1.37-.5.08-1.13.11-1.82-.11a16.7 16.7 0 0 1-1.65-.61c-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.12 1.02-2.41c.26-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.83 2.02.9 2.17.08.15.13.32.03.52-.1.2-.15.32-.3.5-.14.17-.31.38-.44.51-.14.14-.3.3-.13.59.18.29.78 1.28 1.67 2.07 1.15 1.02 2.12 1.34 2.41 1.49.29.15.46.12.63-.07.18-.2.73-.85.93-1.14.2-.29.39-.24.66-.14.27.1 1.7.8 1.99.95.29.14.49.22.56.34.07.12.07.69-.17 1.36Z"/></svg></button>
        </div>
      </div>
    `;

    const triggerPlay = () => {
      openPlayer(video, queueList, "mp4");
      startVideoPlayback();
    };
    card.querySelector(".thumb-wrap").addEventListener("click", triggerPlay);
    card.querySelector(".card-title").addEventListener("click", triggerPlay);
    card.querySelector(".play-btn").addEventListener("click", triggerPlay);
    card.querySelector(".fav-btn").addEventListener("click", () => toggleFavorite(video.id));
    card.querySelector(".col-btn").addEventListener("click", () => openCollectionModal(video));
    card.querySelector(".wa-btn").addEventListener("click", () => shareVideoOnWhatsApp(video));
    return card;
  }

  function renderSectionHeader(title, subtitle, actionLabel = "", onAction = null) {
    const head = document.createElement("div");
    head.className = "section-head";
    head.innerHTML = `
      <div class="section-title-group">
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
      </div>
    `;
    if (actionLabel && onAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-glass";
      btn.textContent = actionLabel;
      btn.addEventListener("click", onAction);
      head.appendChild(btn);
    }
    return head;
  }

  function renderGridSection(title, subtitle, videos, options = {}) {
    const { actionLabel, onAction, ranked = false, showProgress = false, shortLayout = false } = options;
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.appendChild(renderSectionHeader(title, subtitle, actionLabel, onAction));

    const grid = document.createElement("div");
    grid.className = shortLayout ? "shorts-grid" : "video-grid";
    videos.forEach((v, idx) => {
      grid.appendChild(
        renderVideoCard(v, videos, {
          rank: ranked ? idx + 1 : null,
          showProgress,
          isShortStyle: shortLayout
        })
      );
    });
    sec.appendChild(grid);
    return sec;
  }

  function renderCarouselSection(title, subtitle, videos, options = {}) {
    const { actionLabel, onAction, isShorts = false } = options;
    const sec = document.createElement("section");
    sec.className = "section-block carousel-wrap";

    const head = renderSectionHeader(title, subtitle, actionLabel, onAction);
    const navWrap = document.createElement("div");
    navWrap.className = "carousel-controls";
    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn-icon-glass";
    prevBtn.textContent = "‹";
    prevBtn.setAttribute("aria-label", "Scroll Left");
    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn-icon-glass";
    nextBtn.textContent = "›";
    nextBtn.setAttribute("aria-label", "Scroll Right");
    navWrap.append(prevBtn, nextBtn);
    head.appendChild(navWrap);
    sec.appendChild(head);

    const rail = document.createElement("div");
    rail.className = `horizontal-rail ${isShorts ? "shorts-rail" : ""}`;
    videos.forEach((v) => {
      rail.appendChild(renderVideoCard(v, videos, { isShortStyle: isShorts }));
    });
    prevBtn.addEventListener("click", () => rail.scrollBy({ left: -340, behavior: "smooth" }));
    nextBtn.addEventListener("click", () => rail.scrollBy({ left: 340, behavior: "smooth" }));
    sec.appendChild(rail);
    return sec;
  }

  /* ---------------- Views ---------------- */

  function renderHome(root) {
    const ch = state.channel;
    const latestVideo = state.videos[0] || null;
    const logoSrc = "assets/logo.jpg";

    // Hero Section
    const hero = document.createElement("section");
    hero.className = "hero-section";
    hero.innerHTML = `
      <div class="hero-ornament-bar">
        <span>ॐ श्री गणेशाय नमः • भक्ति संगीत संसार</span>
        <span>Official YouTube Platform • @SandeepSonicStudio</span>
      </div>
      <div class="hero-grid">
        <div class="hero-copy">
          <div class="hero-identity">
            <div class="hero-logo-ring">
              <img src="${logoSrc}" alt="Sandeep Sonic Studio Logo" />
            </div>
            <div>
              <span class="pill-gold">Official Bhakti Music Platform</span>
              <div class="muted" style="font-size:0.84rem;margin-top:4px;">${escapeHtml(ch?.title || "Sandeep Sonic Studio")} • @SandeepSonicStudio</div>
            </div>
          </div>
          <h1>Sacred Bhajans, Aarti &amp; Devotional Music</h1>
          <p class="hero-subtitle">
            Experience divine Bhajans, Chalisa, Mantra, Kirtan, and traditional devotional Lokgeet streamed directly from the official Sandeep Sonic Studio YouTube channel.
          </p>
          ${ch ? `
          <div class="hero-stats-strip">
            <div class="hero-stat-pill"><strong>${escapeHtml(formatNumber(ch.subscriberCount))}</strong> Subscribers</div>
            <div class="hero-stat-pill"><strong>${escapeHtml(formatNumber(ch.videoCount))}</strong> Videos</div>
            <div class="hero-stat-pill"><strong>${escapeHtml(formatNumber(ch.viewCount))}</strong> Total Views</div>
            <div class="hero-stat-pill"><strong>${escapeHtml(formatNumber(state.playlists.length))}</strong> Playlists</div>
          </div>` : ""}
          <div class="hero-actions">
            <button type="button" class="btn-gold" id="heroPlayLatestBtn" ${!latestVideo ? "disabled" : ""}>
              ▶ Play Latest Upload
            </button>
            <button type="button" class="btn-glass" id="heroExploreBtn">Explore Music</button>
            <a class="btn-subscribe" data-yt-subscribe-btn data-default-label="Subscribe on YouTube" href="${escapeHtml(CFG.SUBSCRIBE_URL || "https://www.youtube.com/@SandeepSonicStudio?sub_confirmation=1")}" target="_blank" rel="noopener noreferrer">
              Subscribe on YouTube
            </a>
          </div>
        </div>
        <div id="heroFeaturedSlot"></div>
      </div>
    `;

    hero.querySelector("#heroExploreBtn").addEventListener("click", () => navigateTo("all"));
    hero.querySelector("#heroPlayLatestBtn").addEventListener("click", () => {
      if (latestVideo) {
        openPlayer(latestVideo, state.videos, "mp4");
        startVideoPlayback();
      }
    });

    const featuredSlot = hero.querySelector("#heroFeaturedSlot");
    if (latestVideo) {
      const fCard = document.createElement("div");
      fCard.className = "hero-featured-card";
      fCard.innerHTML = `
        <div class="hero-featured-thumb">
          <img src="${latestVideo.highThumbnailUrl || latestVideo.thumbnailUrl}" alt="${escapeHtml(latestVideo.title)}" />
          <span class="hero-featured-badge">Featured Latest Release</span>
          <div class="thumb-play-circle">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
        <div class="hero-featured-info">
          <h3>${escapeHtml(latestVideo.title)}</h3>
          <div class="card-meta">${escapeHtml(formatViews(latestVideo.viewCount))} • ${escapeHtml(formatDate(latestVideo.publishedAt))}</div>
        </div>
      `;
      fCard.addEventListener("click", () => {
        openPlayer(latestVideo, state.videos, "mp4");
        startVideoPlayback();
      });
      featuredSlot.appendChild(fCard);
    }
    root.appendChild(hero);

    if (state.loading && !state.videos.length) {
      const loadBox = document.createElement("div");
      loadBox.className = "glass-panel";
      loadBox.innerHTML = `<h3>Loading @SandeepSonicStudio Catalog...</h3><p class="muted">Fetching live videos, playlists, Shorts, and statistics from YouTube.</p>`;
      root.appendChild(loadBox);
      return;
    }

    if (!state.videos.length) {
      const errBox = document.createElement("div");
      errBox.className = "glass-panel";
      errBox.innerHTML = `
        <h3>Unable to Load Live YouTube Channel Videos</h3>
        <p class="muted">${escapeHtml(state.error || "Please check your Cloudflare Worker backend connection or retry.")}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;">
          <button type="button" class="btn-gold" id="emptyRetryBtn">Retry Connection</button>
          <button type="button" class="btn-glass" id="emptySettingsBtn">Backend Settings</button>
        </div>
      `;
      errBox.querySelector("#emptyRetryBtn").addEventListener("click", () => loadChannelData(true));
      errBox.querySelector("#emptySettingsBtn").addEventListener("click", () => navigateTo("settings"));
      root.appendChild(errBox);
      return;
    }

    // Daily Devotional Recommendation & Festival Special
    const dailyPick = getDailyDevotionalPick();
    const festivalPick = getFestivalSpecialVideo();
    if (dailyPick || festivalPick) {
      const spot = document.createElement("section");
      spot.className = "spotlight-grid";
      if (dailyPick) {
        const c = document.createElement("div");
        c.className = "spotlight-card";
        c.innerHTML = `
          <img class="spotlight-thumb" src="${dailyPick.thumbnailUrl || dailyPick.highThumbnailUrl}" alt="${escapeHtml(dailyPick.title)}" />
          <div class="spotlight-body">
            <span class="pill-gold">Daily Devotional Pick</span>
            <h3>${escapeHtml(dailyPick.title)}</h3>
            <div class="card-meta">${escapeHtml(formatViews(dailyPick.viewCount))}</div>
          </div>
        `;
        c.addEventListener("click", () => {
          openPlayer(dailyPick, state.videos, "mp4");
          startVideoPlayback();
        });
        spot.appendChild(c);
      }
      if (festivalPick) {
        const c = document.createElement("div");
        c.className = "spotlight-card";
        c.innerHTML = `
          <img class="spotlight-thumb" src="${festivalPick.thumbnailUrl || festivalPick.highThumbnailUrl}" alt="${escapeHtml(festivalPick.title)}" />
          <div class="spotlight-body">
            <span class="pill-gold">Festival Special Bhajan</span>
            <h3>${escapeHtml(festivalPick.title)}</h3>
            <div class="card-meta">${escapeHtml(formatDate(festivalPick.publishedAt))}</div>
          </div>
        `;
        c.addEventListener("click", () => {
          openPlayer(festivalPick, state.videos, "mp4");
          startVideoPlayback();
        });
        spot.appendChild(c);
      }
      root.appendChild(spot);
    }

    // SECTION A: Latest Upload
    if (latestVideo) {
      const secA = document.createElement("section");
      secA.className = "section-block";
      secA.appendChild(renderSectionHeader("Latest Upload", "Most recently published release on @SandeepSonicStudio", "All Latest", () => navigateTo("latest")));
      const cardA = document.createElement("div");
      cardA.className = "latest-feature-card";
      cardA.innerHTML = `
        <div class="latest-feature-media">
          <img src="${latestVideo.highThumbnailUrl || latestVideo.thumbnailUrl}" alt="${escapeHtml(latestVideo.title)}" />
          ${latestVideo.durationSeconds ? `<span class="duration-badge">${formatDuration(latestVideo.durationSeconds)}</span>` : ""}
          <div class="thumb-play-circle">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
        <div class="latest-feature-body">
          <span class="pill-gold" style="width:max-content;">Published ${escapeHtml(formatDate(latestVideo.publishedAt))}</span>
          <h3>${escapeHtml(latestVideo.title)}</h3>
          <p class="latest-feature-desc">${escapeHtml(latestVideo.description || "")}</p>
          <div class="card-meta">${escapeHtml(formatViews(latestVideo.viewCount))} • ${escapeHtml(formatNumber(latestVideo.likeCount))} likes</div>
          <div class="hero-actions" style="margin-top:6px;">
            <button type="button" class="btn-gold" id="secAPlayBtn">▶ Play Now</button>
            <button type="button" class="btn-glass" id="secAFavBtn">${state.favorites.has(latestVideo.id) ? "♥ Saved" : "♡ Favorite"}</button>
            <button type="button" class="btn-glass wa-share-pill" id="secAWaBtn">WhatsApp Share</button>
          </div>
        </div>
      `;
      const playA = () => {
        openPlayer(latestVideo, state.videos, "mp4");
        startVideoPlayback();
      };
      cardA.querySelector(".latest-feature-media").addEventListener("click", playA);
      cardA.querySelector("#secAPlayBtn").addEventListener("click", playA);
      cardA.querySelector("#secAFavBtn").addEventListener("click", () => toggleFavorite(latestVideo.id));
      cardA.querySelector("#secAWaBtn").addEventListener("click", () => shareVideoOnWhatsApp(latestVideo));
      secA.appendChild(cardA);
      root.appendChild(secA);
    }

    // SECTION B: Continue Listening
    const continueList = getRecentlyPlayedVideos();
    const secB = document.createElement("section");
    secB.className = "section-block";
    secB.appendChild(
      renderSectionHeader(
        "Continue Listening",
        "Resume your recently played devotional tracks",
        continueList.length ? "History" : "",
        continueList.length ? () => navigateTo("recently_played") : null
      )
    );
    if (continueList.length) {
      const gridB = document.createElement("div");
      gridB.className = "video-grid";
      continueList.slice(0, 4).forEach((v) =>
        gridB.appendChild(renderVideoCard(v, continueList, { showProgress: true }))
      );
      secB.appendChild(gridB);
    } else {
      const emptyB = document.createElement("div");
      emptyB.className = "glass-panel";
      emptyB.style.marginBottom = "0";
      emptyB.innerHTML = `<p class="muted" style="margin:0;">Start playing any Bhajan or Aarti above — your listening progress will appear here automatically.</p>`;
      secB.appendChild(emptyB);
    }
    root.appendChild(secB);

    // SECTION C: Most Viewed
    const mostViewed = sortVideos(state.videos, "most_viewed").slice(0, 8);
    if (mostViewed.length) {
      root.appendChild(
        renderGridSection(
          "Most Viewed",
          "Ranked by real YouTube view counts on @SandeepSonicStudio",
          mostViewed,
          { ranked: true, actionLabel: "View Rankings", onAction: () => navigateTo("most_viewed") }
        )
      );
    }

    // SECTION D: Recommended For You
    const recommended = getRecommendedVideos(8);
    if (recommended.length) {
      root.appendChild(
        renderGridSection(
          "Recommended For You",
          "Curated from real channel videos matching your listening & favorite preferences",
          recommended,
          { actionLabel: "More Picks", onAction: () => navigateTo("recommended") }
        )
      );
    }

    // SECTION E: New Releases
    root.appendChild(
      renderGridSection(
        "New Releases",
        "Chronological new uploads from Sandeep Sonic Studio",
        state.videos.slice(0, 8),
        { actionLabel: "View All", onAction: () => navigateTo("latest") }
      )
    );

    // SECTION F: Shorts Collection
    const shorts = state.videos.filter((v) => v.isShort);
    if (shorts.length) {
      root.appendChild(
        renderCarouselSection(
          "Shorts Collection",
          "Quick devotional Shorts from @SandeepSonicStudio",
          shorts.slice(0, 14),
          { isShorts: true, actionLabel: `All Shorts (${shorts.length})`, onAction: () => navigateTo("shorts") }
        )
      );
    }

    // SECTION G: Full-Length Bhakti Geet (Horizontal Carousel)
    const longVideos = state.videos.filter((v) => !v.isShort);
    if (longVideos.length) {
      root.appendChild(
        renderCarouselSection(
          "Full-Length Bhakti Geet",
          "Complete devotional songs, Kathas & Bhajans",
          longVideos.slice(0, 14),
          { actionLabel: `All Long Videos (${longVideos.length})`, onAction: () => navigateTo("long_videos") }
        )
      );
    }

    // SECTION H: Popular Bhakti Categories
    const catSec = document.createElement("section");
    catSec.className = "section-block";
    catSec.appendChild(
      renderSectionHeader("Popular Bhakti Categories", "Automatically classified from real titles, tags & playlists", "Browse All", () => navigateTo("categories"))
    );
    const catGrid = document.createElement("div");
    catGrid.className = "category-grid";
    CATEGORIES.filter((c) => c.id !== "all").forEach((cat) => {
      const count = getVideosForCategory(cat.id).length;
      if (!count && cat.id !== "recently_played") return; // No empty fake categories
      if (cat.id === "recently_played" && !count) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "category-card";
      btn.innerHTML = `
        <div class="category-card-top">
          <span class="cat-icon-badge">ॐ</span>
          <span class="cat-count-pill">${count}</span>
        </div>
        <strong>${escapeHtml(cat.name)}</strong>
        <span class="cat-hindi">${escapeHtml(cat.hindi)}</span>
      `;
      btn.addEventListener("click", () => {
        state.selectedCategory = cat.id;
        navigateTo("category_detail");
      });
      catGrid.appendChild(btn);
    });
    catSec.appendChild(catGrid);
    root.appendChild(catSec);

    // SECTION I: My Playlists
    if (state.playlists.length) {
      const plSec = document.createElement("section");
      plSec.className = "section-block";
      plSec.appendChild(
        renderSectionHeader("My Playlists", "Official YouTube playlists from @SandeepSonicStudio", `All Playlists (${state.playlists.length})`, () => navigateTo("playlists"))
      );
      const plGrid = document.createElement("div");
      plGrid.className = "video-grid";
      state.playlists.slice(0, 8).forEach((pl) => plGrid.appendChild(renderPlaylistCard(pl)));
      plSec.appendChild(plGrid);
      root.appendChild(plSec);
    }

    // SECTION J: Recently Added (Unexplored uploads)
    const playedSet = new Set(state.recentlyPlayed.map((r) => r.id));
    const unexplored = state.videos.filter((v) => !playedSet.has(v.id)).slice(0, 8);
    if (unexplored.length) {
      root.appendChild(
        renderGridSection(
          "Recently Added",
          "Recent channel uploads you have not explored yet",
          unexplored,
          { actionLabel: "Explore All", onAction: () => navigateTo("all") }
        )
      );
    }

    // Channel Analytics & Real YouTube Statistics
    if (ch) {
      const statsSec = document.createElement("section");
      statsSec.className = "section-block";
      statsSec.appendChild(renderSectionHeader("Channel & YouTube Statistics", "Live public figures from @SandeepSonicStudio"));
      statsSec.innerHTML += `
        <div class="stats-grid">
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.subscriberCount))}</div><div class="stat-label">YouTube Subscribers</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.viewCount))}</div><div class="stat-label">Total Channel Views</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.videoCount))}</div><div class="stat-label">Published Videos</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(state.playlists.length))}</div><div class="stat-label">Official Playlists</div></div>
        </div>
      `;
      root.appendChild(statsSec);
    }
  }

  function renderPlaylistCard(pl) {
    const latestVidId = state.playlistLatestVideo[pl.id];
    const latestVid = latestVidId ? state.videos.find((v) => v.id === latestVidId) : null;
    const card = document.createElement("article");
    card.className = "playlist-card";
    card.innerHTML = `
      <div class="thumb-wrap">
        <img src="${pl.thumbnailUrl || latestVid?.highThumbnailUrl || "assets/logo.jpg"}" alt="${escapeHtml(pl.title)}" loading="lazy" />
        <span class="playlist-count-overlay">${pl.itemCount} videos</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${escapeHtml(pl.title)}</h3>
        ${pl.description ? `<div class="card-meta" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(pl.description)}</div>` : ""}
        ${latestVid ? `<div class="card-meta">Latest: ${escapeHtml(latestVid.title)}</div>` : ""}
        <div class="card-actions">
          <button type="button" class="btn-gold-sm open-pl-btn">▶ Play Playlist</button>
          <a class="card-btn" href="${escapeHtml(pl.youtubeUrl)}" target="_blank" rel="noopener noreferrer">YouTube</a>
        </div>
      </div>
    `;
    const openPl = () => openPlaylistDetail(pl);
    card.querySelector(".thumb-wrap").addEventListener("click", openPl);
    card.querySelector(".open-pl-btn").addEventListener("click", openPl);
    return card;
  }

  async function openPlaylistDetail(pl) {
    state.activePlaylistDetail = { playlist: pl, items: [], loading: true, error: "" };
    state.view = "playlist_detail";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      const res = await fetchApiJson(`/api/playlists/${encodeURIComponent(pl.id)}/items?maxResults=50`);
      state.activePlaylistDetail.items = dedupeVideos(res.items || []);
    } catch (err) {
      state.activePlaylistDetail.error = err.message || "Unable to load playlist items.";
    } finally {
      state.activePlaylistDetail.loading = false;
      render();
    }
  }

  function renderAuthGatePanel(title, description) {
    const panel = document.createElement("div");
    panel.className = "glass-panel";
    panel.style.maxWidth = "640px";
    panel.innerHTML = `
      <span class="pill-gold">Account Required</span>
      <h3 style="margin:10px 0 6px;">${escapeHtml(title)}</h3>
      <p class="muted" style="margin:0 0 14px;">${escapeHtml(description)}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn-gold" id="authGateLoginBtn">🔐 Sign In / Create Account</button>
        <button type="button" class="btn-glass" id="authGateWatchVideosBtn">▶ Continue Watching Videos Without Login</button>
      </div>
    `;
    panel.querySelector("#authGateLoginBtn").addEventListener("click", () => {
      window.SSSAuth?.openAuthModal({ mode: "login", reason: description });
    });
    panel.querySelector("#authGateWatchVideosBtn").addEventListener("click", () => navigateTo("home"));
    return panel;
  }

  function renderCategoryListing(root, catId) {
    const cat = CATEGORIES.find((c) => c.id === catId) || CATEGORIES[0];
    if (cat.id === "recently_played" && !window.SSSAuth?.isLoggedIn()) {
      const headSec = document.createElement("section");
      headSec.className = "section-block";
      headSec.appendChild(renderSectionHeader(cat.name, `${cat.hindi} • ${cat.description}`));
      headSec.appendChild(
        renderAuthGatePanel(
          "Sign In to View Recently Played History",
          "Watching videos is always free without login. Sign in to view and sync your personal playback history."
        )
      );
      root.appendChild(headSec);
      return;
    }
    const rawList = getVideosForCategory(cat.id);
    const effectiveSort =
      cat.id === "most_viewed" && state.sortMode === "newest" ? "most_viewed" : state.sortMode;
    const items = cat.id === "recently_played" ? rawList : sortVideos(rawList, effectiveSort);

    const headSec = document.createElement("section");
    headSec.className = "section-block";
    headSec.appendChild(
      renderSectionHeader(`${cat.name} (${items.length})`, `${cat.hindi} • ${cat.description}`, "All Categories", () => navigateTo("categories"))
    );

    const toolbar = document.createElement("div");
    toolbar.className = "toolbar-row";
    toolbar.innerHTML = `
      <div class="muted" style="font-size:0.86rem;">Showing <strong>${items.length}</strong> real channel videos</div>
      <select class="sort-select" id="catSortSelect" aria-label="Sort videos">
        <option value="newest" ${effectiveSort === "newest" ? "selected" : ""}>Newest First</option>
        <option value="most_viewed" ${effectiveSort === "most_viewed" ? "selected" : ""}>Most Viewed</option>
        <option value="oldest" ${effectiveSort === "oldest" ? "selected" : ""}>Oldest First</option>
        <option value="recently_added" ${effectiveSort === "recently_added" ? "selected" : ""}>Recently Added</option>
      </select>
    `;
    toolbar.querySelector("#catSortSelect").addEventListener("change", (e) => {
      state.sortMode = e.target.value;
      render();
    });
    headSec.appendChild(toolbar);

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "glass-panel";
      empty.innerHTML = `<p class="muted" style="margin:0;">No videos currently match "${escapeHtml(cat.name)}". Explore All Videos or Search Music to discover more.</p>`;
      headSec.appendChild(empty);
    } else {
      const grid = document.createElement("div");
      grid.className = cat.id === "shorts" ? "shorts-grid" : "video-grid";
      items.forEach((v, idx) => {
        grid.appendChild(
          renderVideoCard(v, items, {
            rank: cat.id === "most_viewed" ? idx + 1 : null,
            showProgress: cat.id === "recently_played",
            isShortStyle: cat.id === "shorts"
          })
        );
      });
      headSec.appendChild(grid);
    }
    root.appendChild(headSec);
  }

  function renderAllCategoriesView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.appendChild(renderSectionHeader("All Devotional Categories", "23 automatic smart categories from @SandeepSonicStudio"));
    const grid = document.createElement("div");
    grid.className = "category-grid";
    CATEGORIES.forEach((cat) => {
      const count = getVideosForCategory(cat.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `category-card ${state.selectedCategory === cat.id ? "active" : ""}`;
      btn.innerHTML = `
        <div class="category-card-top">
          <span class="cat-icon-badge">ॐ</span>
          <span class="cat-count-pill">${count}</span>
        </div>
        <strong>${escapeHtml(cat.name)}</strong>
        <span class="cat-hindi">${escapeHtml(cat.hindi)}</span>
        <span class="muted" style="font-size:0.76rem;">${escapeHtml(cat.description)}</span>
      `;
      btn.addEventListener("click", () => {
        state.selectedCategory = cat.id;
        navigateTo("category_detail");
      });
      grid.appendChild(btn);
    });
    sec.appendChild(grid);
    root.appendChild(sec);
  }

  function createEmptyPanel(text) {
    const div = document.createElement("div");
    div.className = "glass-panel";
    const p = document.createElement("p");
    p.className = "muted";
    p.style.margin = "0";
    p.textContent = text;
    div.appendChild(p);
    return div;
  }

  function renderPlaylistsView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.appendChild(renderSectionHeader(`Official YouTube Playlists (${state.playlists.length})`, "Retrieved directly from @SandeepSonicStudio"));
    if (!state.playlists.length) {
      sec.appendChild(createEmptyPanel("No public playlists found or backend is still loading."));
    } else {
      const grid = document.createElement("div");
      grid.className = "video-grid";
      state.playlists.forEach((pl) => grid.appendChild(renderPlaylistCard(pl)));
      sec.appendChild(grid);
    }
    root.appendChild(sec);
  }

  function renderPlaylistDetailView(root) {
    const detail = state.activePlaylistDetail;
    if (!detail) return renderPlaylistsView(root);
    const { playlist, items, loading, error } = detail;

    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.innerHTML = `
      <div class="glass-panel">
        <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
          <img src="${playlist.thumbnailUrl || "assets/logo.jpg"}" alt="${escapeHtml(playlist.title)}" style="width:200px;aspect-ratio:16/9;object-fit:cover;border-radius:14px;" />
          <div style="flex:1;min-width:220px;">
            <span class="pill-gold">Official Playlist • ${playlist.itemCount} videos</span>
            <h2 style="margin:8px 0 6px;">${escapeHtml(playlist.title)}</h2>
            <p class="muted" style="margin:0 0 12px;">${escapeHtml(playlist.description || "Official devotional playlist from @SandeepSonicStudio")}</p>
            <div class="hero-actions">
              <button type="button" class="btn-gold" id="playAllPlBtn" ${!items.length ? "disabled" : ""}>▶ Play All in Order</button>
              <button type="button" class="btn-glass" id="backPlBtn">← All Playlists</button>
              <a class="btn-glass" href="${escapeHtml(playlist.youtubeUrl)}" target="_blank" rel="noopener noreferrer">Open on YouTube</a>
            </div>
          </div>
        </div>
      </div>
    `;
    sec.querySelector("#backPlBtn").addEventListener("click", () => navigateTo("playlists"));
    sec.querySelector("#playAllPlBtn").addEventListener("click", () => {
      if (items.length) {
        openPlayer(items[0], items, "mp4");
        startVideoPlayback();
      }
    });

    if (loading) {
      sec.appendChild(createEmptyPanel("Loading playlist tracks..."));
    } else if (error) {
      sec.appendChild(createEmptyPanel(error));
    } else {
      const grid = document.createElement("div");
      grid.className = "video-grid";
      items.forEach((v, idx) => grid.appendChild(renderVideoCard(v, items, { rank: idx + 1 })));
      sec.appendChild(grid);
    }
    root.appendChild(sec);
  }

  function renderCollectionView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.appendChild(renderSectionHeader("My Collection & Library", "Your saved Favorites, Bhajans, Recently Played & Personal Playlists"));
    if (!window.SSSAuth?.isLoggedIn()) {
      sec.appendChild(
        renderAuthGatePanel(
          "Sign In to Access Your Personal Library",
          "Sign in with Google or verified Email OTP to save Favorites, create Custom Playlists, and sync Recently Played songs across Website and Android App. Videos remain free to play without login."
        )
      );
      root.appendChild(sec);
      return;
    }
    const byId = new Map(state.videos.map((v) => [v.id, v]));
    const favVideos = [...state.favorites].map((id) => byId.get(id)).filter(Boolean);
    const recentVideos = getRecentlyPlayedVideos();

    const toolbar = document.createElement("div");
    toolbar.className = "toolbar-row";
    toolbar.innerHTML = `
      <div class="filter-chips">
        <button type="button" class="filter-chip ${state.collectionTab === "favorites" ? "active" : ""}" data-ctab="favorites">Favorite Songs (${favVideos.length})</button>
        <button type="button" class="filter-chip ${state.collectionTab === "saved" ? "active" : ""}" data-ctab="saved">Saved Bhajans (${favVideos.filter((v) => !v.isShort).length})</button>
        <button type="button" class="filter-chip ${state.collectionTab === "recent" ? "active" : ""}" data-ctab="recent">Recently Played (${recentVideos.length})</button>
        <button type="button" class="filter-chip ${state.collectionTab === "playlists" ? "active" : ""}" data-ctab="playlists">My Custom Playlists (${state.collections.length})</button>
      </div>
      <form id="inlineCreateColForm" style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="text" id="inlineColInput" class="form-control" style="width:210px;padding:7px 12px;" placeholder="New collection name..." required maxlength="60" />
        <button type="submit" class="btn-gold-sm">+ Create Collection</button>
      </form>
    `;
    toolbar.querySelectorAll("[data-ctab]").forEach((b) => {
      b.addEventListener("click", () => {
        state.collectionTab = b.dataset.ctab;
        render();
      });
    });
    toolbar.querySelector("#inlineCreateColForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = toolbar.querySelector("#inlineColInput");
      if (createCollection(input.value)) {
        input.value = "";
        state.collectionTab = "playlists";
        showToast("Collection created");
        render();
      }
    });
    sec.appendChild(toolbar);

    if (state.collectionTab === "favorites" || state.collectionTab === "saved") {
      const list = state.collectionTab === "saved" ? favVideos.filter((v) => !v.isShort) : favVideos;
      if (!list.length) {
        sec.appendChild(createEmptyPanel("No saved favorites yet. Tap ♡ on any video to save it here."));
      } else {
        const grid = document.createElement("div");
        grid.className = "video-grid";
        list.forEach((v) => grid.appendChild(renderVideoCard(v, list)));
        sec.appendChild(grid);
      }
    } else if (state.collectionTab === "recent") {
      if (!recentVideos.length) {
        sec.appendChild(createEmptyPanel("No playback history yet. Play any Bhajan to see it here."));
      } else {
        const grid = document.createElement("div");
        grid.className = "video-grid";
        recentVideos.forEach((v) => grid.appendChild(renderVideoCard(v, recentVideos, { showProgress: true })));
        sec.appendChild(grid);
      }
    } else {
      if (!state.collections.length) {
        sec.appendChild(createEmptyPanel('Create your first custom playlist above (e.g., "Morning Shiv Aarti" or "Navratri Special").'));
      } else {
        state.collections.forEach((col) => {
          const items = (col.videoIds || []).map((id) => byId.get(id)).filter(Boolean);
          const box = document.createElement("div");
          box.className = "glass-panel";
          box.innerHTML = `
            <div class="section-head" style="margin-bottom:10px;">
              <div>
                <h3 style="margin:0;">${escapeHtml(col.name)}</h3>
                <span class="muted" style="font-size:0.82rem;">${items.length} saved ${items.length === 1 ? "video" : "videos"}</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn-gold-sm play-col-btn" ${!items.length ? "disabled" : ""}>▶ Play Collection</button>
                <button type="button" class="btn-glass del-col-btn">Delete</button>
              </div>
            </div>
          `;
          box.querySelector(".play-col-btn").addEventListener("click", () => {
            if (items.length) {
              openPlayer(items[0], items, "mp4");
              startVideoPlayback();
            }
          });
          box.querySelector(".del-col-btn").addEventListener("click", () => deleteCollection(col.id));

          if (items.length) {
            const g = document.createElement("div");
            g.className = "video-grid";
            items.forEach((v) => {
              const card = renderVideoCard(v, items);
              const rm = document.createElement("button");
              rm.type = "button";
              rm.className = "card-btn";
              rm.textContent = "Remove";
              rm.addEventListener("click", () => {
                toggleVideoInCollection(col.id, v.id);
                render();
              });
              card.querySelector(".card-actions").appendChild(rm);
              g.appendChild(card);
            });
            box.appendChild(g);
          } else {
            const note = document.createElement("p");
            note.className = "muted";
            note.style.margin = "0";
            note.textContent = "Empty collection — click ＋ on any video card to add tracks.";
            box.appendChild(note);
          }
          sec.appendChild(box);
        });
      }
    }
    root.appendChild(sec);
  }

  function renderSearchView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.appendChild(renderSectionHeader("Search Devotional Music", "Find Bhajans by deity, title, festival, category, or keyword"));

    const searchBox = document.createElement("div");
    searchBox.className = "glass-panel";
    searchBox.innerHTML = `
      <form id="pageSearchForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <input type="search" id="pageSearchInput" class="form-control" style="flex:1 1 260px;" value="${escapeHtml(state.searchQuery)}" placeholder="Type Krishna, Shiv, Aarti, Diwali, Chalisa, Khatu Shyam..." />
        <button type="submit" class="btn-gold">Search</button>
      </form>
      <div class="filter-chips" id="searchFilterChips">
        ${[
          ["all", "All"],
          ["shorts", "Shorts"],
          ["long", "Long Videos"],
          ["latest", "Latest"],
          ["most_viewed", "Most Viewed"],
          ["playlists", "Playlists"],
          ["favorites", "Favorites"]
        ]
          .map(
            ([id, label]) =>
              `<button type="button" class="filter-chip ${state.searchFilter === id ? "active" : ""}" data-sf="${id}">${label}</button>`
          )
          .join("")}
      </div>
    `;
    searchBox.querySelector("#pageSearchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchQuery = searchBox.querySelector("#pageSearchInput").value.trim();
      document.getElementById("searchInput").value = state.searchQuery;
      render();
    });
    searchBox.querySelectorAll("[data-sf]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.sf === "favorites" && !window.SSSAuth?.isLoggedIn()) {
          window.SSSAuth?.openAuthModal({
            mode: "login",
            reason: "Sign In to filter by your saved Favorites.",
            onSuccess: () => {
              state.searchFilter = "favorites";
              render();
            }
          });
          return;
        }
        state.searchFilter = b.dataset.sf;
        render();
      });
    });
    sec.appendChild(searchBox);

    if (state.searchFilter === "playlists") {
      const q = state.searchQuery.trim().toLowerCase();
      const matchedCat = q
        ? CATEGORIES.find(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              (c.keys || []).some((k) => q.includes(k.toLowerCase()) || k.toLowerCase().includes(q))
          )
        : null;
      const matchedPls = q
        ? state.playlists.filter((p) => {
            const hay = `${p.title} ${p.description}`.toLowerCase();
            if (hay.includes(q)) return true;
            if (matchedCat?.playlistKeys?.some((pk) => hay.includes(pk.toLowerCase()))) return true;
            return false;
          })
        : state.playlists;
      sec.appendChild(renderSectionHeader(`Matching Playlists (${matchedPls.length})`, ""));
      if (!matchedPls.length) {
        sec.appendChild(createEmptyPanel("No matching playlists found on @SandeepSonicStudio."));
      } else {
        const plGrid = document.createElement("div");
        plGrid.className = "video-grid";
        matchedPls.forEach((pl) => plGrid.appendChild(renderPlaylistCard(pl)));
        sec.appendChild(plGrid);
      }
      root.appendChild(sec);
      return;
    }

    const results = searchVideos(state.searchQuery, state.searchFilter);
    const title = state.searchQuery
      ? `Results for "${state.searchQuery}" (${results.length})`
      : `Filtered Channel Videos (${results.length})`;
    if (!results.length) {
      sec.appendChild(createEmptyPanel("No matching videos found on @SandeepSonicStudio. Try another deity or devotional keyword."));
    } else {
      const grid = document.createElement("div");
      grid.className = state.searchFilter === "shorts" ? "shorts-grid" : "video-grid";
      results.forEach((v) =>
        grid.appendChild(renderVideoCard(v, results, { isShortStyle: state.searchFilter === "shorts" }))
      );
      sec.appendChild(renderSectionHeader(title, ""));
      sec.appendChild(grid);
    }
    root.appendChild(sec);
  }

  function renderAboutView(root) {
    const ch = state.channel;
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.innerHTML = `
      <div class="glass-panel">
        <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:center;">
          <div class="hero-logo-ring" style="width:104px;height:104px;">
            <img src="assets/logo.jpg" alt="Sandeep Sonic Studio" />
          </div>
          <div style="flex:1;min-width:240px;">
            <span class="pill-gold">Official Channel Profile</span>
            <h2 style="margin:8px 0 4px;font-family:'Cinzel',serif;">${escapeHtml(ch?.title || "Sandeep Sonic Studio")}</h2>
            <p class="muted" style="margin:0 0 12px;">YouTube Handle: <strong>@SandeepSonicStudio</strong> • Channel URL: <a href="https://www.youtube.com/@SandeepSonicStudio" target="_blank" rel="noopener noreferrer">youtube.com/@SandeepSonicStudio</a></p>
            <div class="hero-actions">
              <a class="btn-subscribe" data-yt-subscribe-btn data-default-label="Subscribe on YouTube" href="${escapeHtml(CFG.SUBSCRIBE_URL || "https://www.youtube.com/@SandeepSonicStudio?sub_confirmation=1")}" target="_blank" rel="noopener noreferrer">Subscribe on YouTube</a>
              <a class="btn-gold-sm" href="https://www.youtube.com/@SandeepSonicStudio" target="_blank" rel="noopener noreferrer">Visit YouTube Channel</a>
            </div>
          </div>
        </div>
        ${ch ? `
        <div class="stats-grid" style="margin-top:20px;">
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.subscriberCount))}</div><div class="stat-label">Subscribers</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.videoCount))}</div><div class="stat-label">Videos</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(formatNumber(ch.viewCount))}</div><div class="stat-label">Total Views</div></div>
          <div class="stat-card"><div class="stat-val">${escapeHtml(ch.country || "IN")}</div><div class="stat-label">Region</div></div>
        </div>` : ""}
        <div style="margin-top:16px;">
          <h3>About Our Devotional Music</h3>
          <p class="muted" style="white-space:pre-line;">${escapeHtml(ch?.description || "Sandeep Sonic Studio brings soulful Bhajans, Aarti, Chalisa, Mantra, Kirtan, and traditional Bhakti Lokgeet to devotees everywhere.")}</p>
        </div>
      </div>
    `;
    if (state.videos.length) {
      sec.appendChild(renderGridSection("Featured Channel Releases", "Top viewed devotional releases", sortVideos(state.videos, "most_viewed").slice(0, 4)));
    }
    root.appendChild(sec);
  }

  function renderContactView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.innerHTML = `
      <div class="glass-panel" style="max-width:720px;margin:0 auto;">
        <span class="pill-gold">Listener Support &amp; Requests</span>
        <h2 style="margin:10px 0 6px;">Contact &amp; Bhajan Feedback</h2>
        <p class="muted">Share your devotional song requests, festival wishes, or platform feedback for Sandeep Sonic Studio.</p>
        <form id="feedbackForm" class="form-stack" style="margin-top:14px;">
          <label class="form-label">Your Name
            <input type="text" id="fbName" class="form-control" placeholder="e.g., Ramesh Sharma" maxlength="100" />
          </label>
          <label class="form-label">Email (optional)
            <input type="email" id="fbEmail" class="form-control" placeholder="you@example.com" maxlength="150" />
          </label>
          <label class="form-label">Topic
            <select id="fbTopic" class="form-control">
              <option value="Bhajan Request">Bhajan / Aarti Request</option>
              <option value="Playback Feedback">Playback or App Feedback</option>
              <option value="Festival Special">Festival Music Suggestion</option>
              <option value="General">General Inquiry</option>
            </select>
          </label>
          <label class="form-label">Message
            <textarea id="fbMessage" class="form-control" rows="4" required placeholder="Write your message for Sandeep Sonic Studio..." maxlength="2000"></textarea>
          </label>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <button type="submit" class="btn-gold">Send Feedback</button>
            <a class="btn-glass" href="https://www.youtube.com/@SandeepSonicStudio" target="_blank" rel="noopener noreferrer">Message via YouTube Channel</a>
          </div>
          <div id="fbStatus" class="muted" style="font-size:0.88rem;"></div>
        </form>
      </div>
    `;
    const form = sec.querySelector("#feedbackForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitFeedback = async () => {
        const statusEl = sec.querySelector("#fbStatus");
        statusEl.textContent = "Submitting feedback...";
        try {
          const res = await window.SSSAuth.authFetch("/api/feedback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: sec.querySelector("#fbName").value,
              email: sec.querySelector("#fbEmail").value,
              topic: sec.querySelector("#fbTopic").value,
              message: sec.querySelector("#fbMessage").value
            })
          });
          statusEl.textContent = `Thank you! Reference ID: ${res.referenceId}. Your feedback was received.`;
          form.reset();
          showToast("Feedback submitted");
        } catch (err) {
          statusEl.textContent = `Could not submit feedback (${err.message}).`;
        }
      };
      window.SSSAuth?.requireAuth("Please Sign In to send verified Feedback or Bhajan Requests.", submitFeedback);
    });
    root.appendChild(sec);
  }

  function renderSettingsView(root) {
    const sec = document.createElement("section");
    sec.className = "section-block";
    sec.innerHTML = `
      <div class="glass-panel" style="max-width:760px;margin:0 auto;">
        <span class="pill-gold">Platform Preferences</span>
        <h2 style="margin:10px 0 14px;">Settings &amp; Configuration</h2>
        <div class="form-stack">
          <div>
            <strong>Appearance Theme</strong>
            <p class="muted" style="margin:4px 0 8px;">Switch between Sacred Midnight Dark and Warm Devotional Light modes.</p>
            <div style="display:flex;gap:10px;">
              <button type="button" class="btn-glass ${state.theme === "dark" ? "saved" : ""}" id="themeDarkBtn">🌙 Midnight Dark</button>
              <button type="button" class="btn-glass ${state.theme === "light" ? "saved" : ""}" id="themeLightBtn">☀ Devotional Light</button>
            </div>
          </div>

          <label class="form-label">Official Website URL ("Visit My Website" button)
            <input type="url" id="settingWebsiteInput" class="form-control" value="${escapeHtml(state.officialWebsiteUrl)}" placeholder="https://your-official-website.com" />
          </label>

          <label class="form-label">Backend Proxy / Cloudflare Worker URL (optional override)
            <input type="url" id="settingApiInput" class="form-control" value="${escapeHtml(state.apiBase)}" placeholder="${escapeHtml(CFG.DEFAULT_WORKER_URL || "https://sandeepsonicstudio.aicartoonvi35.workers.dev")}" />
          </label>

          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">
            <button type="button" class="btn-gold" id="saveSettingsBtn">Save &amp; Sync Channel</button>
            <button type="button" class="btn-glass" id="refreshChannelBtn">↻ Refresh Live YouTube Data</button>
            <button type="button" class="btn-glass" id="clearHistoryBtn">Clear Listening History</button>
          </div>
          <p class="muted" style="font-size:0.82rem;margin:6px 0 0;">
            Security note: Your YouTube Data API key is never stored or exposed in browser code. It remains strictly on your backend server / Cloudflare Worker.
          </p>
        </div>
      </div>
    `;
    sec.querySelector("#themeDarkBtn").addEventListener("click", () => {
      applyTheme("dark");
      render();
    });
    sec.querySelector("#themeLightBtn").addEventListener("click", () => {
      applyTheme("light");
      render();
    });
    sec.querySelector("#saveSettingsBtn").addEventListener("click", () => {
      state.officialWebsiteUrl = sec.querySelector("#settingWebsiteInput").value.trim();
      state.apiBase = sec.querySelector("#settingApiInput").value.trim();
      localStorage.setItem("sss_website_url", state.officialWebsiteUrl);
      localStorage.setItem("sss_api_base", state.apiBase);
      showToast("Settings saved");
      loadChannelData(true);
    });
    sec.querySelector("#refreshChannelBtn").addEventListener("click", () => {
      showToast("Refreshing YouTube catalog...");
      loadChannelData(true);
    });
    sec.querySelector("#clearHistoryBtn").addEventListener("click", () => {
      state.recentlyPlayed = [];
      state.progress = {};
      scheduleProgressSync();
      showToast("Listening history cleared");
      render();
    });
    root.appendChild(sec);
  }

  /* ---------------- Navigation & Nested Submenu Pop-Up Menu ---------------- */

  // Strictly excludes controls already rendered outside Menu (Home, All Videos, Bhakti Geet,
  // Playlists, My Collection, Search, Shorts, Install Music, Install Book, Subscribe, Sign In).
  const POPUP_MENU_GROUPS = [
    {
      title: "Video Section",
      icon: "🎬",
      items: [
        { id: "latest", label: "Latest Uploads", icon: "✨" },
        { id: "long_videos", label: "Long Videos", icon: "🎬" },
        { id: "recommended", label: "Recommended Videos", icon: "💛" },
        { id: "most_viewed", label: "Most Viewed Videos", icon: "🔥" },
        { id: "aarti", label: "Aarti", icon: "🪔" },
        { id: "chalisa", label: "Chalisa & Mantra", icon: "📿" },
        { id: "categories", label: "All Bhakti Categories", icon: "🕉" }
      ]
    },
    {
      title: "Personal Library (Login)",
      icon: "📂",
      items: [
        { id: "favorites", label: "Favorites", icon: "♥" },
        { id: "recently_played", label: "Recently Played", icon: "🕒" },
        { id: "collection_playlists", label: "Custom Playlists", icon: "💿" }
      ]
    },
    {
      title: "Book & Channel",
      icon: "📖",
      items: [
        { id: "bhajan_book", label: "Bhajan Geet Book", icon: "📖" },
        { id: "about", label: "About Channel", icon: "🕉" },
        { id: "visit_website", label: "Visit My Website", icon: "🌐" },
        { id: "contact", label: "Contact / Feedback", icon: "✉" }
      ]
    },
    {
      title: "Platform & Settings",
      icon: "⚙",
      items: [
        { id: "switch_design", label: "Switch Website Design", icon: "🎨" },
        { id: "settings", label: "App Settings & Theme", icon: "⚙" },
        { id: "privacy", label: "Privacy Policy", icon: "📄" }
      ]
    }
  ];

  function handleMenuAction(itemId) {
    closePopupMenu();
    if (itemId === "switch_design") {
      cycleInterfaceDesign();
      return;
    }
    if (itemId === "bhajan_book") {
      window.location.href = "./bhajan-book.html";
      return;
    }
    if (itemId === "privacy") {
      window.location.href = "./privacy.html";
      return;
    }
    if (itemId === "visit_website") {
      const target = (state.officialWebsiteUrl || "").trim();
      if (target) {
        window.open(target, "_blank", "noopener,noreferrer");
      } else {
        document.getElementById("websiteNoticeModal").classList.remove("hidden");
      }
      return;
    }
    if (itemId === "collection_playlists") {
      state.collectionTab = "playlists";
      navigateTo("collection");
      return;
    }
    navigateTo(itemId);
  }

  function navigateTo(target) {
    if (target === "favorites" || target === "collection" || target === "recently_played") {
      if (!window.SSSAuth?.isLoggedIn()) {
        window.SSSAuth?.openAuthModal({
          mode: "login",
          reason: "Please Sign In or Create an Account to access Favorites, Collections, and Recently Played history.",
          onSuccess: () => navigateTo(target)
        });
        return;
      }
    }
    const categoryShortcuts = new Set([
      "all",
      "latest",
      "bhakti_geet",
      "shorts",
      "long_videos",
      "recommended",
      "most_viewed",
      "recently_played",
      "aarti",
      "chalisa"
    ]);

    if (categoryShortcuts.has(target)) {
      state.selectedCategory = target;
      state.view = "category_detail";
    } else if (target === "favorites") {
      state.collectionTab = "favorites";
      state.view = "collection";
    } else {
      state.view = target;
    }
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openPopupMenu() {
    const overlay = document.getElementById("popupMenuOverlay");
    const grid = document.getElementById("popupMenuGrid");
    const isActiveCheck = (id) =>
      state.view === id ||
      (state.view === "category_detail" && state.selectedCategory === id) ||
      (id === "collection_playlists" && state.view === "collection" && state.collectionTab === "playlists");

    const curSkin = INTERFACE_DESIGNS.find((d) => d.id === state.interfaceDesign)?.label || "Royal Midnight";
    const dynamicGroups = POPUP_MENU_GROUPS.map((g) => ({
      ...g,
      items: g.items.map((it) =>
        it.id === "switch_design" ? { ...it, label: `Change Design (${curSkin})` } : it
      )
    }));

    if (window.SSSAuth?.renderNestedMenu) {
      window.SSSAuth.renderNestedMenu(grid, dynamicGroups, handleMenuAction, isActiveCheck);
    }
    overlay.classList.remove("hidden");
    document.getElementById("headerMenuBtn")?.setAttribute("aria-expanded", "true");
  }

  function closePopupMenu() {
    document.getElementById("popupMenuOverlay").classList.add("hidden");
    document.getElementById("headerMenuBtn")?.setAttribute("aria-expanded", "false");
  }

  function updateNavHighlights() {
    document.querySelectorAll("[data-nav]").forEach((el) => {
      const target = el.dataset.nav;
      const active =
        state.view === target ||
        (state.view === "category_detail" && state.selectedCategory === target);
      el.classList.toggle("active", active);
    });
    document.querySelectorAll("[data-mnav]").forEach((el) => {
      const t = el.dataset.mnav;
      const active =
        state.view === t ||
        (state.view === "category_detail" && state.selectedCategory === t);
      el.classList.toggle("active", active);
    });
  }

  function render() {
    const root = document.getElementById("appView");
    if (!root) return;
    root.innerHTML = "";
    updateNavHighlights();

    if (state.view === "home") renderHome(root);
    else if (state.view === "categories") renderAllCategoriesView(root);
    else if (state.view === "category_detail") renderCategoryListing(root, state.selectedCategory);
    else if (state.view === "playlists") renderPlaylistsView(root);
    else if (state.view === "playlist_detail") renderPlaylistDetailView(root);
    else if (state.view === "collection") renderCollectionView(root);
    else if (state.view === "search") renderSearchView(root);
    else if (state.view === "about") renderAboutView(root);
    else if (state.view === "contact") renderContactView(root);
    else if (state.view === "settings") renderSettingsView(root);
    else renderHome(root);
    window.SSSAuth?.syncSubscribeButtons();
  }

  /* ---------------- Event Wiring & Bootstrap ---------------- */

  document.addEventListener("DOMContentLoaded", () => {
    applyInterfaceDesign(state.interfaceDesign);

    // Register PWA Service Worker with immediate update check
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      document.getElementById("installPwaBtn")?.classList.remove("hidden");
    });

    document.getElementById("installPwaBtn")?.addEventListener("click", async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      document.getElementById("installPwaBtn")?.classList.add("hidden");
    });

    // Header & Footer nav
    document.getElementById("brandHomeBtn")?.addEventListener("click", (e) => {
      e.preventDefault();
      navigateTo("home");
    });
    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => navigateTo(btn.dataset.nav));
    });
    document.querySelectorAll("[data-mnav]").forEach((btn) => {
      btn.addEventListener("click", () => navigateTo(btn.dataset.mnav));
    });

    // Search
    document.getElementById("searchForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchQuery = document.getElementById("searchInput").value.trim();
      navigateTo("search");
    });

    // Pop-up Menu
    document.getElementById("headerMenuBtn")?.addEventListener("click", openPopupMenu);
    document.getElementById("floatingMenuBtn")?.addEventListener("click", openPopupMenu);
    document.getElementById("mobileMenuNavBtn")?.addEventListener("click", openPopupMenu);
    document.getElementById("closePopupMenuBtn")?.addEventListener("click", closePopupMenu);
    document.getElementById("popupMenuBackdrop")?.addEventListener("click", closePopupMenu);

    // Player Controls
    document.getElementById("closePlayerBtn")?.addEventListener("click", closePlayer);
    document.getElementById("playerBackdrop")?.addEventListener("click", closePlayer);
    document.getElementById("playerStartBtn")?.addEventListener("click", startVideoPlayback);
    document.getElementById("modeMp3Btn")?.addEventListener("click", () => setPlayerMode("mp3", false));
    document.getElementById("modeMp4Btn")?.addEventListener("click", () => setPlayerMode("mp4", false));
    document.getElementById("prevVideoBtn")?.addEventListener("click", playPrevInQueue);
    document.getElementById("nextVideoBtn")?.addEventListener("click", playNextInQueue);
    document.getElementById("favPlayerBtn")?.addEventListener("click", () => {
      if (state.currentVideo) toggleFavorite(state.currentVideo.id);
    });
    document.getElementById("addToColPlayerBtn")?.addEventListener("click", () => {
      if (state.currentVideo) openCollectionModal(state.currentVideo);
    });
    document.getElementById("waSharePlayerBtn")?.addEventListener("click", () => {
      if (state.currentVideo) shareVideoOnWhatsApp(state.currentVideo);
    });
    document.getElementById("copyLinkPlayerBtn")?.addEventListener("click", async () => {
      if (!state.currentVideo) return;
      try {
        await navigator.clipboard.writeText(state.currentVideo.youtubeUrl);
        showToast("Video link copied!");
      } catch {
        showToast(state.currentVideo.youtubeUrl);
      }
    });
    document.getElementById("sharePlayerBtn")?.addEventListener("click", async () => {
      if (!state.currentVideo) return;
      const v = state.currentVideo;
      if (navigator.share) {
        try {
          await navigator.share({ title: v.title, text: `🙏 ${v.title} — Sandeep Sonic Studio`, url: v.youtubeUrl });
          return;
        } catch {
          // Fallback to WhatsApp share
        }
      }
      const text = encodeURIComponent(`🙏 ${v.title}\nSandeep Sonic Studio\n${v.youtubeUrl}`);
      window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
    });
    document.getElementById("playerFullscreenBtn")?.addEventListener("click", () => {
      const box = document.getElementById("playerAspectBox");
      if (box?.requestFullscreen) box.requestFullscreen().catch(() => {});
    });

    // Synchronized YT Play/Pause/Seek/Volume
    document.getElementById("ytPlayPauseBtn")?.addEventListener("click", () => {
      if (!document.getElementById("playerThumbCover").classList.contains("hidden")) {
        startVideoPlayback();
        return;
      }
      if (state.ytPlayer?.getPlayerState) {
        const st = state.ytPlayer.getPlayerState();
        if (st === window.YT?.PlayerState?.PLAYING) state.ytPlayer.pauseVideo();
        else state.ytPlayer.playVideo();
      }
    });
    document.getElementById("ytSeekBar")?.addEventListener("input", (e) => {
      if (state.ytPlayer?.getDuration && state.ytPlayer?.seekTo) {
        const dur = state.ytPlayer.getDuration();
        state.ytPlayer.seekTo((Number(e.target.value) / 100) * dur, true);
      }
    });
    document.getElementById("ytVolumeBar")?.addEventListener("input", (e) => {
      if (state.ytPlayer?.setVolume) state.ytPlayer.setVolume(Number(e.target.value));
    });

    // MP3 Audio Listening Controls (supports both standalone MP3 & YouTube audio stream)
    const audio = document.getElementById("htmlAudioPlayer");
    if (audio) {
      document.getElementById("mp3PlayPauseBtn")?.addEventListener("click", () => {
        if (hasStandaloneMp3(state.currentVideo)) {
          if (audio.paused) audio.play().catch(() => {});
          else audio.pause();
        } else {
          if (!document.getElementById("playerThumbCover").classList.contains("hidden")) {
            startVideoPlayback();
            return;
          }
          if (state.ytPlayer?.getPlayerState) {
            const st = state.ytPlayer.getPlayerState();
            if (st === window.YT?.PlayerState?.PLAYING) state.ytPlayer.pauseVideo();
            else state.ytPlayer.playVideo();
          } else {
            startVideoPlayback();
          }
        }
      });
      audio.addEventListener("play", () => {
        document.getElementById("mp3PlayPauseBtn").textContent = "Pause Audio";
        document.getElementById("mp3StatusText").textContent = "Playing audio...";
        if (state.currentVideo) recordRealPlaybackStart(state.currentVideo);
      });
      audio.addEventListener("pause", () => {
        document.getElementById("mp3PlayPauseBtn").textContent = "Play Audio";
        if (hasStandaloneMp3(state.currentVideo)) {
          document.getElementById("mp3StatusText").textContent = "Paused";
        }
      });
      audio.addEventListener("timeupdate", () => {
        if (audio.duration) {
          document.getElementById("mp3SeekBar").value = String(Math.round((audio.currentTime / audio.duration) * 100));
          document.getElementById("mp3TimeDisplay").textContent = `${formatDuration(audio.currentTime)} / ${formatDuration(audio.duration)}`;
        }
      });
      document.getElementById("mp3SeekBar")?.addEventListener("input", (e) => {
        if (hasStandaloneMp3(state.currentVideo)) {
          if (audio.duration) audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
        } else if (state.ytPlayer?.getDuration && state.ytPlayer?.seekTo) {
          const dur = state.ytPlayer.getDuration();
          state.ytPlayer.seekTo((Number(e.target.value) / 100) * dur, true);
        }
      });
      document.getElementById("mp3VolumeBar")?.addEventListener("input", (e) => {
        if (hasStandaloneMp3(state.currentVideo)) {
          audio.volume = Number(e.target.value) / 100;
        } else if (state.ytPlayer?.setVolume) {
          state.ytPlayer.setVolume(Number(e.target.value));
        }
      });
    }

    // Collection Modal
    document.getElementById("closeCollectionModalBtn")?.addEventListener("click", () => {
      document.getElementById("collectionModal").classList.add("hidden");
    });
    document.getElementById("collectionModalBackdrop")?.addEventListener("click", () => {
      document.getElementById("collectionModal").classList.add("hidden");
    });
    document.getElementById("createCollectionForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const modal = document.getElementById("collectionModal");
      const input = document.getElementById("newCollectionNameInput");
      const vid = modal.dataset.videoId;
      if (createCollection(input.value, vid)) {
        input.value = "";
        showToast("Created collection & saved video");
        const video = state.videos.find((v) => v.id === vid);
        if (video) openCollectionModal(video);
      }
    });

    // Website Notice Modal
    document.getElementById("closeWebsiteNoticeBtn")?.addEventListener("click", () => {
      document.getElementById("websiteNoticeModal").classList.add("hidden");
    });
    document.getElementById("websiteNoticeBackdrop")?.addEventListener("click", () => {
      document.getElementById("websiteNoticeModal").classList.add("hidden");
    });
    document.getElementById("goToWebsiteSettingsBtn")?.addEventListener("click", () => {
      document.getElementById("websiteNoticeModal").classList.add("hidden");
      navigateTo("settings");
    });

    // Esc closes modals/menus
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closePopupMenu();
        document.getElementById("collectionModal").classList.add("hidden");
        document.getElementById("websiteNoticeModal").classList.add("hidden");
        if (!document.getElementById("playerOverlay").classList.contains("hidden")) {
          closePlayer();
        }
      }
    });

    // Load live channel data + Auth initialization + periodic background refresh
    window.SSSAuth?.init({
      resolveBase: () => detectApiBase(),
      onAuthChange: (sess) => {
        if (sess?.token) loadUserLibraryFromBackend();
        else {
          clearPrivateUserState();
          render();
        }
      },
      onReady: (sess) => {
        if (sess?.token) loadUserLibraryFromBackend();
      }
    });
    loadChannelData(false);
    setInterval(() => loadChannelData(true), AUTO_REFRESH_MS);
  });
})();
