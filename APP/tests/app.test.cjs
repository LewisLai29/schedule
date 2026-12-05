const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appRoot = path.join(__dirname, '..');
const readApp = (relPath) => fs.readFileSync(path.join(appRoot, relPath), 'utf8');

// 1. Test APP/gas-bridge/AppBridge.gs
function createGasBridgeContext({ token = '' } = {}) {
  const customHtml = '<!doctype html><html><head><base target="_top"><style>body{color:#a54e40;}</style></head><body><h1>我的旅程</h1></body></html>';
  const ctx = vm.createContext({
    console,
    Session: { getScriptTimeZone: () => 'Asia/Taipei' },
    Utilities: { formatDate: () => '2026-12-02 16:00' },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k === 'APP_BRIDGE_TOKEN' ? token : ''),
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
    doGet(e) {
      if (e && e.parameter && e.parameter.appBridge) return ctx.handleAppBridge_(e);
      return {
        getTitle: () => '名古屋滑雪自訂主題',
        getContent: () => customHtml,
      };
    },
    getScheduleData() {
      return { schedule: [['日期', '2026/02/01']], updatedAt: '2026-12-02 16:00' };
    },
    getTripImage(sheet, row, col) {
      return { sheet, row, col, dataUrl: 'data:image/png;base64,AQID' };
    },
    secretHelper_() {
      return 'should-never-be-called';
    },
  });
  vm.runInContext(readApp('gas-bridge/AppBridge.gs'), ctx);
  return ctx;
}

const gas = createGasBridgeContext();

const pingRes = JSON.parse(gas.doGet({ parameter: { appBridge: 'ping' } }));
assert.equal(pingRes.ok, true);
assert.equal(pingRes.bridgeVersion, '1.0.0');
assert.equal(pingRes.title, '名古屋滑雪自訂主題');

const bundleRes = JSON.parse(gas.doGet({ parameter: { appBridge: 'bundle' } }));
assert.equal(bundleRes.ok, true);
assert.equal(bundleRes.title, '名古屋滑雪自訂主題');
assert.ok(bundleRes.html.includes('color:#a54e40;'));
assert.ok(bundleRes.html.includes('<h1>我的旅程</h1>'));

const rpcSched = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getScheduleData', args: '[]' },
}));
assert.equal(rpcSched.ok, true);
assert.deepEqual(rpcSched.result.schedule, [['日期', '2026/02/01']]);

const rpcImg = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getTripImage', args: JSON.stringify(['traffic', 2, 3]) },
}));
assert.equal(rpcImg.ok, true);
assert.equal(rpcImg.result.row, 2);
assert.equal(rpcImg.result.col, 3);

const blockedPrivate = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'secretHelper_', args: '[]' },
}));
assert.equal(blockedPrivate.ok, false);
assert.match(blockedPrivate.error, /不允許/);

const blockedUnknown = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'eval', args: '["1+1"]' },
}));
assert.equal(blockedUnknown.ok, false);

// Token enforcement
const securedGas = createGasBridgeContext({ token: 'my-secret' });
const noTokenRes = JSON.parse(securedGas.doGet({ parameter: { appBridge: 'ping' } }));
assert.equal(noTokenRes.ok, false);
assert.match(noTokenRes.error, /Token/);
const okTokenRes = JSON.parse(securedGas.doGet({ parameter: { appBridge: 'ping', token: 'my-secret' } }));
assert.equal(okTokenRes.ok, true);

// 2. Test BridgeHost HTML preparation & google.script.run Proxy shim
const hostCtx = vm.createContext({
  console,
  URL,
  URLSearchParams,
  window: {},
  navigator: { onLine: true },
  Blob: class FakeBlob {},
});
vm.runInContext(readApp('www/js/bridge-host.js'), hostCtx);
const BridgeHost = vm.runInContext('BridgeHost', hostCtx);

const preparedHtml = BridgeHost.prepareTripHtml(
  '<!doctype html><html><head><base target="_top"><style>body{background:pink;}</style></head><body>Hi</body></html>',
  { channelId: 'ch-test' }
);
assert.ok(!/<base\b/i.test(preparedHtml), 'Expected <base> tag to be stripped');
assert.ok(preparedHtml.includes('style>body{background:pink;}</style>'), 'Expected original trip CSS preserved');

// Execute the injected <script> shim inside a simulated iframe window
const shimScriptMatch = preparedHtml.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(shimScriptMatch, 'Expected injected shim script');
const postedMessages = [];
const iframeListeners = {};
const iframeWindow = {
  addEventListener: (name, cb) => { iframeListeners[name] = cb; },
  parent: {
    postMessage: (msg) => postedMessages.push(msg),
  },
};
const iframeCtx = vm.createContext({
  window: iframeWindow,
  Map,
  Error,
});
iframeCtx.window = iframeCtx;
iframeCtx.addEventListener = iframeWindow.addEventListener;
iframeCtx.parent = iframeWindow.parent;
vm.runInContext(shimScriptMatch[1], iframeCtx);

const outcomes = [];
iframeCtx.google.script.run
  .withSuccessHandler((res, userObj) => outcomes.push({ id: userObj, ok: true, res }))
  .withFailureHandler((err, userObj) => outcomes.push({ id: userObj, ok: false, err: err.message }))
  .withUserObject('call-1')
  .getScheduleData();

iframeCtx.google.script.run
  .withSuccessHandler((res, userObj) => outcomes.push({ id: userObj, ok: true, res }))
  .withFailureHandler((err, userObj) => outcomes.push({ id: userObj, ok: false, err: err.message }))
  .withUserObject('call-2')
  .getTripDetails('argA');

assert.equal(postedMessages.length, 2);
assert.equal(postedMessages[0].fn, 'getScheduleData');
assert.equal(postedMessages[1].fn, 'getTripDetails');
assert.deepEqual(JSON.parse(JSON.stringify(postedMessages[1].args)), ['argA']);

// Respond in reverse order to verify concurrent handler isolation
iframeListeners.message({
  data: { type: 'gua-rpc-result', channelId: 'ch-test', callId: postedMessages[1].callId, ok: false, error: 'offline' },
});
iframeListeners.message({
  data: { type: 'gua-rpc-result', channelId: 'ch-test', callId: postedMessages[0].callId, ok: true, result: { days: 8 } },
});

assert.deepEqual(JSON.parse(JSON.stringify(outcomes)), [
  { id: 'call-2', ok: false, err: 'offline' },
  { id: 'call-1', ok: true, res: { days: 8 } },
]);

// 3. Test TripShelfStore
const storageMap = new Map();
const storeCtx = vm.createContext({
  console,
  URL,
  localStorage: {
    getItem: (k) => storageMap.get(k) ?? null,
    setItem: (k, v) => storageMap.set(k, String(v)),
  },
});
vm.runInContext(readApp('www/js/trip-store.js'), storeCtx);
const TripShelfStore = vm.runInContext('TripShelfStore', storeCtx);

assert.equal(TripShelfStore.normalizeTripUrl('https://script.google.com/macros/s/abc/exec'), 'https://script.google.com/macros/s/abc/exec');
assert.equal(TripShelfStore.normalizeTripUrl('javascript:alert(1)'), '');

const tripA = TripShelfStore.upsertTrip({ type: 'gas-bundle', url: 'https://script.google.com/macros/s/aaa/exec', name: '名古屋' });
const tripB = TripShelfStore.upsertTrip({ type: 'web-url', url: 'https://example.pages.dev/', name: '京都賞櫻' });
TripShelfStore.setActiveTripId(tripB.id);
assert.equal(TripShelfStore.getActiveTrip().id, tripB.id);
assert.equal(TripShelfStore.getTrips().length, 2);
TripShelfStore.removeTrip(tripB.id);
assert.equal(TripShelfStore.getActiveTrip().id, tripA.id);

// 4. Test Cache-First Instant Open & Background Revalidation
(async () => {
  const rpcStore = new Map();
  let networkPayload = { schedule: [['2026/02/01']], updatedAt: '2026-12-02 16:40' };
  let networkCalls = 0;

  const cacheCtx = vm.createContext({
    console,
    URL,
    URLSearchParams,
    window: {},
    navigator: { onLine: true },
    Blob: class FakeBlob { constructor(parts) { this.parts = parts; } },
    ShellCache: {
      rpcKey: (id, fn, args) => `${id}|${fn}|${JSON.stringify(args || [])}`,
      getRpc: async (key) => (rpcStore.has(key) ? { result: rpcStore.get(key) } : null),
      saveRpc: async (key, _id, result) => { rpcStore.set(key, result); },
      clearTripRpc: async (id) => {
        for (const k of Array.from(rpcStore.keys())) {
          if (k.startsWith(`${id}|`)) rpcStore.delete(k);
        }
      },
    },
    fetch: async () => {
      networkCalls += 1;
      if (networkPayload instanceof Error) throw networkPayload;
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, result: networkPayload }),
      };
    },
  });
  cacheCtx.URL.createObjectURL = () => 'blob:mock';
  cacheCtx.URL.revokeObjectURL = () => {};

  vm.runInContext(readApp('www/js/bridge-host.js'), cacheCtx);
  const Host = vm.runInContext('BridgeHost', cacheCtx);

  const iframe = { src: '', removeAttribute() {} };
  const trip = { id: 'gas:abc', type: 'gas-bundle', url: 'https://script.google.com/macros/s/abc/exec', token: '' };
  const key = 'gas:abc|getScheduleData|[]';
  rpcStore.set(key, { schedule: [['2026/02/01']], updatedAt: '2026-12-02 16:00' });

  let cacheHits = 0;
  let bgSynced = 0;
  let bgUpdates = 0;
  const ch1 = Host.mountHtmlInFrame(iframe, '<html></html>', {
    trip,
    forceNetwork: false,
    onCacheHit: () => { cacheHits += 1; },
    onBackgroundSynced: () => { bgSynced += 1; },
    onBackgroundUpdate: () => { bgUpdates += 1; },
  });

  const replies = [];
  const sourceWindow = { postMessage: (msg) => replies.push(msg) };

  // A: Cache hit ignores updatedAt-only difference
  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch1, callId: 'c1', fn: 'getScheduleData', args: [] }, sourceWindow);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].result.updatedAt, '2026-12-02 16:00');
  assert.equal(cacheHits, 1);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(networkCalls, 1);
  assert.equal(bgSynced, 1);
  assert.equal(bgUpdates, 0);

  // B: Real schedule edit triggers onBackgroundUpdate and saves fresh cache
  networkPayload = { schedule: [['2026/02/01'], ['新景點']], updatedAt: '2026-12-02 16:45' };
  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch1, callId: 'c2', fn: 'getScheduleData', args: [] }, sourceWindow);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(bgUpdates, 1);
  assert.equal(rpcStore.get(key).schedule.length, 2);

  // C: forceNetwork bypasses cache and returns live network result immediately
  networkPayload = { schedule: [['2026/02/01'], ['強制同步']], updatedAt: '2026-12-02 16:46' };
  const ch2 = Host.mountHtmlInFrame(iframe, '<html></html>', {
    trip,
    forceNetwork: true,
    onCacheHit: () => { cacheHits += 1; },
    onBackgroundSynced: () => { bgSynced += 1; },
  });
  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch2, callId: 'c3', fn: 'getScheduleData', args: [] }, sourceWindow);
  assert.equal(replies[2].result.schedule[1][0], '強制同步');

  // D: verifyEditPasscode & write RPCs never read/write RPC cache, and writes clear stale trip cache
  const callsBeforeAuth = networkCalls;
  rpcStore.set('gas:abc|verifyEditPasscode|["1212"]', { ok: true, cachedStale: true });
  networkPayload = { ok: true, live: true };
  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch2, callId: 'c4', fn: 'verifyEditPasscode', args: ['1212'] }, sourceWindow);
  assert.equal(networkCalls, callsBeforeAuth + 1);
  assert.equal(replies[3].result.live, true);

  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch2, callId: 'c5', fn: 'updateFoodRow', args: [{ row: 2, name: '新店' }] }, sourceWindow);
  assert.equal(networkCalls, callsBeforeAuth + 2);
  assert.equal(rpcStore.has('gas:abc|getScheduleData|[]'), false);
  assert.equal(rpcStore.has('gas:abc|updateFoodRow|[{"row":2,"name":"新店"}]'), false);

  // E: Failed to fetch error gives actionable GAS CORS/redeploy guidance
  networkPayload = new TypeError('Failed to fetch');
  await Host.handleRpcCall({ type: 'gua-rpc', channelId: ch2, callId: 'c6', fn: 'verifyEditPasscode', args: ['1212'] }, sourceWindow);
  assert.equal(replies[5].ok, false);
  assert.match(replies[5].error, /無法連線至 GAS 伺服器/);

  // 5. Verify 「呱旅手帖」 Minimalist Luggage-Tag Shell & Drawer
  const indexHtml = readApp('www/index.html');
  const manifestJson = readApp('www/manifest.webmanifest');
  const shellCss = readApp('www/css/shell.css');
  const shellJs = readApp('www/js/shell-app.js');
  const swJs = readApp('www/sw.js');

  assert.ok(indexHtml.includes('id="shell-bookmark-tab"'), 'Expected narrow bookmark tab button');
  assert.ok(indexHtml.includes('id="shelf-drawer"'), 'Expected left slide-out shelf drawer');
  assert.ok(indexHtml.includes('id="shelf-backdrop"'), 'Expected shelf drawer backdrop');
  assert.ok(indexHtml.includes('id="add-sheet"'), 'Expected 1-step add bottom sheet');
  assert.ok(indexHtml.includes('id="empty-add-form"'), 'Expected direct URL form on empty welcome screen');
  assert.ok(indexHtml.includes('呱旅手帖') && !indexHtml.includes('旅程書櫃'), 'Expected brand name 呱旅手帖 without 旅程書櫃');
  assert.ok(manifestJson.includes('"name": "呱旅手帖"') && !manifestJson.includes('旅程書櫃'), 'Expected manifest branded as 呱旅手帖');
  assert.ok(!indexHtml.includes('data-load-demo'), 'Expected demo test shell section removed');
  assert.ok(!indexHtml.includes('data-add-type'), 'Expected GAS/Web type switcher removed');
  assert.ok(!indexHtml.includes('id="trip-test-btn"'), 'Expected connection test button removed');
  assert.ok(!shellJs.includes('data-shelf-share'), 'Expected share button removed');
  assert.ok(shellJs.includes('旅途中') && !shellJs.includes('出發中'), 'Expected active badge text 旅途中 instead of 出發中');
  assert.ok(!indexHtml.includes('id="shell-restore-btn"'), 'Expected legacy restore button removed');
  assert.ok(!indexHtml.includes('id="shelf-dialog"'), 'Expected legacy centered dialog removed');
  assert.ok(shellCss.includes('--shell-drawer-duration: 650ms'), 'Expected 650ms drawer transition duration');
  assert.ok(shellCss.includes('.shell-bookmark-tab.is-faded'), 'Expected bookmark tab fade-out rule');
  assert.ok(shellCss.includes('.tag-eyelet') && shellCss.includes('left: 50%') && shellCss.includes('translateX(-50%)'), 'Expected centered luggage-tag eyelet hole');
  assert.ok(shellJs.includes('openShelfDrawer'), 'Expected openShelfDrawer handler');
  assert.ok(shellJs.includes("bookmarkTab.addEventListener('click'"), 'Expected bookmark tab click handler');
  assert.ok(swJs.includes("const CACHE_VERSION = 'gua-shell-v11'"), 'Expected sw.js cache version bumped to v11');

  // 6. Verify Paste-First Cross-Platform Keyboard Blocking & Viewport Adaptation
  assert.ok(indexHtml.includes('id="trip-url-input"') && indexHtml.includes('inputmode="none" readonly'), 'Expected readonly + inputmode="none" URL inputs');
  assert.ok(indexHtml.includes('id="trip-paste-btn"') && indexHtml.includes('id="empty-paste-btn"'), 'Expected paste buttons on both add forms');
  assert.ok(indexHtml.includes('id="shelf-keyboard-toggle"'), 'Expected manual typing fallback toggle');
  assert.ok(shellCss.includes('font-size: 16px'), 'Expected 16px input font-size to prevent iOS auto-zoom');
  assert.ok(shellCss.includes('--shell-viewport-height'), 'Expected visualViewport height CSS variable');
  assert.ok(shellJs.includes('readClipboardText'), 'Expected readClipboardText helper');
  assert.ok(shellJs.includes('setUrlManualTyping'), 'Expected setUrlManualTyping helper');
  assert.ok(shellJs.includes('visualViewport'), 'Expected visualViewport listener');
  assert.ok(!shellJs.includes("document.getElementById('trip-url-input')?.focus"), 'Expected openAddSheet not to auto-focus URL input');

  console.log('All Option-B Shell APP tests passed!');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
