/**
 * 呱旅手帖 AppBridge — Drop-in bridge for ANY Google Apps Script trip project.
 *
 * Usage:
 * 1. Add this file as `AppBridge.gs` in your GAS trip project.
 * 2. Update the first line of your existing `doGet(e)` function to:
 *      if (e && e.parameter && e.parameter.appBridge) return handleAppBridge_(e);
 * 3. Deploy (or create a new deployment version) as Web App (Execute as: Me, Access: Anyone).
 *
 * Direct browser visits to the GAS URL continue returning your original HTML unchanged.
 * The Style-less Shell APP uses `?appBridge=bundle` / `?appBridge=rpc` to load the trip's
 * own HTML/CSS/JS/art and proxy `google.script.run` calls without the Google warning banner.
 */

const APP_BRIDGE_VERSION = '1.0.0';
const APP_BRIDGE_TOKEN = ''; // Optional shared secret; or store APP_BRIDGE_TOKEN in Script Properties.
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
      const output = typeof getAppBridgeHtml_ === 'function'
        ? getAppBridgeHtml_(e)
        : doGet({});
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
      const allowed = typeof getAppBridgeAllowedFunctions_ === 'function'
        ? getAppBridgeAllowedFunctions_()
        : APP_BRIDGE_ALLOWED_FUNCTIONS;
      if (!fnName || fnName.endsWith('_') || !allowed.includes(fnName)) {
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
  if (typeof getAppBridgeMeta_ === 'function') {
    const meta = getAppBridgeMeta_();
    if (meta && meta.title) return String(meta.title);
  }
  try {
    if (typeof doGet === 'function') {
      const output = doGet({});
      if (output && typeof output.getTitle === 'function') {
        return output.getTitle() || '';
      }
    }
  } catch (_err) {
    // Ignore errors during lightweight ping; bundle fetch will report detailed errors.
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
