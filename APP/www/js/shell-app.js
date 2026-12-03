(() => {
  const TAB_RATIO_KEY = 'gua_shell_tab_ratio_v1';
  const DEFAULT_TAB_RATIO = 0.68;

  const TAG_THEMES = [
    { accent: '#7C96A3', tint: '#ECF2F5', motif: 'snow' },
    { accent: '#C86F54', tint: '#F9ECE7', motif: 'blossom' },
    { accent: '#7F976E', tint: '#EDF3E7', motif: 'suitcase' },
    { accent: '#B79B6B', tint: '#F7F2E8', motif: 'horizon' },
    { accent: '#8F88A0', tint: '#F1EFF5', motif: 'rail' },
  ];

  let activeLoadToken = 0;
  let isShelfOpen = false;
  let isAddSheetOpen = false;
  let openMenuTripId = '';
  let toastTimer = null;
  let manualTypingEnabled = false;
  let isPastingClipboard = false;

  const frame = document.getElementById('trip-frame');
  const bookmarkTab = document.getElementById('shell-bookmark-tab');
  const activeTitleEl = document.getElementById('shell-active-title');
  const tripCountEl = document.getElementById('shelf-trip-count');
  const statusEl = document.getElementById('shell-status');
  const syncBtn = document.getElementById('shell-sync-btn');
  const shelfStatusBar = document.getElementById('shelf-status-bar');
  const overlayEl = document.getElementById('shell-overlay');
  const emptyViewEl = document.getElementById('shell-empty-view');
  const statusViewEl = document.getElementById('shell-status-view');
  const overlayTitleEl = document.getElementById('shell-overlay-title');
  const overlayMsgEl = document.getElementById('shell-overlay-message');
  const overlayOpenShelfBtn = document.getElementById('shell-overlay-open-shelf');
  const shelfDrawer = document.getElementById('shelf-drawer');
  const shelfBackdrop = document.getElementById('shelf-backdrop');
  const shelfCloseBtn = document.getElementById('shelf-close-btn');
  const shelfToastEl = document.getElementById('shelf-toast');
  const addSheet = document.getElementById('add-sheet');
  const addSheetScrim = document.getElementById('add-sheet-scrim');
  const addSheetClose = document.getElementById('add-sheet-close');
  const openAddBtn = document.getElementById('shelf-open-add-btn');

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

  function showShelfToast(message) {
    if (!shelfToastEl || !message) return;
    clearTimeout(toastTimer);
    shelfToastEl.textContent = message;
    shelfToastEl.hidden = false;
    toastTimer = setTimeout(() => {
      shelfToastEl.hidden = true;
      shelfToastEl.textContent = '';
    }, 2400);
  }

  function setInlineFeedback(el, message, tone = '') {
    if (!el) return;
    el.textContent = message || '';
    el.dataset.tone = tone;
    const box = el.closest('form')?.querySelector('.url-input-box');
    if (box) {
      box.dataset.error = String(tone === 'error');
    }
  }

  function openAddSheet() {
    openMenuTripId = '';
    setUrlManualTyping(false);
    renderShelfList();
    setInlineFeedback(document.getElementById('shelf-inline-status'), '');
    isAddSheetOpen = true;
    if (addSheetScrim) {
      addSheetScrim.classList.add('is-open');
      addSheetScrim.setAttribute('aria-hidden', 'false');
    }
    if (addSheet) {
      addSheet.inert = false;
      addSheet.setAttribute('aria-hidden', 'false');
      addSheet.classList.add('is-open');
    }
    addSheetClose?.focus({ preventScroll: true });
  }

  function closeAddSheet({ reset = false } = {}) {
    isAddSheetOpen = false;
    setUrlManualTyping(false);
    if (addSheet) {
      addSheet.classList.remove('is-open');
      addSheet.setAttribute('aria-hidden', 'true');
      addSheet.inert = true;
    }
    if (addSheetScrim) {
      addSheetScrim.classList.remove('is-open');
      addSheetScrim.setAttribute('aria-hidden', 'true');
    }
    if (reset) {
      const urlInput = document.getElementById('trip-url-input');
      const tokenInput = document.getElementById('trip-token-input');
      const tokenWrap = document.getElementById('trip-token-wrap');
      if (urlInput) urlInput.value = '';
      if (tokenInput) tokenInput.value = '';
      if (tokenWrap) tokenWrap.hidden = true;
      setInlineFeedback(document.getElementById('shelf-inline-status'), '');
    }
  }

  function openShelfDrawer() {
    openMenuTripId = '';
    closeAddSheet();
    renderShelfList();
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
    openMenuTripId = '';
    closeAddSheet();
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

  function showEmptyOverlay() {
    if (!overlayEl) return;
    if (emptyViewEl) emptyViewEl.hidden = false;
    if (statusViewEl) statusViewEl.hidden = true;
    overlayEl.hidden = false;
  }

  function showOverlay(title, message) {
    if (!overlayEl) return;
    if (emptyViewEl) emptyViewEl.hidden = true;
    if (statusViewEl) statusViewEl.hidden = false;
    if (overlayTitleEl) overlayTitleEl.textContent = title;
    if (overlayMsgEl) overlayMsgEl.textContent = message;
    overlayEl.hidden = false;
  }

  function hideOverlay() {
    if (overlayEl) overlayEl.hidden = true;
  }

  function setUrlManualTyping(enabled) {
    manualTypingEnabled = Boolean(enabled);
    ['trip-url-input', 'empty-url-input'].forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;
      if (manualTypingEnabled) {
        input.readOnly = false;
        input.setAttribute('inputmode', 'url');
      } else {
        input.readOnly = true;
        input.setAttribute('inputmode', 'none');
      }
    });
    const toggleBtn = document.getElementById('shelf-keyboard-toggle');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(manualTypingEnabled));
      toggleBtn.textContent = manualTypingEnabled ? '鎖定鍵盤' : '手動輸入';
    }
    const modeHint = document.getElementById('shelf-input-mode-hint');
    if (modeHint) {
      modeHint.textContent = manualTypingEnabled
        ? '已開啟手動輸入（可叫出鍵盤）'
        : '僅貼上模式（已阻擋鍵盤）';
    }
  }

  async function readClipboardText() {
    const capClipboard = window.Capacitor?.Plugins?.Clipboard;
    if (typeof capClipboard?.read === 'function') {
      const res = await capClipboard.read();
      return String(res?.value ?? '');
    }
    if (navigator.clipboard?.readText) {
      return String(await navigator.clipboard.readText());
    }
    throw new Error('clipboard-unavailable');
  }

  function attachVisualViewportSync() {
    const syncVisualViewport = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      document.documentElement.style.setProperty('--shell-viewport-height', `${Math.round(vv.height)}px`);
      document.documentElement.style.setProperty('--shell-viewport-top', `${Math.round(vv.offsetTop)}px`);
    };
    if (window.visualViewport) {
      syncVisualViewport();
      window.visualViewport.addEventListener('resize', syncVisualViewport);
      window.visualViewport.addEventListener('scroll', syncVisualViewport);
    }
    ['shelf-add-form', 'empty-add-form'].forEach((formId) => {
      document.getElementById(formId)?.addEventListener('focusin', (event) => {
        const target = event.target;
        if (target && target.tagName === 'INPUT' && !target.readOnly) {
          setTimeout(() => {
            target.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }, 140);
        }
      });
    });
  }
  function escapeText(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function extractUrlFromText(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    const match = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (match) {
      return TripShelfStore.normalizeTripUrl(match[0]);
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && /\./.test(text) && !/\s/.test(text)) {
      return TripShelfStore.normalizeTripUrl(`https://${text}`);
    }
    return TripShelfStore.normalizeTripUrl(text);
  }

  function detectTripType(url) {
    try {
      const parsed = new URL(url);
      if (
        parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com' ||
        /\/macros\/(?:u\/\d+\/)?s\/.+\/(?:exec|dev)\b/i.test(parsed.pathname)
      ) {
        return 'gas-bundle';
      }
    } catch (_err) {
      // Fallback below.
    }
    return 'web-url';
  }

  function extractTitleFromHtml(html) {
    const match = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!match) return '';
    return match[1].replace(/\s+/g, ' ').trim();
  }

  function deriveFallbackName(url, type) {
    try {
      const parsed = new URL(url);
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (type !== 'gas-bundle' && segs.length) {
        const last = decodeURIComponent(segs[segs.length - 1]).replace(/\.(html?|php)$/i, '');
        if (last && last !== 'index') return last;
      }
      if (parsed.hostname && type !== 'gas-bundle') {
        return parsed.hostname.replace(/^www\./i, '');
      }
    } catch (_err) {
      // Fallback below.
    }
    return type === 'gas-bundle' ? '我的旅程' : '網頁旅程';
  }

  function formatCompactDate(raw) {
    const text = String(raw || '').trim();
    if (!text) return '已收藏';
    const match = text.match(/\d{4}-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}/${match[2]}`;
    if (text.length <= 10) return text;
    return text.slice(0, 10);
  }

  function hashString(str) {
    let h = 0;
    const text = String(str || '');
    for (let i = 0; i < text.length; i += 1) {
      h = ((h << 5) - h + text.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function stampSvg(motif, color) {
    if (motif === 'snow') {
      return `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 24L13 11L19 18L23 13L28 24H4Z"/>
      </svg>`;
    }
    if (motif === 'blossom') {
      return `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
        <circle cx="16" cy="16" r="3"/>
        <path d="M16 6c2 2 2 5 0 7M16 26c-2-2-2-5 0-7M6 16c2-2 5-2 7 0M26 16c-2 2-5 2-7 0"/>
      </svg>`;
    }
    if (motif === 'suitcase') {
      return `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="7" y="11" width="18" height="13" rx="3"/>
        <path d="M13 11V8.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 19 8.5V11"/>
        <path d="M16 14.8l.75 1.5 1.65.24-1.2 1.15.28 1.65-1.48-.78-1.48.78.28-1.65-1.2-1.15 1.65-.24.75-1.5Z"/>
      </svg>`;
    }
    if (motif === 'rail') {
      return `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="7" y="11" width="18" height="10" rx="2.5"/>
        <line x1="6" y1="25" x2="26" y2="25"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 32 32" width="22" height="22" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
      <circle cx="16" cy="15" r="6"/>
      <path d="M6 25h20"/>
    </svg>`;
  }

  function renderShelfList() {
    const listEl = document.getElementById('shelf-list');
    if (!listEl) return;
    const trips = TripShelfStore.getTrips();
    const activeId = TripShelfStore.getActiveTrip()?.id || '';

    if (tripCountEl) {
      tripCountEl.textContent = trips.length ? `${trips.length} 趟` : '';
      tripCountEl.hidden = !trips.length;
    }

    const cardsHtml = trips.map((trip, idx) => {
      const isActive = trip.id === activeId;
      const theme = TAG_THEMES[(hashString(trip.id) + idx) % TAG_THEMES.length];
      const isMenuOpen = openMenuTripId === trip.id;
      const isOffline = navigator.onLine === false;
      const stateTone = isOffline ? 'offline' : 'ready';
      const stateText = trip.type === 'web-url' ? '線上' : isOffline ? '離線' : '就緒';

      return `<div class="tag-card-wrap">
        <button type="button" class="tag-card" data-active="${isActive}" data-shelf-select="${escapeText(trip.id)}">
          <span class="tag-eyelet" aria-hidden="true"></span>
          <div class="tag-emblem-row">
            <span class="tag-stamp" style="background:${theme.tint};">
              ${stampSvg(theme.motif, theme.accent)}
            </span>
            ${isActive ? '<span class="tag-active-pill"><span class="tag-active-dot" aria-hidden="true"></span>旅途中</span>' : ''}
          </div>
          <div class="tag-title">${escapeText(trip.name)}</div>
          <div class="tag-footer">
            <span class="tag-date">${escapeText(formatCompactDate(trip.updatedAt))}</span>
            <span class="tag-state" data-tone="${stateTone}">
              <span class="tag-state-dot" aria-hidden="true"></span>
              <span>${stateText}</span>
            </span>
          </div>
        </button>
        <button type="button" class="tag-more-btn" data-shelf-menu="${escapeText(trip.id)}" aria-label="更多操作" aria-expanded="${isMenuOpen}">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="3.5" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.5" cy="8" r="1.2"/>
          </svg>
        </button>
        ${isMenuOpen ? `<div class="tag-popover" role="menu">
          <button type="button" class="tag-popover-btn" data-shelf-sync="${escapeText(trip.id)}" role="menuitem">重新同步</button>
          <div class="tag-popover-divider"></div>
          <button type="button" class="tag-popover-btn danger" data-shelf-delete="${escapeText(trip.id)}" role="menuitem">移除旅程</button>
        </div>` : ''}
      </div>`;
    }).join('');

    const addSlotHtml = `<button type="button" class="tag-add-slot" data-open-add="true">
      <span class="tag-eyelet" aria-hidden="true"></span>
      <span class="tag-add-plus" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M8 3.5v9M3.5 8h9"/>
        </svg>
      </span>
      <span class="tag-add-label">掛上新行李牌</span>
    </button>`;

    listEl.innerHTML = cardsHtml + addSlotHtml;
  }

  async function openTrip(trip, { forceRefresh = false, preloadedBundle = null } = {}) {
    if (!trip) {
      if (activeTitleEl) activeTitleEl.textContent = '選一趟旅程準備出發';
      document.title = '呱旅手帖';
      setSyncVisible(false);
      setStatus('', 'idle');
      BridgeHost.clearActiveMount(frame);
      showEmptyOverlay();
      return;
    }

    const token = ++activeLoadToken;
    if (activeTitleEl) activeTitleEl.textContent = `目前旅程 · ${trip.name}`;
    document.title = trip.name;
    renderShelfList();

    if (trip.type === 'demo' && typeof DEMO_BUNDLES !== 'undefined') {
      const demo = DEMO_BUNDLES[trip.demoKey];
      if (!demo) {
        showOverlay('找不到旅程內容', '此旅程資料不存在，請移除後重新加入。');
        return;
      }
      hideOverlay();
      setSyncVisible(false);
      setStatus('已收藏', 'online');
      BridgeHost.mountHtmlInFrame(frame, demo.html, { trip });
      return;
    }

    if (trip.type === 'web-url') {
      hideOverlay();
      setSyncVisible(true);
      setStatus('線上網頁', 'online');
      BridgeHost.mountWebUrlInFrame(frame, trip.url);
      return;
    }

    // gas-bundle mode
    setSyncVisible(true);

    if (preloadedBundle?.html) {
      hideOverlay();
      if (syncBtn) syncBtn.disabled = false;
      BridgeHost.mountHtmlInFrame(frame, preloadedBundle.html, {
        trip,
        forceNetwork: true,
        onBackgroundSynced: () => {
          if (token === activeLoadToken) setStatus('內容已同步 · 支援離線', 'online');
        },
        onOfflineFallback: () => {
          if (token === activeLoadToken) setStatus('離線模式 · 使用快取', 'offline');
        },
      });
      setStatus('內容已同步 · 支援離線', 'online');
      return;
    }

    const cached = await ShellCache.getBundle(trip.id);
    if (token !== activeLoadToken) return;

    const hasCached = Boolean(cached?.html);
    if (hasCached && !forceRefresh) {
      hideOverlay();
      if (syncBtn) syncBtn.disabled = false;
      let hasPendingUpdate = false;
      setStatus(
        navigator.onLine === false ? '離線模式 · 使用快取' : '內容已同步 · 支援離線',
        navigator.onLine === false ? 'offline' : 'online'
      );
      BridgeHost.mountHtmlInFrame(frame, cached.html, {
        trip,
        forceNetwork: false,
        onCacheHit: () => {
          if (token === activeLoadToken && !hasPendingUpdate && navigator.onLine !== false) {
            setStatus('檢查更新中…', 'syncing');
          }
        },
        onBackgroundUpdate: () => {
          if (token !== activeLoadToken) return;
          hasPendingUpdate = true;
          setStatus('有新內容 · 點此套用', 'update-ready');
        },
        onBackgroundSynced: () => {
          if (token === activeLoadToken && !hasPendingUpdate) {
            setStatus('內容已同步 · 支援離線', 'online');
          }
        },
        onOfflineFallback: () => {
          if (token === activeLoadToken && !hasPendingUpdate) {
            setStatus('離線模式 · 使用快取', 'offline');
          }
        },
      });
      return;
    }

    if (syncBtn) syncBtn.disabled = true;
    if (!hasCached) {
      showOverlay('正在載入旅程…', `小呱正在讀取「${trip.name}」的頁面與版面…`);
    }
    setStatus('同步更新中…', 'syncing');

    try {
      if (forceRefresh) {
        await ShellCache.clearTripRpc(trip.id);
      }
      const bundle = await BridgeHost.fetchGasBundle(trip.url, trip.token);
      if (token !== activeLoadToken) return;

      const updatedName = bundle.title || extractTitleFromHtml(bundle.html) || trip.name;
      const saved = TripShelfStore.upsertTrip({
        ...trip,
        name: updatedName,
        updatedAt: bundle.updatedAt || '',
      });
      if (activeTitleEl) activeTitleEl.textContent = `目前旅程 · ${saved.name}`;
      document.title = saved.name;
      renderShelfList();

      await ShellCache.saveBundle(trip.id, bundle);
      hideOverlay();
      BridgeHost.mountHtmlInFrame(frame, bundle.html, {
        trip: saved,
        forceNetwork: true,
        onBackgroundSynced: () => {
          if (token === activeLoadToken) setStatus('內容已同步 · 支援離線', 'online');
        },
        onOfflineFallback: () => {
          if (token === activeLoadToken) setStatus('離線模式 · 使用快取', 'offline');
        },
      });
      setStatus('內容已同步 · 支援離線', 'online');
    } catch (error) {
      if (token !== activeLoadToken) return;
      if (hasCached) {
        setStatus('離線模式 · 使用快取', 'offline');
      } else {
        setStatus('讀取失敗', 'error');
        showOverlay('無法開啟旅程', error && error.message ? error.message : String(error));
      }
    } finally {
      if (token === activeLoadToken && syncBtn) {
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
      const paramType = parsed.searchParams.get('type');
      const type = paramType === 'web-url' || paramType === 'gas-bundle'
        ? paramType
        : detectTripType(normalized);
      const name = parsed.searchParams.get('name') || '';
      const existing = TripShelfStore.getTrip(TripShelfStore.makeTripId(type, normalized));
      const saved = TripShelfStore.upsertTrip({
        ...(existing || {}),
        type,
        url: normalized,
        name: name || existing?.name || deriveFallbackName(normalized, type),
      });
      TripShelfStore.setActiveTripId(saved.id);
      return saved;
    } catch (_err) {
      return null;
    }
  }

  async function handlePasteClick(inputEl, statusNode) {
    if (!inputEl || isPastingClipboard) return;
    isPastingClipboard = true;
    try {
      const clip = await readClipboardText();
      const extracted = extractUrlFromText(clip);
      if (extracted) {
        inputEl.value = extracted;
        setInlineFeedback(statusNode, '已貼上網址', 'ok');
        return;
      }
      if (clip && clip.trim()) {
        inputEl.value = clip.trim();
        setInlineFeedback(statusNode, '已貼上網址', 'ok');
        return;
      }
      setInlineFeedback(statusNode, '剪貼簿目前沒有文字內容', 'error');
    } catch (_err) {
      setUrlManualTyping(true);
      setInlineFeedback(statusNode, '無法自動讀取剪貼簿，已開啟手動輸入，請在輸入框內長按貼上', 'error');
    } finally {
      isPastingClipboard = false;
    }
  }

  function setSubmitLoading(btn, loading, idleLabel) {
    if (!btn) return;
    btn.disabled = loading;
    btn.innerHTML = loading
      ? '<span class="btn-spinner" aria-hidden="true"></span><span>小呱讀取旅程中…</span>'
      : idleLabel;
  }

  async function submitTripUrl({
    urlInput,
    tokenInput,
    tokenWrap,
    statusNode,
    submitBtn,
    submitIdleLabel,
    onDone,
  }) {
    const rawText = String(urlInput?.value || '').trim();
    const deepImported = rawText ? importFromUrl(rawText) : null;
    if (deepImported) {
      if (urlInput) urlInput.value = '';
      if (tokenInput) tokenInput.value = '';
      if (tokenWrap) tokenWrap.hidden = true;
      setInlineFeedback(statusNode, '');
      renderShelfList();
      if (typeof onDone === 'function') onDone(deepImported);
      openTrip(deepImported, { forceRefresh: true });
      return;
    }

    const url = extractUrlFromText(rawText);
    if (!url) {
      setInlineFeedback(statusNode, '請貼上有效的 http:// 或 https:// 旅程網址', 'error');
      if (urlInput && !urlInput.readOnly) urlInput.focus();
      return;
    }

    const type = detectTripType(url);
    const token = tokenWrap && !tokenWrap.hidden ? String(tokenInput?.value || '').trim() : '';

    if (type === 'web-url') {
      const trip = TripShelfStore.upsertTrip({
        type,
        url,
        token: '',
        name: deriveFallbackName(url, type),
      });
      TripShelfStore.setActiveTripId(trip.id);
      if (urlInput) urlInput.value = '';
      if (tokenInput) tokenInput.value = '';
      if (tokenWrap) tokenWrap.hidden = true;
      setInlineFeedback(statusNode, '');
      renderShelfList();
      if (typeof onDone === 'function') onDone(trip);
      openTrip(trip);
      return;
    }

    // gas-bundle: fetch title + bundle in one seamless step
    setSubmitLoading(submitBtn, true, submitIdleLabel);
    setInlineFeedback(statusNode, '');
    try {
      const bundle = await BridgeHost.fetchGasBundle(url, token);
      const title = bundle.title || extractTitleFromHtml(bundle.html) || deriveFallbackName(url, type);
      const trip = TripShelfStore.upsertTrip({
        type,
        url,
        token,
        name: title,
        updatedAt: bundle.updatedAt || '',
      });
      TripShelfStore.setActiveTripId(trip.id);
      await ShellCache.saveBundle(trip.id, bundle);

      if (urlInput) urlInput.value = '';
      if (tokenInput) tokenInput.value = '';
      if (tokenWrap) tokenWrap.hidden = true;
      setInlineFeedback(statusNode, '');
      renderShelfList();
      if (typeof onDone === 'function') onDone(trip);
      openTrip(trip, { preloadedBundle: bundle });
    } catch (error) {
      const msg = error && error.message ? error.message : String(error);
      if (/token|驗證|密碼/i.test(msg) && tokenWrap) {
        tokenWrap.hidden = false;
        setInlineFeedback(statusNode, '此旅程設有存取密碼，請輸入後再試一次', 'error');
        tokenInput?.focus();
      } else {
        setInlineFeedback(statusNode, msg, 'error');
      }
    } finally {
      setSubmitLoading(submitBtn, false, submitIdleLabel);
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

  function attachBookmarkTab() {
    if (!bookmarkTab) return;
    applyTabPosition();
    window.addEventListener('resize', applyTabPosition);

    let startX = 0;
    let startY = 0;
    let startTop = 0;
    let axis = null;
    let activePointerId = null;

    bookmarkTab.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      startX = event.clientX;
      startY = event.clientY;
      startTop = bookmarkTab.getBoundingClientRect().top;
      axis = null;
      activePointerId = event.pointerId;
    });

    bookmarkTab.addEventListener('pointermove', (event) => {
      if (event.pointerId !== activePointerId) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      if (!axis && Math.hypot(dx, dy) >= 6) {
        axis = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
        if (axis === 'vertical') bookmarkTab.setPointerCapture(event.pointerId);
      }
      if (axis !== 'vertical') return;

      const { minTop, maxTop } = getTabVerticalBounds();
      const nextTop = Math.max(minTop, Math.min(maxTop, startTop + dy));
      bookmarkTab.style.top = `${Math.round(nextTop)}px`;
    });

    const finishGesture = (event) => {
      if (event.pointerId !== activePointerId) return;
      activePointerId = null;
      if (axis === 'vertical') saveTabRatio(parseFloat(bookmarkTab.style.top));
    };

    bookmarkTab.addEventListener('pointerup', finishGesture);
    bookmarkTab.addEventListener('pointercancel', finishGesture);
    bookmarkTab.addEventListener('pointerleave', (event) => {
      if (!bookmarkTab.hasPointerCapture(event.pointerId)) finishGesture(event);
    });
    bookmarkTab.addEventListener('click', (event) => {
      if (!axis || event.detail === 0) openShelfDrawer();
    });
  }

  function attachEvents() {
    attachBookmarkTab();

    overlayOpenShelfBtn?.addEventListener('click', () => {
      openShelfDrawer();
    });

    shelfCloseBtn?.addEventListener('click', () => {
      closeShelfDrawer({ restoreFocus: true });
    });

    shelfBackdrop?.addEventListener('click', () => {
      closeShelfDrawer();
    });

    openAddBtn?.addEventListener('click', () => {
      openAddSheet();
    });

    addSheetClose?.addEventListener('click', () => {
      closeAddSheet();
    });

    addSheetScrim?.addEventListener('click', () => {
      closeAddSheet();
    });

    shelfDrawer?.addEventListener('click', (event) => {
      if (openMenuTripId && !event.target.closest('[data-shelf-menu]') && !event.target.closest('.tag-popover')) {
        openMenuTripId = '';
        renderShelfList();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (openMenuTripId) {
        openMenuTripId = '';
        renderShelfList();
      } else if (isAddSheetOpen) {
        closeAddSheet();
      } else if (isShelfOpen) {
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

    document.getElementById('trip-paste-btn')?.addEventListener('click', () => {
      handlePasteClick(
        document.getElementById('trip-url-input'),
        document.getElementById('shelf-inline-status')
      );
    });

    document.getElementById('empty-paste-btn')?.addEventListener('click', () => {
      handlePasteClick(
        document.getElementById('empty-url-input'),
        document.getElementById('empty-inline-status')
      );
    });

    document.getElementById('shelf-keyboard-toggle')?.addEventListener('click', () => {
      setUrlManualTyping(!manualTypingEnabled);
      setInlineFeedback(document.getElementById('shelf-inline-status'), '');
    });

    document.getElementById('trip-url-input')?.addEventListener('click', (event) => {
      const input = event.currentTarget;
      if (!manualTypingEnabled && !input.value.trim()) {
        handlePasteClick(input, document.getElementById('shelf-inline-status'));
      }
    });

    document.getElementById('empty-url-input')?.addEventListener('click', (event) => {
      const input = event.currentTarget;
      if (!manualTypingEnabled && !input.value.trim()) {
        handlePasteClick(input, document.getElementById('empty-inline-status'));
      }
    });

    document.getElementById('shelf-add-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      submitTripUrl({
        urlInput: document.getElementById('trip-url-input'),
        tokenInput: document.getElementById('trip-token-input'),
        tokenWrap: document.getElementById('trip-token-wrap'),
        statusNode: document.getElementById('shelf-inline-status'),
        submitBtn: document.getElementById('trip-add-submit'),
        submitIdleLabel: '加入並開啟',
        onDone: (trip) => {
          closeAddSheet({ reset: true });
          closeShelfDrawer();
          showShelfToast(`已收進「${trip.name}」`);
        },
      });
    });

    document.getElementById('empty-add-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      submitTripUrl({
        urlInput: document.getElementById('empty-url-input'),
        tokenInput: document.getElementById('empty-token-input'),
        tokenWrap: document.getElementById('empty-token-wrap'),
        statusNode: document.getElementById('empty-inline-status'),
        submitBtn: document.getElementById('empty-add-submit'),
        submitIdleLabel: '開啟旅程',
      });
    });

    document.getElementById('shelf-list')?.addEventListener('click', async (event) => {
      const openAddSlot = event.target.closest('[data-open-add]');
      if (openAddSlot) {
        openAddSheet();
        return;
      }

      const menuBtn = event.target.closest('[data-shelf-menu]');
      if (menuBtn) {
        event.stopPropagation();
        const id = menuBtn.dataset.shelfMenu;
        openMenuTripId = openMenuTripId === id ? '' : id;
        renderShelfList();
        return;
      }

      const syncActionBtn = event.target.closest('[data-shelf-sync]');
      if (syncActionBtn) {
        event.stopPropagation();
        const trip = TripShelfStore.getTrip(syncActionBtn.dataset.shelfSync);
        openMenuTripId = '';
        if (trip) {
          TripShelfStore.setActiveTripId(trip.id);
          renderShelfList();
          openTrip(trip, { forceRefresh: true });
          showShelfToast('已重新同步最新行程');
        }
        return;
      }

      const deleteBtn = event.target.closest('[data-shelf-delete]');
      if (deleteBtn) {
        event.stopPropagation();
        const tripId = deleteBtn.dataset.shelfDelete;
        const wasActive = TripShelfStore.getActiveTrip()?.id === tripId;
        openMenuTripId = '';
        TripShelfStore.removeTrip(tripId);
        await ShellCache.deleteTrip(tripId);
        renderShelfList();
        showShelfToast('已移除這趟旅程');
        if (wasActive) {
          const next = TripShelfStore.getActiveTrip();
          if (!next) closeShelfDrawer();
          openTrip(next);
        }
        return;
      }

      const selectBtn = event.target.closest('[data-shelf-select]');
      if (selectBtn) {
        const trip = TripShelfStore.getTrip(selectBtn.dataset.shelfSelect);
        if (trip) {
          openMenuTripId = '';
          TripShelfStore.setActiveTripId(trip.id);
          renderShelfList();
          closeShelfDrawer();
          openTrip(trip);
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
    setUrlManualTyping(false);
    attachVisualViewportSync();
    attachEvents();

    const imported = importFromUrl(location.href);
    const initialTrip = imported || TripShelfStore.getActiveTrip();
    renderShelfList();
    openTrip(initialTrip);
  }

  bootstrap();
})();
