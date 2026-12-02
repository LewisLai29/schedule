(() => {
  let activeLoadToken = 0;
  let activeFormType = 'gas-bundle';

  const frame = document.getElementById('trip-frame');
  const shellRoot = document.getElementById('shell-root');
  const restoreBtn = document.getElementById('shell-restore-btn');
  const activeTitleEl = document.getElementById('shell-active-title');
  const statusEl = document.getElementById('shell-status');
  const syncBtn = document.getElementById('shell-sync-btn');
  const overlayEl = document.getElementById('shell-overlay');
  const overlayTitleEl = document.getElementById('shell-overlay-title');
  const overlayMsgEl = document.getElementById('shell-overlay-message');
  const overlayOpenShelfBtn = document.getElementById('shell-overlay-open-shelf');
  const shelfDialog = document.getElementById('shelf-dialog');

  function setStatus(text, state = 'idle') {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.state = state;
    statusEl.hidden = !text;
  }

  function showOverlay(title, message) {
    if (!overlayEl) return;
    overlayTitleEl.textContent = title;
    overlayMsgEl.textContent = message;
    overlayEl.hidden = false;
  }

  function hideOverlay() {
    if (overlayEl) overlayEl.hidden = true;
  }

  function setInlineFeedback(message, tone = '') {
    const el = document.getElementById('shelf-inline-status');
    if (!el) return;
    el.textContent = message || '';
    el.dataset.tone = tone;
  }

  function setFormType(type) {
    activeFormType = type;
    document.querySelectorAll('[data-add-type]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.addType === type));
    });
    const tokenField = document.getElementById('trip-token-field');
    const testBtn = document.getElementById('trip-test-btn');
    const urlLabel = document.getElementById('trip-url-label');
    const urlInput = document.getElementById('trip-url-input');
    const gasHint = document.getElementById('trip-type-gas-hint');
    const webHint = document.getElementById('trip-type-web-hint');
    if (tokenField) tokenField.hidden = type !== 'gas-bundle';
    if (testBtn) testBtn.hidden = type !== 'gas-bundle';
    if (gasHint) gasHint.hidden = type !== 'gas-bundle';
    if (webHint) webHint.hidden = type !== 'web-url';
    if (urlLabel) {
      urlLabel.textContent = type === 'gas-bundle'
        ? 'GAS 網頁應用程式網址（.../exec）'
        : '網站網址（https://...）';
    }
    if (urlInput) {
      urlInput.placeholder = type === 'gas-bundle'
        ? 'https://script.google.com/macros/s/.../exec'
        : 'https://example.pages.dev/';
    }
  }

  function escapeText(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildShareLink(trip) {
    const url = new URL(`${location.origin}${location.pathname}`);
    url.searchParams.set('trip', trip.url);
    url.searchParams.set('type', trip.type);
    if (trip.name) url.searchParams.set('name', trip.name);
    return url.toString();
  }

  function renderShelfList() {
    const listEl = document.getElementById('shelf-list');
    if (!listEl) return;
    const trips = TripShelfStore.getTrips();
    const activeId = TripShelfStore.getActiveTrip()?.id || '';
    if (!trips.length) {
      listEl.innerHTML = '<p class="shelf-hint">書櫃目前是空的，請在下方加入你的第一個旅程網址或點選風格範例。</p>';
      return;
    }
    listEl.innerHTML = trips.map((trip) => {
      const isActive = trip.id === activeId;
      const typeLabel = trip.type === 'demo'
        ? '風格範例'
        : trip.type === 'web-url'
          ? '外部網頁'
          : 'GAS 完整套件';
      const meta = [typeLabel, trip.updatedAt].filter(Boolean).join(' · ');
      return `<div class="shelf-item" data-active="${isActive}">
        <button type="button" class="shelf-item-select" data-shelf-select="${escapeText(trip.id)}">
          <span class="shelf-item-title">${isActive ? '● ' : ''}${escapeText(trip.name)}</span>
          <span class="shelf-item-meta">${escapeText(meta)}</span>
        </button>
        <div class="shelf-item-actions">
          ${trip.url ? `<button type="button" class="shell-btn" data-shelf-share="${escapeText(trip.id)}">分享</button>` : ''}
          <button type="button" class="shell-btn danger" data-shelf-delete="${escapeText(trip.id)}">刪除</button>
        </div>
      </div>`;
    }).join('');
  }

  async function openTrip(trip, { forceRefresh = false } = {}) {
    if (!trip) {
      activeTitleEl.textContent = '尚未選擇旅程';
      document.title = '旅程書櫃';
      setStatus('', 'idle');
      syncBtn.hidden = true;
      BridgeHost.clearActiveMount(frame);
      showOverlay('尚未加入旅程', '這個 APP 外殼不包含任何固定樣式。請打開「旅程書櫃」，加入任一個附帶 AppBridge.gs 的 GAS 網址或網頁連結。');
      return;
    }

    const token = ++activeLoadToken;
    activeTitleEl.textContent = trip.name;
    document.title = trip.name;
    renderShelfList();

    if (trip.type === 'demo') {
      const demo = DEMO_BUNDLES[trip.demoKey];
      if (!demo) {
        showOverlay('找不到範例', '此示範套件不存在。');
        return;
      }
      hideOverlay();
      syncBtn.hidden = true;
      setStatus('內建範例', 'idle');
      BridgeHost.mountHtmlInFrame(frame, demo.html, { trip });
      return;
    }

    if (trip.type === 'web-url') {
      hideOverlay();
      syncBtn.hidden = false;
      setStatus('外部網頁', 'online');
      BridgeHost.mountWebUrlInFrame(frame, trip.url);
      return;
    }

    // gas-bundle mode
    syncBtn.hidden = false;
    const cached = await ShellCache.getBundle(trip.id);
    if (token !== activeLoadToken) return;

    const hasCached = Boolean(cached?.html);
    if (hasCached && !forceRefresh) {
      hideOverlay();
      syncBtn.disabled = false;
      let hasPendingUpdate = false;
      setStatus(navigator.onLine === false ? '離線快取' : '快取秒開', navigator.onLine === false ? 'offline' : 'online');
      BridgeHost.mountHtmlInFrame(frame, cached.html, {
        trip,
        forceNetwork: false,
        onCacheHit: () => {
          if (token === activeLoadToken && !hasPendingUpdate && navigator.onLine !== false) {
            setStatus('檢查更新…', 'syncing');
          }
        },
        onBackgroundUpdate: () => {
          if (token !== activeLoadToken) return;
          hasPendingUpdate = true;
          setStatus('有更新 · 套用', 'update-ready');
        },
        onBackgroundSynced: () => {
          if (token === activeLoadToken && !hasPendingUpdate) {
            setStatus('已同步', 'online');
          }
        },
        onOfflineFallback: () => {
          if (token === activeLoadToken && !hasPendingUpdate) {
            setStatus('離線快取', 'offline');
          }
        },
      });
      return;
    }

    syncBtn.disabled = true;
    if (!hasCached) {
      showOverlay('正在載入旅程…', `正在從 ${trip.name} 取得自己的頁面與樣式…`);
    }
    setStatus('同步中…', 'syncing');

    try {
      if (forceRefresh) {
        await ShellCache.clearTripRpc(trip.id);
      }
      const bundle = await BridgeHost.fetchGasBundle(trip.url, trip.token);
      if (token !== activeLoadToken) return;

      const updatedName = bundle.title || trip.name;
      const saved = TripShelfStore.upsertTrip({
        ...trip,
        name: updatedName,
        updatedAt: bundle.updatedAt || '',
      });
      activeTitleEl.textContent = saved.name;
      document.title = saved.name;
      renderShelfList();

      await ShellCache.saveBundle(trip.id, bundle);
      hideOverlay();
      BridgeHost.mountHtmlInFrame(frame, bundle.html, {
        trip: saved,
        forceNetwork: true,
        onBackgroundSynced: () => {
          if (token === activeLoadToken) setStatus('已同步', 'online');
        },
        onOfflineFallback: () => {
          if (token === activeLoadToken) setStatus('離線快取', 'offline');
        },
      });
      setStatus('已同步', 'online');
    } catch (error) {
      if (token !== activeLoadToken) return;
      if (hasCached) {
        setStatus('離線模式（顯示快取）', 'offline');
      } else {
        setStatus('載入失敗', 'error');
        showOverlay('無法載入旅程', error && error.message ? error.message : String(error));
      }
    } finally {
      if (token === activeLoadToken) {
        syncBtn.disabled = false;
      }
    }
  }

  function importFromUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      const rawTripUrl = parsed.searchParams.get('trip');
      const normalized = TripShelfStore.normalizeTripUrl(rawTripUrl);
      if (!normalized) return null;
      const type = parsed.searchParams.get('type') === 'web-url' ? 'web-url' : 'gas-bundle';
      const name = parsed.searchParams.get('name') || '';
      const existing = TripShelfStore.getTrip(TripShelfStore.makeTripId(type, normalized));
      const saved = TripShelfStore.upsertTrip({
        ...(existing || {}),
        type,
        url: normalized,
        name: name || existing?.name || (type === 'gas-bundle' ? 'GAS 旅程' : '網頁旅程'),
      });
      TripShelfStore.setActiveTripId(saved.id);
      return saved;
    } catch (_err) {
      return null;
    }
  }

  function attachEvents() {
    document.getElementById('shell-open-shelf-btn')?.addEventListener('click', () => {
      setInlineFeedback('');
      renderShelfList();
      shelfDialog?.showModal();
    });

    overlayOpenShelfBtn?.addEventListener('click', () => {
      setInlineFeedback('');
      renderShelfList();
      shelfDialog?.showModal();
    });

    document.getElementById('shelf-close-btn')?.addEventListener('click', () => {
      shelfDialog?.close();
    });

    shelfDialog?.addEventListener('click', (event) => {
      const box = shelfDialog.getBoundingClientRect();
      if (event.target === shelfDialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) {
        shelfDialog.close();
      }
    });

    document.getElementById('shell-hide-bar-btn')?.addEventListener('click', () => {
      shellRoot.classList.add('is-bar-hidden');
      restoreBtn.hidden = false;
    });

    restoreBtn?.addEventListener('click', () => {
      shellRoot.classList.remove('is-bar-hidden');
      restoreBtn.hidden = true;
    });

    syncBtn?.addEventListener('click', () => {
      const active = TripShelfStore.getActiveTrip();
      if (active) openTrip(active, { forceRefresh: true });
    });

    statusEl?.addEventListener('click', () => {
      if (statusEl.dataset.state !== 'update-ready') return;
      const active = TripShelfStore.getActiveTrip();
      if (active) openTrip(active, { forceRefresh: false });
    });

    document.querySelectorAll('[data-add-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setFormType(btn.dataset.addType);
        setInlineFeedback('');
      });
    });

    document.getElementById('trip-test-btn')?.addEventListener('click', async () => {
      const testBtn = document.getElementById('trip-test-btn');
      const url = TripShelfStore.normalizeTripUrl(document.getElementById('trip-url-input').value);
      const token = document.getElementById('trip-token-input').value.trim();
      if (!url) {
        setInlineFeedback('請先填入有效的 https:// 網址。', 'error');
        return;
      }
      testBtn.disabled = true;
      testBtn.textContent = '測試中…';
      setInlineFeedback('正在測試 AppBridge 連線…');
      try {
        const res = await BridgeHost.pingGasBridge(url, token);
        const titleHint = res.title ? `，偵測到旅程標題：「${res.title}」` : '';
        const nameInput = document.getElementById('trip-name-input');
        if (res.title && nameInput && !nameInput.value.trim()) {
          nameInput.value = res.title;
        }
        setInlineFeedback(`連線成功！（AppBridge v${res.bridgeVersion || '1.0.0'}${titleHint}）可按「加入並開啟」。`, 'ok');
      } catch (error) {
        setInlineFeedback(`連線失敗：${error.message || error}`, 'error');
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = '測試連線';
      }
    });

    document.getElementById('shelf-add-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const url = TripShelfStore.normalizeTripUrl(document.getElementById('trip-url-input').value);
      if (!url) {
        setInlineFeedback('請輸入有效的 http:// 或 https:// 網址。', 'error');
        return;
      }
      const name = document.getElementById('trip-name-input').value.trim();
      const token = activeFormType === 'gas-bundle'
        ? document.getElementById('trip-token-input').value.trim()
        : '';

      const trip = TripShelfStore.upsertTrip({
        type: activeFormType,
        url,
        token,
        name: name || (activeFormType === 'gas-bundle' ? 'GAS 旅程' : '網頁旅程'),
      });
      TripShelfStore.setActiveTripId(trip.id);
      document.getElementById('trip-url-input').value = '';
      document.getElementById('trip-name-input').value = '';
      document.getElementById('trip-token-input').value = '';
      setInlineFeedback('');
      renderShelfList();
      shelfDialog?.close();
      openTrip(trip, { forceRefresh: true });
    });

    document.querySelectorAll('[data-load-demo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const demoKey = btn.dataset.loadDemo;
        const demo = DEMO_BUNDLES[demoKey];
        if (!demo) return;
        const trip = TripShelfStore.upsertTrip({
          type: 'demo',
          demoKey,
          name: demo.name,
          updatedAt: '內建示範',
        });
        TripShelfStore.setActiveTripId(trip.id);
        renderShelfList();
        shelfDialog?.close();
        openTrip(trip);
      });
    });

    document.getElementById('shelf-list')?.addEventListener('click', async (event) => {
      const selectBtn = event.target.closest('[data-shelf-select]');
      if (selectBtn) {
        const trip = TripShelfStore.getTrip(selectBtn.dataset.shelfSelect);
        if (trip) {
          TripShelfStore.setActiveTripId(trip.id);
          renderShelfList();
          shelfDialog?.close();
          openTrip(trip);
        }
        return;
      }

      const shareBtn = event.target.closest('[data-shelf-share]');
      if (shareBtn) {
        const trip = TripShelfStore.getTrip(shareBtn.dataset.shelfShare);
        if (!trip?.url) return;
        const link = buildShareLink(trip);
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(link);
            setInlineFeedback(`已複製分享連結：${link}`, 'ok');
            return;
          }
        } catch (_err) {
          // Fallback to inline display.
        }
        setInlineFeedback(`分享連結：${link}`, 'ok');
        return;
      }

      const deleteBtn = event.target.closest('[data-shelf-delete]');
      if (deleteBtn) {
        const tripId = deleteBtn.dataset.shelfDelete;
        const wasActive = TripShelfStore.getActiveTrip()?.id === tripId;
        TripShelfStore.removeTrip(tripId);
        await ShellCache.deleteTrip(tripId);
        renderShelfList();
        if (wasActive) {
          openTrip(TripShelfStore.getActiveTrip());
        }
      }
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (BridgeHost.isNativeCapacitor()) return;
    if (!/^https?:$/i.test(location.protocol)) return;
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('Service Worker 註冊失敗：', error);
    });
  }

  function attachDeepLinks() {
    const capApp = window.Capacitor?.Plugins?.App;
    if (!capApp?.addListener) return;
    capApp.addListener('appUrlOpen', ({ url }) => {
      const imported = importFromUrl(url);
      if (imported) {
        renderShelfList();
        openTrip(imported, { forceRefresh: true });
      }
    });
  }

  function bootstrap() {
    BridgeHost.installMessageListener();
    registerServiceWorker();
    attachDeepLinks();
    setFormType('gas-bundle');
    attachEvents();

    const imported = importFromUrl(location.href);
    const initialTrip = imported || TripShelfStore.getActiveTrip();
    renderShelfList();
    openTrip(initialTrip);
  }

  bootstrap();
})();
