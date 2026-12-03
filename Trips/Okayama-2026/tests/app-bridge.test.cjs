const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tripRoot = path.join(__dirname, '..');
const appRoot = path.join(tripRoot, '..', '..', 'APP');
const readTrip = (name) => fs.readFileSync(path.join(tripRoot, name), 'utf8');
const readApp = (relPath) => fs.readFileSync(path.join(appRoot, relPath), 'utf8');
const stripScriptTags = (html) => html.replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');

function createOkayamaContext({ token = '' } = {}) {
  const scheduleSheet = {
    getName: () => 'schedule',
    getDataRange: () => ({
      getA1Notation: () => 'A1:B3',
      getNumRows: () => 3,
      getNumColumns: () => 2,
    }),
    getRange: () => ({
      getDisplayValues: () => [['', '2026/09/10 (四)'], ['', '岡山'], ['09:00', '岡山城']],
      getRichTextValues: () => Array.from({ length: 3 }, () => Array.from({ length: 2 }, () => null)),
      getFormulas: () => Array.from({ length: 3 }, () => Array.from({ length: 2 }, () => '')),
      getRow: () => 1,
      getColumn: () => 1,
      getMergedRanges: () => [],
    }),
  };

  const foodSheet = {
    getName: () => 'food',
    getDataRange: () => ({
      getA1Notation: () => 'A1:B2',
      getNumRows: () => 2,
      getNumColumns: () => 2,
    }),
    getRange: () => ({
      getDisplayValues: () => [['店名', '連結'], ['倉敷烏龍麵', '']],
      getRichTextValues: () => Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => null)),
      getFormulas: () => Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => '')),
      getRow: () => 1,
      getColumn: () => 1,
      getMergedRanges: () => [],
    }),
  };

  const spotSheet = {
    getName: () => 'Okayama spot',
    getLastRow: () => 2,
    getDataRange: () => ({
      getA1Notation: () => 'A1:B2',
      getNumRows: () => 2,
      getNumColumns: () => 2,
    }),
    getRange: (rowOrA1, column, numRows) => {
      if (typeof rowOrA1 === 'string') {
        return {
          getDisplayValues: () => [['', ''], ['岡山後樂園', 'Okayama Korakuen']],
          getRichTextValues: () => Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => null)),
          getFormulas: () => Array.from({ length: 2 }, () => Array.from({ length: 2 }, () => '')),
          getRow: () => 1,
          getColumn: () => 1,
          getMergedRanges: () => [],
        };
      }
      if (numRows !== undefined) {
        return {
          getValues: () => [
            [{
              getContentUrl: () => 'https://example.com/korakuen.png',
              getAltTextDescription: () => '後樂園',
              getAltTextTitle: () => '',
            }],
            [null],
          ],
        };
      }
      return {
        getValue: () => ({
          getContentUrl: () => 'https://example.com/fresh-signed-image.png',
        }),
      };
    },
  };

  const hotelSheet = {
    getName: () => 'hotel',
    getLastRow: () => 1,
    getDataRange: () => ({
      getA1Notation: () => 'A1:B1',
      getNumRows: () => 1,
      getNumColumns: () => 2,
    }),
    getRange: () => ({
      getDisplayValues: () => [['Dormy Inn Okayama', '']],
      getRichTextValues: () => [[null, null]],
      getFormulas: () => [['', '']],
      getRow: () => 1,
      getColumn: () => 1,
      getMergedRanges: () => [],
    }),
  };

  const sheetsByName = new Map([
    ['schedule', scheduleSheet],
    ['food', foodSheet],
    ['Okayama spot', spotSheet],
    ['hotel', hotelSheet],
  ]);

  const scriptCache = new Map();

  const ctx = vm.createContext({
    console,
    Session: { getScriptTimeZone: () => 'Asia/Taipei' },
    Utilities: {
      formatDate: () => '2026-12-03 15:00',
      base64Encode: () => 'AQID',
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => (key === 'APP_BRIDGE_TOKEN' ? token : ''),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (key) => scriptCache.get(key) ?? null,
        getAll: (keys) => Object.fromEntries(keys.filter((k) => scriptCache.has(k)).map((k) => [k, scriptCache.get(k)])),
        put: (key, val) => { scriptCache.set(key, val); },
      }),
    },
    SpreadsheetApp: {
      ValueType: { IMAGE: 'IMAGE' },
      openById: () => ({
        getSheets: () => [scheduleSheet, foodSheet, spotSheet, hotelSheet],
        getSheetByName: (name) => sheetsByName.get(name) || null,
      }),
    },
    UrlFetchApp: {
      fetch: (url) => {
        if (url === 'https://maps.app.goo.gl/test123') {
          return {
            getResponseCode: () => 302,
            getAllHeaders: () => ({ Location: 'https://www.google.com/maps/place/Okayama/@34.6617,133.9344,15z' }),
          };
        }
        return {
          getResponseCode: () => 200,
          getBlob: () => ({
            getContentType: () => 'image/png',
            getBytes: () => [1, 2, 3],
          }),
        };
      },
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
    HtmlService: {
      createHtmlOutputFromFile: (filename) => ({
        getContent: () => readTrip(`${filename}.html`),
      }),
      createTemplateFromFile: (filename) => ({
        evaluate() {
          const raw = readTrip(`${filename}.html`);
          const rendered = raw.replace(/<\?!= include_\('([^']+)'\); \?>/g, (_, name) => ctx.include_(name));
          let title = '';
          const output = {
            setTitle(value) {
              title = value;
              return output;
            },
            addMetaTag() {
              return output;
            },
            getTitle: () => title,
            getContent: () => rendered,
          };
          return output;
        },
      }),
    },
    Sheets: {
      Spreadsheets: {
        get: (_id, opts) => ({
          sheets: opts.ranges.map((range) => {
            const title = range.split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
            if (title === 'schedule') {
              return {
                properties: { title },
                data: [{
                  startRow: 0,
                  startColumn: 0,
                  rowData: [
                    { values: [{}, { formattedValue: '2026/09/10 (四)' }] },
                    { values: [{}, { formattedValue: '岡山' }] },
                    { values: [{ formattedValue: '09:00' }, { formattedValue: '岡山城' }] },
                  ],
                }],
              };
            }
            if (title === 'food') {
              return {
                properties: { title },
                data: [{
                  startRow: 0,
                  startColumn: 0,
                  rowData: [
                    { values: [{ formattedValue: '店名' }, { formattedValue: '連結' }] },
                    { values: [{ formattedValue: '倉敷烏龍麵' }, { formattedValue: '' }] },
                  ],
                }],
              };
            }
            if (title === 'Okayama spot') {
              return {
                properties: { title },
                data: [{
                  startRow: 0,
                  startColumn: 0,
                  rowData: [
                    { values: [{ userEnteredValue: { formulaValue: '=IMAGE("https://example.com/fallback.png")' } }, { formattedValue: '' }] },
                    { values: [{ formattedValue: '岡山後樂園' }, { formattedValue: 'Okayama Korakuen' }] },
                  ],
                }],
              };
            }
            return {
              properties: { title },
              data: [{
                startRow: 0,
                startColumn: 0,
                rowData: [{ values: [{ formattedValue: 'Dormy Inn Okayama' }, { formattedValue: '' }] }],
              }],
            };
          }),
        }),
      },
    },
  });

  vm.runInContext(readTrip('Code.gs'), ctx);
  return ctx;
}

const gas = createOkayamaContext();

// 1. Direct doGet() and doGet({}) preserve original Index HTML output and title
const directNoArg = gas.doGet();
assert.equal(directNoArg.getTitle(), '岡山保佑一定好天氣');
assert.ok(directNoArg.getContent().includes('<h1>岡山保佑一定好天氣</h1>'));
assert.ok(directNoArg.getContent().includes('getScheduleData()'));

const directEmptyObj = gas.doGet({});
assert.equal(directEmptyObj.getTitle(), '岡山保佑一定好天氣');
assert.ok(directEmptyObj.getContent().includes('<base target="_top">'));

// 2. ?appBridge=ping
const pingRes = JSON.parse(gas.doGet({ parameter: { appBridge: 'ping' } }));
assert.equal(pingRes.ok, true);
assert.equal(pingRes.bridgeVersion, '1.0.0');
assert.equal(pingRes.title, '岡山保佑一定好天氣');

// 3. ?appBridge=bundle + BridgeHost.prepareTripHtml compatibility
const bundleRes = JSON.parse(gas.doGet({ parameter: { appBridge: 'bundle' } }));
assert.equal(bundleRes.ok, true);
assert.equal(bundleRes.bridgeVersion, '1.0.0');
assert.equal(bundleRes.title, '岡山保佑一定好天氣');
assert.ok(bundleRes.updatedAt);
assert.ok(bundleRes.html.includes('岡山保佑一定好天氣'));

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

const preparedHtml = BridgeHost.prepareTripHtml(bundleRes.html, { channelId: 'ch-okayama' });
assert.ok(!/<base\b/i.test(preparedHtml), 'Expected <base> tag to be stripped by BridgeHost');
assert.ok(preparedHtml.includes('--navy: #102b49;'), 'Expected Okayama CSS preserved');
assert.ok(preparedHtml.includes('<h1>岡山保佑一定好天氣</h1>'), 'Expected Okayama markup preserved');
assert.ok(preparedHtml.includes('window.google.script.run = createRunner({});'), 'Expected google.script.run shim injected');

// 4. ?appBridge=rpc allowed & blocked functions, invalid args, unknown actions
const schedRpc = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getScheduleData', args: '[]' },
}));
assert.equal(schedRpc.ok, true);
assert.equal(schedRpc.result.schedule.length, 3);
assert.equal(schedRpc.result.schedule[0].length, 2, 'Expected trailing empty columns trimmed from schedule');

const detailsRpc = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getTripDetails', args: '[]' },
}));
assert.equal(detailsRpc.ok, true);
assert.equal(detailsRpc.result.spotSheets[0].name, 'Okayama spot');
assert.equal(detailsRpc.result.spotSheets[0].rows[0][0].imageUrl, 'https://example.com/korakuen.png');
assert.deepEqual(JSON.parse(JSON.stringify(detailsRpc.result.spotSheets[0].rows[0][0].imageRef)), {
  sheet: 'Okayama spot',
  row: 1,
  column: 1,
});

const mapRpc = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'resolveMapLocations', args: JSON.stringify([['https://maps.app.goo.gl/test123']]) },
}));
assert.equal(mapRpc.ok, true);
assert.equal(mapRpc.result[0].url, 'https://www.google.com/maps/place/Okayama/@34.6617,133.9344,15z');

const imgRpc = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getTripImage', args: JSON.stringify(['Okayama spot', 1, 1]) },
}));
assert.equal(imgRpc.ok, true);
assert.equal(imgRpc.result.dataUrl, 'data:image/png;base64,AQID');

for (const fn of ['handleAppBridge_', 'readGridRanges_', 'testRead', 'eval']) {
  const blocked = JSON.parse(gas.doGet({
    parameter: { appBridge: 'rpc', fn, args: '[]' },
  }));
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /不允許/);
}

const badArgs = JSON.parse(gas.doGet({
  parameter: { appBridge: 'rpc', fn: 'getScheduleData', args: '{"not":"array"}' },
}));
assert.equal(badArgs.ok, false);
assert.match(badArgs.error, /JSON 陣列/);

const unknownAction = JSON.parse(gas.doGet({
  parameter: { appBridge: 'unknown' },
}));
assert.equal(unknownAction.ok, false);
assert.match(unknownAction.error, /不支援/);

// 5. Token enforcement
const securedGas = createOkayamaContext({ token: 'okayama-secret' });
const missingToken = JSON.parse(securedGas.doGet({ parameter: { appBridge: 'ping' } }));
assert.equal(missingToken.ok, false);
assert.match(missingToken.error, /Token/);
const wrongToken = JSON.parse(securedGas.doGet({ parameter: { appBridge: 'ping', token: 'wrong' } }));
assert.equal(wrongToken.ok, false);
assert.match(wrongToken.error, /Token/);
const validToken = JSON.parse(securedGas.doGet({ parameter: { appBridge: 'ping', token: 'okayama-secret' } }));
assert.equal(validToken.ok, true);

// 6. applyFirstColumnImages_ resilience & trimEmptyEdges_ retention of imageRef
const rowsForImages = [[{ text: '', url: '' }], [{ text: '', url: '' }]];
gas.applyFirstColumnImages_(rowsForImages, {
  getName: () => 'Kobe spot',
  getRange: () => ({
    getValues: () => [
      [{ getContentUrl: () => { throw new Error('expired'); } }],
      [{ getContentUrl: () => 'https://example.com/kobe.png', getAltTextDescription: () => '神戶港', getAltTextTitle: () => '' }],
    ],
  }),
});
assert.deepEqual(JSON.parse(JSON.stringify(rowsForImages[0][0].imageRef)), {
  sheet: 'Kobe spot',
  row: 1,
  column: 1,
});
assert.equal(rowsForImages[1][0].imageUrl, 'https://example.com/kobe.png');
const trimmed = gas.trimEmptyEdges_([[{ text: '', url: '', imageRef: { sheet: 'Kobe spot', row: 1, column: 1 } }, { text: '', url: '' }]]);
assert.equal(trimmed.length, 1);
assert.equal(trimmed[0].length, 1);

// 7. getTripImage validation
assert.throws(() => gas.getTripImage('schedule', 1, 1), /不支援的圖片工作表/);
assert.throws(() => gas.getTripImage('food', 1, 1), /不支援的圖片工作表/);
assert.throws(() => gas.getTripImage('hotel', 1, 1), /不支援的圖片工作表/);
assert.throws(() => gas.getTripImage('Okayama spot', 1, 2), /無效的圖片欄位/);
assert.throws(() => gas.getTripImage('Okayama spot', 99, 1), /找不到圖片儲存格/);
const badMimeGas = createOkayamaContext();
badMimeGas.UrlFetchApp.fetch = () => ({
  getResponseCode: () => 200,
  getBlob: () => ({ getContentType: () => 'text/html', getBytes: () => [1, 2, 3] }),
});
assert.throws(() => badMimeGas.getTripImage('Okayama spot', 1, 1), /未回傳可顯示的圖片/);

// 8. SpotGallery.html markup & blob: iframe history safety
const galleryCtx = vm.createContext({
  console,
  Date,
  Math,
  Map,
  window: {
    location: { href: 'blob:null/test' },
    history: {
      state: null,
      pushState() { throw new Error('SecurityError'); },
      replaceState() { throw new Error('SecurityError'); },
    },
    addEventListener() {},
  },
});
galleryCtx.window.window = galleryCtx.window;
vm.runInContext(stripScriptTags(readTrip('TripRenderer.html')), galleryCtx);
vm.runInContext(stripScriptTags(readTrip('SpotGallery.html')), galleryCtx);

const markupWithUrlAndRef = galleryCtx.spotGalleryMarkup({
  rows: [
    [{ imageUrl: 'https://example.com/a.png', imageAlt: '岡山城', imageRef: { sheet: 'Okayama spot', row: 1, column: 1 } }],
    [{ imageUrl: '', imageAlt: '', imageRef: { sheet: 'Okayama spot', row: 2, column: 1 } }],
  ],
}, 0, 'Okayama');
assert.ok(markupWithUrlAndRef.includes('referrerpolicy="no-referrer"'));
assert.ok(markupWithUrlAndRef.includes('data-image-sheet="Okayama spot" data-image-row="1" data-image-column="1"'));
assert.ok(markupWithUrlAndRef.includes('data-image-sheet="Okayama spot" data-image-row="2" data-image-column="1"'));

const history = galleryCtx.getSpotImageHistory();
assert.doesNotThrow(() => {
  history.push();
  history.release();
});

console.log('All Okayama-2026 AppBridge tests passed!');
