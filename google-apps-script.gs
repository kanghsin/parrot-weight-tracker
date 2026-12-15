/**
 * 鸚鵡體重日記 — Google 試算表永久雲端同步腳本（Google Apps Script）
 *
 * 使用步驟（約 2 分鐘，免費永久保存且可跨裝置同步）：
 * 1. 新建一個私人 Google 試算表（https://sheets.new）
 * 2. 點上方選單「擴充功能」→「Apps Script」
 * 3. 將編輯器原本內容全部刪除，貼上這整份程式碼並按儲存（Ctrl+S）
 * 4. （選填）修改下方的 SYNC_PASSCODE，設一組只有您知道的同步密碼
 * 5. 點右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 6. 按「部署」並完成 Google 授權後，複製「網頁應用程式網址」（結尾為 /exec）
 * 7. 回到鸚鵡體重日記網頁，點右上角「☁️ 雲端同步」貼上網址即可完成！
 */

// 選填：設一組同步密碼（例如 "parrot2026"）；留空 "" 代表不設密碼
const SYNC_PASSCODE = "";

const SHEET_PARROTS = "鸚鵡成員";
const SHEET_RECORDS = "體重紀錄";
const SHEET_META = "同步資訊";

const PARROT_HEADERS = ["id", "名字", "品種", "代表色", "大頭貼資料"];
const RECORD_HEADERS = ["id", "日期", "鸚鵡ID", "鸚鵡名字", "體重(g)", "備註", "建立時間"];
const META_HEADERS = ["項目", "值"];

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function verifyPasscode(token) {
  if (!SYNC_PASSCODE) return true;
  return String(token || "") === String(SYNC_PASSCODE);
}

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const parrotSheet = ensureSheet(ss, SHEET_PARROTS, PARROT_HEADERS);
  const recordSheet = ensureSheet(ss, SHEET_RECORDS, RECORD_HEADERS);
  const metaSheet = ensureSheet(ss, SHEET_META, META_HEADERS);
  return { parrotSheet, recordSheet, metaSheet };
}

function readState() {
  const { parrotSheet, recordSheet, metaSheet } = getOrCreateSheets();

  // Read meta
  const metaMap = {};
  const metaLast = metaSheet.getLastRow();
  if (metaLast >= 2) {
    const rows = metaSheet.getRange(2, 1, metaLast - 1, 2).getValues();
    rows.forEach(function (row) {
      const k = String(row[0] || "").trim();
      if (k) metaMap[k] = row[1];
    });
  }

  // Read parrots
  const parrots = [];
  const parrotLast = parrotSheet.getLastRow();
  if (parrotLast >= 2) {
    const rows = parrotSheet.getRange(2, 1, parrotLast - 1, PARROT_HEADERS.length).getValues();
    rows.forEach(function (row) {
      const id = String(row[0] || "").trim();
      const name = String(row[1] || "").trim();
      if (!id || !name) return;
      const avatarRaw = String(row[4] || "").trim();
      parrots.push({
        id: id,
        name: name,
        species: String(row[2] || "").trim(),
        color: String(row[3] || "#d99b16").trim() || "#d99b16",
        avatar: avatarRaw || null,
      });
    });
  }

  // Read records
  const records = [];
  const recordLast = recordSheet.getLastRow();
  if (recordLast >= 2) {
    const rows = recordSheet.getRange(2, 1, recordLast - 1, RECORD_HEADERS.length).getValues();
    rows.forEach(function (row) {
      const id = String(row[0] || "").trim();
      const parrotId = String(row[2] || "").trim();
      const weight = Number(row[4]);
      if (!id || !parrotId || !(weight > 0)) return;

      let dateStr = "";
      if (row[1] instanceof Date) {
        const hh = Utilities.formatDate(row[1], "Asia/Taipei", "HH");
        const mm = Utilities.formatDate(row[1], "Asia/Taipei", "mm");
        if (hh === "00" && mm === "00") {
          dateStr = Utilities.formatDate(row[1], "Asia/Taipei", "yyyy-MM-dd");
        } else {
          dateStr = Utilities.formatDate(row[1], "Asia/Taipei", "yyyy-MM-dd'T'HH:mm");
        }
      } else {
        dateStr = String(row[1] || "").trim();
      }
      if (!dateStr) return;

      records.push({
        id: id,
        date: dateStr,
        parrotId: parrotId,
        weight: Math.round(weight * 10) / 10,
        note: String(row[5] || ""),
        createdAt: Number(row[6]) || 0,
      });
    });
  }

  const hasData = parrots.length > 0 || records.length > 0 || Boolean(metaMap.updatedAt);

  return {
    ok: true,
    hasData: hasData,
    parrots: parrots,
    records: records,
    updatedAt: metaMap.updatedAt ? String(metaMap.updatedAt) : null,
  };
}

function writeState(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const { parrotSheet, recordSheet, metaSheet } = getOrCreateSheets();
    const nowIso = new Date().toISOString();

    const parrots = Array.isArray(payload.parrots) ? payload.parrots : [];
    const records = Array.isArray(payload.records) ? payload.records : [];

    const parrotNameById = {};
    const parrotRows = [PARROT_HEADERS];
    parrots.forEach(function (p) {
      if (!p || !p.id || !p.name) return;
      const id = String(p.id).trim();
      const name = String(p.name).trim();
      parrotNameById[id] = name;
      // Guard against Google Sheets 50,000-char cell limit
      let avatar = p.avatar ? String(p.avatar) : "";
      if (avatar.length > 49000) {
        avatar = "";
      }
      parrotRows.push([
        id,
        name,
        String(p.species || "").trim(),
        String(p.color || "#d99b16").trim(),
        avatar,
      ]);
    });

    parrotSheet.clearContents();
    parrotSheet.getRange(1, 1, parrotRows.length, PARROT_HEADERS.length).setValues(parrotRows);

    const recordRows = [RECORD_HEADERS];
    records.forEach(function (r) {
      if (!r || !r.id || !r.parrotId || !(Number(r.weight) > 0)) return;
      const pid = String(r.parrotId).trim();
      recordRows.push([
        String(r.id).trim(),
        String(r.date || "").trim(),
        pid,
        parrotNameById[pid] || "",
        Math.round(Number(r.weight) * 10) / 10,
        String(r.note || ""),
        Number(r.createdAt) || Date.now(),
      ]);
    });

    recordSheet.clearContents();
    if (recordRows.length > 1) {
      recordSheet.getRange(2, 2, recordRows.length - 1, 1).setNumberFormat("@");
    }
    recordSheet.getRange(1, 1, recordRows.length, RECORD_HEADERS.length).setValues(recordRows);

    const metaRows = [
      META_HEADERS,
      ["updatedAt", nowIso],
      ["version", "1"],
    ];
    metaSheet.clearContents();
    metaSheet.getRange(1, 1, metaRows.length, 2).setValues(metaRows);

    return {
      ok: true,
      updatedAt: nowIso,
      parrotCount: parrotRows.length - 1,
      recordCount: recordRows.length - 1,
    };
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    const token = e && e.parameter ? e.parameter.token : "";
    if (!verifyPasscode(token)) {
      return jsonResponse({ ok: false, error: "INVALID_PASSCODE" });
    }
    return jsonResponse(readState());
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData ? e.postData.contents : "{}";
    const payload = JSON.parse(raw);
    if (!verifyPasscode(payload.token)) {
      return jsonResponse({ ok: false, error: "INVALID_PASSCODE" });
    }
    return jsonResponse(writeState(payload));
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}
