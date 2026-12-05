const BridgeHost = (() => {
  let activeState = null;

  function isNativeCapacitor() {
    return Boolean(window.Capacitor?.isNativePlatform?.() || window.Capacitor?.Plugins?.CapacitorHttp);
  }

  async function httpGetJson(url) {
    const capHttp = window.Capacitor?.Plugins?.CapacitorHttp;
    if (capHttp?.get) {
      const response = await capHttp.get({ url });
      if (response.status >= 400) {
        throw new Error(`HTTP ${response.status} 請求失敗`);
      }
      return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    }

    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
      });
    } catch (error) {
      const msg = error && error.message ? error.message : String(error || '');
      if (/failed to fetch|load failed|networkerror/i.test(msg)) {
        throw new Error('無法連線至 GAS 伺服器（網路離線或 CORS 攔截）。若剛更新 Code.gs，請至 Apps Script 完成寫入權限授權、重新部署新版本並確認存取權限為「所有人」。');
      }
      throw error;
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} 請求失敗`);
    }
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (_err) {
      if (/<!doctype html|<html/i.test(text)) {
        throw new Error('該 GAS 網址回傳了 HTML 網頁而非 AppBridge JSON，請確認已在該專案加入 AppBridge.gs 並重新部署新版。');
      }
      throw new Error('伺服器未回傳有效的 JSON 資料。');
    }
  }

  function buildBridgeUrl(baseUrl, params) {
    const url = new URL(baseUrl);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    });
    return url.toString();
  }

  async function callBridge(baseUrl, token, params) {
    const requestUrl = buildBridgeUrl(baseUrl, {
      ...params,
      token: token || undefined,
    });
    const payload = await httpGetJson(requestUrl);
    if (!payload || payload.ok === false) {
      throw new Error(payload?.error || 'AppBridge 回傳失敗。');
    }
    return payload;
  }

  function pingGasBridge(baseUrl, token = '') {
    return callBridge(baseUrl, token, { appBridge: 'ping' });
  }

  function fetchGasBundle(baseUrl, token = '') {
    return callBridge(baseUrl, token, { appBridge: 'bundle' });
  }

  function callGasRpc(baseUrl, token, fnName, args) {
    return callBridge(baseUrl, token, {
      appBridge: 'rpc',
      fn: fnName,
      args: JSON.stringify(args || []),
    });
  }

  function buildGuestShimScript(channelId) {
    const safeChannel = JSON.stringify(channelId);
    return `<script>
(function () {
  var CHANNEL = ${safeChannel};
  var pending = new Map();
  var seq = 0;
  window.addEventListener('message', function (event) {
    var msg = event && event.data;
    if (!msg || msg.type !== 'gua-rpc-result' || msg.channelId !== CHANNEL) return;
    var entry = pending.get(msg.callId);
    if (!entry) return;
    pending.delete(msg.callId);
    if (msg.ok) {
      if (typeof entry.success === 'function') entry.success(msg.result, entry.userObject);
    } else if (typeof entry.failure === 'function') {
      entry.failure(new Error(msg.error || 'RPC failed'), entry.userObject);
    }
  });
  function createRunner(handlers) {
    return new Proxy(function () {}, {
      get: function (_target, prop) {
        if (prop === 'withSuccessHandler') {
          return function (fn) { return createRunner({ success: fn, failure: handlers.failure, userObject: handlers.userObject }); };
        }
        if (prop === 'withFailureHandler') {
          return function (fn) { return createRunner({ success: handlers.success, failure: fn, userObject: handlers.userObject }); };
        }
        if (prop === 'withUserObject') {
          return function (obj) { return createRunner({ success: handlers.success, failure: handlers.failure, userObject: obj }); };
        }
        return function () {
          var args = Array.prototype.slice.call(arguments);
          var callId = 'rpc-' + (++seq);
          pending.set(callId, handlers);
          window.parent.postMessage({
            type: 'gua-rpc',
            channelId: CHANNEL,
            callId: callId,
            fn: String(prop),
            args: args
          }, '*');
        };
      }
    });
  }
  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = createRunner({});
})();
</script>`;
  }

  function prepareTripHtml(rawHtml, { channelId }) {
    const stripped = String(rawHtml || '').replace(/<base\b[^>]*>/gi, '');
    const shim = buildGuestShimScript(channelId);
    if (/<head\b[^>]*>/i.test(stripped)) {
      return stripped.replace(/<head\b[^>]*>/i, (match) => `${match}\n${shim}`);
    }
    if (/<!doctype\s+html[^>]*>/i.test(stripped)) {
      return stripped.replace(/<!doctype\s+html[^>]*>/i, (match) => `${match}\n${shim}`);
    }
    return `${shim}\n${stripped}`;
  }

  function revokeFrameBlob(iframe) {
    if (iframe && iframe._guaBlobUrl) {
      try {
        URL.revokeObjectURL(iframe._guaBlobUrl);
      } catch (_err) {
        // Ignore revoke errors.
      }
      iframe._guaBlobUrl = '';
    }
  }

  function mountHtmlInFrame(iframe, rawHtml, context) {
    revokeFrameBlob(iframe);
    const channelId = `ch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    activeState = {
      ...context,
      channelId,
      iframe,
    };
    const prepared = prepareTripHtml(rawHtml, { channelId });
    const blob = new Blob([prepared], { type: 'text/html; charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    iframe._guaBlobUrl = blobUrl;
    iframe.src = blobUrl;
    return channelId;
  }

  function mountWebUrlInFrame(iframe, url) {
    revokeFrameBlob(iframe);
    activeState = null;
    iframe.src = url;
  }

  function clearActiveMount(iframe) {
    revokeFrameBlob(iframe);
    activeState = null;
    if (iframe) iframe.removeAttribute('src');
  }

  function rpcSignature(result) {
    if (result && typeof result === 'object' && !Array.isArray(result) && 'updatedAt' in result) {
      return JSON.stringify({ ...result, updatedAt: '' });
    }
    return JSON.stringify(result);
  }

  function isWriteRpc(fnName) {
    return /^(update|append|delete)/i.test(String(fnName || ''));
  }

  function isBypassCacheRpc(fnName) {
    return fnName === 'verifyEditPasscode' || isWriteRpc(fnName);
  }

  async function handleRpcCall(data, sourceWindow) {
    if (!activeState || data.channelId !== activeState.channelId) return;
    const reply = (payload) => {
      try {
        sourceWindow?.postMessage({
          type: 'gua-rpc-result',
          channelId: data.channelId,
          callId: data.callId,
          ...payload,
        }, '*');
      } catch (_err) {
        // Ignore if iframe already navigated away.
      }
    };

    try {
      const {
        trip,
        forceNetwork,
        onCacheHit,
        onBackgroundSynced,
        onBackgroundUpdate,
        onOfflineFallback,
      } = activeState;
      if (trip.type === 'demo') {
        const bundle = DEMO_BUNDLES[trip.demoKey];
        const result = bundle?.rpcData?.[data.fn] ?? null;
        reply({ ok: true, result });
        return;
      }

      if (isBypassCacheRpc(data.fn)) {
        const payload = await callGasRpc(trip.url, trip.token, data.fn, data.args);
        if (!activeState || activeState.channelId !== data.channelId) return;
        if (isWriteRpc(data.fn) && typeof ShellCache.clearTripRpc === 'function') {
          await ShellCache.clearTripRpc(trip.id);
        }
        reply({ ok: true, result: payload.result });
        return;
      }

      const key = ShellCache.rpcKey(trip.id, data.fn, data.args);
      const skipBgRevalidate = data.fn === 'getTripImage' || data.fn === 'resolveMapLocations';

      if (!forceNetwork) {
        const cached = await ShellCache.getRpc(key);
        if (!activeState || activeState.channelId !== data.channelId) return;
        if (cached) {
          reply({ ok: true, result: cached.result });
          if (typeof onCacheHit === 'function') onCacheHit(data.fn);

          if (navigator.onLine === false) {
            if (typeof onOfflineFallback === 'function') onOfflineFallback();
            return;
          }
          if (!skipBgRevalidate) {
            callGasRpc(trip.url, trip.token, data.fn, data.args)
              .then(async (payload) => {
                if (!activeState || activeState.channelId !== data.channelId) return;
                await ShellCache.saveRpc(key, trip.id, payload.result);
                if (!activeState || activeState.channelId !== data.channelId) return;
                if (rpcSignature(cached.result) !== rpcSignature(payload.result)) {
                  if (typeof onBackgroundUpdate === 'function') onBackgroundUpdate(data.fn);
                } else if (typeof onBackgroundSynced === 'function') {
                  onBackgroundSynced(data.fn);
                }
              })
              .catch(() => {
                if (!activeState || activeState.channelId !== data.channelId) return;
                if (typeof onOfflineFallback === 'function') onOfflineFallback();
              });
          }
          return;
        }
      }

      try {
        const payload = await callGasRpc(trip.url, trip.token, data.fn, data.args);
        if (!activeState || activeState.channelId !== data.channelId) return;
        await ShellCache.saveRpc(key, trip.id, payload.result);
        reply({ ok: true, result: payload.result });
        if (typeof onBackgroundSynced === 'function') onBackgroundSynced(data.fn);
      } catch (networkError) {
        const cached = await ShellCache.getRpc(key);
        if (!activeState || activeState.channelId !== data.channelId) return;
        if (cached) {
          if (typeof onOfflineFallback === 'function') onOfflineFallback();
          reply({ ok: true, result: cached.result });
        } else {
          throw networkError;
        }
      }
    } catch (error) {
      reply({
        ok: false,
        error: error && error.message ? error.message : String(error || 'RPC 執行失敗'),
      });
    }
  }

  function installMessageListener() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('message', (event) => {
      const data = event?.data;
      if (!data || data.type !== 'gua-rpc') return;
      handleRpcCall(data, event.source);
    });
  }

  return {
    isNativeCapacitor,
    httpGetJson,
    buildBridgeUrl,
    pingGasBridge,
    fetchGasBundle,
    callGasRpc,
    prepareTripHtml,
    mountHtmlInFrame,
    mountWebUrlInFrame,
    clearActiveMount,
    rpcSignature,
    handleRpcCall,
    installMessageListener,
  };
})();
