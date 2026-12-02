const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const script = (name) => read(name).replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');
const context = vm.createContext({ console, URL, URLSearchParams, window: {} });
vm.runInContext(read('Code.gs'), context);
vm.runInContext(script('TripRenderer.html'), context);
vm.runInContext(script('SpotGallery.html'), context);
vm.runInContext(script('ScheduleRenderer.html'), context);
vm.runInContext(script('SpotRenderer.html'), context);
vm.runInContext(script('Maps.html'), context);
const run = (code) => vm.runInContext(code, context);
const plain = (value) => JSON.parse(JSON.stringify(value));

// Batch reads: notes and merge anchors survive; traffic images are in B, not A.
const scheduleConfig = { rowCount: 4, columnCount: 2, readNotes: true, expandMergedCells: true };
const grid = { data: [{ rowData: [
  { values: [{}, { formattedValue: '馬籠宿', note: 'traffic 1' }] },
  ] }], merges: [{ startRowIndex: 0, endRowIndex: 2, startColumnIndex: 1, endColumnIndex: 2 }] };
const schedule = context.gridRows_(grid, scheduleConfig);
assert.equal(schedule[0][1].note, 'traffic 1');
assert.equal(schedule[1][1].note, 'traffic 1');
const scheduleChip = { chipRuns: [{ chip: { richLinkProperties: { uri: 'https://maps.app.goo.gl/schedule-stop' } } }] };
const scheduleMapCells = context.gridRows_({
  data: [{ startColumn: 7, rowData: [{ values: [scheduleChip] }] }],
  merges: [{ startRowIndex: 0, endRowIndex: 1, startColumnIndex: 7, endColumnIndex: 9 }]
}, { rowCount: 1, columnCount: 9, mapColumnCount: 9, expandMergedCells: true });
assert.equal(scheduleMapCells[0][8].mapUrl, 'https://maps.app.goo.gl/schedule-stop');
const traffic = context.gridRows_({ data: [{ rowData: [{ values: [
  { formattedValue: '中津川站 → 馬籠宿' },
  { userEnteredValue: { formulaValue: '=IMAGE("https://example.com/bus.png")' } },
  { formattedValue: '官網與備註', textFormatRuns: [
    { startIndex: 0, format: { link: { uri: 'https://example.com/official' } } },
    { startIndex: 2, format: {} },
  ] },
] }] }] }, { rowCount: 1, columnCount: 3, imageColumn: 1, readLinks: true });
assert.equal(traffic[0][0].text, '中津川站 → 馬籠宿');

// One broken native image must not discard other rows, and must remain retryable.
const recoverable = [[{ text: '' }], [{ text: '' }]];
context.applyColumnImages_(recoverable, { getName: () => 'Nagoya spot', getRange: () => ({ getValues: () => [
  [{ getContentUrl: () => { throw Error('expired'); } }],
  [{ getContentUrl: () => 'https://example.com/good.png', getAltTextDescription: () => '', getAltTextTitle: () => '' }],
] }) }, 0);
assert.deepEqual(plain(recoverable[0][0].imageRef), { sheet: 'Nagoya spot', row: 1, column: 1 });
assert.equal(recoverable[1][0].imageUrl, 'https://example.com/good.png');

// Recovery resolves the permitted cell again; it never fetches a client-supplied URL.
context.SpreadsheetApp = {};
context.SpreadsheetApp.openById = () => ({ getSheetByName: () => ({ getLastRow: () => 2, getLastColumn: () => 3,
  getRange: (row, column) => { assert.equal(row, 1); assert.equal(column, 2);
    return { getValue: () => ({ getContentUrl: () => 'https://example.com/fresh-signed-image' }) }; },
}) });
context.UrlFetchApp = { fetch: (url) => {
  assert.equal(url, 'https://example.com/fresh-signed-image');
  return { getResponseCode: () => 200, getBlob: () => ({ getContentType: () => 'image/png', getBytes: () => [1, 2, 3] }) };
} };
context.Utilities = { base64Encode: () => 'AQID' };
assert.equal(context.getTripImage('traffic', 1).dataUrl, 'data:image/png;base64,AQID');
assert.throws(() => context.getTripImage('settings', 1));
assert.throws(() => context.getTripImage('traffic', 0));
assert.throws(() => context.getTripImage('traffic', 3));
context.UrlFetchApp.fetch = () => ({ getResponseCode: () => 200,
  getBlob: () => ({ getContentType: () => 'text/html' }) });
assert.throws(() => context.getTripImage('traffic', 1), /未回傳/);
assert.equal(traffic[0][1].imageUrl, 'https://example.com/bus.png');
assert.deepEqual(plain(traffic[0][2].runs), [
  { text: '官網', url: 'https://example.com/official' }, { text: '與備註', url: '' },
]);

// Compatibility path: merged notes, IMAGE formulas, multiple rich links, native B images.
const rich = (text, url = '') => ({ getLinkUrl: () => url, getText: () => text,
  getRuns: () => [{ getText: () => text, getLinkUrl: () => url }] });
const range = {
  getDisplayValues: () => [['', '馬籠宿'], ['', '']],
  getRichTextValues: () => [[rich(''), rich('馬籠宿')], [rich(''), rich('')]],
  getFormulas: () => [['', ''], ['', '']], getNotes: () => [['', 'traffic 1'], ['', '']],
  getRow: () => 1, getColumn: () => 1,
  getMergedRanges: () => [{ getRow: () => 1, getColumn: () => 2,
    getLastRow: () => 2, getLastColumn: () => 2 }],
};
const sheet = { getRange: () => range };
const fallback = context.readRichRange_({}, { range: 'A1:B2', readNotes: true, expandMergedCells: true }, sheet);
assert.equal(fallback[1][1].note, 'traffic 1');
context.SpreadsheetApp = { ValueType: { IMAGE: 'IMAGE' } };
context.applyColumnImages_(traffic, { getName: () => 'traffic', getRange: (row, column) => {
  assert.equal(column, 2);
  return { getValues: () => [[{ valueType: 'IMAGE', getContentUrl: () => 'https://example.com/native.png',
    getAltTextDescription: () => '巴士時刻表', getAltTextTitle: () => '' }]] };
} }, 1);
assert.equal(traffic[0][1].imageUrl, 'https://example.com/native.png');
assert.equal(traffic[0][0].text, '中津川站 → 馬籠宿');

// Missing optional traffic sheet and failed reads don't break the itinerary.
context.SpreadsheetApp.openById = () => ({ getSheets: () => [] });
assert.deepEqual(plain(context.readTrafficData_()), { traffic: [] });
context.SpreadsheetApp.openById = () => { throw Error('offline'); };
assert.equal(context.readTrafficData_().traffic.length, 0);

// Matching by name OR physical row; unrelated notes, duplicate references and unsafe content.
context.trafficFixture = traffic;
assert.match(run("trafficNoteMarkup('traffic 1', trafficFixture)"), /中津川站 → 馬籠宿/);
assert.match(run("trafficNoteMarkup('中津川站 → 馬籠宿', trafficFixture)"), /schedule-traffic/);
assert.equal(run("trafficNoteMarkup('其他備忘', trafficFixture)"), '');
assert.equal(run("trafficNoteMarkup('traffic 999', trafficFixture)"), '');
assert.equal((run("trafficNoteMarkup('traffic 1\\ntraffic 1', trafficFixture)").match(/<details/g) || []).length, 1);
const markup = run("trafficNoteMarkup('traffic 1', trafficFixture)");
assert.match(markup, /https:\/\/example.com\/official/);
assert.match(markup, /與備註/);
assert.match(markup, /aria-haspopup="dialog"/);
assert.ok(!markup.includes('<details class="traffic-notes" open'));
assert.equal(run("trafficTextMarkup('<img onerror=alert(1)>', 'javascript:alert(1)')"), '&lt;img onerror=alert(1)&gt;');
assert.equal((run("trafficTextMarkup('https://one.test https://two.test', '')").match(/<a /g) || []).length, 2);

// Notebook precedes its annotated destination and never becomes a map stop.
context.rowsFixture = [
  [{ text: '' }, { text: '2027/02/13(六)' }],
  [{ text: '' }, { text: '中津川・馬籠宿' }],
  [{ text: '09:00' }, { text: '中津川站' }],
  [{ text: '10:30' }, { text: '馬籠宿', note: 'traffic 1' }],
  [{ text: '17:45' }, { text: '山邊之宿' }],
];
const day = run('scheduleCard(rowsFixture, 1, 3, 8, trafficFixture)');
assert.ok(day.indexOf('schedule-traffic') < day.indexOf('>馬籠宿</div>'));
assert.equal((day.match(/class="event"/g) || []).length, 2);
assert.ok(!run('scheduleCard(rowsFixture, 1, 3, 8)').includes('schedule-traffic'));

// The final filled entry supplies lodging, including across merged day columns.
context.lodgingSchedule = context.gridRows_({
  data: [{ rowData: [
    { values: ['', '2026/12/24(四)', '2026/12/25(五)', '2026/12/26(六)', '2026/12/27(日)'].map(formattedValue => ({ formattedValue })) },
    { values: ['', '名古屋', '名古屋', '高山', '機場'].map(formattedValue => ({ formattedValue })) },
    { values: ['18:00', '住宿：舊安排', '散步', '登山', '機場'].map(formattedValue => ({ formattedValue })) },
    { values: ['21:30', '山邊之宿', '', '雲間小屋', '22:15 landing'].map(formattedValue => ({ formattedValue })) },
    { values: [{ formattedValue: '23:00' }] }
  ] }],
  merges: [{ startRowIndex: 3, endRowIndex: 4, startColumnIndex: 1, endColumnIndex: 3 }]
}, { rowCount: 5, columnCount: 5, expandMergedCells: true });
for (const column of [1, 2, 3]) {
  const lodgingDay = run(`scheduleCard(lodgingSchedule, ${column}, ${column}, 4)`);
  assert.match(lodgingDay, /class="event accommodation-event"[\s\S]*?21:30[\s\S]*?(?:山邊之宿|雲間小屋)/);
}
const returnDay = run('scheduleCard(lodgingSchedule, 4, 4, 4)');
assert.doesNotMatch(returnDay, /accommodation-event/);
assert.match(returnDay, /22:15[\s\S]*landing/);
assert.doesNotMatch(run('scheduleCard(lodgingSchedule, 1, 1, 4)'), /class="day-origin"/);
assert.match(run('scheduleCard(lodgingSchedule, 3, 3, 4)'), /class="day-origin-name">山邊之宿<\/div>[\s\S]*?class="event"/);
assert.match(returnDay, /class="day-origin-name">雲間小屋<\/div>/);
assert.doesNotMatch(run('scheduleCard(lodgingSchedule, 5, 5, 5)'), /class="day-origin"/);

// Every column after A is ordered information, including images beyond C.
const native = { getContentUrl: () => 'https://example.com/photo-f.png',
  getAltTextDescription: () => '第 F 欄圖片', getAltTextTitle: () => '' };
const infoValues = [
  { formattedValue: '路線名稱' }, { formattedValue: '先看說明' },
  { userEnteredValue: { formulaValue: '=IMAGE("https://example.com/photo-c.png")' } },
  { formattedValue: '官網', hyperlink: 'https://example.com/bus' }, {}, {},
];
const infoConfig = { sheetName: 'traffic', range: 'A1:F1', rowCount: 1, columnCount: 6, imageStartColumn: 1, readLinks: true };
const infoRange = { getA1Notation: () => 'A1:F1', getNumRows: () => 1, getNumColumns: () => 6,
  getDisplayValues: () => [['路線名稱', '先看說明', '', '官網', '', '']],
  getFormulas: () => [['', '', '=IMAGE("https://example.com/photo-c.png")', '', '', '']],
  getRichTextValues: () => [[rich('路線名稱'), rich('先看說明'), rich(''), rich('官網', 'https://example.com/bus'), rich(''), rich('')]],
  getRow: () => 1, getColumn: () => 1,
};
const infoSheet = { getName: () => 'traffic', getLastRow: () => 1, getLastColumn: () => 6,
  getDataRange: () => infoRange,
  getRange: (...args) => {
    if (typeof args[0] === 'string') return infoRange;
    assert.deepEqual(args, [1, 2, 1, 5]);
    return { getValues: () => [['先看說明', '', '官網', '', native]] };
  },
};
context.SpreadsheetApp.openById = () => ({ getSheets: () => [infoSheet] });
context.Sheets = { Spreadsheets: { get: (id, options) => {
  assert.equal(options.ranges[0], "'traffic'!A1:F1");
  return { sheets: [{ properties: { title: 'traffic' }, data: [{ rowData: [{ values: infoValues }] }] }] };
} } };
const batchInfo = context.readTrafficData_().traffic;
const compatibleInfo = context.readRichRange_({}, infoConfig, infoSheet);
for (const result of [batchInfo, compatibleInfo]) {
  assert.equal(result[0][2].imageUrl, 'https://example.com/photo-c.png');
  assert.equal(result[0][5].imageRef.column, 6);
  context.infoFixture = result;
  const infoMarkup = run("trafficNoteMarkup('路線名稱', infoFixture)");
  assert.equal((infoMarkup.match(/class="traffic-image"/g) || []).length, 2);
  assert.ok(infoMarkup.indexOf('先看說明') < infoMarkup.indexOf('photo-c.png'));
  assert.ok(infoMarkup.indexOf('photo-c.png') < infoMarkup.indexOf('>官網</a>'));
  assert.ok(infoMarkup.indexOf('>官網</a>') < infoMarkup.indexOf('photo-f.png'));
  assert.match(infoMarkup, /data-image-column="6"/);
}
// Recovery must use the requested later column and still forbid the name column.
context.SpreadsheetApp.openById = () => ({ getSheetByName: () => ({ getLastRow: () => 1, getLastColumn: () => 6,
  getRange: (row, column) => { assert.equal(column, 6); return { getValue: () => native }; },
}) });
context.UrlFetchApp.fetch = () => ({ getResponseCode: () => 200,
  getBlob: () => ({ getContentType: () => 'image/png', getBytes: () => [1] }) });
assert.match(context.getTripImage('traffic', 1, 6).dataUrl, /^data:image\/png/);
assert.throws(() => context.getTripImage('traffic', 1, 1));
assert.throws(() => context.getTripImage('traffic', 1, 7));
assert.throws(() => context.getTripImage('Nagoya spot', 1, 2));

// Check the actual Sheets API field mask is balanced and selectively includes notes.
context.Sheets = { Spreadsheets: { get: (id, options) => {
  let depth = 0;
  for (const char of options.fields) { if (char === '(') depth++; if (char === ')') depth--; assert.ok(depth >= 0); }
  assert.equal(depth, 0);
  assert.ok(options.fields.includes(',note'));
  return { sheets: [{ properties: { title: 'schedule' }, data: [] }] };
} } };
run('readGridRanges_([SOURCE_RANGES.schedule])');
// A name-only smart chip is a spot and keeps its map location.
context.chipRow = [{ text: '智慧方塊景點', mapUrl: 'https://www.google.com/maps?q=Place' }];
const chipGroup = plain(run("parseSpotGroups([chipRow], '名古屋')"))[0];
assert.equal(chipGroup.items[0].chipUrl, context.chipRow[0].mapUrl);
assert.match(run("spotGroupMarkup(parseSpotGroups([chipRow], '名古屋')[0], '名古屋')"), /class="spot-name"[^>]+data-map-url=/);
assert.equal(run("buildTripLocationIndex({spotSheets: [{name: '名古屋', rows: [chipRow]}]}).get('智慧方塊景點').endpoint.value"), 'Place');
context.spotLocationPriority = {
  spotSheets: [{ rows: [[
    { text: '景點名稱甲', mapUrl: 'https://maps.app.goo.gl/spot-chip' },
    { url: 'https://www.google.com/maps/search/?api=1&query=OtherLink' }
  ]] }],
  food: [[
    { text: '景點名稱甲' },
    { url: 'https://www.google.com/maps/search/?api=1&query=WrongCategory' }
  ]]
};
assert.equal(run("buildTripLocationIndex(spotLocationPriority).get('景點名稱甲').url"), 'https://maps.app.goo.gl/spot-chip');
assert.equal(run("routeUrl({ name: '無地圖景點' }, { name: '下一站', location: { endpoint: { value: 'Place' } } })"), null);
const departure = 'https://www.google.com/maps/search/?api=1&query=Hotel';
context.rowsFixture[2][1].mapUrl = departure;
assert.match(run('scheduleCard(rowsFixture, 1, 1, 8, trafficFixture)'), /data-map-url="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Hotel"/);
{
  const shortUrl = 'https://maps.app.goo.gl/schedule-origin';
  const attributes = new Map();
  const handlers = new Map();
  const link = {
    classList: { contains: () => false },
    querySelector: () => ({ textContent: '地圖導引' }),
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: name => attributes.get(name),
    hasAttribute: name => attributes.has(name),
    removeAttribute: name => attributes.delete(name),
    addEventListener: (name, handler) => handlers.set(name, handler),
  };
  context.scheduleRouteLink = link;
  context.scheduleRouteOrigin = { name: '出發站', location: { url: shortUrl, endpoint: null } };
  context.window.open = () => null;
  context.google = { script: { run: {
    withSuccessHandler(callback) { this.success = callback; return this; },
    withFailureHandler() { return this; },
    resolveMapLocations(urls) {
      assert.deepEqual(plain(urls), [shortUrl]);
      this.success([{ originalUrl: shortUrl, url: departure }]);
    }
  } } };
  run("setRouteLink(scheduleRouteLink, scheduleRouteOrigin, { name: '抵達站', location: { endpoint: { value: 'Next' } } })");
  handlers.get('click')({ preventDefault() {} });
  assert.equal(new URL(link.href).searchParams.get('origin'), 'Hotel');
  delete context.scheduleRouteLink;
  delete context.scheduleRouteOrigin;
  delete context.window.open;
  delete context.google;
}
assert.equal(run("scheduleAccommodationName(' 住宿：Nagoya Hotel ')"), 'Nagoya Hotel');
assert.equal(run("scheduleAccommodationName('check-in   Nagoya Hotel')"), 'Nagoya Hotel');

// Cache failures must leave the resolver's redirect result usable.
const original = 'https://maps.app.goo.gl/fixture';
const expanded = 'https://www.google.com/maps?q=Place';
context.UrlFetchApp.fetch = () => ({
  getResponseCode: () => 302,
  getAllHeaders: () => ({ Location: expanded })
});
for (const cache of [null, {
  get() { throw Error('fixture read error'); },
  put() { throw Error('fixture write error'); }
}]) {
  context.CacheService = { getScriptCache() {
    if (!cache) throw Error('fixture cache unavailable');
    return cache;
  } };
  assert.deepEqual(plain(context.resolveMapLocations([original])), [{ originalUrl: original, url: expanded }]);
}

const longUrl = original + '?extra=' + 'x'.repeat(250);
let cacheCalls = 0;
context.CacheService = { getScriptCache: () => ({
  get() { cacheCalls += 1; },
  put() { cacheCalls += 1; }
}) };
assert.equal(context.resolveMapLocations([longUrl])[0].url, expanded);
assert.equal(cacheCalls, 0);
assert.equal(typeof context.testRead, 'undefined');
assert.equal(typeof context.testReadPerformance, 'undefined');

// Dynamic schedule column detection and trailing side-notes support (4, 8, and 12 days).
{
  const ids = new Map(['trip-dates', 'schedule-grid', 'schedule-notes'].map((id) => [id, { textContent: '', innerHTML: '' }]));
  context.document = {
    getElementById: (id) => ids.get(id),
    querySelectorAll: () => [],
  };
  for (const days of [4, 8, 12]) {
    const header = [{ text: '時間' }];
    const places = [{ text: '地點' }];
    const morning = [{ text: '09:00' }];
    for (let d = 1; d <= days; d += 1) {
      header.push({ text: `2026/05/${String(d).padStart(2, '0')}(五)` });
      places.push({ text: `城市${d}` });
      morning.push({ text: d === days ? '18:00 返程航班' : `行程${d}` });
    }
    header.push({ text: '' });
    places.push({ text: '自由備忘' });
    morning.push({ text: '備選景點' });
    context.dynamicRowsFixture = [header, places, morning];
    run('renderSchedule(dynamicRowsFixture, [])');
    const grid = ids.get('schedule-grid').innerHTML;
    assert.equal((grid.match(/class="day-card"/g) || []).length, days);
    assert.ok(grid.includes(`DAY ${String(days).padStart(2, '0')}`));
    assert.match(grid, /回程/);
    assert.match(ids.get('schedule-notes').innerHTML, /自由備忘[\s\S]*備選景點/);
  }
  delete context.dynamicRowsFixture;
  delete context.document;
}

for (const name of fs.readdirSync(root).filter((name) => name.endsWith('.html'))) {
  for (const match of read(name).matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1], { filename: name });
}
console.log('Traffic data, fallback, merged notes, rendering, link safety and syntax checks passed.');
