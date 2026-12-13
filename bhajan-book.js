/* Bhajan Geet Book — Automatic Songbook synced with @SandeepSonicStudio */
(function () {
  "use strict";

  const CFG = window.SSS_CONFIG || {};
  const CATEGORIES = window.SSS_CATEGORIES || [];

  const bookState = {
    theme: localStorage.getItem("sss_book_theme") || "parchment",
    fontSize: Number(localStorage.getItem("sss_book_font") || 18),
    videos: [],
    playlists: [],
    videoToPlaylists: {},
    channel: null,
    bookmarks: new Set(safeParse("sss_book_bookmarks", [])),
    activeCat: "all",
    search: "",
    view: "toc", // "toc" | "page" | "bookmarks"
    activeChapterId: null,
    showPlayer: false,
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
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      if (r.ok) {
        const j = await r.json().catch(() => null);
        if (j?.status === "ok") return "";
      }
    } catch {
      // Static hosting
    }
    return (CFG.DEFAULT_WORKER_URL || "https://sandeepsonicstudio.aicartoonvi35.workers.dev").replace(/\/+$/, "");
  }

  async function loadBookData(force = false) {
    bookState.loading = true;
    bookState.error = "";
    render();
    try {
      const base = await resolveApiBase();
      const q = force ? "&refresh=1" : "";
      const [vRes, plRes, mapRes] = await Promise.all([
        fetch(`${base}/api/videos/all?maxPages=10${q}`).then((r) => r.json()),
        fetch(`${base}/api/playlists?maxResults=50${q}`).then((r) => r.json()).catch(() => ({ items: [] })),
        fetch(`${base}/api/playlist-map${force ? "?refresh=1" : ""}`).then((r) => r.json()).catch(() => ({ videoToPlaylists: {} }))
      ]);
      if (!vRes || vRes.error) throw new Error(vRes?.error || "Unable to fetch Bhajan Book chapters.");
      bookState.channel = vRes.channel || null;
      bookState.videos = vRes.items || [];
      bookState.playlists = plRes.items || [];
      bookState.videoToPlaylists = mapRes.videoToPlaylists || {};
      localStorage.setItem("sss_book_cache", JSON.stringify({
        channel: bookState.channel,
        videos: bookState.videos,
        playlists: bookState.playlists,
        videoToPlaylists: bookState.videoToPlaylists
      }));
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

  function getFilteredChapters() {
    let list = [...bookState.videos];
    if (bookState.activeCat !== "all") {
      list = list.filter((v) =>
        window.classifyVideoCategories(v, bookState.playlists, bookState.videoToPlaylists).includes(bookState.activeCat)
      );
    }
    const q = bookState.search.trim().toLowerCase();
    if (q) {
      list = list.filter((v) =>
        `${v.title} ${v.description} ${(v.tags || []).join(" ")}`.toLowerCase().includes(q)
      );
    }
    return list;
  }

  function toggleBookmark(id) {
    if (bookState.bookmarks.has(id)) bookState.bookmarks.delete(id);
    else bookState.bookmarks.add(id);
    localStorage.setItem("sss_book_bookmarks", JSON.stringify([...bookState.bookmarks]));
    render();
  }

  function shareChapterWhatsApp(video, chapterNum) {
    const snippet = (video.description || "").trim().slice(0, 260);
    const msg = `📖 *Bhajan Geet Book — अध्याय #${chapterNum}*\n🙏 ${video.title}\n\n${snippet ? snippet + "\n\n" : ""}▶ Listen on Sandeep Sonic Studio:\n${video.youtubeUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  }

  function renderToc(root) {
    const cover = document.createElement("section");
    cover.className = "book-cover";
    cover.innerHTML = `
      <img src="assets/logo.jpg" alt="Sandeep Sonic Studio" class="cover-art" />
      <div class="cover-copy">
        <span class="cover-eyebrow">ॐ स्वचालित भक्ति पुस्तक • Automatic Bhajan Book</span>
        <h1>Sandeep Sonic Studio — Bhajan Geet Pustak</h1>
        <p>Every Bhajan, Aarti, Chalisa &amp; Bhakti Geet uploaded on <strong>@SandeepSonicStudio</strong> is automatically formatted here as a readable &amp; playable book chapter.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <span class="cover-eyebrow">📚 ${bookState.videos.length} Chapters</span>
          <span class="cover-eyebrow">🔖 ${bookState.bookmarks.size} Bookmarks</span>
          <button type="button" class="tool-btn" id="refreshBookBtn">↻ Sync New Uploads</button>
        </div>
      </div>
    `;
    cover.querySelector("#refreshBookBtn").addEventListener("click", () => loadBookData(true));
    root.appendChild(cover);

    if (bookState.loading && !bookState.videos.length) {
      root.innerHTML += `<div class="book-page"><p>Loading Bhajan Geet Book chapters from @SandeepSonicStudio...</p></div>`;
      return;
    }

    const searchRow = document.createElement("div");
    searchRow.className = "book-search-bar";
    searchRow.innerHTML = `
      <input type="search" id="bookSearchInput" value="${escapeHtml(bookState.search)}" placeholder="Search chapter, deity, mantra, lyrics..." />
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
          <p class="chapter-snippet">${escapeHtml((v.description || "Read full Bhajan chapter & play audio/video.").replace(/\s+/g, " "))}</p>
          <div class="chapter-actions">
            <button type="button" class="btn-primary read-ch-btn" style="padding:6px 12px;font-size:0.8rem;">📖 Read Chapter</button>
            <button type="button" class="tool-btn bm-ch-btn">${isBm ? "🔖 Saved" : "🔖 Save"}</button>
            <button type="button" class="tool-btn wa-ch-btn">WhatsApp</button>
          </div>
        </div>
      `;
      const openCh = () => {
        bookState.activeChapterId = v.id;
        bookState.showPlayer = false;
        bookState.view = "page";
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

    const chNum = idx + 1;
    const prevVideo = idx > 0 ? list[idx - 1] : null;
    const nextVideo = idx + 1 < list.length ? list[idx + 1] : null;
    const isBm = bookState.bookmarks.has(video.id);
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

      <div class="page-verse-box">${escapeHtml(video.description?.trim() || "ॐ श्री गणेशाय नमः — यह भजन @SandeepSonicStudio चैनल पर प्रकाशित किया गया है। ऊपर दिए गए Listen बटन से इस भजन का आनंद लें।")}</div>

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
    page.querySelector("#prevPageBtn")?.addEventListener("click", () => {
      if (prevVideo) {
        bookState.activeChapterId = prevVideo.id;
        bookState.showPlayer = false;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    page.querySelector("#nextPageBtn")?.addEventListener("click", () => {
      if (nextVideo) {
        bookState.activeChapterId = nextVideo.id;
        bookState.showPlayer = false;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });

    root.appendChild(page);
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
    else renderToc(root);
  }

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(bookState.theme);
    applyFont();

    document.getElementById("bookHomeLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      bookState.view = "toc";
      bookState.showPlayer = false;
      render();
    });
    document.getElementById("bookThemeBtn")?.addEventListener("click", () => {
      applyTheme(bookState.theme === "night" ? "parchment" : "night");
    });
    document.getElementById("fontDecBtn")?.addEventListener("click", () => {
      bookState.fontSize = Math.max(14, bookState.fontSize - 2);
      applyFont();
    });
    document.getElementById("fontIncBtn")?.addEventListener("click", () => {
      bookState.fontSize = Math.min(26, bookState.fontSize + 2);
      applyFont();
    });
    document.getElementById("bookmarksTabBtn")?.addEventListener("click", () => {
      bookState.view = bookState.view === "bookmarks" ? "toc" : "bookmarks";
      document.getElementById("bookmarksTabBtn").classList.toggle("active", bookState.view === "bookmarks");
      render();
    });
    document.getElementById("printBookBtn")?.addEventListener("click", () => window.print());

    loadBookData(false);
    setInterval(() => loadBookData(true), 15 * 60 * 1000);
  });
})();
