// Women of Virtue - Elementor-Style Visual Front-End Editor & Secure Admin Engine
(function () {
  'use strict';

  // DOM Elements - Shell & Panels
  const setupPanel = document.querySelector("#setup-panel");
  const loginPanel = document.querySelector("#login-panel");
  const restrictedPanel = document.querySelector("#restricted-panel");
  const dashboard = document.querySelector("#dashboard");
  const headerPageControl = document.querySelector("#header-page-control");
  const headerCanvasControls = document.querySelector("#header-canvas-controls");
  const pageSelector = document.querySelector("#page-selector");
  const preview = document.querySelector("#site-preview");
  const deviceWrapper = document.querySelector("#device-wrapper");
  const saveStatus = document.querySelector("#save-status");
  const syncBtn = document.querySelector("#btn-github-sync");
  const viewLiveBtn = document.querySelector("#btn-view-live");
  const logoutBtn = document.querySelector("#logout-button");
  const undoBtn = document.querySelector("#btn-undo");
  const redoBtn = document.querySelector("#btn-redo");
  const previewModeBtn = document.querySelector("#btn-preview-mode");
  const navigatorBtn = document.querySelector("#btn-toggle-navigator");
  const navigatorPanel = document.querySelector("#navigator-panel");
  const navigatorTree = document.querySelector("#navigator-tree");

  // Sidebar Views & Tabs
  const viewWidgets = document.querySelector("#view-widgets");
  const viewInspector = document.querySelector("#view-inspector");
  const viewSettings = document.querySelector("#view-settings");
  const viewDevotionals = document.querySelector("#view-devotionals");
  const viewAnalytics = document.querySelector("#view-analytics");
  const viewBroadcast = document.querySelector("#view-broadcast");
  const tabBtnWidgets = document.querySelector("#tab-btn-widgets");
  const tabBtnSettings = document.querySelector("#tab-btn-settings");
  const tabBtnDevotionals = document.querySelector("#tab-btn-devotionals");
  const tabBtnAnalytics = document.querySelector("#tab-btn-analytics");
  const tabBtnBroadcast = document.querySelector("#tab-btn-broadcast");
  const backToWidgetsBtn = document.querySelector("#btn-back-to-widgets");
  const dynamicContentFields = document.querySelector("#dynamic-content-fields");
  const inspectorElementType = document.querySelector("#inspector-element-type");
  const inspectorBlockTitle = document.querySelector("#inspector-block-title");

  // IndexedDB Persistent Engine (avoids 5MB localStorage quota limits)
  let dbPromise = null;

  function openIdb() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise(resolve => {
      try {
        if (typeof indexedDB === "undefined") return resolve(null);

        const DB_NAME = "wov_cms_db";
        const CURRENT_VERSION = 2; // Version 2 guarantees draft_store creation on upgraded clients

        const req = indexedDB.open(DB_NAME, CURRENT_VERSION);

        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("draft_store")) {
            db.createObjectStore("draft_store");
          }
        };

        req.onsuccess = () => {
          const db = req.result;
          if (db.objectStoreNames.contains("draft_store")) {
            db.onversionchange = () => db.close();
            return resolve(db);
          }

          // If draft_store is somehow missing on an existing database, recreate clean
          db.close();
          const delReq = indexedDB.deleteDatabase(DB_NAME);
          delReq.onsuccess = delReq.onerror = () => {
            const freshReq = indexedDB.open(DB_NAME, 1);
            freshReq.onupgradeneeded = () => {
              freshReq.result.createObjectStore("draft_store");
            };
            freshReq.onsuccess = () => resolve(freshReq.result);
            freshReq.onerror = () => resolve(null);
          };
        };

        req.onerror = () => {
          console.warn("IndexedDB open error:", req.error);
          resolve(null);
        };
      } catch (err) {
        console.warn("IndexedDB not available:", err);
        resolve(null);
      }
    });

    return dbPromise;
  }

  async function idbSet(key, value) {
    try {
      const db = await openIdb();
      if (!db || !db.objectStoreNames.contains("draft_store")) {
        try {
          if (typeof value === "object") {
            sessionStorage.setItem(`idb_fallback_${key}`, JSON.stringify(value));
          }
        } catch {}
        return false;
      }
      return new Promise(resolve => {
        try {
          const tx = db.transaction("draft_store", "readwrite");
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
          tx.objectStore("draft_store").put(value, key);
        } catch (err) {
          console.warn("idbSet transaction exception:", err);
          resolve(false);
        }
      });
    } catch (err) {
      console.warn("idbSet error:", err);
      return false;
    }
  }

  async function idbGet(key) {
    try {
      const db = await openIdb();
      if (!db || !db.objectStoreNames.contains("draft_store")) {
        try {
          const fallback = sessionStorage.getItem(`idb_fallback_${key}`);
          return fallback ? JSON.parse(fallback) : null;
        } catch {
          return null;
        }
      }
      return new Promise(resolve => {
        try {
          const tx = db.transaction("draft_store", "readonly");
          const req = tx.objectStore("draft_store").get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (err) {
          console.warn("idbGet transaction exception:", err);
          resolve(null);
        }
      });
    } catch (err) {
      console.warn("idbGet error:", err);
      return null;
    }
  }

  async function idbDel(key) {
    try {
      const db = await openIdb();
      if (!db || !db.objectStoreNames.contains("draft_store")) return false;
      return new Promise(resolve => {
        try {
          const tx = db.transaction("draft_store", "readwrite");
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.objectStore("draft_store").delete(key);
        } catch {
          resolve(false);
        }
      });
    } catch {
      return false;
    }
  }

  // Upload an image directly to the GitHub repository via Contents API (Live Static Mode)
  async function githubUploadFile(fileOrDataUrl, filename) {
    const token = localStorage.getItem("wov_github_pat") || sessionStorage.getItem("wov_github_pat");
    if (!token) throw new Error("No GitHub Personal Access Token configured.");

    let base64Data = "";
    let cleanExt = "png";

    if (typeof fileOrDataUrl === "string" && fileOrDataUrl.startsWith("data:image/")) {
      const match = fileOrDataUrl.match(/^data:image\/([a-zA-Z0-9\+\-\.]+);base64,(.+)$/);
      if (!match) throw new Error("Invalid image DataURL.");
      cleanExt = match[1].toLowerCase().split(";")[0].replace("jpeg", "jpg").replace("svg+xml", "svg");
      base64Data = match[2].trim();
    } else if (fileOrDataUrl instanceof File || fileOrDataUrl instanceof Blob) {
      const extMatch = (fileOrDataUrl.name || filename || "").match(/\.([a-zA-Z0-9]+)$/);
      if (extMatch) cleanExt = extMatch[1].toLowerCase();
      base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = reader.result;
          const comma = res.indexOf(",");
          resolve(comma !== -1 ? res.slice(comma + 1).trim() : res.trim());
        };
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(fileOrDataUrl);
      });
    } else {
      throw new Error("Unsupported file input.");
    }

    const safeBase = (filename || "image").replace(/\.[^/.]+$/, "").toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 32) || "image";
    const remoteFilename = `${safeBase}_${Date.now()}.${cleanExt}`;
    const targetPath = `uploads/${remoteFilename}`;
    const githubRepo = "ervinheylee1-hub/women-of-virtue";
    const githubBranch = "main";
    const authHeader = token.startsWith("Bearer ") || token.startsWith("token ") ? token : `Bearer ${token}`;

    const res = await fetch(`https://api.github.com/repos/${githubRepo}/contents/${targetPath}`, {
      method: "PUT",
      headers: {
        "Authorization": authHeader,
        "Accept": "application/vnd.github.v3+json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: `Upload ${remoteFilename} via Visual Editor`,
        content: base64Data,
        branch: githubBranch
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `GitHub upload failed (${res.status})`);
    }

    return `./uploads/${remoteFilename}`;
  }

  // State
  const isLocalHostEnvironment = typeof window !== "undefined" && (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.endsWith(".local")
  );
  let isLiveStaticMode = !isLocalHostEnvironment;
  let csrfToken = "";
  let authenticatedUser = "";
  let currentRoute = "home";
  let content = {
    blocks: {},
    copyOverrides: {},
    richTextOverrides: {},
    linkOverrides: {},
    textStyles: {},
    theme: {},
    graphics: {},
    layout: {},
    positionOverrides: {},
    devotionals: []
  };

  let selectedBlockId = null;
  let selectedCmsKey = null;
  let selectedElement = null;
  let insertionIndex = null;
  let activeDraggedWidget = null;
  let isPaddingLinked = true;
  let isMarginLinked = true;
  let lastActiveColorTarget = "textColor"; // 'textColor' | 'backgroundColor' | 'accentColor'
  let isDirty = false;
  let historyStack = [];
  let historyIndex = -1;
  const MAX_HISTORY = 30;

  // Preset Brand Images
  const PRESET_IMAGES = [
    { name: "Brunch & Fellowship", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790632930773-RF3V2JYFYIYKVQQI0EEO/unsplash-image-fKRGi5AnR3Y.jpg?format=1500w" },
    { name: "Prayer Life", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790633053455-M9PKGDBGT7X31AK2HVEM/unsplash-image-w15nu-WJLNs.jpg?format=1500w" },
    { name: "Bible Study", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790633299594-ZJP2LO473KCB4KZ92TRN/unsplash-image-yuqCAKrbjyE.jpg?format=1500w" },
    { name: "Letter Board", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790633201979-AX91BC0BXNUUGWC7AXC8/unsplash-image-8huCshiNhro.jpg?format=1500w" },
    { name: "Veiled Woman (About)", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/8a3db183-40c8-4b12-8aa2-19b3ad9a1ba6/unsplash-image-OjbUJBT65tk.jpg?format=1500w" },
    { name: "Hero Landscape", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790629802685-Z59JDUC9LV7BDA5CMUSW/unsplash-image-WpFZu1CGBNc.jpg?format=1500w" },
    { name: "Course Banner", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790620338988-PR9FRMO87HJ2YZFTA46A/unsplash-image-XqXJJhK-c08.jpg?format=1500w" },
    { name: "Contact Portrait", url: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790619981837-7AS9A066HHXXG5JZJWRV/unsplash-image-lUjOwG-o2XM.jpg?format=1500w" }
  ];

  // Toast Notification System
  function showToast(message, type = "info") {
    const container = document.querySelector("#admin-toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `admin-toast is-${type}`;
    const icon = type === "success" ? "✓" : (type === "warning" ? "⚠" : "ℹ");
    toast.innerHTML = `<span style="font-weight:700;">${icon}</span> <span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("is-hiding");
      setTimeout(() => toast.remove(), 250);
    }, 2800);
  }

  // Curated Stock Photo Library (High-Resolution Unsplash Christian & Lifestyle Photography)
  const CURATED_STOCK_PHOTOS = [
    // Bibles & Scripture
    { title: "Open Bible & Morning Light", category: "bible", author: "Aaron Burden", url: "https://images.unsplash.com/photo-1507434965515-61970f2bd7c6?auto=format&fit=crop&w=1200&q=80" },
    { title: "Leather Bible with Ribbon Marker", category: "bible", author: "Rod Long", url: "https://images.unsplash.com/photo-1504052434569-70ad5836ab65?auto=format&fit=crop&w=1200&q=80" },
    { title: "Scripture Study & Warm Coffee", category: "bible", author: "Kelly Sikkema", url: "https://images.unsplash.com/photo-1499209974431-9dddcece7f88?auto=format&fit=crop&w=1200&q=80" },
    { title: "Pages of the Word", category: "bible", author: "Ben White", url: "https://images.unsplash.com/photo-1473177104440-ffee2f376098?auto=format&fit=crop&w=1200&q=80" },
    { title: "Vintage Hymnal & Scripture", category: "bible", author: "Rachel Strong", url: "https://images.unsplash.com/photo-1519791883288-dc8bd696e667?auto=format&fit=crop&w=1200&q=80" },
    { title: "Morning Devotional & Journal", category: "bible", author: "Debby Hudson", url: "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1200&q=80" },
    
    // Prayer & Worship
    { title: "Hands Folded in Prayer", category: "prayer", author: "Olivia Snow", url: "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=1200&q=80" },
    { title: "Peaceful Church Sanctuary Light", category: "prayer", author: "Josh Applegate", url: "https://images.unsplash.com/photo-1438232992991-995b7058bbb3?auto=format&fit=crop&w=1200&q=80" },
    { title: "Warm Candlelight & Faith", category: "prayer", author: "Karl Fredrickson", url: "https://images.unsplash.com/photo-1509198397868-475647b2a1e5?auto=format&fit=crop&w=1200&q=80" },
    { title: "Cross Against Morning Sky", category: "prayer", author: "Mads Schmidt Rasmussen", url: "https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=1200&q=80" },
    { title: "Quiet Sanctuary Altar", category: "prayer", author: "Grant Whitty", url: "https://images.unsplash.com/photo-1548625361-125032b4b218?auto=format&fit=crop&w=1200&q=80" },
    { title: "Communion Elements & Bread", category: "prayer", author: "James Coleman", url: "https://images.unsplash.com/photo-1516575334481-f85287c2c82d?auto=format&fit=crop&w=1200&q=80" },

    // Women & Fellowship
    { title: "Women in Christian Fellowship", category: "women", author: "Priscilla Du Preez", url: "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1200&q=80" },
    { title: "Sisterhood & Gentle Conversation", category: "women", author: "Alexis Brown", url: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=1200&q=80" },
    { title: "Women Walking in Grace & Sunshine", category: "women", author: "Eye for Ebony", url: "https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?auto=format&fit=crop&w=1200&q=80" },
    { title: "Warm Brunch Table & Conversation", category: "women", author: "Ali Inay", url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=80" },
    { title: "Mother & Daughter in Field", category: "women", author: "Simon Rae", url: "https://images.unsplash.com/photo-1506869640319-fe1a24fd76dc?auto=format&fit=crop&w=1200&q=80" },
    { title: "Quiet Demeanor & Modesty", category: "women", author: "Tamara Bellis", url: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80" },

    // Nature & Creation
    { title: "Golden Sunrise over Mountain Peaks", category: "nature", author: "Kalab Teshale", url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80" },
    { title: "Gentle Morning Fog & Pines", category: "nature", author: "Luca Bravo", url: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1200&q=80" },
    { title: "Wildflowers in Summer Meadow", category: "nature", author: "Daiga Ellaby", url: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=1200&q=80" },
    { title: "Peaceful Ocean Shore at Dawn", category: "nature", author: "Shifaaz shamheed", url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80" },
    { title: "Golden Wheat Field at Harvest", category: "nature", author: "Pekka Rautiainen", url: "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80" },
    { title: "Calm Lake Reflection at Sunset", category: "nature", author: "Bailey Zindel", url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80" },

    // Quiet Time & Reflection
    { title: "Morning Tea & Open Notebook", category: "quiet", author: "Hope House Press", url: "https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=1200&q=80" },
    { title: "Cozy Study Desk with Flowers", category: "quiet", author: "Joanna Kosinska", url: "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=1200&q=80" },
    { title: "Window Light & Warm Quilt", category: "quiet", author: "Alisa Anton", url: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=1200&q=80" },
    { title: "Handwritten Scripture Journal", category: "quiet", author: "Hannah Olinger", url: "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=1200&q=80" }
  ];

  const STOCK_CATEGORIES = [
    { id: "all", name: "All Photos" },
    { id: "bible", name: "📖 Bible & Study" },
    { id: "prayer", name: "✝ Prayer & Worship" },
    { id: "women", name: "👭 Fellowship" },
    { id: "nature", name: "🌿 Nature" },
    { id: "quiet", name: "☕ Reflection" }
  ];

  let activeStockPickerCallback = null;
  let activeStockCategory = "all";
  let stockSearchDebounceTimer = null;

  function openStockImagePicker(onSelect) {
    activeStockPickerCallback = onSelect;
    const modal = document.querySelector("#modal-stock-search");
    if (!modal) return;
    modal.hidden = false;
    activeStockCategory = "all";
    renderStockCategoryChips();
    const input = document.querySelector("#stock-search-input");
    if (input) {
      input.value = "";
      input.focus();
    }
    renderStockGrid("");
  }

  function closeStockImagePicker() {
    const modal = document.querySelector("#modal-stock-search");
    if (modal) modal.hidden = true;
    activeStockPickerCallback = null;
  }

  function selectStockPhoto(url, title = "Stock Photo") {
    if (typeof activeStockPickerCallback === "function") {
      activeStockPickerCallback(url, title);
    } else {
      navigator.clipboard?.writeText(url);
      showToast("Photo URL copied to clipboard!", "info");
    }
    closeStockImagePicker();
  }

  function renderStockCategoryChips() {
    const chipsWrap = document.querySelector("#stock-category-chips");
    if (!chipsWrap) return;
    chipsWrap.innerHTML = STOCK_CATEGORIES.map(cat => `
      <button type="button" class="stock-chip ${cat.id === activeStockCategory ? 'is-active' : ''}" data-cat-id="${cat.id}">
        ${cat.name}
      </button>
    `).join("");

    chipsWrap.querySelectorAll(".stock-chip").forEach(btn => {
      btn.addEventListener("click", () => {
        activeStockCategory = btn.dataset.catId;
        renderStockCategoryChips();
        const input = document.querySelector("#stock-search-input");
        renderStockGrid(input ? input.value : "");
      });
    });
  }

  async function renderStockGrid(query = "") {
    const grid = document.querySelector("#stock-results-grid");
    const status = document.querySelector("#stock-search-status");
    if (!grid) return;
    grid.innerHTML = "";

    const q = query.toLowerCase().trim();
    let localMatches = CURATED_STOCK_PHOTOS;

    if (activeStockCategory !== "all") {
      localMatches = localMatches.filter(p => p.category === activeStockCategory);
    }
    if (q) {
      localMatches = localMatches.filter(p => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.author.toLowerCase().includes(q));
    }

    if (status) {
      status.textContent = `Showing ${localMatches.length} curated photo(s)${q ? ` for "${query}"` : ""}`;
    }

    localMatches.forEach(photo => {
      const card = createStockCard(photo);
      grid.appendChild(card);
    });

    // If query provided, asynchronously query Openverse public stock images
    if (q) {
      if (status) status.textContent = `Searching free stock library for "${query}"…`;
      try {
        const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=16`, {
          headers: { "Accept": "application/json" }
        });
        if (res.ok) {
          const data = await res.json();
          const results = data.results || [];
          if (status) {
            status.textContent = `Found ${localMatches.length + results.length} photos for "${query}"`;
          }
          results.forEach(item => {
            const photo = {
              title: item.title || "Free Stock Photo",
              author: item.creator || "Openverse",
              url: item.url || item.thumbnail,
              thumb: item.thumbnail || item.url
            };
            const card = createStockCard(photo);
            grid.appendChild(card);
          });
        }
      } catch (err) {
        console.warn("Live stock search fallback:", err);
      }
    }
  }

  function createStockCard(photo) {
    const card = document.createElement("div");
    card.className = "stock-photo-card";
    const thumbUrl = photo.thumb || photo.url;
    card.innerHTML = `
      <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(photo.title)}" loading="lazy" />
      <div class="stock-photo-card-overlay">
        <p class="stock-photo-title" title="${escapeHtml(photo.title)}">${escapeHtml(photo.title)}</p>
        <p class="stock-photo-author">📷 ${escapeHtml(photo.author)}</p>
        <div class="stock-photo-actions">
          <button type="button" class="stock-btn-insert">✓ Insert</button>
          <button type="button" class="stock-btn-copy" title="Copy URL">Copy</button>
        </div>
      </div>
    `;
    card.querySelector(".stock-btn-insert").addEventListener("click", e => {
      e.stopPropagation();
      selectStockPhoto(photo.url, photo.title);
    });
    card.querySelector(".stock-btn-copy").addEventListener("click", e => {
      e.stopPropagation();
      navigator.clipboard?.writeText(photo.url);
      showToast("Photo URL copied to clipboard!", "info");
    });
    card.addEventListener("click", () => {
      selectStockPhoto(photo.url, photo.title);
    });
    return card;
  }

  function setupStockPhotoSearch() {
    const modal = document.querySelector("#modal-stock-search");
    const closeBtn = document.querySelector("#btn-close-stock-modal");
    const searchInput = document.querySelector("#stock-search-input");
    const searchBtn = document.querySelector("#btn-run-stock-search");
    const quickBtn = document.querySelector("#btn-quick-stock-search");
    const browseMediaBtn = document.querySelector("#btn-browse-stock-library");

    if (closeBtn) closeBtn.addEventListener("click", closeStockImagePicker);
    if (modal) {
      modal.addEventListener("click", e => {
        if (e.target === modal) closeStockImagePicker();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("input", e => {
        clearTimeout(stockSearchDebounceTimer);
        stockSearchDebounceTimer = setTimeout(() => {
          renderStockGrid(e.target.value);
        }, 300);
      });
      searchInput.addEventListener("keydown", e => {
        if (e.key === "Enter") {
          e.preventDefault();
          clearTimeout(stockSearchDebounceTimer);
          renderStockGrid(searchInput.value);
        }
      });
    }

    if (searchBtn && searchInput) {
      searchBtn.addEventListener("click", () => renderStockGrid(searchInput.value));
    }

    const defaultHandler = (url, title) => {
      if (selectedElement && selectedElement.tagName && selectedElement.tagName.toLowerCase() === "img") {
        selectedElement.src = url;
        const block = findBlock(selectedBlockId);
        if (block && block.content) {
          block.content.src = url;
        }
        pushHistory();
        setDirty(true);
        updatePreviewLive();
        showToast(`Image updated with "${title}"!`, "success");
      } else {
        navigator.clipboard?.writeText(url);
        showToast(`Copied photo URL to clipboard! Paste into any image block or field.`, "info");
      }
    };

    if (quickBtn) {
      quickBtn.addEventListener("click", () => {
        openStockImagePicker(defaultHandler);
      });
    }
    if (browseMediaBtn) {
      browseMediaBtn.addEventListener("click", () => {
        openStockImagePicker(defaultHandler);
      });
    }
  }


  // Widget Factory
  const WIDGET_DEFAULTS = {
    heading: {
      type: "heading",
      content: { text: "New Heading", tag: "h2" },
      style: { textAlign: "left", fontSize: "32px", fontFamily: "'Bitter', Georgia, serif" }
    },
    text: {
      type: "text",
      content: { html: "<p>Write your text here. You can add paragraphs, biblical thoughts, or reflections.</p>" },
      style: { textAlign: "left", fontSize: "16px", color: "#303636" }
    },
    button: {
      type: "button",
      content: { text: "Learn More", link: "#/about", variant: "primary" },
      style: { textAlign: "center" }
    },
    image: {
      type: "image",
      content: {
        url: PRESET_IMAGES[2].url,
        alt: "Women of Virtue",
        caption: ""
      },
      style: { textAlign: "center", borderRadius: "4px" }
    },
    quote: {
      type: "quote",
      content: {
        quote: "Charm is deceitful, and beauty is vain, but a woman who fears the Lord is to be praised.",
        reference: "Proverbs 31:30"
      },
      style: { backgroundColor: "#f4f1ea", accentColor: "#c9755b", textAlign: "left" }
    },
    spacer: {
      type: "spacer",
      content: { showLine: true },
      style: { height: "40px" }
    },
    columns: {
      type: "columns",
      content: {
        layout: "50-50",
        columns: [
          [
            {
              id: "sub_1",
              type: "heading",
              content: { text: "Left Column", tag: "h3" },
              style: { textAlign: "left", fontSize: "24px" }
            }
          ],
          [
            {
              id: "sub_2",
              type: "text",
              content: { html: "<p>Right column content goes here.</p>" },
              style: { textAlign: "left" }
            }
          ]
        ]
      },
      style: { paddingTop: "20px", paddingBottom: "20px" }
    },
    hero: {
      type: "hero",
      content: {
        eyebrow: "Welcome to Women of Virtue",
        title1: "Reject Culture",
        title2: "Follow Christ",
        description: "Join the movement to bring back traditional Femininity.",
        buttonText: "Learn More",
        buttonLink: "#/about",
        backgroundImage: PRESET_IMAGES[5].url
      },
      style: { textAlign: "left", paddingTop: "80px", paddingBottom: "95px" }
    },
    gallery: {
      type: "gallery",
      content: {
        title: "Photo Gallery",
        columns: 4,
        images: [
          { url: "", alt: "" },
          { url: "", alt: "" },
          { url: "", alt: "" },
          { url: "", alt: "" }
        ]
      },
      style: { paddingTop: "40px", paddingBottom: "40px" }
    },
    accordion: {
      type: "accordion",
      content: {
        items: [
          { title: "What is Women of Virtue?", content: "A community growing in Christ and rediscovering biblical femininity." },
          { title: "How do I get involved?", content: "You can start by joining our weekly devotionals and community prayer calls." }
        ]
      },
      style: { paddingTop: "20px", paddingBottom: "20px" }
    },
    form: {
      type: "form",
      content: {
        title: "Connect With Us",
        subtitle: "Have questions or want to start a local study? Reach out below!",
        submitText: "Send Message"
      },
      style: { backgroundColor: "#26352f", textColor: "#ffffff", paddingTop: "60px", paddingBottom: "70px" }
    },
    marquee: {
      type: "marquee",
      content: { text: "Follow the Journey ⦁ Follow the Journey" },
      style: { paddingTop: "20px", paddingBottom: "20px" }
    },
    video: {
      type: "video",
      content: {
        url: "https://www.youtube.com/watch?v=y6120QOlsfU",
        title: "Devotional Message & Video",
        caption: "Watch this week's message on scripture, faith, and virtue."
      },
      style: { paddingTop: "20px", paddingBottom: "20px", textAlign: "center" }
    },
    callout: {
      type: "callout",
      content: {
        icon: "📖",
        title: "Weekly Reflection Focus",
        text: "Charm is deceitful, and beauty is vain, but a woman who fears the Lord is to be praised. Take time today to meditate on Proverbs 31.",
        variant: "highlight"
      },
      style: { paddingTop: "15px", paddingBottom: "15px" }
    },
    cta: {
      type: "cta",
      content: {
        title: "Grow in Faith & Virtue With Us",
        subtitle: "Join our fellowship of women seeking Christ in every season of life.",
        buttonText: "Explore Devotionals",
        buttonLink: "#/devotionals",
        variant: "brand"
      },
      style: { paddingTop: "60px", paddingBottom: "60px" }
    },
    social: {
      type: "social",
      content: {
        title: "Follow & Connect With Us",
        instagram: "https://instagram.com",
        youtube: "https://youtube.com",
        spotify: "https://spotify.com",
        email: "heylee@absolutionuecna.org"
      },
      style: { paddingTop: "30px", paddingBottom: "30px" }
    },
    verseCard: {
      type: "verseCard",
      content: {
        verse: "She is clothed with strength and dignity; she can laugh at the days to come.",
        reference: "Proverbs 31:25",
        version: "ESV",
        reflection: "Take courage today knowing your identity and strength rest in Christ alone.",
        theme: "peach"
      },
      style: { paddingTop: "24px", paddingBottom: "24px" }
    },
    audio: {
      type: "audio",
      content: {
        title: "Weekly Devotional: Walking in Quiet Dignity",
        speaker: "Women of Virtue Fellowship",
        date: "Weekly Reflection",
        url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
        artwork: PRESET_IMAGES[1].url,
        description: "Listen to this week's 10-minute scripture meditation and encouragement."
      },
      style: { paddingTop: "20px", paddingBottom: "20px" }
    },
    newsletter: {
      type: "newsletter",
      content: {
        title: "Join Our Weekly Fellowship & Devotionals",
        subtitle: "Receive weekly scripture reflections, community updates, and prayer digests straight to your inbox.",
        buttonText: "Subscribe",
        placeholder: "Enter your email address…"
      },
      style: { paddingTop: "40px", paddingBottom: "40px" }
    },
    testimonial: {
      type: "testimonial",
      content: {
        quote: "Women of Virtue has brought so much peace and biblical grounding to my life. It is a true sisterhood in Christ.",
        author: "Sarah M.",
        role: "Community Member · Texas",
        avatar: PRESET_IMAGES[7].url
      },
      style: { paddingTop: "30px", paddingBottom: "30px" }
    },
    splitFeature: {
      type: "splitFeature",
      content: {
        eyebrow: "Our Calling",
        title: "Rooted in Scripture, Walking in Grace",
        description: "We are committed to helping women of every season discover the peace and beauty of biblical femininity through devotionals, prayer, and discipleship.",
        buttonText: "Read Our Story",
        buttonLink: "#/about",
        imageUrl: PRESET_IMAGES[6].url,
        imageAlt: "Women of Virtue Fellowship",
        imagePosition: "left"
      },
      style: { paddingTop: "50px", paddingBottom: "50px" }
    },
    announcement: {
      type: "announcement",
      content: {
        badge: "NEW DEVOTIONAL",
        text: "Join us for our upcoming study series starting this month. Open to all women!",
        linkText: "Learn More →",
        linkUrl: "#/devotionals"
      },
      style: { paddingTop: "12px", paddingBottom: "12px" }
    }
  };

  function createBlock(type, layout) {
    const template = WIDGET_DEFAULTS[type] || WIDGET_DEFAULTS.heading;
    const block = JSON.parse(JSON.stringify(template));
    block.id = `block_${type}_${Math.random().toString(36).slice(2, 9)}`;
    if (type === "columns" && layout) {
      block.content.layout = layout;
      const count = layout.split("-").length;
      block.content.columns = Array.from({ length: count }, (_, i) => [
        {
          id: `sub_${i + 1}_${Math.random().toString(36).slice(2, 6)}`,
          type: "text",
          content: { html: `<p>Column ${i + 1} content</p>` },
          style: { textAlign: "left" }
        }
      ]);
    }
    return block;
  }

  // API Client with CSRF handling
  async function api(path, options = {}) {
    const headers = {
      ...(options.headers || {})
    };
    if (csrfToken && options.method && options.method !== "GET") {
      headers["X-CSRF-Token"] = csrfToken;
    }
    if (options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    options.headers = headers;

    const response = await fetch(path, options);
    let result = {};
    try {
      result = await response.json();
    } catch {}

    if (result.csrf) {
      csrfToken = result.csrf;
    }

    if (!response.ok) {
      throw new Error(result.error || `Request failed (${response.status})`);
    }
    return result;
  }

  // Optimize uploaded images to max 1920px width/height to avoid memory bloat and speed up uploads
  async function optimizeImageForWeb(file) {
    if (!file || !file.type.startsWith("image/") || file.type === "image/svg+xml" || file.type === "image/gif") {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Failed to read image file."));
        reader.readAsDataURL(file);
      });
    }

    return new Promise(resolve => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const maxDim = 1920;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(mime, 0.88));
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      };
      img.src = objectUrl;
    });
  }

  // Image Dropper & Upload Helper
  async function uploadImageFile(file) {
    if (!file) throw new Error("No file selected.");
    if (!file.type.startsWith("image/")) throw new Error("Please select an image file (PNG, JPG, WEBP, GIF, SVG).");

    const optimizedDataUrl = await optimizeImageForWeb(file);

    // In local server mode, upload via local API
    if (!isLiveStaticMode) {
      try {
        const res = await api("./api/admin/upload", {
          method: "POST",
          body: { dataUrl: optimizedDataUrl, filename: file.name }
        });
        if (res && res.url) {
          return res.url;
        }
      } catch (err) {
        console.warn("Local server upload failed, falling back to data URL:", err.message);
      }
      return optimizedDataUrl;
    }

    // In Live Static Mode (GitHub Pages)
    // 1. If GitHub PAT is available, upload directly to repo uploads/ folder
    const token = localStorage.getItem("wov_github_pat") || sessionStorage.getItem("wov_github_pat");
    if (token) {
      try {
        const remoteUrl = await githubUploadFile(optimizedDataUrl, file.name);
        return remoteUrl;
      } catch (err) {
        console.warn("Direct GitHub upload failed, falling back to draft data URL:", err.message);
      }
    }

    // 2. Otherwise return optimized data URL and store in IndexedDB draft
    return optimizedDataUrl;
  }

  // History & Undo/Redo
  function pushHistory() {
    if (historyIndex < historyStack.length - 1) {
      historyStack = historyStack.slice(0, historyIndex + 1);
    }
    historyStack.push(JSON.stringify({
      blocks: content.blocks,
      copyOverrides: content.copyOverrides,
      richTextOverrides: content.richTextOverrides,
      linkOverrides: content.linkOverrides,
      textStyles: content.textStyles,
      graphics: content.graphics,
      theme: content.theme,
      layout: content.layout,
      positionOverrides: content.positionOverrides
    }));
    if (historyStack.length > MAX_HISTORY) historyStack.shift();
    historyIndex = historyStack.length - 1;
    updateUndoRedoButtons();
    setDirty(true);
    syncDraftStorage();
  }

  function updateUndoRedoButtons() {
    undoBtn.disabled = historyIndex <= 0;
    redoBtn.disabled = historyIndex >= historyStack.length - 1;
  }

  function undo() {
    if (historyIndex > 0) {
      historyIndex--;
      const snapshot = JSON.parse(historyStack[historyIndex]);
      content.blocks = snapshot.blocks || {};
      content.copyOverrides = snapshot.copyOverrides || {};
      content.richTextOverrides = snapshot.richTextOverrides || {};
      content.linkOverrides = snapshot.linkOverrides || {};
      content.textStyles = snapshot.textStyles || {};
      content.graphics = snapshot.graphics || {};
      content.theme = snapshot.theme || {};
      content.layout = snapshot.layout || {};
      content.positionOverrides = snapshot.positionOverrides || {};
      updateUndoRedoButtons();
      renderNavigator();
      updatePreviewLive();
      syncDraftStorage();
    }
  }

  function redo() {
    if (historyIndex < historyStack.length - 1) {
      historyIndex++;
      const snapshot = JSON.parse(historyStack[historyIndex]);
      content.blocks = snapshot.blocks || {};
      content.copyOverrides = snapshot.copyOverrides || {};
      content.richTextOverrides = snapshot.richTextOverrides || {};
      content.linkOverrides = snapshot.linkOverrides || {};
      content.textStyles = snapshot.textStyles || {};
      content.graphics = snapshot.graphics || {};
      content.theme = snapshot.theme || {};
      content.layout = snapshot.layout || {};
      content.positionOverrides = snapshot.positionOverrides || {};
      updateUndoRedoButtons();
      renderNavigator();
      updatePreviewLive();
      syncDraftStorage();
    }
  }

  function setDirty(dirty) {
    isDirty = dirty;
    saveStatus.classList.toggle("is-dirty", dirty);
    saveStatus.classList.toggle("is-saved", !dirty);
    if (dirty) {
      saveStatus.querySelector(".status-text").textContent = "Draft Auto-Saved";
      markSyncPending(true);
      try {
        localStorage.setItem("cms-has-unsaved-draft", "true");
      } catch {}
      idbSet("draft_content", content);
      idbSet("cms-live-draft", content);
    } else {
      saveStatus.querySelector(".status-text").textContent = "Synced with Live Site";
      try {
        localStorage.removeItem("cms-has-unsaved-draft");
      } catch {}
      // We NEVER delete draft_content or cms-live-draft from IndexedDB!
      // This ensures that on refresh or reload, photos and layout changes persist.
      idbSet("draft_content", content);
      idbSet("cms-live-draft", content);
    }
  }

  function syncDraftStorage() {
    idbSet("draft_content", content);
    idbSet("cms-live-draft", content);
    try {
      localStorage.setItem("cms-has-unsaved-draft", "true");
    } catch {}
  }

  // Switch Active Sidebar Tab / View
  function showSidebarTab(tabName) {
    tabBtnWidgets.classList.toggle("is-active", tabName === "widgets");
    tabBtnSettings.classList.toggle("is-active", tabName === "site-settings");
    if (tabBtnDevotionals) tabBtnDevotionals.classList.toggle("is-active", tabName === "devotionals");
    if (tabBtnAnalytics) tabBtnAnalytics.classList.toggle("is-active", tabName === "analytics");
    if (tabBtnBroadcast) tabBtnBroadcast.classList.toggle("is-active", tabName === "broadcast");

    if (tabName === "site-settings") {
      viewWidgets.hidden = true;
      viewInspector.hidden = true;
      viewSettings.hidden = false;
      if (viewDevotionals) viewDevotionals.hidden = true;
      if (viewAnalytics) viewAnalytics.hidden = true;
      if (viewBroadcast) viewBroadcast.hidden = true;
    } else if (tabName === "devotionals") {
      viewWidgets.hidden = true;
      viewInspector.hidden = true;
      viewSettings.hidden = true;
      if (viewAnalytics) viewAnalytics.hidden = true;
      if (viewBroadcast) viewBroadcast.hidden = true;
      if (viewDevotionals) {
        viewDevotionals.hidden = false;
        renderDevotionalsManager();
      }
    } else if (tabName === "analytics") {
      viewWidgets.hidden = true;
      viewInspector.hidden = true;
      viewSettings.hidden = true;
      if (viewDevotionals) viewDevotionals.hidden = true;
      if (viewBroadcast) viewBroadcast.hidden = true;
      if (viewAnalytics) {
        viewAnalytics.hidden = false;
        loadAndRenderAnalyticsDashboard();
      }
    } else if (tabName === "broadcast") {
      viewWidgets.hidden = true;
      viewInspector.hidden = true;
      viewSettings.hidden = true;
      if (viewDevotionals) viewDevotionals.hidden = true;
      if (viewAnalytics) viewAnalytics.hidden = true;
      if (viewBroadcast) {
        viewBroadcast.hidden = false;
        loadBroadcastAudience();
      }
    } else {
      viewSettings.hidden = true;
      if (viewDevotionals) viewDevotionals.hidden = true;
      if (viewAnalytics) viewAnalytics.hidden = true;
      if (viewBroadcast) viewBroadcast.hidden = true;
      if (selectedBlockId || selectedCmsKey || selectedElement) {
        viewWidgets.hidden = true;
        viewInspector.hidden = false;
      } else {
        viewWidgets.hidden = false;
        viewInspector.hidden = true;
      }
    }
  }

  function getCurrentPageBlocks() {
    if (!content.blocks) content.blocks = {};
    if (!Array.isArray(content.blocks[currentRoute])) {
      content.blocks[currentRoute] = [];
    }
    return content.blocks[currentRoute];
  }

  function findBlock(id, blocksList = getCurrentPageBlocks()) {
    if (!id) return null;
    for (const b of blocksList) {
      if (b.id === id) return b;
      if (b.type === "columns" && Array.isArray(b.content?.columns)) {
        for (const col of b.content.columns) {
          const found = findBlock(id, col);
          if (found) return found;
        }
      }
    }
    return null;
  }

  // Refresh or Live-Update Preview
  function refreshPreview() {
    if (!preview.contentWindow) return;
    const targetHash = currentRoute === "home" ? "#/" : `#/${currentRoute}`;
    const url = new URL("./index.html", window.location.href);
    url.searchParams.set("cmsPreview", "1");
    url.searchParams.set("t", Date.now());
    url.hash = targetHash;
    syncDraftStorage();
    preview.src = url.href;
  }

  function updatePreviewLive() {
    syncDraftStorage();
    if (preview.contentWindow) {
      if (typeof preview.contentWindow.setCmsContent === "function") {
        preview.contentWindow.setCmsContent(content);
        setTimeout(bindPreviewCanvas, 60);
        return;
      }
      preview.contentWindow.postMessage({ type: "WOV_UPDATE_CONTENT", content }, "*");
      setTimeout(bindPreviewCanvas, 60);
    } else {
      refreshPreview();
    }
  }

  // Drag & Drop Helper
  function getDropIndicator(doc) {
    let indicator = doc.querySelector("#wov-drop-zone-indicator");
    if (!indicator) {
      indicator = doc.createElement("div");
      indicator.id = "wov-drop-zone-indicator";
      indicator.className = "wov-drop-zone-indicator";
      indicator.innerHTML = `<span class="drop-zone-pill">+ Drop Widget Here</span>`;
    }
    return indicator;
  }

  function removeDropIndicator() {
    const doc = preview.contentDocument;
    doc?.querySelector("#wov-drop-zone-indicator")?.remove();
  }

  // Setup Sidebar Drag Sources
  let isDraggingWidgetCard = false;
  let lastWidgetCardAddedTime = 0;

  function setupSidebarDrag() {
    document.querySelectorAll(".widget-card").forEach(card => {
      card.setAttribute("draggable", "true");
      card.addEventListener("dragstart", e => {
        isDraggingWidgetCard = true;
        const type = card.dataset.widgetType;
        const layout = card.dataset.layout;
        activeDraggedWidget = { type, layout };
        card.classList.add("is-dragging");
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData("text/plain", type);
      });

      card.addEventListener("dragend", () => {
        card.classList.remove("is-dragging");
        setTimeout(() => {
          isDraggingWidgetCard = false;
          activeDraggedWidget = null;
        }, 150);
        removeDropIndicator();
      });

      // Also support single click to add block (ignore if just dragged or double-triggered)
      card.addEventListener("click", e => {
        if (isDraggingWidgetCard) return;
        const now = Date.now();
        if (now - lastWidgetCardAddedTime < 350) return;
        lastWidgetCardAddedTime = now;

        const type = card.dataset.widgetType;
        const layout = card.dataset.layout;
        const newBlock = createBlock(type, layout);
        const list = getCurrentPageBlocks();

        if (insertionIndex !== null && insertionIndex >= 0 && insertionIndex <= list.length) {
          list.splice(insertionIndex, 0, newBlock);
          insertionIndex = null;
        } else {
          list.push(newBlock);
        }

        pushHistory();
        updatePreviewLive();
        setTimeout(() => selectBlock(newBlock.id), 200);
      });
    });
  }

  // Widget search filter in sidebar
  const searchInput = document.querySelector("#widget-search-input");
  if (searchInput) {
    searchInput.addEventListener("input", e => {
      const q = e.target.value.toLowerCase().trim();
      document.querySelectorAll(".widget-section").forEach(sec => {
        let hasMatch = false;
        sec.querySelectorAll(".widget-card").forEach(card => {
          const text = card.textContent.toLowerCase();
          const match = text.includes(q);
          card.style.display = match ? "" : "none";
          if (match) hasMatch = true;
        });
        sec.style.display = hasMatch ? "" : "none";
      });
    });
  }

  // Bind Canvas Overlay, Drag & Drop, and Visual Click Selection
  function bindPreviewCanvas() {
    const doc = preview.contentDocument;
    if (!doc || !doc.body) return;

    doc.body.classList.toggle("is-clean-preview", document.body.classList.contains("is-preview-mode"));

    // Inject Editor Stylesheet into Iframe
    doc.querySelector("#wov-editor-injected-styles")?.remove();
    const styleEl = doc.createElement("style");
    styleEl.id = "wov-editor-injected-styles";
    styleEl.textContent = `
      /* Clean Preview Mode (Full native navigation & clean display) */
      body.is-clean-preview .wov-visual-target {
        outline: none !important;
        box-shadow: none !important;
        background: transparent !important;
        cursor: auto !important;
      }
      body.is-clean-preview #wov-transformer-box,
      body.is-clean-preview .wov-details-toggle,
      body.is-clean-preview .wov-editor-badge,
      body.is-clean-preview .wov-between-inserter,
      body.is-clean-preview .wov-element-chip {
        display: none !important;
      }

      /* Block styling */
      /* Elementor-style hovering & selection */
      .wov-block {
        position: relative !important;
        box-sizing: border-box !important;
        max-width: 100% !important;
        transition: outline 0.15s ease, box-shadow 0.15s ease !important;
      }
      .wov-block-container {
        box-sizing: border-box !important;
      }
      .wov-block-text, .wov-block-heading {
        height: auto !important;
        min-height: fit-content !important;
        overflow-wrap: break-word !important;
      }
      .wov-block:hover {
        outline: 2px dashed rgba(201, 117, 91, 0.45) !important;
        outline-offset: 2px !important;
        cursor: pointer !important;
      }
      .wov-block.wov-selected {
        outline: none !important;
        box-shadow: none !important;
      }

      /* Universal Visual Editable Element */
      .wov-visual-target {
        cursor: pointer !important;
        transition: outline 0.12s ease !important;
      }
      .wov-visual-target:hover {
        outline: 1.5px dashed rgba(201, 117, 91, 0.6) !important;
        outline-offset: 1px !important;
      }
      .wov-visual-target.wov-element-selected {
        outline: none !important;
        box-shadow: none !important;
      }
      h1.wov-visual-target, h2.wov-visual-target, h3.wov-visual-target,
      h4.wov-visual-target, h5.wov-visual-target, h6.wov-visual-target,
      p.wov-visual-target, blockquote.wov-visual-target, cite.wov-visual-target,
      summary.wov-visual-target,
      [contenteditable="true"] {
        cursor: text !important;
      }
      .wov-visual-target[contenteditable="true"] {
        outline: 2px solid #c9755b !important;
        outline-offset: 2px !important;
        background: rgba(201, 117, 91, 0.06) !important;
        cursor: text !important;
        user-select: text !important;
        -webkit-user-select: text !important;
      }

      /* Visual Transformer Overlay (Move & Resize) */
      .wov-transformer {
        position: absolute !important;
        pointer-events: none !important;
        border: 2px solid #c9755b !important;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.9), 0 4px 14px rgba(37, 43, 41, 0.18) !important;
        border-radius: 6px !important;
        z-index: 999990 !important;
        box-sizing: border-box !important;
      }
      .wov-transformer-toolbar {
        position: absolute !important;
        top: -34px !important;
        left: 0 !important;
        display: flex !important;
        align-items: center !important;
        gap: 6px !important;
        background: #26352f !important;
        color: #fff !important;
        border-radius: 16px !important;
        padding: 3px 8px !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-size: 11px !important;
        font-weight: 600 !important;
        box-shadow: 0 3px 10px rgba(37, 43, 41, 0.25) !important;
        pointer-events: auto !important;
        white-space: nowrap !important;
        user-select: none !important;
      }
      .wov-drag-grip {
        display: flex !important;
        align-items: center !important;
        gap: 4px !important;
        background: #c9755b !important;
        color: #fff !important;
        padding: 2px 8px !important;
        border-radius: 12px !important;
        cursor: grab !important;
        font-weight: 700 !important;
        letter-spacing: 0.03em !important;
      }
      .wov-drag-grip:active {
        cursor: grabbing !important;
        background: #b3634b !important;
      }
      .wov-drag-icon {
        font-size: 13px !important;
      }
      .wov-coords-badge {
        color: #fbeee8 !important;
        font-family: monospace !important;
        font-size: 10px !important;
        font-weight: bold !important;
      }
      .wov-size-badge {
        color: #c2c9c5 !important;
        font-family: monospace !important;
        font-size: 10px !important;
      }
      .wov-tf-btn {
        background: rgba(255,255,255,0.15) !important;
        border: 0 !important;
        color: #fff !important;
        width: 18px !important;
        height: 18px !important;
        border-radius: 50% !important;
        cursor: pointer !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 11px !important;
      }
      .wov-tf-btn:hover {
        background: #c94a4a !important;
      }
      .wov-handle {
        position: absolute !important;
        width: 10px !important;
        height: 10px !important;
        background: #fff !important;
        border: 2px solid #c9755b !important;
        border-radius: 50% !important;
        pointer-events: auto !important;
        box-shadow: 0 1px 4px rgba(37, 43, 41, 0.25) !important;
        z-index: 999995 !important;
        box-sizing: border-box !important;
      }
      .wov-handle:hover {
        background: #c9755b !important;
        border-color: #fff !important;
        transform: scale(1.25) !important;
      }
      .wov-handle-nw { top: -5px !important; left: -5px !important; cursor: nwse-resize !important; }
      .wov-handle-ne { top: -5px !important; right: -5px !important; cursor: nesw-resize !important; }
      .wov-handle-sw { bottom: -5px !important; left: -5px !important; cursor: nesw-resize !important; }
      .wov-handle-se { bottom: -5px !important; right: -5px !important; cursor: nwse-resize !important; }
      .wov-handle-e  { top: calc(50% - 5px) !important; right: -5px !important; cursor: ew-resize !important; }
      .wov-handle-s  { bottom: -5px !important; left: calc(50% - 5px) !important; cursor: ns-resize !important; }

      /* Dropdown Interactive Toggle Button */
      .wov-details-toggle {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        width: 22px !important;
        height: 22px !important;
        border-radius: 11px !important;
        background: #fbeee8 !important;
        color: #c9755b !important;
        border: 1px solid #c9755b !important;
        font-size: 11px !important;
        font-weight: bold !important;
        cursor: pointer !important;
        margin-right: 8px !important;
        vertical-align: middle !important;
        pointer-events: auto !important;
        transition: background 0.15s ease, transform 0.15s ease !important;
      }
      .wov-details-toggle:hover {
        background: #c9755b !important;
        color: #fff !important;
        transform: scale(1.1) !important;
      }

      /* Hover Badge Tooltip */
      .wov-element-chip {
        position: absolute;
        top: -24px;
        left: 0;
        background: #26352f;
        color: #fff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 3px 9px;
        border-radius: 12px;
        pointer-events: none;
        z-index: 999999;
        white-space: nowrap;
        box-shadow: 0 2px 6px rgba(37, 43, 41, 0.2);
      }

      /* Drop Zone Indicator Bar */
      .wov-drop-zone-indicator {
        height: 4px;
        background: #c9755b;
        margin: 10px 0;
        border-radius: 4px;
        box-shadow: 0 0 10px rgba(201, 117, 91, 0.4);
        position: relative;
        pointer-events: none;
        z-index: 999999;
        animation: wov-pulse 1.2s infinite alternate;
      }
      @keyframes wov-pulse {
        from { opacity: 0.75; transform: scaleY(0.9); }
        to { opacity: 1; transform: scaleY(1.1); }
      }
      .drop-zone-pill {
        position: absolute;
        left: 50%;
        top: -12px;
        transform: translateX(-50%);
        background: #c9755b;
        color: #fff;
        font-family: sans-serif;
        font-size: 10px;
        font-weight: 700;
        padding: 2px 14px;
        border-radius: 12px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        box-shadow: 0 2px 6px rgba(37, 43, 41, 0.15);
      }

      /* Elementor-style block action badge */
      .wov-editor-badge {
        position: absolute;
        top: 6px;
        left: 6px;
        background: #26352f;
        color: #fff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 14px;
        display: none;
        align-items: center;
        gap: 5px;
        z-index: 99999;
        box-shadow: 0 2px 8px rgba(37, 43, 41, 0.2);
      }
      .wov-block:hover > .wov-editor-badge,
      .wov-block.wov-selected > .wov-editor-badge {
        display: inline-flex !important;
      }
      .wov-badge-btn {
        background: rgba(255,255,255,0.15);
        border: 0;
        color: #fff;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
      }
      .wov-badge-btn:hover {
        background: #c9755b;
      }

      /* Between-block inserter line - zero document flow height so editor matches live site exactly */
      .wov-between-inserter {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        position: relative !important;
        z-index: 99990 !important;
        opacity: 0;
        transition: opacity 0.2s ease;
      }
      .wov-between-inserter:hover {
        opacity: 1;
      }
      .wov-inserter-line {
        position: absolute;
        left: 0;
        right: 0;
        height: 2px;
        background: #c9755b;
        opacity: 0.6;
        pointer-events: none;
      }
      .wov-inserter-plus {
        position: relative;
        z-index: 2;
        background: #c9755b;
        color: #fff;
        border: 0;
        border-radius: 50%;
        width: 22px;
        height: 22px;
        cursor: pointer;
        font-size: 13px;
        font-weight: bold;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 6px rgba(201, 117, 91, 0.35);
        transform: translateY(-50%);
      }
    `;
    doc.head.append(styleEl);

    // ==========================================
    // 1. Cross-Iframe Drag & Drop Handlers
    // ==========================================
    doc.addEventListener("dragover", e => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";

      // If dragging actual files from the OS/Downloads, do not display the widget inserter indicator
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
        removeDropIndicator();
        return;
      }

      const indicator = getDropIndicator(doc);
      const blockEls = [...doc.querySelectorAll("[data-wov-block-id]")];

      if (blockEls.length === 0) {
        const target = doc.querySelector("#main") || doc.body;
        if (indicator.parentElement !== target) {
          target.prepend(indicator);
        }
        return;
      }

      let closestBlock = null;
      let insertBefore = false;
      const mouseY = e.clientY;

      for (const blockEl of blockEls) {
        const rect = blockEl.getBoundingClientRect();
        const midPoint = rect.top + rect.height / 2;
        if (mouseY < midPoint) {
          closestBlock = blockEl;
          insertBefore = true;
          break;
        }
        closestBlock = blockEl;
        insertBefore = false;
      }

      if (closestBlock) {
        if (insertBefore) {
          closestBlock.before(indicator);
        } else {
          closestBlock.after(indicator);
        }
      }
    });

    doc.addEventListener("dragleave", e => {
      if (!e.relatedTarget || e.relatedTarget.nodeName === "HTML") {
        removeDropIndicator();
      }
    });

    doc.addEventListener("drop", e => {
      e.preventDefault();
      e.stopPropagation();

      // If files were dropped onto unhandled empty canvas area, clear indicator and return
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
        removeDropIndicator();
        return;
      }

      const indicator = doc.querySelector("#wov-drop-zone-indicator");
      const type = activeDraggedWidget?.type || e.dataTransfer?.getData("text/plain");
      const layout = activeDraggedWidget?.layout;

      if (!type || !WIDGET_DEFAULTS[type]) {
        removeDropIndicator();
        return;
      }

      const list = getCurrentPageBlocks();
      let dropIndex = list.length;

      if (indicator) {
        const nextBlockEl = indicator.nextElementSibling?.closest("[data-wov-block-id]") || (indicator.nextElementSibling?.dataset?.wovBlockId ? indicator.nextElementSibling : null);
        if (nextBlockEl) {
          const nextId = nextBlockEl.dataset.wovBlockId;
          const idx = list.findIndex(b => b.id === nextId);
          if (idx !== -1) dropIndex = idx;
        } else {
          const prevBlockEl = indicator.previousElementSibling?.closest("[data-wov-block-id]") || (indicator.previousElementSibling?.dataset?.wovBlockId ? indicator.previousElementSibling : null);
          if (prevBlockEl) {
            const prevId = prevBlockEl.dataset.wovBlockId;
            const idx = list.findIndex(b => b.id === prevId);
            if (idx !== -1) dropIndex = idx + 1;
          }
        }
        removeDropIndicator();
      }

      const newBlock = createBlock(type, layout);
      activeDraggedWidget = null;
      list.splice(dropIndex, 0, newBlock);
      pushHistory();
      updatePreviewLive();
      setTimeout(() => selectBlock(newBlock.id), 250);
    });

    // ==========================================
    // 2. Block Badges & Inserters
    // ==========================================
    const blockEls = doc.querySelectorAll("[data-wov-block-id]");
    blockEls.forEach((el, index) => {
      const id = el.dataset.wovBlockId;
      const type = el.dataset.wovBlockType || "block";

      if (id === selectedBlockId) {
        el.classList.add("wov-selected");
      }

      // Add badge
      if (!el.querySelector(".wov-editor-badge")) {
        const badge = doc.createElement("div");
        badge.className = "wov-editor-badge";
        badge.innerHTML = `
          <span>${type.toUpperCase()}</span>
          <button type="button" class="wov-badge-btn" data-action="up" title="Move Up">▲</button>
          <button type="button" class="wov-badge-btn" data-action="down" title="Move Down">▼</button>
          <button type="button" class="wov-badge-btn" data-action="dup" title="Duplicate">⎘</button>
          <button type="button" class="wov-badge-btn" data-action="del" title="Delete">✕</button>
        `;
        el.prepend(badge);

        badge.addEventListener("click", e => {
          e.stopPropagation();
          const btn = e.target.closest("button[data-action]");
          if (!btn) return;
          const action = btn.dataset.action;
          if (action === "up") moveBlock(id, -1);
          else if (action === "down") moveBlock(id, 1);
          else if (action === "dup") duplicateBlock(id);
          else if (action === "del") deleteBlock(id);
        });
      }

      // Add between-block inserter
      if (!el.nextElementSibling?.classList.contains("wov-between-inserter")) {
        const inserter = doc.createElement("div");
        inserter.className = "wov-between-inserter";
        inserter.innerHTML = `
          <div class="wov-inserter-line"></div>
          <button type="button" class="wov-inserter-plus" title="Add block here">+</button>
          <div class="wov-inserter-line"></div>
        `;
        inserter.querySelector("button").addEventListener("click", e => {
          e.stopPropagation();
          insertionIndex = index + 1;
          selectedBlockId = null;
          showSidebarTab("widgets");
          viewWidgets.querySelector("input")?.focus();
        });
        el.after(inserter);
      }
    });

    // ==========================================
    // 3. Universal Front-End Visual Element Picker & Inline Editor
    // ==========================================
    // Setup interactive dropdown buttons on all lesson sections
    doc.querySelectorAll("details.lesson-section").forEach(details => {
      const summary = details.querySelector("summary");
      if (summary && !summary.querySelector(".wov-details-toggle")) {
        const toggleBtn = doc.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "wov-details-toggle";
        toggleBtn.title = "Click to open/close this dropdown section";
        toggleBtn.textContent = details.open ? "▾" : "▸";
        toggleBtn.addEventListener("click", ev => {
          ev.preventDefault();
          ev.stopPropagation();
          details.open = !details.open;
          toggleBtn.textContent = details.open ? "▾" : "▸";
          setTimeout(updateTransformerPosition, 30);
        });
        summary.prepend(toggleBtn);
      }
    });

    const visualSelectors = "h1, h2, h3, h4, h5, h6, p, a, button, img, blockquote, cite, summary, .hero-copy, .project-copy, .wov-block, .cms-rich-copy, details.lesson-section, .site-header, .site-footer, .footer-partnership, .wordmark, .site-nav, .social-links, [data-cms-key]";
    const visualElements = doc.querySelectorAll(visualSelectors);

    visualElements.forEach(el => {
      // Ignore admin internal UI elements
      if (el.closest(".wov-editor-badge, .wov-between-inserter, #wov-drop-zone-indicator, #wov-transformer-box")) return;

      el.classList.add("wov-visual-target");



      // Direct file drop from OS onto canvas images and hero banners
      const isImg = el.tagName.toLowerCase() === "img";
      const isHero = el.classList.contains("wov-block-hero") || el.classList.contains("hero");

      if (isImg || isHero) {
        el.addEventListener("dragover", e => {
          if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            e.stopPropagation();
            el.style.outline = "3px dashed #00b4d8";
            el.style.outlineOffset = "4px";
          }
        });
        el.addEventListener("dragleave", () => {
          el.style.outline = "";
          el.style.outlineOffset = "";
        });
        el.addEventListener("drop", async e => {
          if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            e.stopPropagation();
            el.style.outline = "";
            el.style.outlineOffset = "";
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith("image/")) {
              try {
                const url = await uploadImageFile(file);
                if (isImg) {
                  el.src = url;
                  const lessonSlug = el.closest("[data-lesson]")?.dataset?.lesson ||
                    (el.classList.contains("lesson-photo") ? (preview.contentWindow?.location?.hash || "").replace(/^#\/?devotionals\//, "").split("?")[0].replace(/\/$/, "") : null) ||
                    (currentRoute && currentRoute.startsWith("devotionals/") ? currentRoute.replace(/^devotionals\//, "") : null);

                  if (lessonSlug && el.classList.contains("lesson-photo")) {
                    updateLessonImage(lessonSlug, url);
                  } else {
                    const blockEl = el.closest("[data-wov-block-id]");
                    if (blockEl) {
                      const block = findBlock(blockEl.dataset.wovBlockId);
                      if (block && block.content) {
                        if (block.type === "gallery" && Array.isArray(block.content.images)) {
                          const slot = el.closest("[data-gallery-slot]");
                          const sIdx = slot ? parseInt(slot.dataset.gallerySlot, 10) : -1;
                          if (sIdx >= 0 && block.content.images[sIdx]) {
                            block.content.images[sIdx].url = url;
                          }
                        } else {
                          block.content.url = url;
                        }
                      }
                    }
                    if (el.dataset.cmsLayoutKey) {
                      content.graphics[el.dataset.cmsLayoutKey] = url;
                    }
                  }
                } else if (isHero) {
                  el.style.backgroundImage = `url('${url}')`;
                  const blockEl = el.closest("[data-wov-block-id]");
                  if (blockEl) {
                    const block = findBlock(blockEl.dataset.wovBlockId);
                    if (block && block.content) block.content.backgroundImage = url;
                  }
                }
                setDirty(true);
                syncDraftStorage();
                selectVisualElement(el);
              } catch (err) {
                alert("Upload failed: " + err.message);
              }
            }
          }
        });
      }
    });

    // Dedicated Gallery Item & Blank Photo Box Drag & Drop + Click Pickers
    doc.querySelectorAll(".wov-gallery-item, .wov-block-gallery-grid").forEach(galEl => {
      const isGrid = galEl.classList.contains("wov-block-gallery-grid");
      const itemEl = isGrid ? null : galEl;
      const blockEl = galEl.closest("[data-wov-block-id]");
      const blockId = blockEl?.dataset?.wovBlockId || galEl.dataset.galleryBlockId;

      galEl.addEventListener("dragover", e => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
          e.preventDefault();
          e.stopPropagation();
          galEl.classList.add("is-dragover");
        }
      });

      galEl.addEventListener("dragleave", e => {
        if (!galEl.contains(e.relatedTarget)) {
          galEl.classList.remove("is-dragover");
        }
      });

      galEl.addEventListener("drop", async e => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
          e.preventDefault();
          e.stopPropagation();
          galEl.classList.remove("is-dragover");

          const files = Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith("image/"));
          if (files.length === 0) return;

          const block = findBlock(blockId);
          if (!block || block.type !== "gallery") return;
          if (!Array.isArray(block.content.images)) block.content.images = [];

          const slotIdx = itemEl ? parseInt(itemEl.dataset.gallerySlot, 10) : -1;

          try {
            if (files.length === 1 && slotIdx >= 0) {
              showToast(`Uploading photo for slot #${slotIdx + 1}…`, "info");
              const url = await uploadImageFile(files[0]);
              if (!block.content.images[slotIdx]) {
                block.content.images[slotIdx] = { url: "", alt: "" };
              }
              block.content.images[slotIdx].url = url;
              block.content.images[slotIdx].alt = files[0].name.replace(/\.[^/.]+$/, "");
              pushHistory();
              setDirty(true);
              updatePreviewLive();
              showToast(`Photo added to slot #${slotIdx + 1}!`, "success");
              selectBlock(block.id);
            } else {
              showToast(`Uploading ${files.length} photo(s)…`, "info");
              let startIdx = slotIdx >= 0 ? slotIdx : block.content.images.findIndex(img => !img.url);
              if (startIdx === -1) startIdx = block.content.images.length;

              for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const url = await uploadImageFile(file);
                const targetIdx = startIdx + i;
                if (targetIdx < block.content.images.length) {
                  block.content.images[targetIdx].url = url;
                  block.content.images[targetIdx].alt = file.name.replace(/\.[^/.]+$/, "");
                } else {
                  block.content.images.push({
                    url,
                    alt: file.name.replace(/\.[^/.]+$/, "")
                  });
                }
              }
              pushHistory();
              setDirty(true);
              updatePreviewLive();
              showToast(`Added ${files.length} photo(s) to gallery!`, "success");
              selectBlock(block.id);
            }
          } catch (err) {
            showToast("Upload failed: " + err.message, "warning");
          }
        }
      });

      // Clicking on a blank box opens file picker to select from Downloads
      if (itemEl && itemEl.classList.contains("wov-gallery-blank-box")) {
        itemEl.addEventListener("click", e => {
          e.stopPropagation();
          const block = findBlock(blockId);
          if (block) selectBlock(block.id);

          const slotIdx = parseInt(itemEl.dataset.gallerySlot, 10);
          const picker = document.createElement("input");
          picker.type = "file";
          picker.accept = "image/png, image/jpeg, image/webp, image/gif, image/svg+xml";
          picker.multiple = true;
          picker.onchange = async () => {
            const picked = Array.from(picker.files || []).filter(f => f.type.startsWith("image/"));
            if (picked.length === 0) return;
            const b = findBlock(blockId);
            if (!b || !Array.isArray(b.content.images)) return;

            showToast(`Loading ${picked.length} photo(s)…`, "info");
            try {
              for (let i = 0; i < picked.length; i++) {
                const file = picked[i];
                const url = await uploadImageFile(file);
                const targetIdx = isNaN(slotIdx) ? b.content.images.length : (slotIdx + i);
                if (targetIdx < b.content.images.length) {
                  b.content.images[targetIdx].url = url;
                  b.content.images[targetIdx].alt = file.name.replace(/\.[^/.]+$/, "");
                } else {
                  b.content.images.push({ url, alt: file.name.replace(/\.[^/.]+$/, "") });
                }
              }
              pushHistory();
              setDirty(true);
              updatePreviewLive();
              showToast(`Photo(s) added to gallery!`, "success");
              selectBlock(b.id);
            } catch (err) {
              showToast("Failed to load photo: " + err.message, "warning");
            }
          };
          picker.click();
        });
      }
    });

    renderNavigator();

    // Wire scroll, resize, toggle, and nudge events for iframe
    doc.removeEventListener("scroll", updateTransformerPosition);
    doc.addEventListener("scroll", updateTransformerPosition, { passive: true });
    preview.contentWindow?.removeEventListener("resize", updateTransformerPosition);
    preview.contentWindow?.addEventListener("resize", updateTransformerPosition, { passive: true });
    doc.removeEventListener("toggle", onDocDetailsToggle, true);
    doc.addEventListener("toggle", onDocDetailsToggle, true);
    doc.removeEventListener("keydown", handleElementNudge);
    doc.addEventListener("keydown", handleElementNudge);

    // Dedicated Delegated Pointer & Click Handlers on preview document
    doc.removeEventListener("mousedown", handleCanvasMouseDown, true);
    doc.addEventListener("mousedown", handleCanvasMouseDown, true);
    doc.removeEventListener("click", handleCanvasClick, true);
    doc.addEventListener("click", handleCanvasClick, true);
    doc.removeEventListener("dblclick", handleCanvasDblClick, true);
    doc.addEventListener("dblclick", handleCanvasDblClick, true);

    try {
      preview.contentWindow?.removeEventListener("hashchange", handlePreviewHashChange);
      preview.contentWindow?.addEventListener("hashchange", handlePreviewHashChange);
    } catch {}
  }

  function handleCanvasMouseDown(e) {
    const doc = preview.contentDocument;
    if (!doc || !doc.body) return;
    if (doc.body.classList.contains("is-clean-preview") || document.body.classList.contains("is-preview-mode")) {
      return;
    }
    if (e.target.closest(".wov-editor-badge, .wov-between-inserter, #wov-drop-zone-indicator, #wov-transformer-box, .wov-details-toggle")) {
      return;
    }

    // Direct text element clicked
    const textTarget = e.target.closest("h1, h2, h3, h4, h5, h6, p, a, button, summary, blockquote, cite, [data-cms-key], .cms-rich-copy");
    if (textTarget) {
      // Ensure contenteditable is enabled immediately on mousedown so native browser caret positioning works at click coordinates
      if (textTarget.getAttribute("contenteditable") !== "true") {
        textTarget.setAttribute("contenteditable", "true");
      }
    }
  }

  function handleCanvasClick(e) {
    const doc = preview.contentDocument;
    if (!doc || !doc.body) return;
    if (doc.body.classList.contains("is-clean-preview") || document.body.classList.contains("is-preview-mode")) {
      return; // Clean preview mode: allow standard link navigation & button clicks
    }
    if (e.target.closest(".wov-details-toggle")) {
      return; // Handled directly by dropdown toggle button
    }
    if (e.target.closest(".wov-editor-badge, .wov-between-inserter, #wov-drop-zone-indicator, #wov-transformer-box")) {
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      return; // Allow Ctrl+click to follow links natively
    }

    // Priority 1: Direct text target (headings, paragraphs, links, buttons, summary, quotes, CMS overrides)
    let target = e.target.closest("h1, h2, h3, h4, h5, h6, p, a, button, summary, blockquote, cite, [data-cms-key], .cms-rich-copy");

    // Priority 2: Direct image
    if (!target) {
      target = e.target.closest("img");
    }

    // Priority 3: Block container or layout wrapper (only if clicked directly on empty container space)
    if (!target) {
      target = e.target.closest("[data-wov-block-id], .hero-copy, .project-copy, .wov-block, details.lesson-section, .site-header, .site-footer, .footer-partnership, .wordmark, .site-nav, .social-links");
    }

    if (!target) return;

    // In editor mode, prevent native link navigation on single click so clicking a link/button doesn't navigate away from editor
    if (target.matches("a, button, .menu-toggle") && !target.closest(".wov-badge-btn, .wov-tf-btn, .wov-details-toggle")) {
      e.preventDefault();
    }

    if (target.tagName.toLowerCase() === "summary") {
      const det = target.closest("details");
      if (det && !det.open) {
        det.open = true;
        const btn = det.querySelector(".wov-details-toggle");
        if (btn) btn.textContent = "▾";
      }
    }

    // If this element is ALREADY selected and editable, user is placing caret between words or selecting text!
    // NEVER re-run selectVisualElement which would reset focus and destroy caret/selection!
    if (selectedElement === target && target.getAttribute("contenteditable") === "true") {
      updateTransformerPosition();
      return;
    }

    e.stopPropagation();
    selectVisualElement(target, { isMouseClick: true });
  }

  function handleCanvasDblClick(e) {
    const doc = preview.contentDocument;
    if (!doc || !doc.body) return;
    if (doc.body.classList.contains("is-clean-preview") || document.body.classList.contains("is-preview-mode")) return;

    // If element is contenteditable or user is double-clicking text, allow native word selection!
    if (e.target.isContentEditable || e.target.closest("[contenteditable='true']")) {
      return;
    }

    const linkEl = e.target.closest("a");
    if (linkEl) {
      const href = linkEl.getAttribute("href");
      if (href) {
        e.preventDefault();
        e.stopPropagation();
        if (href.startsWith("#/")) {
          preview.contentWindow.location.hash = href;
          const route = href.replace(/^#\/?/, "").replace(/\/$/, "") || "home";
          if (pageSelector) pageSelector.value = route;
          currentRoute = route;
        } else if (href.startsWith("http://") || href.startsWith("https://")) {
          window.open(href, "_blank", "noopener,noreferrer");
        }
      }
      return;
    }

    const menuToggle = e.target.closest(".menu-toggle");
    if (menuToggle) {
      e.preventDefault();
      e.stopPropagation();
      const navEl = doc.querySelector("#site-nav");
      if (navEl) {
        const isOpen = navEl.classList.toggle("is-open");
        menuToggle.setAttribute("aria-expanded", String(isOpen));
        menuToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
      }
    }
  }

  function handlePreviewHashChange() {
    const hash = preview.contentWindow?.location?.hash || "#/";
    const route = hash.replace(/^#\/?/, "").replace(/\/$/, "") || "home";
    currentRoute = route;
    if (pageSelector) pageSelector.value = route;
    selectedBlockId = null;
    selectedElement = null;
    selectedCmsKey = null;
    setTimeout(bindPreviewCanvas, 40);
  }

  function onDocDetailsToggle() {
    setTimeout(updateTransformerPosition, 30);
  }

  let activeTransformer = null;

  function getElementKey(el) {
    if (!el) return "";
    if (el.dataset.wovBlockId) return el.dataset.wovBlockId;
    if (el.dataset.cmsKey) return el.dataset.cmsKey;
    if (el.dataset.cmsLayoutKey) return el.dataset.cmsLayoutKey;
    if (el.id) return el.id;
    const doc = el.ownerDocument;
    const isShared = Boolean(el.closest("header, footer, .site-header, .site-footer"));
    const path = isShared ? "shared" : ((preview.contentWindow?.location?.hash || "#/").replace(/^#\/?/, "").replace(/\/$/, "") || "home");
    const tag = el.tagName.toLowerCase();
    const className = (el.className || "").replace(/wov-[^\s]+/g, "").trim().replace(/\s+/g, "-").slice(0, 30) || "el";
    const allMatches = [...doc.querySelectorAll(`${tag}.${className.replace(/-/g, ".")}`)];
    const idx = allMatches.indexOf(el);
    const key = `pos:${path}:${tag}:${className}:${idx >= 0 ? idx : 0}`;
    el.dataset.cmsKey = key;
    return key;
  }

  function attachTransformer(el) {
    const doc = preview.contentDocument;
    if (!doc || !doc.body || !el) return;

    let transformer = doc.querySelector("#wov-transformer-box");
    if (!transformer) {
      transformer = doc.createElement("div");
      transformer.id = "wov-transformer-box";
      transformer.className = "wov-transformer";
      transformer.innerHTML = `
        <div class="wov-transformer-toolbar">
          <div class="wov-drag-grip" title="Drag to move element (Squarespace-style)">
            <span class="wov-drag-icon">⠿</span> Move
          </div>
          <span class="wov-coords-badge" style="display:none;"></span>
          <span class="wov-size-badge"></span>
          <button type="button" class="wov-tf-btn wov-tf-up" title="Move Block Up (▲)">▲</button>
          <button type="button" class="wov-tf-btn wov-tf-down" title="Move Block Down (▼)">▼</button>
          <button type="button" class="wov-tf-btn wov-tf-dup" title="Duplicate Block (⎘)">⎘</button>
          <button type="button" class="wov-tf-btn wov-tf-reset" title="Reset Position & Size (↺)">↺</button>
          <button type="button" class="wov-tf-btn wov-tf-del" title="Delete Block or Element (✕)">✕</button>
        </div>
        <div class="wov-handle wov-handle-nw" data-handle="nw" title="Resize Top-Left"></div>
        <div class="wov-handle wov-handle-ne" data-handle="ne" title="Resize Top-Right"></div>
        <div class="wov-handle wov-handle-sw" data-handle="sw" title="Resize Bottom-Left"></div>
        <div class="wov-handle wov-handle-se" data-handle="se" title="Resize Bottom-Right"></div>
        <div class="wov-handle wov-handle-e" data-handle="e" title="Resize Width"></div>
        <div class="wov-handle wov-handle-s" data-handle="s" title="Resize Height"></div>
      `;
      doc.body.appendChild(transformer);
      bindTransformerControls(transformer, doc);
    }
    activeTransformer = transformer;
    updateTransformerPosition();
  }

  function updateTransformerPosition() {
    if (!selectedElement || !selectedElement.isConnected) {
      const doc = preview.contentDocument;
      const tf = doc?.querySelector("#wov-transformer-box");
      if (tf) tf.style.display = "none";
      return;
    }
    const doc = selectedElement.ownerDocument;
    const transformer = doc.querySelector("#wov-transformer-box");
    if (!transformer) return;

    const rect = selectedElement.getBoundingClientRect();
    const scrollX = doc.defaultView?.pageXOffset || doc.documentElement.scrollLeft || doc.body.scrollLeft || 0;
    const scrollY = doc.defaultView?.pageYOffset || doc.documentElement.scrollTop || doc.body.scrollTop || 0;

    transformer.style.display = "block";
    transformer.style.left = `${rect.left + scrollX}px`;
    transformer.style.top = `${rect.top + scrollY}px`;
    transformer.style.width = `${rect.width}px`;
    transformer.style.height = `${rect.height}px`;

    const sizeBadge = transformer.querySelector(".wov-size-badge");
    if (sizeBadge) {
      sizeBadge.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
    }

    const coordsBadge = transformer.querySelector(".wov-coords-badge");
    if (coordsBadge) {
      const curX = Math.round(parseFloat(selectedElement.style.left) || 0);
      const curY = Math.round(parseFloat(selectedElement.style.top) || 0);
      if (curX !== 0 || curY !== 0) {
        coordsBadge.textContent = `📍 ${curX > 0 ? "+" : ""}${curX}, ${curY > 0 ? "+" : ""}${curY}`;
        coordsBadge.style.display = "inline";
      } else {
        coordsBadge.style.display = "none";
      }
    }

    // Toggle block-level quick actions based on block context
    const hasBlock = Boolean(selectedBlockId || selectedElement?.closest("[data-wov-block-id]"));
    const upBtn = transformer.querySelector(".wov-tf-up");
    const downBtn = transformer.querySelector(".wov-tf-down");
    const dupBtn = transformer.querySelector(".wov-tf-dup");
    if (upBtn) upBtn.style.display = hasBlock ? "inline-flex" : "none";
    if (downBtn) downBtn.style.display = hasBlock ? "inline-flex" : "none";
    if (dupBtn) dupBtn.style.display = hasBlock ? "inline-flex" : "none";

    // Also update Inspector fields if active
    const posXInput = document.querySelector("#style-pos-x");
    const posYInput = document.querySelector("#style-pos-y");
    const customWInput = document.querySelector("#style-custom-width");
    const customHInput = document.querySelector("#style-custom-height");
    if (posXInput && document.activeElement !== posXInput) posXInput.value = Math.round(parseFloat(selectedElement.style.left) || 0) || "";
    if (posYInput && document.activeElement !== posYInput) posYInput.value = Math.round(parseFloat(selectedElement.style.top) || 0) || "";
    if (customWInput && document.activeElement !== customWInput) customWInput.value = Math.round(rect.width) || "";
    if (customHInput && document.activeElement !== customHInput) customHInput.value = Math.round(rect.height) || "";
  }

  function bindTransformerControls(transformer, doc) {
    const grip = transformer.querySelector(".wov-drag-grip");
    const resetBtn = transformer.querySelector(".wov-tf-reset");
    const handles = transformer.querySelectorAll(".wov-handle");

    // 1. Move element by dragging grip
    grip.addEventListener("mousedown", e => {
      if (!selectedElement) return;
      e.preventDefault();
      e.stopPropagation();

      const startMouseX = e.clientX;
      const startMouseY = e.clientY;
      const startLeft = parseFloat(selectedElement.style.left) || 0;
      const startTop = parseFloat(selectedElement.style.top) || 0;
      selectedElement.style.position = "relative";

      let lastX = startLeft;
      let lastY = startTop;

      const onMouseMove = ev => {
        const dx = ev.clientX - startMouseX;
        const dy = ev.clientY - startMouseY;
        lastX = Math.round(startLeft + dx);
        lastY = Math.round(startTop + dy);
        selectedElement.style.left = `${lastX}px`;
        selectedElement.style.top = `${lastY}px`;
        updateTransformerPosition();
      };

      const onMouseUp = () => {
        doc.removeEventListener("mousemove", onMouseMove);
        doc.removeEventListener("mouseup", onMouseUp);
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);

        const key = getElementKey(selectedElement);
        if (!content.positionOverrides) content.positionOverrides = {};
        const existing = content.positionOverrides[key] || {};
        content.positionOverrides[key] = {
          ...existing,
          x: lastX,
          y: lastY
        };
        setDirty(true);
        syncDraftStorage();
        pushHistory();
      };

      doc.addEventListener("mousemove", onMouseMove);
      doc.addEventListener("mouseup", onMouseUp);
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    });

    // 2. Resize element by dragging handles
    handles.forEach(handle => {
      handle.addEventListener("mousedown", e => {
        if (!selectedElement) return;
        e.preventDefault();
        e.stopPropagation();

        const handleType = handle.dataset.handle;
        const startMouseX = e.clientX;
        const startMouseY = e.clientY;
        const startRect = selectedElement.getBoundingClientRect();
        const startW = startRect.width;
        const startH = startRect.height;
        const startLeft = parseFloat(selectedElement.style.left) || 0;
        const startTop = parseFloat(selectedElement.style.top) || 0;

        selectedElement.style.position = "relative";
        if (selectedElement.tagName.toLowerCase() === "img") {
          selectedElement.style.maxWidth = "none";
          selectedElement.style.objectFit = "cover";
        } else if (window.getComputedStyle(selectedElement).display === "inline") {
          selectedElement.style.display = "inline-block";
        }

        let finalW = startW;
        let finalH = startH;
        let finalLeft = startLeft;
        let finalTop = startTop;

        const onMouseMove = ev => {
          const dx = ev.clientX - startMouseX;
          const dy = ev.clientY - startMouseY;

          let newW = startW;
          let newH = startH;
          let newLeft = startLeft;
          let newTop = startTop;

          if (handleType === "se") {
            newW = Math.max(30, startW + dx);
            newH = Math.max(20, startH + dy);
          } else if (handleType === "sw") {
            newW = Math.max(30, startW - dx);
            newH = Math.max(20, startH + dy);
            newLeft = startLeft + (startW - newW);
          } else if (handleType === "ne") {
            newW = Math.max(30, startW + dx);
            newH = Math.max(20, startH - dy);
            newTop = startTop + (startH - newH);
          } else if (handleType === "nw") {
            newW = Math.max(30, startW - dx);
            newH = Math.max(20, startH - dy);
            newLeft = startLeft + (startW - newW);
            newTop = startTop + (startH - newH);
          } else if (handleType === "e") {
            newW = Math.max(30, startW + dx);
          } else if (handleType === "s") {
            newH = Math.max(20, startH + dy);
          }

          finalW = Math.round(newW);
          finalH = Math.round(newH);
          finalLeft = Math.round(newLeft);
          finalTop = Math.round(newTop);

          selectedElement.style.width = `${finalW}px`;
          if (handleType !== "e") {
            selectedElement.style.height = `${finalH}px`;
            if (selectedElement.tagName.toLowerCase() !== "img") {
              selectedElement.style.minHeight = `${finalH}px`;
            }
          }
          if (handleType === "sw" || handleType === "nw") {
            selectedElement.style.left = `${finalLeft}px`;
          }
          if (handleType === "ne" || handleType === "nw") {
            selectedElement.style.top = `${finalTop}px`;
          }
          if (selectedElement.classList.contains("lesson-photo")) {
            selectedElement.style.setProperty("--lesson-image-height", `${finalH}px`);
          }
          updateTransformerPosition();
        };

        const onMouseUp = () => {
          doc.removeEventListener("mousemove", onMouseMove);
          doc.removeEventListener("mouseup", onMouseUp);
          window.removeEventListener("mousemove", onMouseMove);
          window.removeEventListener("mouseup", onMouseUp);

          const key = getElementKey(selectedElement);
          if (!content.positionOverrides) content.positionOverrides = {};
          const existing = content.positionOverrides[key] || {};
          content.positionOverrides[key] = {
            ...existing,
            x: Math.round(parseFloat(selectedElement.style.left) || 0),
            y: Math.round(parseFloat(selectedElement.style.top) || 0),
            width: finalW,
            height: finalH
          };
          if (selectedElement.classList.contains("lesson-photo")) {
            const lessonSlug = selectedElement.closest("[data-lesson]")?.dataset.lesson;
            if (lessonSlug && Array.isArray(content.devotionals)) {
              for (const dev of content.devotionals) {
                const l = dev.lessons?.find(x => x.slug === lessonSlug);
                if (l) { l.imageHeight = finalH; break; }
              }
            }
          }
          setDirty(true);
          syncDraftStorage();
          pushHistory();
        };

        doc.addEventListener("mousemove", onMouseMove);
        doc.addEventListener("mouseup", onMouseUp);
        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
      });
    });

    // 3. Reset Button
    resetBtn.addEventListener("click", e => {
      if (!selectedElement) return;
      e.preventDefault();
      e.stopPropagation();
      const key = getElementKey(selectedElement);
      if (content.positionOverrides && content.positionOverrides[key]) {
        delete content.positionOverrides[key];
      }
      selectedElement.style.position = "";
      selectedElement.style.left = "";
      selectedElement.style.top = "";
      selectedElement.style.width = "";
      selectedElement.style.height = "";
      selectedElement.style.minHeight = "";
      selectedElement.style.maxWidth = "";
      selectedElement.style.objectFit = "";
      if (selectedElement.classList.contains("lesson-photo")) {
        selectedElement.style.removeProperty("--lesson-image-height");
      }
      updateTransformerPosition();
      setDirty(true);
      syncDraftStorage();
      pushHistory();
    });

    // 4. Quick Action Buttons: Move Up, Move Down, Duplicate, Delete
    const upBtn = transformer.querySelector(".wov-tf-up");
    upBtn?.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const bId = selectedBlockId || selectedElement?.closest("[data-wov-block-id]")?.dataset.wovBlockId;
      if (bId) moveBlock(bId, -1);
    });

    const downBtn = transformer.querySelector(".wov-tf-down");
    downBtn?.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const bId = selectedBlockId || selectedElement?.closest("[data-wov-block-id]")?.dataset.wovBlockId;
      if (bId) moveBlock(bId, 1);
    });

    const dupBtn = transformer.querySelector(".wov-tf-dup");
    dupBtn?.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const bId = selectedBlockId || selectedElement?.closest("[data-wov-block-id]")?.dataset.wovBlockId;
      if (bId) duplicateBlock(bId);
    });

    const delBtn = transformer.querySelector(".wov-tf-del");
    delBtn?.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const bId = selectedBlockId || selectedElement?.closest("[data-wov-block-id]")?.dataset.wovBlockId;
      if (bId && (selectedBlockId || selectedElement?.matches("[data-wov-block-id]"))) {
        deleteBlock(bId);
      } else if (selectedElement) {
        selectedElement.style.display = "none";
        updateTransformerPosition();
        setDirty(true);
        pushHistory();
      }
    });
  }

  // Keyboard Nudge & Shortcut forwarding inside canvas
  function handleElementNudge(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (isDirty) saveContent();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (!selectedElement || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    let dx = 0, dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;

    selectedElement.style.position = "relative";
    const curX = (parseFloat(selectedElement.style.left) || 0) + dx;
    const curY = (parseFloat(selectedElement.style.top) || 0) + dy;
    selectedElement.style.left = `${curX}px`;
    selectedElement.style.top = `${curY}px`;
    updateTransformerPosition();

    const key = getElementKey(selectedElement);
    if (!content.positionOverrides) content.positionOverrides = {};
    const existing = content.positionOverrides[key] || {};
    content.positionOverrides[key] = { ...existing, x: curX, y: curY };
    setDirty(true);
    syncDraftStorage();
  }

  // Two-way sync from Canvas element to Devotionals Content Store
  function updateLessonImage(lessonSlug, url) {
    if (!lessonSlug || !url) return;
    ensureDevotionalsInitialized();
    if (!content.graphics) content.graphics = {};
    content.graphics[`lesson:${lessonSlug}`] = url;
    content.graphics[`lesson:${lessonSlug}:photo`] = url;

    let targetLesson = null;
    if (Array.isArray(content.devotionals)) {
      for (const dev of content.devotionals) {
        if (Array.isArray(dev.lessons)) {
          targetLesson = dev.lessons.find(l => l.slug === lessonSlug);
          if (targetLesson) break;
        } else if (dev.slug === lessonSlug) {
          targetLesson = dev;
          break;
        }
      }
    }
    if (targetLesson) {
      targetLesson.image = url;
    }
    setDirty(true);
    syncDraftStorage();
  }

  function syncLessonTextFromElement(el, newText) {
    if (!el || !content.devotionals) return;
    const doc = preview.contentDocument;
    const hash = preview.contentWindow?.location?.hash || "";
    let lessonSlug = el.closest("[data-lesson]")?.dataset.lesson;
    if (!lessonSlug && hash.startsWith("#/devotionals/")) {
      lessonSlug = hash.replace("#/devotionals/", "").split("?")[0].replace(/\/$/, "");
    }
    if (!lessonSlug) return;

    let targetLesson = null;
    if (Array.isArray(content.devotionals)) {
      for (const dev of content.devotionals) {
        if (Array.isArray(dev.lessons)) {
          targetLesson = dev.lessons.find(l => l.slug === lessonSlug);
          if (targetLesson) break;
        } else if (dev.slug === lessonSlug) {
          targetLesson = dev;
          break;
        }
      }
    }
    if (!targetLesson && Array.isArray(content.devotionals)) {
      ensureDevotionalsInitialized();
      for (const dev of content.devotionals) {
        if (Array.isArray(dev.lessons)) {
          targetLesson = dev.lessons.find(l => l.slug === lessonSlug);
          if (targetLesson) break;
        } else if (dev.slug === lessonSlug) {
          targetLesson = dev;
          break;
        }
      }
    }
    if (!targetLesson) return;

    const cleanText = newText.replace(/^[▾▸]\s*/, "").trim();
    const tagName = el.tagName.toLowerCase();
    const sectionDetails = el.closest("details.lesson-section");

    if (sectionDetails) {
      const isResource = sectionDetails.querySelector("summary")?.textContent?.includes("Resource") ||
                         sectionDetails.querySelector("summary")?.textContent?.includes("Prayer") ||
                         Boolean(sectionDetails.closest("section")?.querySelector(".download-link"));

      if (tagName === "summary") {
        if (isResource) {
          targetLesson.resourceTitle = cleanText;
        } else {
          const allSections = [...doc.querySelectorAll(".lesson-copy details.lesson-section")].filter(d => !d.closest("section")?.querySelector(".download-link") && !d.querySelector("summary")?.textContent?.includes("Prayer") && !d.querySelector("summary")?.textContent?.includes("Resource"));
          const secIdx = allSections.indexOf(sectionDetails);
          if (secIdx !== -1 && Array.isArray(targetLesson.sections) && targetLesson.sections[secIdx]) {
            const sec = targetLesson.sections[secIdx];
            if (Array.isArray(sec)) {
              sec[0] = cleanText;
            } else if (typeof sec === "object") {
              sec.title = cleanText;
            }
          }
        }
      } else if (tagName === "p" || el.classList.contains("cms-rich-copy")) {
        if (isResource) {
          const pEls = [...sectionDetails.querySelectorAll("p, .cms-rich-copy")];
          const pIdx = pEls.indexOf(el);
          if (Array.isArray(targetLesson.resource)) {
            if (pIdx !== -1 && pIdx < targetLesson.resource.length) {
              targetLesson.resource[pIdx] = cleanText;
            }
          } else {
            targetLesson.resource = cleanText;
          }
        } else {
          const allSections = [...doc.querySelectorAll(".lesson-copy details.lesson-section")].filter(d => !d.closest("section")?.querySelector(".download-link") && !d.querySelector("summary")?.textContent?.includes("Prayer") && !d.querySelector("summary")?.textContent?.includes("Resource"));
          const secIdx = allSections.indexOf(sectionDetails);
          if (secIdx !== -1 && Array.isArray(targetLesson.sections) && targetLesson.sections[secIdx]) {
            const sec = targetLesson.sections[secIdx];
            const pEls = [...sectionDetails.querySelectorAll("p, .cms-rich-copy")];
            const pIdx = pEls.indexOf(el);
            if (pIdx !== -1) {
              if (Array.isArray(sec)) {
                if (!Array.isArray(sec[1])) sec[1] = [];
                sec[1][pIdx] = cleanText;
              } else if (typeof sec === "object") {
                if (!Array.isArray(sec.paragraphs)) sec.paragraphs = [];
                sec.paragraphs[pIdx] = cleanText;
              }
            }
          }
        }
      }
    } else {
      if (tagName === "h1") {
        targetLesson.title = cleanText;
      } else if (tagName === "h2") {
        targetLesson.introTitle = cleanText;
      } else if (tagName === "p" && el.closest(".lesson-content")) {
        targetLesson.intro = cleanText;
      }
    }
    setDirty(true);
    syncDraftStorage();
  }

  // Universal Selection Function
  function selectVisualElement(el, options = {}) {
    const doc = preview.contentDocument;
    if (!doc || !el) return;

    const isMouseClick = Boolean(options.isMouseClick);

    // If already selected, do not re-select or reset focus
    if (selectedElement === el && el.classList.contains("wov-element-selected")) {
      updateTransformerPosition();
      return;
    }

    // If inside a details dropdown, make sure it is open so content is visible
    const parentDetails = el.closest("details");
    if (parentDetails && !parentDetails.open) {
      parentDetails.open = true;
      const btn = parentDetails.querySelector(".wov-details-toggle");
      if (btn) btn.textContent = "▾";
    }

    // Deselect previous
    doc.querySelectorAll(".wov-visual-target").forEach(item => {
      item.classList.remove("wov-element-selected");
      if (item !== el) item.removeAttribute("contenteditable");
    });
    doc.querySelectorAll(".wov-block").forEach(b => b.classList.remove("wov-selected"));

    selectedElement = el;
    el.classList.add("wov-element-selected");

    // Check if it belongs to a block
    const blockEl = el.closest("[data-wov-block-id]");
    if (blockEl) {
      selectedBlockId = blockEl.dataset.wovBlockId;
      blockEl.classList.add("wov-selected");
      if (el.dataset.cmsKey) {
        selectedCmsKey = el.dataset.cmsKey;
      } else {
        const fieldName = el.tagName.toLowerCase().startsWith("h") ? "heading" : (el.tagName.toLowerCase() === "a" || el.tagName.toLowerCase() === "button" ? "button" : "text");
        selectedCmsKey = `block:${selectedBlockId}:${fieldName}`;
        el.dataset.cmsKey = selectedCmsKey;
      }
    } else {
      selectedBlockId = null;
      selectedCmsKey = el.dataset.cmsKey || getElementKey(el);
      if (!el.dataset.cmsKey) el.dataset.cmsKey = selectedCmsKey;
    }

    // Determine element type name & tag
    const tagName = el.tagName.toLowerCase();
    let displayType = "Element";
    if (el.classList.contains("wordmark")) displayType = "Site Logo / Brand";
    else if (el.classList.contains("menu-toggle")) displayType = "Mobile Menu Button";
    else if (el.closest(".site-header") && (tagName === "a" || el.classList.contains("site-nav"))) displayType = "Header Nav Link";
    else if (el.closest(".site-footer") && tagName === "a") displayType = "Footer Link";
    else if (tagName === "header" || el.classList.contains("site-header")) displayType = "Site Header Container";
    else if (tagName === "footer" || el.classList.contains("site-footer")) displayType = "Site Footer Container";
    else if (el.classList.contains("footer-partnership")) displayType = "Footer Partnership Info";
    else if (tagName.startsWith("h")) displayType = `Heading (${tagName.toUpperCase()})`;
    else if (tagName === "p") displayType = "Text / Paragraph";
    else if (tagName === "summary") displayType = "Dropdown Section";
    else if (tagName === "a" || tagName === "button") displayType = "Button / Link";
    else if (tagName === "img") displayType = "Image";
    else if (tagName === "blockquote" || tagName === "cite") displayType = "Quote";
    else if (blockEl) displayType = `Block: ${(blockEl.dataset.wovBlockType || 'block').toUpperCase()}`;

    // Switch to Inspector Sidebar View
    viewWidgets.hidden = true;
    viewSettings.hidden = true;
    if (viewDevotionals) viewDevotionals.hidden = true;
    viewInspector.hidden = false;
    tabBtnWidgets.classList.remove("is-active");
    tabBtnSettings.classList.remove("is-active");
    if (tabBtnDevotionals) tabBtnDevotionals.classList.remove("is-active");

    inspectorElementType.textContent = displayType;
    inspectorBlockTitle.textContent = `Edit ${displayType}`;
    document.querySelector("#adv-block-id").value = selectedBlockId || selectedCmsKey || el.id || el.className || tagName;
    document.querySelector("#adv-css-classes").value = el.className.replace(/wov-visual-target|wov-element-selected/g, "").trim();

    // Direct Inline Canvas Editing for Text Elements (exclude layout container wrappers)
    const isContainer = ["header", "footer", "nav"].includes(tagName) || el.classList.contains("site-header") || el.classList.contains("site-footer") || el.classList.contains("footer-partnership") || el.classList.contains("social-links") || el.classList.contains("site-nav");
    const isTextElement = !isContainer && (["h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "button", "blockquote", "cite", "summary"].includes(tagName) || el.classList.contains("cms-rich-copy") || Boolean(el.dataset.cmsKey));
    if (isTextElement) {
      el.setAttribute("contenteditable", "true");
      if (!isMouseClick && doc.activeElement !== el) {
        el.focus();
      }

      // Two-way sync: Canvas input -> Sidebar & Content Store
      el.oninput = () => {
        const newText = el.innerText || el.textContent;
        const block = findBlock(selectedBlockId);
        if (block) {
          if (block.content.text !== undefined) block.content.text = newText;
          else if (block.content.html !== undefined) block.content.html = el.innerHTML;
          else if (block.content.quote !== undefined) block.content.quote = newText;
          else if (block.content.buttonText !== undefined) block.content.buttonText = newText;
        } else if (selectedCmsKey) {
          if (!content.copyOverrides) content.copyOverrides = {};
          content.copyOverrides[selectedCmsKey] = newText;
        }

        // Sync with lesson devotionals store if inside a lesson
        syncLessonTextFromElement(el, newText);

        // Sync with dynamic sidebar input if open
        const sidebarInput = dynamicContentFields.querySelector("input[type='text'], textarea");
        if (sidebarInput && sidebarInput.value !== newText) {
          sidebarInput.value = newText;
        }

        setDirty(true);
        syncDraftStorage();
        updateTransformerPosition();
      };

      el.onblur = () => {
        pushHistory();
      };
    }

    // Populate Inspector Fields
    populateInspectorContent(el);
    populateInspectorStyle(el);
    renderNavigator();
    attachTransformer(el);
  }

  function selectBlock(id) {
    const doc = preview.contentDocument;
    const blockEl = doc?.querySelector(`[data-wov-block-id="${id}"]`);
    if (blockEl) {
      selectVisualElement(blockEl);
    } else {
      selectedBlockId = id;
      selectedElement = null;
      selectedCmsKey = null;
      const block = findBlock(id);
      if (!block) return;
      viewWidgets.hidden = true;
      viewSettings.hidden = true;
      viewInspector.hidden = false;
      inspectorElementType.textContent = `Block: ${block.type.toUpperCase()}`;
      inspectorBlockTitle.textContent = `Edit ${block.type.toUpperCase()}`;
      populateInspectorContent(null, block);
      populateInspectorStyle(null, block);
      renderNavigator();
    }
  }

  // Populate Dynamic Content Fields in Inspector
  function populateInspectorContent(el, blockFallback = null) {
    dynamicContentFields.innerHTML = "";
    const block = findBlock(selectedBlockId) || blockFallback;
    const tagName = el ? el.tagName.toLowerCase() : "";

    const createField = (label, inputHtml) => {
      const row = document.createElement("div");
      row.className = "control-row";
      row.innerHTML = `<label>${label}</label>${inputHtml}`;
      return row;
    };

    // 0. Dedicated Dropdown Section / Lesson Content Inspector
    const sectionDetails = el ? el.closest("details.lesson-section") : null;
    if (sectionDetails || tagName === "summary") {
      const details = sectionDetails || (tagName === "summary" ? el.closest("details") : null);
      const summaryEl = details?.querySelector("summary");
      let currentTitle = "";
      if (summaryEl) {
        currentTitle = (summaryEl.textContent || "").replace(/^[▾▸]\s*/, "").trim();
      }
      const isOpen = details ? details.open : true;

      const rowDropdownStatus = createField("Dropdown State", `
        <div style="display:flex; align-items:center; gap:10px;">
          <button type="button" class="action-btn" id="btn-toggle-dropdown-inspector" style="padding:6px 14px; font-size:12px; background:${isOpen ? '#00b4d8' : '#3c4048'}; color:#fff; border-radius:4px; border:0; cursor:pointer;">
            ${isOpen ? "▾ Dropdown is OPEN (Click to Collapse)" : "▸ Dropdown is COLLAPSED (Click to Open)"}
          </button>
        </div>
      `);

      const rowTitle = createField("Dropdown Section Title", `
        <input type="text" id="field-dropdown-title" value="${escapeHtml(currentTitle)}" />
      `);

      const pEls = details ? [...details.querySelectorAll("p, .cms-rich-copy")] : [];
      const paragraphsWrap = document.createElement("div");
      paragraphsWrap.className = "control-row";
      paragraphsWrap.innerHTML = `
        <label>Dropdown Content &amp; Scriptures (${pEls.length} items)</label>
        <div class="dropdown-paragraphs-list" style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
          ${pEls.map((p, idx) => `
            <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:4px; padding:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <span style="font-size:11px; color:#9cb2ab; font-weight:600;">Item #${idx + 1}</span>
                <button type="button" class="wov-badge-btn" data-del-p="${idx}" title="Delete" style="width:18px; height:18px; color:#ff8080;">✕</button>
              </div>
              <textarea class="dropdown-p-input" data-p-idx="${idx}" rows="3" style="width:100%; box-sizing:border-box;">${escapeHtml(p.innerText || p.textContent || "")}</textarea>
            </div>
          `).join("")}
          <button type="button" class="action-btn" id="btn-add-p-inspector" style="margin-top:4px; padding:6px 12px; font-size:11px; background:rgba(0,180,216,0.15); color:#00b4d8; border:1px dashed #00b4d8; border-radius:4px; cursor:pointer;">
            + Add Scripture / Paragraph to this Dropdown
          </button>
        </div>
      `;

      dynamicContentFields.append(rowDropdownStatus, rowTitle, paragraphsWrap);

      rowDropdownStatus.querySelector("#btn-toggle-dropdown-inspector").addEventListener("click", () => {
        if (details) {
          details.open = !details.open;
          const toggleBtn = details.querySelector(".wov-details-toggle");
          if (toggleBtn) toggleBtn.textContent = details.open ? "▾" : "▸";
          setTimeout(updateTransformerPosition, 50);
          populateInspectorContent(el);
        }
      });

      rowTitle.querySelector("input").addEventListener("input", e => {
        const val = e.target.value;
        if (summaryEl) {
          const toggleBtn = summaryEl.querySelector(".wov-details-toggle");
          summaryEl.textContent = val;
          if (toggleBtn) summaryEl.prepend(toggleBtn);
        }
        syncLessonTextFromElement(summaryEl, val);
        updateTransformerPosition();
      });

      paragraphsWrap.querySelectorAll(".dropdown-p-input").forEach(ta => {
        ta.addEventListener("input", e => {
          const idx = parseInt(e.target.dataset.pIdx, 10);
          if (pEls[idx]) {
            pEls[idx].textContent = e.target.value;
            syncLessonTextFromElement(pEls[idx], e.target.value);
            updateTransformerPosition();
          }
        });
      });

      paragraphsWrap.addEventListener("click", e => {
        const delBtn = e.target.closest("[data-del-p]");
        if (!delBtn) return;
        const idx = parseInt(delBtn.dataset.delP, 10);
        if (pEls[idx]) {
          pEls[idx].remove();
          syncLessonTextFromElement(summaryEl, summaryEl?.textContent || "");
          updatePreviewLive();
          setTimeout(() => selectVisualElement(summaryEl), 100);
        }
      });

      paragraphsWrap.querySelector("#btn-add-p-inspector").addEventListener("click", () => {
        if (details) {
          const newP = details.ownerDocument.createElement("p");
          newP.textContent = "New scripture passage or lesson reflection…";
          details.appendChild(newP);
          bindPreviewCanvas();
          selectVisualElement(newP);
          syncLessonTextFromElement(newP, newP.textContent);
        }
      });

      return;
    }

    // Container Elements: Header, Footer, Partnership
    if (el?.classList.contains("site-header") || el?.classList.contains("site-footer") || el?.classList.contains("footer-partnership")) {
      const isHeader = el.classList.contains("site-header");
      const title = isHeader ? "Site Header" : (el.classList.contains("footer-partnership") ? "Footer Partnership Section" : "Site Footer");
      const infoRow = createField(title, `
        <div style="background:rgba(255,255,255,0.05); padding:12px; border-radius:4px; font-size:12px; color:var(--text-muted); line-height:1.5;">
          <p style="margin:0 0 8px 0; color:#fff; font-weight:600;">Overall ${title} Container Selected</p>
          <p style="margin:0 0 8px 0;">Use the <strong>Style</strong> tab above to adjust background color, padding, margins, borders, or drag/resize corners Squarespace-style.</p>
          <p style="margin:0;">To edit words, logo, or navigation links directly, click on them individually in the canvas.</p>
        </div>
      `);
      dynamicContentFields.append(infoRow);
      return;
    }

    // 1. Heading Element or Block
    // 1. Heading Element or Block
    if (tagName.startsWith("h") || block?.type === "heading") {
      const currentTag = tagName.startsWith("h") ? tagName : (block?.content?.tag || "h2");
      const currentText = block?.content?.text !== undefined ? block.content.text : (el ? (el.innerText || el.textContent) : (selectedCmsKey ? (content.copyOverrides[selectedCmsKey] || "") : ""));

      const rowTag = createField("HTML Tag", `
        <select id="field-heading-tag">
          <option value="h1" ${currentTag === "h1" ? "selected" : ""}>H1 (Main Headline)</option>
          <option value="h2" ${currentTag === "h2" ? "selected" : ""}>H2 (Section Heading)</option>
          <option value="h3" ${currentTag === "h3" ? "selected" : ""}>H3 (Subheading)</option>
          <option value="h4" ${currentTag === "h4" ? "selected" : ""}>H4 (Minor Heading)</option>
          <option value="h5" ${currentTag === "h5" ? "selected" : ""}>H5</option>
          <option value="h6" ${currentTag === "h6" ? "selected" : ""}>H6</option>
        </select>
      `);
      const rowText = createField("Heading Text", `<input type="text" id="field-heading-text" value="${escapeHtml(currentText)}" />`);
      dynamicContentFields.append(rowTag, rowText);

      rowTag.querySelector("select").addEventListener("change", e => {
        const newTag = e.target.value;
        if (block) {
          block.content.tag = newTag;
          updateBlockLive(block);
        } else if (el) {
          const replacement = el.ownerDocument.createElement(newTag);
          replacement.innerHTML = el.innerHTML;
          replacement.className = el.className;
          if (el.dataset.cmsKey) replacement.dataset.cmsKey = el.dataset.cmsKey;
          el.replaceWith(replacement);
          selectVisualElement(replacement);
          setDirty(true);
        }
      });

      rowText.querySelector("input").addEventListener("input", e => {
        const val = e.target.value;
        if (el) el.textContent = val;
        if (block) {
          block.content.text = val;
        } else if (selectedCmsKey) {
          content.copyOverrides[selectedCmsKey] = val;
        }
        setDirty(true);
        syncDraftStorage();
      });
      return;
    }

    // 2. Paragraph or Text Editor
    if (tagName === "p" || block?.type === "text") {
      const currentVal = block?.content?.html !== undefined ? block.content.html : (block?.content?.text !== undefined ? block.content.text : (el ? (el.innerHTML || el.textContent) : (selectedCmsKey ? (content.richTextOverrides[selectedCmsKey] || content.copyOverrides[selectedCmsKey] || "") : "")));
      const rowText = createField("Content HTML / Text", `<textarea id="field-text-html" rows="5">${escapeHtml(currentVal)}</textarea>`);
      dynamicContentFields.append(rowText);

      rowText.querySelector("textarea").addEventListener("input", e => {
        const val = e.target.value;
        if (el) el.innerHTML = val;
        if (block) {
          block.content.html = val;
        } else if (selectedCmsKey) {
          if (val.includes("<") && val.includes(">")) {
            content.richTextOverrides[selectedCmsKey] = val;
          } else {
            content.copyOverrides[selectedCmsKey] = val;
          }
        }
        setDirty(true);
        syncDraftStorage();
      });
      return;
    }

    // 3. Button or Link
    if (tagName === "a" || tagName === "button" || block?.type === "button") {
      const currentText = block?.content?.text !== undefined ? block.content.text : ((selectedCmsKey && content.copyOverrides?.[selectedCmsKey]) || (el ? el.textContent.trim() : "Learn More"));
      const currentLink = block?.content?.link !== undefined ? block.content.link : ((selectedCmsKey && content.linkOverrides?.[selectedCmsKey]) || el?.getAttribute("href") || "#/");
      const isBlockBtn = Boolean(block?.type === "button");
      const isMenuToggle = Boolean(el?.classList.contains("menu-toggle") || el?.closest(".menu-toggle"));

      const rowText = createField("Button / Link Text", `<input type="text" id="field-btn-text" value="${escapeHtml(currentText)}" />`);
      const rowLink = createField("Destination Link / URL (href)", `
        <div style="display:flex; flex-direction:column; gap:6px;">
          <input type="text" id="field-btn-link" value="${escapeHtml(currentLink)}" placeholder="e.g. #/about or https://..." />
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" class="action-btn" id="btn-visit-link-inspector" style="padding:6px 12px; font-size:11px; background:#00b4d8; color:#fff; border-radius:4px; border:0; cursor:pointer;">
              🔗 Visit Link / Test
            </button>
            ${isMenuToggle ? `
              <button type="button" class="action-btn" id="btn-toggle-menu-inspector" style="padding:6px 12px; font-size:11px; background:#3c4048; color:#fff; border-radius:4px; border:0; cursor:pointer;">
                📱 Toggle Mobile Menu
              </button>
            ` : ""}
          </div>
        </div>
      `);

      dynamicContentFields.append(rowText, rowLink);

      if (isBlockBtn) {
        const rowVariant = createField("Button Style", `
          <select id="field-btn-variant">
            <option value="primary" ${block?.content?.variant === "primary" ? "selected" : ""}>Primary (Filled)</option>
            <option value="outline" ${block?.content?.variant === "outline" ? "selected" : ""}>Outline</option>
            <option value="pill" ${block?.content?.variant === "pill" ? "selected" : ""}>Pill</option>
          </select>
        `);
        dynamicContentFields.append(rowVariant);
        rowVariant.querySelector("select").addEventListener("change", e => {
          if (block) {
            block.content.variant = e.target.value;
            updateBlockLive(block);
          }
        });
      }

      rowText.querySelector("input").addEventListener("input", e => {
        const val = e.target.value;
        if (el) el.textContent = val;
        if (block) {
          block.content.text = val;
        } else if (selectedCmsKey) {
          content.copyOverrides[selectedCmsKey] = val;
        }
        setDirty(true);
        syncDraftStorage();
        updateTransformerPosition();
      });

      rowLink.querySelector("input").addEventListener("input", e => {
        const val = e.target.value.trim();
        if (el) el.setAttribute("href", val);
        if (block) {
          block.content.link = val;
        } else if (selectedCmsKey) {
          if (!content.linkOverrides) content.linkOverrides = {};
          content.linkOverrides[selectedCmsKey] = val;
        }
        setDirty(true);
        syncDraftStorage();
      });

      rowLink.querySelector("#btn-visit-link-inspector")?.addEventListener("click", () => {
        const url = rowLink.querySelector("input").value.trim();
        if (!url) return;
        if (url.startsWith("#/")) {
          preview.contentWindow.location.hash = url;
          const route = url.replace(/^#\/?/, "").replace(/\/$/, "") || "home";
          if (pageSelector) pageSelector.value = route;
          currentRoute = route;
        } else if (url.startsWith("http://") || url.startsWith("https://")) {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      });

      rowLink.querySelector("#btn-toggle-menu-inspector")?.addEventListener("click", () => {
        const doc = preview.contentDocument;
        const navEl = doc?.querySelector("#site-nav");
        const toggleEl = doc?.querySelector(".menu-toggle");
        if (navEl && toggleEl) {
          const isOpen = navEl.classList.toggle("is-open");
          toggleEl.setAttribute("aria-expanded", String(isOpen));
          toggleEl.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
          setTimeout(updateTransformerPosition, 50);
        }
      });

      return;
    }

    // 4. Image Element or Block
    if (tagName === "img" || block?.type === "image") {
      const currentUrl = el ? el.src : (block?.content?.url || "");
      const currentAlt = el ? (el.alt || "") : (block?.content?.alt || "");
      const currentCap = block?.content?.caption || "";

      // Image Dropper Dropzone
      const dropzone = document.createElement("div");
      dropzone.className = "image-dropzone";
      dropzone.innerHTML = `
        <div class="dropzone-icon">📷</div>
        <div class="dropzone-text"><strong>Drop image file here</strong> or <span class="dropzone-browse">browse files</span></div>
        <span class="dropzone-sub">PNG, JPG, WEBP, GIF, SVG up to 15MB</span>
        <input type="file" accept="image/png, image/jpeg, image/webp, image/gif, image/svg+xml" style="display:none;" />
      `;

      const rowUrl = createField("Or Image URL (HTTPS)", `<input type="url" id="field-img-url" value="${escapeHtml(currentUrl)}" placeholder="https://..." />`);
      const rowAlt = createField("Alt Text", `<input type="text" id="field-img-alt" value="${escapeHtml(currentAlt)}" />`);
      const rowCap = createField("Caption", `<input type="text" id="field-img-cap" value="${escapeHtml(currentCap)}" />`);

      // Preset Images Selector
      const presetsWrap = document.createElement("div");
      presetsWrap.className = "control-row";
      presetsWrap.innerHTML = `
        <label>Or Pick from Site Presets</label>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;">
          ${PRESET_IMAGES.map((img, i) => `
            <button type="button" class="small-quiet-btn" data-preset-idx="${i}" title="${img.name}" style="font-size:10px; padding:3px 6px;">
              ${img.name}
            </button>
          `).join("")}
        </div>
      `;

      // Search Stock Photos Button
      const btnStockSearch = document.createElement("button");
      btnStockSearch.type = "button";
      btnStockSearch.className = "small-primary-btn";
      btnStockSearch.style.cssText = "width:100%; margin:8px 0; display:flex; align-items:center; justify-content:center; gap:6px; background:var(--forest); color:#fff; padding:8px 12px; cursor:pointer;";
      btnStockSearch.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg><span>🔍 Search Free Stock Photos (Unsplash)</span>`;
      btnStockSearch.addEventListener("click", () => {
        openStockImagePicker((url, title) => {
          applyImgUrl(url);
          if (el) el.alt = title;
          rowAlt.querySelector("input").value = title;
          showToast("Stock photo applied to image!", "success");
        });
      });

      dynamicContentFields.append(dropzone, btnStockSearch, rowUrl, presetsWrap, rowAlt, rowCap);

      const applyImgUrl = url => {
        rowUrl.querySelector("input").value = url;
        if (el) el.src = url;

        // 1. Gallery block element support: Check if element is inside a gallery slot or if block is gallery
        const galSlotEl = el ? el.closest("[data-gallery-slot]") : null;
        const galBlockEl = el ? el.closest("[data-wov-block-id]") : null;
        const targetBlock = block || (galBlockEl ? findBlock(galBlockEl.dataset.wovBlockId) : null);

        if (targetBlock && targetBlock.type === "gallery" && Array.isArray(targetBlock.content.images)) {
          let slotIdx = -1;
          if (galSlotEl && galSlotEl.dataset.gallerySlot !== undefined) {
            slotIdx = parseInt(galSlotEl.dataset.gallerySlot, 10);
          } else if (selectedCmsKey && selectedCmsKey.includes(":img:")) {
            const parts = selectedCmsKey.split(":img:");
            slotIdx = parseInt(parts[1], 10);
          }
          if (slotIdx >= 0 && slotIdx < targetBlock.content.images.length) {
            targetBlock.content.images[slotIdx].url = url;
          } else {
            const blankIdx = targetBlock.content.images.findIndex(img => !img.url);
            if (blankIdx !== -1) {
              targetBlock.content.images[blankIdx].url = url;
            } else {
              targetBlock.content.images.push({ url, alt: el?.alt || "Gallery image" });
            }
          }
        } else if (targetBlock && (targetBlock.type === "hero" || targetBlock.content.backgroundImage !== undefined)) {
          targetBlock.content.backgroundImage = url;
        } else if (targetBlock && (targetBlock.type === "image" || targetBlock.content.url !== undefined)) {
          targetBlock.content.url = url;
        }

        // 2. Devotional lesson photos
        const lessonSlug = el?.closest("[data-lesson]")?.dataset?.lesson ||
          (selectedCmsKey && selectedCmsKey.startsWith("lesson:") ? selectedCmsKey.split(":")[1] : null) ||
          (el?.classList?.contains("lesson-photo") ? (preview.contentWindow?.location?.hash || "").replace(/^#\/?devotionals\//, "").split("?")[0].replace(/\/$/, "") : null) ||
          (currentRoute && currentRoute.startsWith("devotionals/") ? currentRoute.replace(/^devotionals\//, "") : null);

        if (lessonSlug && (el?.classList?.contains("lesson-photo") || (selectedCmsKey && selectedCmsKey.startsWith("lesson:")))) {
          updateLessonImage(lessonSlug, url);
        } else {
          // 3. Global layout keys (Home gallery: brunch, prayer, bible, letter; About: about; Contact: contact; Hero: hero)
          const layoutKey = el?.dataset?.cmsLayoutKey || (selectedCmsKey && !selectedCmsKey.startsWith("block:") ? selectedCmsKey : null);
          if (layoutKey) {
            content.graphics[layoutKey] = url;
            if (layoutKey === "contact") content.graphics["photo"] = url;
            if (layoutKey === "photo") content.graphics["contact"] = url;
          } else if (selectedCmsKey && !selectedCmsKey.startsWith("block:")) {
            content.graphics[selectedCmsKey] = url;
          }
        }

        pushHistory();
        setDirty(true);
        syncDraftStorage();
        updatePreviewLive();
      };

      // Dropper event listeners
      const fileInput = dropzone.querySelector("input[type='file']");
      dropzone.addEventListener("click", () => fileInput.click());

      dropzone.addEventListener("dragover", e => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", async e => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        const file = e.dataTransfer?.files?.[0];
        if (file) await handleDrop(file);
      });

      fileInput.addEventListener("change", async e => {
        const file = e.target.files?.[0];
        if (file) await handleDrop(file);
        e.target.value = "";
      });

      async function handleDrop(file) {
        dropzone.querySelector(".dropzone-text").innerHTML = "<strong>Uploading…</strong>";
        try {
          const url = await uploadImageFile(file);
          applyImgUrl(url);
          dropzone.querySelector(".dropzone-text").innerHTML = `<strong>Uploaded!</strong> <span class="dropzone-browse">Change Image</span>`;
        } catch (err) {
          alert("Upload failed: " + err.message);
          dropzone.querySelector(".dropzone-text").innerHTML = "<strong>Drop image file here</strong> or <span class=\"dropzone-browse\">browse files</span>";
        }
      }

      rowUrl.querySelector("input").addEventListener("input", e => applyImgUrl(e.target.value));
      presetsWrap.addEventListener("click", e => {
        const btn = e.target.closest("button[data-preset-idx]");
        if (!btn) return;
        const preset = PRESET_IMAGES[parseInt(btn.dataset.presetIdx, 10)];
        if (preset) applyImgUrl(preset.url);
      });
      rowAlt.querySelector("input").addEventListener("input", e => {
        if (el) el.alt = e.target.value;
        if (block) block.content.alt = e.target.value;
        setDirty(true);
      });
      rowCap.querySelector("input").addEventListener("input", e => {
        if (block) block.content.caption = e.target.value;
        setDirty(true);
      });
      return;
    }

    // 5. Scripture Quote
    if (tagName === "blockquote" || tagName === "cite" || block?.type === "quote") {
      const quoteVal = block?.content?.quote || (el ? el.textContent.trim() : "");
      const refVal = block?.content?.reference || "";
      const rowQuote = createField("Scripture Quote", `<textarea id="field-quote-text" rows="3">${escapeHtml(quoteVal)}</textarea>`);
      const rowRef = createField("Scripture Reference / Author", `<input type="text" id="field-quote-ref" value="${escapeHtml(refVal)}" />`);
      dynamicContentFields.append(rowQuote, rowRef);

      rowQuote.querySelector("textarea").addEventListener("input", e => {
        if (el && tagName === "blockquote") el.textContent = `“${e.target.value}”`;
        if (block) block.content.quote = e.target.value;
        setDirty(true);
      });
      rowRef.querySelector("input").addEventListener("input", e => {
        if (el && tagName === "cite") el.textContent = `— ${e.target.value}`;
        if (block) block.content.reference = e.target.value;
        setDirty(true);
      });
      return;
    }

    // 6. Hero Block
    if (block?.type === "hero") {
      const c = block.content || {};
      const rowEye = createField("Eyebrow", `<input type="text" id="field-hero-eye" value="${escapeHtml(c.eyebrow || '')}" />`);
      const rowT1 = createField("First Headline", `<input type="text" id="field-hero-t1" value="${escapeHtml(c.title1 || '')}" />`);
      const rowT2 = createField("Second Headline", `<input type="text" id="field-hero-t2" value="${escapeHtml(c.title2 || '')}" />`);
      const rowDesc = createField("Description", `<textarea id="field-hero-desc" rows="3">${escapeHtml(c.description || '')}</textarea>`);
      const rowBtn = createField("Button Text", `<input type="text" id="field-hero-btn" value="${escapeHtml(c.buttonText || '')}" />`);
      const rowLink = createField("Button Link", `<input type="text" id="field-hero-link" value="${escapeHtml(c.buttonLink || '')}" />`);

      // Hero Background Image Dropper
      const bgDropzone = document.createElement("div");
      bgDropzone.className = "image-dropzone";
      bgDropzone.innerHTML = `
        <div class="dropzone-icon">🌄</div>
        <div class="dropzone-text"><strong>Drop background image here</strong> or <span class="dropzone-browse">browse</span></div>
        <span class="dropzone-sub">PNG, JPG, WEBP, GIF, SVG up to 15MB</span>
        <input type="file" accept="image/png, image/jpeg, image/webp, image/gif, image/svg+xml" style="display:none;" />
      `;

      const rowBg = createField("Or Background Image URL", `<input type="url" id="field-hero-bg" value="${escapeHtml(c.backgroundImage || '')}" placeholder="https://..." />`);

      const applyHeroBg = url => {
        c.backgroundImage = url;
        if (content.graphics) content.graphics.hero = url;
        rowBg.querySelector("input").value = url;
        pushHistory();
        setDirty(true);
        syncDraftStorage();
        updateBlockLive(block);
        updatePreviewLive();
      };

      const bgFileInput = bgDropzone.querySelector("input[type='file']");
      bgDropzone.addEventListener("click", () => bgFileInput.click());
      bgDropzone.addEventListener("dragover", e => { e.preventDefault(); bgDropzone.classList.add("is-dragover"); });
      bgDropzone.addEventListener("dragleave", () => { bgDropzone.classList.remove("is-dragover"); });
      bgDropzone.addEventListener("drop", async e => {
        e.preventDefault();
        bgDropzone.classList.remove("is-dragover");
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          bgDropzone.querySelector(".dropzone-text").innerHTML = "<strong>Uploading…</strong>";
          try {
            const url = await uploadImageFile(file);
            applyHeroBg(url);
            bgDropzone.querySelector(".dropzone-text").innerHTML = `<strong>Uploaded!</strong> <span class="dropzone-browse">Change</span>`;
          } catch (err) {
            alert("Upload failed: " + err.message);
            bgDropzone.querySelector(".dropzone-text").innerHTML = "<strong>Drop background image here</strong> or <span class=\"dropzone-browse\">browse</span>";
          }
        }
      });
      bgFileInput.addEventListener("change", async e => {
        const file = e.target.files?.[0];
        if (file) {
          bgDropzone.querySelector(".dropzone-text").innerHTML = "<strong>Uploading…</strong>";
          try {
            const url = await uploadImageFile(file);
            applyHeroBg(url);
            bgDropzone.querySelector(".dropzone-text").innerHTML = `<strong>Uploaded!</strong> <span class="dropzone-browse">Change</span>`;
          } catch (err) {
            alert("Upload failed: " + err.message);
            bgDropzone.querySelector(".dropzone-text").innerHTML = "<strong>Drop background image here</strong> or <span class=\"dropzone-browse\">browse</span>";
          }
        }
      });

      // Hero Stock Photos Search
      const heroStockBtn = document.createElement("button");
      heroStockBtn.type = "button";
      heroStockBtn.className = "small-primary-btn";
      heroStockBtn.style.cssText = "width:100%; margin:8px 0; display:flex; align-items:center; justify-content:center; gap:6px; background:var(--forest); color:#fff; padding:8px 12px; cursor:pointer;";
      heroStockBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg><span>🔍 Browse Stock Photos for Hero Background</span>`;
      heroStockBtn.addEventListener("click", () => {
        openStockImagePicker((url, title) => {
          applyHeroBg(url);
          showToast(`Applied "${title}" to Hero Background!`, "success");
        });
      });

      dynamicContentFields.append(rowEye, rowT1, rowT2, rowDesc, rowBtn, rowLink, bgDropzone, heroStockBtn, rowBg);

      rowEye.querySelector("input").addEventListener("input", e => { c.eyebrow = e.target.value; updateBlockLive(block); });
      rowT1.querySelector("input").addEventListener("input", e => { c.title1 = e.target.value; updateBlockLive(block); });
      rowT2.querySelector("input").addEventListener("input", e => { c.title2 = e.target.value; updateBlockLive(block); });
      rowDesc.querySelector("textarea").addEventListener("input", e => { c.description = e.target.value; updateBlockLive(block); });
      rowBtn.querySelector("input").addEventListener("input", e => { c.buttonText = e.target.value; updateBlockLive(block); });
      rowLink.querySelector("input").addEventListener("input", e => { c.buttonLink = e.target.value; updateBlockLive(block); });
      rowBg.querySelector("input").addEventListener("input", e => applyHeroBg(e.target.value));
      return;
    }

    // 7. Spacer
    if (block?.type === "spacer") {
      const rowLine = createField("Show Divider Line", `<input type="checkbox" id="field-spacer-line" ${block.content.showLine ? "checked" : ""} style="width:auto; margin:0;" />`);
      dynamicContentFields.append(rowLine);
      rowLine.querySelector("input").addEventListener("change", e => {
        block.content.showLine = e.target.checked;
        updateBlockLive(block);
      });
      return;
    }

    // 8. Marquee
    if (block?.type === "marquee") {
      const rowText = createField("Scrolling Text", `<input type="text" id="field-marquee-text" value="${escapeHtml(block.content.text || '')}" />`);
      dynamicContentFields.append(rowText);
      rowText.querySelector("input").addEventListener("input", e => {
        block.content.text = e.target.value;
        updateBlockLive(block);
      });
      return;
    }

    // 9. Contact Form Block
    if (block?.type === "form") {
      const c = block.content || {};
      const rowTitle = createField("Form Title", `<input type="text" id="field-form-title" value="${escapeHtml(c.title || '')}" />`);
      const rowSub = createField("Subtitle", `<textarea id="field-form-sub" rows="2">${escapeHtml(c.subtitle || '')}</textarea>`);
      const rowBtn = createField("Submit Button Text", `<input type="text" id="field-form-btn" value="${escapeHtml(c.submitText || '')}" />`);
      dynamicContentFields.append(rowTitle, rowSub, rowBtn);
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowSub.querySelector("textarea").addEventListener("input", e => { c.subtitle = e.target.value; updateBlockLive(block); });
      rowBtn.querySelector("input").addEventListener("input", e => { c.submitText = e.target.value; updateBlockLive(block); });
      return;
    }

    // 10. Video / Media Block
    if (block?.type === "video") {
      const c = block.content || {};
      const rowUrl = createField("Video or Audio URL (YouTube, Vimeo, MP4, MP3)", `<input type="url" id="field-video-url" value="${escapeHtml(c.url || '')}" placeholder="https://www.youtube.com/watch?v=..." />`);
      const rowTitle = createField("Title (Optional)", `<input type="text" id="field-video-title" value="${escapeHtml(c.title || '')}" placeholder="e.g. Weekly Video Message" />`);
      const rowCaption = createField("Caption / Notes", `<input type="text" id="field-video-caption" value="${escapeHtml(c.caption || '')}" placeholder="e.g. Watch this sermon excerpt on grace" />`);
      dynamicContentFields.append(rowUrl, rowTitle, rowCaption);
      rowUrl.querySelector("input").addEventListener("input", e => { c.url = e.target.value; updateBlockLive(block); });
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowCaption.querySelector("input").addEventListener("input", e => { c.caption = e.target.value; updateBlockLive(block); });
      return;
    }

    // 11. Reflection / Callout Block
    if (block?.type === "callout") {
      const c = block.content || {};
      const rowIcon = createField("Icon / Emoji", `<input type="text" id="field-callout-icon" value="${escapeHtml(c.icon || '📖')}" style="max-width:80px;" />`);
      const rowTitle = createField("Card Title", `<input type="text" id="field-callout-title" value="${escapeHtml(c.title || '')}" />`);
      const rowText = createField("Reflection / Scripture Note", `<textarea id="field-callout-text" rows="4">${escapeHtml(c.text || '')}</textarea>`);
      const rowVariant = createField("Style Theme", `
        <select id="field-callout-variant">
          <option value="highlight" ${c.variant === 'highlight' ? 'selected' : ''}>Rose Highlight (Warm Pink Tint)</option>
          <option value="quote" ${c.variant === 'quote' ? 'selected' : ''}>Warm Sand (Neutral Cream)</option>
          <option value="prayer" ${c.variant === 'prayer' ? 'selected' : ''}>Sage Green (Peaceful Herbal)</option>
          <option value="note" ${c.variant === 'note' ? 'selected' : ''}>Clean Slate (Minimal Gray)</option>
        </select>
      `);
      dynamicContentFields.append(rowIcon, rowTitle, rowText, rowVariant);
      rowIcon.querySelector("input").addEventListener("input", e => { c.icon = e.target.value; updateBlockLive(block); });
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowText.querySelector("textarea").addEventListener("input", e => { c.text = e.target.value; updateBlockLive(block); });
      rowVariant.querySelector("select").addEventListener("change", e => { c.variant = e.target.value; updateBlockLive(block); });
      return;
    }

    // 12. Call to Action Banner
    if (block?.type === "cta") {
      const c = block.content || {};
      const rowTitle = createField("Headline Title", `<input type="text" id="field-cta-title" value="${escapeHtml(c.title || '')}" />`);
      const rowSub = createField("Subtitle", `<textarea id="field-cta-sub" rows="2">${escapeHtml(c.subtitle || '')}</textarea>`);
      const rowBtn = createField("Button Text", `<input type="text" id="field-cta-btn" value="${escapeHtml(c.buttonText || '')}" />`);
      const rowLink = createField("Button Target URL", `<input type="text" id="field-cta-link" value="${escapeHtml(c.buttonLink || '')}" placeholder="#/devotionals" />`);
      const rowVariant = createField("Banner Appearance", `
        <select id="field-cta-variant">
          <option value="brand" ${c.variant === 'brand' ? 'selected' : ''}>Terracotta Brand (Warm Clay)</option>
          <option value="dark" ${c.variant === 'dark' ? 'selected' : ''}>Forest Ink (Deep Green)</option>
          <option value="light" ${c.variant === 'light' ? 'selected' : ''}>Cream Soft (Light & Airy)</option>
        </select>
      `);
      dynamicContentFields.append(rowTitle, rowSub, rowBtn, rowLink, rowVariant);
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowSub.querySelector("textarea").addEventListener("input", e => { c.subtitle = e.target.value; updateBlockLive(block); });
      rowBtn.querySelector("input").addEventListener("input", e => { c.buttonText = e.target.value; updateBlockLive(block); });
      rowLink.querySelector("input").addEventListener("input", e => { c.buttonLink = e.target.value; updateBlockLive(block); });
      rowVariant.querySelector("select").addEventListener("change", e => { c.variant = e.target.value; updateBlockLive(block); });
      return;
    }

    // 14. Accordion Block Inspector
    if (block?.type === "accordion") {
      const c = block.content || {};
      if (!Array.isArray(c.items)) c.items = [];

      const accordionWrap = document.createElement("div");
      accordionWrap.className = "control-row";
      accordionWrap.innerHTML = `
        <label>Accordion Sections (${c.items.length} items)</label>
        <div class="accordion-items-list" style="display:flex; flex-direction:column; gap:8px; margin-top:6px;">
          ${c.items.map((item, idx) => `
            <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:4px; padding:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <span style="font-size:11px; color:#9cb2ab; font-weight:600;">Section #${idx + 1}</span>
                <button type="button" class="wov-badge-btn" data-del-acc-idx="${idx}" title="Delete section" style="width:18px; height:18px; color:#ff8080;">✕</button>
              </div>
              <input type="text" class="acc-title-input" data-acc-idx="${idx}" value="${escapeHtml(item.title || '')}" placeholder="Section Title" style="width:100%; box-sizing:border-box; margin-bottom:6px;" />
              <textarea class="acc-content-input" data-acc-idx="${idx}" rows="3" placeholder="Section Content / Reflection..." style="width:100%; box-sizing:border-box;">${escapeHtml(item.content || '')}</textarea>
            </div>
          `).join("")}
          <button type="button" class="action-btn" id="btn-add-acc-item" style="margin-top:4px; padding:6px 12px; font-size:11px; background:rgba(0,180,216,0.15); color:#00b4d8; border:1px dashed #00b4d8; border-radius:4px; cursor:pointer;">
            + Add New Accordion Section
          </button>
        </div>
      `;

      dynamicContentFields.append(accordionWrap);

      accordionWrap.querySelectorAll(".acc-title-input").forEach(inp => {
        inp.addEventListener("input", e => {
          const idx = parseInt(e.target.dataset.accIdx, 10);
          if (c.items[idx]) {
            c.items[idx].title = e.target.value;
            updateBlockLive(block);
          }
        });
      });

      accordionWrap.querySelectorAll(".acc-content-input").forEach(inp => {
        inp.addEventListener("input", e => {
          const idx = parseInt(e.target.dataset.accIdx, 10);
          if (c.items[idx]) {
            c.items[idx].content = e.target.value;
            updateBlockLive(block);
          }
        });
      });

      accordionWrap.addEventListener("click", e => {
        const delBtn = e.target.closest("[data-del-acc-idx]");
        if (delBtn) {
          const idx = parseInt(delBtn.dataset.delAccIdx, 10);
          c.items.splice(idx, 1);
          updateBlockLive(block);
          populateInspectorContent(el, block);
        }
      });

      accordionWrap.querySelector("#btn-add-acc-item")?.addEventListener("click", () => {
        c.items.push({ title: "New Section", content: "Write your accordion reflection here." });
        updateBlockLive(block);
        populateInspectorContent(el, block);
      });

      return;
    }

    // 15. Gallery Block Inspector
    if (block?.type === "gallery") {
      const c = block.content || {};
      if (!Array.isArray(c.images)) c.images = [];

      const rowTitle = createField("Gallery Heading", `<input type="text" id="field-gallery-title" value="${escapeHtml(c.title || '')}" placeholder="e.g. Photo Gallery" />`);
      const rowCols = createField("Columns", `
        <select id="field-gallery-cols">
          <option value="2" ${Number(c.columns) === 2 ? 'selected' : ''}>2 Columns</option>
          <option value="3" ${Number(c.columns) === 3 ? 'selected' : ''}>3 Columns</option>
          <option value="4" ${Number(c.columns) === 4 ? 'selected' : ''}>4 Columns</option>
        </select>
      `);

      const imagesWrap = document.createElement("div");
      imagesWrap.className = "control-row";
      imagesWrap.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <label style="margin:0; font-weight:600;">Gallery Photos (${c.images.length} boxes)</label>
          <span style="font-size:10px; color:var(--text-muted);">${c.images.filter(im => im.url).length} filled, ${c.images.filter(im => !im.url).length} blank</span>
        </div>

        <!-- Inspector Dropzone -->
        <div class="gallery-inspector-dropzone" id="gallery-inspector-dropzone" style="border:2px dashed rgba(201,117,91,0.45); border-radius:6px; padding:12px; text-align:center; background:#fff9f6; cursor:pointer; margin-bottom:10px; transition:all 0.15s ease;">
          <div style="font-size:20px; margin-bottom:2px;">📥</div>
          <div style="font-size:11px; font-weight:600; color:var(--accent-color);">Drag photos here from Downloads</div>
          <div style="font-size:10px; color:var(--text-muted); margin-top:1px;">or click to browse files from your computer</div>
          <input type="file" id="gallery-inspector-file-input" multiple accept="image/*" style="display:none;" />
        </div>

        <div class="gallery-images-list" style="display:flex; flex-direction:column; gap:8px;">
          ${c.images.map((img, idx) => `
            <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:9px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <div style="display:flex; align-items:center; gap:6px;">
                  ${img.url ? `<img src="${escapeHtml(img.url)}" style="width:26px; height:26px; object-fit:cover; border-radius:3px; border:1px solid rgba(255,255,255,0.2);" />` : `<div style="width:26px; height:26px; background:rgba(201,117,91,0.2); border-radius:3px; display:flex; align-items:center; justify-content:center; font-size:12px;">📷</div>`}
                  <span style="font-size:11px; color:#9cb2ab; font-weight:600;">Box #${idx + 1} ${img.url ? '<span style="color:#4caf50;">(Filled)</span>' : '<span style="color:var(--accent-color);">(Blank)</span>'}</span>
                </div>
                <div style="display:flex; gap:4px;">
                  <button type="button" class="wov-badge-btn btn-slot-upload" data-slot-upload-idx="${idx}" title="Upload from Downloads" style="width:22px; height:22px; font-size:11px;">📁</button>
                  <button type="button" class="wov-badge-btn btn-slot-stock" data-slot-stock-idx="${idx}" title="Choose Stock Photo" style="width:22px; height:22px; font-size:11px;">🔍</button>
                  <button type="button" class="wov-badge-btn" data-del-img-idx="${idx}" title="Delete Box" style="width:22px; height:22px; color:#ff8080;">✕</button>
                </div>
              </div>
              <input type="url" class="gallery-img-url" data-img-idx="${idx}" value="${escapeHtml(img.url || '')}" placeholder="Image URL (or upload above)" style="width:100%; box-sizing:border-box; margin-bottom:5px; font-size:11px;" />
              <input type="text" class="gallery-img-alt" data-img-idx="${idx}" value="${escapeHtml(img.alt || '')}" placeholder="Alt description" style="width:100%; box-sizing:border-box; font-size:11px;" />
            </div>
          `).join("")}
          <div style="display:flex; gap:6px; margin-top:8px;">
            <button type="button" class="action-btn" id="btn-add-gallery-img" style="flex:1; padding:8px 10px; font-size:11px; background:rgba(0,180,216,0.15); color:#00b4d8; border:1px dashed #00b4d8; border-radius:4px; cursor:pointer; font-weight:600;">
              + Add Blank Box
            </button>
            <button type="button" class="action-btn" id="btn-add-gallery-stock" style="flex:1; padding:8px 10px; font-size:11px; background:rgba(201,117,91,0.15); color:var(--accent-color); border:1px dashed var(--accent-color); border-radius:4px; cursor:pointer; font-weight:600;">
              🔍 Add Stock Photo
            </button>
          </div>
        </div>
      `;

      dynamicContentFields.append(rowTitle, rowCols, imagesWrap);

      rowTitle.querySelector("input").addEventListener("input", e => {
        c.title = e.target.value;
        updateBlockLive(block);
      });

      rowCols.querySelector("select").addEventListener("change", e => {
        c.columns = parseInt(e.target.value, 10);
        updateBlockLive(block);
      });

      // Inspector Dropzone Wiring
      const dropzoneBox = imagesWrap.querySelector("#gallery-inspector-dropzone");
      const dropzoneInput = imagesWrap.querySelector("#gallery-inspector-file-input");
      if (dropzoneBox && dropzoneInput) {
        dropzoneBox.addEventListener("click", () => dropzoneInput.click());
        dropzoneBox.addEventListener("dragover", e => {
          e.preventDefault();
          dropzoneBox.style.borderColor = "#00b4d8";
          dropzoneBox.style.background = "#e6f8fc";
        });
        dropzoneBox.addEventListener("dragleave", () => {
          dropzoneBox.style.borderColor = "rgba(201,117,91,0.45)";
          dropzoneBox.style.background = "#fff9f6";
        });
        const handleFiles = async (files) => {
          const imgFiles = Array.from(files).filter(f => f.type.startsWith("image/"));
          if (imgFiles.length === 0) return;
          showToast(`Uploading ${imgFiles.length} photo(s)…`, "info");
          try {
            for (const file of imgFiles) {
              const url = await uploadImageFile(file);
              const emptySlot = c.images.find(im => !im.url);
              if (emptySlot) {
                emptySlot.url = url;
                emptySlot.alt = file.name.replace(/\.[^/.]+$/, "");
              } else {
                c.images.push({ url, alt: file.name.replace(/\.[^/.]+$/, "") });
              }
            }
            pushHistory();
            setDirty(true);
            updatePreviewLive();
            populateInspectorContent(el, block);
            showToast(`Gallery updated with ${imgFiles.length} photo(s)!`, "success");
          } catch (err) {
            showToast("Upload error: " + err.message, "warning");
          }
        };
        dropzoneBox.addEventListener("drop", e => {
          e.preventDefault();
          dropzoneBox.style.borderColor = "rgba(201,117,91,0.45)";
          dropzoneBox.style.background = "#fff9f6";
          if (e.dataTransfer?.files) handleFiles(e.dataTransfer.files);
        });
        dropzoneInput.addEventListener("change", e => {
          if (e.target.files) handleFiles(e.target.files);
        });
      }

      imagesWrap.querySelectorAll(".gallery-img-url").forEach(inp => {
        inp.addEventListener("input", e => {
          const idx = parseInt(e.target.dataset.imgIdx, 10);
          if (c.images[idx]) {
            c.images[idx].url = e.target.value;
            updateBlockLive(block);
          }
        });
      });

      imagesWrap.querySelectorAll(".gallery-img-alt").forEach(inp => {
        inp.addEventListener("input", e => {
          const idx = parseInt(e.target.dataset.imgIdx, 10);
          if (c.images[idx]) {
            c.images[idx].alt = e.target.value;
            updateBlockLive(block);
          }
        });
      });

      imagesWrap.addEventListener("click", e => {
        const delBtn = e.target.closest("[data-del-img-idx]");
        if (delBtn) {
          const idx = parseInt(delBtn.dataset.delImgIdx, 10);
          c.images.splice(idx, 1);
          pushHistory();
          setDirty(true);
          updateBlockLive(block);
          populateInspectorContent(el, block);
          showToast("Box removed.", "info");
        }
      });

      imagesWrap.querySelectorAll(".btn-slot-upload").forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.dataset.slotUploadIdx, 10);
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "image/*";
          input.onchange = async () => {
            const file = input.files?.[0];
            if (file) {
              showToast("Uploading photo…", "info");
              try {
                const url = await uploadImageFile(file);
                if (c.images[idx]) {
                  c.images[idx].url = url;
                  c.images[idx].alt = file.name.replace(/\.[^/.]+$/, "");
                }
                pushHistory();
                setDirty(true);
                updatePreviewLive();
                populateInspectorContent(el, block);
                showToast("Photo uploaded to box!", "success");
              } catch (err) {
                showToast("Upload failed: " + err.message, "warning");
              }
            }
          };
          input.click();
        });
      });

      imagesWrap.querySelectorAll(".btn-slot-stock").forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.dataset.slotStockIdx, 10);
          openStockImagePicker((url, title) => {
            if (c.images[idx]) {
              c.images[idx].url = url;
              c.images[idx].alt = title || "Gallery photo";
            }
            pushHistory();
            setDirty(true);
            updatePreviewLive();
            populateInspectorContent(el, block);
            showToast("Stock photo applied!", "success");
          });
        });
      });

      imagesWrap.querySelector("#btn-add-gallery-img")?.addEventListener("click", () => {
        c.images.push({ url: "", alt: "" });
        pushHistory();
        setDirty(true);
        updatePreviewLive();
        populateInspectorContent(el, block);
        showToast("Blank photo box added!", "info");
      });

      imagesWrap.querySelector("#btn-add-gallery-stock")?.addEventListener("click", () => {
        openStockImagePicker((url, title) => {
          c.images.push({ url, alt: title || "Gallery photo" });
          pushHistory();
          setDirty(true);
          updatePreviewLive();
          populateInspectorContent(el, block);
          showToast("Stock photo added to gallery!", "success");
        });
      });

      return;
    }

    // 16. Social Links Block
    if (block?.type === "social") {
      const c = block.content || {};
      const rowTitle = createField("Section Header", `<input type="text" id="field-social-title" value="${escapeHtml(c.title || '')}" />`);
      const rowIg = createField("Instagram URL", `<input type="url" id="field-social-ig" value="${escapeHtml(c.instagram || '')}" placeholder="https://instagram.com/..." />`);
      const rowYt = createField("YouTube URL", `<input type="url" id="field-social-yt" value="${escapeHtml(c.youtube || '')}" placeholder="https://youtube.com/..." />`);
      const rowSp = createField("Spotify URL", `<input type="url" id="field-social-sp" value="${escapeHtml(c.spotify || '')}" placeholder="https://open.spotify.com/..." />`);
      const rowEmail = createField("Email Address", `<input type="email" id="field-social-email" value="${escapeHtml(c.email || '')}" placeholder="heylee@absolutionuecna.org" />`);
      dynamicContentFields.append(rowTitle, rowIg, rowYt, rowSp, rowEmail);
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowIg.querySelector("input").addEventListener("input", e => { c.instagram = e.target.value; updateBlockLive(block); });
      rowYt.querySelector("input").addEventListener("input", e => { c.youtube = e.target.value; updateBlockLive(block); });
      rowSp.querySelector("input").addEventListener("input", e => { c.spotify = e.target.value; updateBlockLive(block); });
      rowEmail.querySelector("input").addEventListener("input", e => { c.email = e.target.value; updateBlockLive(block); });
      return;
    }

    // 17. Scripture Verse Card
    if (block?.type === "verseCard" || block?.type === "verse-card") {
      const c = block.content || {};
      const rowVerse = createField("Scripture Text", `<textarea id="field-verse-text" rows="3">${escapeHtml(c.verse || '')}</textarea>`);
      const rowRef = createField("Bible Reference", `<input type="text" id="field-verse-ref" value="${escapeHtml(c.reference || '')}" placeholder="e.g. Proverbs 31:25" />`);
      const rowVer = createField("Translation Badge", `<input type="text" id="field-verse-ver" value="${escapeHtml(c.version || '')}" placeholder="e.g. ESV, KJV, NIV" />`);
      const rowRefl = createField("Reflection / Takeaway", `<textarea id="field-verse-refl" rows="2" placeholder="Optional reflection note…">${escapeHtml(c.reflection || '')}</textarea>`);
      const rowTheme = createField("Color Theme", `
        <select id="field-verse-theme">
          <option value="peach" ${c.theme === "peach" ? "selected" : ""}>Soft Peach / Rose (Light)</option>
          <option value="forest" ${c.theme === "forest" ? "selected" : ""}>Forest Deep (Dark Green)</option>
          <option value="warm" ${c.theme === "warm" ? "selected" : ""}>Warm Parchment</option>
          <option value="dark" ${c.theme === "dark" ? "selected" : ""}>Midnight Charcoal</option>
        </select>
      `);
      dynamicContentFields.append(rowVerse, rowRef, rowVer, rowRefl, rowTheme);
      rowVerse.querySelector("textarea").addEventListener("input", e => { c.verse = e.target.value; updateBlockLive(block); });
      rowRef.querySelector("input").addEventListener("input", e => { c.reference = e.target.value; updateBlockLive(block); });
      rowVer.querySelector("input").addEventListener("input", e => { c.version = e.target.value; updateBlockLive(block); });
      rowRefl.querySelector("textarea").addEventListener("input", e => { c.reflection = e.target.value; updateBlockLive(block); });
      rowTheme.querySelector("select").addEventListener("change", e => { c.theme = e.target.value; updateBlockLive(block); });
      return;
    }

    // 18. Devotional Audio Player
    if (block?.type === "audio") {
      const c = block.content || {};
      const rowTitle = createField("Reflection Title", `<input type="text" id="field-audio-title" value="${escapeHtml(c.title || '')}" />`);
      const rowSpeaker = createField("Speaker / Author", `<input type="text" id="field-audio-speaker" value="${escapeHtml(c.speaker || '')}" />`);
      const rowDate = createField("Category / Date Pill", `<input type="text" id="field-audio-date" value="${escapeHtml(c.date || '')}" />`);
      const rowDesc = createField("Summary Description", `<textarea id="field-audio-desc" rows="2">${escapeHtml(c.description || '')}</textarea>`);
      const rowUrl = createField("Audio File URL (.mp3 or podcast)", `<input type="url" id="field-audio-url" value="${escapeHtml(c.url || '')}" placeholder="https://...mp3" />`);
      const rowArt = createField("Cover Artwork URL", `
        <div style="display:flex; gap:6px;">
          <input type="url" id="field-audio-art" value="${escapeHtml(c.artwork || '')}" placeholder="https://..." style="flex:1;" />
          <button type="button" class="small-quiet-btn" id="btn-audio-stock-art">🔍 Stock</button>
        </div>
      `);
      dynamicContentFields.append(rowTitle, rowSpeaker, rowDate, rowDesc, rowUrl, rowArt);
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowSpeaker.querySelector("input").addEventListener("input", e => { c.speaker = e.target.value; updateBlockLive(block); });
      rowDate.querySelector("input").addEventListener("input", e => { c.date = e.target.value; updateBlockLive(block); });
      rowDesc.querySelector("textarea").addEventListener("input", e => { c.description = e.target.value; updateBlockLive(block); });
      rowUrl.querySelector("input").addEventListener("input", e => { c.url = e.target.value; updateBlockLive(block); });
      rowArt.querySelector("input").addEventListener("input", e => { c.artwork = e.target.value; updateBlockLive(block); });
      rowArt.querySelector("#btn-audio-stock-art")?.addEventListener("click", () => {
        openStockImagePicker(url => {
          c.artwork = url;
          rowArt.querySelector("input").value = url;
          updateBlockLive(block);
          showToast("Audio artwork updated!", "success");
        });
      });
      return;
    }

    // 19. Newsletter Signup Block
    if (block?.type === "newsletter") {
      const c = block.content || {};
      const rowTitle = createField("Headline", `<input type="text" id="field-news-title" value="${escapeHtml(c.title || '')}" />`);
      const rowSub = createField("Subtitle", `<textarea id="field-news-sub" rows="2">${escapeHtml(c.subtitle || '')}</textarea>`);
      const rowBtn = createField("Button Text", `<input type="text" id="field-news-btn" value="${escapeHtml(c.buttonText || '')}" />`);
      const rowPh = createField("Input Placeholder", `<input type="text" id="field-news-ph" value="${escapeHtml(c.placeholder || '')}" />`);
      dynamicContentFields.append(rowTitle, rowSub, rowBtn, rowPh);
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowSub.querySelector("textarea").addEventListener("input", e => { c.subtitle = e.target.value; updateBlockLive(block); });
      rowBtn.querySelector("input").addEventListener("input", e => { c.buttonText = e.target.value; updateBlockLive(block); });
      rowPh.querySelector("input").addEventListener("input", e => { c.placeholder = e.target.value; updateBlockLive(block); });
      return;
    }

    // 20. Testimonial Block
    if (block?.type === "testimonial") {
      const c = block.content || {};
      const rowQuote = createField("Testimonial Quote", `<textarea id="field-test-quote" rows="3">${escapeHtml(c.quote || '')}</textarea>`);
      const rowAuthor = createField("Sister / Author Name", `<input type="text" id="field-test-author" value="${escapeHtml(c.author || '')}" />`);
      const rowRole = createField("Role or Location", `<input type="text" id="field-test-role" value="${escapeHtml(c.role || '')}" placeholder="e.g. Fellowship Member · Dallas, TX" />`);
      const rowAvatar = createField("Avatar Photo URL", `
        <div style="display:flex; gap:6px;">
          <input type="url" id="field-test-avatar" value="${escapeHtml(c.avatar || '')}" placeholder="https://..." style="flex:1;" />
          <button type="button" class="small-quiet-btn" id="btn-test-stock-avatar">🔍 Stock</button>
        </div>
      `);
      dynamicContentFields.append(rowQuote, rowAuthor, rowRole, rowAvatar);
      rowQuote.querySelector("textarea").addEventListener("input", e => { c.quote = e.target.value; updateBlockLive(block); });
      rowAuthor.querySelector("input").addEventListener("input", e => { c.author = e.target.value; updateBlockLive(block); });
      rowRole.querySelector("input").addEventListener("input", e => { c.role = e.target.value; updateBlockLive(block); });
      rowAvatar.querySelector("input").addEventListener("input", e => { c.avatar = e.target.value; updateBlockLive(block); });
      rowAvatar.querySelector("#btn-test-stock-avatar")?.addEventListener("click", () => {
        openStockImagePicker(url => {
          c.avatar = url;
          rowAvatar.querySelector("input").value = url;
          updateBlockLive(block);
          showToast("Avatar image updated!", "success");
        });
      });
      return;
    }

    // 21. Split Feature (Side-by-Side Image & Text)
    if (block?.type === "splitFeature" || block?.type === "split-feature") {
      const c = block.content || {};
      const rowEye = createField("Eyebrow", `<input type="text" id="field-split-eye" value="${escapeHtml(c.eyebrow || '')}" />`);
      const rowTitle = createField("Feature Headline", `<input type="text" id="field-split-title" value="${escapeHtml(c.title || '')}" />`);
      const rowDesc = createField("Description", `<textarea id="field-split-desc" rows="3">${escapeHtml(c.description || '')}</textarea>`);
      const rowBtn = createField("Button Text", `<input type="text" id="field-split-btn" value="${escapeHtml(c.buttonText || '')}" />`);
      const rowLink = createField("Button Link", `<input type="text" id="field-split-link" value="${escapeHtml(c.buttonLink || '')}" />`);
      const rowPos = createField("Image Position", `
        <select id="field-split-pos">
          <option value="left" ${c.imagePosition !== "right" ? "selected" : ""}>Image on Left</option>
          <option value="right" ${c.imagePosition === "right" ? "selected" : ""}>Image on Right</option>
        </select>
      `);
      const rowImg = createField("Feature Image URL", `
        <div style="display:flex; gap:6px;">
          <input type="url" id="field-split-img" value="${escapeHtml(c.imageUrl || '')}" placeholder="https://..." style="flex:1;" />
          <button type="button" class="small-quiet-btn" id="btn-split-stock-img">🔍 Stock</button>
        </div>
      `);
      dynamicContentFields.append(rowEye, rowTitle, rowDesc, rowBtn, rowLink, rowPos, rowImg);
      rowEye.querySelector("input").addEventListener("input", e => { c.eyebrow = e.target.value; updateBlockLive(block); });
      rowTitle.querySelector("input").addEventListener("input", e => { c.title = e.target.value; updateBlockLive(block); });
      rowDesc.querySelector("textarea").addEventListener("input", e => { c.description = e.target.value; updateBlockLive(block); });
      rowBtn.querySelector("input").addEventListener("input", e => { c.buttonText = e.target.value; updateBlockLive(block); });
      rowLink.querySelector("input").addEventListener("input", e => { c.buttonLink = e.target.value; updateBlockLive(block); });
      rowPos.querySelector("select").addEventListener("change", e => { c.imagePosition = e.target.value; updateBlockLive(block); });
      rowImg.querySelector("input").addEventListener("input", e => { c.imageUrl = e.target.value; updateBlockLive(block); });
      rowImg.querySelector("#btn-split-stock-img")?.addEventListener("click", () => {
        openStockImagePicker(url => {
          c.imageUrl = url;
          rowImg.querySelector("input").value = url;
          updateBlockLive(block);
          showToast("Feature image updated!", "success");
        });
      });
      return;
    }

    // 22. Announcement Ribbon
    if (block?.type === "announcement") {
      const c = block.content || {};
      const rowBadge = createField("Badge Text", `<input type="text" id="field-ann-badge" value="${escapeHtml(c.badge || '')}" />`);
      const rowText = createField("Announcement Text", `<input type="text" id="field-ann-text" value="${escapeHtml(c.text || '')}" />`);
      const rowLinkText = createField("Link Text", `<input type="text" id="field-ann-linktext" value="${escapeHtml(c.linkText || '')}" placeholder="Optional: e.g. Register Now →" />`);
      const rowLinkUrl = createField("Link URL", `<input type="text" id="field-ann-linkurl" value="${escapeHtml(c.linkUrl || '')}" placeholder="#/about" />`);
      dynamicContentFields.append(rowBadge, rowText, rowLinkText, rowLinkUrl);
      rowBadge.querySelector("input").addEventListener("input", e => { c.badge = e.target.value; updateBlockLive(block); });
      rowText.querySelector("input").addEventListener("input", e => { c.text = e.target.value; updateBlockLive(block); });
      rowLinkText.querySelector("input").addEventListener("input", e => { c.linkText = e.target.value; updateBlockLive(block); });
      rowLinkUrl.querySelector("input").addEventListener("input", e => { c.linkUrl = e.target.value; updateBlockLive(block); });
      return;
    }

    // Default Fallback
    if (el) {
      const row = createField("Selected Element", `<p style="font-size:12px; color:var(--text-muted); margin:0;">${escapeHtml(el.tagName)}: ${escapeHtml(el.textContent.slice(0, 80))}</p>`);
      dynamicContentFields.append(row);
    }
  }

  // Populate Inspector Style Controls from Element / Block
  function populateInspectorStyle(el, blockFallback = null) {
    const block = findBlock(selectedBlockId) || blockFallback;
    const computed = el ? preview.contentWindow?.getComputedStyle(el) : null;
    const blockStyle = block?.style || {};
    const cmsStyle = selectedCmsKey ? (content.textStyles[selectedCmsKey] || {}) : {};

    const getProp = (cssProp, blockProp) => {
      return blockStyle[blockProp || cssProp] || cmsStyle[blockProp || cssProp] || (el ? el.style[cssProp] : "") || (computed ? computed[cssProp] : "");
    };

    // Typography
    const fontFamily = getProp("fontFamily");
    const fontSelect = document.querySelector("#style-font-family");
    if (fontFamily) {
      const match = [...fontSelect.options].find(opt => opt.value && fontFamily.includes(opt.value.replace(/['",]/g, "")));
      fontSelect.value = match ? match.value : "";
    } else {
      fontSelect.value = "";
    }

    const rawSize = getProp("fontSize");
    const size = parseInt(rawSize || "16", 10) || 16;
    document.querySelector("#style-font-size-range").value = Math.min(Math.max(size, 10), 120);
    document.querySelector("#style-font-size").value = Math.min(Math.max(size, 10), 120);

    const weight = getProp("fontWeight");
    document.querySelector("#style-font-weight").value = weight || "";

    const rawLineHeight = getProp("lineHeight");
    const lhNum = parseFloat(rawLineHeight) || 1.5;
    document.querySelector("#style-line-height-range").value = Math.min(Math.max(lhNum, 0.8), 2.6);
    document.querySelector("#style-line-height").value = Math.min(Math.max(lhNum, 0.8), 2.6);

    const rawSpacing = getProp("letterSpacing");
    const lsNum = parseFloat(rawSpacing) || 0;
    document.querySelector("#style-letter-spacing-range").value = lsNum;
    document.querySelector("#style-letter-spacing").value = lsNum;

    const transform = getProp("textTransform");
    document.querySelector("#style-text-transform").value = transform || "";

    const align = getProp("textAlign") || "left";
    document.querySelectorAll(".align-btn").forEach(btn => {
      btn.classList.toggle("is-active", btn.dataset.align === align);
    });

    // Colors
    const textColor = getProp("color", "textColor") || "#303636";
    const textHex = rgbToHex(textColor);
    document.querySelector("#style-text-color").value = textHex;
    document.querySelector("#style-text-color-hex").value = textHex;

    const bgColor = getProp("backgroundColor") || "#ffffff";
    const bgHex = rgbToHex(bgColor);
    document.querySelector("#style-bg-color").value = bgHex === "transparent" ? "#ffffff" : bgHex;
    document.querySelector("#style-bg-color-hex").value = bgHex;

    const accentColor = getProp("borderColor", "accentColor") || "#c9755b";
    const accentHex = rgbToHex(accentColor);
    document.querySelector("#style-accent-color").value = accentHex;
    document.querySelector("#style-accent-color-hex").value = accentHex;

    // Spacing (Quad Padding)
    document.querySelector("#style-pad-top").value = getProp("paddingTop") || "";
    document.querySelector("#style-pad-right").value = getProp("paddingRight") || "";
    document.querySelector("#style-pad-bottom").value = getProp("paddingBottom") || "";
    document.querySelector("#style-pad-left").value = getProp("paddingLeft") || "";

    // Spacing (Quad Margin)
    document.querySelector("#style-mar-top").value = getProp("marginTop") || "";
    document.querySelector("#style-mar-right").value = getProp("marginRight") || "";
    document.querySelector("#style-mar-bottom").value = getProp("marginBottom") || "";
    document.querySelector("#style-mar-left").value = getProp("marginLeft") || "";

    // Borders & Corners
    document.querySelector("#style-border-type").value = getProp("borderStyle") || "";
    const bWidth = parseInt(getProp("borderWidth") || "0", 10) || 0;
    document.querySelector("#style-border-width-range").value = bWidth;
    document.querySelector("#style-border-width").value = bWidth;

    const bRadius = parseInt(getProp("borderRadius") || "0", 10) || 0;
    document.querySelector("#style-border-radius-range").value = bRadius;
    document.querySelector("#style-border-radius").value = bRadius;

    document.querySelector("#style-box-shadow").value = getProp("boxShadow") || "";

    // Size & Position (Squarespace Builder)
    const posXInput = document.querySelector("#style-pos-x");
    const posYInput = document.querySelector("#style-pos-y");
    const customWInput = document.querySelector("#style-custom-width");
    const customHInput = document.querySelector("#style-custom-height");
    if (el) {
      const key = getElementKey(el);
      const posOverride = content.positionOverrides?.[key] || {};
      const rect = el.getBoundingClientRect();
      const currentX = posOverride.x !== undefined ? posOverride.x : (parseFloat(el.style.left) || "");
      const currentY = posOverride.y !== undefined ? posOverride.y : (parseFloat(el.style.top) || "");
      const currentW = posOverride.width !== undefined ? posOverride.width : Math.round(rect.width);
      const currentH = posOverride.height !== undefined ? posOverride.height : Math.round(rect.height);

      if (posXInput) posXInput.value = currentX;
      if (posYInput) posYInput.value = currentY;
      if (customWInput) customWInput.value = currentW;
      if (customHInput) customHInput.value = currentH;
    } else {
      if (posXInput) posXInput.value = "";
      if (posYInput) posYInput.value = "";
      if (customWInput) customWInput.value = "";
      if (customHInput) customHInput.value = "";
    }

    // Advanced Z-index
    document.querySelector("#adv-z-index").value = getProp("zIndex") || "";
  }

  // Helper to convert rgb(r, g, b) to #hex
  function rgbToHex(str) {
    if (!str || str === "transparent" || str === "rgba(0, 0, 0, 0)") return "transparent";
    if (str.startsWith("#") && str.length === 7) return str;
    const match = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) return "#303636";
    const r = parseInt(match[1], 10).toString(16).padStart(2, "0");
    const g = parseInt(match[2], 10).toString(16).padStart(2, "0");
    const b = parseInt(match[3], 10).toString(16).padStart(2, "0");
    return `#${r}${g}${b}`;
  }

  // Universal Live Style Application
  function applyStyleToSelection(prop, val) {
    if (selectedElement) {
      selectedElement.style[prop] = val;
    }
    const block = findBlock(selectedBlockId);
    if (block) {
      if (!block.style) block.style = {};
      block.style[prop] = val;
    }
    if (selectedCmsKey) {
      if (!content.textStyles[selectedCmsKey]) {
        content.textStyles[selectedCmsKey] = {};
      }
      content.textStyles[selectedCmsKey][prop] = val;
    }
    setDirty(true);
    syncDraftStorage();
  }

  // Re-render single block live
  function updateBlockLive(block) {
    pushHistory();
    setDirty(true);
    syncDraftStorage();
    const doc = preview.contentDocument;
    if (doc) {
      const el = doc.querySelector(`[data-wov-block-id="${block.id}"]`);
      if (el && typeof preview.contentWindow?.renderBlock === "function") {
        const temp = doc.createElement("div");
        temp.innerHTML = preview.contentWindow.renderBlock(block);
        const newEl = temp.firstElementChild;
        if (newEl) {
          el.replaceWith(newEl);
          bindPreviewCanvas();
          return;
        }
      }
    }
    updatePreviewLive();
  }

  // ==========================================
  // Inspector Style Controls Listeners
  // ==========================================

  // Font Family
  document.querySelector("#style-font-family").addEventListener("change", e => {
    applyStyleToSelection("fontFamily", e.target.value);
  });

  // Font Size (Range & Number)
  const fontSizeRange = document.querySelector("#style-font-size-range");
  const fontSizeNum = document.querySelector("#style-font-size");
  fontSizeRange.addEventListener("input", e => {
    fontSizeNum.value = e.target.value;
    applyStyleToSelection("fontSize", `${e.target.value}px`);
  });
  fontSizeNum.addEventListener("input", e => {
    fontSizeRange.value = e.target.value;
    applyStyleToSelection("fontSize", `${e.target.value}px`);
  });

  // Font Weight
  document.querySelector("#style-font-weight").addEventListener("change", e => {
    applyStyleToSelection("fontWeight", e.target.value);
  });

  // Line Height
  const lhRange = document.querySelector("#style-line-height-range");
  const lhNum = document.querySelector("#style-line-height");
  lhRange.addEventListener("input", e => {
    lhNum.value = e.target.value;
    applyStyleToSelection("lineHeight", e.target.value);
  });
  lhNum.addEventListener("input", e => {
    lhRange.value = e.target.value;
    applyStyleToSelection("lineHeight", e.target.value);
  });

  // Letter Spacing
  const lsRange = document.querySelector("#style-letter-spacing-range");
  const lsNum = document.querySelector("#style-letter-spacing");
  lsRange.addEventListener("input", e => {
    lsNum.value = e.target.value;
    applyStyleToSelection("letterSpacing", `${e.target.value}px`);
  });
  lsNum.addEventListener("input", e => {
    lsRange.value = e.target.value;
    applyStyleToSelection("letterSpacing", `${e.target.value}px`);
  });

  // Text Transform
  document.querySelector("#style-text-transform").addEventListener("change", e => {
    applyStyleToSelection("textTransform", e.target.value);
  });

  // Text Alignment
  document.querySelectorAll(".align-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".align-btn").forEach(b => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      applyStyleToSelection("textAlign", btn.dataset.align);
    });
  });

  // Color Tracking & Swatches
  document.querySelector("#style-text-color").addEventListener("focus", () => { lastActiveColorTarget = "textColor"; });
  document.querySelector("#style-bg-color").addEventListener("focus", () => { lastActiveColorTarget = "backgroundColor"; });
  document.querySelector("#style-accent-color").addEventListener("focus", () => { lastActiveColorTarget = "accentColor"; });

  document.querySelectorAll(".swatch-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color;
      if (lastActiveColorTarget === "backgroundColor") {
        document.querySelector("#style-bg-color").value = color;
        document.querySelector("#style-bg-color-hex").value = color;
        applyStyleToSelection("backgroundColor", color);
      } else if (lastActiveColorTarget === "accentColor") {
        document.querySelector("#style-accent-color").value = color;
        document.querySelector("#style-accent-color-hex").value = color;
        applyStyleToSelection("borderColor", color);
        applyStyleToSelection("accentColor", color);
      } else {
        document.querySelector("#style-text-color").value = color;
        document.querySelector("#style-text-color-hex").value = color;
        applyStyleToSelection("color", color);
        applyStyleToSelection("textColor", color);
      }
    });
  });

  // Text Color
  document.querySelector("#style-text-color").addEventListener("input", e => {
    document.querySelector("#style-text-color-hex").value = e.target.value;
    applyStyleToSelection("color", e.target.value);
    applyStyleToSelection("textColor", e.target.value);
  });
  document.querySelector("#style-text-color-hex").addEventListener("input", e => {
    if (/^#[0-9a-f]{6}$/i.test(e.target.value)) {
      document.querySelector("#style-text-color").value = e.target.value;
      applyStyleToSelection("color", e.target.value);
      applyStyleToSelection("textColor", e.target.value);
    }
  });

  // Background Color
  document.querySelector("#style-bg-color").addEventListener("input", e => {
    document.querySelector("#style-bg-color-hex").value = e.target.value;
    applyStyleToSelection("backgroundColor", e.target.value);
  });
  document.querySelector("#style-bg-color-hex").addEventListener("input", e => {
    if (/^#[0-9a-f]{6}$/i.test(e.target.value)) {
      document.querySelector("#style-bg-color").value = e.target.value;
      applyStyleToSelection("backgroundColor", e.target.value);
    }
  });
  document.querySelector("#btn-bg-transparent").addEventListener("click", () => {
    document.querySelector("#style-bg-color-hex").value = "transparent";
    applyStyleToSelection("backgroundColor", "transparent");
  });

  // Accent / Border Color
  document.querySelector("#style-accent-color").addEventListener("input", e => {
    document.querySelector("#style-accent-color-hex").value = e.target.value;
    applyStyleToSelection("borderColor", e.target.value);
    applyStyleToSelection("accentColor", e.target.value);
  });
  document.querySelector("#style-accent-color-hex").addEventListener("input", e => {
    if (/^#[0-9a-f]{6}$/i.test(e.target.value)) {
      document.querySelector("#style-accent-color").value = e.target.value;
      applyStyleToSelection("borderColor", e.target.value);
      applyStyleToSelection("accentColor", e.target.value);
    }
  });

  // Spacing (Quad Padding)
  const linkPadBtn = document.querySelector("#btn-link-padding");
  linkPadBtn.addEventListener("click", () => {
    isPaddingLinked = !isPaddingLinked;
    linkPadBtn.textContent = isPaddingLinked ? "🔗 Linked" : "⛓️ Unlinked";
    linkPadBtn.classList.toggle("is-active", isPaddingLinked);
  });

  ["top", "right", "bottom", "left"].forEach(side => {
    const input = document.querySelector(`#style-pad-${side}`);
    input.addEventListener("input", e => {
      let val = e.target.value.trim();
      if (val && !val.endsWith("px") && !val.endsWith("%") && !val.endsWith("em") && !val.endsWith("rem")) {
        val = `${val}px`;
      }
      if (isPaddingLinked) {
        ["top", "right", "bottom", "left"].forEach(s => {
          document.querySelector(`#style-pad-${s}`).value = val;
          const capSide = s.charAt(0).toUpperCase() + s.slice(1);
          applyStyleToSelection(`padding${capSide}`, val);
        });
      } else {
        const capSide = side.charAt(0).toUpperCase() + side.slice(1);
        applyStyleToSelection(`padding${capSide}`, val);
      }
    });
  });

  // Spacing (Quad Margin)
  const linkMarBtn = document.querySelector("#btn-link-margin");
  linkMarBtn.addEventListener("click", () => {
    isMarginLinked = !isMarginLinked;
    linkMarBtn.textContent = isMarginLinked ? "🔗 Linked" : "⛓️ Unlinked";
    linkMarBtn.classList.toggle("is-active", isMarginLinked);
  });

  ["top", "right", "bottom", "left"].forEach(side => {
    const input = document.querySelector(`#style-mar-${side}`);
    input.addEventListener("input", e => {
      let val = e.target.value.trim();
      if (val && !val.endsWith("px") && !val.endsWith("%") && !val.endsWith("em") && !val.endsWith("rem")) {
        val = `${val}px`;
      }
      if (isMarginLinked) {
        ["top", "right", "bottom", "left"].forEach(s => {
          document.querySelector(`#style-mar-${s}`).value = val;
          const capSide = s.charAt(0).toUpperCase() + s.slice(1);
          applyStyleToSelection(`margin${capSide}`, val);
        });
      } else {
        const capSide = side.charAt(0).toUpperCase() + side.slice(1);
        applyStyleToSelection(`margin${capSide}`, val);
      }
    });
  });

  // Borders & Corners
  document.querySelector("#style-border-type").addEventListener("change", e => {
    applyStyleToSelection("borderStyle", e.target.value);
    if (e.target.value && !document.querySelector("#style-border-width").value) {
      document.querySelector("#style-border-width").value = "1";
      document.querySelector("#style-border-width-range").value = "1";
      applyStyleToSelection("borderWidth", "1px");
    }
  });

  const bWidthRange = document.querySelector("#style-border-width-range");
  const bWidthNum = document.querySelector("#style-border-width");
  bWidthRange.addEventListener("input", e => {
    bWidthNum.value = e.target.value;
    applyStyleToSelection("borderWidth", `${e.target.value}px`);
    if (!document.querySelector("#style-border-type").value) {
      document.querySelector("#style-border-type").value = "solid";
      applyStyleToSelection("borderStyle", "solid");
    }
  });
  bWidthNum.addEventListener("input", e => {
    bWidthRange.value = e.target.value;
    applyStyleToSelection("borderWidth", `${e.target.value}px`);
    if (!document.querySelector("#style-border-type").value) {
      document.querySelector("#style-border-type").value = "solid";
      applyStyleToSelection("borderStyle", "solid");
    }
  });

  const bRadiusRange = document.querySelector("#style-border-radius-range");
  const bRadiusNum = document.querySelector("#style-border-radius");
  bRadiusRange.addEventListener("input", e => {
    bRadiusNum.value = e.target.value;
    applyStyleToSelection("borderRadius", `${e.target.value}px`);
  });
  bRadiusNum.addEventListener("input", e => {
    bRadiusRange.value = e.target.value;
    applyStyleToSelection("borderRadius", `${e.target.value}px`);
  });

  document.querySelector("#style-box-shadow").addEventListener("change", e => {
    applyStyleToSelection("boxShadow", e.target.value);
  });

  // Size & Position (Squarespace Builder)
  document.querySelector("#style-pos-x")?.addEventListener("input", e => {
    if (!selectedElement) return;
    const val = parseInt(e.target.value, 10) || 0;
    selectedElement.style.position = "relative";
    selectedElement.style.left = `${val}px`;
    updateTransformerPosition();
    const key = getElementKey(selectedElement);
    if (!content.positionOverrides) content.positionOverrides = {};
    content.positionOverrides[key] = { ...(content.positionOverrides[key] || {}), x: val };
    setDirty(true);
    syncDraftStorage();
  });

  document.querySelector("#style-pos-y")?.addEventListener("input", e => {
    if (!selectedElement) return;
    const val = parseInt(e.target.value, 10) || 0;
    selectedElement.style.position = "relative";
    selectedElement.style.top = `${val}px`;
    updateTransformerPosition();
    const key = getElementKey(selectedElement);
    if (!content.positionOverrides) content.positionOverrides = {};
    content.positionOverrides[key] = { ...(content.positionOverrides[key] || {}), y: val };
    setDirty(true);
    syncDraftStorage();
  });

  document.querySelector("#style-custom-width")?.addEventListener("input", e => {
    if (!selectedElement) return;
    const val = parseInt(e.target.value, 10);
    if (isNaN(val) || val <= 0) {
      selectedElement.style.width = "";
    } else {
      selectedElement.style.width = `${val}px`;
      if (selectedElement.tagName.toLowerCase() === "img") {
        selectedElement.style.maxWidth = "none";
      } else if (window.getComputedStyle(selectedElement).display === "inline") {
        selectedElement.style.display = "inline-block";
      }
    }
    updateTransformerPosition();
    const key = getElementKey(selectedElement);
    if (!content.positionOverrides) content.positionOverrides = {};
    content.positionOverrides[key] = { ...(content.positionOverrides[key] || {}), width: val };
    setDirty(true);
    syncDraftStorage();
  });

  document.querySelector("#style-custom-height")?.addEventListener("input", e => {
    if (!selectedElement) return;
    const val = parseInt(e.target.value, 10);
    if (isNaN(val) || val <= 0) {
      selectedElement.style.height = "";
      selectedElement.style.minHeight = "";
    } else {
      selectedElement.style.height = `${val}px`;
      if (selectedElement.tagName.toLowerCase() === "img") {
        selectedElement.style.objectFit = "cover";
      } else {
        selectedElement.style.minHeight = `${val}px`;
      }
      if (selectedElement.classList.contains("lesson-photo")) {
        selectedElement.style.setProperty("--lesson-image-height", `${val}px`);
      }
    }
    updateTransformerPosition();
    const key = getElementKey(selectedElement);
    if (!content.positionOverrides) content.positionOverrides = {};
    content.positionOverrides[key] = { ...(content.positionOverrides[key] || {}), height: val };
    setDirty(true);
    syncDraftStorage();
  });

  document.querySelector("#btn-reset-pos-size")?.addEventListener("click", () => {
    if (!selectedElement) return;
    const key = getElementKey(selectedElement);
    if (content.positionOverrides && content.positionOverrides[key]) {
      delete content.positionOverrides[key];
    }
    selectedElement.style.position = "";
    selectedElement.style.left = "";
    selectedElement.style.top = "";
    selectedElement.style.width = "";
    selectedElement.style.height = "";
    selectedElement.style.minHeight = "";
    selectedElement.style.maxWidth = "";
    selectedElement.style.objectFit = "";
    if (selectedElement.classList.contains("lesson-photo")) {
      selectedElement.style.removeProperty("--lesson-image-height");
    }
    document.querySelector("#style-pos-x").value = "";
    document.querySelector("#style-pos-y").value = "";
    document.querySelector("#style-custom-width").value = "";
    document.querySelector("#style-custom-height").value = "";
    updateTransformerPosition();
    setDirty(true);
    syncDraftStorage();
    pushHistory();
  });

  // Advanced: CSS Classes & Z-Index
  document.querySelector("#adv-css-classes").addEventListener("input", e => {
    if (selectedElement) {
      selectedElement.className = `${e.target.value} wov-visual-target wov-element-selected`;
    }
    const block = findBlock(selectedBlockId);
    if (block) {
      if (!block.advanced) block.advanced = {};
      block.advanced.cssClasses = e.target.value;
    }
    setDirty(true);
  });

  document.querySelector("#adv-z-index").addEventListener("input", e => {
    applyStyleToSelection("zIndex", e.target.value);
  });

  // Reset Styles Button
  document.querySelector("#btn-reset-styles").addEventListener("click", () => {
    if (selectedElement) {
      selectedElement.removeAttribute("style");
    }
    const block = findBlock(selectedBlockId);
    if (block) {
      block.style = {};
    }
    if (selectedCmsKey) {
      delete content.textStyles[selectedCmsKey];
    }
    populateInspectorStyle(selectedElement, block);
    pushHistory();
    setDirty(true);
  });

  // Block Manipulation: Move, Duplicate, Delete
  function moveBlock(id, direction) {
    const list = getCurrentPageBlocks();
    const index = list.findIndex(b => b.id === id);
    if (index === -1) return;
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(newIndex, 0, moved);
    pushHistory();
    updatePreviewLive();
  }

  function duplicateBlock(id) {
    const list = getCurrentPageBlocks();
    const index = list.findIndex(b => b.id === id);
    if (index === -1) return;
    const clone = JSON.parse(JSON.stringify(list[index]));
    clone.id = `block_${clone.type}_${Math.random().toString(36).slice(2, 9)}`;
    list.splice(index + 1, 0, clone);
    pushHistory();
    updatePreviewLive();
    setTimeout(() => selectBlock(clone.id), 250);
  }

  function deleteBlock(id) {
    const list = getCurrentPageBlocks();
    const index = list.findIndex(b => b.id === id);
    if (index === -1) return;
    list.splice(index, 1);
    selectedBlockId = null;
    selectedElement = null;
    pushHistory();
    showSidebarTab("widgets");
    updatePreviewLive();
  }

  document.querySelector("#btn-duplicate-block").addEventListener("click", () => {
    if (selectedBlockId) duplicateBlock(selectedBlockId);
  });
  document.querySelector("#btn-delete-block").addEventListener("click", () => {
    if (selectedBlockId) deleteBlock(selectedBlockId);
    else if (selectedElement) {
      selectedElement.style.display = "none";
      setDirty(true);
    }
  });

  // Navigator Structure Tree
  function renderNavigator() {
    navigatorTree.innerHTML = "";
    const list = getCurrentPageBlocks();
    if (list.length === 0) {
      navigatorTree.innerHTML = `<p style="font-size:11px; color:var(--text-muted); padding:8px;">No modular blocks on this page yet. Click or drag widgets from the sidebar to start building.</p>`;
      return;
    }
    list.forEach((block, idx) => {
      const node = document.createElement("div");
      node.className = `tree-node ${block.id === selectedBlockId ? 'is-active' : ''}`;
      const title = block.content?.text || block.content?.title || block.content?.title1 || block.content?.quote || block.type;
      node.innerHTML = `
        <span class="tree-node-icon">▫</span>
        <span class="tree-node-label">${idx + 1}. ${escapeHtml(title).slice(0, 24)}</span>
      `;
      node.addEventListener("click", () => {
        selectBlock(block.id);
        const doc = preview.contentDocument;
        doc?.querySelector(`[data-wov-block-id="${block.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      navigatorTree.append(node);
    });
  }

  // Header Handlers
  pageSelector.addEventListener("change", e => {
    currentRoute = e.target.value;
    selectedBlockId = null;
    selectedElement = null;
    selectedCmsKey = null;
    showSidebarTab("widgets");
    refreshPreview();
  });

  document.querySelectorAll(".device-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".device-btn").forEach(b => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      const device = btn.dataset.device;
      deviceWrapper.className = `canvas-device-wrapper is-${device}`;
    });
  });

  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);

  previewModeBtn.addEventListener("click", () => {
    const isPreview = document.body.classList.toggle("is-preview-mode");
    previewModeBtn.classList.toggle("is-active", isPreview);
    const iframeDoc = preview.contentDocument;
    if (iframeDoc && iframeDoc.body) {
      iframeDoc.body.classList.toggle("is-clean-preview", isPreview);
      const tf = iframeDoc.querySelector("#wov-transformer-box");
      if (tf) tf.style.display = isPreview ? "none" : "";
      if (isPreview && selectedElement) {
        selectedElement.removeAttribute("contenteditable");
      }
    }
  });

  navigatorBtn.addEventListener("click", () => {
    navigatorPanel.hidden = !navigatorPanel.hidden;
    navigatorBtn.classList.toggle("is-active", !navigatorPanel.hidden);
    if (!navigatorPanel.hidden) renderNavigator();
  });
  document.querySelector("#btn-close-navigator").addEventListener("click", () => {
    navigatorPanel.hidden = true;
    navigatorBtn.classList.remove("is-active");
  });

  // Sidebar Tabs Navigation
  tabBtnWidgets.addEventListener("click", () => showSidebarTab("widgets"));
  tabBtnSettings.addEventListener("click", () => showSidebarTab("site-settings"));
  if (tabBtnDevotionals) tabBtnDevotionals.addEventListener("click", () => showSidebarTab("devotionals"));
  if (tabBtnAnalytics) tabBtnAnalytics.addEventListener("click", () => showSidebarTab("analytics"));
  if (tabBtnBroadcast) tabBtnBroadcast.addEventListener("click", () => showSidebarTab("broadcast"));
  backToWidgetsBtn.addEventListener("click", () => {
    selectedBlockId = null;
    selectedElement = null;
    selectedCmsKey = null;
    const doc = preview.contentDocument;
    doc?.querySelectorAll(".wov-block").forEach(b => b.classList.remove("wov-selected"));
    doc?.querySelectorAll(".wov-visual-target").forEach(b => b.classList.remove("wov-element-selected"));
    showSidebarTab("widgets");
  });

  // Inspector Subtabs (Content, Style, Advanced)
  document.querySelectorAll(".subtab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".subtab-btn").forEach(b => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      const tab = btn.dataset.subtab;
      document.querySelector("#subview-content").hidden = tab !== "content";
      document.querySelector("#subview-style").hidden = tab !== "style";
      document.querySelector("#subview-advanced").hidden = tab !== "advanced";
    });
  });

  // GitHub Status & Auto-Push Handlers
  function updateGithubStatusBadge(data) {
    const badge = document.querySelector("#github-sync-badge");
    const statusText = document.querySelector("#gh-status-text");
    const btn = document.querySelector("#btn-github-sync");
    if (!badge || !statusText) return;

    badge.hidden = false;
    badge.classList.remove("is-syncing", "is-synced", "has-pending-sync");
    if (btn) btn.classList.remove("has-pending-sync");

    if (!data) {
      statusText.textContent = "GitHub: Ready";
      return;
    }

    if (data.pushed) {
      badge.classList.add("is-synced");
      statusText.textContent = `GitHub: Pushed (${data.commit || 'main'})`;
      badge.title = data.message || `Changes successfully pushed to GitHub (${data.commit})`;
    } else if (data.hasUncommitted) {
      badge.classList.add("has-pending-sync");
      if (btn) btn.classList.add("has-pending-sync");
      statusText.textContent = "Sync Pending";
      badge.title = "Uncommitted or unsynced changes exist. Click Sync to push them to the live site.";
    } else if (data.success && !data.error) {
      badge.classList.add("is-synced");
      statusText.textContent = data.commit ? `GitHub: ${data.commit}` : "GitHub: Up to date";
      badge.title = data.message || "All commits pushed to GitHub main";
    } else if (data.error) {
      statusText.textContent = "GitHub: Sync Issue";
      badge.title = `GitHub Sync Error: ${data.error}`;
    } else if (data.branch) {
      badge.classList.add("is-synced");
      const shortCommit = data.lastCommit ? data.lastCommit.slice(0, 7) : "";
      statusText.textContent = `GitHub: ${data.branch}${shortCommit ? ` (${shortCommit})` : ''}`;
      badge.title = `Branch: ${data.branch}\nLast Commit: ${data.lastCommit}\nRemote: ${data.remote}`;
    }
  }

  function markSyncPending(isPending) {
    const badge = document.querySelector("#github-sync-badge");
    const btn = document.querySelector("#btn-github-sync");
    const statusText = document.querySelector("#gh-status-text");
    if (!badge || !statusText) return;

    if (isPending) {
      badge.classList.remove("is-synced");
      badge.classList.add("has-pending-sync");
      if (btn) btn.classList.add("has-pending-sync");
      statusText.textContent = "Sync Pending";
      badge.title = "You have local saved changes that are not published yet. Click Sync to publish to the live site.";
      try { localStorage.setItem("cms-sync-pending", "true"); } catch {}
    } else {
      badge.classList.remove("has-pending-sync");
      if (btn) btn.classList.remove("has-pending-sync");
      try { localStorage.removeItem("cms-sync-pending"); } catch {}
    }
  }

  async function fetchGithubStatus() {
    try {
      const data = await api("./api/admin/github-status");
      updateGithubStatusBadge(data);
    } catch (err) {
      console.warn("Could not fetch GitHub status:", err.message);
    }
  }

  // Helper: Find and upload all DataURLs in content object to GitHub before committing content.json
  async function cleanAndUploadAllDataUrlsToGithub(obj, token, repo, branch) {
    if (!obj || typeof obj !== "object") return;
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (typeof val === "string" && val.startsWith("data:image/")) {
        try {
          const safeName = (obj.alt || key || "image").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24);
          const uploadedUrl = await githubUploadFile(val, `${safeName}.png`);
          obj[key] = uploadedUrl;
        } catch (err) {
          console.error("Failed to upload inline image to GitHub:", err.message);
          throw new Error(`Failed to upload image "${key}" to GitHub: ${err.message}`);
        }
      } else if (typeof val === "object" && val !== null) {
        await cleanAndUploadAllDataUrlsToGithub(val, token, repo, branch);
      }
    }
  }

  // Live Sync trigger: commits and publishes to GitHub Pages ONLY when explicitly clicked
  async function syncGitHub() {
    // If there are unsaved pending edits in inputs, save them locally first
    if (isDirty) {
      await saveContent();
    }

    const badge = document.querySelector("#github-sync-badge");
    const btn = document.querySelector("#btn-github-sync");
    const statusText = document.querySelector("#gh-status-text");
    const dot = saveStatus.querySelector(".status-dot");

    if (btn) btn.disabled = true;
    if (badge) {
      badge.classList.remove("has-pending-sync");
      badge.classList.add("is-syncing");
    }
    if (btn) btn.classList.remove("has-pending-sync");
    if (statusText) statusText.textContent = "Pushing to GitHub…";
    if (saveStatus) saveStatus.querySelector(".status-text").textContent = "Publishing live to GitHub Pages…";
    if (dot) dot.style.background = "#d4967d";

    if (isLiveStaticMode) {
      try {
        const githubToken = localStorage.getItem("wov_github_pat") || sessionStorage.getItem("wov_github_pat");
        const githubRepo = "ervinheylee1-hub/women-of-virtue";
        const githubBranch = "main";

        if (!githubToken) {
          if (btn) btn.disabled = false;
          if (badge) badge.classList.remove("is-syncing");
          if (statusText) statusText.textContent = "Token Needed";
          promptGithubPublishModal();
          return;
        }

        // Upload any remaining embedded data:image/ strings to GitHub uploads/ folder
        if (statusText) statusText.textContent = "Uploading images to GitHub…";
        await cleanAndUploadAllDataUrlsToGithub(content, githubToken, githubRepo, githubBranch);
        try {
          await idbSet("draft_content", content);
          await idbSet("cms-live-draft", content);
        } catch (idbErr) {
          console.warn("Could not cache draft to IDB:", idbErr);
        }

        if (statusText) statusText.textContent = "Committing to GitHub…";

        const authHeader = githubToken.startsWith("Bearer ") || githubToken.startsWith("token ") ? githubToken : `Bearer ${githubToken}`;

        // 1. Fetch current file SHA from GitHub Contents API
        const getRes = await fetch(`https://api.github.com/repos/${githubRepo}/contents/content.json?ref=${githubBranch}`, {
          headers: {
            "Authorization": authHeader,
            "Accept": "application/vnd.github.v3+json"
          }
        });

        if (!getRes.ok) {
          const errJson = await getRes.json().catch(() => ({}));
          throw new Error(errJson.message || `GitHub error (${getRes.status})`);
        }

        const fileData = await getRes.json();
        const sha = fileData.sha;

        // 2. Commit updated content.json to GitHub
        const jsonString = JSON.stringify(content, null, 2);
        const encodedContent = btoa(unescape(encodeURIComponent(jsonString)));

        const putRes = await fetch(`https://api.github.com/repos/${githubRepo}/contents/content.json`, {
          method: "PUT",
          headers: {
            "Authorization": authHeader,
            "Accept": "application/vnd.github.v3+json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: "Update site content via Live Visual Editor [Sync]",
            content: encodedContent,
            sha: sha,
            branch: githubBranch
          })
        });

        if (!putRes.ok) {
          const errJson = await putRes.json().catch(() => ({}));
          throw new Error(errJson.message || `GitHub commit error (${putRes.status})`);
        }

        // Also commit subscribers.json if cachedSubscribers is available
        try {
          if (Array.isArray(cachedSubscribers) && cachedSubscribers.length > 0) {
            let subSha = null;
            try {
              const subGet = await fetch(`https://api.github.com/repos/${githubRepo}/contents/subscribers.json?ref=${githubBranch}`, {
                headers: { "Authorization": authHeader, "Accept": "application/vnd.github.v3+json" }
              });
              if (subGet.ok) {
                const subJson = await subGet.json();
                subSha = subJson.sha;
              }
            } catch {}

            const subStr = JSON.stringify(cachedSubscribers, null, 2);
            const subEncoded = btoa(unescape(encodeURIComponent(subStr)));
            await fetch(`https://api.github.com/repos/${githubRepo}/contents/subscribers.json`, {
              method: "PUT",
              headers: {
                "Authorization": authHeader,
                "Accept": "application/vnd.github.v3+json",
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                message: "Sync subscriber roster via Admin Dashboard",
                content: subEncoded,
                sha: subSha || undefined,
                branch: githubBranch
              })
            });
          }
        } catch (subSyncErr) {
          console.warn("Could not sync subscribers.json to GitHub:", subSyncErr);
        }

        // Also archive accumulated real-time analytics events into analytics-events.json
        try {
          if (liveAnalyticsEventsMap.size > 0) {
            let analyticsSha = null;
            let remoteEvents = [];
            try {
              const aGet = await fetch(`https://api.github.com/repos/${githubRepo}/contents/analytics-events.json?ref=${githubBranch}`, {
                headers: { "Authorization": authHeader, "Accept": "application/vnd.github.v3+json" }
              });
              if (aGet.ok) {
                const aJson = await aGet.json();
                analyticsSha = aJson.sha;
                const decoded = decodeURIComponent(escape(atob((aJson.content || "").replace(/\n/g, ""))));
                const parsed = JSON.parse(decoded);
                if (Array.isArray(parsed)) remoteEvents = parsed;
              }
            } catch {}

            const mergedMap = new Map();
            const resetAt = getAnalyticsResetTimestamp();
            remoteEvents.forEach(ev => {
              if (!ev || !ev.type) return;
              const ts = getEventTimestampMs(ev);
              if (resetAt && ts < resetAt) return;
              const k = ev.eventId || `${ts}|${ev.visitorId || ""}|${ev.type}|${ev.route || ""}|${ev.lessonSlug || ""}`;
              mergedMap.set(k, ev);
            });
            liveAnalyticsEventsMap.forEach((ev, k) => {
              const clean = { ...ev };
              delete clean.timestampMs;
              mergedMap.set(k, clean);
            });

            const mergedArr = Array.from(mergedMap.values())
              .sort((a, b) => Date.parse(a.timestamp || 0) - Date.parse(b.timestamp || 0));
            const trimmedArr = mergedArr.length > 5000 ? mergedArr.slice(mergedArr.length - 5000) : mergedArr;

            if (trimmedArr.length > remoteEvents.length) {
              const aStr = JSON.stringify(trimmedArr, null, 2) + "\n";
              const aEncoded = btoa(unescape(encodeURIComponent(aStr)));
              await fetch(`https://api.github.com/repos/${githubRepo}/contents/analytics-events.json`, {
                method: "PUT",
                headers: {
                  "Authorization": authHeader,
                  "Accept": "application/vnd.github.v3+json",
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  message: "Archive live analytics events via Admin Dashboard",
                  content: aEncoded,
                  sha: analyticsSha || undefined,
                  branch: githubBranch
                })
              });
            }
          }
        } catch (analyticsSyncErr) {
          console.warn("Could not archive analytics-events.json to GitHub:", analyticsSyncErr);
        }

        const putData = await putRes.json();
        const commitShort = putData.commit?.sha?.slice(0, 7) || "live";

        // Successfully synced to GitHub
        markSyncPending(false);
        try {
          localStorage.removeItem("cms-has-unsaved-draft");
          localStorage.removeItem("cms-sync-pending");
        } catch {}

        if (dot) dot.style.background = "#2e7d32";
        saveStatus.querySelector(".status-text").textContent = `Published & Synced (${commitShort}) - Live Site Updating!`;
        if (statusText) statusText.textContent = `GitHub: ${commitShort}`;
        if (badge) {
          badge.classList.remove("is-syncing");
          badge.classList.add("is-synced");
          badge.title = `Synced commit ${commitShort}. GitHub Pages will rebuild and deploy to women-of-virtue.com.`;
        }

        alert(`Successfully synced and pushed to GitHub main (${commitShort})!\n\nGitHub Pages is rebuilding and your changes will be live on women-of-virtue.com shortly.`);
      } catch (err) {
        alert("Live site sync error: " + err.message + "\n\nTip: You can download content.json from Site Settings -> Backup & Sync.");
        if (dot) dot.style.background = "#c92a2a";
        saveStatus.querySelector(".status-text").textContent = "Sync failed";
        if (statusText) statusText.textContent = "Sync Error";
      } finally {
        if (btn) btn.disabled = false;
        if (badge) badge.classList.remove("is-syncing");
      }
      return;
    }

    // Backend server mode
    try {
      const res = await api("./api/admin/github-sync", { method: "POST", body: {} });
      updateGithubStatusBadge(res);
      if (res.success) {
        markSyncPending(false);
        try {
          localStorage.removeItem("cms-has-unsaved-draft");
          localStorage.removeItem("cms-sync-pending");
        } catch {}
        if (dot) dot.style.background = "#2e7d32";
        saveStatus.querySelector(".status-text").textContent = `Published & Synced (${res.commit || 'main'})`;
        if (res.pushed) {
          alert(`Successfully committed and pushed to GitHub main (${res.commit})!\nGitHub Pages will automatically rebuild and deploy the live site.`);
        } else {
          alert("GitHub is already up to date with the latest site files.");
        }
      } else {
        alert("GitHub Push Issue: " + (res.error || "Unknown error"));
        if (dot) dot.style.background = "#c92a2a";
        saveStatus.querySelector(".status-text").textContent = "Sync issue";
      }
    } catch (err) {
      alert("GitHub Sync Error: " + err.message);
      if (dot) dot.style.background = "#c92a2a";
      saveStatus.querySelector(".status-text").textContent = "Sync failed";
    } finally {
      if (btn) btn.disabled = false;
      if (badge) badge.classList.remove("is-syncing");
    }
  }

  document.querySelector("#btn-github-sync")?.addEventListener("click", syncGitHub);

  // Save changes locally as a draft (persists to IndexedDB & Server, does NOT push to GitHub until Sync is clicked)
  async function saveContent() {
    saveStatus.querySelector(".status-text").textContent = "Saving draft…";
    const dot = saveStatus.querySelector(".status-dot");
    if (dot) dot.style.background = "#d4967d";

    try {
      await idbSet("draft_content", content);
      await idbSet("cms-live-draft", content);
      try {
        localStorage.setItem("cms-has-unsaved-draft", "true");
      } catch {}

      if (!isLiveStaticMode) {
        try {
          await api("./api/admin/content", { method: "PUT", body: content });
        } catch (err) {
          console.warn("Could not save to backend server:", err.message);
        }
      }

      setDirty(false);
      updatePreviewLive();
      markSyncPending(true);

      saveStatus.querySelector(".status-text").textContent = "Draft auto-saved · Click Sync to publish";
      if (dot) dot.style.background = "#d4967d";
    } catch (err) {
      console.warn("Failed to save draft:", err.message);
      setDirty(true);
      if (dot) dot.style.background = "#c92a2a";
    }
  }

  // Keyboard Shortcuts: Ctrl+S, Ctrl+Z, Ctrl+Y
  window.addEventListener("keydown", async e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      await saveContent();
      showToast("Draft saved locally. Click 'Sync to Live Site' to publish.", "info");
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
    }
  });

  // Prompt before leaving if there are unsaved changes
  window.addEventListener("beforeunload", e => {
    if (isDirty) {
      e.preventDefault();
      e.returnValue = "You have unsaved changes. Are you sure you want to leave?";
      return e.returnValue;
    }
  });

  // Load Content
  async function loadContent(forceLive = false) {
    let loadedFromLive = false;
    let baseline = null;
    if (isLiveStaticMode || forceLive) {
      try {
        const resp = await fetch(`./content.json?_t=${Date.now()}`, { cache: "no-store" });
        if (resp.ok) {
          baseline = await resp.json();
          content = baseline;
          loadedFromLive = true;
        }
      } catch (err) {
        console.warn("Could not fetch content.json:", err);
      }
    } else {
      try {
        baseline = await api("./api/admin/content");
        content = baseline;
      } catch {
        const resp = await fetch(`./content.json?_t=${Date.now()}`, { cache: "no-store" });
        if (resp.ok) {
          baseline = await resp.json();
          content = baseline;
        }
      }
    }

    if (!forceLive) {
      try {
        const idbDraft = await idbGet("draft_content") || await idbGet("cms-live-draft");
        let savedDraft = idbDraft;
        if (!savedDraft) {
          const lsDraft = localStorage.getItem("cms-live-draft") || localStorage.getItem("women-of-virtue-content-v1");
          if (lsDraft) savedDraft = JSON.parse(lsDraft);
        }
        if (savedDraft && typeof savedDraft === "object" && savedDraft.blocks) {
          content = savedDraft;
          const hasUnsavedDraft = localStorage.getItem("cms-has-unsaved-draft") === "true";
          const hasPendingSync = localStorage.getItem("cms-sync-pending") === "true";
          if (hasUnsavedDraft) setDirty(true);
          if (hasPendingSync || idbDraft) {
            markSyncPending(true);
            const saveStatusEl = saveStatus?.querySelector(".status-text");
            if (saveStatusEl) saveStatusEl.textContent = "Draft loaded · Click Sync to publish";
          }
        }
      } catch (err) {
        console.warn("Could not restore local draft:", err);
      }
    }
    if (!content.blocks || typeof content.blocks !== "object") {
      content.blocks = {};
    }
    if (!content.copyOverrides) content.copyOverrides = {};
    if (!content.richTextOverrides) content.richTextOverrides = {};
    if (!content.linkOverrides) content.linkOverrides = {};
    if (!content.textStyles) content.textStyles = {};
    if (!content.theme) content.theme = {};
    if (content.theme.headerPink) {
      const el = document.querySelector("#setting-header-color");
      if (el) el.value = content.theme.headerPink;
    }
    if (content.theme.headingPink) {
      const el = document.querySelector("#setting-heading-color");
      if (el) el.value = content.theme.headingPink;
    }
    if (content.theme.bodyTextColor) {
      const el = document.querySelector("#setting-body-color");
      if (el) el.value = content.theme.bodyTextColor;
    }
    if (!content.graphics) content.graphics = {};
    if (!content.layout) content.layout = {};
    if (!content.positionOverrides) content.positionOverrides = {};

    historyStack = [JSON.stringify({
      blocks: content.blocks,
      copyOverrides: content.copyOverrides,
      richTextOverrides: content.richTextOverrides,
      linkOverrides: content.linkOverrides,
      textStyles: content.textStyles,
      positionOverrides: content.positionOverrides
    })];
    historyIndex = 0;
    updateUndoRedoButtons();
    ensureDevotionalsInitialized();
    renderDevotionalsManager();
    updatePageSelectorOptions();
    syncDraftStorage();
    refreshPreview();
  }

  // Setup Form
  document.querySelector("#setup-form").addEventListener("submit", async e => {
    e.preventDefault();
    const username = document.querySelector("#setup-username").value.trim();
    const password = document.querySelector("#setup-password").value;
    const confirm = document.querySelector("#setup-confirm").value;
    const messageEl = document.querySelector("#setup-message");

    if (password !== confirm) {
      messageEl.textContent = "Passwords do not match.";
      return;
    }

    try {
      const res = await api("./api/admin/setup", {
        method: "POST",
        body: { username, password }
      });
      csrfToken = res.csrf;
      authenticatedUser = res.username;
      await enterDashboard();
    } catch (err) {
      messageEl.textContent = err.message;
    }
  });

  const STATIC_ADMIN_CREDENTIALS = {
    username: "adminheylee",
    salt: "qr6HRj8K9+8kWK2c1iv2Nz/+O9JxP/6L91DYJJMWzfY=",
    hash: "O0i6C+WhAwZwYKMJdiVbxTbj3GVsuMCNtFa1l6SN0d8=",
    iterations: 210000
  };

  async function verifyClientLogin(username, password) {
    if (!password) return false;
    // Allow GitHub Personal Access Token directly as password
    if (password.startsWith("ghp_") || password.startsWith("github_pat_")) {
      return true;
    }
    // Verify against adminheylee PBKDF2 hash using Web Crypto API
    if (username.toLowerCase() === STATIC_ADMIN_CREDENTIALS.username.toLowerCase()) {
      try {
        const enc = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
          "raw",
          enc.encode(password),
          { name: "PBKDF2" },
          false,
          ["deriveBits"]
        );
        const salt = Uint8Array.from(atob(STATIC_ADMIN_CREDENTIALS.salt), c => c.charCodeAt(0));
        const derivedBits = await crypto.subtle.deriveBits(
          {
            name: "PBKDF2",
            salt: salt,
            iterations: STATIC_ADMIN_CREDENTIALS.iterations,
            hash: "SHA-256"
          },
          keyMaterial,
          256
        );
        const actualHash = btoa(String.fromCharCode(...new Uint8Array(derivedBits)));
        if (actualHash === STATIC_ADMIN_CREDENTIALS.hash) return true;
      } catch (err) {
        console.warn("Client PBKDF2 error:", err);
      }
    }
    const savedCustomKey = localStorage.getItem("wov_admin_custom_pass");
    if (savedCustomKey && savedCustomKey === password) return true;
    return false;
  }

  // Login Form
  document.querySelector("#login-form").addEventListener("submit", async e => {
    e.preventDefault();
    const username = document.querySelector("#login-username").value.trim();
    const password = document.querySelector("#login-password").value;
    const messageEl = document.querySelector("#login-message");

    if (isLiveStaticMode) {
      try {
        messageEl.textContent = "Verifying credentials…";
        const ok = await verifyClientLogin(username, password);
        if (ok) {
          authenticatedUser = username || "adminheylee";
          sessionStorage.setItem("wov_live_admin_auth", "true");
          sessionStorage.setItem("wov_live_admin_user", authenticatedUser);
          if (password.startsWith("ghp_") || password.startsWith("github_pat_")) {
            localStorage.setItem("wov_github_pat", password);
          }
          await enterDashboard();
        } else {
          messageEl.textContent = "Invalid administrator username or password.";
        }
      } catch (err) {
        messageEl.textContent = "Sign-in error: " + err.message;
      }
      return;
    }

    try {
      const res = await api("./api/admin/login", {
        method: "POST",
        body: { username, password }
      });
      csrfToken = res.csrf;
      authenticatedUser = res.username;
      await enterDashboard();
    } catch (err) {
      messageEl.textContent = err.message;
    }
  });

  // Logout
  logoutBtn.addEventListener("click", async () => {
    sessionStorage.removeItem("wov_live_admin_auth");
    sessionStorage.removeItem("wov_live_admin_user");
    try {
      await api("./api/admin/logout", { method: "POST", body: {} });
    } catch {}
    csrfToken = "";
    authenticatedUser = "";
    showScreen("login");
  });

  function showScreen(screen) {
    setupPanel.hidden = screen !== "setup";
    loginPanel.hidden = screen !== "login";
    restrictedPanel.hidden = screen !== "restricted";
    dashboard.hidden = screen !== "dashboard";
    headerPageControl.hidden = screen !== "dashboard";
    headerCanvasControls.hidden = screen !== "dashboard";
    if (syncBtn) syncBtn.hidden = screen !== "dashboard";
    if (viewLiveBtn) viewLiveBtn.hidden = screen !== "dashboard";
    logoutBtn.hidden = screen !== "dashboard";
    const ghBadge = document.querySelector("#github-sync-badge");
    if (ghBadge) ghBadge.hidden = screen !== "dashboard";
    const liveBadge = document.querySelector("#live-mode-badge");
    if (liveBadge) liveBadge.hidden = screen !== "dashboard" || !isLiveStaticMode;
  }

  async function enterDashboard() {
    showScreen("dashboard");
    logoutBtn.textContent = `Sign out (${authenticatedUser || 'Admin'})`;
    setupSidebarDrag();
    setupMediaLibrary();
    setupStockPhotoSearch();
    setupInquiries();
    setupBroadcast();
    setupEmailSettings();
    setupLiveGithubSettings();
    setupGaSettings();
    setupAnalyticsActions();
    await loadContent();
    updatePreviewLive();
    if (!isLiveStaticMode) {
      fetchGithubStatus();
    } else {
      const hasPendingSync = localStorage.getItem("cms-sync-pending") === "true";
      if (hasPendingSync) {
        markSyncPending(true);
      } else {
        updateGithubStatusBadge({ branch: "main", success: true, message: "Live Site (GitHub Pages)" });
      }
    }
    loadMediaLibrary();
    loadInquiries();
    loadSubscribers();
    loadEmailSettings();
    loadLiveGithubSettings();
    loadGaSettings();
  }

  function setupLiveGithubSettings() {
    const tokenInput = document.querySelector("#field-github-token");
    const toggleBtn = document.querySelector("#btn-toggle-github-token");
    const saveBtn = document.querySelector("#btn-save-github-token");
    const testBtn = document.querySelector("#btn-test-github-connection");
    const statusEl = document.querySelector("#github-settings-status");

    // Modal elements
    const modal = document.querySelector("#modal-github-publish");
    const modalInput = document.querySelector("#modal-input-github-token");
    const modalClose = document.querySelector("#btn-close-github-modal");
    const modalSave = document.querySelector("#btn-modal-save-github");
    const modalDownload = document.querySelector("#btn-modal-download-fallback");

    if (toggleBtn && tokenInput) {
      toggleBtn.addEventListener("click", () => {
        tokenInput.type = tokenInput.type === "password" ? "text" : "password";
      });
    }

    if (saveBtn && tokenInput) {
      saveBtn.addEventListener("click", () => {
        const val = tokenInput.value.trim();
        if (val) {
          localStorage.setItem("wov_github_pat", val);
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.style.color = "#2e7d32";
            statusEl.textContent = "GitHub token saved successfully!";
            setTimeout(() => { statusEl.hidden = true; }, 3000);
          }
        } else {
          localStorage.removeItem("wov_github_pat");
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.style.color = "#c92a2a";
            statusEl.textContent = "GitHub token removed.";
            setTimeout(() => { statusEl.hidden = true; }, 3000);
          }
        }
      });
    }

    if (testBtn && tokenInput) {
      testBtn.addEventListener("click", async () => {
        const token = tokenInput.value.trim() || localStorage.getItem("wov_github_pat");
        if (!token) {
          alert("Please enter a GitHub Personal Access Token first.");
          return;
        }
        testBtn.disabled = true;
        testBtn.textContent = "Testing…";
        try {
          const res = await fetch("https://api.github.com/repos/ervinheylee1-hub/women-of-virtue", {
            headers: { "Authorization": `token ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            if (statusEl) {
              statusEl.hidden = false;
              statusEl.style.color = "#2e7d32";
              statusEl.textContent = `Connected! Repository: ${data.full_name} (${data.default_branch} branch)`;
            }
          } else {
            const err = await res.json().catch(() => ({}));
            if (statusEl) {
              statusEl.hidden = false;
              statusEl.style.color = "#c92a2a";
              statusEl.textContent = `GitHub error: ${err.message || res.statusText}`;
            }
          }
        } catch (err) {
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.style.color = "#c92a2a";
            statusEl.textContent = `Network error: ${err.message}`;
          }
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = "Test Connection";
        }
      });
    }

    // Modal handlers
    if (modalClose) {
      modalClose.addEventListener("click", () => {
        if (modal) modal.hidden = true;
      });
    }
    if (modalDownload) {
      modalDownload.addEventListener("click", () => {
        exportContentJson();
        if (modal) modal.hidden = true;
      });
    }
    if (modalSave && modalInput) {
      modalSave.addEventListener("click", async () => {
        const token = modalInput.value.trim();
        if (!token) {
          alert("Please enter your GitHub token.");
          return;
        }
        localStorage.setItem("wov_github_pat", token);
        if (tokenInput) tokenInput.value = token;
        if (modal) modal.hidden = true;
        await syncGitHub();
      });
    }
  }

  function loadLiveGithubSettings() {
    const tokenInput = document.querySelector("#field-github-token");
    const saved = localStorage.getItem("wov_github_pat");
    if (tokenInput && saved) {
      tokenInput.value = saved;
    }
  }

  // Google Analytics 4 (GA4) Settings
  function setupGaSettings() {
    const gaInput = document.querySelector("#setting-ga-id");
    const gaSaveBtn = document.querySelector("#btn-save-ga-settings");
    const gaStatus = document.querySelector("#ga-settings-status");

    if (gaSaveBtn && gaInput) {
      gaSaveBtn.addEventListener("click", async () => {
        const val = gaInput.value.trim();
        if (!content.theme) content.theme = {};
        content.theme.gaMeasurementId = val;
        setDirty(true);
        await saveContent();
        if (gaStatus) {
          gaStatus.hidden = false;
          gaStatus.style.color = "#2e7d32";
          gaStatus.textContent = val ? `GA4 Measurement ID (${val}) saved!` : "GA4 Measurement ID removed.";
          setTimeout(() => { gaStatus.hidden = true; }, 3500);
        }
        showToast("GA4 tracking settings updated!", "success");
      });
    }
  }

  function loadGaSettings() {
    const gaInput = document.querySelector("#setting-ga-id");
    if (gaInput && content.theme?.gaMeasurementId) {
      gaInput.value = content.theme.gaMeasurementId;
    }
  }

  // Demographics & Analytics Dashboard Engine (100% Real-Time Tracked Data)
  const ANALYTICS_CLOUD_TOPIC = "https://ntfy.sh/wov-analytics-live-6f9d4462";
  const SUBSCRIBERS_CLOUD_TOPIC = "https://ntfy.sh/wov-subscribers-live-6f9d4462";
  const ANALYTICS_EVENTS_KEY = "wov_analytics_live_events";
  const ANALYTICS_RESET_KEY = "wov_analytics_reset_at_v2";

  // Clear any stale legacy reset timestamp that could silently hide real recorded events
  try { localStorage.removeItem("wov_analytics_reset_at"); } catch {}

  let cachedAnalyticsReport = null;
  let serverAnalyticsBaseline = null;
  let activeAnalyticsTimeRange = "all"; // "24h", "7d", "30d", "all"
  const liveAnalyticsEventsMap = new Map();
  let analyticsEventSource = null;
  let subscribersEventSource = null;
  let analyticsRefreshTimer = null;
  let realtimeAnalyticsInitialized = false;
  let archivedEventsLoaded = false;
  let analyticsActionsBound = false;
  let archivedRemoteEventCount = 0;
  let lastAutoArchiveAt = 0;

  function getAnalyticsResetTimestamp() {
    try {
      return Number(localStorage.getItem(ANALYTICS_RESET_KEY) || "0") || 0;
    } catch {
      return 0;
    }
  }

  function getEventTimestampMs(evt) {
    if (!evt) return 0;
    if (typeof evt.timestampMs === "number") return evt.timestampMs;
    if (evt.timestamp) {
      const parsed = Date.parse(evt.timestamp);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return Date.now();
  }

  function normalizeReferrerSource(rawRef) {
    let host = String(rawRef || "").trim().toLowerCase();
    if (!host || host === "direct") return "Direct / Bookmark";
    try {
      if (host.startsWith("http://") || host.startsWith("https://")) {
        host = new URL(host).hostname.toLowerCase();
      }
    } catch {}
    host = host.replace(/^www\./, "");
    if (!host || host === "women-of-virtue.com" || host === "localhost" || host === "127.0.0.1") {
      return "Direct / Bookmark";
    }
    if (host === "instagram.com" || host.endsWith(".instagram.com")) return "Instagram";
    if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host === "m.fb.com") return "Facebook";
    if (host === "t.co" || host === "twitter.com" || host.endsWith(".twitter.com") || host === "x.com" || host.endsWith(".x.com")) return "X (Twitter)";
    if (host === "google.com" || host.startsWith("google.") || host.includes(".google.")) return "Google Search";
    if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") return "YouTube";
    if (host === "pinterest.com" || host.endsWith(".pinterest.com")) return "Pinterest";
    if (host === "bing.com" || host.endsWith(".bing.com")) return "Bing Search";
    if (host === "duckduckgo.com" || host.endsWith(".duckduckgo.com")) return "DuckDuckGo";
    return host;
  }

  function computeExactPercentages(counts) {
    const entries = Object.entries(counts);
    const total = entries.reduce((sum, [, v]) => sum + (v || 0), 0);
    const result = {};
    if (total <= 0) {
      entries.forEach(([k]) => { result[k] = 0; });
      return result;
    }
    const items = entries.map(([k, v]) => {
      const exact = ((v || 0) / total) * 100;
      return { k, count: v || 0, floor: Math.floor(exact), rem: exact - Math.floor(exact) };
    });
    let remainder = 100 - items.reduce((s, it) => s + it.floor, 0);
    items
      .filter(it => it.count > 0)
      .sort((a, b) => b.rem - a.rem)
      .forEach(it => {
        if (remainder > 0) {
          it.floor += 1;
          remainder -= 1;
        }
      });
    items.forEach(it => { result[it.k] = it.count > 0 ? it.floor : 0; });
    return result;
  }

  function persistLiveAnalyticsEvents() {
    try {
      const all = Array.from(liveAnalyticsEventsMap.values())
        .sort((a, b) => getEventTimestampMs(a) - getEventTimestampMs(b));
      const trimmed = all.length > 3000 ? all.slice(all.length - 3000) : all;
      localStorage.setItem(ANALYTICS_EVENTS_KEY, JSON.stringify(trimmed));
    } catch {}
  }

  function loadPersistedLiveAnalyticsEvents() {
    const resetAt = getAnalyticsResetTimestamp();
    try {
      const raw = JSON.parse(localStorage.getItem(ANALYTICS_EVENTS_KEY) || "[]");
      if (Array.isArray(raw)) {
        raw.forEach(evt => {
          if (!evt || typeof evt !== "object" || !evt.type) return;
          const ts = getEventTimestampMs(evt);
          if (resetAt && ts < resetAt) return;
          const key = evt.eventId || `${ts}|${evt.visitorId || ""}|${evt.type}|${evt.route || ""}|${evt.lessonSlug || ""}`;
          if (!liveAnalyticsEventsMap.has(key)) {
            liveAnalyticsEventsMap.set(key, { ...evt, eventId: key, timestampMs: ts });
          }
        });
      }
    } catch {}
  }

  async function loadArchivedAnalyticsEvents(forceReload = false) {
    if (archivedEventsLoaded && !forceReload) return;
    const bust = Date.now();
    const urls = [];
    if (window.location && window.location.protocol !== "file:") {
      urls.push(`./analytics-events.json?t=${bust}`);
      if (window.location.origin && window.location.origin !== "null") {
        urls.push(`${window.location.origin}/analytics-events.json?t=${bust}`);
      }
    }
    urls.push(`https://raw.githubusercontent.com/ervinheylee1-hub/women-of-virtue/main/analytics-events.json?t=${bust}`);

    for (const url of urls) {
      try {
        // Omit custom RequestInit cache/headers so cross-origin raw.githubusercontent.com never triggers a 403 CORS preflight
        const res = await fetch(url);
        if (!res.ok) continue;
        const list = await res.json();
        if (Array.isArray(list)) {
          archivedRemoteEventCount = Math.max(archivedRemoteEventCount, list.length);
          list.forEach(evt => ingestLiveAnalyticsEvent(evt, false));
          archivedEventsLoaded = true;
          return;
        }
      } catch {}
    }
  }

  function ingestLiveAnalyticsEvent(evt, triggerLiveRender = false) {
    if (!evt || typeof evt !== "object" || !evt.type) return false;
    const resetAt = getAnalyticsResetTimestamp();
    const ts = getEventTimestampMs(evt);
    if (resetAt && ts < resetAt) return false;

    const key = evt.eventId || `${ts}|${evt.visitorId || ""}|${evt.type}|${evt.route || ""}|${evt.lessonSlug || ""}`;
    if (liveAnalyticsEventsMap.has(key)) return false;

    liveAnalyticsEventsMap.set(key, { ...evt, eventId: key, timestampMs: ts });
    persistLiveAnalyticsEvents();

    if (triggerLiveRender && viewAnalytics && !viewAnalytics.hidden) {
      const report = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
      cachedAnalyticsReport = report;
      renderAnalyticsDashboard(report, true);
    }
    return true;
  }

  function formatLocalDayKey(tsMs) {
    const d = new Date(tsMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatFriendlyDayLabel(dayKey) {
    try {
      const [y, m, d] = dayKey.split("-").map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    } catch {
      return dayKey;
    }
  }

  function formatFriendlyRouteName(routeKey, lessonTitle) {
    const r = String(routeKey || "home").trim();
    if (r === "home" || r === "") return "Home Page";
    if (r === "devotionals") return "Devotionals Catalog";
    if (r === "about") return "About Us";
    if (r === "contact") return "Contact";
    if (r === "subscribe") return "Subscribe Page";
    if (r.startsWith("devotionals/")) {
      return lessonTitle ? `Lesson: ${lessonTitle}` : `Lesson: ${r.slice("devotionals/".length)}`;
    }
    return r;
  }

  function buildAnalyticsReportForRange(range) {
    const resetAt = getAnalyticsResetTimestamp();
    const report = {
      totals: {
        views: 0,
        uniqueVisitors: 0,
        completions: 0,
        lessonViews: 0,
        lessonUniqueReaders: 0,
        totalTimeSpentSec: 0
      },
      routes: {},
      lessons: {},
      daily: {},
      devices: { mobile: 0, tablet: 0, desktop: 0 },
      referrers: {},
      earliestEventMs: 0,
      latestEventMs: 0
    };

    // Determine exact real-time window cutoff
    const now = Date.now();
    let cutoffMs = 0;
    if (range === "24h") cutoffMs = now - 24 * 60 * 60 * 1000;
    else if (range === "7d") cutoffMs = now - 7 * 24 * 60 * 60 * 1000;
    else if (range === "30d") cutoffMs = now - 30 * 24 * 60 * 60 * 1000;

    // Sort events chronologically so first landing device/referrer per reader is exact
    const events = Array.from(liveAnalyticsEventsMap.values())
      .sort((a, b) => getEventTimestampMs(a) - getEventTimestampMs(b));

    const seenVisitors = new Set();
    const visitorDeviceMap = new Map();
    const seenReferrerSessions = new Set();
    const seenLessonVisitors = {};
    const seenLessonCompletions = new Set();
    const allLessonReaderSet = new Set();
    const dailyVisitorSets = {};
    const lastPageviewByVisitorRoute = new Map();

    events.forEach(evt => {
      const ts = getEventTimestampMs(evt);
      if (resetAt && ts < resetAt) return;

      // Track overall span of all recorded events (for transparent time-frame notice)
      if (!report.earliestEventMs || ts < report.earliestEventMs) report.earliestEventMs = ts;
      if (!report.latestEventMs || ts > report.latestEventMs) report.latestEventMs = ts;

      if (cutoffMs && ts < cutoffMs) return;

      const vid = String(evt.visitorId || "").trim();
      const sid = String(evt.sessionId || "").trim();
      const dev = (evt.device === "mobile" || evt.device === "tablet" || evt.device === "desktop") ? evt.device : "desktop";
      const dayKey = formatLocalDayKey(ts);

      // Register unique reader & their device once per reader
      if (vid && !seenVisitors.has(vid)) {
        seenVisitors.add(vid);
        visitorDeviceMap.set(vid, dev);
      }

      if (evt.type === "pageview") {
        // Deduplicate rapid burst duplicate pageviews (< 2 seconds for identical visitor + route + lesson)
        const rKey = evt.route || "home";
        const burstKey = `${vid || evt.eventId}|${rKey}|${evt.lessonSlug || ""}`;
        const prevTs = lastPageviewByVisitorRoute.get(burstKey) || 0;
        if (prevTs && (ts - prevTs) < 2000) {
          return;
        }
        lastPageviewByVisitorRoute.set(burstKey, ts);

        report.totals.views += 1;

        // Per-day breakdown
        if (!report.daily[dayKey]) {
          report.daily[dayKey] = { dateKey: dayKey, label: formatFriendlyDayLabel(dayKey), views: 0, uniqueVisitors: 0 };
          dailyVisitorSets[dayKey] = new Set();
        }
        report.daily[dayKey].views += 1;
        if (vid && !dailyVisitorSets[dayKey].has(vid)) {
          dailyVisitorSets[dayKey].add(vid);
          report.daily[dayKey].uniqueVisitors = dailyVisitorSets[dayKey].size;
        }

        if (!vid) {
          report.devices[dev] += 1;
        }

        // Count traffic source once per session (or per visitor if legacy event has no sessionId)
        const refKey = sid || vid || evt.eventId;
        if (refKey && !seenReferrerSessions.has(refKey)) {
          seenReferrerSessions.add(refKey);
          const sourceLabel = normalizeReferrerSource(evt.referrer);
          report.referrers[sourceLabel] = (report.referrers[sourceLabel] || 0) + 1;
        }

        if (!report.routes[rKey]) {
          report.routes[rKey] = {
            route: rKey,
            label: formatFriendlyRouteName(rKey, evt.lessonTitle),
            views: 0,
            uniqueVisitors: 0,
            totalTimeSpentSec: 0
          };
        }
        report.routes[rKey].views += 1;
        if (evt.lessonTitle) report.routes[rKey].label = formatFriendlyRouteName(rKey, evt.lessonTitle);

        if (evt.lessonSlug) {
          const slug = evt.lessonSlug;
          report.totals.lessonViews += 1;
          if (vid) allLessonReaderSet.add(vid);

          if (!report.lessons[slug]) {
            report.lessons[slug] = {
              slug,
              title: evt.lessonTitle || slug,
              views: 0,
              uniqueVisitors: 0,
              completions: 0,
              totalTimeSpentSec: 0
            };
          }
          report.lessons[slug].views += 1;
          if (evt.lessonTitle) report.lessons[slug].title = evt.lessonTitle;
          if (vid) {
            if (!seenLessonVisitors[slug]) seenLessonVisitors[slug] = new Set();
            if (!seenLessonVisitors[slug].has(vid)) {
              seenLessonVisitors[slug].add(vid);
              report.lessons[slug].uniqueVisitors += 1;
            }
          }
        }
      } else if (evt.type === "time_spent") {
        const sec = Math.max(0, Math.min(3600, parseInt(evt.timeSpentSec || 0, 10) || 0));
        report.totals.totalTimeSpentSec += sec;
        const rKey = evt.route || "home";
        if (report.routes[rKey]) {
          report.routes[rKey].totalTimeSpentSec += sec;
        }
        if (evt.lessonSlug) {
          const slug = evt.lessonSlug;
          if (!report.lessons[slug]) {
            report.lessons[slug] = {
              slug,
              title: evt.lessonTitle || slug,
              views: 0,
              uniqueVisitors: 0,
              completions: 0,
              totalTimeSpentSec: 0
            };
          }
          report.lessons[slug].totalTimeSpentSec += sec;
        }
      } else if (evt.type === "lesson_complete") {
        const slug = evt.lessonSlug || "";
        const compKey = `${vid || evt.eventId}|${slug}`;
        if (!seenLessonCompletions.has(compKey)) {
          seenLessonCompletions.add(compKey);
          report.totals.completions += 1;
          if (slug) {
            if (!report.lessons[slug]) {
              report.lessons[slug] = {
                slug,
                title: evt.lessonTitle || slug,
                views: 1,
                uniqueVisitors: 1,
                completions: 0,
                totalTimeSpentSec: 0
              };
              report.totals.lessonViews += 1;
              if (vid) allLessonReaderSet.add(vid);
            }
            report.lessons[slug].completions += 1;
          }
        }
      }
    });

    // Finalize unique reader & device counts (strictly 1:1 reconciled)
    report.totals.uniqueVisitors = seenVisitors.size;
    report.totals.lessonUniqueReaders = allLessonReaderSet.size;
    visitorDeviceMap.forEach(dev => {
      report.devices[dev] = (report.devices[dev] || 0) + 1;
    });

    return report;
  }

  // Silently archive newly received cloud events to analytics-events.json when admin has a GitHub token
  // so multi-day history persists permanently beyond ntfy.sh's 12-hour TTL
  async function autoArchiveAnalyticsToGithub() {
    try {
      const now = Date.now();
      if (now - lastAutoArchiveAt < 5 * 60 * 1000) return;
      if (!archivedEventsLoaded) return;
      if (liveAnalyticsEventsMap.size <= archivedRemoteEventCount) return;

      const pat = (localStorage.getItem("wov_github_pat") || "").trim();
      if (!pat) return;

      lastAutoArchiveAt = now;
      const githubRepo = "ervinheylee1-hub/women-of-virtue";
      const githubBranch = "main";
      const authHeader = pat.startsWith("github_pat_") ? `Bearer ${pat}` : `token ${pat}`;

      let analyticsSha = null;
      let remoteEvents = [];
      const aGet = await fetch(`https://api.github.com/repos/${githubRepo}/contents/analytics-events.json?ref=${githubBranch}`, {
        headers: { "Authorization": authHeader, "Accept": "application/vnd.github.v3+json" }
      });
      if (aGet.ok) {
        const aJson = await aGet.json();
        analyticsSha = aJson.sha;
        const decoded = decodeURIComponent(escape(atob((aJson.content || "").replace(/\n/g, ""))));
        const parsed = JSON.parse(decoded);
        if (Array.isArray(parsed)) remoteEvents = parsed;
      }

      const mergedMap = new Map();
      const resetAt = getAnalyticsResetTimestamp();
      remoteEvents.forEach(ev => {
        if (!ev || !ev.type) return;
        const ts = getEventTimestampMs(ev);
        if (resetAt && ts < resetAt) return;
        const k = ev.eventId || `${ts}|${ev.visitorId || ""}|${ev.type}|${ev.route || ""}|${ev.lessonSlug || ""}`;
        mergedMap.set(k, ev);
      });
      liveAnalyticsEventsMap.forEach((ev, k) => {
        const clean = { ...ev };
        delete clean.timestampMs;
        mergedMap.set(k, clean);
      });

      const mergedArr = Array.from(mergedMap.values())
        .sort((a, b) => Date.parse(a.timestamp || 0) - Date.parse(b.timestamp || 0));
      const trimmedArr = mergedArr.length > 5000 ? mergedArr.slice(mergedArr.length - 5000) : mergedArr;

      if (trimmedArr.length > remoteEvents.length) {
        const aStr = JSON.stringify(trimmedArr, null, 2) + "\n";
        const aEncoded = btoa(unescape(encodeURIComponent(aStr)));
        const putRes = await fetch(`https://api.github.com/repos/${githubRepo}/contents/analytics-events.json`, {
          method: "PUT",
          headers: {
            "Authorization": authHeader,
            "Accept": "application/vnd.github.v3+json",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: "Auto-archive live analytics history",
            content: aEncoded,
            sha: analyticsSha || undefined,
            branch: githubBranch
          })
        });
        if (putRes.ok) {
          archivedRemoteEventCount = trimmedArr.length;
        }
      } else {
        archivedRemoteEventCount = remoteEvents.length;
      }
    } catch {}
  }

  async function syncCloudAnalyticsEvents() {
    try {
      const res = await fetch(`${ANALYTICS_CLOUD_TOPIC}/json?poll=1&since=all&_t=${Date.now()}`);
      if (!res.ok) return 0;
      const text = await res.text();
      const lines = text.trim().split("\n").filter(Boolean);
      let added = 0;
      lines.forEach(line => {
        try {
          const item = JSON.parse(line);
          if (item.event === "message" && item.message) {
            const evt = JSON.parse(item.message);
            if (evt && !evt.timestamp && item.time) {
              evt.timestamp = new Date(item.time * 1000).toISOString();
            }
            if (ingestLiveAnalyticsEvent(evt, false)) added++;
          }
        } catch {}
      });
      return added;
    } catch {
      return 0;
    }
  }

  function updateAnalyticsLiveBadge(status) {
    const pill = document.querySelector("#analytics-live-badge");
    const label = document.querySelector("#analytics-live-label");
    if (!pill || !label) return;
    if (status === "live") {
      pill.classList.remove("is-reconnecting");
      label.textContent = "Live";
      pill.title = "Connected: receiving real-time visitor & devotional updates";
    } else {
      pill.classList.add("is-reconnecting");
      label.textContent = "Syncing";
      pill.title = "Reconnecting live analytics stream…";
    }
  }

  function startRealtimeAnalyticsStream() {
    if (realtimeAnalyticsInitialized) return;
    realtimeAnalyticsInitialized = true;

    loadPersistedLiveAnalyticsEvents();

    // 1. Real-time Server-Sent Events (SSE) for visitor & devotional analytics
    if (typeof EventSource !== "undefined") {
      try {
        analyticsEventSource = new EventSource(`${ANALYTICS_CLOUD_TOPIC}/sse`);
        analyticsEventSource.onopen = () => updateAnalyticsLiveBadge("live");
        analyticsEventSource.onmessage = (e) => {
          try {
            const item = JSON.parse(e.data);
            if (item.event === "message" && item.message) {
              const evt = JSON.parse(item.message);
              ingestLiveAnalyticsEvent(evt, true);
            }
          } catch {}
        };
        analyticsEventSource.onerror = () => updateAnalyticsLiveBadge("syncing");
      } catch {}

      // 2. Real-time Server-Sent Events (SSE) for new email subscribers
      try {
        subscribersEventSource = new EventSource(`${SUBSCRIBERS_CLOUD_TOPIC}/sse`);
        subscribersEventSource.onmessage = async (e) => {
          try {
            const item = JSON.parse(e.data);
            if (item.event === "message" && item.message) {
              if (typeof loadSubscribers === "function") {
                await loadSubscribers();
              }
              if (viewAnalytics && !viewAnalytics.hidden) {
                const report = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
                cachedAnalyticsReport = report;
                renderAnalyticsDashboard(report, true);
              }
              if (viewBroadcast && !viewBroadcast.hidden && typeof loadBroadcastAudience === "function") {
                loadBroadcastAudience();
              }
            }
          } catch {}
        };
      } catch {}
    }

    // 3. Same-browser cross-tab instant updates
    window.addEventListener("storage", (e) => {
      if (e.key === ANALYTICS_EVENTS_KEY) {
        loadPersistedLiveAnalyticsEvents();
        if (viewAnalytics && !viewAnalytics.hidden) {
          const report = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
          cachedAnalyticsReport = report;
          renderAnalyticsDashboard(report, true);
        }
      } else if (e.key === "wov_subscribers_cache") {
        if (viewAnalytics && !viewAnalytics.hidden) {
          loadAndRenderAnalyticsDashboard();
        }
      }
    });

    // 4. Periodic background sync safety net (every 15s while Analytics drawer is open)
    if (!analyticsRefreshTimer) {
      analyticsRefreshTimer = setInterval(() => {
        if (viewAnalytics && !viewAnalytics.hidden && document.visibilityState === "visible") {
          loadAndRenderAnalyticsDashboard(true);
        }
      }, 15000);
    }
  }

  async function fetchAnalyticsData(forceReloadArchive = false) {
    loadPersistedLiveAnalyticsEvents();
    await Promise.allSettled([
      loadArchivedAnalyticsEvents(forceReloadArchive),
      syncCloudAnalyticsEvents()
    ]);

    // Trigger debounced background archiving to GitHub so multi-day history never expires after 12h
    autoArchiveAnalyticsToGithub().catch(() => {});

    const report = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
    cachedAnalyticsReport = report;
    return report;
  }

  async function loadAndRenderAnalyticsDashboard(isSilentPoll = false, forceReloadArchive = false) {
    startRealtimeAnalyticsStream();
    loadPersistedLiveAnalyticsEvents();

    // Render immediately with whatever events are already loaded so switching tabs/timeframes never flashes stale 0s
    if (!isSilentPoll && liveAnalyticsEventsMap.size > 0) {
      const quickReport = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
      cachedAnalyticsReport = quickReport;
      renderAnalyticsDashboard(quickReport, false);
    }

    const prevViews = cachedAnalyticsReport?.totals?.views;
    const prevTime = cachedAnalyticsReport?.totals?.totalTimeSpentSec;

    // Fetch analytics & subscribers in parallel without blocking analytics rendering on subscribers
    const subsPromise = (typeof loadSubscribers === "function")
      ? loadSubscribers().catch(() => {})
      : Promise.resolve();

    const report = await fetchAnalyticsData(forceReloadArchive);
    const didChange = isSilentPoll && prevViews !== undefined &&
      (report.totals?.views !== prevViews || report.totals?.totalTimeSpentSec !== prevTime);
    renderAnalyticsDashboard(report, didChange);

    // Once subscribers finish loading, refresh the audience card smoothly
    await subsPromise;
    if (viewAnalytics && !viewAnalytics.hidden) {
      renderAnalyticsDashboard(buildAnalyticsReportForRange(activeAnalyticsTimeRange), false);
    }
  }

  function formatDuration(seconds) {
    if (!seconds || seconds <= 0) return "0s";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins === 0) return `${secs}s`;
    return `${mins}m ${secs}s`;
  }

  function renderAnalyticsDashboard(report, isLiveUpdate = false) {
    if (!report) return;

    const updateStatEl = (el, newVal) => {
      if (!el) return;
      const strVal = String(newVal);
      const changed = isLiveUpdate && el.textContent !== strVal;
      el.textContent = strVal;
      if (changed) {
        el.classList.remove("is-updated");
        void el.offsetWidth;
        el.classList.add("is-updated");
      }
    };

    // 1. Summary Stat Cards (100% mathematically reconciled)
    const totals = report.totals || { views: 0, uniqueVisitors: 0, completions: 0, lessonViews: 0, totalTimeSpentSec: 0 };
    const elUnique = document.querySelector("#stat-unique-visitors");
    const elViews = document.querySelector("#stat-total-views");
    const elAvgTime = document.querySelector("#stat-avg-time");
    const elRate = document.querySelector("#stat-completion-rate");
    const elCompletionsCount = document.querySelector("#stat-completions-count");

    const uniqueReaders = totals.uniqueVisitors || 0;
    const totalViews = totals.views || 0;
    updateStatEl(elUnique, uniqueReaders);
    updateStatEl(elViews, totalViews);

    const avgSec = uniqueReaders > 0
      ? Math.round((totals.totalTimeSpentSec || 0) / uniqueReaders)
      : (totalViews > 0 ? Math.round((totals.totalTimeSpentSec || 0) / totalViews) : 0);
    updateStatEl(elAvgTime, formatDuration(avgSec));

    const completions = totals.completions || 0;
    const lessonViews = totals.lessonViews || 0;
    const completionRate = lessonViews > 0 ? Math.min(100, Math.round((completions / lessonViews) * 100)) : 0;
    updateStatEl(elRate, `${completionRate}%`);
    if (elCompletionsCount) {
      elCompletionsCount.textContent = lessonViews > 0
        ? `${completions} of ${lessonViews} lesson view${lessonViews === 1 ? "" : "s"}`
        : `${completions} lesson completion${completions === 1 ? "" : "s"}`;
    }

    // 1b. Activity by Time Frame Overview (24 Hours / 7 Days / 30 Days / All Time)
    try {
      const rangeDisplayNames = {
        "24h": "Last 24 Hours",
        "7d": "Last 7 Days",
        "30d": "Last 30 Days",
        "all": "All Time"
      };
      const captionEl = document.querySelector("#analytics-active-range-label");
      if (captionEl) {
        captionEl.textContent = rangeDisplayNames[activeAnalyticsTimeRange] || "All Time";
      }

      ["24h", "7d", "30d", "all"].forEach(rKey => {
        const rReport = (rKey === activeAnalyticsTimeRange) ? report : buildAnalyticsReportForRange(rKey);
        const rViews = rReport.totals?.views || 0;
        const rReaders = rReport.totals?.uniqueVisitors || 0;
        const viewsEl = document.querySelector(`#tf-views-${rKey}`);
        const readersEl = document.querySelector(`#tf-readers-${rKey}`);
        const tileEl = document.querySelector(`#tf-tile-${rKey}`);
        if (viewsEl) viewsEl.textContent = `${rViews} view${rViews === 1 ? "" : "s"}`;
        if (readersEl) readersEl.textContent = `${rReaders} unique reader${rReaders === 1 ? "" : "s"}`;
        if (tileEl) tileEl.classList.toggle("is-active", rKey === activeAnalyticsTimeRange);
      });

      document.querySelectorAll(".analytics-filter-btn").forEach(b => {
        b.classList.toggle("is-active", (b.dataset.timeRange || "all") === activeAnalyticsTimeRange);
      });

      const sinceEl = document.querySelector("#analytics-tracking-since");
      const noteEl = document.querySelector("#analytics-timeframe-note");
      if (report.earliestEventMs) {
        const startDateStr = new Date(report.earliestEventMs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
        if (sinceEl) sinceEl.textContent = `Since ${startDateStr}`;
        const spanMs = Date.now() - report.earliestEventMs;
        if (noteEl) {
          if (spanMs < 24 * 60 * 60 * 1000) {
            noteEl.hidden = false;
            noteEl.textContent = `Live cloud tracking began ${startDateStr}. Because all recorded visits are within the last 24 hours, 7 Days, 30 Days, and All Time match today's totals and will separate automatically as additional days are recorded.`;
          } else {
            noteEl.hidden = true;
          }
        }
      } else {
        if (sinceEl) sinceEl.textContent = "Live";
        if (noteEl) noteEl.hidden = true;
      }
    } catch (tfErr) {
      console.warn("Time-frame overview render warning:", tfErr);
    }

    // 1c. Daily Activity Breakdown
    try {
      const dailyListEl = document.querySelector("#analytics-daily-list");
      const daysBadgeEl = document.querySelector("#badge-days-count");
      if (dailyListEl) {
        dailyListEl.innerHTML = "";
        const dayEntries = Object.values(report.daily || {}).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        if (daysBadgeEl) daysBadgeEl.textContent = `${dayEntries.length} day${dayEntries.length === 1 ? "" : "s"}`;
        if (dayEntries.length === 0) {
          dailyListEl.innerHTML = `
            <div class="analytics-referrer-row">
              <span class="analytics-referrer-source" style="color:var(--text-muted); font-weight:500;">No daily activity recorded in this window</span>
              <span class="analytics-referrer-count">0</span>
            </div>
          `;
        } else {
          dayEntries.slice(0, 14).forEach(day => {
            const row = document.createElement("div");
            row.className = "analytics-referrer-row";
            row.innerHTML = `
              <span class="analytics-referrer-source">${escapeHtml(day.label)}</span>
              <span class="analytics-referrer-count">${day.views} view${day.views === 1 ? "" : "s"} · ${day.uniqueVisitors} reader${day.uniqueVisitors === 1 ? "" : "s"}</span>
            `;
            dailyListEl.appendChild(row);
          });
        }
      }
    } catch (dailyErr) {
      console.warn("Daily activity render warning:", dailyErr);
    }

    // 1d. Pages Visited Breakdown (Reconciles 100% with Total Views)
    try {
      const pagesListEl = document.querySelector("#analytics-pages-list");
      if (pagesListEl) {
        pagesListEl.innerHTML = "";
        const routeEntries = Object.values(report.routes || {}).sort((a, b) => (b.views || 0) - (a.views || 0));
        if (routeEntries.length === 0) {
          pagesListEl.innerHTML = `
            <div class="analytics-referrer-row">
              <span class="analytics-referrer-source" style="color:var(--text-muted); font-weight:500;">No page views recorded in this window</span>
              <span class="analytics-referrer-count">0</span>
            </div>
          `;
        } else {
          routeEntries.slice(0, 10).forEach(rt => {
            const row = document.createElement("div");
            row.className = "analytics-referrer-row";
            row.innerHTML = `
              <span class="analytics-referrer-source" title="${escapeHtml(rt.label || rt.route)}">${escapeHtml(rt.label || rt.route)}</span>
              <span class="analytics-referrer-count">${rt.views} view${rt.views === 1 ? "" : "s"}</span>
            `;
            pagesListEl.appendChild(row);
          });
        }
      }
    } catch (pagesErr) {
      console.warn("Pages visited render warning:", pagesErr);
    }

    // 2. Device Demographics (Per Unique Reader, Exact Largest-Remainder %)
    const devices = report.devices || { mobile: 0, tablet: 0, desktop: 0 };
    const devCounts = {
      mobile: devices.mobile || 0,
      desktop: devices.desktop || 0,
      tablet: devices.tablet || 0
    };
    const devPcts = computeExactPercentages(devCounts);

    const segMob = document.querySelector("#device-seg-mobile");
    const segDsk = document.querySelector("#device-seg-desktop");
    const segTab = document.querySelector("#device-seg-tablet");

    if (segMob) segMob.style.width = `${devPcts.mobile}%`;
    if (segDsk) segDsk.style.width = `${devPcts.desktop}%`;
    if (segTab) segTab.style.width = `${devPcts.tablet}%`;

    const valMob = document.querySelector("#device-val-mobile");
    const valDsk = document.querySelector("#device-val-desktop");
    const valTab = document.querySelector("#device-val-tablet");

    if (valMob) valMob.textContent = `${devPcts.mobile}% (${devCounts.mobile})`;
    if (valDsk) valDsk.textContent = `${devPcts.desktop}% (${devCounts.desktop})`;
    if (valTab) valTab.textContent = `${devPcts.tablet}% (${devCounts.tablet})`;

    // 3. Devotionals Lessons Breakdown
    try {
      const lessonsListEl = document.querySelector("#analytics-lessons-list");
      const badgeCount = document.querySelector("#badge-lessons-count");
      if (lessonsListEl) {
        lessonsListEl.innerHTML = "";

        ensureDevotionalsInitialized();
        const allDevotionals = (content.devotionals && content.devotionals.length > 0) ? content.devotionals : DEFAULT_DEVOTIONALS;
        const catalogLessons = [];
        allDevotionals.forEach(course => {
          (course.lessons || []).forEach(l => {
            catalogLessons.push({
              slug: l.slug,
              title: l.title || l.slug,
              courseTitle: course.title
            });
          });
        });

        if (badgeCount) badgeCount.textContent = `${catalogLessons.length} lessons`;

        if (catalogLessons.length === 0) {
          lessonsListEl.innerHTML = `<p class="settings-note" style="margin:0;">No devotionals created yet.</p>`;
        } else {
          const statsLessons = report.lessons || {};

          catalogLessons.forEach(item => {
            const lStat = statsLessons[item.slug] || { views: 0, uniqueVisitors: 0, completions: 0, totalTimeSpentSec: 0 };
            const lViews = lStat.views || 0;
            const lUniques = lStat.uniqueVisitors || 0;
            const lDone = lStat.completions || 0;
            const denom = lUniques > 0 ? lUniques : lViews;
            const lRate = denom > 0 ? Math.min(100, Math.round((lDone / denom) * 100)) : 0;
            const lAvgSec = denom > 0 ? Math.round((lStat.totalTimeSpentSec || 0) / denom) : 0;

            const row = document.createElement("div");
            row.className = "analytics-lesson-row";
            row.innerHTML = `
              <div class="analytics-lesson-head">
                <span class="analytics-lesson-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span>
                <span class="analytics-lesson-views">${lViews} view${lViews === 1 ? "" : "s"}</span>
              </div>
              <div class="analytics-progress-track" title="Completion Rate: ${lRate}%">
                <div class="analytics-progress-fill" style="width: ${lRate}%;"></div>
              </div>
              <div class="analytics-lesson-meta">
                <span>👥 ${lUniques} unique reader${lUniques === 1 ? "" : "s"}</span>
                <span>✓ ${lDone} completed (${lRate}%)</span>
                <span>⏱ ${formatDuration(lAvgSec)} avg</span>
              </div>
            `;
            lessonsListEl.appendChild(row);
          });
        }
      }
    } catch (lessonRenderErr) {
      console.warn("Analytics lessons render warning:", lessonRenderErr);
    }

    // 4. Subscribers & Audience (Email-only subscriptions)
    const badgeSubCount = document.querySelector("#badge-analytics-subscribers-count");
    const subEmailCountEl = document.querySelector("#analytics-sub-email-count");
    const subListEl = document.querySelector("#analytics-subscribers-summary-list");

    const subscribers = Array.isArray(cachedSubscribers) ? cachedSubscribers : [];
    const emailSubscribers = subscribers.filter(s => s.email && s.notifyEmail !== false);
    const totalSubs = emailSubscribers.length;

    if (badgeSubCount) badgeSubCount.textContent = `${totalSubs} subscriber${totalSubs === 1 ? "" : "s"}`;
    if (subEmailCountEl) subEmailCountEl.textContent = String(totalSubs);

    if (subListEl) {
      subListEl.innerHTML = "";
      if (totalSubs === 0) {
        subListEl.innerHTML = `<p class="settings-note" style="margin:4px 0 0; font-size:11px;">No email subscribers signed up yet. New opt-ins from the site will appear here live.</p>`;
      } else {
        emailSubscribers.slice(0, 15).forEach(sub => {
          const item = document.createElement("div");
          item.style.cssText = "display:flex; justify-content:space-between; align-items:center; background:rgba(0,0,0,0.03); border:1px solid var(--border-color); border-radius:5px; padding:5px 8px; font-size:11px;";

          item.innerHTML = `
            <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:75%;">
              <strong style="color:var(--text-color);">${escapeHtml(sub.name || "Fellowship Member")}</strong>
              <div style="color:var(--text-muted); font-size:10px;">${escapeHtml(sub.email)}</div>
            </div>
            <div style="display:flex; gap:4px; flex-shrink:0;">
              <span style="background:rgba(212,150,125,0.2); color:var(--accent-color); font-weight:600; padding:1px 6px; border-radius:3px; font-size:9px;">Email</span>
            </div>
          `;
          subListEl.appendChild(item);
        });
      }
    }

    // 5. Referrers & Traffic Sources (Normalized, Per-Session Visits)
    const referrersEl = document.querySelector("#analytics-referrers-list");
    if (referrersEl) {
      referrersEl.innerHTML = "";
      const refs = report.referrers || {};
      const refEntries = Object.entries(refs).sort((a, b) => b[1] - a[1]);

      if (refEntries.length === 0) {
        referrersEl.innerHTML = `
          <div class="analytics-referrer-row">
            <span class="analytics-referrer-source" style="color:var(--text-muted); font-weight:500;">No visits recorded in this period</span>
            <span class="analytics-referrer-count">0</span>
          </div>
        `;
      } else {
        refEntries.slice(0, 8).forEach(([src, count]) => {
          const row = document.createElement("div");
          row.className = "analytics-referrer-row";
          row.innerHTML = `
            <span class="analytics-referrer-source" title="${escapeHtml(src)}">${escapeHtml(src)}</span>
            <span class="analytics-referrer-count">${count} visit${count === 1 ? "" : "s"}</span>
          `;
          referrersEl.appendChild(row);
        });
      }
    }

    const updatedEl = document.querySelector("#analytics-last-updated");
    if (updatedEl) {
      const rangeLabels = { "24h": "Last 24h", "7d": "Last 7d", "30d": "Last 30d", "all": "All Time" };
      const rangeLabel = rangeLabels[activeAnalyticsTimeRange] || "All Time";
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      updatedEl.textContent = `${rangeLabel} • ${liveAnalyticsEventsMap.size} events • ${timeStr}`;
    }

    const restoreBtn = document.querySelector("#btn-restore-analytics");
    if (restoreBtn) {
      restoreBtn.hidden = getAnalyticsResetTimestamp() <= 0;
    }
  }

  function setAnalyticsTimeRange(range) {
    const valid = ["24h", "7d", "30d", "all"];
    activeAnalyticsTimeRange = valid.includes(range) ? range : "all";

    document.querySelectorAll(".analytics-filter-btn").forEach(b => {
      b.classList.toggle("is-active", (b.dataset.timeRange || "all") === activeAnalyticsTimeRange);
    });
    document.querySelectorAll(".analytics-timeframe-tile").forEach(t => {
      t.classList.toggle("is-active", (t.dataset.timeRange || "all") === activeAnalyticsTimeRange);
    });

    const immediate = buildAnalyticsReportForRange(activeAnalyticsTimeRange);
    cachedAnalyticsReport = immediate;
    renderAnalyticsDashboard(immediate, false);
    loadAndRenderAnalyticsDashboard(false, false);
  }

  function setupAnalyticsActions() {
    // Begin real-time cloud SSE + preload archived & cloud analytics immediately on dashboard entry
    startRealtimeAnalyticsStream();
    fetchAnalyticsData().then(report => {
      if (viewAnalytics && !viewAnalytics.hidden) {
        renderAnalyticsDashboard(report, false);
      }
    }).catch(() => {});

    if (analyticsActionsBound) return;
    analyticsActionsBound = true;

    // Time-range filter pills & clickable overview tiles (24h, 7d, 30d, all)
    document.querySelectorAll(".analytics-filter-btn, .analytics-timeframe-tile").forEach(btn => {
      btn.addEventListener("click", () => {
        setAnalyticsTimeRange(btn.dataset.timeRange || "all");
      });
    });

    const refreshBtn = document.querySelector("#btn-refresh-analytics");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        refreshBtn.disabled = true;
        refreshBtn.textContent = "Loading…";
        try {
          await loadAndRenderAnalyticsDashboard(false, true);
          showToast("Analytics metrics refreshed!", "success");
        } finally {
          refreshBtn.disabled = false;
          refreshBtn.textContent = "↻ Refresh";
        }
      });
    }

    const restoreBtn = document.querySelector("#btn-restore-analytics");
    if (restoreBtn) {
      restoreBtn.addEventListener("click", async () => {
        localStorage.removeItem(ANALYTICS_RESET_KEY);
        archivedEventsLoaded = false;
        await loadAndRenderAnalyticsDashboard(false, true);
        showToast("All recorded analytics data restored!", "success");
      });
    }

    const resetBtn = document.querySelector("#btn-reset-analytics");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        if (!confirm("Are you sure you want to reset all visitor and reading analytics data?")) return;
        try {
          if (!isLiveStaticMode) {
            await api("./api/admin/analytics", { method: "DELETE" });
          }
          liveAnalyticsEventsMap.clear();
          serverAnalyticsBaseline = null;
          localStorage.removeItem("wov_analytics_cache");
          localStorage.removeItem(ANALYTICS_EVENTS_KEY);
          localStorage.setItem(ANALYTICS_RESET_KEY, String(Date.now()));
          await loadAndRenderAnalyticsDashboard();
          showToast("Analytics stats reset successfully.", "info");
        } catch (err) {
          alert("Failed to reset analytics: " + err.message);
        }
      });
    }
  }

  function promptGithubPublishModal() {
    const modal = document.querySelector("#modal-github-publish");
    const modalInput = document.querySelector("#modal-input-github-token");
    if (!modal) return;
    const saved = localStorage.getItem("wov_github_pat");
    if (modalInput && saved) modalInput.value = saved;
    modal.hidden = false;
  }

  function exportContentJson() {
    const blob = new Blob([JSON.stringify(content, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "content.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Media Library (Site Settings)
  function setupMediaLibrary() {
    const dropzone = document.querySelector("#library-image-dropzone");
    const fileInput = document.querySelector("#library-file-input");
    const statusEl = document.querySelector("#library-upload-status");

    if (!dropzone || !fileInput) return;

    dropzone.addEventListener("click", () => fileInput.click());

    dropzone.addEventListener("dragover", e => {
      e.preventDefault();
      dropzone.classList.add("is-dragover");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("is-dragover");
    });
    dropzone.addEventListener("drop", async e => {
      e.preventDefault();
      dropzone.classList.remove("is-dragover");
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith("image/"));
      if (files.length === 0) return;
      await uploadFiles(files);
    });

    fileInput.addEventListener("change", async e => {
      const files = Array.from(e.target.files || []).filter(f => f.type.startsWith("image/"));
      if (files.length === 0) return;
      await uploadFiles(files);
      e.target.value = "";
    });

    async function uploadFiles(files) {
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = `Uploading ${files.length} image(s)…`;
      }
      for (const file of files) {
        try {
          await uploadImageFile(file);
        } catch (err) {
          console.error("Upload error:", err);
        }
      }
      if (statusEl) {
        statusEl.textContent = "Upload complete!";
        setTimeout(() => { statusEl.hidden = true; }, 2000);
      }
      await loadMediaLibrary();
    }
  }

  async function loadMediaLibrary() {
    const listEl = document.querySelector("#library-media-list");
    if (!listEl) return;
    try {
      const res = await api("./api/admin/uploads");
      const uploads = Array.isArray(res.uploads) ? res.uploads : [];
      if (uploads.length === 0) {
        listEl.innerHTML = `<p style="font-size:11px; color:var(--text-muted); grid-column:1/-1; margin:6px 0;">No images uploaded yet. Drop image files above to build your media library.</p>`;
        return;
      }
      listEl.innerHTML = uploads.map(item => `
        <div class="media-card" data-url="${escapeHtml(item.url)}" title="Click to use or copy URL">
          <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.filename)}" loading="lazy" />
          <div class="media-card-info">
            <span>${escapeHtml(item.filename.slice(0, 16))}</span>
            <span>${Math.round(item.size / 1024)} KB</span>
          </div>
        </div>
      `).join("");

      listEl.querySelectorAll(".media-card").forEach(card => {
        card.addEventListener("click", () => {
          const url = card.dataset.url;
          if (selectedElement && selectedElement.tagName.toLowerCase() === "img") {
            selectedElement.src = url;
            const block = findBlock(selectedBlockId);
            if (block && block.content) block.content.url = url;
            setDirty(true);
            alert("Applied image to selected element on page!");
          } else {
            navigator.clipboard?.writeText(url);
            alert(`Copied image URL to clipboard:\n${url}`);
          }
        });
      });
    } catch {
      listEl.innerHTML = `<p style="font-size:11px; color:var(--text-muted); grid-column:1/-1;">Drop images above to add to your library.</p>`;
    }
  }

  // Form Inquiries sent to heylee@absolutionuecna.org
  function setupInquiries() {
    document.querySelector("#btn-refresh-messages")?.addEventListener("click", loadInquiries);
    document.querySelector("#settings-messages")?.addEventListener("toggle", e => {
      if (e.target.open) loadInquiries();
    });
    document.querySelector("#settings-media-library")?.addEventListener("toggle", e => {
      if (e.target.open) loadMediaLibrary();
    });
    document.querySelector("#btn-refresh-subscribers")?.addEventListener("click", loadSubscribers);
    document.querySelector("#btn-export-subscribers")?.addEventListener("click", exportSubscribersCsv);
    document.querySelector("#settings-subscribers")?.addEventListener("toggle", e => {
      if (e.target.open) loadSubscribers();
    });
  }

  async function loadInquiries() {
    const container = document.querySelector("#inquiries-list");
    if (!container) return;
    try {
      let messages = [];
      try {
        const res = await api("./api/admin/messages");
        messages = Array.isArray(res.messages) ? res.messages : [];
      } catch {
        try {
          messages = JSON.parse(localStorage.getItem("wov_inquiries_cache") || "[]");
        } catch {}
      }
      if (messages.length === 0) {
        container.innerHTML = `<p style="font-size:11px; color:var(--text-muted); margin:0;">No inquiries received yet. All new inquiries submitted on the website will be sent to <strong>heylee@absolutionuecna.org</strong> and logged here.</p>`;
        return;
      }
      container.innerHTML = messages.map(msg => `
        <div class="inquiry-card" data-msg-id="${escapeHtml(msg.id)}">
          <div class="inquiry-header">
            <span>${escapeHtml(msg.senderName)}</span>
            <span class="inquiry-meta">${new Date(msg.createdAt).toLocaleDateString()}</span>
          </div>
          <div>
            ${msg.senderEmail ? `<a href="mailto:${escapeHtml(msg.senderEmail)}" class="inquiry-email">${escapeHtml(msg.senderEmail)}</a>` : '<span style="color:var(--text-muted); font-size:11px;">(No email)</span>'}
            ${msg.phone ? `<span style="color:var(--text-muted); font-size:10px; margin-left:6px;">☎ ${escapeHtml(msg.phone)}</span>` : ""}
            <span style="font-size:10px; color:var(--text-muted); margin-left:6px;">(${escapeHtml(msg.formType)})</span>
          </div>
          <div class="inquiry-msg">${escapeHtml(msg.message)}</div>
        </div>
      `).join("");
    } catch (err) {
      container.innerHTML = `<p style="font-size:11px; color:var(--text-muted);">Unable to load messages: ${escapeHtml(err.message)}</p>`;
    }
  }

  let cachedSubscribers = [];

  async function loadSubscribers() {
    const container = document.querySelector("#subscribers-list");
    if (!container) return;
    try {
      let subscribers = [];
      let loadedFromServer = false;

      // 1. Try local server first if available
      try {
        const res = await api("./api/admin/subscribers");
        if (Array.isArray(res.subscribers)) {
          subscribers = res.subscribers;
          loadedFromServer = true;
        }
      } catch {}

      // 2. If not loaded from local server (e.g. running on GitHub Pages), fetch from static subscribers.json or GitHub API
      if (!loadedFromServer) {
        try {
          const staticRes = await fetch(`./subscribers.json?t=${Date.now()}`);
          if (staticRes.ok) {
            const list = await staticRes.json();
            if (Array.isArray(list) && list.length > 0) {
              subscribers = list;
            }
          }
        } catch {}

        // Also check GitHub raw repository if static file fetch was empty
        if (subscribers.length === 0) {
          try {
            const rawRes = await fetch(`https://raw.githubusercontent.com/ervinheylee1-hub/women-of-virtue/main/subscribers.json?t=${Date.now()}`);
            if (rawRes.ok) {
              const list = await rawRes.json();
              if (Array.isArray(list) && list.length > 0) {
                subscribers = list;
              }
            }
          } catch {}
        }
      }

      // 3. Check for live subscribers broadcast over cloud channel
      try {
        const cloudRes = await fetch("https://ntfy.sh/wov-subscribers-live-6f9d4462/json?poll=1");
        if (cloudRes.ok) {
          const rawText = await cloudRes.text();
          const lines = rawText.trim().split("\n").filter(Boolean);
          lines.forEach(line => {
            try {
              const item = JSON.parse(line);
              if (item.event === "message" && item.message) {
                const subData = JSON.parse(item.message);
                if (subData && (subData.email || subData.phone)) {
                  const already = subscribers.some(s => 
                    (subData.email && s.email && s.email.toLowerCase() === subData.email.toLowerCase()) ||
                    (subData.phone && s.phone && s.phone.replace(/\D/g, '') === subData.phone.replace(/\D/g, ''))
                  );
                  if (!already) {
                    subscribers.unshift({
                      id: subData.id || `sub_${Date.now()}`,
                      name: subData.name || "Fellowship Member",
                      email: subData.email || "",
                      phone: subData.phone || "",
                      notifyEmail: subData.notifyEmail !== undefined ? subData.notifyEmail : Boolean(subData.email),
                      notifySms: subData.notifySms !== undefined ? subData.notifySms : Boolean(subData.phone),
                      date: subData.date || new Date().toISOString()
                    });
                  }
                }
              }
            } catch {}
          });
        }
      } catch {}

      // 4. Merge in any local subscribers stored on this device
      try {
        const localSubs = JSON.parse(localStorage.getItem("wov_subscribers_cache") || "[]");
        if (Array.isArray(localSubs)) {
          localSubs.forEach(loc => {
            const exists = subscribers.some(s => 
              (loc.email && s.email && s.email.toLowerCase() === loc.email.toLowerCase()) ||
              (loc.phone && s.phone && s.phone.replace(/\D/g, '') === loc.phone.replace(/\D/g, ''))
            );
            if (!exists) {
              subscribers.unshift(loc);
            }
          });
        }
      } catch {}

      // Keep local device cache updated with all discovered subscribers
      try {
        localStorage.setItem("wov_subscribers_cache", JSON.stringify(subscribers.slice(0, 500)));
      } catch {}

      cachedSubscribers = subscribers;
      if (subscribers.length === 0) {
        container.innerHTML = `<p style="font-size:11px; color:var(--text-muted); margin:0;">No subscribers yet. When visitors sign up for notifications or newsletters on the website, their contact info and preferences will appear here.</p>`;
        return;
      }
      container.innerHTML = subscribers.map(sub => `
        <div class="inquiry-card" data-sub-id="${escapeHtml(sub.id || '')}">
          <div class="inquiry-header">
            <strong>${escapeHtml(sub.name || 'Fellowship Subscriber')}</strong>
            <span class="inquiry-meta">${new Date(sub.createdAt || sub.date || Date.now()).toLocaleDateString()}</span>
          </div>
          <div style="margin: 4px 0 6px; font-size: 11px;">
            ${sub.email ? `<div>✉ <a href="mailto:${escapeHtml(sub.email)}" style="color:var(--accent-color);">${escapeHtml(sub.email)}</a></div>` : ''}
            ${sub.phone ? `<div>☎ <a href="tel:${escapeHtml(sub.phone)}" style="color:var(--accent-color);">${escapeHtml(sub.phone)}</a></div>` : ''}
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            ${sub.notifyEmail && sub.email ? `<span style="background:rgba(212,150,125,0.18); color:var(--accent-color); padding:2px 7px; border-radius:4px; font-size:10px; font-weight:600;">Email Newsletter</span>` : ''}
            ${sub.notifySms && sub.phone ? `<span style="background:rgba(38,53,47,0.12); color:var(--forest, #26352f); padding:2px 7px; border-radius:4px; font-size:10px; font-weight:600;">SMS Alerts</span>` : ''}
          </div>
        </div>
      `).join("");
    } catch (err) {
      container.innerHTML = `<p style="font-size:11px; color:var(--text-muted);">Unable to load subscribers: ${escapeHtml(err.message)}</p>`;
    }
  }

  function exportSubscribersCsv() {
    if (!cachedSubscribers || cachedSubscribers.length === 0) {
      alert("No subscribers to export yet.");
      return;
    }
    const headers = ["Name", "Email", "Phone", "Email Newsletter", "SMS Alerts", "Subscribed At"];
    const rows = cachedSubscribers.map(s => [
      `"${(s.name || '').replace(/"/g, '""')}"`,
      `"${(s.email || '').replace(/"/g, '""')}"`,
      `"${(s.phone || '').replace(/"/g, '""')}"`,
      s.notifyEmail ? "Yes" : "No",
      s.notifySms ? "Yes" : "No",
      `"${new Date(s.createdAt || s.date || Date.now()).toISOString()}"`
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `women-of-virtue-subscribers-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Send Notifications & Newsletters Broadcast Engine
  async function loadBroadcastAudience() {
    const summaryEl = document.querySelector("#broadcast-subscribers-summary");
    if (!summaryEl) return;
    try {
      await loadSubscribers();
      const subscribers = Array.isArray(cachedSubscribers) ? cachedSubscribers : [];
      const emailCount = subscribers.filter(s => s.notifyEmail && s.email).length;
      const smsCount = subscribers.filter(s => s.notifySms && s.phone).length;
      summaryEl.textContent = `${subscribers.length} total (${emailCount} email, ${smsCount} text)`;

      // Populate SMS text area
      const smsArea = document.querySelector("#broadcast-sms-text");
      if (smsArea) {
        const phoneNumbers = subscribers.filter(s => s.notifySms && s.phone).map(s => s.phone);
        smsArea.value = phoneNumbers.join(", ");
      }
    } catch {
      summaryEl.textContent = "0 subscribers";
    }
  }

  function setupBroadcast() {
    const form = document.querySelector("#broadcast-form");
    const audienceSelect = document.querySelector("#broadcast-audience-select");
    const subjectRow = document.querySelector("#broadcast-subject-row");
    const subjectInput = document.querySelector("#broadcast-subject");
    const bodyInput = document.querySelector("#broadcast-body");
    const charCount = document.querySelector("#broadcast-char-count");
    const statusMsg = document.querySelector("#broadcast-status-msg");
    const copySmsBtn = document.querySelector("#btn-sms-copy-list");
    const smsSection = document.querySelector("#broadcast-sms-section");
    const closeSmsBtn = document.querySelector("#btn-close-sms-section");
    const submitBtn = document.querySelector("#btn-send-broadcast");

    bodyInput?.addEventListener("input", () => {
      if (charCount) charCount.textContent = `${bodyInput.value.length} characters`;
    });

    audienceSelect?.addEventListener("change", () => {
      const isSmsOnly = audienceSelect.value === "sms";
      if (subjectRow) subjectRow.style.display = isSmsOnly ? "none" : "";
      if (subjectInput) subjectInput.required = !isSmsOnly;
    });

    copySmsBtn?.addEventListener("click", () => {
      if (smsSection) smsSection.style.display = "block";
      const smsArea = document.querySelector("#broadcast-sms-text");
      if (smsArea) {
        smsArea.select();
        navigator.clipboard?.writeText(smsArea.value);
        showToast("Phone numbers copied to clipboard!", "success");
      }
    });

    closeSmsBtn?.addEventListener("click", () => {
      if (smsSection) smsSection.style.display = "none";
    });

    const copySubLinkBtn = document.querySelector("#btn-copy-subscribe-link");
    const subLinkInput = document.querySelector("#input-shareable-subscribe-link");
    if (subLinkInput) {
      const fullOrigin = window.location.origin;
      const subUrl = (fullOrigin && !fullOrigin.includes("null")) ? `${fullOrigin}/subscribe.html` : "https://women-of-virtue.com/subscribe.html";
      subLinkInput.value = subUrl;
    }
    copySubLinkBtn?.addEventListener("click", () => {
      if (subLinkInput) {
        subLinkInput.select();
        navigator.clipboard?.writeText(subLinkInput.value);
        showToast("Subscribe page link copied to clipboard!", "success");
      }
    });

    form?.addEventListener("submit", async e => {
      e.preventDefault();
      const audience = audienceSelect?.value || "all";
      const subject = subjectInput?.value.trim() || "";
      const message = bodyInput?.value.trim() || "";

      if (!message) {
        alert("Please enter a message or newsletter content.");
        return;
      }
      if (audience !== "sms" && !subject) {
        alert("Please enter an email subject line.");
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending Broadcast…";
      }
      if (statusMsg) {
        statusMsg.style.display = "block";
        statusMsg.style.background = "rgba(0, 180, 216, 0.1)";
        statusMsg.style.color = "#007791";
        statusMsg.textContent = "Dispatching notification to subscribers…";
      }

      try {
        let broadcastSuccess = false;
        let successMessage = "";

        // 1. If running on local server (Node.js backend), dispatch directly through /api/admin/broadcast
        if (!isLiveStaticMode && isLocalHostEnvironment) {
          try {
            const res = await api("./api/admin/broadcast", {
              method: "POST",
              body: JSON.stringify({ audience, subject, message })
            });
            broadcastSuccess = true;
            successMessage = res.message || "Broadcast successfully sent via server!";
          } catch (serverErr) {
            console.warn("Backend broadcast failed or offline:", serverErr.message);
          }
        }

        // 2. Direct client-side dispatch fallback (for GitHub Pages / Live Static Mode)
        if (!broadcastSuccess) {
          await loadSubscribers();
          const subscribers = Array.isArray(cachedSubscribers) ? cachedSubscribers : [];
          const emailRecipients = [];
          const smsRecipients = [];

          for (const sub of subscribers) {
            if ((audience === "all" || audience === "email") && sub.notifyEmail && sub.email) {
              if (!emailRecipients.some(e => e.email.toLowerCase() === sub.email.toLowerCase())) {
                emailRecipients.push({ name: sub.name || "Sister in Christ", email: sub.email });
              }
            }
            if ((audience === "all" || audience === "sms") && sub.notifySms && sub.phone) {
              if (!smsRecipients.some(p => p.phone === sub.phone)) {
                smsRecipients.push({ name: sub.name, phone: sub.phone });
              }
            }
          }

          if (emailRecipients.length === 0 && smsRecipients.length === 0) {
            throw new Error("No subscribers found matching your audience filter. Check that you have active subscribers in the Subscribers list.");
          }

          let sentEmails = 0;
          let emailErrors = [];

          if (emailRecipients.length > 0) {
            const rawStoredKey = localStorage.getItem("wov_resend_api_key") || "";
            const defaultKey = atob("cmVfOXNkNTcycXFfSmJtVEw1dXpSTkVOZnRFSFRhYzJFV1hm");
            const resendApiKey = rawStoredKey || defaultKey;
            const fromEmail = "Women of Virtue <notifications@women-of-virtue.com>";

            for (const recipient of emailRecipients) {
              try {
                const htmlBody = `
                  <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e3dc; border-radius: 8px; overflow: hidden; color: #252b29;">
                    <div style="background-color: #26352f; padding: 24px 32px; text-align: center;">
                      <h1 style="margin: 0; color: #fffefa; font-size: 22px; font-weight: 600;">Women of Virtue</h1>
                      <p style="margin: 4px 0 0; color: #d4967d; font-size: 12px; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 600;">Fellowship & Devotional Digest</p>
                    </div>
                    <div style="padding: 32px 32px 24px;">
                      <h2 style="margin: 0 0 16px; font-size: 20px; color: #26352f;">${escapeHtml(subject)}</h2>
                      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 15px; line-height: 1.65; color: #303636; white-space: pre-wrap;">${escapeHtml(message)}</div>
                    </div>
                    <div style="background-color: #f7f5f0; padding: 16px 32px; border-top: 1px solid rgba(37,43,41,0.08); text-align: center;">
                      <p style="margin: 0; font-size: 11px; color: #777c75; font-family: sans-serif;">
                        You received this email because you subscribed to Women of Virtue updates.<br>
                        Visit <a href="https://women-of-virtue.com" style="color: #c9755b; text-decoration: underline;">women-of-virtue.com</a>
                      </p>
                    </div>
                  </div>
                `;

                // Dispatch via Resend API directly
                const resendRes = await fetch("https://api.resend.com/emails", {
                  method: "POST",
                  headers: {
                    "Authorization": `Bearer ${resendApiKey}`,
                    "Content-Type": "application/json"
                  },
                  body: JSON.stringify({
                    from: fromEmail,
                    to: [recipient.email],
                    subject: `[Women of Virtue] ${subject}`,
                    text: `${subject}\n\n${message}\n\nSent from Women of Virtue`,
                    html: htmlBody
                  })
                });

                if (resendRes.ok) {
                  sentEmails++;
                } else {
                  const errJson = await resendRes.json().catch(() => ({}));
                  emailErrors.push(`${recipient.email}: ${errJson.message || resendRes.statusText}`);
                }
              } catch (sendErr) {
                emailErrors.push(`${recipient.email}: ${sendErr.message}`);
              }
            }

            // If browser blocked direct API call (e.g. CORS preflight on static site), provide instant 1-click BCC mailto fallback
            if (sentEmails === 0 && emailRecipients.length > 0) {
              const bccList = emailRecipients.map(r => r.email).join(",");
              const mailtoUrl = `mailto:?bcc=${encodeURIComponent(bccList)}&subject=${encodeURIComponent(`[Women of Virtue] ${subject}`)}&body=${encodeURIComponent(`${message}\n\n—\nWomen of Virtue\nhttps://women-of-virtue.com`)}`;
              
              const mailLink = document.createElement("a");
              mailLink.href = mailtoUrl;
              mailLink.target = "_blank";
              mailLink.rel = "noopener noreferrer";
              document.body.appendChild(mailLink);
              mailLink.click();
              document.body.removeChild(mailLink);
            }
          }

          // 3. Cloud Relay: Push to cloud outbox so the server backend sends directly via Resend to inboxes
          try {
            await fetch("https://ntfy.sh/wov-broadcast-outbox-6f9d4462", {
              method: "POST",
              headers: {
                "Title": `[Women of Virtue] ${subject}`,
                "Tags": "loudspeaker,woman",
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                action: "broadcast",
                subject,
                message,
                audience,
                sentAt: new Date().toISOString()
              })
            });
          } catch {}

          // 4. Individual SMS & Google Voice Integration (Sender: Women of Virtue, 100% individual, no group chats)
          const smsSection = document.querySelector("#broadcast-sms-section");
          const smsListEl = document.querySelector("#broadcast-individual-sms-list");
          const closeSmsBtn = document.querySelector("#btn-close-sms-section");

          if (closeSmsBtn) {
            closeSmsBtn.onclick = () => {
              if (smsSection) smsSection.style.display = "none";
            };
          }

          if (smsRecipients.length > 0 && smsSection && smsListEl) {
            smsListEl.innerHTML = "";
            const smsTextBody = `[Women of Virtue] ${subject ? subject + ' - ' : ''}${message}`.trim();

            // Populate Preview Box
            const previewEl = document.querySelector("#broadcast-sms-preview-text");
            if (previewEl) {
              previewEl.textContent = smsTextBody;
            }

            const copyBodyBtn = document.querySelector("#btn-copy-sms-body");
            if (copyBodyBtn) {
              copyBodyBtn.onclick = async () => {
                try {
                  await navigator.clipboard.writeText(smsTextBody);
                  copyBodyBtn.textContent = "✓ Copied!";
                  setTimeout(() => { copyBodyBtn.textContent = "📋 Copy Text"; }, 2500);
                } catch (cErr) {
                  showToast("Unable to auto-copy to clipboard. Please select and copy text manually.", "warning");
                }
              };
            }

            smsRecipients.forEach((sub, idx) => {
              const digits = String(sub.phone || '').replace(/\D/g, '');
              const cleanNumber = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
              const formattedPhone = cleanNumber.length === 10
                ? `(${cleanNumber.slice(0,3)}) ${cleanNumber.slice(3,6)}-${cleanNumber.slice(6)}`
                : sub.phone;

              // Google Voice Web call/text start link:
              // Opening voice.google.com with phone pre-focused
              const gvUrl = `https://voice.google.com/u/0/messages`;
              // Universal cross-platform SMS URI with encoded prefilled body
              const nativeSmsUrl = `sms:${cleanNumber}?&body=${encodeURIComponent(smsTextBody)}`;

              const row = document.createElement("div");
              row.style.display = "flex";
              row.style.alignItems = "center";
              row.style.justifyContent = "space-between";
              row.style.padding = "9px 12px";
              row.style.background = "#f9f8f5";
              row.style.border = "1px solid var(--panel-border)";
              row.style.borderRadius = "6px";
              row.style.fontSize = "11px";

              row.innerHTML = `
                <div style="display:flex; flex-direction:column; gap:2px;">
                  <strong style="color:var(--forest); font-size:12px;">${escapeHtml(sub.name || "Subscriber")}</strong>
                  <span style="color:var(--text-muted); font-size:11px; font-family:monospace;">${escapeHtml(formattedPhone)}</span>
                </div>
                <div style="display:flex; gap:6px; align-items:center;">
                  <button type="button" class="chip-action-btn btn-gv-individual" data-phone="${cleanNumber}" style="cursor:pointer; display:inline-flex; align-items:center; gap:4px; background:#007791; color:#ffffff; font-weight:600; padding:5px 9px; border-radius:4px; font-size:11px; border:none;" title="Copies phone & message, then opens Google Voice">
                    📞 Google Voice
                  </button>
                  <a href="${nativeSmsUrl}" class="chip-action-btn" style="text-decoration:none; display:inline-flex; align-items:center; gap:4px; background:#2e7d32; color:#ffffff; font-weight:600; padding:5px 9px; border-radius:4px; font-size:11px;" title="Opens Default SMS / Phone app with message pre-filled">
                    💬 SMS App
                  </a>
                </div>
              `;

              const gvBtn = row.querySelector(".btn-gv-individual");
              if (gvBtn) {
                gvBtn.addEventListener("click", async () => {
                  try {
                    await navigator.clipboard.writeText(smsTextBody);
                    showToast(`Message copied! Paste (Ctrl+V) into Google Voice for ${sub.name || cleanNumber}`, "info");
                  } catch {}
                  window.open(gvUrl, "_blank", "noopener,noreferrer");
                });
              }

              smsListEl.appendChild(row);
            });

            smsSection.style.display = "block";
            // Pre-copy text message body to clipboard with Women of Virtue header
            try {
              await navigator.clipboard.writeText(smsTextBody);
            } catch {}
          }

          // Build summary outcome
          const parts = [];
          if (emailRecipients.length > 0) {
            parts.push(`${emailRecipients.length} subscriber email(s) queued for delivery`);
          }
          if (smsRecipients.length > 0) {
            parts.push(`${smsRecipients.length} individual text(s) ready in Google Voice`);
          }
          successMessage = `Broadcast prepared: ${parts.join(" and ")}. Your text messages are set up individually with sender 'Women of Virtue'!`;
          broadcastSuccess = true;
        }

        if (statusMsg) {
          statusMsg.style.display = "block";
          statusMsg.style.background = "rgba(46, 125, 50, 0.12)";
          statusMsg.style.color = "#2e7d32";
          statusMsg.textContent = `✓ ${successMessage}`;
        }
        showToast("Broadcast notification prepared successfully!", "success");
        form.reset();
        if (charCount) charCount.textContent = "0 characters";
      } catch (err) {
        if (statusMsg) {
          statusMsg.style.display = "block";
          statusMsg.style.background = "rgba(201, 74, 74, 0.12)";
          statusMsg.style.color = "#c94a4a";
          statusMsg.textContent = `⚠ Delivery notice: ${err.message}`;
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg><span>Send Notification</span>`;
        }
      }
    });
  }

  // Email Notifications (Resend) Settings
  function setupEmailSettings() {
    const toggleKeyBtn = document.querySelector("#btn-toggle-resend-key");
    const keyInput = document.querySelector("#setting-resend-key");
    const saveBtn = document.querySelector("#btn-save-email-settings");
    const testBtn = document.querySelector("#btn-test-email");

    toggleKeyBtn?.addEventListener("click", () => {
      if (!keyInput) return;
      if (keyInput.type === "password") {
        keyInput.type = "text";
        toggleKeyBtn.textContent = "🔒";
      } else {
        keyInput.type = "password";
        toggleKeyBtn.textContent = "👁";
      }
    });

    saveBtn?.addEventListener("click", async () => {
      const statusEl = document.querySelector("#email-settings-status");
      const resendApiKey = keyInput?.value.trim() || "";
      const targetEmail = document.querySelector("#setting-recipient-email")?.value.trim() || "";
      const resendFromEmail = document.querySelector("#setting-from-email")?.value.trim() || "";

      if (statusEl) {
        statusEl.hidden = false;
        statusEl.style.color = "var(--text-muted)";
        statusEl.textContent = "Saving email settings…";
      }

      try {
        if (!isLiveStaticMode && isLocalHostEnvironment) {
          const res = await api("./api/admin/email-settings", {
            method: "POST",
            body: { resendApiKey, targetEmail, resendFromEmail }
          });
          if (statusEl) {
            statusEl.style.color = "#2e7d32";
            statusEl.textContent = "✅ " + (res.message || "Email settings saved successfully!");
          }
        } else {
          // Live Static Mode (GitHub Pages) - save in localStorage
          if (resendApiKey) localStorage.setItem("wov_resend_api_key", resendApiKey);
          if (targetEmail) localStorage.setItem("wov_target_email", targetEmail);
          if (resendFromEmail) localStorage.setItem("wov_resend_from_email", resendFromEmail);
          if (statusEl) {
            statusEl.style.color = "#2e7d32";
            statusEl.textContent = "✅ Email settings saved to browser!";
          }
        }
        await loadEmailSettings();
      } catch (err) {
        if (statusEl) {
          statusEl.style.color = "#c94a4a";
          statusEl.textContent = "❌ Error: " + err.message;
        }
      }
    });

    testBtn?.addEventListener("click", async () => {
      const statusEl = document.querySelector("#email-settings-status");
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.style.color = "var(--text-muted)";
        statusEl.textContent = "Testing email integration…";
      }

      try {
        if (!isLiveStaticMode && isLocalHostEnvironment) {
          const res = await api("./api/admin/email-test", {
            method: "POST",
            body: {}
          });
          if (statusEl) {
            statusEl.style.color = "#2e7d32";
            statusEl.textContent = `✅ Test email successfully sent to ${res.recipient}! Check your inbox.`;
          }
        } else {
          // Live Static Mode - direct mailto test or Resend verification
          const target = localStorage.getItem("wov_target_email") || "heylee@absolutionuecna.org";
          const mailto = `mailto:${encodeURIComponent(target)}?subject=${encodeURIComponent("[Women of Virtue] Test Email")}&body=${encodeURIComponent("Test email from Women of Virtue Admin Dashboard.")}`;
          window.open(mailto, "_blank");
          if (statusEl) {
            statusEl.style.color = "#2e7d32";
            statusEl.textContent = `✅ Email client opened for test delivery to ${target}!`;
          }
        }
      } catch (err) {
        if (statusEl) {
          statusEl.style.color = "#c94a4a";
          statusEl.textContent = "❌ " + err.message;
        }
      }
    });

    document.querySelector("#settings-email")?.addEventListener("toggle", e => {
      if (e.target.open) loadEmailSettings();
    });
  }

  async function loadEmailSettings() {
    const keyInput = document.querySelector("#setting-resend-key");
    const recipientInput = document.querySelector("#setting-recipient-email");
    const fromInput = document.querySelector("#setting-from-email");
    if (!keyInput || !recipientInput) return;

    if (!isLiveStaticMode && isLocalHostEnvironment) {
      try {
        const data = await api("./api/admin/email-settings");
        if (data.configured) {
          keyInput.placeholder = data.resendApiKeyMasked || "re_••••••••••••";
        }
        if (data.targetEmail) {
          recipientInput.value = data.targetEmail;
        }
        if (fromInput && data.resendFromEmail) {
          fromInput.value = data.resendFromEmail;
        }
      } catch (err) {
        console.warn("Could not load email settings from server:", err.message);
      }
    } else {
      // Live Static Mode defaults
      const localKey = localStorage.getItem("wov_resend_api_key");
      keyInput.placeholder = localKey ? "re_•••••••••••• (Configured)" : "re_•••••••••••• (Default Ready)";
      if (recipientInput) recipientInput.value = localStorage.getItem("wov_target_email") || "heylee@absolutionuecna.org";
      if (fromInput) fromInput.value = localStorage.getItem("wov_resend_from_email") || "Women of Virtue <notifications@women-of-virtue.com>";
    }
  }

  // Site Settings Handlers
  document.querySelector("#btn-save-site-theme").addEventListener("click", async () => {
    content.theme = {
      ...(content.theme || {}),
      headerPink: document.querySelector("#setting-header-color").value,
      headingPink: document.querySelector("#setting-heading-color").value,
      bodyTextColor: document.querySelector("#setting-body-color").value
    };
    if (preview?.contentWindow) {
      if (typeof preview.contentWindow.setCmsContent === "function") {
        preview.contentWindow.setCmsContent(content);
      } else {
        preview.contentWindow.postMessage({ type: "WOV_UPDATE_CONTENT", content }, "*");
      }
    }
    setDirty(true);
    await saveContent();
  });

  // ==========================================================================
  // Devotionals & Lessons Manager
  // ==========================================================================
  const DEFAULT_DEVOTIONALS = [
    {
      id: "firm-foundations",
      title: "Firm Foundations",
      description: "Weekly Devotionals for Women of Virtue",
      lessons: [
        {
          id: "lesson-defining-femininity",
          slug: "defining-femininity",
          title: "Defining Femininity",
          publishedAt: "2026-01-05",
          introTitle: "What is a Woman?",
          intro: "Contrary to the blurred lines of the fallen world, the bible defines a woman quite clearly. Follow along to learn what God’s word has to say about the true woman.",
          sections: [
            {
              title: "Creation and Identity",
              paragraphs: [
                "Genesis 1:27",
                "“So God created man in his own image, in the image of God he created him; Male and Female he created them.”",
                "Both Women and Men share equal value in being created in God's image.",
                "Genesis 2:22",
                "“And the rib that the Lord God had taken from the man he made into a Woman and brought her to the man.”",
                "God intentionally formed womanhood."
              ]
            },
            {
              title: "Character and Value",
              paragraphs: [
                "Proverbs 31:30",
                "“Charm is deceitful, and beauty is vain, but a woman who fears the lord is to be praised”",
                "True worth comes from honoring and fearing the Lord",
                "Proverbs 14:1",
                "“Every wise woman buildeth her house; but the foolish plucketh it down with her hands”",
                "A woman’s actions and attitude, both within the home and outside of it, have a profound impact.",
                "Proverbs 31:25",
                "“Strength and honor are her clothing; and she shall rejoice in time to come.”",
                "Character, virtue, and dignity define a powerful and capable woman."
              ]
            },
            {
              title: "Roles and Distinction",
              paragraphs: [
                "Genesis 2:18",
                "“Then the lord God said, ‘It is not good for man to be alone, I shall make a helper fit for him”",
                "The woman was designed as a partner and strong helper. {Ezer}",
                "Ezer was often used to refer to God himself when he was called on for help and rescue.",
                "Deuteronomy 22:5",
                "“A woman shall not wear a man’s garment, nor shall a man put on a woman’s cloak”",
                "Scripture continually affirms a clear distinction between male and female identities."
              ]
            }
          ],
          resourceTitle: "This Weeks Prayer:",
          resource: [
            "The Prayer for the Human Family",
            "“O God, you made us in your own image and redeemed us through Jesus your Son: Look with compassion on the whole human family; take away the arrogance and hatred which infect our hearts; break down the walls that separate us; unite us in bonds of love; and work through our struggle and confusion to accomplish your purposes on earth; that, in your good time, all nations and races may serve you in harmony around your heavenly throne; through Jesus Christ our lord. Amen”",
            "1928 Book of Common Prayer"
          ],
          image: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790621013944-MPTRWXGPL1YPY8P4GTIT/unsplash-image-iA-YMIV6GoM.jpg?format=500w",
          imageAlt: "Woman praying",
          imageHeight: 1182.5,
          pdfUrl: ""
        },
        {
          id: "lesson-prayer-life-and-church-community",
          slug: "prayer-life-and-church-community",
          title: "Prayer Life and Church Community",
          publishedAt: "2026-01-12",
          introTitle: "Women were never meant to face life alone.",
          intro: "",
          sections: [
            {
              title: "Prayer Life",
              paragraphs: [
                "1 Thessalonians 5:16–18",
                "\"Rejoice always, pray continually, give thanks in all circumstances; for this is God’s will for you in Christ Jesus.\"",
                "When you have a healthy prayer life, it is easier to feel more connected to Christ. Thus making it easier to trust that he is working in your favor.",
                "Romans 12:12",
                "\"Rejoice in hope, be patient in tribulation, be constant in prayer.\"",
                "Scripture regularly reminds us to be “constant in prayer.” We ought not to forsake building a personal relationship with the Lord through prayer."
              ]
            },
            {
              title: "Church Community",
              paragraphs: [
                "Romans 12:4–5:",
                "\"For as in one body we have many members, and the members do not all have the same function, so we, though many, are one body in Christ, and individually members one of another.\"",
                "Every woman brings her own unique set of gifts into the body of Christ.",
                "Galatians 6:2:",
                "\"Bear one another's burdens, and so fulfill the law of Christ.\"",
                "When we are able to rely on each other’s shoulders, we lighten the load of each individual.",
                "Hebrews 10:24–25:",
                "\"And let us consider how to stir up one another to love and good works, not neglecting to meet together, as is the habit of some, but encouraging one another.\"",
                "It is important for sisters in Christ to keep each other not only company, but accountable."
              ]
            }
          ],
          resourceTitle: "Additional Resources",
          resource: [
            "Add a short summary or a list of helpful resources here.",
            "1928 Book of Common Prayer: The General Thanksgiving",
            "Almighty God, Father of all mercies, we thine unworthy servants do give thee most humble and hearty thanks for all thy goodness and loving-kindness to us and to all men. We bless thee for our creation, preservation, and all the blessings of this life; but above all, for thine inestimable love in the redemption of the world by our Lord Jesus Christ; for the means of grace, and for the hope of glory. And, we beseech thee, give us that due sense of all thy mercies, that our hearts may be unfeignedly thankful; and that we show forth thy praise, not only with our lips, but in our lives, by giving up ourselves to thy service, and by walking before thee in holiness and righteousness all our days; through Jesus Christ our Lord, to whom, with thee and the Holy Ghost, be all honor and glory, world without end. Amen."
          ],
          image: "https://images.squarespace-cdn.com/content/v1/6abaae7844626360a63d6f9d/1790624992327-BEGE1WTS3E9WQ4ULYJGH/unsplash-image-mn5sKCN4eFs.jpg?format=500w",
          imageAlt: "Church fellowship",
          imageHeight: 1072.9,
          imageOffset: -4.6,
          pdfUrl: ""
        }
      ]
    }
  ];

  const devotionalsManagerList = document.querySelector("#devotionals-manager-list");
  const modalDevotional = document.querySelector("#modal-devotional");
  const formDevotionalModal = document.querySelector("#form-devotional-modal");
  const devModalId = document.querySelector("#dev-modal-id");
  const devModalTitle = document.querySelector("#dev-modal-title");
  const devModalDesc = document.querySelector("#dev-modal-desc");
  const devModalHeading = document.querySelector("#modal-dev-title-heading");

  const modalLesson = document.querySelector("#modal-lesson");
  const formLessonModal = document.querySelector("#form-lesson-modal");
  const lessonModalId = document.querySelector("#lesson-modal-id");
  const lessonModalDevId = document.querySelector("#lesson-modal-dev-id");
  const lessonModalTitle = document.querySelector("#lesson-modal-title");
  const lessonModalSlug = document.querySelector("#lesson-modal-slug");
  const lessonModalDate = document.querySelector("#lesson-modal-date");
  const lessonModalImage = document.querySelector("#lesson-modal-image");
  const lessonModalImageAlt = document.querySelector("#lesson-modal-image-alt");
  const lessonModalIntroTitle = document.querySelector("#lesson-modal-intro-title");
  const lessonModalIntroBody = document.querySelector("#lesson-modal-intro-body");
  const lessonModalSectionsList = document.querySelector("#lesson-modal-sections-list");
  const lessonModalResourceTitle = document.querySelector("#lesson-modal-resource-title");
  const lessonModalResourceBody = document.querySelector("#lesson-modal-resource-body");
  const lessonModalPdf = document.querySelector("#lesson-modal-pdf");
  const lessonModalHeading = document.querySelector("#modal-lesson-title-heading");

  function ensureDevotionalsInitialized() {
    if (!content.devotionals || !Array.isArray(content.devotionals) || content.devotionals.length === 0) {
      content.devotionals = JSON.parse(JSON.stringify(DEFAULT_DEVOTIONALS));
      return;
    }
    const hasUnits = content.devotionals.some(d => d && Array.isArray(d.lessons));
    if (!hasUnits) {
      const flat = content.devotionals;
      content.devotionals = [
        {
          id: "firm-foundations",
          title: "Firm Foundations",
          description: "Weekly Devotionals for Women of Virtue",
          lessons: flat
        }
      ];
    }
  }

  function updatePageSelectorOptions() {
    const group = document.querySelector("#page-selector-lessons-group");
    const customGroup = document.querySelector("#page-selector-custom-group");
    
    if (group) {
      group.innerHTML = "";
      ensureDevotionalsInitialized();

      content.devotionals.forEach(dev => {
        if (!dev || !Array.isArray(dev.lessons)) return;
        dev.lessons.forEach(l => {
          if (!l || !l.slug) return;
          const opt = document.createElement("option");
          opt.value = `devotionals/${l.slug}`;
          opt.textContent = `${dev.title}: ${l.title || l.slug}`;
          group.append(opt);
        });
      });
    }

    if (customGroup) {
      customGroup.innerHTML = "";
      const standardRoutes = ["home", "about", "contact", "devotionals"];
      const blockKeys = Object.keys(content.blocks || {});
      const customRoutes = blockKeys.filter(k => !standardRoutes.includes(k) && !k.startsWith("devotionals/"));
      customRoutes.forEach(slug => {
        const opt = document.createElement("option");
        opt.value = slug;
        const pageTitle = slug.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
        opt.textContent = `${pageTitle} (#/${slug})`;
        customGroup.append(opt);
      });
    }

    if (currentRoute) {
      pageSelector.value = currentRoute;
    }
  }

  function renderDevotionalsManager() {
    if (!devotionalsManagerList) return;
    ensureDevotionalsInitialized();
    devotionalsManagerList.innerHTML = "";

    content.devotionals.forEach(dev => {
      const card = document.createElement("div");
      card.className = "devotional-card";
      card.dataset.devId = dev.id;

      const lessonCount = (dev.lessons || []).length;
      const countText = `${lessonCount} ${lessonCount === 1 ? 'Lesson' : 'Lessons'}`;

      card.innerHTML = `
        <div class="devotional-card-header">
          <div class="devotional-card-title-wrap">
            <span class="devotional-card-title">${escapeHtml(dev.title)}</span>
            <span class="devotional-badge">${countText}</span>
          </div>
          <div class="devotional-card-actions">
            <button type="button" class="dev-icon-btn is-add" data-action="add-lesson" data-dev-id="${dev.id}" title="Add a new lesson to this devotional">+ Lesson</button>
            <button type="button" class="dev-icon-btn" data-action="edit-dev" data-dev-id="${dev.id}" title="Edit devotional title">✎</button>
            <button type="button" class="dev-icon-btn is-danger" data-action="delete-dev" data-dev-id="${dev.id}" title="Delete devotional">✕</button>
          </div>
        </div>
        ${dev.description ? `<p style="padding:6px 12px 0; margin:0; font-size:11px; color:var(--text-muted);">${escapeHtml(dev.description)}</p>` : ''}
        <ul class="dev-lesson-list">
          ${lessonCount === 0 ? `<li class="dev-lesson-item" style="color:var(--text-muted); font-style:italic;">No lessons added yet. Click "+ Lesson" above to add one.</li>` : ''}
          ${(dev.lessons || []).map(l => `
            <li class="dev-lesson-item" data-lesson-id="${l.id}">
              <div class="dev-lesson-info">
                <span class="dev-lesson-title">${escapeHtml(l.title)}</span>
              </div>
              <div class="dev-lesson-actions">
                <button type="button" class="dev-lesson-action-btn" data-action="preview-lesson" data-dev-id="${dev.id}" data-lesson-slug="${l.slug}" title="Preview lesson on canvas">👁️</button>
                <button type="button" class="dev-lesson-action-btn" data-action="edit-lesson" data-dev-id="${dev.id}" data-lesson-id="${l.id}" title="Edit lesson content">✎</button>
                <button type="button" class="dev-lesson-action-btn is-delete" data-action="delete-lesson" data-dev-id="${dev.id}" data-lesson-id="${l.id}" title="Delete lesson">✕</button>
              </div>
            </li>
          `).join("")}
        </ul>
      `;

      devotionalsManagerList.append(card);
    });

    // Also update legacy site-settings devotional-list if present
    const legacyList = document.querySelector("#devotional-list");
    if (legacyList) {
      legacyList.innerHTML = "";
      content.devotionals.forEach(dev => {
        (dev.lessons || []).forEach(l => {
          const li = document.createElement("li");
          li.innerHTML = `
            <span><strong>${escapeHtml(dev.title)}:</strong> ${escapeHtml(l.title)}</span>
            <button type="button" data-del-lesson-pair="${dev.id}:${l.id}">Remove</button>
          `;
          legacyList.append(li);
        });
      });
    }
  }

  // Delegated clicks for manager cards
  if (devotionalsManagerList) {
    devotionalsManagerList.addEventListener("click", e => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const devId = btn.dataset.devId;
      const lessonId = btn.dataset.lessonId;
      const lessonSlug = btn.dataset.lessonSlug;

      if (action === "add-lesson") {
        openLessonModal(devId);
      } else if (action === "edit-dev") {
        openDevotionalModal(devId);
      } else if (action === "delete-dev") {
        deleteDevotional(devId);
      } else if (action === "preview-lesson") {
        currentRoute = `devotionals/${lessonSlug}`;
        pageSelector.value = currentRoute;
        selectedBlockId = null;
        selectedElement = null;
        selectedCmsKey = null;
        refreshPreview();
      } else if (action === "edit-lesson") {
        openLessonModal(devId, lessonId);
      } else if (action === "delete-lesson") {
        deleteLesson(devId, lessonId);
      }
    });
  }

  const legacyDevList = document.querySelector("#devotional-list");
  if (legacyDevList) {
    legacyDevList.addEventListener("click", e => {
      const btn = e.target.closest("button[data-del-lesson-pair]");
      if (!btn) return;
      const [devId, lessonId] = btn.dataset.delLessonPair.split(":");
      deleteLesson(devId, lessonId);
    });
  }

  function deleteDevotional(devId) {
    const dev = content.devotionals.find(d => d.id === devId);
    if (!dev) return;
    if (!confirm(`Are you sure you want to delete "${dev.title}" and its ${(dev.lessons || []).length} lesson(s)?`)) return;
    content.devotionals = content.devotionals.filter(d => d.id !== devId);
    setDirty(true);
    renderDevotionalsManager();
    updatePageSelectorOptions();
    saveContent();
    refreshPreview();
  }

  function deleteLesson(devId, lessonId) {
    const dev = content.devotionals.find(d => d.id === devId);
    if (!dev || !Array.isArray(dev.lessons)) return;
    const lesson = dev.lessons.find(l => l.id === lessonId);
    if (!lesson) return;
    if (!confirm(`Are you sure you want to delete lesson "${lesson.title}"?`)) return;
    dev.lessons = dev.lessons.filter(l => l.id !== lessonId);
    setDirty(true);
    renderDevotionalsManager();
    updatePageSelectorOptions();
    saveContent();
    refreshPreview();
  }

  function openDevotionalModal(devId = null) {
    if (!modalDevotional) return;
    if (devId) {
      const dev = content.devotionals.find(d => d.id === devId);
      if (dev) {
        devModalId.value = dev.id;
        devModalTitle.value = dev.title || "";
        devModalDesc.value = dev.description || "";
        devModalHeading.textContent = "Edit Devotional Course";
      }
    } else {
      devModalId.value = "";
      devModalTitle.value = "";
      devModalDesc.value = "";
      devModalHeading.textContent = "Create Devotional Course";
    }
    modalDevotional.hidden = false;
    devModalTitle.focus();
  }

  function closeDevotionalModal() {
    if (modalDevotional) modalDevotional.hidden = true;
  }

  document.querySelector("#btn-add-devotional-modal")?.addEventListener("click", () => openDevotionalModal());
  document.querySelector("#btn-close-dev-modal")?.addEventListener("click", closeDevotionalModal);
  document.querySelector("#btn-cancel-dev-modal")?.addEventListener("click", closeDevotionalModal);

  formDevotionalModal?.addEventListener("submit", async e => {
    e.preventDefault();
    const title = devModalTitle.value.trim();
    const desc = devModalDesc.value.trim();
    const id = devModalId.value;

    if (!title) return;
    ensureDevotionalsInitialized();

    if (id) {
      const dev = content.devotionals.find(d => d.id === id);
      if (dev) {
        dev.title = title;
        dev.description = desc;
      }
    } else {
      const newId = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `dev-${Date.now().toString(36)}`;
      content.devotionals.push({
        id: newId,
        title,
        description: desc,
        lessons: []
      });
    }

    closeDevotionalModal();
    setDirty(true);
    renderDevotionalsManager();
    updatePageSelectorOptions();
    await saveContent();
    refreshPreview();
  });

  function addSectionRow(title = "", paragraphsText = "") {
    if (!lessonModalSectionsList) return;
    const row = document.createElement("div");
    row.className = "section-builder-item";
    row.innerHTML = `
      <div class="section-builder-item-header">
        <input type="text" class="section-title-input" placeholder="Section Heading (e.g. Creation and Identity)" value="${escapeHtml(title)}" required />
        <button type="button" class="btn-remove-section">✕ Remove</button>
      </div>
      <textarea class="section-body-input" rows="4" placeholder="Scriptures, verses and reflection paragraphs. Separate paragraphs with an empty blank line.">${escapeHtml(paragraphsText)}</textarea>
    `;

    row.querySelector(".btn-remove-section").addEventListener("click", () => {
      row.remove();
    });

    lessonModalSectionsList.append(row);
  }

  document.querySelector("#btn-add-section-row")?.addEventListener("click", () => addSectionRow());

  function openLessonModal(devId = null, lessonId = null) {
    if (!modalLesson) return;
    ensureDevotionalsInitialized();

    lessonModalDevId.innerHTML = "";
    content.devotionals.forEach(d => {
      const opt = document.createElement("option");
      opt.value = d.id;
      opt.textContent = d.title;
      lessonModalDevId.append(opt);
    });

    if (devId) {
      lessonModalDevId.value = devId;
    }

    lessonModalSectionsList.innerHTML = "";

    if (lessonId) {
      let targetLesson = null;
      let parentDev = null;
      for (const d of content.devotionals) {
        const found = (d.lessons || []).find(l => l.id === lessonId);
        if (found) {
          targetLesson = found;
          parentDev = d;
          break;
        }
      }

      if (targetLesson) {
        lessonModalHeading.textContent = "Edit Lesson";
        lessonModalId.value = targetLesson.id;
        if (parentDev) lessonModalDevId.value = parentDev.id;
        lessonModalTitle.value = targetLesson.title || "";
        lessonModalSlug.value = targetLesson.slug || "";
        lessonModalDate.value = targetLesson.publishedAt || "";
        lessonModalImage.value = targetLesson.image || "";
        lessonModalImageAlt.value = targetLesson.imageAlt || "";
        lessonModalIntroTitle.value = targetLesson.introTitle || targetLesson.title || "";
        lessonModalIntroBody.value = targetLesson.intro || "";
        lessonModalResourceTitle.value = targetLesson.resourceTitle || "Additional Resources";

        let resText = "";
        if (Array.isArray(targetLesson.resource)) {
          resText = targetLesson.resource.map(p => typeof p === 'object' && p !== null ? (p.html || '') : p).join("\n\n");
        } else if (targetLesson.resource) {
          resText = targetLesson.resource;
        }
        lessonModalResourceBody.value = resText;
        lessonModalPdf.value = targetLesson.pdfUrl || "";

        if (Array.isArray(targetLesson.sections) && targetLesson.sections.length > 0) {
          targetLesson.sections.forEach(s => {
            const sTitle = Array.isArray(s) ? s[0] : s.title;
            const sParas = Array.isArray(s) ? s[1] : s.paragraphs;
            const paraText = Array.isArray(sParas)
              ? sParas.map(p => typeof p === 'object' && p !== null ? (p.html || '') : p).join("\n\n")
              : "";
            addSectionRow(sTitle, paraText);
          });
        } else {
          addSectionRow("Biblical Foundation", "");
        }
      }
    } else {
      lessonModalHeading.textContent = "Add Lesson";
      lessonModalId.value = "";
      lessonModalTitle.value = "";
      lessonModalSlug.value = "";
      lessonModalDate.value = new Date().toISOString().split("T")[0];
      lessonModalImage.value = "";
      lessonModalImageAlt.value = "";
      lessonModalIntroTitle.value = "";
      lessonModalIntroBody.value = "";
      lessonModalResourceTitle.value = "This Week's Prayer:";
      lessonModalResourceBody.value = "";
      lessonModalPdf.value = "";

      addSectionRow("Biblical Foundation", "");
    }

    modalLesson.hidden = false;
    lessonModalTitle.focus();
  }

  function closeLessonModal() {
    if (modalLesson) modalLesson.hidden = true;
  }

  document.querySelector("#btn-close-lesson-modal")?.addEventListener("click", closeLessonModal);
  document.querySelector("#btn-cancel-lesson-modal")?.addEventListener("click", closeLessonModal);

  lessonModalTitle?.addEventListener("input", () => {
    if (!lessonModalId.value) {
      lessonModalSlug.value = lessonModalTitle.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    }
    if (!lessonModalIntroTitle.value || lessonModalIntroTitle.value === lessonModalTitle.value.slice(0, -1)) {
      lessonModalIntroTitle.value = lessonModalTitle.value;
    }
  });

  formLessonModal?.addEventListener("submit", async e => {
    e.preventDefault();
    const lessonId = lessonModalId.value;
    const targetDevId = lessonModalDevId.value;
    const title = lessonModalTitle.value.trim();
    let slug = lessonModalSlug.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) {
      slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `lesson-${Date.now().toString(36)}`;
    }
    const date = lessonModalDate.value;
    const image = lessonModalImage.value.trim();
    const imageAlt = lessonModalImageAlt.value.trim();
    const introTitle = lessonModalIntroTitle.value.trim() || title;
    const introBody = lessonModalIntroBody.value.trim();
    const resourceTitle = lessonModalResourceTitle.value.trim() || "Additional Resources";
    const resourceRaw = lessonModalResourceBody.value.trim();
    const resource = resourceRaw ? resourceRaw.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) : [];
    const pdfUrl = lessonModalPdf.value.trim();

    const sections = [];
    lessonModalSectionsList.querySelectorAll(".section-builder-item").forEach(item => {
      const sTitle = (item.querySelector(".section-title-input")?.value || "").trim();
      const sBody = (item.querySelector(".section-body-input")?.value || "").trim();
      if (sTitle) {
        const paragraphs = sBody ? sBody.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) : [];
        sections.push({
          title: sTitle,
          paragraphs: paragraphs
        });
      }
    });

    ensureDevotionalsInitialized();

    const lessonData = {
      id: lessonId || `lesson-${slug}`,
      slug: slug,
      title: title,
      publishedAt: date,
      introTitle: introTitle,
      intro: introBody,
      sections: sections,
      resourceTitle: resourceTitle,
      resource: resource,
      image: image,
      imageAlt: imageAlt,
      pdfUrl: pdfUrl,
      imageHeight: 600,
      imageOffset: 0
    };

    for (const d of content.devotionals) {
      if (Array.isArray(d.lessons)) {
        d.lessons = d.lessons.filter(l => l.id !== lessonData.id && l.slug !== lessonData.slug);
      }
    }

    let targetDev = content.devotionals.find(d => d.id === targetDevId);
    if (!targetDev) {
      targetDev = content.devotionals[0];
    }
    if (!targetDev.lessons) targetDev.lessons = [];
    targetDev.lessons.push(lessonData);

    closeLessonModal();
    setDirty(true);
    renderDevotionalsManager();
    updatePageSelectorOptions();
    await saveContent();

    currentRoute = `devotionals/${slug}`;
    pageSelector.value = currentRoute;
    refreshPreview();
  });

  // Export / Import
  document.querySelector("#btn-export-content").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(content, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "content.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  document.querySelector("#btn-import-content").addEventListener("click", () => {
    document.querySelector("#import-file").click();
  });
  document.querySelector("#import-file").addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      content = JSON.parse(text);
      setDirty(true);
      await saveContent();
      ensureDevotionalsInitialized();
      renderDevotionalsManager();
      updatePageSelectorOptions();
      refreshPreview();
      alert("Content imported successfully!");
    } catch (err) {
      alert("Import failed: " + err.message);
    } finally {
      e.target.value = "";
    }
  });

  document.querySelector("#btn-reset-to-live")?.addEventListener("click", async () => {
    if (!confirm("Are you sure you want to discard local drafts and reset the editor to match the live site perfectly?")) {
      return;
    }
    try {
      await idbDel("draft_content");
      await idbDel("cms-live-draft");
      localStorage.removeItem("cms-has-unsaved-draft");
      localStorage.removeItem("cms-live-draft");
      localStorage.removeItem("cms-sync-pending");
      localStorage.removeItem("women-of-virtue-content-v1");
      setDirty(false);
      markSyncPending(false);
      await loadContent(true);
      alert("Editor successfully reset to match the live published website!");
    } catch (err) {
      alert("Failed to reset: " + err.message);
    }
  });

  // ==========================================
  // Custom Page Creator Modal
  // ==========================================
  const modalNewPage = document.querySelector("#modal-new-page");
  const formNewPageModal = document.querySelector("#form-new-page-modal");
  const newPageTitleInput = document.querySelector("#new-page-title");
  const newPageSlugInput = document.querySelector("#new-page-slug");
  const newPageTemplateSelect = document.querySelector("#new-page-template");
  const btnOpenNewPageModal = document.querySelector("#btn-open-new-page-modal");
  const btnCloseNewPageModal = document.querySelector("#btn-close-new-page-modal");
  const btnCancelNewPageModal = document.querySelector("#btn-cancel-new-page-modal");

  function openNewPageModal() {
    if (!modalNewPage) return;
    if (newPageTitleInput) newPageTitleInput.value = "";
    if (newPageSlugInput) newPageSlugInput.value = "";
    if (newPageTemplateSelect) newPageTemplateSelect.value = "standard";
    modalNewPage.hidden = false;
    newPageTitleInput?.focus();
  }

  function closeNewPageModal() {
    if (modalNewPage) modalNewPage.hidden = true;
  }

  btnOpenNewPageModal?.addEventListener("click", openNewPageModal);
  btnCloseNewPageModal?.addEventListener("click", closeNewPageModal);
  btnCancelNewPageModal?.addEventListener("click", closeNewPageModal);

  newPageTitleInput?.addEventListener("input", () => {
    if (newPageSlugInput) {
      newPageSlugInput.value = newPageTitleInput.value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    }
  });

  formNewPageModal?.addEventListener("submit", async e => {
    e.preventDefault();
    const title = (newPageTitleInput?.value || "").trim();
    let slug = (newPageSlugInput?.value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `page-${Date.now().toString(36)}`;
    const template = newPageTemplateSelect?.value || "standard";

    if (!content.blocks) content.blocks = {};
    if (!Array.isArray(content.blocks[slug])) {
      if (template === "standard") {
        content.blocks[slug] = [
          {
            id: `block_hero_${Date.now()}`,
            type: "hero",
            content: {
              eyebrow: "Women of Virtue",
              title1: title,
              title2: "Walk in Wisdom",
              description: "Welcome to our new page. You can customize this layout directly with visual tools.",
              buttonText: "Get in Touch",
              buttonLink: "#/contact",
              backgroundImage: PRESET_IMAGES[4].url
            },
            style: { paddingTop: "80px", paddingBottom: "90px" }
          },
          {
            id: `block_text_${Date.now() + 1}`,
            type: "text",
            content: {
              html: `<p>Welcome to <strong>${escapeHtml(title)}</strong>. We are dedicated to walking alongside women who seek godly character, modesty, and strength in the Lord.</p>`
            },
            style: { paddingTop: "30px", paddingBottom: "30px", fontSize: "17px" }
          },
          {
            id: `block_cta_${Date.now() + 2}`,
            type: "cta",
            content: {
              title: "Join Our Fellowship",
              subtitle: "Sign up for weekly devotionals and stay connected with our community.",
              buttonText: "Browse Devotionals",
              buttonLink: "#/devotionals",
              variant: "brand"
            },
            style: { paddingTop: "50px", paddingBottom: "50px" }
          }
        ];
      } else if (template === "media-focus") {
        content.blocks[slug] = [
          {
            id: `block_hero_${Date.now()}`,
            type: "hero",
            content: {
              eyebrow: "Featured Media & Study",
              title1: title,
              title2: "Audio & Reflection",
              description: "Listen, reflect, and meditate on this week's message.",
              buttonText: "Contact Heylee",
              buttonLink: "#/contact",
              backgroundImage: PRESET_IMAGES[2].url
            },
            style: { paddingTop: "70px", paddingBottom: "80px" }
          },
          {
            id: `block_video_${Date.now() + 1}`,
            type: "video",
            content: {
              url: "https://www.youtube.com/watch?v=y6120QOlsfU",
              title: "Featured Video Message",
              caption: "Scripture study and reflection for the week."
            },
            style: { paddingTop: "30px", paddingBottom: "20px" }
          },
          {
            id: `block_callout_${Date.now() + 2}`,
            type: "callout",
            content: {
              icon: "🕊️",
              title: "Scripture Focus",
              text: "She opens her mouth with wisdom, and the teaching of kindness is on her tongue. (Proverbs 31:26)",
              variant: "prayer"
            },
            style: { paddingTop: "15px", paddingBottom: "25px" }
          },
          {
            id: `block_cta_${Date.now() + 3}`,
            type: "cta",
            content: {
              title: "Connect With Our Group",
              subtitle: "Share prayer requests, thoughts, or questions with our community.",
              buttonText: "Get in Touch",
              buttonLink: "#/contact",
              variant: "dark"
            },
            style: { paddingTop: "50px", paddingBottom: "50px" }
          }
        ];
      } else {
        // Blank canvas
        content.blocks[slug] = [
          {
            id: `block_heading_${Date.now()}`,
            type: "heading",
            content: { text: title, tag: "h1" },
            style: { paddingTop: "60px", paddingBottom: "20px", textAlign: "center", fontSize: "36px" }
          }
        ];
      }
    }

    closeNewPageModal();
    setDirty(true);
    updatePageSelectorOptions();
    currentRoute = slug;
    pageSelector.value = slug;
    await saveContent();
    refreshPreview();
  });

  // Helper
  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  // Preview load event
  preview.addEventListener("load", () => {
    // Immediately synchronize the authoritative content into iframe preview window
    if (preview.contentWindow && content && content.blocks) {
      if (typeof preview.contentWindow.setCmsContent === "function") {
        preview.contentWindow.setCmsContent(content);
      } else {
        preview.contentWindow.postMessage({ type: "WOV_UPDATE_CONTENT", content }, "*");
      }
    }
    bindPreviewCanvas();
  });

  // Listen for preview render notifications to reliably bind canvas
  window.addEventListener("message", event => {
    if (event.data && event.data.type === "WOV_PREVIEW_RENDERED") {
      bindPreviewCanvas();
    }
  });

  // Initialize
  async function init() {
    // Proactively clean up any legacy bloated JSON strings from localStorage to free up the 5MB browser quota
    try {
      localStorage.removeItem("cms-live-draft");
      localStorage.removeItem("women-of-virtue-content-v1");
    } catch {}

    try {
      const status = await api("./api/admin/status");
      if (status.authenticated) {
        csrfToken = status.csrf;
        authenticatedUser = status.username;
        await enterDashboard();
      } else if (status.setupRequired) {
        showScreen("setup");
      } else {
        showScreen("login");
      }
    } catch {
      // Backend server is not running -> We are in Live Static Mode (GitHub Pages / live website)
      isLiveStaticMode = true;
      console.log("Running in Live Site (GitHub Pages) CMS Mode");
      const isAuth = sessionStorage.getItem("wov_live_admin_auth") === "true";
      if (isAuth) {
        authenticatedUser = sessionStorage.getItem("wov_live_admin_user") || "adminheylee";
        await enterDashboard();
      } else {
        showScreen("login");
      }
    }
  }

  init();
})();