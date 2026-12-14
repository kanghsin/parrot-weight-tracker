(() => {
  "use strict";

  const STORAGE_KEY = "parrot_weight_tracker_v1";

  const PALETTE = [
    "#2d6a4f", // Forest Green
    "#e07a3d", // Mango Orange
    "#2b7bbb", // Sky Blue
    "#c44569", // Berry Pink
    "#8e54b5", // Plum Purple
    "#d4a017", // Golden Sun
    "#1b998b", // Teal Feather
    "#b5533c", // Terracotta
  ];

  // State
  let state = {
    parrots: [],
    records: [],
    selectedChartParrotIds: [],
    chartRange: "30", // "7" | "30" | "90" | "all"
    viewMode: "both", // "both" | "chart" | "list"
    listFilterParrotId: "all",
    listSort: "date-desc",
    isSampleData: false,
    sampleBannerDismissed: false,
  };

  let modalDraftAvatar = null; // null => default SVG, string => dataURL
  let modalSelectedColor = PALETTE[0];
  let quickAvatarTargetParrotId = null;

  // DOM Elements
  const els = {
    sampleBanner: document.getElementById("sampleBanner"),
    clearSampleBtn: document.getElementById("clearSampleBtn"),
    dismissSampleBannerBtn: document.getElementById("dismissSampleBannerBtn"),

    exportDataBtn: document.getElementById("exportDataBtn"),
    importDataInput: document.getElementById("importDataInput"),
    openAddParrotBtn: document.getElementById("openAddParrotBtn"),

    parrotCountPill: document.getElementById("parrotCountPill"),
    parrotGrid: document.getElementById("parrotGrid"),

    weightForm: document.getElementById("weightForm"),
    editingRecordId: document.getElementById("editingRecordId"),
    recordFormHint: document.getElementById("recordFormHint"),
    recordParrotPreview: document.getElementById("recordParrotPreview"),
    recordParrotSelect: document.getElementById("recordParrotSelect"),
    recordDateInput: document.getElementById("recordDateInput"),
    recordWeightInput: document.getElementById("recordWeightInput"),
    recordNoteInput: document.getElementById("recordNoteInput"),
    saveRecordBtn: document.getElementById("saveRecordBtn"),
    cancelEditRecordBtn: document.getElementById("cancelEditRecordBtn"),

    segButtons: document.querySelectorAll(".seg-btn"),
    chartSection: document.getElementById("chartSection"),
    listSection: document.getElementById("listSection"),

    rangeButtons: document.querySelectorAll(".range-btn"),
    selectAllChartBtn: document.getElementById("selectAllChartBtn"),
    clearAllChartBtn: document.getElementById("clearAllChartBtn"),
    chartParrotCheckboxes: document.getElementById("chartParrotCheckboxes"),
    chartStage: document.getElementById("chartStage"),
    weightChartSvg: document.getElementById("weightChartSvg"),
    chartTooltip: document.getElementById("chartTooltip"),
    chartEmptyState: document.getElementById("chartEmptyState"),
    chartEmptyMessage: document.getElementById("chartEmptyMessage"),

    listSummaryText: document.getElementById("listSummaryText"),
    listParrotFilter: document.getElementById("listParrotFilter"),
    listSortSelect: document.getElementById("listSortSelect"),
    listTableWrap: document.getElementById("listTableWrap"),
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
    deleteParrotInModalBtn: document.getElementById("deleteParrotInModalBtn"),

    toastContainer: document.getElementById("toastContainer"),
  };

  // Utilities
  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getTodayISO() {
    return formatDateISO(new Date());
  }

  function addDaysISO(baseISO, offsetDays) {
    const [y, m, d] = baseISO.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + offsetDays);
    return formatDateISO(dt);
  }

  function parseDateMs(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  function formatShortDate(iso) {
    const parts = iso.split("-");
    if (parts.length !== 3) return iso;
    return `${Number(parts[1])}/${Number(parts[2])}`;
  }

  function formatWeight(num) {
    const rounded = Math.round(num * 10) / 10;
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
    }, 2600);
  }

  // Generate cute default SVG parrot avatar in the chosen color
  function createDefaultAvatarDataUrl(color = "#2d6a4f", label = "") {
    const initial = label ? label.trim().slice(0, 1) : "";
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
        <rect width="120" height="120" rx="60" fill="${color}1f"/>
        <circle cx="60" cy="60" r="56" fill="${color}1a"/>
        <path d="M77 38c-4.5-7.2-12.5-11-21.2-9.6-12 2-20 13-19.3 26l1.4 26.8c.3 4.3 4 7.7 8.4 7.4 11.8-.7 23.8-7.4 28.5-19.8 3-8 2.6-16.7 1-22.4l8.3-1.7c2-.4 2.7-3 .9-4.3L77 38z" fill="${color}"/>
        <path d="M76 40.3c5-.3 9.7 2.4 11 6.7-4.3 1-8.3.7-11.3-1l.3-5.7z" fill="#f0ad4e"/>
        <circle cx="64.5" cy="41.8" r="4.5" fill="#ffffff"/>
        <circle cx="65.6" cy="41.5" r="2.2" fill="#1c2420"/>
        <path d="M44 61.5c6.7-2.4 16.7-.3 20.5 7-4.4 7.4-13.5 11-20.8 9.7L44 61.5z" fill="#ffffff" fill-opacity="0.28"/>
        ${initial ? `<text x="60" y="106" text-anchor="middle" font-family="Noto Sans TC, sans-serif" font-size="16" font-weight="700" fill="${color}">${escapeHtml(initial)}</text>` : ""}
      </svg>
    `.trim();
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function getParrotAvatarSrc(parrot) {
    if (!parrot) return createDefaultAvatarDataUrl(PALETTE[0]);
    return parrot.avatar || createDefaultAvatarDataUrl(parrot.color || PALETTE[0], parrot.name);
  }

  // Image center-crop and compress to 256x256 JPEG data URL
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
          const size = 256;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, size, size);

          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

          const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Persistence
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error("Failed to save state:", err);
      showToast("儲存空間已滿，建議匯出備份或減少大頭貼數量。", true);
    }
  }

  function createSampleState() {
    const today = getTodayISO();
    const p1Id = generateId("parrot");
    const p2Id = generateId("parrot");
    const p3Id = generateId("parrot");

    const parrots = [
      { id: p1Id, name: "小綠", species: "綠和尚鸚鵡", color: "#2d6a4f", avatar: null },
      { id: p2Id, name: "芒果", species: "黃化玄鳳", color: "#e07a3d", avatar: null },
      { id: p3Id, name: "藍莓", species: "藍和尚鸚鵡", color: "#2b7bbb", avatar: null },
    ];

    const records = [
      { id: generateId("rec"), parrotId: p1Id, date: addDaysISO(today, -14), weight: 102.5, note: "早晨飯前", createdAt: Date.now() - 140000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysISO(today, -11), weight: 103.8, note: "", createdAt: Date.now() - 110000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysISO(today, -8), weight: 104.2, note: "食慾很好", createdAt: Date.now() - 80000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysISO(today, -5), weight: 103.5, note: "剛換完尾羽", createdAt: Date.now() - 50000 },
      { id: generateId("rec"), parrotId: p1Id, date: addDaysISO(today, -2), weight: 105.0, note: "", createdAt: Date.now() - 20000 },
      { id: generateId("rec"), parrotId: p1Id, date: today, weight: 105.6, note: "精神超好", createdAt: Date.now() - 1000 },

      { id: generateId("rec"), parrotId: p2Id, date: addDaysISO(today, -14), weight: 88.0, note: "飯前量測", createdAt: Date.now() - 139000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysISO(today, -10), weight: 89.2, note: "", createdAt: Date.now() - 100000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysISO(today, -6), weight: 88.5, note: "剛洗完澡", createdAt: Date.now() - 60000 },
      { id: generateId("rec"), parrotId: p2Id, date: addDaysISO(today, -3), weight: 90.1, note: "多吃了小米穗", createdAt: Date.now() - 30000 },
      { id: generateId("rec"), parrotId: p2Id, date: today, weight: 90.4, note: "", createdAt: Date.now() - 900 },

      { id: generateId("rec"), parrotId: p3Id, date: addDaysISO(today, -12), weight: 96.0, note: "", createdAt: Date.now() - 120000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysISO(today, -7), weight: 97.4, note: "", createdAt: Date.now() - 70000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysISO(today, -4), weight: 96.8, note: "", createdAt: Date.now() - 40000 },
      { id: generateId("rec"), parrotId: p3Id, date: addDaysISO(today, -1), weight: 98.2, note: "乖乖站電子秤", createdAt: Date.now() - 10000 },
    ];

    return {
      parrots,
      records,
      selectedChartParrotIds: [p1Id, p2Id, p3Id],
      chartRange: "30",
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
          };
          // Ensure selectedChartParrotIds only references existing parrots
          const validIds = new Set(state.parrots.map((p) => p.id));
          state.selectedChartParrotIds = (state.selectedChartParrotIds || []).filter((id) => validIds.has(id));
          return;
        }
      }
    } catch (err) {
      console.warn("Could not parse saved state, initializing defaults:", err);
    }
    state = createSampleState();
    saveState();
  }

  // Computed helpers
  function getParrotById(id) {
    return state.parrots.find((p) => p.id === id) || null;
  }

  function getChronologicalRecordsForParrot(parrotId) {
    return state.records
      .filter((r) => r.parrotId === parrotId)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.createdAt || 0) - (b.createdAt || 0);
      });
  }

  // Map recordId -> delta from previous chronological record for the same parrot
  function computeRecordDeltas() {
    const deltaMap = new Map();
    for (const parrot of state.parrots) {
      const sorted = getChronologicalRecordsForParrot(parrot.id);
      for (let i = 0; i < sorted.length; i++) {
        if (i === 0) {
          deltaMap.set(sorted[i].id, null);
        } else {
          const diff = Math.round((sorted[i].weight - sorted[i - 1].weight) * 10) / 10;
          deltaMap.set(sorted[i].id, diff);
        }
      }
    }
    return deltaMap;
  }

  function renderDeltaBadge(delta) {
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

  // Render Functions
  function renderSampleBanner() {
    const show = state.isSampleData && !state.sampleBannerDismissed;
    els.sampleBanner.classList.toggle("hidden", !show);
  }

  function renderParrotCards() {
    els.parrotCountPill.textContent = `${state.parrots.length} 隻`;
    const fragments = [];

    for (const parrot of state.parrots) {
      const records = getChronologicalRecordsForParrot(parrot.id);
      const latest = records.length > 0 ? records[records.length - 1] : null;
      const prev = records.length > 1 ? records[records.length - 2] : null;
      const delta = latest && prev ? Math.round((latest.weight - prev.weight) * 10) / 10 : null;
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

  function renderWeightList() {
    const deltaMap = computeRecordDeltas();
    let rows = state.records.filter((r) => {
      if (!getParrotById(r.parrotId)) return false;
      if (state.listFilterParrotId !== "all" && r.parrotId !== state.listFilterParrotId) return false;
      return true;
    });

    rows.sort((a, b) => {
      switch (state.listSort) {
        case "date-asc":
          if (a.date !== b.date) return a.date.localeCompare(b.date);
          return (a.createdAt || 0) - (b.createdAt || 0);
        case "weight-desc":
          return b.weight - a.weight || b.date.localeCompare(a.date);
        case "weight-asc":
          return a.weight - b.weight || b.date.localeCompare(a.date);
        case "date-desc":
        default:
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return (b.createdAt || 0) - (a.createdAt || 0);
      }
    });

    els.listSummaryText.textContent = `共 ${rows.length} 筆紀錄`;

    if (rows.length === 0) {
      els.listTableWrap.classList.add("hidden");
      els.listEmptyState.classList.remove("hidden");
      els.listEmptyMessage.textContent =
        state.parrots.length === 0
          ? "請先新增鸚鵡，再開始記錄體重！"
          : "此篩選條件下還沒有體重紀錄，在上方輸入第一筆體重吧！";
      return;
    }

    els.listTableWrap.classList.remove("hidden");
    els.listEmptyState.classList.add("hidden");

    els.weightListBody.innerHTML = rows
      .map((rec) => {
        const parrot = getParrotById(rec.parrotId);
        const avatarSrc = getParrotAvatarSrc(parrot);
        const delta = deltaMap.get(rec.id);
        return `
          <tr>
            <td>${escapeHtml(rec.date)}</td>
            <td>
              <div class="table-parrot-cell">
                <img class="table-parrot-avatar" src="${avatarSrc}" alt="${escapeHtml(parrot.name)}" style="--parrot-color: ${escapeHtml(parrot.color)};" />
                <span>${escapeHtml(parrot.name)}</span>
              </div>
            </td>
            <td class="num-col"><span class="table-weight-val">${formatWeight(rec.weight)} g</span></td>
            <td class="num-col">${renderDeltaBadge(delta)}</td>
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

  // Interactive SVG Multi-Series Line Chart
  function computeNiceTicks(minVal, maxVal, targetCount = 5) {
    let low = minVal;
    let high = maxVal;
    if (low === high) {
      const pad = Math.max(2, Math.round(low * 0.05));
      low = Math.max(0, low - pad);
      high = high + pad;
    } else {
      const margin = (high - low) * 0.14;
      low = Math.max(0, low - margin);
      high = high + margin;
    }

    const roughStep = (high - low) / Math.max(2, targetCount - 1);
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep || 1)));
    const residual = roughStep / magnitude;
    let niceStep;
    if (residual <= 1) niceStep = 1 * magnitude;
    else if (residual <= 2) niceStep = 2 * magnitude;
    else if (residual <= 5) niceStep = 5 * magnitude;
    else niceStep = 10 * magnitude;

    const niceMin = Math.floor(low / niceStep) * niceStep;
    const niceMax = Math.ceil(high / niceStep) * niceStep;

    const ticks = [];
    for (let v = niceMin; v <= niceMax + niceStep * 0.01; v += niceStep) {
      ticks.push(Math.round(v * 100) / 100);
    }
    return { min: niceMin, max: niceMax, ticks };
  }

  function hideChartTooltip() {
    els.chartTooltip.classList.add("hidden");
    const crosshair = els.weightChartSvg.querySelector("#chartCrosshair");
    if (crosshair) crosshair.setAttribute("opacity", "0");
  }

  function renderLineChart() {
    hideChartTooltip();
    const svg = els.weightChartSvg;

    if (state.parrots.length === 0) {
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      els.chartEmptyMessage.textContent = "請先點擊「新增鸚鵡」並記錄體重，折線圖就會顯示在這裡。";
      return;
    }

    const selectedSet = new Set(state.selectedChartParrotIds);
    const selectedParrots = state.parrots.filter((p) => selectedSet.has(p.id));

    if (selectedParrots.length === 0) {
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      els.chartEmptyMessage.textContent = "請在上方勾選至少一隻鸚鵡，以顯示體重折線圖。";
      return;
    }

    // Filter records by selected parrots and date range
    const allSelectedRecords = state.records.filter((r) => selectedSet.has(r.parrotId));
    let cutoffMs = null;
    if (state.chartRange !== "all" && allSelectedRecords.length > 0) {
      const days = Number(state.chartRange);
      const todayMs = parseDateMs(getTodayISO());
      const latestRecordMs = Math.max(...allSelectedRecords.map((r) => parseDateMs(r.date)));
      const anchorMs = Math.max(todayMs, latestRecordMs);
      cutoffMs = anchorMs - (days - 1) * 86400000;
    }

    const seriesList = selectedParrots
      .map((parrot) => {
        const points = getChronologicalRecordsForParrot(parrot.id).filter((r) => {
          if (cutoffMs === null) return true;
          return parseDateMs(r.date) >= cutoffMs;
        });
        return { parrot, points };
      })
      .filter((s) => s.points.length > 0);

    const allPoints = seriesList.flatMap((s) => s.points);
    if (allPoints.length === 0) {
      svg.innerHTML = "";
      els.chartEmptyState.classList.remove("hidden");
      els.chartEmptyMessage.textContent =
        state.chartRange === "all"
          ? "已勾選的鸚鵡目前還沒有體重紀錄。"
          : `所選鸚鵡在近 ${state.chartRange} 天內沒有體重紀錄，可試著切換成「全部」。`;
      return;
    }

    els.chartEmptyState.classList.add("hidden");

    const rect = els.chartStage.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width || 720));
    const height = width < 560 ? 290 : 350;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;

    const pad = { top: 20, right: 24, bottom: 42, left: 56 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    // X scale (by date timestamp)
    const times = allPoints.map((p) => parseDateMs(p.date));
    let minT = Math.min(...times);
    let maxT = Math.max(...times);
    const singleDay = minT === maxT;
    if (singleDay) {
      minT -= 86400000;
      maxT += 86400000;
    }
    const xOf = (dateISO) => {
      const t = parseDateMs(dateISO);
      return pad.left + ((t - minT) / (maxT - minT)) * plotW;
    };

    // Y scale
    const weights = allPoints.map((p) => p.weight);
    const yScale = computeNiceTicks(Math.min(...weights), Math.max(...weights), 5);
    const yOf = (w) => {
      return pad.top + plotH - ((w - yScale.min) / (yScale.max - yScale.min)) * plotH;
    };

    // X ticks (up to ~6 evenly spaced labels)
    const uniqueDates = Array.from(new Set(allPoints.map((p) => p.date))).sort();
    const maxXTicks = Math.max(2, Math.min(7, Math.floor(plotW / 85)));
    let xTickDates = [];
    if (uniqueDates.length <= maxXTicks) {
      xTickDates = uniqueDates;
    } else {
      for (let i = 0; i < maxXTicks; i++) {
        const idx = Math.round((i * (uniqueDates.length - 1)) / (maxXTicks - 1));
        xTickDates.push(uniqueDates[idx]);
      }
      xTickDates = Array.from(new Set(xTickDates));
    }

    const parts = [];

    // Horizontal gridlines & Y labels
    for (const tick of yScale.ticks) {
      const y = yOf(tick);
      parts.push(`<line class="chart-grid-line" x1="${pad.left}" y1="${y.toFixed(1)}" x2="${(width - pad.right).toFixed(1)}" y2="${y.toFixed(1)}" />`);
      parts.push(`<text class="chart-axis-label" x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${formatWeight(tick)}g</text>`);
    }

    // Bottom axis line
    const axisY = pad.top + plotH;
    parts.push(`<line class="chart-axis-line" x1="${pad.left}" y1="${axisY}" x2="${width - pad.right}" y2="${axisY}" />`);

    // X axis labels
    for (const dISO of xTickDates) {
      const x = xOf(dISO);
      parts.push(`<line class="chart-axis-line" x1="${x.toFixed(1)}" y1="${axisY}" x2="${x.toFixed(1)}" y2="${axisY + 5}" />`);
      parts.push(`<text class="chart-axis-label" x="${x.toFixed(1)}" y="${axisY + 22}" text-anchor="middle">${escapeHtml(formatShortDate(dISO))}</text>`);
    }

    // Vertical crosshair placeholder
    parts.push(`<line id="chartCrosshair" class="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${axisY}" opacity="0" />`);

    // Series lines & subtle area glow
    const pointMetaMap = new Map();

    for (const { parrot, points } of seriesList) {
      const coords = points.map((pt) => ({
        x: xOf(pt.date),
        y: yOf(pt.weight),
        pt,
      }));

      if (coords.length > 1) {
        const dPath = coords
          .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(" ");
        parts.push(`<path class="chart-series-line" d="${dPath}" stroke="${escapeHtml(parrot.color)}" />`);
      }

      for (const c of coords) {
        const key = c.pt.id;
        pointMetaMap.set(key, { x: c.x, y: c.y, parrot, record: c.pt });
        parts.push(`
          <g class="chart-point-group" data-point-id="${escapeHtml(key)}">
            <circle class="chart-point" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="5" fill="#ffffff" stroke="${escapeHtml(parrot.color)}" stroke-width="2.8" />
            <circle class="chart-point-hit" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="14" tabindex="0" role="button" aria-label="${escapeHtml(parrot.name)} ${escapeHtml(c.pt.date)} ${formatWeight(c.pt.weight)} 克" />
          </g>
        `);
      }
    }

    svg.innerHTML = parts.join("");

    // Attach hover / focus listeners for tooltips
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
            <div class="tooltip-date">${escapeHtml(record.date)}</div>
          </div>
        </div>
        <div class="tooltip-weight">${formatWeight(record.weight)} g</div>
        ${record.note ? `<div class="tooltip-note">${escapeHtml(record.note)}</div>` : ""}
      `;

      // Position tooltip cleanly inside stage; flip below dot if near top edge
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
    renderParrotCards();
    renderRecordFormParrotOptions();
    renderRangeButtons();
    renderChartCheckboxes();
    renderListFilterOptions();
    renderWeightList();
    renderViewMode();
  }

  // Parrot Modal Logic
  function renderColorSwatches() {
    els.colorSwatches.innerHTML = PALETTE.map(
      (hex) => `
      <button type="button" class="color-swatch ${hex === modalSelectedColor ? "selected" : ""}" style="background: ${hex};" data-color="${hex}" role="radio" aria-checked="${hex === modalSelectedColor}" aria-label="選擇顏色 ${hex}"></button>
    `
    ).join("");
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
      modalSelectedColor = parrot.color || PALETTE[0];
      modalDraftAvatar = parrot.avatar || null;
      els.deleteParrotInModalBtn.classList.remove("hidden");
    } else {
      els.parrotModalTitle.textContent = "新增鸚鵡";
      els.editingParrotId.value = "";
      els.parrotNameInput.value = "";
      els.parrotSpeciesInput.value = "";
      // Pick next unused color from palette if available
      const used = new Set(state.parrots.map((p) => p.color));
      modalSelectedColor = PALETTE.find((c) => !used.has(c)) || PALETTE[state.parrots.length % PALETTE.length];
      modalDraftAvatar = null;
      els.deleteParrotInModalBtn.classList.add("hidden");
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

  // Record Editing Helpers
  function resetWeightForm() {
    els.editingRecordId.value = "";
    els.recordDateInput.value = getTodayISO();
    els.recordWeightInput.value = "";
    els.recordNoteInput.value = "";
    els.saveRecordBtn.textContent = "新增紀錄";
    els.recordFormHint.textContent = "選擇鸚鵡並輸入今日克數";
    els.cancelEditRecordBtn.classList.add("hidden");
  }

  function startEditRecord(recordId) {
    const rec = state.records.find((r) => r.id === recordId);
    if (!rec) return;
    els.editingRecordId.value = rec.id;
    els.recordParrotSelect.value = rec.parrotId;
    updateRecordParrotPreview();
    els.recordDateInput.value = rec.date;
    els.recordWeightInput.value = rec.weight;
    els.recordNoteInput.value = rec.note || "";
    els.saveRecordBtn.textContent = "更新紀錄";
    els.recordFormHint.textContent = "正在編輯既有的體重紀錄";
    els.cancelEditRecordBtn.classList.remove("hidden");
    els.weightForm.scrollIntoView({ behavior: "smooth", block: "center" });
    els.recordWeightInput.focus();
  }

  // Event Bindings
  function bindEvents() {
    // Open add parrot modal
    els.openAddParrotBtn.addEventListener("click", () => openParrotModal(null));

    // Parrot grid delegation (quick avatar upload, edit parrot, grid add button)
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

    // Quick avatar upload on card click
    els.quickAvatarInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !quickAvatarTargetParrotId) return;
      const parrot = getParrotById(quickAvatarTargetParrotId);
      if (!parrot) return;
      try {
        const dataUrl = await processAvatarFile(file);
        parrot.avatar = dataUrl;
        saveState();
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
      saveState();
      resetWeightForm();
      renderAll();
      showToast("已清空範例資料，歡迎新增您家的鸚鵡！");
    });

    els.dismissSampleBannerBtn.addEventListener("click", () => {
      state.sampleBannerDismissed = true;
      saveState();
      renderSampleBanner();
    });

    // Parrot modal events
    els.closeParrotModalBtn.addEventListener("click", closeParrotModal);
    els.cancelParrotModalBtn.addEventListener("click", closeParrotModal);
    els.parrotModal.addEventListener("click", (e) => {
      if (e.target === els.parrotModal) closeParrotModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.parrotModal.classList.contains("hidden")) {
        closeParrotModal();
      }
    });

    els.parrotNameInput.addEventListener("input", () => {
      if (!modalDraftAvatar) updateModalAvatarPreview();
    });

    els.colorSwatches.addEventListener("click", (e) => {
      const btn = e.target.closest(".color-swatch");
      if (!btn) return;
      modalSelectedColor = btn.dataset.color;
      renderColorSwatches();
      updateModalAvatarPreview();
    });

    // Avatar upload inside modal (click, file input, drag-and-drop)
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

    // Submit parrot modal
    els.parrotForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = els.parrotNameInput.value.trim();
      const species = els.parrotSpeciesInput.value.trim();
      if (!name) {
        showToast("請輸入鸚鵡名字", true);
        els.parrotNameInput.focus();
        return;
      }

      const editId = els.editingParrotId.value;
      if (editId) {
        const parrot = getParrotById(editId);
        if (parrot) {
          parrot.name = name;
          parrot.species = species;
          parrot.color = modalSelectedColor;
          parrot.avatar = modalDraftAvatar;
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
        state.selectedChartParrotIds.push(newParrot.id);
        state.isSampleData = false;
        showToast(`已新增鸚鵡「${name}」！`);
      }

      saveState();
      closeParrotModal();
      renderAll();
    });

    // Delete parrot
    els.deleteParrotInModalBtn.addEventListener("click", () => {
      const editId = els.editingParrotId.value;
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

      saveState();
      closeParrotModal();
      renderAll();
      showToast(`已刪除「${parrot.name}」`);
    });

    // Record weight form
    els.recordParrotSelect.addEventListener("change", updateRecordParrotPreview);

    els.weightForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const parrotId = els.recordParrotSelect.value;
      const date = els.recordDateInput.value;
      const weight = parseFloat(els.recordWeightInput.value);
      const note = els.recordNoteInput.value.trim();

      if (!parrotId || !getParrotById(parrotId)) {
        showToast("請先新增並選擇一隻鸚鵡", true);
        return;
      }
      if (!date) {
        showToast("請選擇量測日期", true);
        return;
      }
      if (isNaN(weight) || weight <= 0 || weight > 5000) {
        showToast("請輸入有效的體重（1 ~ 5000 g）", true);
        return;
      }

      const roundedWeight = Math.round(weight * 10) / 10;
      const editRecId = els.editingRecordId.value;

      if (editRecId) {
        const rec = state.records.find((r) => r.id === editRecId);
        if (rec) {
          rec.parrotId = parrotId;
          rec.date = date;
          rec.weight = roundedWeight;
          rec.note = note;
          showToast("體重紀錄已更新");
        }
      } else {
        state.records.push({
          id: generateId("rec"),
          parrotId,
          date,
          weight: roundedWeight,
          note,
          createdAt: Date.now(),
        });
        state.isSampleData = false;
        // Make sure this parrot is visible on chart if user just logged it and nothing else selected
        if (state.selectedChartParrotIds.length === 0) {
          state.selectedChartParrotIds.push(parrotId);
        }
        const parrot = getParrotById(parrotId);
        showToast(`已記錄 ${parrot.name}：${formatWeight(roundedWeight)} g`);
      }

      saveState();
      resetWeightForm();
      renderAll();
    });

    els.cancelEditRecordBtn.addEventListener("click", resetWeightForm);

    // View mode toggle
    els.segButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        saveState();
        renderViewMode();
      });
    });

    // Chart date range buttons
    els.rangeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartRange = btn.dataset.range;
        saveState();
        renderRangeButtons();
        renderLineChart();
      });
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
      saveState();
      renderChartCheckboxes();
      renderLineChart();
    });

    els.selectAllChartBtn.addEventListener("click", () => {
      state.selectedChartParrotIds = state.parrots.map((p) => p.id);
      saveState();
      renderChartCheckboxes();
      renderLineChart();
    });

    els.clearAllChartBtn.addEventListener("click", () => {
      state.selectedChartParrotIds = [];
      saveState();
      renderChartCheckboxes();
      renderLineChart();
    });

    // List filter & sort
    els.listParrotFilter.addEventListener("change", (e) => {
      state.listFilterParrotId = e.target.value;
      saveState();
      renderWeightList();
    });

    els.listSortSelect.addEventListener("change", (e) => {
      state.listSort = e.target.value;
      saveState();
      renderWeightList();
    });

    // Weight table actions (edit / delete)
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
        saveState();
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
      a.download = `parrot-weights-${getTodayISO()}.json`;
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
          state.records = data.records;
          state.selectedChartParrotIds = data.parrots.map((p) => p.id);
          state.listFilterParrotId = "all";
          state.isSampleData = false;
          state.sampleBannerDismissed = true;
          saveState();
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

    // Responsive chart redraw
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (state.viewMode !== "list") {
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

  // Init
  function init() {
    loadState();
    els.recordDateInput.value = getTodayISO();
    bindEvents();
    renderAll();
  }

  init();
})();
