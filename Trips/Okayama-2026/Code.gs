const SPREADSHEET_ID = '1sJZjqZ60cUJrMvfbPUM6EwoG4wZf5S-BTWs_5or5yEw';
const TRIP_TITLE = '岡山保佑一定好天氣';

const SOURCE_RANGES = {
  schedule: { sheetName: 'schedule', range: 'A1:K100', rowCount: 100, columnCount: 11, expandMergedCells: true },
  food: { sheetName: 'food', range: 'A1:K100', rowCount: 100, columnCount: 11 },
};

function doGet(e) {
  if (e && e.parameter && e.parameter.appBridge) return handleAppBridge_(e);
  return HtmlService
    .createTemplateFromFile('Index')
    .evaluate()
    .setTitle(TRIP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getTripData() {
  // Preserve the original endpoint for older HTML and editor diagnostics.
  const scheduleData = getScheduleData();
  const details = getTripDetails();
  return {
    ...details,
    ...scheduleData,
    kobeSpot: (details.spotSheets.find((sheet) => sheet.name.toLowerCase() === 'kobe spot') || {}).rows || [],
    spot: (details.spotSheets.find((sheet) => sheet.name.toLowerCase() === 'spot') || {}).rows || [],
    spotReferences: collectSpotReferences_(details.spotSheets, details.hotel || []),
  };
}

// Keep the first visible itinerary independent of images and Maps services.
function getScheduleData() {
  const startedAt = Date.now();
  let schedule;
  try {
    schedule = readGridRanges_([SOURCE_RANGES.schedule])[0];
    console.info('schedule: Sheets API batch', Date.now() - startedAt);
  } catch (error) {
    console.warn('行程批次讀取未啟用，改用相容讀取：', error.message || String(error));
    schedule = readRichRange_(SpreadsheetApp.openById(SPREADSHEET_ID), SOURCE_RANGES.schedule);
    console.info('schedule: compatibility reader', Date.now() - startedAt);
  }
  return {
    schedule: trimEmptyEdges_(schedule),
    updatedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'),
  };
}

const MAP_URL_PATTERN = /^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps(?:\/|\?)|(?:www\.|maps\.)?google\.(?:com|co\.jp|com\.tw)\/(?:maps(?:\/|\?)|\?))/i;

// Read formatted text, all link types, formulas and merge bounds together.
// Keep the field mask narrow: no styling, notes or unrelated sheets.
function readGridRanges_(configs) {
  if (typeof Sheets === 'undefined') throw new Error('請啟用 Google Sheets API（v4）。');
  const response = Sheets.Spreadsheets.get(SPREADSHEET_ID, {
    ranges: configs.map((config) => "'" + config.sheetName.replace(/'/g, "''") + "'!" + config.range),
    fields: 'sheets(properties(title),merges(startRowIndex,endRowIndex,startColumnIndex,endColumnIndex),data(startRow,startColumn,rowData(values(formattedValue,hyperlink,userEnteredValue(formulaValue),textFormatRuns(format(link(uri))),chipRuns(chip(richLinkProperties(uri)))))))',
  });
  return configs.map((config) => {
    const sheet = (response.sheets || []).find((item) => item.properties.title === config.sheetName);
    if (!sheet) throw new Error('批次資料缺少工作表：' + config.sheetName);
    return gridRows_(sheet, config);
  });
}

// All configured ranges start at A1. Empty API cells/rows are omitted, so
// restore their positions before expanding merges or overlaying image cells.
function gridRows_(sheet, config) {
  const rows = Array.from({ length: config.rowCount }, () =>
    Array.from({ length: config.columnCount }, () => ({ text: '', url: '' })));
  (sheet.data || []).forEach((grid) => {
    (grid.rowData || []).forEach((row, rowOffset) => {
      const rowIndex = (grid.startRow || 0) + rowOffset;
      if (rowIndex >= rows.length) return;
      (row.values || []).forEach((value, columnOffset) => {
        const columnIndex = (grid.startColumn || 0) + columnOffset;
        if (columnIndex >= config.columnCount) return;
        const formula = value.userEnteredValue?.formulaValue || '';
        const links = [...new Set((value.textFormatRuns || [])
          .map((run) => run.format?.link?.uri).filter(Boolean))];
        const cell = {
          text: value.formattedValue || '',
          url: value.hyperlink || (links.length === 1 ? links[0] : '') || richCellUrl_(null, formula),
        };
        if (columnIndex < 2) {
          const mapUrl = mapChipUrl_(value);
          if (mapUrl) cell.mapUrl = mapUrl;
        }
        if (config.readFirstColumnImages && columnIndex === 0) {
          const imageUrl = imageFormulaUrl_(formula);
          if (imageUrl) {
            rows[rowIndex][columnIndex] = { text: '', url: '', imageUrl, imageAlt: '' };
            return;
          }
        }
        rows[rowIndex][columnIndex] = cell;
      });
    });
  });
  if (config.expandMergedCells) {
    (sheet.merges || []).forEach((merge) => {
      const firstRow = merge.startRowIndex || 0;
      const firstColumn = merge.startColumnIndex || 0;
      const lastRow = Math.min(merge.endRowIndex, rows.length) - 1;
      const lastColumn = Math.min(merge.endColumnIndex, config.columnCount) - 1;
      const anchor = rows[firstRow]?.[firstColumn];
      if (!anchor) return;
      for (let row = firstRow; row <= lastRow; row += 1) {
        for (let column = firstColumn; column <= lastColumn; column += 1) {
          rows[row][column] = { ...anchor, mergeStartRow: firstRow, mergeEndRow: lastRow };
        }
      }
    });
  }
  return rows;
}

function getTripDetails() {
  const startedAt = Date.now();
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheets = spreadsheet.getSheets();
  const spots = sheets.filter((sheet) => /spot$/i.test(sheet.getName().trim()));
  const hotelSheet = sheets.find((sheet) => sheet.getName().trim().toLowerCase() === 'hotel');
  const configFor = (sheet, images) => {
    const range = sheet.getDataRange();
    return {
      sheetName: sheet.getName(), range: range.getA1Notation(),
      rowCount: range.getNumRows(), columnCount: range.getNumColumns(),
      readFirstColumnImages: images,
    };
  };
  const configs = [
    SOURCE_RANGES.food,
    ...spots.map((sheet) => configFor(sheet, true)),
    ...(hotelSheet ? [configFor(hotelSheet, false)] : []),
  ];
  let result;
  try { result = readGridRanges_(configs); }
  catch (error) {
    console.warn('旅遊資料批次讀取未啟用，改用相容讀取：', error.message || String(error));
  }
  let mapLocationError = '';
  const usedBatch = Boolean(result);
  if (usedBatch) {
    spots.forEach((sheet, index) => applyFirstColumnImages_(result[index + 1], sheet));
  } else {
    // Reuse discovery results; only the data reads need a fallback.
    result = configs.map((config) => readRichRange_(spreadsheet, config,
      sheets.find((sheet) => sheet.getName() === config.sheetName)));
    try {
      readMapChipUrls_(configs.map((config, index) => ({ name: config.sheetName, rows: result[index] })));
    } catch (error) {
      mapLocationError = '地圖智慧方塊讀取失敗：' + (error.message || String(error));
      console.warn(mapLocationError);
    }
  }
  const food = trimEmptyEdges_(result[0]);
  const spotSheets = spots.map((sheet, index) => ({
    name: sheet.getName().trim(), rows: trimEmptyEdges_(result[index + 1]),
  }));
  const hotel = hotelSheet ? trimEmptyEdges_(result[result.length - 1]) : [];
  const mapLocations = collectMapLocations_(spotSheets, hotel, food);
  console.info('details: ' + (usedBatch ? 'Sheets API batch + image columns' : 'compatibility reader'), Date.now() - startedAt);
  return { food, spotSheets, hotel, mapLocationError, mapLocations };
}

function imageFormulaUrl_(formula) {
  const match = String(formula || '').match(/^=\s*IMAGE\(\s*"((?:[^"]|"")*)"\s*(?:[,;)]|$)/i);
  const url = match ? match[1].replace(/""/g, '"') : '';
  return /^https?:\/\//i.test(url) ? url : '';
}

// Native CellImage URLs are unavailable in Sheets API. Share the overlay
// between both readers, keeping IMAGE formula URLs when content URLs are absent.
function applyFirstColumnImages_(rows, sheet, firstRow = 1) {
  if (!rows.length) return;
  const images = sheet.getRange(firstRow, 1, rows.length, 1).getValues();
  images.forEach((row, index) => {
    const value = row[0];
    if (!value || typeof value.getContentUrl !== 'function') return;
    const cell = rows[index][0];
    cell.imageRef = { sheet: sheet.getName(), row: firstRow + index, column: 1 };
    try {
      const imageUrl = value.getContentUrl() || cell.imageUrl || '';
      if (/^https?:\/\//i.test(imageUrl)) {
        cell.text = '';
        cell.url = '';
        cell.imageUrl = imageUrl;
        cell.imageAlt = value.getAltTextDescription() || value.getAltTextTitle() || '';
      }
    } catch (error) {
      // Keep the reference so the browser/APP can retry without losing the whole sheet.
      console.warn('儲存格圖片讀取失敗：', sheet.getName(), firstRow + index, error.message || String(error));
    }
  });
}

// Re-read native images only after a browser load failure. Never accepts a URL
// from the client: the image must belong to an allowed spot sheet cell in this workbook.
function getTripImage(sheetName, rowNumber, columnNumber) {
  if (typeof sheetName !== 'string' || !Number.isInteger(rowNumber) || rowNumber < 1) {
    throw new Error('無效的圖片位置。');
  }
  if (!/spot$/i.test(sheetName.trim())) {
    throw new Error('不支援的圖片工作表。');
  }
  const column = columnNumber === undefined ? 1 : columnNumber;
  if (!Number.isInteger(column) || column !== 1) {
    throw new Error('無效的圖片欄位。');
  }
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(sheetName);
  if (!sheet || rowNumber > sheet.getLastRow()) {
    throw new Error('找不到圖片儲存格。');
  }
  const value = sheet.getRange(rowNumber, column).getValue();
  if (!value || typeof value.getContentUrl !== 'function') {
    throw new Error('此儲存格沒有儲存格內圖片。');
  }
  const url = value.getContentUrl();
  if (!/^https:\/\//i.test(url)) {
    throw new Error('無法取得圖片網址。');
  }
  const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    throw new Error('原圖讀取失敗，請確認執行帳號可存取試算表。');
  }
  const blob = response.getBlob();
  const mime = String(blob.getContentType() || '').split(';')[0].trim().toLowerCase();
  if (!/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(mime)) {
    throw new Error('圖片來源未回傳可顯示的圖片。');
  }
  const bytes = blob.getBytes();
  if (bytes.length > 8 * 1024 * 1024) {
    throw new Error('圖片超過 8 MB，請縮小圖片後再試。');
  }
  return { dataUrl: 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes) };
}

function mapChipUrl_(value) {
  const urls = [...new Set((value.chipRuns || [])
    .map((run) => run.chip?.richLinkProperties?.uri || '')
    .filter((url) => MAP_URL_PATTERN.test(url)))];
  // Multiple places in a cell do not identify a single route endpoint.
  return urls.length === 1 ? urls[0] : '';
}

function trimEmptyEdges_(rows) {
  const hasData = (cell) => cell.text || cell.url || cell.mapUrl || cell.imageUrl || cell.imageRef;
  rows.forEach((row) => {
    while (row.length && !hasData(row[row.length - 1])) row.pop();
  });
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return rows;
}

// Place smart chips store their URLs in chipRuns, not RichTextValue hyperlinks.
// Read only the two location columns, in a single Sheets API request.
function readMapChipUrls_(mapSheets) {
  const sheets = mapSheets.filter((sheet) => sheet.rows.length);
  if (!sheets.length) return;
  if (typeof Sheets === 'undefined') {
    throw new Error('請在 Apps Script「服務」加入 Google Sheets API（v4）後重新部署。');
  }
  const byName = new Map(sheets.map((sheet) => [sheet.name.trim(), sheet.rows]));
  const response = Sheets.Spreadsheets.get(SPREADSHEET_ID, {
    ranges: sheets.map((sheet) => "'" + sheet.name.replace(/'/g, "''") + "'!A1:B" + sheet.rows.length),
    fields: 'sheets(properties(title),data(startRow,startColumn,rowData(values(chipRuns(chip(richLinkProperties(uri)))))))',
  });
  (response.sheets || []).forEach((sheet) => {
    const rows = byName.get(sheet.properties.title.trim());
    if (!rows) return;
    (sheet.data || []).forEach((grid) => {
      (grid.rowData || []).forEach((row, rowOffset) => {
        (row.values || []).forEach((value, columnOffset) => {
          const cell = rows[(grid.startRow || 0) + rowOffset]?.[(grid.startColumn || 0) + columnOffset];
          if (!cell) return;
          const url = mapChipUrl_(value);
          if (url) cell.mapUrl = url;
        });
      });
    });
  });
}

// Initial page loading must never wait for Google Maps network requests.
function collectMapLocations_(spotSheets, hotelRows, foodRows = []) {
  const locations = [];
  spotSheets.map((sheet) => sheet.rows).concat([hotelRows, foodRows]).forEach((rows) => {
    rows.forEach((row) => {
      const name = (row[0]?.text || row[1]?.text || '').trim();
      const secondary = row[1] || {};
      const url = [secondary.mapUrl, secondary.url, secondary.text, row[0]?.mapUrl, row[0]?.url, row[0]?.text]
        .map((value) => String(value || '').trim()).find((value) => MAP_URL_PATTERN.test(value)) || '';
      if (!name || !url) return;
      locations.push({ name, alias: secondary.text || '', originalUrl: url, url });
    });
  });
  // Long full URLs exceed CacheService's key limit and need no expansion.
  const keys = [...new Set(locations.map((location) => 'map-url:v2:' + location.url))]
    .filter((key) => key.length <= 250);
  try {
    const cached = keys.length ? CacheService.getScriptCache().getAll(keys) : {};
    locations.forEach((location) => { location.url = cached['map-url:v2:' + location.url] || location.url; });
  } catch (error) {
    console.warn('地圖快取暫時無法讀取，使用原始連結：', error.message || String(error));
  }
  return locations;
}

// Resolve only the two endpoints requested by a route button.
function resolveMapLocations(urls) {
  if (!Array.isArray(urls) || urls.length > 2) throw new Error('路線最多包含兩個位置。');
  let cache;
  try { cache = CacheService.getScriptCache(); }
  catch (error) { console.warn('地圖快取暫時無法使用：', error.message || String(error)); }
  return [...new Set(urls)].map((url) => {
    if (typeof url !== 'string' || !MAP_URL_PATTERN.test(url)) throw new Error('地圖連結格式不正確。');
    const key = 'map-url:v2:' + url;
    const canCache = cache && key.length <= 250;
    let expanded = url;
    if (canCache) {
      try { expanded = cache.get(key) || url; }
      catch (error) { console.warn('地圖快取讀取失敗：', error.message || String(error)); }
    }
    // Stop at the full Maps URL; fetching the Maps page itself is unnecessary.
    for (let hop = 0; hop < 5 && /^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl)\//i.test(expanded); hop += 1) {
      const response = UrlFetchApp.fetch(expanded, { followRedirects: false, muteHttpExceptions: true });
      if (response.getResponseCode() < 300 || response.getResponseCode() >= 400) break;
      const headers = response.getAllHeaders();
      let next = headers.Location || headers.location;
      if (typeof next === 'string' && /^\/(?!\/)/.test(next)) {
        next = expanded.match(/^https:\/\/[^/]+/i)[0] + next;
      }
      if (typeof next !== 'string' || !MAP_URL_PATTERN.test(next)) break;
      expanded = next;
    }
    if (canCache && expanded !== url && !/^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl)\//i.test(expanded)) {
      try { cache.put(key, expanded, 21600); }
      catch (error) { console.warn('地圖快取寫入失敗：', error.message || String(error)); }
    }
    return { originalUrl: url, url: expanded };
  });
}

/**
 * Name references retained only for clients using the legacy getTripData API.
 */
function collectSpotReferences_(spotSheets, hotelRows) {
  const references = [];
  const seen = new Set();

  const addReference = (name) => {
    const normalized = name.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    references.push(name);
  };

  spotSheets.forEach(({ rows }) => {
    rows.forEach((row) => {
      const primary = row[0] || {};
      const secondary = row[1] || {};
      const primaryText = (primary.text || '').trim();
      const secondaryText = (secondary.text || '').trim();
      const isItem = primaryText && (secondaryText || primary.url || secondary.url);

      if (!isItem) return;

      [primaryText, secondaryText].forEach((name) => {
        addReference(name);
      });
    });
  });

  hotelRows.forEach((row) => {
    row.slice(0, 2).forEach((cell) => {
      const name = (cell.text || '').trim();
      if (name) addReference(name);
    });
  });

  return references;
}

/**
 * Read display text and cell-level hyperlinks.
 * Display values preserve the formatting used for dates, times and prices.
 */
function readRichRange_(spreadsheet, config, sheet = spreadsheet.getSheetByName(config.sheetName)) {
  if (!sheet) {
    throw new Error('找不到工作表：' + config.sheetName);
  }

  const range = sheet.getRange(config.range);
  const values = range.getDisplayValues();
  const richTextValues = range.getRichTextValues();
  const formulas = range.getFormulas();
  const rangeRow = range.getRow();
  const rangeColumn = range.getColumn();
  const mergedCells = new Map();

  if (config.expandMergedCells) {
    range.getMergedRanges().forEach((mergedRange) => {
      const sourceRow = mergedRange.getRow() - rangeRow;
      const sourceColumn = mergedRange.getColumn() - rangeColumn;
      let mergedText;
      let mergedUrl;
      if (sourceRow >= 0 && sourceColumn >= 0) {
        // Reuse the bulk read instead of two service reads per merged cell.
        mergedText = values[sourceRow][sourceColumn] || '';
        mergedUrl = richCellUrl_(richTextValues[sourceRow][sourceColumn], formulas[sourceRow][sourceColumn]);
      } else {
        // A range can intersect a merge whose anchor lies outside it.
        const topLeft = mergedRange.getCell(1, 1);
        mergedText = topLeft.getDisplayValue() || '';
        mergedUrl = richCellUrl_(topLeft.getRichTextValue(), topLeft.getFormula());
      }
      const firstRow = Math.max(0, sourceRow);
      const lastRow = Math.min(
        values.length - 1,
        mergedRange.getLastRow() - rangeRow
      );
      const firstColumn = Math.max(0, sourceColumn);
      const lastColumn = Math.min(
        values[0].length - 1,
        mergedRange.getLastColumn() - rangeColumn
      );

      for (let rowIndex = firstRow; rowIndex <= lastRow; rowIndex += 1) {
        for (let columnIndex = firstColumn; columnIndex <= lastColumn; columnIndex += 1) {
          mergedCells.set(`${rowIndex}:${columnIndex}`, {
            text: mergedText,
            url: mergedUrl,
            mergeStartRow: firstRow,
            mergeEndRow: lastRow,
          });
        }
      }
    });
  }

  const rows = values.map((row, rowIndex) => row.map((text, columnIndex) => {
    if (config.readFirstColumnImages && rangeColumn + columnIndex === 1) {
      const imageUrl = imageFormulaUrl_(formulas[rowIndex][columnIndex]);
      if (imageUrl) return { text: '', url: '', imageUrl, imageAlt: '' };
    }
    const mergedCell = mergedCells.get(`${rowIndex}:${columnIndex}`);
    if (mergedCell) return mergedCell;

    const richText = richTextValues[rowIndex][columnIndex];
    return {
      text: text || '',
      url: richCellUrl_(richText, formulas[rowIndex][columnIndex]),
    };
  }));
  if (config.readFirstColumnImages && rangeColumn === 1) applyFirstColumnImages_(rows, sheet, rangeRow);
  return rows;
}

function richCellUrl_(richText, formula) {
  const url = richText ? richText.getLinkUrl() : '';
  if (url) return url;
  const links = richText ? [...new Set(richText.getRuns().map((run) => run.getLinkUrl()).filter(Boolean))] : [];
  if (links.length === 1) return links[0];
  const hyperlink = String(formula || '').match(/^=\s*HYPERLINK\(\s*"((?:[^"]|"")*)"\s*[,;]/i);
  return hyperlink ? hyperlink[1].replace(/""/g, '"') : '';
}

/**
 * Run this once in the Apps Script editor to check authorization and reading.
 */
function testRead() {
  const data = getTripData();

  Logger.log(JSON.stringify({
    scheduleRows: data.schedule.length,
    foodRows: data.food.length,
    spotSheets: data.spotSheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows.length })),
    mapLocations: data.mapLocations,
    updatedAt: data.updatedAt,
  }));
}

const APP_BRIDGE_VERSION = '1.0.0';
const APP_BRIDGE_TOKEN = '';
const APP_BRIDGE_ALLOWED_FUNCTIONS = [
  'getScheduleData',
  'getTripDetails',
  'getTripData',
  'resolveMapLocations',
  'getTripImage',
];

function handleAppBridge_(e) {
  try {
    const params = (e && e.parameter) || {};
    verifyAppBridgeToken_(params.token);

    const action = String(params.appBridge || '').trim();
    if (action === 'ping') {
      return appBridgeJson_({
        ok: true,
        bridgeVersion: APP_BRIDGE_VERSION,
        title: readAppBridgeTitle_(),
      });
    }

    if (action === 'bundle') {
      const output = doGet({});
      if (!output || typeof output.getContent !== 'function') {
        throw new Error('doGet() 未回傳有效的 HtmlOutput。');
      }
      const timeZone = typeof Session !== 'undefined' && Session.getScriptTimeZone
        ? Session.getScriptTimeZone()
        : 'Asia/Taipei';
      const updatedAt = typeof Utilities !== 'undefined' && Utilities.formatDate
        ? Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd HH:mm')
        : new Date().toISOString();
      return appBridgeJson_({
        ok: true,
        bridgeVersion: APP_BRIDGE_VERSION,
        title: (typeof output.getTitle === 'function' ? output.getTitle() : '') || '',
        html: output.getContent(),
        updatedAt,
      });
    }

    if (action === 'rpc') {
      const fnName = String(params.fn || '').trim();
      if (!fnName || fnName.endsWith('_') || !APP_BRIDGE_ALLOWED_FUNCTIONS.includes(fnName)) {
        throw new Error('不允許呼叫函式：' + fnName);
      }
      const fn = globalThis[fnName];
      if (typeof fn !== 'function') {
        throw new Error('找不到伺服器函式：' + fnName);
      }
      let args = [];
      if (typeof params.args === 'string' && params.args.trim()) {
        args = JSON.parse(params.args);
        if (!Array.isArray(args)) {
          throw new Error('args 參數必須為 JSON 陣列。');
        }
      }
      const result = fn.apply(null, args);
      return appBridgeJson_({ ok: true, result });
    }

    throw new Error('不支援的 appBridge 動作：' + action);
  } catch (error) {
    return appBridgeJson_({
      ok: false,
      error: error && error.message ? error.message : String(error || '未知錯誤'),
    });
  }
}

function readAppBridgeTitle_() {
  if (TRIP_TITLE) return TRIP_TITLE;
  try {
    const output = doGet({});
    if (output && typeof output.getTitle === 'function') {
      return output.getTitle() || '';
    }
  } catch (_err) {
    // Ignore errors during lightweight ping.
  }
  return '';
}

function verifyAppBridgeToken_(providedToken) {
  let expected = APP_BRIDGE_TOKEN;
  if (!expected && typeof PropertiesService !== 'undefined') {
    try {
      expected = PropertiesService.getScriptProperties().getProperty('APP_BRIDGE_TOKEN') || '';
    } catch (_err) {
      expected = '';
    }
  }
  if (expected && String(providedToken || '') !== expected) {
    throw new Error('AppBridge Token 驗證失敗。');
  }
}

function appBridgeJson_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
