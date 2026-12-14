/* Bhajan Geet Book — Automatic Song-to-Text Songbook synced with @SandeepSonicStudio */
(function () {
  "use strict";

  const CFG = window.SSS_CONFIG || {};
  const CATEGORIES = window.SSS_CATEGORIES || [];

  const bookState = {
    apiBase: "",
    theme: localStorage.getItem("sss_book_theme") || "parchment",
    bookDesign: localStorage.getItem("sss_book_design") || "pustak_parchment",
    fontSize: Number(localStorage.getItem("sss_book_font") || 18),
    videos: [],
    playlists: [],
    videoToPlaylists: {},
    channel: null,
    bookmarks: new Set(),
    transcripts: safeParse("sss_book_transcripts", {}),
    customLyrics: {},
    transcriptLoading: new Set(),
    editingLyricsId: null,
    activeCat: "all",
    lyricsFilter: "all", // "all" | "with_lyrics" | "custom"
    sortMode: "newest", // "newest" | "most_viewed"
    search: "",
    view: "toc", // "toc" | "page" | "bookmarks" | "fullbook"
    activeChapterId: null,
    showPlayer: false,
    fullBookLoading: false,
    fullBookProgress: "",
    loading: true,
    error: ""
  };

  function safeParse(k, fallback) {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  }

  function persist(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      // ignore storage quota
    }
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  const BOOK_DESIGNS = [
    { id: "pustak_parchment", label: "Pustak Parchment", baseTheme: "parchment" },
    { id: "kesar_granth", label: "Kesar Temple Granth", baseTheme: "parchment" },
    { id: "royal_velvet", label: "Royal Velvet Night", baseTheme: "night" },
    { id: "ruby_darbar", label: "Darbar Crimson Dark", baseTheme: "night" }
  ];

  function applyBookDesign(designId) {
    const found = BOOK_DESIGNS.find((d) => d.id === designId) || BOOK_DESIGNS[0];
    bookState.bookDesign = found.id;
    document.documentElement.setAttribute("data-book-design", found.id);
    applyTheme(found.baseTheme);
    localStorage.setItem("sss_book_design", found.id);
    return found;
  }

  function cycleBookDesign() {
    const idx = BOOK_DESIGNS.findIndex((d) => d.id === bookState.bookDesign);
    const next = BOOK_DESIGNS[(idx + 1) % BOOK_DESIGNS.length];
    applyBookDesign(next.id);
    const st = document.getElementById("bookStatus");
    if (st) {
      st.textContent = `🎨 Interface Design switched to: ${next.label}`;
      st.classList.remove("hidden");
      clearTimeout(cycleBookDesign._t);
      cycleBookDesign._t = setTimeout(() => st.classList.add("hidden"), 2500);
    }
  }

  function applyTheme(t) {
    bookState.theme = t === "night" ? "night" : "parchment";
    document.documentElement.setAttribute("data-book-theme", bookState.theme);
    localStorage.setItem("sss_book_theme", bookState.theme);
    const btn = document.getElementById("bookThemeBtn");
    if (btn) btn.textContent = bookState.theme === "night" ? "☀ Paper" : "🌙 Night";
  }

  function applyFont() {
    document.documentElement.style.setProperty("--reader-font-size", `${bookState.fontSize}px`);
    localStorage.setItem("sss_book_font", String(bookState.fontSize));
  }

  async function resolveApiBase() {
    if (window.location.hostname.endsWith("github.io")) {
      const base = (CFG.DEFAULT_WORKER_URL || "https://sandeepsonicstudio.aicartoonvi35.workers.dev").replace(/\/+$/, "");
      bookState.apiBase = base;
      return base;
    }
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      if (r.ok) {
        const j = await r.json().catch(() => null);
        if (j?.status === "ok") {
          bookState.apiBase = "";
          return "";
        }
      }
    } catch {
      // Static hosting
    }
    const base = (CFG.DEFAULT_WORKER_URL || "https://sandeepsonicstudio.aicartoonvi35.workers.dev").replace(/\/+$/, "");
    bookState.apiBase = base;
    return base;
  }

  async function loadBookData(force = false) {
    bookState.error = "";
    // Instant hydration from localStorage before hitting network
    if (!force && !bookState.videos.length) {
      const cached = safeParse("sss_book_cache", null);
      if (cached?.videos?.length) {
        bookState.channel = cached.channel;
        bookState.videos = cached.videos;
        bookState.playlists = cached.playlists || [];
        bookState.videoToPlaylists = cached.videoToPlaylists || {};
        bookState.loading = false;
        render();
      } else {
        bookState.loading = true;
        render();
      }
    }
    try {
      const base = await resolveApiBase();
      const q = force ? "&refresh=1" : "";
      const hasPreLyrics = Object.keys(bookState.transcripts || {}).length >= 50;
      const vPromise = fetch(`${base}/api/videos/all?maxPages=10${q}`).then((r) => r.json());
      const plPromise = fetch(`${base}/api/playlists?maxResults=50${q}`).then((r) => r.json()).catch(() => ({ items: [] }));
      const mapPromise = fetch(`${base}/api/playlist-map${force ? "?refresh=1" : ""}`).then((r) => r.json()).catch(() => ({ videoToPlaylists: {} }));
      const prePromise = (!hasPreLyrics || force)
        ? fetch("./data/bhajan-lyrics.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
        : Promise.resolve(null);

      const vRes = await vPromise;
      if (!vRes || vRes.error) throw new Error(vRes?.error || "Unable to fetch Bhajan Book chapters.");
      bookState.channel = vRes.channel || bookState.channel;
      bookState.videos = vRes.items || [];
      bookState.loading = false;
      render();

      const [plRes, mapRes, preLyrics] = await Promise.all([plPromise, mapPromise, prePromise]);
      bookState.playlists = plRes.items || bookState.playlists;
      bookState.videoToPlaylists = mapRes.videoToPlaylists || bookState.videoToPlaylists;
      bookState.videoToPlaylists = mapRes.videoToPlaylists || {};
      if (preLyrics && typeof preLyrics === "object") {
        const cleaned = {};
        for (const [k, val] of Object.entries(bookState.transcripts || {})) {
          if (val && val.text) cleaned[k] = val;
        }
        bookState.transcripts = { ...preLyrics, ...cleaned };
        persist("sss_book_transcripts", bookState.transcripts);
      }
      persist("sss_book_cache", {
        channel: bookState.channel,
        videos: bookState.videos,
        playlists: bookState.playlists,
        videoToPlaylists: bookState.videoToPlaylists
      });
    } catch (err) {
      bookState.error = err.message || "Network error";
      const cached = safeParse("sss_book_cache", null);
      if (cached?.videos?.length) {
        bookState.channel = cached.channel;
        bookState.videos = cached.videos;
        bookState.playlists = cached.playlists || [];
        bookState.videoToPlaylists = cached.videoToPlaylists || {};
      }
    } finally {
      bookState.loading = false;
      render();
    }
  }

  async function fetchTranscriptForVideo(videoId, force = false) {
    if (!videoId) return null;
    if (!force && bookState.transcripts[videoId]?.text) {
      return bookState.transcripts[videoId];
    }
    if (bookState.transcriptLoading.has(videoId)) return null;

    bookState.transcriptLoading.add(videoId);
    try {
      if (!bookState.apiBase && bookState.apiBase !== "") await resolveApiBase();
      const url = `${bookState.apiBase}/api/transcript/${encodeURIComponent(videoId)}${force ? "?refresh=1" : ""}`;
      const res = await fetch(url);
      const data = await res.json().catch(() => null);
      if (data && data.videoId && data.text) {
        bookState.transcripts[videoId] = {
          text: data.text,
          language: data.language || "",
          kind: data.kind || "",
          source: data.source || "youtube_speech_transcript",
          lineCount: Number(data.lineCount || 0)
        };
        persist("sss_book_transcripts", bookState.transcripts);
        return bookState.transcripts[videoId];
      }
    } catch {
      // graceful fallback
    } finally {
      bookState.transcriptLoading.delete(videoId);
      if (bookState.view === "page" && bookState.activeChapterId === videoId) {
        render();
      }
    }
    return null;
  }

  function getChapterLyricsInfo(video) {
    if (bookState.customLyrics[video.id]) {
      return {
        text: bookState.customLyrics[video.id],
        badge: "Custom Book Text (Saved)",
        hasLyrics: true
      };
    }
    const tr = bookState.transcripts[video.id];
    if (tr && tr.text) {
      return {
        text: tr.text,
        badge: `गाने से स्वतः निकाले गए बोल (${tr.language || "hi"})`,
        hasLyrics: true
      };
    }
    if (bookState.transcriptLoading.has(video.id)) {
      return {
        text: "",
        badge: "गाने के बोल निकाले जा रहे हैं...",
        loading: true,
        hasLyrics: false
      };
    }
    return {
      text: "",
      badge: "Speech captions unavailable or pending from YouTube",
      hasLyrics: false
    };
  }

  function getFilteredChapters() {
    let list = [...bookState.videos];
    if (bookState.activeCat !== "all") {
      list = list.filter((v) =>
        window.classifyVideoCategories(v, bookState.playlists, bookState.videoToPlaylists).includes(bookState.activeCat)
      );
    }
    if (bookState.lyricsFilter === "with_lyrics") {
      list = list.filter((v) => Boolean(bookState.customLyrics[v.id] || bookState.transcripts[v.id]?.text));
    } else if (bookState.lyricsFilter === "custom") {
      list = list.filter((v) => Boolean(bookState.customLyrics[v.id]));
    }
    if (bookState.sortMode === "most_viewed") {
      list.sort((a, b) => Number(b.viewCount || 0) - Number(a.viewCount || 0));
    }
    const q = bookState.search.trim().toLowerCase();
    if (q) {
      list = list.filter((v) => {
        const lyrics = bookState.customLyrics[v.id] || bookState.transcripts[v.id]?.text || "";
        return `${v.title} ${v.description} ${lyrics} ${(v.tags || []).join(" ")}`.toLowerCase().includes(q);
      });
    }
    return list;
  }

  function clearPrivateBookState() {
    bookState.bookmarks = new Set();
    bookState.customLyrics = {};
    bookState.editingLyricsId = null;
    if (bookState.lyricsFilter === "custom") bookState.lyricsFilter = "all";
    if (bookState.view === "bookmarks") bookState.view = "toc";
  }

  async function loadBookLibraryFromBackend() {
    if (!window.SSSAuth?.isLoggedIn()) {
      clearPrivateBookState();
      render();
      return;
    }
    try {
      const res = await window.SSSAuth.authFetch("/api/user/library");
      const lib = res.library || {};
      bookState.bookmarks = new Set(Array.isArray(lib.bookBookmarks) ? lib.bookBookmarks : []);
      bookState.customLyrics = lib.bookCustomLyrics && typeof lib.bookCustomLyrics === "object" ? lib.bookCustomLyrics : {};
      render();
    } catch {
      // ignore if token invalid
    }
  }

  async function syncBookStateToBackend() {
    if (!window.SSSAuth?.isLoggedIn()) return;
    try {
      await window.SSSAuth.authFetch("/api/user/book-state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookBookmarks: [...bookState.bookmarks],
          bookCustomLyrics: bookState.customLyrics
        })
      });
    } catch {
      // ignore offline transient error
    }
  }

  function toggleBookmark(id) {
    if (!window.SSSAuth?.requireAuth("Please Log in or Create an Account to save Bookmarks.", () => toggleBookmark(id))) {
      return;
    }
    if (bookState.bookmarks.has(id)) bookState.bookmarks.delete(id);
    else bookState.bookmarks.add(id);
    syncBookStateToBackend();
    render();
  }

  function shareChapterWhatsApp(video, chapterNum) {
    const lyr = getChapterLyricsInfo(video);
    const bodyText = (lyr.text || video.description || "").trim().slice(0, 380);
    const msg = `📖 *Bhajan Geet Book — अध्याय #${chapterNum}*\n🙏 ${video.title}\n\n${bodyText ? bodyText + "\n\n" : ""}▶ Listen on Sandeep Sonic Studio:\n${video.youtubeUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  }

  async function compileFullBook() {
    const chapters = getFilteredChapters().slice(0, 25);
    bookState.view = "fullbook";
    bookState.fullBookLoading = true;
    bookState.fullBookProgress = `0 / ${chapters.length}`;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });

    let done = 0;
    for (let i = 0; i < chapters.length; i += 4) {
      const batch = chapters.slice(i, i + 4);
      await Promise.all(
        batch.map(async (v) => {
          await fetchTranscriptForVideo(v.id, false);
          done += 1;
          bookState.fullBookProgress = `${done} / ${chapters.length}`;
        })
      );
      render();
    }
    bookState.fullBookLoading = false;
    render();
  }

  function renderToc(root) {
    const cover = document.createElement("section");
    cover.className = "book-cover";
    cover.innerHTML = `
      <img src="assets/logo.jpg" alt="Sandeep Sonic Studio" class="cover-art" />
      <div class="cover-copy">
        <span class="cover-eyebrow">ॐ स्वचालित भक्ति पुस्तक • Song-to-Text Bhajan Book</span>
        <h1>Sandeep Sonic Studio — Bhajan Geet Pustak</h1>
        <p>Every Bhajan &amp; Song uploaded on <strong>@SandeepSonicStudio</strong> is automatically transcribed from the sung Hindi audio into readable book chapters with lyrics, listening player &amp; PDF export.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <span class="cover-eyebrow">📚 ${bookState.videos.length} Chapters</span>
          <span class="cover-eyebrow">🔖 ${bookState.bookmarks.size} Bookmarks</span>
          <button type="button" class="btn-primary" id="compileBookCta" style="padding:6px 14px;font-size:0.82rem;">📖 Compile Full Book (PDF)</button>
          <button type="button" class="tool-btn" id="refreshBookBtn">↻ Sync New Uploads</button>
        </div>
      </div>
    `;
    cover.querySelector("#compileBookCta").addEventListener("click", compileFullBook);
    cover.querySelector("#refreshBookBtn").addEventListener("click", () => loadBookData(true));
    root.appendChild(cover);

    if (bookState.loading && !bookState.videos.length) {
      const l = document.createElement("div");
      l.className = "book-page";
      l.innerHTML = `<p style="margin:0;">Loading Bhajan Geet Book chapters from @SandeepSonicStudio...</p>`;
      root.appendChild(l);
      return;
    }

    const searchRow = document.createElement("div");
    searchRow.className = "book-search-bar";
    searchRow.innerHTML = `
      <input type="search" id="bookSearchInput" value="${escapeHtml(bookState.search)}" placeholder="Search chapter, deity, mantra, sung lyrics..." />
      <button type="button" class="btn-primary" id="bookSearchBtn">Search Book</button>
    `;
    searchRow.querySelector("#bookSearchBtn").addEventListener("click", () => {
      bookState.search = searchRow.querySelector("#bookSearchInput").value;
      render();
    });
    searchRow.querySelector("#bookSearchInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        bookState.search = e.target.value;
        render();
      }
    });
    root.appendChild(searchRow);

    const tabs = document.createElement("div");
    tabs.className = "chapter-tabs";
    const tabCats = CATEGORIES.filter((c) => !["latest", "recommended", "most_viewed", "recently_played"].includes(c.id));
    tabCats.forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chapter-tab ${bookState.activeCat === cat.id ? "active" : ""}`;
      btn.textContent = cat.hindi || cat.name;
      btn.addEventListener("click", () => {
        bookState.activeCat = cat.id;
        render();
      });
      tabs.appendChild(btn);
    });
    root.appendChild(tabs);

    const chapters = bookState.view === "bookmarks"
      ? bookState.videos.filter((v) => bookState.bookmarks.has(v.id))
      : getFilteredChapters();

    if (!chapters.length) {
      const empty = document.createElement("div");
      empty.className = "book-page";
      empty.innerHTML = `<p style="margin:0;">No chapters match this filter yet.</p>`;
      root.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "toc-grid";
    chapters.forEach((v, idx) => {
      const chNum = idx + 1;
      const isBm = bookState.bookmarks.has(v.id);
      const cachedLyrics = bookState.customLyrics[v.id] || bookState.transcripts[v.id]?.text || "";
      const thumb = v.highThumbnailUrl || v.thumbnailUrl;
      const fb = v.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/hqdefault.jpg`;
      const card = document.createElement("article");
      card.className = "chapter-card";
      card.innerHTML = `
        <div class="chapter-thumb-wrap">
          <img src="${thumb}" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${escapeHtml(fb)}';}" alt="${escapeHtml(v.title)}" loading="lazy" />
          <span class="chapter-num-badge">अध्याय #${chNum}</span>
        </div>
        <div class="chapter-body">
          <h3>${escapeHtml(v.title)}</h3>
          <p class="chapter-snippet">${escapeHtml((cachedLyrics || v.description || "Open to convert sung song into readable text & play.").replace(/\s+/g, " "))}</p>
          <div class="chapter-actions">
            <button type="button" class="btn-primary read-ch-btn" style="padding:6px 12px;font-size:0.8rem;">📖 Read Lyrics</button>
            <button type="button" class="tool-btn bm-ch-btn">${isBm ? "🔖 Saved" : "🔖 Save"}</button>
            <button type="button" class="tool-btn wa-ch-btn">WhatsApp</button>
          </div>
        </div>
      `;
      const openCh = () => {
        bookState.activeChapterId = v.id;
        bookState.showPlayer = false;
        bookState.editingLyricsId = null;
        bookState.view = "page";
        fetchTranscriptForVideo(v.id, false);
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
      card.querySelector(".chapter-thumb-wrap").addEventListener("click", openCh);
      card.querySelector("h3").addEventListener("click", openCh);
      card.querySelector(".read-ch-btn").addEventListener("click", openCh);
      card.querySelector(".bm-ch-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBookmark(v.id);
      });
      card.querySelector(".wa-ch-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        shareChapterWhatsApp(v, chNum);
      });
      grid.appendChild(card);
    });
    root.appendChild(grid);
  }

  function renderReaderPage(root) {
    const chapters = getFilteredChapters();
    const list = chapters.length ? chapters : bookState.videos;
    let idx = list.findIndex((v) => v.id === bookState.activeChapterId);
    if (idx < 0) idx = 0;
    const video = list[idx];
    if (!video) return renderToc(root);

    // Ensure transcript fetch has been triggered if not cached
    if (!bookState.transcripts[video.id] && !bookState.transcriptLoading.has(video.id)) {
      fetchTranscriptForVideo(video.id, false);
    }

    const chNum = idx + 1;
    const prevVideo = idx > 0 ? list[idx - 1] : null;
    const nextVideo = idx + 1 < list.length ? list[idx + 1] : null;
    const isBm = bookState.bookmarks.has(video.id);
    const lyr = getChapterLyricsInfo(video);
    const isEditing = bookState.editingLyricsId === video.id;

    const cats = window.classifyVideoCategories(video, bookState.playlists, bookState.videoToPlaylists)
      .filter((c) => !["all", "long_videos", "shorts"].includes(c))
      .map((cid) => CATEGORIES.find((c) => c.id === cid)?.name)
      .filter(Boolean);

    const page = document.createElement("article");
    page.className = "book-page";
    page.innerHTML = `
      <div class="page-nav-top no-print">
        <button type="button" class="tool-btn" id="backTocBtn">← विषय-सूची (All Chapters)</button>
        <span class="cover-eyebrow">अध्याय #${chNum} / ${list.length}</span>
      </div>

      <img src="${video.highThumbnailUrl || video.thumbnailUrl}" alt="${escapeHtml(video.title)}" class="page-hero-img" />

      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${cats.map((c) => `<span class="cover-eyebrow">${escapeHtml(c)}</span>`).join("")}
      </div>

      <h1 class="page-title">${escapeHtml(video.title)}</h1>
      <div class="page-meta">Published: ${escapeHtml(formatDate(video.publishedAt))} • ${Number(video.viewCount || 0).toLocaleString("en-IN")} views • @SandeepSonicStudio</div>

      <div class="page-actions-row no-print">
        <button type="button" class="btn-primary" id="toggleAudioPlayBtn">${bookState.showPlayer ? "Hide Audio / Video Player" : "▶ Listen & Read Together"}</button>
        <button type="button" class="tool-btn" id="readerBmBtn">${isBm ? "🔖 Bookmarked" : "🔖 Bookmark Page"}</button>
        <button type="button" class="tool-btn" id="readerWaBtn">WhatsApp Share</button>
        <a class="tool-btn" href="${escapeHtml(video.youtubeUrl)}" target="_blank" rel="noopener noreferrer">Open on YouTube</a>
      </div>

      ${bookState.showPlayer ? `
      <div class="page-player-wrap no-print">
        <iframe src="https://www.youtube.com/embed/${encodeURIComponent(video.id)}?autoplay=1&rel=0" title="${escapeHtml(video.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
      </div>` : ""}

      <div class="lyrics-section-head">
        <h2>📖 गाने के बोल / भजन पाठ (Sung Lyrics Text)</h2>
        <div style="display:flex;flex-wrap:wrap;gap:6px;" class="no-print">
          <span class="cover-eyebrow">${escapeHtml(lyr.badge)}</span>
          <button type="button" class="tool-btn" id="copyLyricsBtn" ${!lyr.text ? "disabled" : ""}>📋 Copy Text</button>
          <button type="button" class="tool-btn" id="retryLyricsBtn">↻ Refresh Lyrics</button>
          <button type="button" class="tool-btn" id="editLyricsBtn">${isEditing ? "Cancel Edit" : "✎ Edit Text"}</button>
        </div>
      </div>

      ${isEditing ? `
        <div class="no-print">
          <textarea id="lyricsTextarea" class="lyrics-edit-box">${escapeHtml(lyr.text || video.description || "")}</textarea>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" class="btn-primary" id="saveCustomLyricsBtn">Save to Book</button>
            <button type="button" class="tool-btn" id="resetCustomLyricsBtn">Reset to Auto Lyrics</button>
          </div>
        </div>
      ` : `
        <div class="page-verse-box" id="sungLyricsBox">${
          lyr.loading
            ? "⏳ गाने की आवाज़ को टेक्स्ट (Hindi Lyrics) में बदला जा रहा है..."
            : escapeHtml(lyr.text || "इस वीडियो के लिए YouTube ऑटो-कैप्शन अभी उपलब्ध नहीं हैं। नीचे विवरण देखें या ✎ Edit Text से बोल जोड़ें।")
        }</div>
      `}

      ${video.description ? `
        <details style="margin-top:14px;">
          <summary style="cursor:pointer;font-weight:700;color:var(--muted);">भजन परिचय / YouTube Description</summary>
          <div class="page-verse-box" style="font-size:0.95rem;margin-top:8px;">${escapeHtml(video.description)}</div>
        </details>
      ` : ""}

      <div class="page-turn-footer no-print">
        <button type="button" class="tool-btn" id="prevPageBtn" ${!prevVideo ? "disabled" : ""}>← पिछला अध्याय (Prev)</button>
        <button type="button" class="btn-primary" id="nextPageBtn" ${!nextVideo ? "disabled" : ""}>अगला अध्याय (Next) →</button>
      </div>
    `;

    page.querySelector("#backTocBtn").addEventListener("click", () => {
      bookState.view = "toc";
      bookState.showPlayer = false;
      render();
    });
    page.querySelector("#toggleAudioPlayBtn").addEventListener("click", () => {
      bookState.showPlayer = !bookState.showPlayer;
      render();
    });
    page.querySelector("#readerBmBtn").addEventListener("click", () => toggleBookmark(video.id));
    page.querySelector("#readerWaBtn").addEventListener("click", () => shareChapterWhatsApp(video, chNum));
    page.querySelector("#retryLyricsBtn").addEventListener("click", () => {
      fetchTranscriptForVideo(video.id, true);
      render();
    });
    page.querySelector("#copyLyricsBtn")?.addEventListener("click", async () => {
      if (!lyr.text) return;
      try {
        await navigator.clipboard.writeText(`${video.title}\n\n${lyr.text}`);
        page.querySelector("#copyLyricsBtn").textContent = "✓ Copied";
      } catch {
        // ignore clipboard block
      }
    });
    page.querySelector("#editLyricsBtn").addEventListener("click", () => {
      if (!window.SSSAuth?.requireAuth("Please Log in to edit and save your custom Bhajan lyrics.", () => {
        bookState.editingLyricsId = video.id;
        render();
      })) return;
      bookState.editingLyricsId = isEditing ? null : video.id;
      render();
    });
    page.querySelector("#saveCustomLyricsBtn")?.addEventListener("click", () => {
      if (!window.SSSAuth?.requireAuth("Log in required to save custom lyrics.")) return;
      const val = page.querySelector("#lyricsTextarea").value.trim();
      if (val) bookState.customLyrics[video.id] = val;
      else delete bookState.customLyrics[video.id];
      syncBookStateToBackend();
      bookState.editingLyricsId = null;
      render();
    });
    page.querySelector("#resetCustomLyricsBtn")?.addEventListener("click", () => {
      if (!window.SSSAuth?.requireAuth("Log in required to update saved lyrics.")) return;
      delete bookState.customLyrics[video.id];
      syncBookStateToBackend();
      bookState.editingLyricsId = null;
      render();
    });
    page.querySelector("#prevPageBtn")?.addEventListener("click", () => {
      if (prevVideo) {
        bookState.activeChapterId = prevVideo.id;
        bookState.showPlayer = false;
        bookState.editingLyricsId = null;
        fetchTranscriptForVideo(prevVideo.id, false);
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    page.querySelector("#nextPageBtn")?.addEventListener("click", () => {
      if (nextVideo) {
        bookState.activeChapterId = nextVideo.id;
        bookState.showPlayer = false;
        bookState.editingLyricsId = null;
        fetchTranscriptForVideo(nextVideo.id, false);
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    root.appendChild(page);
  }

  function renderFullBookView(root) {
    const chapters = getFilteredChapters().slice(0, 25);
    const activeCatObj = CATEGORIES.find((c) => c.id === bookState.activeCat) || CATEGORIES[0];

    const wrap = document.createElement("section");
    wrap.className = "book-page";
    wrap.innerHTML = `
      <div class="page-nav-top no-print">
        <button type="button" class="tool-btn" id="exitFullBookBtn">← Back to Chapters</button>
        <div style="display:flex;gap:8px;align-items:center;">
          ${bookState.fullBookLoading ? `<span class="cover-eyebrow">Converting Songs to Text (${escapeHtml(bookState.fullBookProgress)})...</span>` : `<span class="cover-eyebrow">✓ ${chapters.length} Chapters Compiled</span>`}
          <button type="button" class="btn-primary" id="printFullBookBtn">🖨 Save / Print Complete PDF Book</button>
        </div>
      </div>

      <div style="text-align:center;padding:18px 0 24px;border-bottom:2px solid var(--border);">
        <img src="assets/logo.jpg" alt="Sandeep Sonic Studio" style="width:84px;height:84px;border-radius:50%;margin:0 auto 10px;border:2px solid var(--gold);" />
        <h1 style="margin:0 0 6px;font-family:'Cinzel','Noto Serif Devanagari',serif;">Sandeep Sonic Studio — ${escapeHtml(activeCatObj.hindi || activeCatObj.name)}</h1>
        <p style="margin:0;color:var(--muted);">Compiled Bhajan Geet Book (${chapters.length} Chapters) • @SandeepSonicStudio</p>
      </div>
    `;
    wrap.querySelector("#exitFullBookBtn").addEventListener("click", () => {
      bookState.view = "toc";
      render();
    });
    wrap.querySelector("#printFullBookBtn").addEventListener("click", () => window.print());

    chapters.forEach((v, idx) => {
      const lyr = getChapterLyricsInfo(v);
      const sec = document.createElement("article");
      sec.className = "fullbook-chapter";
      sec.innerHTML = `
        <span class="cover-eyebrow">अध्याय #${idx + 1}</span>
        <h2 style="margin:8px 0 4px;">${escapeHtml(v.title)}</h2>
        <div class="page-meta">${escapeHtml(formatDate(v.publishedAt))} • @SandeepSonicStudio</div>
        <div class="page-verse-box">${escapeHtml(lyr.text || v.description || "गाने का पाठ तैयार हो रहा है...")}</div>
      `;
      wrap.appendChild(sec);
    });

    root.appendChild(wrap);
  }

  /* ---------------- Nested Submenu for Bhajan Book (Zero Toolbar Duplicates) ---------------- */

  function getBookMenuGroups() {
    const curDesign = BOOK_DESIGNS.find((d) => d.id === bookState.bookDesign)?.label || "Pustak Parchment";
    const themeLabel = bookState.theme === "night" ? "Switch to Paper Mode" : "Switch to Night Mode";
    const themeIcon = bookState.theme === "night" ? "☀" : "🌙";
    return [
      {
        title: "Book Tools & Appearance",
        icon: "📚",
        items: [
          { id: "open_music", label: "Music Website", icon: "🎵" },
          { id: "full_book", label: "Compile Full Book", icon: "📚" },
          { id: "bookmarks", label: "My Bookmarks", icon: "🔖" },
          { id: "print_book", label: "PDF / Print Book", icon: "🖨" },
          { id: "toggle_theme", label: themeLabel, icon: themeIcon },
          { id: "switch_design", label: `Change Design (${curDesign})`, icon: "🎨" }
        ]
      },
      {
        title: "Reading & Lyrics Filter",
        icon: "📖",
        items: [
          { id: "with_lyrics", label: "Chapters with Sung Lyrics", icon: "🎵" },
          { id: "custom_lyrics", label: "My Custom Edited Lyrics", icon: "✍" },
          { id: "reset_filters", label: "Reset Book Filters", icon: "↺" }
        ]
      },
      {
        title: "Video Chapter Sort",
        icon: "🎬",
        items: [
          { id: "sort_newest", label: "Latest Uploaded Chapters", icon: "✨" },
          { id: "sort_most_viewed", label: "Most Viewed Bhajan Chapters", icon: "🔥" }
        ]
      },
      {
        title: "Channel & Subscribe",
        icon: "🌐",
        items: [
          {
            id: "subscribe",
            label: "Subscribe on YouTube",
            icon: "▶",
            href: CFG.SUBSCRIBE_URL || "https://www.youtube.com/@SandeepSonicStudio?sub_confirmation=1",
            isSubscribeBtn: true
          },
          { id: "visit_website", label: "Visit Official Website", icon: "🌐" },
          { id: "visit_youtube", label: "Open YouTube Channel", icon: "📺" },
          { id: "privacy", label: "Privacy Policy", icon: "📄" }
        ]
      }
    ];
  }

  function openBookMenu() {
    const overlay = document.getElementById("bookMenuOverlay");
    const grid = document.getElementById("bookMenuGrid");
    if (!overlay || !grid) return;
    const isActive = (id) =>
      (id === "bookmarks" && bookState.view === "bookmarks") ||
      (id === "full_book" && bookState.view === "fullbook") ||
      (id === "with_lyrics" && bookState.lyricsFilter === "with_lyrics") ||
      (id === "custom_lyrics" && bookState.lyricsFilter === "custom") ||
      (id === "sort_newest" && bookState.sortMode === "newest") ||
      (id === "sort_most_viewed" && bookState.sortMode === "most_viewed");

    window.SSSAuth?.renderNestedMenu(grid, getBookMenuGroups(), handleBookMenuAction, isActive);
    window.SSSAuth?.syncSubscribeButtons();
    overlay.classList.remove("hidden");
    document.getElementById("bookMenuBtn")?.setAttribute("aria-expanded", "true");
  }

  function closeBookMenu() {
    document.getElementById("bookMenuOverlay")?.classList.add("hidden");
    document.getElementById("bookMenuBtn")?.setAttribute("aria-expanded", "false");
  }

  function handleBookMenuAction(id) {
    closeBookMenu();
    if (id === "open_music") {
      window.location.href = "./";
      return;
    }
    if (id === "full_book") {
      compileFullBook();
      return;
    }
    if (id === "bookmarks") {
      if (!window.SSSAuth?.requireAuth("Please Log in to view your saved Bookmarks.", () => {
        bookState.view = "bookmarks";
        render();
      })) return;
      bookState.view = bookState.view === "bookmarks" ? "toc" : "bookmarks";
      render();
      return;
    }
    if (id === "print_book") {
      window.print();
      return;
    }
    if (id === "toggle_theme") {
      const nextBase = bookState.theme === "night" ? "parchment" : "night";
      bookState.bookDesign = nextBase === "night" ? "royal_velvet" : "pustak_parchment";
      localStorage.setItem("sss_book_design", bookState.bookDesign);
      document.documentElement.setAttribute("data-book-design", bookState.bookDesign);
      applyTheme(nextBase);
      return;
    }
    if (id === "switch_design") {
      cycleBookDesign();
      return;
    }
    if (id === "subscribe") {
      return;
    }
    if (id === "with_lyrics") {
      bookState.lyricsFilter = "with_lyrics";
      bookState.view = "toc";
      render();
      return;
    }
    if (id === "custom_lyrics") {
      window.SSSAuth?.requireAuth("Please Log in to view your Custom Edited Bhajan Lyrics.", () => {
        bookState.lyricsFilter = "custom";
        bookState.view = "toc";
        render();
      });
      return;
    }
    if (id === "reset_filters") {
      bookState.lyricsFilter = "all";
      bookState.sortMode = "newest";
      bookState.activeCat = "all";
      bookState.search = "";
      bookState.view = "toc";
      render();
      return;
    }
    if (id === "sort_newest" || id === "sort_most_viewed") {
      bookState.sortMode = id === "sort_most_viewed" ? "most_viewed" : "newest";
      bookState.view = "toc";
      render();
      return;
    }
    if (id === "visit_website") {
      const target = (localStorage.getItem("sss_website_url") || CFG.OFFICIAL_WEBSITE_URL || "").trim();
      if (target) window.open(target, "_blank", "noopener,noreferrer");
      else window.alert("Official Website URL is not configured yet.");
      return;
    }
    if (id === "visit_youtube") {
      window.open(CFG.CHANNEL_URL || "https://www.youtube.com/@SandeepSonicStudio", "_blank", "noopener,noreferrer");
      return;
    }
    if (id === "privacy") {
      window.location.href = "./privacy.html";
    }
  }

  function render() {
    const root = document.getElementById("bookApp");
    if (!root) return;
    root.innerHTML = "";
    const status = document.getElementById("bookStatus");
    if (bookState.error && !bookState.videos.length) {
      status.classList.remove("hidden");
      status.innerHTML = `<span>${escapeHtml(bookState.error)}</span><button type="button" class="tool-btn" id="retryBookBtn">Retry</button>`;
      status.querySelector("#retryBookBtn").addEventListener("click", () => loadBookData(true));
    } else {
      status.classList.add("hidden");
    }

    if (bookState.view === "page") renderReaderPage(root);
    else if (bookState.view === "fullbook") renderFullBookView(root);
    else if (bookState.view === "bookmarks" && !window.SSSAuth?.isLoggedIn()) {
      const gate = document.createElement("div");
      gate.className = "book-page";
      gate.innerHTML = `
        <h2>🔐 Log in Required for Bookmarks</h2>
        <p style="color:var(--muted);">Reading chapters and watching Bhajan videos are always available without login. Log in to save and view your personal Bookmarks.</p>
        <button type="button" class="btn-primary" id="bookGateLoginBtn">Log in / Create Account</button>
      `;
      gate.querySelector("#bookGateLoginBtn").addEventListener("click", () => {
        window.SSSAuth?.openAuthModal({ mode: "login", reason: "Sign in to view your saved Bhajan Bookmarks." });
      });
      root.appendChild(gate);
    } else renderToc(root);

    window.SSSAuth?.syncSubscribeButtons();
  }

  document.addEventListener("DOMContentLoaded", () => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }
    applyBookDesign(bookState.bookDesign);
    applyFont();
    requestAnimationFrame(() => document.documentElement.classList.add("book-ready"));

    document.getElementById("bookHomeLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      bookState.view = "toc";
      bookState.showPlayer = false;
      render();
    });
    document.getElementById("fontDecBtn")?.addEventListener("click", () => {
      bookState.fontSize = Math.max(14, bookState.fontSize - 2);
      applyFont();
    });
    document.getElementById("fontIncBtn")?.addEventListener("click", () => {
      bookState.fontSize = Math.min(26, bookState.fontSize + 2);
      applyFont();
    });
    document.getElementById("bookMenuBtn")?.addEventListener("click", openBookMenu);
    document.getElementById("closeBookMenuBtn")?.addEventListener("click", closeBookMenu);
    document.getElementById("bookMenuBackdrop")?.addEventListener("click", closeBookMenu);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeBookMenu();
    });

    window.SSSAuth?.init({
      resolveBase: () => resolveApiBase(),
      onAuthChange: (sess) => {
        if (sess?.token) loadBookLibraryFromBackend();
        else {
          clearPrivateBookState();
          render();
        }
      },
      onReady: (sess) => {
        if (sess?.token) loadBookLibraryFromBackend();
      }
    });

    loadBookData(false);
    setInterval(() => loadBookData(true), 15 * 60 * 1000);
  });
})();
