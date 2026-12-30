(() => {
  "use strict";

  const STORAGE_KEY = "parrot_weight_tracker_v1";
  const SYNC_CONFIG_KEY = "parrot_weight_tracker_sync_v1";
  const MILK_NOTE_TAG = "[喝奶後]";
  const DEFAULT_CLOUD_URL =
    "https://script.google.com/macros/s/AKfycbz_T4k-Ld--jXWKJKOfphpTYOzdNMgnIscwtvjNdZ3C_BOWNPsk7MJu2JufseH_fY2O/exec";

  const PALETTE = [
    "#d99b16", // Warm Honey Gold
    "#2d8a68", // Emerald Feather
    "#e07a3d", // Mango Orange
    "#2b7bbb", // Sky Blue
    "#c44569", // Berry Pink
    "#8e54b5", // Plum Purple
    "#1b998b", // Teal Feather
    "#b5533c", // Terracotta
    "#5a8f29", // Apple Leaf Green
    "#3b5bdb", // Royal Indigo
    "#e64980", // Rose Coral
    "#6c757d", // Slate Gray
    "#a66321", // Cinnamon Brown
    "#0c8599", // Ocean Cyan
    "#d9480f", // Sunset Vermilion
    "#5f3dc4", // Deep Violet
  ];

  // App State
  let state = {
    parrots: [],
    records: [],
    selectedChartParrotIds: [],
    chartRange: "all", // "7" | "30" | "90" | "all"
    viewMode: "both", // "both" | "chart" | "list"
    listFilterParrotId: "all",
    listTypeFilter: "all", // "all" | "normal" | "milk"
    listSort: "date-desc",
    isSampleData: false,
    sampleBannerDismissed: false,
  };

  // Cloud Sync State (serialized immediate push queue + revision guard)
  let syncConfig = {
    url: "",
    token: "",
    lastSyncedAt: null,
  };
  let syncRuntimeStatus = "idle"; // "idle" | "syncing" | "synced" | "error"
  let isPushingCloud = false;
  let pendingCloudPush = false;
  let latestPushLabel = "";
  let isPullingCloud = false;
  let localRevision = 0;
  let lastPullMs = 0;
  let syncPillHideTimer = null;

  // Chart width guard & opt-in zoom/pan state
  let lastRenderedChartWidth = 0;
  let chartZoomEnabled = false;
  let chartViewDomain = null; // null => 1.0x full range, or { minT, maxT }
  let chartLastLayout = null; // { baseMinT, baseMaxT, viewMinT, viewMaxT, padLeft, plotW }

  // Batch Add & Batch Edit States
  let recordMode = "single"; // "single" | "batch"
  const batchAddDrafts = new Map(); // parrotId -> { weightStr, note }
  let isBatchEditMode = false;
  const batchEditDrafts = new Map(); // recordId -> { date, parrotId, weightStr, note }
  const batchDeleteSelectedIds = new Set();

  let modalDraftAvatar = null;
  let modalSelectedColor = PALETTE[0];
  let quickAvatarTargetParrotId = null;

  // DOM Elements
  const els = {
    sampleBanner: document.getElementById("sampleBanner"),
    clearSampleBtn: document.getElementById("clearSampleBtn"),
    dismissSampleBannerBtn: document.getElementById("dismissSampleBannerBtn"),

    openSyncModalBtn: document.getElementById("openSyncModalBtn"),
    headerSyncDot: document.getElementById("headerSyncDot"),
    headerSyncText: document.getElementById("headerSyncText"),
    exportDataBtn: document.getElementById("exportDataBtn"),
    importDataInput: document.getElementById("importDataInput"),
    openAddParrotBtn: document.getElementById("openAddParrotBtn"),

    parrotCountPill: document.getElementById("parrotCountPill"),
    parrotGrid: document.getElementById("parrotGrid"),

    recordModeButtons: document.querySelectorAll("[data-record-mode]"),
    weightForm: document.getElementById("weightForm"),
    editingRecordId: document.getElementById("editingRecordId"),
    recordFormHint: document.getElementById("recordFormHint"),
    recordParrotPreview: document.getElementById("recordParrotPreview"),
    recordParrotSelect: document.getElementById("recordParrotSelect"),
    recordDateInput: document.getElementById("recordDateInput"),
    setNowTaiwanBtn: document.getElementById("setNowTaiwanBtn"),
    recordWeightInput: document.getElementById("recordWeightInput"),
    recordNoteInput: document.getElementById("recordNoteInput"),
    recordAfterMilkInput: document.getElementById("recordAfterMilkInput"),
    recordAfterMilkLabel: document.getElementById("recordAfterMilkLabel"),
    saveRecordBtn: document.getElementById("saveRecordBtn"),
    cancelEditRecordBtn: document.getElementById("cancelEditRecordBtn"),

    batchWeightForm: document.getElementById("batchWeightForm"),
    batchDateInput: document.getElementById("batchDateInput"),
    setBatchNowTaiwanBtn: document.getElementById("setBatchNowTaiwanBtn"),
    batchSharedNoteInput: document.getElementById("batchSharedNoteInput"),
    batchSharedMilkInput: document.getElementById("batchSharedMilkInput"),
    batchSharedMilkLabel: document.getElementById("batchSharedMilkLabel"),
    batchParrotRows: document.getElementById("batchParrotRows"),
    batchFilledSummary: document.getElementById("batchFilledSummary"),
    clearBatchInputsBtn: document.getElementById("clearBatchInputsBtn"),
    saveBatchRecordsBtn: document.getElementById("saveBatchRecordsBtn"),

    segButtons: document.querySelectorAll(".seg-btn"),
    chartSection: document.getElementById("chartSection"),
    listSection: document.getElementById("listSection"),

    rangeButtons: document.querySelectorAll(".range-btn"),
    toggleChartZoomBtn: document.getElementById("toggleChartZoomBtn"),
    toggleChartZoomLabel: document.getElementById("toggleChartZoomLabel"),
    chartZoomBar: document.getElementById("chartZoomBar"),
    chartZoomOutBtn: document.getElementById("chartZoomOutBtn"),
    chartZoomInBtn: document.getElementById("chartZoomInBtn"),
    chartZoomLevel: document.getElementById("chartZoomLevel"),
    chartZoomResetBtn: document.getElementById("chartZoomResetBtn"),
    selectAllChartBtn: document.getElementById("selectAllChartBtn"),
    clearAllChartBtn: document.getElementById("clearAllChartBtn"),
    chartParrotCheckboxes: document.getElementById("chartParrotCheckboxes"),
    chartStage: document.getElementById("chartStage"),
    weightChartSvg: document.getElementById("weightChartSvg"),
    chartTooltip: document.getElementById("chartTooltip"),
    chartEmptyState: document.getElementById("chartEmptyState"),
    chartEmptyMessage: document.getElementById("chartEmptyMessage"),
    chartShowAllRangeBtn: document.getElementById("chartShowAllRangeBtn"),

    listSummaryText: document.getElementById("listSummaryText"),
    listParrotFilter: document.getElementById("listParrotFilter"),
    listSortSelect: document.getElementById("listSortSelect"),
    listTypeButtons: document.querySelectorAll("[data-list-type]"),
    tabCountAll: document.getElementById("tabCountAll"),
    tabCountNormal: document.getElementById("tabCountNormal"),
    tabCountMilk: document.getElementById("tabCountMilk"),
    milkSectionHint: document.getElementById("milkSectionHint"),
    toggleBatchEditBtn: document.getElementById("toggleBatchEditBtn"),
    toggleBatchEditLabel: document.getElementById("toggleBatchEditLabel"),
    batchEditBar: document.getElementById("batchEditBar"),
    batchEditStatusText: document.getElementById("batchEditStatusText"),
    batchDeleteSelectedBtn: document.getElementById("batchDeleteSelectedBtn"),
    batchDeleteSelectedLabel: document.getElementById("batchDeleteSelectedLabel"),
    cancelBatchEditBtn: document.getElementById("cancelBatchEditBtn"),
    saveBatchEditBtn: document.getElementById("saveBatchEditBtn"),
    saveBatchEditLabel: document.getElementById("saveBatchEditLabel"),
    listTableWrap: document.getElementById("listTableWrap"),
    weightTableHead: document.getElementById("weightTableHead"),
    weightListBody: document.getElementById("weightListBody"),
    listEmptyState: document.getElementById("listEmptyState"),
    listEmptyMessage: document.getElementById("listEmptyMessage"),

    quickAvatarInput: document.getElementById("quickAvatarInput"),

    parrotModal: document.getElementById("parrotModal"),
    parrotModalTitle: document.getElementById("parrotModalTitle"),
    closeParrotModalBtn: document.getElementById("closeParrotModalBtn"),
    cancelParrotModalBtn: document.getElementById("cancelParrotModalBtn"),
    parrotForm: document.getElementById("parrotForm"),
    editingParrotId: document.getElementById("editingParrotId"),
    avatarDropzone: document.getElementById("avatarDropzone"),
    modalAvatarPreview: document.getElementById("modalAvatarPreview"),
    parrotAvatarInput: document.getElementById("parrotAvatarInput"),
    removeAvatarBtn: document.getElementById("removeAvatarBtn"),
    parrotNameInput: document.getElementById("parrotNameInput"),
    parrotSpeciesInput: document.getElementById("parrotSpeciesInput"),
    colorSwatches: document.getElementById("colorSwatches"),
    colorSwatchHint: document.getElementById("colorSwatchHint"),
    deleteParrotInModalBtn: document.getElementById("deleteParrotInModalBtn"),
    saveAndAddAnotherParrotBtn: document.getElementById("saveAndAddAnotherParrotBtn"),

    syncModal: document.getElementById("syncModal"),
    closeSyncModalBtn: document.getElementById("closeSyncModalBtn"),
    closeSyncFooterBtn: document.getElementById("closeSyncFooterBtn"),
    modalSyncDot: document.getElementById("modalSyncDot"),
    modalSyncStatusTitle: document.getElementById("modalSyncStatusTitle"),
    modalSyncStatusSub: document.getElementById("modalSyncStatusSub"),
    syncGuideDetails: document.getElementById("syncGuideDetails"),
    copyGasCodeBtn: document.getElementById("copyGasCodeBtn"),
    syncForm: document.getElementById("syncForm"),
    syncUrlInput: document.getElementById("syncUrlInput"),
    syncTokenInput: document.getElementById("syncTokenInput"),
    saveSyncBtn: document.getElementById("saveSyncBtn"),
    manualSyncNowBtn: document.getElementById("manualSyncNowBtn"),
    copyCrossDeviceLinkBtn: document.getElementById("copyCrossDeviceLinkBtn"),
    syncCrossDeviceTip: document.getElementById("syncCrossDeviceTip"),
    disconnectSyncBtn: document.getElementById("disconnectSyncBtn"),

    unlockModal: document.getElementById("unlockModal"),
    closeUnlockModalBtn: document.getElementById("closeUnlockModalBtn"),
    unlockForm: document.getElementById("unlockForm"),
    unlockPasscodeInput: document.getElementById("unlockPasscodeInput"),
    unlockErrorText: document.getElementById("unlockErrorText"),
    unlockSubmitBtn: document.getElementById("unlockSubmitBtn"),
    openAdvancedSyncFromUnlockBtn: document.getElementById("openAdvancedSyncFromUnlockBtn"),
    skipUnlockBtn: document.getElementById("skipUnlockBtn"),

    syncFloatingPill: document.getElementById("syncFloatingPill"),
    toastContainer: document.getElementById("toastContainer"),
  };

  // ==================== Date & Time Utilities (Taiwan UTC+8) ====================
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // Exact current Taiwan time (Asia/Taipei, UTC+8) formatted for <input type="datetime-local">
  function getNowTaiwanDateTimeLocal() {
    try {
      const fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const parts = {};
      for (const p of fmt.formatToParts(new Date())) {
        parts[p.type] = p.value;
      }
      const hour = parts.hour === "24" ? "00" : parts.hour;
      if (parts.year && parts.month && parts.day && hour && parts.minute) {
        return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
      }
    } catch (_) {
      // fallback below
    }
    const tw = new Date(Date.now() + 8 * 3600000);
    return `${tw.getUTCFullYear()}-${pad2(tw.getUTCMonth() + 1)}-${pad2(tw.getUTCDate())}T${pad2(tw.getUTCHours())}:${pad2(tw.getUTCMinutes())}`;
  }

  function getTodayTaiwanISO() {
    return getNowTaiwanDateTimeLocal().slice(0, 10);
  }

  function addDaysDateTimeLocal(baseDateISO, offsetDays, hh = 9, mm = 0) {
    const [y, m, d] = baseDateISO.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}T${pad2(hh)}:${pad2(mm)}`;
  }

  /**
   * Robust parser for any stored date/datetime string:
   * - "2026-12-15T09:16"
   * - "2026-12-15 09:16" or "2026/12/15 9:16:00"
   * - "2026-12-15" or "2026/12/5"
   * - ISO string with timezone e.g. "2026-12-15T01:16:00.000Z" (converted to Taiwan UTC+8)
   */
  function parseDateTimeParts(raw) {
    if (!raw) return null;
    const str = String(raw).trim();
    if (!str) return null;

    // 1. ISO with explicit Z or ±HH:MM timezone -> convert to Taiwan UTC+8
    if (/[Zz]$/.test(str) || /[+-]\d{2}:?\d{2}$/.test(str)) {
      const parsed = new Date(str);
      if (!Number.isNaN(parsed.getTime())) {
        const tw = new Date(parsed.getTime() + 8 * 3600000);
        return {
          y: tw.getUTCFullYear(),
          m: tw.getUTCMonth() + 1,
          d: tw.getUTCDate(),
          hh: tw.getUTCHours(),
          mm: tw.getUTCMinutes(),
          hasTime: true,
        };
      }
    }

    // 2. Local date or date+time string (supports '-' or '/', 'T' or space)
    const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2})(?::\d{1,2})?)?/);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const hasTime = match[4] !== undefined && match[5] !== undefined;
      const hh = hasTime ? Number(match[4]) : 0;
      const mm = hasTime ? Number(match[5]) : 0;
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return { y, m, d, hh, mm, hasTime };
      }
    }

    // 3. Fallback Date.parse
    const fallback = new Date(str);
    if (!Number.isNaN(fallback.getTime())) {
      return {
        y: fallback.getFullYear(),
        m: fallback.getMonth() + 1,
        d: fallback.getDate(),
        hh: fallback.getHours(),
        mm: fallback.getMinutes(),
        hasTime: str.includes(":"),
      };
    }

    return null;
  }

  // Always returns a consistent numeric timestamp (UTC+8 wall-clock ms) for sorting & chart X axis
  function parseDateTimeMs(raw) {
    const p = parseDateTimeParts(raw);
    if (!p) return NaN;
    return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, 0, 0);
  }

  // Canonical storage format: "YYYY-MM-DDTHH:mm" (if time present) or "YYYY-MM-DD" (legacy date-only)
  // Using 'T' keeps Google Sheets from auto-converting the cell into a Date object and stripping time!
  function normalizeStoredDate(raw) {
    const p = parseDateTimeParts(raw);
    if (!p) return String(raw || "").trim();
    const datePart = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
    return p.hasTime ? `${datePart}T${pad2(p.hh)}:${pad2(p.mm)}` : datePart;
  }

  // Value for <input type="datetime-local">
  function toDateTimeLocalInputValue(raw) {
    const p = parseDateTimeParts(raw);
    if (!p) return getNowTaiwanDateTimeLocal();
    return `${p.y}-${pad2(p.m)}-${pad2(p.d)}T${pad2(p.hh)}:${pad2(p.mm)}`;
  }

  // Human-friendly display for table & tooltips: "2026-12-15 09:16" (or "2026-12-14" if legacy date-only)
  function formatDateTimeDisplayText(raw) {
    const p = parseDateTimeParts(raw);
    if (!p) return String(raw || "");
    const datePart = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
    return p.hasTime ? `${datePart} ${pad2(p.hh)}:${pad2(p.mm)}` : datePart;
  }

  function formatShortDateAxis(ms, sameDayOnly, includeTime = false) {
    const dt = new Date(ms);
    if (sameDayOnly) {
      return `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
    }
    if (includeTime) {
      return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()} ${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
    }
    return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
  }

  function formatSyncTimestamp(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const tw = new Date(d.getTime() + 8 * 3600000);
    return `${tw.getUTCFullYear()}/${pad2(tw.getUTCMonth() + 1)}/${pad2(tw.getUTCDate())} ${pad2(tw.getUTCHours())}:${pad2(tw.getUTCMinutes())}`;
  }

  function formatWeight(num) {
    const n = Number(num);
    if (!Number.isFinite(n)) return "0";
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function encodeBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeBase64Url(b64url) {
    let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " error" : ""}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(6px)";
      toast.style.transition = "opacity 0.2s ease, transform 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  function showSyncPill(pillState, text) {
    if (!els.syncFloatingPill) return;
    if (syncPillHideTimer) {
      clearTimeout(syncPillHideTimer);
      syncPillHideTimer = null;
    }
    els.syncFloatingPill.className = `sync-floating-pill state-${pillState}`;
    els.syncFloatingPill.textContent = text;

    if (pillState === "done") {
      syncPillHideTimer = setTimeout(() => {
        els.syncFloatingPill.classList.add("hidden");
      }, 2400);
    } else if (pillState === "error") {
      syncPillHideTimer = setTimeout(() => {
        els.syncFloatingPill.classList.add("hidden");
      }, 5000);
    }
  }

  // ==================== Avatars ====================
  function createDefaultAvatarDataUrl(color = "#d99b16", label = "") {
    const initial = label ? label.trim().slice(0, 1) : "";
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
        <rect width="120" height="120" rx="60" fill="${color}22"/>
        <circle cx="60" cy="60" r="56" fill="${color}1a"/>
        <path d="M77 38c-4.5-7.2-12.5-11-21.2-9.6-12 2-20 13-19.3 26l1.4 26.8c.3 4.3 4 7.7 8.4 7.4 11.8-.7 23.8-7.4 28.5-19.8 3-8 2.6-16.7 1-22.4l8.3-1.7c2-.4 2.7-3 .9-4.3L77 38z" fill="${color}"/>
        <path d="M76 40.3c5-.3 9.7 2.4 11 6.7-4.3 1-8.3.7-11.3-1l.3-5.7z" fill="#e68a3c"/>
        <circle cx="64.5" cy="41.8" r="4.5" fill="#ffffff"/>
        <circle cx="65.6" cy="41.5" r="2.2" fill="#2d2410"/>
        <path d="M44 61.5c6.7-2.4 16.7-.3 20.5 7-4.4 7.4-13.5 11-20.8 9.7L44 61.5z" fill="#ffffff" fill-opacity="0.3"/>
        ${initial ? `<text x="60" y="106" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="16" font-weight="700" fill="${color}">${escapeHtml(initial)}</text>` : ""}
      </svg>
    `.trim();
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function getParrotAvatarSrc(parrot) {
    if (!parrot) return createDefaultAvatarDataUrl(PALETTE[0]);
    return parrot.avatar || createDefaultAvatarDataUrl(parrot.color || PALETTE[0], parrot.name);
  }

  function processAvatarFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("請選擇圖片檔案（JPG、PNG 或 WebP）"));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("讀取圖片失敗"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("無法解析此圖片格式"));
        img.onload = () => {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;

          const attempts = [
            { size: 200, quality: 0.82 },
            { size: 176, quality: 0.76 },
            { size: 144, quality: 0.72 },
            { size: 120, quality: 0.68 },
          ];

          let dataUrl = "";
          for (const attempt of attempts) {
            const canvas = document.createElement("canvas");
            canvas.width = attempt.size;
            canvas.height = attempt.size;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, attempt.size, attempt.size);
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, attempt.size, attempt.size);
            dataUrl = canvas.toDataURL("image/jpeg", attempt.quality);
            if (dataUrl.length <= 42000) break;
          }
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ==================== Cloud Sync (Immediate Serialized Queue) ====================
  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.url === "string") {
          syncConfig = {
            url: parsed.url.trim(),
            token: String(parsed.token || ""),
            lastSyncedAt: parsed.lastSyncedAt || null,
          };
        }
      }
    } catch (err) {
      console.warn("Could not read sync config:", err);
    }
  }

  function saveSyncConfig() {
    try {
      localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(syncConfig));
    } catch (err) {
      console.error("Could not save sync config:", err);
    }
  }

  function isCloudConfigured() {
    return Boolean(syncConfig.url && syncConfig.url.startsWith("https://"));
  }

  function renderSyncStatusUI() {
    const connected = isCloudConfigured();

    els.headerSyncDot.className = "sync-dot";
    els.modalSyncDot.className = "sync-dot";
    els.openSyncModalBtn.classList.toggle("connected", connected && syncRuntimeStatus !== "error");

    if (!connected) {
      els.headerSyncText.textContent = DEFAULT_CLOUD_URL ? "輸入密碼同步" : "雲端同步";
      els.modalSyncStatusTitle.textContent = "尚未連線雲端";
      els.modalSyncStatusSub.textContent =
        "目前資料僅暫存於此瀏覽器。設定完成後，體重紀錄與大頭貼會永久保存在您的私人 Google 試算表，換手機或電腦都不會遺失。";
    } else if (syncRuntimeStatus === "syncing") {
      els.headerSyncDot.classList.add("syncing");
      els.modalSyncDot.classList.add("syncing");
      els.headerSyncText.textContent = "同步中...";
      els.modalSyncStatusTitle.textContent = "正在與 Google 試算表同步...";
      els.modalSyncStatusSub.textContent = "請稍候片刻，正在傳輸最新體重與大頭貼資料。";
    } else if (syncRuntimeStatus === "error") {
      els.headerSyncDot.classList.add("error");
      els.modalSyncDot.classList.add("error");
      els.headerSyncText.textContent = "同步異常";
      els.modalSyncStatusTitle.textContent = "雲端連線失敗";
      els.modalSyncStatusSub.textContent = "請確認網路連線、部署網址（/exec）及同步密碼是否正確，或點擊「立即從雲端更新」重試。";
    } else {
      els.headerSyncDot.classList.add("synced");
      els.modalSyncDot.classList.add("synced");
      els.headerSyncText.textContent = "已雲端同步";
      els.modalSyncStatusTitle.textContent = "已連線至 Google 試算表";
      const ts = formatSyncTimestamp(syncConfig.lastSyncedAt);
      els.modalSyncStatusSub.textContent = ts
        ? `上次同步時間：${ts}（所有操作都會即時自動同步至雲端）`
        : "已成功連線，所有操作都會即時自動同步至您的私人試算表。";
    }

    els.manualSyncNowBtn.classList.toggle("hidden", !connected);
    els.copyCrossDeviceLinkBtn.classList.toggle("hidden", !connected);
    els.syncCrossDeviceTip.classList.toggle("hidden", !connected);
    els.disconnectSyncBtn.classList.toggle("hidden", !connected);
  }

  async function fetchCloudState(url, token) {
    const reqUrl = new URL(url);
    if (token) reqUrl.searchParams.set("token", token);
    reqUrl.searchParams.set("_t", String(Date.now()));

    const res = await fetch(reqUrl.toString(), {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`雲端伺服器回應錯誤 (${res.status})，請確認部署權限已設為「所有人」`);
    }
    let data;
    try {
      data = await res.json();
    } catch (_) {
      throw new Error("雲端回傳非 JSON 格式，請確認網址結尾為 /exec 且權限設為「所有人」");
    }
    if (!data || !data.ok) {
      if (data && data.error === "INVALID_PASSCODE") {
        const err = new Error("同步密碼錯誤，請確認與 Apps Script 內的 SYNC_PASSCODE 一致");
        err.code = "INVALID_PASSCODE";
        throw err;
      }
      throw new Error((data && data.error) || "讀取雲端資料失敗");
    }
    return data;
  }

  // Post-milk tag helper: embeds "[喝奶後]" into cloud note so existing Apps Script deployments sync without redeploy!
  function parseMilkFromNote(rawNote, explicitAfterMilk) {
    const str = String(rawNote || "").trim();
    const hasTag = /^\[喝奶後\]\s*/.test(str);
    const cleanNote = hasTag ? str.replace(/^\[喝奶後\]\s*/, "").trim() : str;
    return {
      afterMilk: Boolean(explicitAfterMilk) || hasTag,
      cleanNote,
    };
  }

  function serializeRecordForCloud(r) {
    const cleanNote = String(r.note || "").trim();
    const cloudNote = r.afterMilk
      ? cleanNote
        ? `${MILK_NOTE_TAG} ${cleanNote}`
        : MILK_NOTE_TAG
      : cleanNote;
    return {
      id: r.id,
      parrotId: r.parrotId,
      date: r.date,
      weight: r.weight,
      note: cloudNote,
      afterMilk: Boolean(r.afterMilk),
      createdAt: r.createdAt || 0,
    };
  }

  async function pushCloudState(url, token) {
    const body = JSON.stringify({
      token: token || "",
      parrots: state.parrots,
      records: state.records.map(serializeRecordForCloud),
    });

    const res = await fetch(url, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      keepalive: body.length < 60000,
      body,
    });
    if (!res.ok) {
      throw new Error(`寫入雲端失敗 (${res.status})`);
    }
    let data;
    try {
      data = await res.json();
    } catch (_) {
      throw new Error("雲端回傳格式異常");
    }
    if (!data || !data.ok) {
      if (data && data.error === "INVALID_PASSCODE") {
        const err = new Error("同步密碼錯誤，無法寫入雲端");
        err.code = "INVALID_PASSCODE";
        throw err;
      }
      throw new Error((data && data.error) || "寫入雲端失敗");
    }
    return data;
  }

  // Immediate serialized cloud push: every single operation syncs right away without race conditions
  async function pushCloudNow(actionLabel = "") {
    if (!isCloudConfigured()) return false;
    if (actionLabel) latestPushLabel = actionLabel;

    if (isPushingCloud) {
      pendingCloudPush = true;
      return true;
    }

    isPushingCloud = true;
    pendingCloudPush = false;
    const labelForRun = latestPushLabel;
    syncRuntimeStatus = "syncing";
    renderSyncStatusUI();
    showSyncPill("syncing", labelForRun ? `☁️ 正在同步（${labelForRun}）...` : "☁️ 正在同步至雲端...");

    try {
      const res = await pushCloudState(syncConfig.url, syncConfig.token);
      syncConfig.lastSyncedAt = res.updatedAt || new Date().toISOString();
      saveSyncConfig();
      syncRuntimeStatus = "synced";
      renderSyncStatusUI();
      if (!pendingCloudPush) {
        showSyncPill("done", "☁️ 已同步至雲端 ✓");
      }
      return true;
    } catch (err) {
      console.error("Cloud push failed:", err);
      syncRuntimeStatus = "error";
      renderSyncStatusUI();
      showSyncPill("error", `⚠️ 雲端同步失敗：${err.message || "請重試"}`);
      if (err && err.code === "INVALID_PASSCODE") {
        openUnlockModal("同步密碼不正確或已變更，請重新輸入後即可同步");
      } else {
        showToast(`雲端自動同步失敗：${err.message || "請檢查網路"}`, true);
      }
      return false;
    } finally {
      isPushingCloud = false;
      if (pendingCloudPush) {
        pendingCloudPush = false;
        pushCloudNow(latestPushLabel);
      } else {
        latestPushLabel = "";
      }
    }
  }

  function sanitizeIncomingRecords(rawRecords) {
    if (!Array.isArray(rawRecords)) return [];
    return rawRecords
      .filter((r) => r && r.id && r.parrotId && Number(r.weight) > 0)
      .map((r) => {
        const parsedMilk = parseMilkFromNote(r.note, r.afterMilk);
        return {
          id: String(r.id).trim(),
          parrotId: String(r.parrotId).trim(),
          date: normalizeStoredDate(r.date),
          weight: Math.round(Number(r.weight) * 10) / 10,
          note: parsedMilk.cleanNote,
          afterMilk: parsedMilk.afterMilk,
          createdAt: Number(r.createdAt) || 0,
        };
      });
  }

  function applyCloudDataToLocal(cloudData) {
    const prevParrotIds = new Set(state.parrots.map((p) => p.id));
    const prevSelected = new Set(state.selectedChartParrotIds);

    const parrots = Array.isArray(cloudData.parrots) ? cloudData.parrots : [];
    const records = sanitizeIncomingRecords(cloudData.records);

    state.parrots = parrots;
    state.records = records;
    state.isSampleData = false;
    state.sampleBannerDismissed = true;

    // Keep existing selection AND automatically check any brand-new parrot added from another device
    const validIds = parrots.map((p) => p.id);
    const nextSelected = validIds.filter((id) => prevSelected.has(id) || !prevParrotIds.has(id));
    state.selectedChartParrotIds = nextSelected.length > 0 ? nextSelected : validIds;

    if (state.listFilterParrotId !== "all" && !validIds.includes(state.listFilterParrotId)) {
      state.listFilterParrotId = "all";
    }

    saveState({ pushCloud: false });
    renderAll();
  }

  async function pullFromCloud({ silent = false } = {}) {
    if (!isCloudConfigured() || isPullingCloud || isPushingCloud || pendingCloudPush) return false;
    isPullingCloud = true;
    const revBeforeFetch = localRevision;
    syncRuntimeStatus = "syncing";
    renderSyncStatusUI();

    try {
      const data = await fetchCloudState(syncConfig.url, syncConfig.token);
      lastPullMs = Date.now();
      // Never overwrite if the user made a newer local edit while this pull was in flight
      if (localRevision !== revBeforeFetch) {
        return false;
      }
      if (data.hasData) {
        applyCloudDataToLocal(data);
      }
      syncConfig.lastSyncedAt = data.updatedAt || new Date().toISOString();
      saveSyncConfig();
      syncRuntimeStatus = "synced";
      renderSyncStatusUI();
      if (!silent) {
        showToast("已從 Google 試算表同步最新資料！");
        showSyncPill("done", "☁️ 已更新為雲端最新資料 ✓");
      }
      return true;
    } catch (err) {
      console.error("Cloud pull failed:", err);
      syncRuntimeStatus = "error";
      renderSyncStatusUI();
      if (err && err.code === "INVALID_PASSCODE") {
        openUnlockModal("同步密碼不正確或已變更，請重新輸入");
      } else if (!silent) {
        showToast(err.message || "雲端同步失敗", true);
      }
      return false;
    } finally {
      isPullingCloud = false;
    }
  }

  async function checkCrossDeviceMagicLink() {
    const hash = window.location.hash || "";
    if (!hash.startsWith("#sync=")) return false;
    const encoded = hash.slice(6).trim();
    if (!encoded) return false;

    try {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch (_) {}

    try {
      const parsed = JSON.parse(decodeBase64Url(encoded));
      if (!parsed || typeof parsed.url !== "string" || !parsed.url.startsWith("https://")) {
        throw new Error("跨裝置連線連結格式無效");
      }
      syncConfig.url = parsed.url.trim();
      syncConfig.token = String(parsed.token || "");
      syncConfig.lastSyncedAt = null;
      saveSyncConfig();

      const ok = await pullFromCloud({ silent: true });
      if (ok) {
        showToast("已自動完成跨裝置雲端綁定並同步最新資料！");
      } else {
        showToast("已匯入跨裝置連線設定，但同步時發生錯誤，請開啟「☁️ 雲端同步」確認。", true);
      }
      return true;
    } catch (err) {
      console.error("Magic link parse failed:", err);
      showToast("跨裝置連線連結無效或已損壞", true);
      return false;
    }
  }

  // ==================== Local Persistence ====================
  function saveState({ pushCloud = false, syncLabel = "" } = {}) {
    if (pushCloud) {
      localRevision += 1;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error("Failed to save state:", err);
      showToast("本機儲存空間已滿，建議開啟雲端同步或減少大頭貼數量。", true);
    }
    if (pushCloud) {
      pushCloudNow(syncLabel);
    }
  }

  function createSampleState() {
    const today = getTodayTaiwanISO();
    const p1Id = generateId("parrot");
    const p2Id = generateId("parrot");
    const p3Id = generateId("parrot");

    const parrots = [
      { id: p1Id, name: "小綠", species: "綠和尚鸚鵡", color: "#2d8a68", avatar: null },
      { id: p2Id, name: "芒果", species: "黃化玄鳳", color: "#d99b16", avatar: null },
      { id: p3Id, name: "藍莓", species: "藍和尚鸚鵡", color: "#2b7bbb", avatar: null },
    ];

    const records = [
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, -14, 8, 30), weight: 102.5, note: "早晨飯前", createdAt: Date.now() - 140000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, -11, 9, 0), weight: 103.8, note: "", createdAt: Date.now() - 110000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, -8, 8, 45), weight: 104.2, note: "食慾很好", createdAt: Date.now() - 80000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, -5, 9, 15), weight: 103.5, note: "剛換完尾羽", createdAt: Date.now() - 50000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, -2, 8, 50), weight: 105.0, note: "", createdAt: Date.now() - 20000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysDateTimeLocal(today, 0, 9, 0), weight: 105.6, note: "精神超好", createdAt: Date.now() - 1000 },

      { id: generateId("rec"), parrotId: p2Id, date: addDaysDateTimeLocal(today, -14, 8, 35), weight: 88.0, note: "飯前量測", createdAt: Date.now() - 139000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysDateTimeLocal(today, -10, 9, 10), weight: 89.2, note: "", createdAt: Date.now() - 100000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysDateTimeLocal(today, -6, 18, 20), weight: 88.5, note: "剛洗完澡", createdAt: Date.now() - 60000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysDateTimeLocal(today, -3, 9, 0), weight: 90.1, note: "多吃了小米穗", createdAt: Date.now() - 30000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysDateTimeLocal(today, 0, 9, 5), weight: 90.4, note: "", createdAt: Date.now() - 900 },

      { id: generateId("rec"), parrotId: p3Id, date: addDaysDateTimeLocal(today, -12, 8, 40), weight: 96.0, note: "", createdAt: Date.now() - 120000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysDateTimeLocal(today, -7, 9, 20), weight: 97.4, note: "", createdAt: Date.now() - 70000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysDateTimeLocal(today, -4, 9, 0), weight: 96.8, note: "", createdAt: Date.now() - 40000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysDateTimeLocal(today, -1, 8, 55), weight: 98.2, note: "乖乖站電子秤", createdAt: Date.now() - 10000 },
    ];

    return {
      parrots,
      records,
      selectedChartParrotIds: [p1Id, p2Id, p3Id],
      chartRange: "all",
      viewMode: "both",
      listFilterParrotId: "all",
      listSort: "date-desc",
      isSampleData: true,
      sampleBannerDismissed: false,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.parrots) && Array.isArray(parsed.records)) {
          state = {
            ...state,
            ...parsed,
            records: sanitizeIncomingRecords(parsed.records),
          };
          const validIds = new Set(state.parrots.map((p) => p.id));
          state.selectedChartParrotIds = (state.selectedChartParrotIds || []).filter((id) => validIds.has(id));
          if (state.selectedChartParrotIds.length === 0 && state.parrots.length > 0) {
            state.selectedChartParrotIds = state.parrots.map((p) => p.id);
          }
          return;
        }
      }
    } catch (err) {
      console.warn("Could not parse saved state, initializing defaults:", err);
    }
    state = createSampleState();
    saveState({ pushCloud: false });
  }

  // ==================== Chronological Sorting & Helpers ====================
  // Sort strictly by recorded measurement Date + Time (NOT entry creation time!)
  function compareRecordsByDateAsc(a, b) {
    const ta = parseDateTimeMs(a.date);
    const tb = parseDateTimeMs(b.date);
    const aValid = Number.isFinite(ta);
    const bValid = Number.isFinite(tb);
    if (aValid && bValid && ta !== tb) {
      return ta - tb;
    }
    if (aValid !== bValid) {
      return aValid ? 1 : -1;
    }
    const strCmp = String(a.date || "").localeCompare(String(b.date || ""));
    if (strCmp !== 0) return strCmp;
    return String(a.id || "").localeCompare(String(b.id || ""));
  }

  function getParrotById(id) {
    return state.parrots.find((p) => p.id === id) || null;
  }

  function getChronologicalRecordsForParrot(parrotId) {
    return state.records
      .filter((r) => r.parrotId === parrotId)
      .sort(compareRecordsByDateAsc);
  }

  function getNormalChronologicalRecordsForParrot(parrotId) {
    return state.records
      .filter((r) => r.parrotId === parrotId && !r.afterMilk)
      .sort(compareRecordsByDateAsc);
  }

  function computeRecordDeltas() {
    const deltaMap = new Map();
    for (const parrot of state.parrots) {
      const sorted = getChronologicalRecordsForParrot(parrot.id);
      let lastNormalWeight = null;
      for (const rec of sorted) {
        if (rec.afterMilk) {
          const diffFromNormal =
            lastNormalWeight === null
              ? null
              : Math.round((Number(rec.weight) - Number(lastNormalWeight)) * 10) / 10;
          deltaMap.set(rec.id, { isMilk: true, delta: diffFromNormal });
        } else {
          const diff =
            lastNormalWeight === null
              ? null
              : Math.round((Number(rec.weight) - Number(lastNormalWeight)) * 10) / 10;
          deltaMap.set(rec.id, { isMilk: false, delta: diff });
          lastNormalWeight = Number(rec.weight);
        }
      }
    }
    return deltaMap;
  }

  function renderDeltaBadge(deltaInfo) {
    // Support both raw number (from parrot summary card) and { isMilk, delta } object
    const isMilk = Boolean(deltaInfo && typeof deltaInfo === "object" && deltaInfo.isMilk);
    const delta =
      deltaInfo && typeof deltaInfo === "object" ? deltaInfo.delta : deltaInfo;

    if (isMilk) {
      const gainText =
        delta !== null && delta !== undefined
          ? ` · 較平常 ${delta > 0 ? "+" : ""}${formatWeight(delta)} g`
          : "";
      return `<span class="milk-badge" title="喝奶後體重（不計入折線圖趨勢）">喝奶後${gainText}</span>`;
    }
    if (delta === null || delta === undefined) {
      return `<span class="delta-badge delta-flat">首次紀錄</span>`;
    }
    if (delta > 0) {
      return `<span class="delta-badge delta-up">+${formatWeight(delta)} g</span>`;
    }
    if (delta < 0) {
      return `<span class="delta-badge delta-down">${formatWeight(delta)} g</span>`;
    }
    return `<span class="delta-badge delta-flat">持平 0 g</span>`;
  }

  // ==================== Render Functions ====================
  function renderSampleBanner() {
    const show = state.isSampleData && !state.sampleBannerDismissed;
    els.sampleBanner.classList.toggle("hidden", !show);
  }

  function renderParrotCards() {
    els.parrotCountPill.textContent = `${state.parrots.length} 隻`;
    const fragments = [];

    for (const parrot of state.parrots) {
      const normalRecords = getNormalChronologicalRecordsForParrot(parrot.id);
      const latest = normalRecords.length > 0 ? normalRecords[normalRecords.length - 1] : null;
      const prev = normalRecords.length > 1 ? normalRecords[normalRecords.length - 2] : null;
      const delta = latest && prev ? Math.round((Number(latest.weight) - Number(prev.weight)) * 10) / 10 : null;
      const avatarSrc = getParrotAvatarSrc(parrot);

      fragments.push(`
        <article class="parrot-card" style="--parrot-color: ${escapeHtml(parrot.color)};">
          <button type="button" class="parrot-avatar-btn" data-action="quick-avatar" data-id="${escapeHtml(parrot.id)}" title="點擊快速更換 ${escapeHtml(parrot.name)} 的大頭貼">
            <img src="${avatarSrc}" alt="${escapeHtml(parrot.name)} 的大頭貼" />
            <span class="parrot-avatar-camera">換照片</span>
          </button>
          <div class="parrot-info">
            <div class="parrot-name-row">
              <span class="parrot-color-dot" style="background: ${escapeHtml(parrot.color)};"></span>
              <span class="parrot-name" title="${escapeHtml(parrot.name)}">${escapeHtml(parrot.name)}</span>
            </div>
            <div class="parrot-species">${parrot.species ? escapeHtml(parrot.species) : "未填寫品種"}</div>
            <div class="parrot-weight-row">
              ${
                latest
                  ? `<span class="parrot-latest-weight">${formatWeight(latest.weight)}<small>g</small></span>${delta !== null ? renderDeltaBadge(delta) : ""}`
                  : `<span class="muted-text">尚無體重紀錄</span>`
              }
            </div>
          </div>
          <button type="button" class="btn-icon parrot-card-edit" data-action="edit-parrot" data-id="${escapeHtml(parrot.id)}" title="編輯 ${escapeHtml(parrot.name)}" aria-label="編輯 ${escapeHtml(parrot.name)}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
        </article>
      `);
    }

    fragments.push(`
      <button type="button" class="parrot-card parrot-card-add" id="gridAddParrotBtn">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>新增鸚鵡</span>
      </button>
    `);

    els.parrotGrid.innerHTML = fragments.join("");
  }

  function renderRecordFormParrotOptions() {
    const previousValue = els.recordParrotSelect.value;
    if (state.parrots.length === 0) {
      els.recordParrotSelect.innerHTML = `<option value="">請先新增鸚鵡</option>`;
      els.recordParrotSelect.disabled = true;
      els.saveRecordBtn.disabled = true;
      els.recordParrotPreview.src = createDefaultAvatarDataUrl(PALETTE[0]);
      els.recordParrotPreview.style.borderColor = "var(--border)";
      return;
    }

    els.recordParrotSelect.disabled = false;
    els.saveRecordBtn.disabled = false;
    els.recordParrotSelect.innerHTML = state.parrots
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.species ? ` (${escapeHtml(p.species)})` : ""}</option>`)
      .join("");

    if (previousValue && state.parrots.some((p) => p.id === previousValue)) {
      els.recordParrotSelect.value = previousValue;
    }
    updateRecordParrotPreview();
  }

  function renderRecordMode() {
    els.recordModeButtons.forEach((btn) => {
      const active = btn.dataset.recordMode === recordMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    els.weightForm.classList.toggle("hidden", recordMode !== "single");
    els.batchWeightForm.classList.toggle("hidden", recordMode !== "batch");

    if (recordMode === "batch") {
      els.recordFormHint.textContent = "一次填寫多隻鳥的體重，留空的鳥不會新增";
      if (!els.batchDateInput.value) {
        els.batchDateInput.value = getNowTaiwanDateTimeLocal();
      }
      renderBatchParrotRows();
    } else if (!els.editingRecordId.value) {
      els.recordFormHint.textContent = "選擇鸚鵡並輸入今日克數";
    }
  }

  function updateBatchAddSummary() {
    let filledCount = 0;
    for (const parrot of state.parrots) {
      const draft = batchAddDrafts.get(parrot.id);
      if (draft && String(draft.weightStr || "").trim() !== "") {
        filledCount += 1;
      }
    }
    els.batchFilledSummary.textContent = `已填寫 ${filledCount} 隻鸚鵡（留空的鳥不會新增紀錄）`;
    els.saveBatchRecordsBtn.disabled = filledCount === 0 || state.parrots.length === 0;
    els.saveBatchRecordsBtn.textContent = filledCount > 0 ? `批次新增 ${filledCount} 筆紀錄` : "批次新增紀錄";
  }

  function renderBatchParrotRows() {
    if (state.parrots.length === 0) {
      els.batchParrotRows.innerHTML = `<div class="muted-text" style="padding: 12px 4px;">請先新增至少一隻鸚鵡，即可使用批次新增體重。</div>`;
      updateBatchAddSummary();
      return;
    }

    els.batchParrotRows.innerHTML = state.parrots
      .map((parrot) => {
        const normalRecords = getNormalChronologicalRecordsForParrot(parrot.id);
        const latest = normalRecords.length > 0 ? normalRecords[normalRecords.length - 1] : null;
        const avatarSrc = getParrotAvatarSrc(parrot);
        const draft = batchAddDrafts.get(parrot.id) || {
          weightStr: "",
          note: "",
          afterMilk: Boolean(els.batchSharedMilkInput.checked),
        };
        const isFilled = String(draft.weightStr || "").trim() !== "";
        const isMilk = Boolean(draft.afterMilk);
        const lastLabel = latest
          ? `上次平常 ${formatWeight(latest.weight)} g`
          : parrot.species
          ? parrot.species
          : "尚無平常體重";

        return `
          <div class="batch-parrot-row ${isFilled ? "filled" : ""} ${isMilk ? "is-milk" : ""}" data-batch-parrot-id="${escapeHtml(parrot.id)}" style="--parrot-color: ${escapeHtml(parrot.color)};">
            <div class="batch-parrot-identity">
              <img src="${avatarSrc}" alt="${escapeHtml(parrot.name)}" />
              <div class="batch-parrot-meta">
                <span class="batch-parrot-name">${escapeHtml(parrot.name)}</span>
                <span class="batch-parrot-last">${escapeHtml(lastLabel)}</span>
              </div>
            </div>
            <div class="input-with-unit">
              <input type="number" step="0.1" min="1" max="5000" data-batch-field="weight" data-parrot-id="${escapeHtml(parrot.id)}" value="${escapeHtml(draft.weightStr)}" placeholder="${latest ? `例如 ${formatWeight(latest.weight)}` : "輸入體重"}" aria-label="${escapeHtml(parrot.name)} 體重 (g)" />
              <span class="unit-label">g</span>
            </div>
            <input type="text" maxlength="60" data-batch-field="note" data-parrot-id="${escapeHtml(parrot.id)}" value="${escapeHtml(draft.note)}" placeholder="個別備註（選填）" aria-label="${escapeHtml(parrot.name)} 備註" />
            <label class="milk-toggle-pill compact ${isMilk ? "active" : ""}" title="勾選代表此隻為喝奶後體重，不計入折線圖趨勢">
              <input type="checkbox" data-batch-field="afterMilk" data-parrot-id="${escapeHtml(parrot.id)}" ${isMilk ? "checked" : ""} />
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
              <span>喝奶後</span>
            </label>
          </div>
        `;
      })
      .join("");

    updateBatchAddSummary();
  }

  function updateRecordParrotPreview() {
    const parrot = getParrotById(els.recordParrotSelect.value);
    if (parrot) {
      els.recordParrotPreview.src = getParrotAvatarSrc(parrot);
      els.recordParrotPreview.alt = `${parrot.name} 頭像`;
      els.recordParrotPreview.style.borderColor = parrot.color;
    }
  }

  function renderViewMode() {
    els.segButtons.forEach((btn) => {
      const isActive = btn.dataset.view === state.viewMode;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });

    els.chartSection.classList.toggle("hidden", state.viewMode === "list");
    els.listSection.classList.toggle("hidden", state.viewMode === "chart");

    if (state.viewMode !== "list") {
      requestAnimationFrame(() => renderLineChart());
    }
  }

  function renderRangeButtons() {
    els.rangeButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.range === state.chartRange);
    });
  }

  function renderChartCheckboxes() {
    if (state.parrots.length === 0) {
      els.chartParrotCheckboxes.innerHTML = `<span class="muted-text">尚未新增任何鸚鵡</span>`;
      return;
    }

    const selectedSet = new Set(state.selectedChartParrotIds);
    els.chartParrotCheckboxes.innerHTML = state.parrots
      .map((parrot) => {
        const checked = selectedSet.has(parrot.id);
        const avatarSrc = getParrotAvatarSrc(parrot);
        return `
          <label class="parrot-checkbox-pill ${checked ? "checked" : ""}" style="--parrot-color: ${escapeHtml(parrot.color)};">
            <input type="checkbox" value="${escapeHtml(parrot.id)}" ${checked ? "checked" : ""} />
            <span class="custom-check" aria-hidden="true">${checked ? "✓" : ""}</span>
            <img src="${avatarSrc}" alt="" />
            <span class="pill-name">${escapeHtml(parrot.name)}</span>
            <span class="pill-line-swatch" aria-hidden="true"></span>
          </label>
        `;
      })
      .join("");
  }

  function renderListFilterOptions() {
    const current = state.listFilterParrotId;
    const options = [`<option value="all">全部鸚鵡</option>`].concat(
      state.parrots.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    );
    els.listParrotFilter.innerHTML = options.join("");
    if (current !== "all" && !state.parrots.some((p) => p.id === current)) {
      state.listFilterParrotId = "all";
    }
    els.listParrotFilter.value = state.listFilterParrotId;
    els.listSortSelect.value = state.listSort;
  }

  function isBatchDraftDirty(rec, draft) {
    if (!rec || !draft) return false;
    const origDate = toDateTimeLocalInputValue(rec.date);
    const origWeight = String(rec.weight);
    const origNote = rec.note || "";
    const origMilk = Boolean(rec.afterMilk);
    const curWeightNum = parseFloat(draft.weightStr);
    const weightChanged = Number.isFinite(curWeightNum)
      ? Math.round(curWeightNum * 10) / 10 !== Math.round(Number(rec.weight) * 10) / 10
      : String(draft.weightStr || "").trim() !== origWeight;
    return (
      draft.date !== origDate ||
      draft.parrotId !== rec.parrotId ||
      weightChanged ||
      Boolean(draft.afterMilk) !== origMilk ||
      String(draft.note || "").trim() !== origNote
    );
  }

  function countDirtyBatchEdits() {
    let dirty = 0;
    for (const [recId, draft] of batchEditDrafts.entries()) {
      const rec = state.records.find((r) => r.id === recId);
      if (rec && isBatchDraftDirty(rec, draft)) dirty += 1;
    }
    return dirty;
  }

  function updateBatchEditBarStatus() {
    const dirtyCount = countDirtyBatchEdits();
    const selectedCount = batchDeleteSelectedIds.size;

    els.saveBatchEditLabel.textContent = dirtyCount > 0 ? `儲存修改 (${dirtyCount} 筆)` : "儲存修改";
    els.batchEditStatusText.textContent =
      dirtyCount > 0
        ? `已修改 ${dirtyCount} 筆紀錄，按右側「儲存修改」會一次寫入並同步至雲端。`
        : "可直接修改多筆日期時間、鸚鵡、體重與備註，改完按右側「儲存修改」。";

    els.batchDeleteSelectedBtn.classList.toggle("hidden", selectedCount === 0);
    els.batchDeleteSelectedLabel.textContent = `刪除已勾選 (${selectedCount})`;
  }

  function enterBatchEditMode() {
    if (state.records.length === 0) {
      showToast("目前沒有可編輯的體重紀錄", true);
      return;
    }
    if (els.editingRecordId.value) resetWeightForm();
    isBatchEditMode = true;
    batchEditDrafts.clear();
    batchDeleteSelectedIds.clear();
    for (const rec of state.records) {
      batchEditDrafts.set(rec.id, {
        date: toDateTimeLocalInputValue(rec.date),
        parrotId: rec.parrotId,
        weightStr: String(rec.weight),
        afterMilk: Boolean(rec.afterMilk),
        note: rec.note || "",
      });
    }
    renderWeightList();
  }

  function exitBatchEditMode() {
    isBatchEditMode = false;
    batchEditDrafts.clear();
    batchDeleteSelectedIds.clear();
    renderWeightList();
  }

  function renderWeightList() {
    const deltaMap = computeRecordDeltas();
    const parrotScoped = state.records.filter((r) => {
      if (!getParrotById(r.parrotId)) return false;
      if (state.listFilterParrotId !== "all" && r.parrotId !== state.listFilterParrotId) return false;
      return true;
    });

    const normalCount = parrotScoped.filter((r) => !r.afterMilk).length;
    const milkCount = parrotScoped.filter((r) => r.afterMilk).length;
    els.tabCountAll.textContent = String(parrotScoped.length);
    els.tabCountNormal.textContent = String(normalCount);
    els.tabCountMilk.textContent = String(milkCount);

    els.listTypeButtons.forEach((btn) => {
      const active = btn.dataset.listType === state.listTypeFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    els.milkSectionHint.classList.toggle("hidden", state.listTypeFilter !== "milk");

    let rows = parrotScoped.filter((r) => {
      if (state.listTypeFilter === "normal") return !r.afterMilk;
      if (state.listTypeFilter === "milk") return Boolean(r.afterMilk);
      return true;
    });

    // Strictly sort by recorded measurement Date + Time (not creation order!)
    rows.sort((a, b) => {
      switch (state.listSort) {
        case "date-asc":
          return compareRecordsByDateAsc(a, b);
        case "weight-desc":
          return Number(b.weight) - Number(a.weight) || compareRecordsByDateAsc(b, a);
        case "weight-asc":
          return Number(a.weight) - Number(b.weight) || compareRecordsByDateAsc(b, a);
        case "date-desc":
        default:
          return compareRecordsByDateAsc(b, a);
      }
    });

    const summaryPrefix =
      state.listTypeFilter === "milk"
        ? "喝奶專區共"
        : state.listTypeFilter === "normal"
        ? "平常體重共"
        : "共";
    els.listSummaryText.textContent = `${summaryPrefix} ${rows.length} 筆紀錄`;
    els.toggleBatchEditBtn.classList.toggle("hidden", rows.length === 0 || isBatchEditMode);
    els.batchEditBar.classList.toggle("hidden", !isBatchEditMode);

    if (rows.length === 0) {
      if (isBatchEditMode) {
        isBatchEditMode = false;
        els.batchEditBar.classList.add("hidden");
      }
      els.listTableWrap.classList.add("hidden");
      els.listEmptyState.classList.remove("hidden");
      if (state.parrots.length === 0) {
        els.listEmptyMessage.textContent = "請先新增鸚鵡，再開始記錄體重！";
      } else if (state.listTypeFilter === "milk") {
        els.listEmptyMessage.textContent = "目前還沒有喝奶後紀錄，記錄體重時勾選「喝奶後」就會顯示在這裡！";
      } else {
        els.listEmptyMessage.textContent = "此篩選條件下還沒有體重紀錄，在上方輸入第一筆體重吧！";
      }
      return;
    }

    els.listTableWrap.classList.remove("hidden");
    els.listEmptyState.classList.add("hidden");

    if (isBatchEditMode) {
      const allVisibleSelected = rows.length > 0 && rows.every((r) => batchDeleteSelectedIds.has(r.id));
      els.weightTableHead.innerHTML = `
        <tr>
          <th class="batch-check-col"><input type="checkbox" id="batchSelectAllRows" ${allVisibleSelected ? "checked" : ""} aria-label="全選目前清單紀錄" /></th>
          <th>日期時間</th>
          <th>鸚鵡</th>
          <th class="num-col">體重 (g)</th>
          <th class="inline-milk-cell">喝奶後</th>
          <th>備註</th>
        </tr>
      `;

      els.weightListBody.innerHTML = rows
        .map((rec) => {
          if (!batchEditDrafts.has(rec.id)) {
            batchEditDrafts.set(rec.id, {
              date: toDateTimeLocalInputValue(rec.date),
              parrotId: rec.parrotId,
              weightStr: String(rec.weight),
              afterMilk: Boolean(rec.afterMilk),
              note: rec.note || "",
            });
          }
          const draft = batchEditDrafts.get(rec.id);
          const dirty = isBatchDraftDirty(rec, draft);
          const checked = batchDeleteSelectedIds.has(rec.id);
          const parrotOptions = state.parrots
            .map(
              (p) =>
                `<option value="${escapeHtml(p.id)}" ${p.id === draft.parrotId ? "selected" : ""}>${escapeHtml(p.name)}</option>`
            )
            .join("");

          return `
            <tr class="${dirty ? "row-dirty" : ""} ${draft.afterMilk ? "row-milk" : ""}" data-edit-row-id="${escapeHtml(rec.id)}">
              <td class="batch-check-col">
                <input type="checkbox" data-batch-select-id="${escapeHtml(rec.id)}" ${checked ? "checked" : ""} aria-label="選取此筆紀錄" />
              </td>
              <td>
                <input type="datetime-local" class="inline-edit-input inline-edit-date" data-edit-field="date" data-record-id="${escapeHtml(rec.id)}" value="${escapeHtml(draft.date)}" required />
              </td>
              <td>
                <select class="inline-edit-select inline-edit-parrot" data-edit-field="parrotId" data-record-id="${escapeHtml(rec.id)}">${parrotOptions}</select>
              </td>
              <td class="num-col">
                <input type="number" step="0.1" min="1" max="5000" class="inline-edit-input inline-edit-weight" data-edit-field="weightStr" data-record-id="${escapeHtml(rec.id)}" value="${escapeHtml(draft.weightStr)}" required />
              </td>
              <td class="inline-milk-cell">
                <label class="inline-milk-toggle ${draft.afterMilk ? "checked" : ""}">
                  <input type="checkbox" data-edit-field="afterMilk" data-record-id="${escapeHtml(rec.id)}" ${draft.afterMilk ? "checked" : ""} />
                  <span>喝奶後</span>
                </label>
              </td>
              <td>
                <input type="text" maxlength="60" class="inline-edit-input inline-edit-note" data-edit-field="note" data-record-id="${escapeHtml(rec.id)}" value="${escapeHtml(draft.note)}" placeholder="備註（選填）" />
              </td>
            </tr>
          `;
        })
        .join("");

      updateBatchEditBarStatus();
      return;
    }

    els.weightTableHead.innerHTML = `
      <tr>
        <th>日期時間</th>
        <th>鸚鵡</th>
        <th class="num-col">體重</th>
        <th class="num-col">${state.listTypeFilter === "milk" ? "狀態 / 較平常差值" : "與前次變化"}</th>
        <th>備註</th>
        <th class="action-col">操作</th>
      </tr>
    `;

    els.weightListBody.innerHTML = rows
      .map((rec) => {
        const parrot = getParrotById(rec.parrotId);
        const avatarSrc = getParrotAvatarSrc(parrot);
        const deltaInfo = deltaMap.get(rec.id);
        return `
          <tr class="${rec.afterMilk ? "row-milk" : ""}">
            <td class="date-cell">${escapeHtml(formatDateTimeDisplayText(rec.date))}</td>
            <td>
              <div class="table-parrot-cell">
                <img class="table-parrot-avatar" src="${avatarSrc}" alt="${escapeHtml(parrot.name)}" style="--parrot-color: ${escapeHtml(parrot.color)};" />
                <span>${escapeHtml(parrot.name)}</span>
              </div>
            </td>
            <td class="num-col"><span class="table-weight-val">${formatWeight(rec.weight)} g</span></td>
            <td class="num-col">${renderDeltaBadge(deltaInfo)}</td>
            <td><div class="table-note" title="${escapeHtml(rec.note || "")}">${rec.note ? escapeHtml(rec.note) : '<span class="muted-text">—</span>'}</div></td>
            <td class="action-col">
              <div class="row-actions">
                <button type="button" class="row-action-btn" data-action="edit-record" data-id="${escapeHtml(rec.id)}">編輯</button>
                <button type="button" class="row-action-btn delete" data-action="delete-record" data-id="${escapeHtml(rec.id)}">刪除</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // ==================== Interactive SVG Multi-Series Line Chart ====================
  function computeNiceTicks(minVal, maxVal, targetCount = 5) {
    let low = Number(minVal);
    let high = Number(maxVal);
    if (!Number.isFinite(low) || !Number.isFinite(high)) {
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    }
    if (low === high) {
      const pad = Math.max(2, Math.round(Math.abs(low) * 0.05));
      low = Math.max(0, low - pad);
      high = high + pad;
    } else {
      const margin = (high - low) * 0.14;
      low = Math.max(0, low - margin);
      high = high + margin;
    }

    const roughStep = Math.max(0.1, (high - low) / Math.max(2, targetCount - 1));
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const residual = roughStep / magnitude;
    let niceStep;
    if (residual <= 1) niceStep = 1 * magnitude;
    else if (residual <= 2) niceStep = 2 * magnitude;
    else if (residual <= 5) niceStep = 5 * magnitude;
    else niceStep = 10 * magnitude;

    const niceMin = Math.floor(low / niceStep) * niceStep;
    let niceMax = Math.ceil(high / niceStep) * niceStep;
    if (niceMax <= niceMin) niceMax = niceMin + niceStep;

    const ticks = [];
    for (let v = niceMin; v <= niceMax + niceStep * 0.01 && ticks.length < 12; v += niceStep) {
      ticks.push(Math.round(v * 100) / 100);
    }
    return { min: niceMin, max: niceMax, ticks };
  }

  function hideChartTooltip() {
    els.chartTooltip.classList.add("hidden");
    const crosshair = els.weightChartSvg.querySelector("#chartCrosshair");
    if (crosshair) crosshair.setAttribute("opacity", "0");
  }

  function resetChartZoom({ rerender = true } = {}) {
    chartViewDomain = null;
    updateChartZoomUI();
    if (rerender) renderLineChart();
  }

  function updateChartZoomUI() {
    els.toggleChartZoomBtn.classList.toggle("active", chartZoomEnabled);
    els.toggleChartZoomBtn.setAttribute("aria-pressed", String(chartZoomEnabled));
    els.toggleChartZoomLabel.textContent = chartZoomEnabled ? "縮放中" : "啟用縮放";
    els.chartZoomBar.classList.toggle("hidden", !chartZoomEnabled);
    els.chartStage.classList.toggle("zoom-enabled", chartZoomEnabled);

    let zoomFactor = 1;
    if (chartLastLayout && chartViewDomain) {
      const baseSpan = Math.max(1, chartLastLayout.baseMaxT - chartLastLayout.baseMinT);
      const viewSpan = Math.max(1, chartViewDomain.maxT - chartViewDomain.minT);
      zoomFactor = baseSpan / viewSpan;
    }
    const isZoomed = zoomFactor > 1.02;
    els.chartStage.classList.toggle("is-zoomed", chartZoomEnabled && isZoomed);
    els.chartZoomLevel.textContent = `${zoomFactor.toFixed(1)}x`;
    els.chartZoomResetBtn.classList.toggle("hidden", !isZoomed);
    els.chartZoomOutBtn.disabled = !isZoomed;
    els.chartZoomInBtn.disabled = zoomFactor >= 39.5;
  }

  function setZoomDomainClamped(nextMinT, nextMaxT) {
    if (!chartLastLayout) return;
    const { baseMinT, baseMaxT } = chartLastLayout;
    const baseSpan = Math.max(1, baseMaxT - baseMinT);
    const minAllowedSpan = Math.min(baseSpan, Math.max(baseSpan / 40, 15 * 60 * 1000));
    let span = nextMaxT - nextMinT;
    if (span >= baseSpan * 0.995) {
      chartViewDomain = null;
      renderLineChart();
      return;
    }
    if (span < minAllowedSpan) {
      const mid = (nextMinT + nextMaxT) / 2;
      span = minAllowedSpan;
      nextMinT = mid - span / 2;
      nextMaxT = mid + span / 2;
    }
    if (nextMinT < baseMinT) {
      nextMinT = baseMinT;
      nextMaxT = baseMinT + span;
    }
    if (nextMaxT > baseMaxT) {
      nextMaxT = baseMaxT;
      nextMinT = baseMaxT - span;
    }
    chartViewDomain = { minT: nextMinT, maxT: nextMaxT };
    renderLineChart();
  }

  function applyChartZoom(scaleFactor, anchorRatio = 0.5) {
    if (!chartLastLayout) return;
    const { viewMinT, viewMaxT } = chartLastLayout;
    const curSpan = Math.max(1, viewMaxT - viewMinT);
    const clampedRatio = Math.min(1, Math.max(0, anchorRatio));
    const anchorT = viewMinT + clampedRatio * curSpan;
    const nextSpan = curSpan * scaleFactor;
    const nextMinT = anchorT - clampedRatio * nextSpan;
    const nextMaxT = nextMinT + nextSpan;
    setZoomDomainClamped(nextMinT, nextMaxT);
  }

  function panChartByPixels(deltaPx) {
    if (!chartLastLayout || !chartViewDomain) return;
    const { plotW } = chartLastLayout;
    const span = chartViewDomain.maxT - chartViewDomain.minT;
    const deltaT = -(deltaPx / Math.max(1, plotW)) * span;
    setZoomDomainClamped(chartViewDomain.minT + deltaT, chartViewDomain.maxT + deltaT);
  }

  function renderLineChart(retryCount = 0) {
    hideChartTooltip();
    const svg = els.weightChartSvg;
    els.chartShowAllRangeBtn.classList.add("hidden");

    if (state.viewMode === "list") return;

    if (state.parrots.length === 0) {
      chartLastLayout = null;
      chartViewDomain = null;
      updateChartZoomUI();
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      els.chartEmptyMessage.textContent = "請先點擊「新增鸚鵡」並記錄體重，折線圖就會顯示在這裡。";
      return;
    }

    const selectedSet = new Set(state.selectedChartParrotIds);
    const selectedParrots = state.parrots.filter((p) => selectedSet.has(p.id));

    if (selectedParrots.length === 0) {
      chartLastLayout = null;
      chartViewDomain = null;
      updateChartZoomUI();
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      els.chartEmptyMessage.textContent = "請在上方勾選至少一隻鸚鵡，以顯示體重折線圖。";
      return;
    }

    // Build valid chronological NORMAL points only (exclude post-milk weights from trend!)
    const rawSelectedPoints = state.records
      .filter((r) => selectedSet.has(r.parrotId) && !r.afterMilk)
      .map((r) => ({
        ...r,
        ts: parseDateTimeMs(r.date),
        w: Number(r.weight),
      }))
      .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.w) && p.w > 0);
    const selectedMilkCount = state.records.filter(
      (r) => selectedSet.has(r.parrotId) && r.afterMilk
    ).length;

    let cutoffMs = null;
    if (state.chartRange !== "all" && rawSelectedPoints.length > 0) {
      const days = Number(state.chartRange);
      const nowTwMs = parseDateTimeMs(getNowTaiwanDateTimeLocal());
      const latestRecordMs = Math.max(...rawSelectedPoints.map((r) => r.ts));
      const anchorMs = Math.max(nowTwMs, latestRecordMs);
      cutoffMs = anchorMs - days * 86400000;
    }

    const seriesList = selectedParrots
      .map((parrot) => {
        const points = rawSelectedPoints
          .filter((r) => r.parrotId === parrot.id && (cutoffMs === null || r.ts >= cutoffMs))
          .sort((a, b) => a.ts - b.ts || String(a.id).localeCompare(String(b.id)));
        return { parrot, points };
      })
      .filter((s) => s.points.length > 0);

    const allPoints = seriesList.flatMap((s) => s.points);
    if (allPoints.length === 0) {
      chartLastLayout = null;
      chartViewDomain = null;
      updateChartZoomUI();
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      if (state.chartRange !== "all" && rawSelectedPoints.length > 0) {
        els.chartEmptyMessage.textContent = `所選鸚鵡在近 ${state.chartRange} 天內沒有平常體重紀錄，但較早之前有 ${rawSelectedPoints.length} 筆紀錄。`;
        els.chartShowAllRangeBtn.classList.remove("hidden");
      } else if (selectedMilkCount > 0) {
        els.chartEmptyMessage.textContent = `已勾選的鸚鵡目前只有 ${selectedMilkCount} 筆「喝奶後」紀錄（不計入折線圖趨勢）。`;
      } else {
        els.chartEmptyMessage.textContent = "已勾選的鸚鵡目前還沒有體重紀錄。";
      }
      return;
    }

    // Wait one frame if container hasn't settled its layout width yet
    const rect = els.chartStage.getBoundingClientRect();
    if (rect.width < 10 && retryCount < 3) {
      requestAnimationFrame(() => renderLineChart(retryCount + 1));
      return;
    }

    els.chartEmptyState.classList.add("hidden");

    const width = Math.max(300, Math.floor(rect.width || 720));
    lastRenderedChartWidth = width;
    const height = width < 560 ? 290 : 350;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;

    const pad = { top: 20, right: 24, bottom: 42, left: 56 };
    const plotW = Math.max(100, width - pad.left - pad.right);
    const plotH = Math.max(100, height - pad.top - pad.bottom);

    const times = allPoints.map((p) => p.ts);
    let baseMinT = Math.min(...times);
    let baseMaxT = Math.max(...times);
    if (baseMinT === baseMaxT) {
      baseMinT -= 3600000;
      baseMaxT += 3600000;
    }

    let viewMinT = baseMinT;
    let viewMaxT = baseMaxT;
    if (chartZoomEnabled && chartViewDomain) {
      const clampedMin = Math.max(baseMinT, Math.min(baseMaxT, chartViewDomain.minT));
      const clampedMax = Math.max(baseMinT, Math.min(baseMaxT, chartViewDomain.maxT));
      if (clampedMax - clampedMin > 0 && clampedMax - clampedMin < (baseMaxT - baseMinT) * 0.999) {
        viewMinT = clampedMin;
        viewMaxT = clampedMax;
      } else {
        chartViewDomain = null;
      }
    } else if (!chartZoomEnabled && chartViewDomain) {
      chartViewDomain = null;
    }

    chartLastLayout = {
      baseMinT,
      baseMaxT,
      viewMinT,
      viewMaxT,
      padLeft: pad.left,
      plotW,
    };
    updateChartZoomUI();

    const tSpan = Math.max(1, viewMaxT - viewMinT);
    const xOf = (ts) => pad.left + ((ts - viewMinT) / tSpan) * plotW;

    // Auto-scale Y axis to visible points when zoomed in (makes small gram changes crystal clear!)
    const visiblePoints = allPoints.filter((p) => p.ts >= viewMinT && p.ts <= viewMaxT);
    const ySourcePoints = visiblePoints.length > 0 ? visiblePoints : allPoints;
    const weights = ySourcePoints.map((p) => p.w);
    const yScale = computeNiceTicks(Math.min(...weights), Math.max(...weights), 5);
    const ySpan = Math.max(0.1, yScale.max - yScale.min);
    const yOf = (w) => pad.top + plotH - ((w - yScale.min) / ySpan) * plotH;

    // Determine X-axis formatting based on visible time span
    const startDt = new Date(viewMinT);
    const endDt = new Date(viewMaxT);
    const sameDayOnly =
      startDt.getUTCFullYear() === endDt.getUTCFullYear() &&
      startDt.getUTCMonth() === endDt.getUTCMonth() &&
      startDt.getUTCDate() === endDt.getUTCDate();
    const includeTimeInAxis = !sameDayOnly && tSpan <= 48 * 3600000;

    // Smart X-axis tick timestamps
    const maxXTicks = Math.max(2, Math.min(includeTimeInAxis ? 5 : 7, Math.floor(plotW / (includeTimeInAxis ? 105 : 85))));
    let xTickTimestamps = [];
    if (chartViewDomain) {
      for (let i = 0; i < maxXTicks; i++) {
        xTickTimestamps.push(Math.round(viewMinT + (i * tSpan) / Math.max(1, maxXTicks - 1)));
      }
    } else {
      const uniqueTimestamps = Array.from(new Set(times)).sort((a, b) => a - b);
      if (uniqueTimestamps.length <= maxXTicks) {
        xTickTimestamps = uniqueTimestamps;
      } else {
        for (let i = 0; i < maxXTicks; i++) {
          const idx = Math.round((i * (uniqueTimestamps.length - 1)) / (maxXTicks - 1));
          xTickTimestamps.push(uniqueTimestamps[idx]);
        }
        xTickTimestamps = Array.from(new Set(xTickTimestamps));
      }
    }

    const parts = [];
    parts.push(`
      <defs>
        <clipPath id="chartPlotClip">
          <rect x="${pad.left - 8}" y="${pad.top - 10}" width="${plotW + 16}" height="${plotH + 20}" />
        </clipPath>
      </defs>
    `);

    for (const tick of yScale.ticks) {
      const y = yOf(tick);
      parts.push(`<line class="chart-grid-line" x1="${pad.left}" y1="${y.toFixed(1)}" x2="${(width - pad.right).toFixed(1)}" y2="${y.toFixed(1)}" />`);
      parts.push(`<text class="chart-axis-label" x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${formatWeight(tick)}g</text>`);
    }

    const axisY = pad.top + plotH;
    parts.push(`<line class="chart-axis-line" x1="${pad.left}" y1="${axisY}" x2="${width - pad.right}" y2="${axisY}" />`);

    for (const ts of xTickTimestamps) {
      const x = xOf(ts);
      parts.push(`<line class="chart-axis-line" x1="${x.toFixed(1)}" y1="${axisY}" x2="${x.toFixed(1)}" y2="${axisY + 5}" />`);
      parts.push(`<text class="chart-axis-label" x="${x.toFixed(1)}" y="${axisY + 22}" text-anchor="middle">${escapeHtml(formatShortDateAxis(ts, sameDayOnly, includeTimeInAxis))}</text>`);
    }

    parts.push(`<line id="chartCrosshair" class="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${axisY}" opacity="0" />`);

    const pointMetaMap = new Map();
    const seriesParts = [];

    for (const { parrot, points } of seriesList) {
      const coords = points.map((pt) => ({
        x: xOf(pt.ts),
        y: yOf(pt.w),
        pt,
      }));

      if (coords.length > 1) {
        const dPath = coords
          .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(" ");
        seriesParts.push(`<path class="chart-series-line" d="${dPath}" stroke="${escapeHtml(parrot.color || PALETTE[0])}" />`);
      }

      for (const c of coords) {
        if (c.x < pad.left - 12 || c.x > width - pad.right + 12) continue;
        const key = c.pt.id;
        pointMetaMap.set(key, { x: c.x, y: c.y, parrot, record: c.pt });
        const displayTime = formatDateTimeDisplayText(c.pt.date);
        seriesParts.push(`
          <g class="chart-point-group" data-point-id="${escapeHtml(key)}">
            <circle class="chart-point" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="5" fill="#fffef9" stroke="${escapeHtml(parrot.color || PALETTE[0])}" stroke-width="2.8" />
            <circle class="chart-point-hit" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="15" tabindex="0" role="button" aria-label="${escapeHtml(parrot.name)} ${escapeHtml(displayTime)} ${formatWeight(c.pt.w)} 克" />
          </g>
        `);
      }
    }

    parts.push(`<g clip-path="url(#chartPlotClip)">${seriesParts.join("")}</g>`);
    svg.innerHTML = parts.join("");

    const showPointTooltip = (pointId) => {
      const meta = pointMetaMap.get(pointId);
      if (!meta) return;
      const { x, y, parrot, record } = meta;

      const crosshair = svg.querySelector("#chartCrosshair");
      if (crosshair) {
        crosshair.setAttribute("x1", x.toFixed(1));
        crosshair.setAttribute("x2", x.toFixed(1));
        crosshair.setAttribute("opacity", "1");
      }

      const avatarSrc = getParrotAvatarSrc(parrot);
      els.chartTooltip.innerHTML = `
        <div class="tooltip-header">
          <img class="tooltip-avatar" src="${avatarSrc}" alt="" />
          <div>
            <div class="tooltip-name">${escapeHtml(parrot.name)}</div>
            <div class="tooltip-date">${escapeHtml(formatDateTimeDisplayText(record.date))}</div>
          </div>
        </div>
        <div class="tooltip-weight">${formatWeight(record.weight)} g</div>
        ${record.note ? `<div class="tooltip-note">${escapeHtml(record.note)}</div>` : ""}
      `;

      const leftPx = Math.min(Math.max(x, 100), width - 100);
      els.chartTooltip.style.left = `${leftPx}px`;
      els.chartTooltip.style.top = `${y}px`;
      els.chartTooltip.classList.toggle("below", y < 120);
      els.chartTooltip.classList.remove("hidden");
    };

    svg.querySelectorAll(".chart-point-group").forEach((group) => {
      const pid = group.dataset.pointId;
      const visibleDot = group.querySelector(".chart-point");
      const onEnter = () => {
        if (visibleDot) visibleDot.setAttribute("r", "7");
        showPointTooltip(pid);
      };
      const onLeave = () => {
        if (visibleDot) visibleDot.setAttribute("r", "5");
        hideChartTooltip();
      };
      group.addEventListener("mouseenter", onEnter);
      group.addEventListener("mouseleave", onLeave);
      group.addEventListener("focusin", onEnter);
      group.addEventListener("focusout", onLeave);
    });
  }

  function renderAll() {
    renderSampleBanner();
    renderSyncStatusUI();
    renderParrotCards();
    renderRecordFormParrotOptions();
    renderRecordMode();
    renderRangeButtons();
    renderChartCheckboxes();
    renderListFilterOptions();
    renderWeightList();
    renderViewMode();
  }

  // ==================== Modals ====================
  function getUsedColorMap(excludeParrotId = "") {
    const map = new Map();
    for (const p of state.parrots) {
      if (excludeParrotId && p.id === excludeParrotId) continue;
      if (p.color) {
        map.set(String(p.color).trim().toLowerCase(), p.name);
      }
    }
    return map;
  }

  function renderColorSwatches() {
    const editId = els.editingParrotId.value;
    const usedMap = getUsedColorMap(editId);

    // Ensure currently edited parrot's color is included even if it was a legacy color outside PALETTE
    const swatchColors = PALETTE.slice();
    if (
      modalSelectedColor &&
      !swatchColors.some((c) => c.toLowerCase() === modalSelectedColor.toLowerCase())
    ) {
      swatchColors.unshift(modalSelectedColor);
    }

    els.colorSwatches.innerHTML = swatchColors
      .map((hex) => {
        const lower = hex.toLowerCase();
        const usedByName = usedMap.get(lower);
        const isUsed = Boolean(usedByName);
        const isSelected = !isUsed && lower === String(modalSelectedColor || "").toLowerCase();
        const label = isUsed ? `顏色 ${hex}（已被「${usedByName}」使用）` : `選擇顏色 ${hex}`;
        return `
      <button type="button" class="color-swatch ${isSelected ? "selected" : ""} ${isUsed ? "used" : ""}" style="background: ${hex};" data-color="${hex}" role="radio" aria-checked="${isSelected}" aria-label="${escapeHtml(label)}" title="${isUsed ? `已被「${escapeHtml(usedByName)}」使用` : ""}" ${isUsed ? "disabled" : ""}></button>
    `;
      })
      .join("");

    if (els.colorSwatchHint) {
      const availableCount = swatchColors.filter((c) => !usedMap.has(c.toLowerCase())).length;
      if (availableCount === 0) {
        els.colorSwatchHint.textContent = "目前所有代表色皆已被使用。";
      } else if (usedMap.size > 0) {
        els.colorSwatchHint.textContent = `斜線標記為其他鸚鵡已使用的顏色（尚餘 ${availableCount} 色可選）。`;
      } else {
        els.colorSwatchHint.textContent = "";
      }
    }
  }

  function updateModalAvatarPreview() {
    const name = els.parrotNameInput.value.trim();
    els.modalAvatarPreview.src = modalDraftAvatar || createDefaultAvatarDataUrl(modalSelectedColor, name);
    els.avatarDropzone.style.borderColor = modalSelectedColor;
    els.removeAvatarBtn.classList.toggle("hidden", !modalDraftAvatar);
  }

  function openParrotModal(parrotId = null) {
    if (parrotId) {
      const parrot = getParrotById(parrotId);
      if (!parrot) return;
      els.parrotModalTitle.textContent = `編輯鸚鵡：${parrot.name}`;
      els.editingParrotId.value = parrot.id;
      els.parrotNameInput.value = parrot.name;
      els.parrotSpeciesInput.value = parrot.species || "";
      const usedMap = getUsedColorMap(parrot.id);
      const currentColor = parrot.color || PALETTE[0];
      if (!usedMap.has(currentColor.toLowerCase())) {
        modalSelectedColor = currentColor;
      } else {
        modalSelectedColor = PALETTE.find((c) => !usedMap.has(c.toLowerCase())) || "";
      }
      modalDraftAvatar = parrot.avatar || null;
      els.deleteParrotInModalBtn.classList.remove("hidden");
      els.saveAndAddAnotherParrotBtn.classList.add("hidden");
    } else {
      els.parrotModalTitle.textContent = "新增鸚鵡";
      els.editingParrotId.value = "";
      els.parrotNameInput.value = "";
      els.parrotSpeciesInput.value = "";
      const usedMap = getUsedColorMap("");
      modalSelectedColor = PALETTE.find((c) => !usedMap.has(c.toLowerCase())) || "";
      modalDraftAvatar = null;
      els.deleteParrotInModalBtn.classList.add("hidden");
      els.saveAndAddAnotherParrotBtn.classList.remove("hidden");
    }

    els.parrotAvatarInput.value = "";
    renderColorSwatches();
    updateModalAvatarPreview();
    els.parrotModal.classList.remove("hidden");
    setTimeout(() => els.parrotNameInput.focus(), 40);
  }

  function closeParrotModal() {
    els.parrotModal.classList.add("hidden");
  }

  function openSyncModal() {
    els.syncUrlInput.value = syncConfig.url || DEFAULT_CLOUD_URL || "";
    els.syncTokenInput.value = syncConfig.token || "";
    if (isCloudConfigured() || DEFAULT_CLOUD_URL) {
      els.syncGuideDetails.open = false;
    } else {
      els.syncGuideDetails.open = true;
    }
    renderSyncStatusUI();
    els.syncModal.classList.remove("hidden");
    if (!isCloudConfigured() && DEFAULT_CLOUD_URL) {
      setTimeout(() => els.syncTokenInput.focus(), 40);
    }
  }

  function closeSyncModal() {
    els.syncModal.classList.add("hidden");
  }

  function openUnlockModal(errorMessage = "") {
    els.unlockPasscodeInput.value = "";
    if (errorMessage) {
      els.unlockErrorText.textContent = errorMessage;
      els.unlockErrorText.classList.remove("hidden");
    } else {
      els.unlockErrorText.classList.add("hidden");
    }
    els.unlockModal.classList.remove("hidden");
    setTimeout(() => els.unlockPasscodeInput.focus(), 50);
  }

  function closeUnlockModal() {
    els.unlockModal.classList.add("hidden");
  }

  async function connectWithCredentials(url, token) {
    const cloudData = await fetchCloudState(url, token);

    syncConfig.url = url;
    syncConfig.token = token;
    saveSyncConfig();

    const hasRealLocalData = !state.isSampleData && (state.parrots.length > 0 || state.records.length > 0);

    if (cloudData.hasData) {
      if (hasRealLocalData) {
        const loadCloud = confirm(
          `偵測到您的 Google 試算表已有 ${cloudData.parrots.length} 隻鸚鵡、${cloudData.records.length} 筆紀錄。\n\n按「確定」載入雲端資料（建議，不會覆蓋其他裝置紀錄）；\n按「取消」則以目前本機資料覆蓋雲端。`
        );
        if (loadCloud) {
          applyCloudDataToLocal(cloudData);
          syncConfig.lastSyncedAt = cloudData.updatedAt || new Date().toISOString();
        } else {
          const pushRes = await pushCloudState(url, token);
          syncConfig.lastSyncedAt = pushRes.updatedAt || new Date().toISOString();
        }
      } else {
        applyCloudDataToLocal(cloudData);
        syncConfig.lastSyncedAt = cloudData.updatedAt || new Date().toISOString();
      }
    } else {
      if (state.isSampleData) {
        const clearSampleFirst = confirm(
          "您的 Google 試算表目前是空的！\n\n按「確定」先清空範例資料，建立乾淨的私人雲端紀錄本；\n按「取消」將目前範例資料一併上傳到雲端。"
        );
        if (clearSampleFirst) {
          state.parrots = [];
          state.records = [];
          state.selectedChartParrotIds = [];
        }
        state.isSampleData = false;
        state.sampleBannerDismissed = true;
        saveState({ pushCloud: false });
        renderAll();
      }
      const pushRes = await pushCloudState(url, token);
      syncConfig.lastSyncedAt = pushRes.updatedAt || new Date().toISOString();
    }

    saveSyncConfig();
    syncRuntimeStatus = "synced";
    renderSyncStatusUI();
  }

  async function handleModalAvatarFile(file) {
    try {
      const dataUrl = await processAvatarFile(file);
      modalDraftAvatar = dataUrl;
      updateModalAvatarPreview();
      showToast("大頭貼已載入，記得點擊「儲存鸚鵡」喔！");
    } catch (err) {
      showToast(err.message || "上傳大頭貼失敗", true);
    }
  }

  // ==================== Record Editing Helpers ====================
  function resetWeightForm() {
    els.editingRecordId.value = "";
    els.recordDateInput.value = getNowTaiwanDateTimeLocal();
    els.recordWeightInput.value = "";
    els.recordNoteInput.value = "";
    els.recordAfterMilkInput.checked = false;
    els.recordAfterMilkLabel.classList.remove("active");
    els.saveRecordBtn.textContent = "新增紀錄";
    els.recordFormHint.textContent = "選擇鸚鵡並輸入今日克數";
    els.cancelEditRecordBtn.classList.add("hidden");
  }

  function startEditRecord(recordId) {
    const rec = state.records.find((r) => r.id === recordId);
    if (!rec) return;
    if (recordMode !== "single") {
      recordMode = "single";
      renderRecordMode();
    }
    els.editingRecordId.value = rec.id;
    els.recordParrotSelect.value = rec.parrotId;
    updateRecordParrotPreview();
    els.recordDateInput.value = toDateTimeLocalInputValue(rec.date);
    els.recordWeightInput.value = rec.weight;
    els.recordNoteInput.value = rec.note || "";
    els.recordAfterMilkInput.checked = Boolean(rec.afterMilk);
    els.recordAfterMilkLabel.classList.toggle("active", Boolean(rec.afterMilk));
    els.saveRecordBtn.textContent = "更新紀錄";
    els.recordFormHint.textContent = "正在編輯既有的體重紀錄";
    els.cancelEditRecordBtn.classList.remove("hidden");
    els.weightForm.scrollIntoView({ behavior: "smooth", block: "center" });
    els.recordWeightInput.focus();
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    els.openAddParrotBtn.addEventListener("click", () => openParrotModal(null));
    els.openSyncModalBtn.addEventListener("click", () => {
      if (!isCloudConfigured() && DEFAULT_CLOUD_URL) {
        openUnlockModal();
      } else {
        openSyncModal();
      }
    });
    els.closeSyncModalBtn.addEventListener("click", closeSyncModal);
    els.closeSyncFooterBtn.addEventListener("click", closeSyncModal);
    els.syncModal.addEventListener("click", (e) => {
      if (e.target === els.syncModal) closeSyncModal();
    });

    // Single vs Batch weight entry toggle
    els.recordModeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.recordMode;
        if (nextMode === recordMode) return;
        if (nextMode === "batch" && els.editingRecordId.value) {
          resetWeightForm();
        }
        recordMode = nextMode;
        renderRecordMode();
      });
    });

    // Taiwan Now button (single & batch)
    els.setNowTaiwanBtn.addEventListener("click", () => {
      const nowTw = getNowTaiwanDateTimeLocal();
      els.recordDateInput.value = nowTw;
      showToast(`已填入現在台灣時間：${formatDateTimeDisplayText(nowTw)}`);
    });

    els.setBatchNowTaiwanBtn.addEventListener("click", () => {
      const nowTw = getNowTaiwanDateTimeLocal();
      els.batchDateInput.value = nowTw;
      showToast(`已填入現在台灣時間：${formatDateTimeDisplayText(nowTw)}`);
    });

    // Single & Batch post-milk toggle styling
    els.recordAfterMilkInput.addEventListener("change", () => {
      els.recordAfterMilkLabel.classList.toggle("active", els.recordAfterMilkInput.checked);
    });

    els.batchSharedMilkInput.addEventListener("change", () => {
      const allMilk = els.batchSharedMilkInput.checked;
      els.batchSharedMilkLabel.classList.toggle("active", allMilk);
      for (const parrot of state.parrots) {
        const cur = batchAddDrafts.get(parrot.id) || { weightStr: "", note: "", afterMilk: false };
        cur.afterMilk = allMilk;
        batchAddDrafts.set(parrot.id, cur);
      }
      renderBatchParrotRows();
    });

    // Batch Add input tracking
    els.batchParrotRows.addEventListener("input", (e) => {
      const target = e.target;
      const field = target.dataset.batchField;
      const parrotId = target.dataset.parrotId;
      if (!field || !parrotId || field === "afterMilk") return;

      const cur = batchAddDrafts.get(parrotId) || {
        weightStr: "",
        note: "",
        afterMilk: Boolean(els.batchSharedMilkInput.checked),
      };
      if (field === "weight") {
        cur.weightStr = target.value;
        const row = target.closest(".batch-parrot-row");
        if (row) row.classList.toggle("filled", target.value.trim() !== "");
      } else if (field === "note") {
        cur.note = target.value;
      }
      batchAddDrafts.set(parrotId, cur);
      updateBatchAddSummary();
    });

    els.batchParrotRows.addEventListener("change", (e) => {
      const target = e.target;
      if (target.dataset.batchField !== "afterMilk") return;
      const parrotId = target.dataset.parrotId;
      if (!parrotId) return;
      const cur = batchAddDrafts.get(parrotId) || { weightStr: "", note: "", afterMilk: false };
      cur.afterMilk = Boolean(target.checked);
      batchAddDrafts.set(parrotId, cur);
      const pill = target.closest(".milk-toggle-pill");
      if (pill) pill.classList.toggle("active", cur.afterMilk);
      const row = target.closest(".batch-parrot-row");
      if (row) row.classList.toggle("is-milk", cur.afterMilk);
    });

    els.clearBatchInputsBtn.addEventListener("click", () => {
      batchAddDrafts.clear();
      els.batchSharedNoteInput.value = "";
      els.batchSharedMilkInput.checked = false;
      els.batchSharedMilkLabel.classList.remove("active");
      renderBatchParrotRows();
    });

    els.batchWeightForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const rawDate = els.batchDateInput.value;
      if (!rawDate || !Number.isFinite(parseDateTimeMs(rawDate))) {
        showToast("請選擇有效的共用量測日期與時間", true);
        els.batchDateInput.focus();
        return;
      }

      const normalizedDate = normalizeStoredDate(rawDate);
      const sharedNote = els.batchSharedNoteInput.value.trim();
      const defaultMilk = Boolean(els.batchSharedMilkInput.checked);
      const toAdd = [];

      for (const parrot of state.parrots) {
        const draft = batchAddDrafts.get(parrot.id);
        const wStr = draft ? String(draft.weightStr || "").trim() : "";
        if (!wStr) continue;
        const w = parseFloat(wStr);
        if (isNaN(w) || w <= 0 || w > 5000) {
          showToast(`「${parrot.name}」的體重無效，請輸入 1 ~ 5000 g`, true);
          return;
        }
        const individualNote = draft ? String(draft.note || "").trim() : "";
        const isMilk = draft && typeof draft.afterMilk === "boolean" ? draft.afterMilk : defaultMilk;
        toAdd.push({
          id: generateId("rec"),
          parrotId: parrot.id,
          date: normalizedDate,
          weight: Math.round(w * 10) / 10,
          note: individualNote || sharedNote,
          afterMilk: isMilk,
          createdAt: Date.now() + toAdd.length,
        });
      }

      if (toAdd.length === 0) {
        showToast("請至少輸入一隻鸚鵡的體重", true);
        return;
      }

      for (const rec of toAdd) {
        state.records.push(rec);
        if (!state.selectedChartParrotIds.includes(rec.parrotId)) {
          state.selectedChartParrotIds.push(rec.parrotId);
        }
      }
      state.isSampleData = false;
      batchAddDrafts.clear();
      els.batchSharedNoteInput.value = "";
      els.batchSharedMilkInput.checked = false;
      els.batchSharedMilkLabel.classList.remove("active");
      els.batchDateInput.value = getNowTaiwanDateTimeLocal();

      saveState({ pushCloud: true, syncLabel: `批次新增 ${toAdd.length} 筆體重` });
      renderAll();
      showToast(`已一次新增 ${toAdd.length} 筆體重紀錄！`);
    });

    // Chart empty state "show all" shortcut button
    els.chartShowAllRangeBtn.addEventListener("click", () => {
      state.chartRange = "all";
      saveState({ pushCloud: false });
      renderRangeButtons();
      renderLineChart();
    });

    // Password-only unlock modal events
    const dismissUnlockForSession = () => {
      try {
        sessionStorage.setItem("parrot_unlock_skipped", "1");
      } catch (_) {}
      closeUnlockModal();
    };
    els.closeUnlockModalBtn.addEventListener("click", dismissUnlockForSession);
    els.skipUnlockBtn.addEventListener("click", dismissUnlockForSession);
    els.unlockModal.addEventListener("click", (e) => {
      if (e.target === els.unlockModal) dismissUnlockForSession();
    });
    els.openAdvancedSyncFromUnlockBtn.addEventListener("click", () => {
      closeUnlockModal();
      openSyncModal();
    });

    els.unlockForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const token = els.unlockPasscodeInput.value.trim();
      if (!token) {
        els.unlockErrorText.textContent = "請輸入同步密碼";
        els.unlockErrorText.classList.remove("hidden");
        els.unlockPasscodeInput.focus();
        return;
      }

      const targetUrl = syncConfig.url || DEFAULT_CLOUD_URL;
      els.unlockErrorText.classList.add("hidden");
      els.unlockSubmitBtn.disabled = true;
      els.unlockSubmitBtn.textContent = "驗證並同步中...";
      syncRuntimeStatus = "syncing";
      renderSyncStatusUI();

      try {
        await connectWithCredentials(targetUrl, token);
        try {
          sessionStorage.removeItem("parrot_unlock_skipped");
        } catch (_) {}
        closeUnlockModal();
        showToast("已解鎖並同步雲端資料！以後在此裝置開啟會自動同步。");
      } catch (err) {
        console.error("Unlock failed:", err);
        syncRuntimeStatus = isCloudConfigured() ? "error" : "idle";
        renderSyncStatusUI();
        els.unlockErrorText.textContent =
          err && err.code === "INVALID_PASSCODE"
            ? "同步密碼不正確，請重新輸入"
            : err.message || "連線失敗，請檢查網路後重試";
        els.unlockErrorText.classList.remove("hidden");
        els.unlockPasscodeInput.select();
      } finally {
        els.unlockSubmitBtn.disabled = false;
        els.unlockSubmitBtn.textContent = "解鎖並同步";
      }
    });

    // Copy Apps Script code
    els.copyGasCodeBtn.addEventListener("click", async () => {
      try {
        const res = await fetch("./google-apps-script.gs");
        if (!res.ok) throw new Error("無法讀取腳本檔案");
        const code = await res.text();
        await navigator.clipboard.writeText(code);
        showToast("已複製 Apps Script 程式碼！請貼到 Google 試算表的 Apps Script 編輯器。");
      } catch (err) {
        console.error(err);
        showToast("複製失敗，請改由 GitHub 專案中的 google-apps-script.gs 複製。", true);
      }
    });

    // Connect & Save Cloud Sync
    els.syncForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = els.syncUrlInput.value.trim();
      const token = els.syncTokenInput.value.trim();

      if (!url.startsWith("https://script.google.com/")) {
        showToast("請貼上正確的 Google Apps Script 網址（https://script.google.com/.../exec）", true);
        els.syncUrlInput.focus();
        return;
      }

      els.saveSyncBtn.disabled = true;
      els.saveSyncBtn.textContent = "連線測試中...";
      syncRuntimeStatus = "syncing";
      renderSyncStatusUI();

      try {
        await connectWithCredentials(url, token);
        els.syncGuideDetails.open = false;
        showToast("Google 試算表雲端同步已啟用！以後所有操作都會即時同步。");
      } catch (err) {
        console.error("Sync setup error:", err);
        syncRuntimeStatus = "error";
        renderSyncStatusUI();
        showToast(err.message || "無法連線至 Google 試算表，請確認部署權限已設為「所有人」。", true);
      } finally {
        els.saveSyncBtn.disabled = false;
        els.saveSyncBtn.textContent = "儲存並連線同步";
      }
    });

    els.manualSyncNowBtn.addEventListener("click", () => {
      pullFromCloud({ silent: false });
    });

    els.copyCrossDeviceLinkBtn.addEventListener("click", async () => {
      if (!isCloudConfigured()) return;
      const payload = JSON.stringify({
        url: syncConfig.url,
        token: syncConfig.token || "",
      });
      const baseUrl = window.location.origin + window.location.pathname;
      const magicLink = `${baseUrl}#sync=${encodeBase64Url(payload)}`;
      try {
        await navigator.clipboard.writeText(magicLink);
        showToast("已複製跨裝置連線連結！傳到手機或電腦打開即可自動同步。");
      } catch (_) {
        prompt("請複製以下跨裝置連線連結：", magicLink);
      }
    });

    els.disconnectSyncBtn.addEventListener("click", () => {
      if (!confirm("確定要中斷此裝置的雲端同步連線嗎？（您的 Google 試算表資料不會被刪除）")) return;
      syncConfig = { url: "", token: "", lastSyncedAt: null };
      syncRuntimeStatus = "idle";
      saveSyncConfig();
      els.syncUrlInput.value = DEFAULT_CLOUD_URL || "";
      els.syncTokenInput.value = "";
      els.syncGuideDetails.open = !DEFAULT_CLOUD_URL;
      renderSyncStatusUI();
      showToast("已中斷此裝置的雲端同步");
    });

    // Parrot grid delegation
    els.parrotGrid.addEventListener("click", (e) => {
      const addBtn = e.target.closest("#gridAddParrotBtn");
      if (addBtn) {
        openParrotModal(null);
        return;
      }
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      const id = actionEl.dataset.id;

      if (action === "edit-parrot") {
        openParrotModal(id);
      } else if (action === "quick-avatar") {
        quickAvatarTargetParrotId = id;
        els.quickAvatarInput.value = "";
        els.quickAvatarInput.click();
      }
    });

    els.quickAvatarInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !quickAvatarTargetParrotId) return;
      const parrot = getParrotById(quickAvatarTargetParrotId);
      if (!parrot) return;
      try {
        const dataUrl = await processAvatarFile(file);
        parrot.avatar = dataUrl;
        saveState({ pushCloud: true, syncLabel: `更新「${parrot.name}」大頭貼` });
        renderAll();
        showToast(`已更新「${parrot.name}」的大頭貼！`);
      } catch (err) {
        showToast(err.message || "更換照片失敗", true);
      } finally {
        quickAvatarTargetParrotId = null;
      }
    });

    // Sample banner buttons
    els.clearSampleBtn.addEventListener("click", () => {
      if (!confirm("確定要清空所有範例鸚鵡與體重紀錄，從空白開始嗎？")) return;
      state.parrots = [];
      state.records = [];
      state.selectedChartParrotIds = [];
      state.isSampleData = false;
      state.sampleBannerDismissed = true;
      saveState({ pushCloud: true, syncLabel: "清空範例資料" });
      resetWeightForm();
      renderAll();
      showToast("已清空範例資料，歡迎新增您家的鸚鵡！");
    });

    els.dismissSampleBannerBtn.addEventListener("click", () => {
      state.sampleBannerDismissed = true;
      saveState({ pushCloud: false });
      renderSampleBanner();
    });

    // Parrot modal events
    els.closeParrotModalBtn.addEventListener("click", closeParrotModal);
    els.cancelParrotModalBtn.addEventListener("click", closeParrotModal);
    els.parrotModal.addEventListener("click", (e) => {
      if (e.target === els.parrotModal) closeParrotModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!els.parrotModal.classList.contains("hidden")) closeParrotModal();
        if (!els.syncModal.classList.contains("hidden")) closeSyncModal();
        if (!els.unlockModal.classList.contains("hidden")) dismissUnlockForSession();
      }
    });

    els.parrotNameInput.addEventListener("input", () => {
      if (!modalDraftAvatar) updateModalAvatarPreview();
    });

    els.colorSwatches.addEventListener("click", (e) => {
      const btn = e.target.closest(".color-swatch");
      if (!btn || btn.disabled) return;
      modalSelectedColor = btn.dataset.color;
      renderColorSwatches();
      updateModalAvatarPreview();
    });

    els.avatarDropzone.addEventListener("click", () => els.parrotAvatarInput.click());
    els.avatarDropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.parrotAvatarInput.click();
      }
    });
    els.avatarDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      els.avatarDropzone.classList.add("dragover");
    });
    els.avatarDropzone.addEventListener("dragleave", () => {
      els.avatarDropzone.classList.remove("dragover");
    });
    els.avatarDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      els.avatarDropzone.classList.remove("dragover");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleModalAvatarFile(file);
    });

    els.parrotAvatarInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleModalAvatarFile(file);
    });

    els.removeAvatarBtn.addEventListener("click", () => {
      modalDraftAvatar = null;
      els.parrotAvatarInput.value = "";
      updateModalAvatarPreview();
    });

    function submitParrotModal({ keepOpenForNext = false } = {}) {
      const name = els.parrotNameInput.value.trim();
      const species = els.parrotSpeciesInput.value.trim();
      if (!name) {
        showToast("請輸入鸚鵡名字", true);
        els.parrotNameInput.focus();
        return;
      }

      const editId = els.editingParrotId.value;
      const usedMap = getUsedColorMap(editId);
      if (!modalSelectedColor) {
        showToast("目前沒有可用的代表色，請先調整其他鸚鵡的顏色", true);
        return;
      }
      const conflictName = usedMap.get(modalSelectedColor.toLowerCase());
      if (conflictName) {
        showToast(`此顏色已被「${conflictName}」使用，請選擇其他代表色`, true);
        return;
      }
      let syncLabel = "";
      if (editId) {
        const parrot = getParrotById(editId);
        if (parrot) {
          parrot.name = name;
          parrot.species = species;
          parrot.color = modalSelectedColor;
          parrot.avatar = modalDraftAvatar;
          syncLabel = `更新「${name}」資料`;
          showToast(`已更新「${name}」的資料`);
        }
      } else {
        const newParrot = {
          id: generateId("parrot"),
          name,
          species,
          color: modalSelectedColor,
          avatar: modalDraftAvatar,
        };
        state.parrots.push(newParrot);
        if (!state.selectedChartParrotIds.includes(newParrot.id)) {
          state.selectedChartParrotIds.push(newParrot.id);
        }
        state.isSampleData = false;
        syncLabel = `新增鸚鵡「${name}」`;
        showToast(`已新增鸚鵡「${name}」！`);
      }

      saveState({ pushCloud: true, syncLabel });
      renderAll();

      if (keepOpenForNext && !editId) {
        openParrotModal(null);
      } else {
        closeParrotModal();
      }
    }

    els.parrotForm.addEventListener("submit", (e) => {
      e.preventDefault();
      submitParrotModal({ keepOpenForNext: false });
    });

    els.saveAndAddAnotherParrotBtn.addEventListener("click", () => {
      submitParrotModal({ keepOpenForNext: true });
    });

    els.deleteParrotInModalBtn.addEventListener("click", () => {
      const editId = els.editingParrotId.value;
      const usedMap = getUsedColorMap(editId);
      if (!modalSelectedColor) {
        showToast("目前沒有可用的代表色，請先調整其他鸚鵡的顏色", true);
        return;
      }
      const conflictName = usedMap.get(modalSelectedColor.toLowerCase());
      if (conflictName) {
        showToast(`此顏色已被「${conflictName}」使用，請選擇其他代表色`, true);
        return;
      }
      const parrot = getParrotById(editId);
      if (!parrot) return;
      const recCount = state.records.filter((r) => r.parrotId === editId).length;
      const msg =
        recCount > 0
          ? `確定要刪除「${parrot.name}」嗎？這也會一併刪除他的 ${recCount} 筆體重紀錄。`
          : `確定要刪除「${parrot.name}」嗎？`;
      if (!confirm(msg)) return;

      state.parrots = state.parrots.filter((p) => p.id !== editId);
      state.records = state.records.filter((r) => r.parrotId !== editId);
      state.selectedChartParrotIds = state.selectedChartParrotIds.filter((id) => id !== editId);

      if (els.editingRecordId.value && !state.records.some((r) => r.id === els.editingRecordId.value)) {
        resetWeightForm();
      }

      saveState({ pushCloud: true, syncLabel: `刪除「${parrot.name}」` });
      closeParrotModal();
      renderAll();
      showToast(`已刪除「${parrot.name}」`);
    });

    // Record weight form
    els.recordParrotSelect.addEventListener("change", updateRecordParrotPreview);

    els.weightForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const parrotId = els.recordParrotSelect.value;
      const rawDate = els.recordDateInput.value;
      const weight = parseFloat(els.recordWeightInput.value);
      const note = els.recordNoteInput.value.trim();

      if (!parrotId || !getParrotById(parrotId)) {
        showToast("請先新增並選擇一隻鸚鵡", true);
        return;
      }
      if (!rawDate || !Number.isFinite(parseDateTimeMs(rawDate))) {
        showToast("請選擇有效的量測日期與時間", true);
        return;
      }
      if (isNaN(weight) || weight <= 0 || weight > 5000) {
        showToast("請輸入有效的體重（1 ~ 5000 g）", true);
        return;
      }

      const normalizedDate = normalizeStoredDate(rawDate);
      const roundedWeight = Math.round(weight * 10) / 10;
      const afterMilk = Boolean(els.recordAfterMilkInput.checked);
      const editRecId = els.editingRecordId.value;
      const parrot = getParrotById(parrotId);
      let syncLabel = "";

      if (editRecId) {
        const rec = state.records.find((r) => r.id === editRecId);
        if (rec) {
          rec.parrotId = parrotId;
          rec.date = normalizedDate;
          rec.weight = roundedWeight;
          rec.note = note;
          rec.afterMilk = afterMilk;
          syncLabel = `更新 ${parrot.name} 體重`;
          showToast("體重紀錄已更新");
        }
      } else {
        state.records.push({
          id: generateId("rec"),
          parrotId,
          date: normalizedDate,
          weight: roundedWeight,
          note,
          afterMilk,
          createdAt: Date.now(),
        });
        state.isSampleData = false;
        // Make sure this parrot is checked on chart so user immediately sees their new data point
        if (!state.selectedChartParrotIds.includes(parrotId)) {
          state.selectedChartParrotIds.push(parrotId);
        }
        syncLabel = afterMilk ? `新增 ${parrot.name} 喝奶後體重` : `新增 ${parrot.name} 體重`;
        showToast(
          afterMilk
            ? `已記錄 ${parrot.name}（喝奶後）：${formatWeight(roundedWeight)} g（不計入趨勢）`
            : `已記錄 ${parrot.name}：${formatWeight(roundedWeight)} g`
        );
      }

      saveState({ pushCloud: true, syncLabel });
      resetWeightForm();
      renderAll();
    });

    els.cancelEditRecordBtn.addEventListener("click", resetWeightForm);

    // View mode toggle
    els.segButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        saveState({ pushCloud: false });
        renderViewMode();
      });
    });

    // Chart date range
    els.rangeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartRange = btn.dataset.range;
        chartViewDomain = null;
        saveState({ pushCloud: false });
        renderRangeButtons();
        renderLineChart();
      });
    });

    // Opt-in Chart Zoom toggle, buttons, desktop wheel/drag, and mobile two-finger pinch/pan
    els.toggleChartZoomBtn.addEventListener("click", () => {
      chartZoomEnabled = !chartZoomEnabled;
      if (!chartZoomEnabled) {
        chartViewDomain = null;
      }
      updateChartZoomUI();
      renderLineChart();
    });

    els.chartZoomInBtn.addEventListener("click", () => {
      if (!chartZoomEnabled) return;
      applyChartZoom(0.72, 0.5);
    });

    els.chartZoomOutBtn.addEventListener("click", () => {
      if (!chartZoomEnabled) return;
      applyChartZoom(1 / 0.72, 0.5);
    });

    els.chartZoomResetBtn.addEventListener("click", () => {
      resetChartZoom({ rerender: true });
    });

    els.chartStage.addEventListener("dblclick", () => {
      if (chartZoomEnabled && chartViewDomain) {
        resetChartZoom({ rerender: true });
      }
    });

    // Desktop mouse wheel zoom (only when zoom mode is ON)
    els.chartStage.addEventListener(
      "wheel",
      (e) => {
        if (!chartZoomEnabled || !chartLastLayout) return;
        e.preventDefault();
        const stageRect = els.chartStage.getBoundingClientRect();
        const relX = e.clientX - stageRect.left - chartLastLayout.padLeft;
        const anchorRatio = relX / Math.max(1, chartLastLayout.plotW);
        const factor = e.deltaY < 0 ? 0.84 : 1 / 0.84;
        applyChartZoom(factor, anchorRatio);
      },
      { passive: false }
    );

    // Desktop mouse drag to pan when zoomed in
    let mousePanActive = false;
    let mousePanLastX = 0;

    els.chartStage.addEventListener("mousedown", (e) => {
      if (!chartZoomEnabled || !chartViewDomain || e.button !== 0) return;
      mousePanActive = true;
      mousePanLastX = e.clientX;
      els.chartStage.classList.add("is-panning");
    });

    window.addEventListener("mousemove", (e) => {
      if (!mousePanActive) return;
      const dx = e.clientX - mousePanLastX;
      if (Math.abs(dx) >= 2) {
        mousePanLastX = e.clientX;
        panChartByPixels(dx);
      }
    });

    window.addEventListener("mouseup", () => {
      if (!mousePanActive) return;
      mousePanActive = false;
      els.chartStage.classList.remove("is-panning");
    });

    // Mobile two-finger pinch-to-zoom & single-finger pan (only when zoom mode is ON)
    let pinchStartDist = 0;
    let pinchStartMidX = 0;
    let pinchStartAnchorRatio = 0.5;
    let pinchStartDomain = null;
    let touchPanLastX = null;

    function getTouchDistance(t1, t2) {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      return Math.hypot(dx, dy);
    }

    els.chartStage.addEventListener(
      "touchstart",
      (e) => {
        if (!chartZoomEnabled || !chartLastLayout) return;
        if (e.touches.length === 2) {
          e.preventDefault();
          touchPanLastX = null;
          const [t1, t2] = e.touches;
          pinchStartDist = Math.max(10, getTouchDistance(t1, t2));
          pinchStartMidX = (t1.clientX + t2.clientX) / 2;
          const stageRect = els.chartStage.getBoundingClientRect();
          const relMid = pinchStartMidX - stageRect.left - chartLastLayout.padLeft;
          pinchStartAnchorRatio = Math.min(1, Math.max(0, relMid / Math.max(1, chartLastLayout.plotW)));
          pinchStartDomain = {
            minT: chartLastLayout.viewMinT,
            maxT: chartLastLayout.viewMaxT,
          };
        } else if (e.touches.length === 1 && chartViewDomain) {
          pinchStartDomain = null;
          touchPanLastX = e.touches[0].clientX;
        }
      },
      { passive: false }
    );

    els.chartStage.addEventListener(
      "touchmove",
      (e) => {
        if (!chartZoomEnabled || !chartLastLayout) return;
        if (e.touches.length === 2 && pinchStartDomain) {
          e.preventDefault();
          const [t1, t2] = e.touches;
          const curDist = Math.max(10, getTouchDistance(t1, t2));
          const curMidX = (t1.clientX + t2.clientX) / 2;
          const scale = pinchStartDist / curDist;
          const startSpan = Math.max(1, pinchStartDomain.maxT - pinchStartDomain.minT);
          const nextSpan = startSpan * scale;
          const anchorT = pinchStartDomain.minT + pinchStartAnchorRatio * startSpan;
          const panDeltaPx = curMidX - pinchStartMidX;
          const panDeltaT = -(panDeltaPx / Math.max(1, chartLastLayout.plotW)) * nextSpan;
          const nextMinT = anchorT - pinchStartAnchorRatio * nextSpan + panDeltaT;
          const nextMaxT = nextMinT + nextSpan;
          setZoomDomainClamped(nextMinT, nextMaxT);
        } else if (e.touches.length === 1 && touchPanLastX !== null && chartViewDomain) {
          e.preventDefault();
          const curX = e.touches[0].clientX;
          const dx = curX - touchPanLastX;
          if (Math.abs(dx) >= 2) {
            touchPanLastX = curX;
            panChartByPixels(dx);
          }
        }
      },
      { passive: false }
    );

    els.chartStage.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) {
        pinchStartDomain = null;
      }
      if (e.touches.length === 1 && chartZoomEnabled && chartViewDomain) {
        touchPanLastX = e.touches[0].clientX;
      } else if (e.touches.length === 0) {
        touchPanLastX = null;
      }
    });

    els.chartStage.addEventListener("touchcancel", () => {
      pinchStartDomain = null;
      touchPanLastX = null;
    });

    // Chart parrot checkboxes
    els.chartParrotCheckboxes.addEventListener("change", (e) => {
      const input = e.target;
      if (input.type !== "checkbox") return;
      const id = input.value;
      const set = new Set(state.selectedChartParrotIds);
      if (input.checked) {
        set.add(id);
      } else {
        set.delete(id);
      }
      state.selectedChartParrotIds = Array.from(set);
      saveState({ pushCloud: false });
      renderChartCheckboxes();
      renderLineChart();
    });

    els.selectAllChartBtn.addEventListener("click", () => {
      state.selectedChartParrotIds = state.parrots.map((p) => p.id);
      saveState({ pushCloud: false });
      renderChartCheckboxes();
      renderLineChart();
    });

    els.clearAllChartBtn.addEventListener("click", () => {
      state.selectedChartParrotIds = [];
      saveState({ pushCloud: false });
      renderChartCheckboxes();
      renderLineChart();
    });

    // List filter, category tabs (All / Normal / Milk), sort & batch edit controls
    els.listTypeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.listTypeFilter = btn.dataset.listType;
        saveState({ pushCloud: false });
        renderWeightList();
      });
    });

    els.listParrotFilter.addEventListener("change", (e) => {
      state.listFilterParrotId = e.target.value;
      saveState({ pushCloud: false });
      renderWeightList();
    });

    els.listSortSelect.addEventListener("change", (e) => {
      state.listSort = e.target.value;
      saveState({ pushCloud: false });
      renderWeightList();
    });

    els.toggleBatchEditBtn.addEventListener("click", () => {
      if (isBatchEditMode) {
        if (countDirtyBatchEdits() > 0 && !confirm("您有尚未儲存的批次修改，確定要放棄並退出嗎？")) {
          return;
        }
        exitBatchEditMode();
      } else {
        enterBatchEditMode();
      }
    });

    els.cancelBatchEditBtn.addEventListener("click", () => {
      if (countDirtyBatchEdits() > 0 && !confirm("確定要放棄目前所有未儲存的批次修改嗎？")) {
        return;
      }
      exitBatchEditMode();
    });

    els.weightTableHead.addEventListener("change", (e) => {
      if (e.target && e.target.id === "batchSelectAllRows") {
        const checked = e.target.checked;
        const visibleBoxes = els.weightListBody.querySelectorAll("[data-batch-select-id]");
        visibleBoxes.forEach((box) => {
          box.checked = checked;
          const rid = box.dataset.batchSelectId;
          if (checked) batchDeleteSelectedIds.add(rid);
          else batchDeleteSelectedIds.delete(rid);
        });
        updateBatchEditBarStatus();
      }
    });

    els.weightListBody.addEventListener("input", (e) => {
      if (!isBatchEditMode) return;
      const target = e.target;
      const field = target.dataset.editField;
      const recId = target.dataset.recordId;
      if (!field || !recId || field === "afterMilk") return;

      const draft = batchEditDrafts.get(recId);
      if (!draft) return;
      draft[field] = target.value;

      const rec = state.records.find((r) => r.id === recId);
      const tr = target.closest("tr");
      if (tr && rec) {
        tr.classList.toggle("row-dirty", isBatchDraftDirty(rec, draft));
      }
      updateBatchEditBarStatus();
    });

    els.weightListBody.addEventListener("change", (e) => {
      if (!isBatchEditMode) return;
      const target = e.target;
      if (target.dataset.batchSelectId) {
        const rid = target.dataset.batchSelectId;
        if (target.checked) batchDeleteSelectedIds.add(rid);
        else batchDeleteSelectedIds.delete(rid);
        const selectAll = document.getElementById("batchSelectAllRows");
        if (selectAll) {
          const allBoxes = Array.from(els.weightListBody.querySelectorAll("[data-batch-select-id]"));
          selectAll.checked = allBoxes.length > 0 && allBoxes.every((b) => b.checked);
        }
        updateBatchEditBarStatus();
        return;
      }

      const field = target.dataset.editField;
      const recId = target.dataset.recordId;
      if (!field || !recId) return;
      const draft = batchEditDrafts.get(recId);
      if (!draft) return;
      if (field === "afterMilk") {
        draft.afterMilk = Boolean(target.checked);
        const toggleLabel = target.closest(".inline-milk-toggle");
        if (toggleLabel) toggleLabel.classList.toggle("checked", draft.afterMilk);
      } else {
        draft[field] = target.value;
      }
      const rec = state.records.find((r) => r.id === recId);
      const tr = target.closest("tr");
      if (tr && rec) {
        tr.classList.toggle("row-dirty", isBatchDraftDirty(rec, draft));
        if (field === "afterMilk") tr.classList.toggle("row-milk", draft.afterMilk);
      }
      updateBatchEditBarStatus();
    });

    els.saveBatchEditBtn.addEventListener("click", () => {
      const dirtyEntries = [];
      for (const [recId, draft] of batchEditDrafts.entries()) {
        const rec = state.records.find((r) => r.id === recId);
        if (!rec || !isBatchDraftDirty(rec, draft)) continue;

        if (!draft.date || !Number.isFinite(parseDateTimeMs(draft.date))) {
          showToast("有紀錄的日期時間格式不正確，請修正後再儲存", true);
          return;
        }
        if (!getParrotById(draft.parrotId)) {
          showToast("有紀錄選擇的鸚鵡不存在，請修正後再儲存", true);
          return;
        }
        const w = parseFloat(draft.weightStr);
        if (isNaN(w) || w <= 0 || w > 5000) {
          showToast("有紀錄的體重數值無效（須介於 1 ~ 5000 g）", true);
          return;
        }
        dirtyEntries.push({
          rec,
          date: normalizeStoredDate(draft.date),
          parrotId: draft.parrotId,
          weight: Math.round(w * 10) / 10,
          afterMilk: Boolean(draft.afterMilk),
          note: String(draft.note || "").trim(),
        });
      }

      if (dirtyEntries.length === 0) {
        exitBatchEditMode();
        showToast("沒有需要儲存的變更");
        return;
      }

      for (const item of dirtyEntries) {
        item.rec.date = item.date;
        item.rec.parrotId = item.parrotId;
        item.rec.weight = item.weight;
        item.rec.afterMilk = item.afterMilk;
        item.rec.note = item.note;
      }

      isBatchEditMode = false;
      batchEditDrafts.clear();
      batchDeleteSelectedIds.clear();

      saveState({ pushCloud: true, syncLabel: `批次修改 ${dirtyEntries.length} 筆體重` });
      renderAll();
      showToast(`已一次儲存 ${dirtyEntries.length} 筆修改！`);
    });

    els.batchDeleteSelectedBtn.addEventListener("click", () => {
      const count = batchDeleteSelectedIds.size;
      if (count === 0) return;
      if (!confirm(`確定要一次刪除已勾選的 ${count} 筆體重紀錄嗎？`)) return;

      state.records = state.records.filter((r) => !batchDeleteSelectedIds.has(r.id));
      for (const rid of batchDeleteSelectedIds) {
        batchEditDrafts.delete(rid);
      }
      batchDeleteSelectedIds.clear();

      if (state.records.length === 0) {
        isBatchEditMode = false;
      }

      saveState({ pushCloud: true, syncLabel: `批次刪除 ${count} 筆體重` });
      renderAll();
      showToast(`已批次刪除 ${count} 筆體重紀錄`);
    });

    // Table actions
    els.weightListBody.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === "edit-record") {
        startEditRecord(id);
      } else if (action === "delete-record") {
        if (!confirm("確定要刪除這筆體重紀錄嗎？")) return;
        state.records = state.records.filter((r) => r.id !== id);
        if (els.editingRecordId.value === id) resetWeightForm();
        saveState({ pushCloud: true, syncLabel: "刪除體重紀錄" });
        renderAll();
        showToast("已刪除體重紀錄");
      }
    });

    // Export / Import JSON backup
    els.exportDataBtn.addEventListener("click", () => {
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        parrots: state.parrots,
        records: state.records,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `parrot-weights-${getTodayTaiwanISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("已下載 JSON 備份檔");
    });

    els.importDataInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (!Array.isArray(data.parrots) || !Array.isArray(data.records)) {
            throw new Error("備份檔格式不正確");
          }
          if (!confirm(`將匯入 ${data.parrots.length} 隻鸚鵡與 ${data.records.length} 筆紀錄，並覆蓋目前資料，確定繼續嗎？`)) {
            return;
          }
          state.parrots = data.parrots;
          state.records = sanitizeIncomingRecords(data.records);
          state.selectedChartParrotIds = data.parrots.map((p) => p.id);
          state.listFilterParrotId = "all";
          state.isSampleData = false;
          state.sampleBannerDismissed = true;
          saveState({ pushCloud: true, syncLabel: "匯入 JSON 備份" });
          resetWeightForm();
          renderAll();
          showToast("備份資料匯入成功！");
        } catch (err) {
          showToast(err.message || "無法匯入此檔案", true);
        } finally {
          els.importDataInput.value = "";
        }
      };
      reader.readAsText(file);
    });

    // Refresh from cloud when returning to tab (never interrupts active push or batch edit)
    document.addEventListener("visibilitychange", () => {
      if (
        document.visibilityState === "visible" &&
        isCloudConfigured() &&
        !isPushingCloud &&
        !pendingCloudPush &&
        !isBatchEditMode &&
        Date.now() - lastPullMs > 15000
      ) {
        pullFromCloud({ silent: true });
      }
    });

    // Warn if user tries to close tab while a large cloud upload is still in flight
    window.addEventListener("beforeunload", (e) => {
      if (isPushingCloud || pendingCloudPush) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    // Responsive chart redraw (ONLY when width actually changes to prevent ResizeObserver loop)
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver((entries) => {
        if (state.viewMode === "list") return;
        const entry = entries[0];
        const newWidth = Math.floor((entry && entry.contentRect && entry.contentRect.width) || 0);
        if (newWidth >= 50 && Math.abs(newWidth - lastRenderedChartWidth) >= 2) {
          renderLineChart();
        }
      });
      observer.observe(els.chartStage);
    } else {
      window.addEventListener("resize", () => {
        if (state.viewMode !== "list") renderLineChart();
      });
    }
  }

  // ==================== Init ====================
  async function init() {
    loadSyncConfig();
    loadState();
    const nowTw = getNowTaiwanDateTimeLocal();
    els.recordDateInput.value = nowTw;
    els.batchDateInput.value = nowTw;
    bindEvents();
    renderAll();

    const boundViaLink = await checkCrossDeviceMagicLink();
    if (!boundViaLink) {
      if (isCloudConfigured()) {
        pullFromCloud({ silent: true });
      } else if (DEFAULT_CLOUD_URL) {
        let skipped = false;
        try {
          skipped = sessionStorage.getItem("parrot_unlock_skipped") === "1";
        } catch (_) {}
        if (!skipped) {
          openUnlockModal();
        }
      }
    }
  }

  init();
})();
