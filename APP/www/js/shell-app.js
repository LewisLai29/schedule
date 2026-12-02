(() => {
  const TAB_RATIO_KEY = 'gua_shell_tab_ratio_v1';
  const DEFAULT_TAB_RATIO = 0.68;

  let activeLoadToken = 0;
  let activeFormType = 'gas-bundle';
  let isShelfOpen = false;

  const frame = document.getElementById('trip-frame');
  const bookmarkTab = document.getElementById('shell-bookmark-tab');
  const activeTitleEl = document.getElementById('shell-active-title');
  const statusEl = document.getElementById('shell-status');
  const syncBtn = document.getElementById('shell-sync-btn');
  const shelfStatusBar = document.getElementById('shelf-status-bar');
  const overlayEl = document.getElementById('shell-overlay');
  const overlayTitleEl = document.getElementById('shell-overlay-title');
  const overlayMsgEl = document.getElementById('shell-overlay-message');
  const overlayOpenShelfBtn = document.getElementById('shell-overlay-open-shelf');
  const shelfDrawer = document.getElementById('shelf-drawer');
  const shelfBackdrop = document.getElementById('shelf-backdrop');
  const shelfCloseBtn = document.getElementById('shelf-close-btn');

  function syncStatusBarVisibility() {
    if (shelfStatusBar) {
      shelfStatusBar.hidden = Boolean(statusEl?.hidden && syncBtn?.hidden);
    }
    if (bookmarkTab && statusEl) {
      bookmarkTab.dataset.hasUpdate = String(!statusEl.hidden && statusEl.dataset.state === 'update-ready');
    }
  }

  function setStatus(text, state = 'idle') {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.state = state;
    statusEl.hidden = !text;
    syncStatusBarVisibility();
  }

  function setSyncVisible(visible) {
    if (!syncBtn) return;
    syncBtn.hidden = !visible;
    syncStatusBarVisibility();
  }

  function clearDrawerDragStyles() {
    shelfDrawer?.classList.remove('is-dragging');
    shelfBackdrop?.classList.remove('is-dragging');
    bookmarkTab?.classList.remove('is-dragging');
    if (shelfDrawer) shelfDrawer.style.transform = '';
    if (shelfBackdrop) shelfBackdrop.style.opacity = '';
    if (bookmarkTab) {
      bookmarkTab.style.opacity = '';
      bookmarkTab.style.transform = '';
    }
  }

  function openShelfDrawer({ resetFeedback = true } = {}) {
    if (resetFeedback) setInlineFeedback('');
    renderShelfList();
    clearDrawerDragStyles();
    isShelfOpen = true;
    if (shelfDrawer) {
      shelfDrawer.inert = false;
      shelfDrawer.setAttribute('aria-hidden', 'false');
      shelfDrawer.classList.add('is-open');
    }
    if (shelfBackdrop) {
      shelfBackdrop.setAttribute('aria-hidden', 'false');
      shelfBackdrop.classList.add('is-open');
    }
    if (bookmarkTab) {
      bookmarkTab.classList.add('is-faded');
      bookmarkTab.setAttribute('aria-expanded', 'true');
    }
    shelfCloseBtn?.focus({ preventScroll: true });
  }

  function closeShelfDrawer({ restoreFocus = false } = {}) {
    clearDrawerDragStyles();
    isShelfOpen = false;
    if (shelfDrawer) {
      shelfDrawer.classList.remove('is-open');
      shelfDrawer.setAttribute('aria-hidden', 'true');
      shelfDrawer.inert = true;
    }
    if (shelfBackdrop) {
      shelfBackdrop.classList.remove('is-open');
      shelfBackdrop.setAttribute('aria-hidden', 'true');
    }
    if (bookmarkTab) {
      bookmarkTab.classList.remove('is-faded');
      bookmarkTab.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        bookmarkTab.focus({ preventScroll: true });
      }
    }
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
      setSyncVisible(false);
      setStatus('', 'idle');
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
      setSyncVisible(false);
      setStatus('內建範例', 'idle');
      BridgeHost.mountHtmlInFrame(frame, demo.html, { trip });
      return;
    }

    if (trip.type === 'web-url') {
      hideOverlay();
      setSyncVisible(true);
      setStatus('外部網頁', 'online');
      BridgeHost.mountWebUrlInFrame(frame, trip.url);
      return;
    }

    // gas-bundle mode
    setSyncVisible(true);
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

  function getTabVerticalBounds() {
    const minTop = 76;
    const maxTop = Math.max(minTop + 40, (window.innerHeight || 690) - 104);
    return { minTop, maxTop };
  }

  function readSavedTabRatio() {
    try {
      const raw = Number(localStorage.getItem(TAB_RATIO_KEY));
      if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw;
    } catch (_err) {
      // Ignore storage failures.
    }
    return DEFAULT_TAB_RATIO;
  }

  function saveTabRatio(topPx) {
    const { minTop, maxTop } = getTabVerticalBounds();
    const ratio = (topPx - minTop) / Math.max(1, maxTop - minTop);
    const clamped = Math.max(0, Math.min(1, ratio));
    try {
      localStorage.setItem(TAB_RATIO_KEY, clamped.toFixed(4));
    } catch (_err) {
      // Ignore storage failures.
    }
  }

  function applyTabPosition() {
    if (!bookmarkTab) return;
    const { minTop, maxTop } = getTabVerticalBounds();
    const ratio = readSavedTabRatio();
    const topPx = Math.round(minTop + (maxTop - minTop) * ratio);
    bookmarkTab.style.top = `${Math.max(minTop, Math.min(maxTop, topPx))}px`;
  }

  function attachBookmarkTabGestures() {
    if (!bookmarkTab || !shelfDrawer || !shelfBackdrop) return;
    applyTabPosition();
    window.addEventListener('resize', applyTabPosition);

    let startX = 0;
    let startY = 0;
    let startTop = 0;
    let drawerWidth = 300;
    let axis = null;
    let activePointerId = null;

    bookmarkTab.addEventListener('pointerdown', (event) => {
      if (event.button && event.button !== 0) return;
      event.preventDefault();
      startX = event.clientX;
      startY = event.clientY;
      startTop = parseFloat(bookmarkTab.style.top) || bookmarkTab.getBoundingClientRect().top;
      drawerWidth = shelfDrawer.getBoundingClientRect().width || 300;
      axis = null;
      activePointerId = event.pointerId;
      bookmarkTab.setPointerCapture?.(event.pointerId);
    });

    bookmarkTab.addEventListener('pointermove', (event) => {
      if (event.pointerId !== activePointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      if (!axis) {
        if (Math.hypot(dx, dy) < 6) return;
        axis = Math.abs(dy) >= Math.abs(dx) ? 'vertical' : 'horizontal';
        if (axis === 'horizontal') {
          shelfDrawer.classList.add('is-dragging');
          shelfBackdrop.classList.add('is-dragging');
          bookmarkTab.classList.add('is-dragging');
        }
      }

      if (axis === 'vertical') {
        const { minTop, maxTop } = getTabVerticalBounds();
        const nextTop = Math.max(minTop, Math.min(maxTop, startTop + dy));
        bookmarkTab.style.top = `${Math.round(nextTop)}px`;
        return;
      }

      const offset = Math.max(-drawerWidth, Math.min(0, -drawerWidth + dx));
      const progress = Math.max(0, Math.min(1, (drawerWidth + offset) / drawerWidth));
      shelfDrawer.style.transform = `translateX(${offset}px)`;
      shelfBackdrop.style.opacity = String(progress);
      bookmarkTab.style.opacity = String(1 - progress);
      bookmarkTab.style.transform = `translateX(${-14 * progress}px)`;
    });

    const finishGesture = (event) => {
      if (event.pointerId !== activePointerId) return;
      activePointerId = null;
      if (bookmarkTab.hasPointerCapture?.(event.pointerId)) {
        bookmarkTab.releasePointerCapture(event.pointerId);
      }

      const dx = event.clientX - startX;
      const resolvedAxis = axis;
      axis = null;

      if (!resolvedAxis) {
        openShelfDrawer();
        return;
      }

      if (resolvedAxis === 'vertical') {
        saveTabRatio(parseFloat(bookmarkTab.style.top) || startTop);
        return;
      }

      if (dx > 36) {
        openShelfDrawer();
      } else {
        closeShelfDrawer();
      }
    };

    bookmarkTab.addEventListener('pointerup', finishGesture);
    bookmarkTab.addEventListener('pointercancel', finishGesture);
  }

  function attachDrawerSwipeClose() {
    if (!shelfDrawer || !shelfBackdrop || !bookmarkTab) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let swiping = false;
    let drawerWidth = 300;
    let activePointerId = null;

    shelfDrawer.addEventListener('pointerdown', (event) => {
      if (!isShelfOpen) return;
      if (event.target.closest('button, input, textarea, select, a, label')) return;
      startX = event.clientX;
      startY = event.clientY;
      tracking = true;
      swiping = false;
      drawerWidth = shelfDrawer.getBoundingClientRect().width || 300;
      activePointerId = event.pointerId;
    });

    shelfDrawer.addEventListener('pointermove', (event) => {
      if (!tracking || event.pointerId !== activePointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      if (!swiping) {
        if (dx < -10 && Math.abs(dx) > Math.abs(dy)) {
          swiping = true;
          shelfDrawer.classList.add('is-dragging');
          shelfBackdrop.classList.add('is-dragging');
          bookmarkTab.classList.add('is-dragging');
          shelfDrawer.setPointerCapture?.(event.pointerId);
        } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          tracking = false;
          return;
        } else {
          return;
        }
      }

      const offset = Math.max(-drawerWidth, Math.min(0, dx));
      const progress = Math.max(0, Math.min(1, (drawerWidth + offset) / drawerWidth));
      shelfDrawer.style.transform = `translateX(${offset}px)`;
      shelfBackdrop.style.opacity = String(progress);
      bookmarkTab.style.opacity = String(1 - progress);
      bookmarkTab.style.transform = `translateX(${-14 * progress}px)`;
    });

    const finishSwipe = (event) => {
      if (!tracking || event.pointerId !== activePointerId) return;
      tracking = false;
      activePointerId = null;
      if (shelfDrawer.hasPointerCapture?.(event.pointerId)) {
        shelfDrawer.releasePointerCapture(event.pointerId);
      }
      if (!swiping) return;
      swiping = false;

      const dx = event.clientX - startX;
      if (dx < -45) {
        closeShelfDrawer();
      } else {
        openShelfDrawer({ resetFeedback: false });
      }
    };

    shelfDrawer.addEventListener('pointerup', finishSwipe);
    shelfDrawer.addEventListener('pointercancel', finishSwipe);
  }

  function attachEvents() {
    attachBookmarkTabGestures();
    attachDrawerSwipeClose();

    overlayOpenShelfBtn?.addEventListener('click', () => {
      openShelfDrawer();
    });

    shelfCloseBtn?.addEventListener('click', () => {
      closeShelfDrawer({ restoreFocus: true });
    });

    shelfBackdrop?.addEventListener('click', () => {
      closeShelfDrawer();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isShelfOpen) {
        closeShelfDrawer({ restoreFocus: true });
      }
    });

    syncBtn?.addEventListener('click', () => {
      const active = TripShelfStore.getActiveTrip();
      if (active) openTrip(active, { forceRefresh: true });
    });

    statusEl?.addEventListener('click', () => {
      if (statusEl.dataset.state !== 'update-ready') return;
      const active = TripShelfStore.getActiveTrip();
      if (active) {
        closeShelfDrawer();
        openTrip(active, { forceRefresh: false });
      }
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
      closeShelfDrawer();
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
        closeShelfDrawer();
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
          closeShelfDrawer();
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
