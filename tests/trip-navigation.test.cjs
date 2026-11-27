const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const markup = fs.readFileSync(path.join(__dirname, '..', 'TripNavigation.html'), 'utf8');
const script = markup.match(/<script>([\s\S]*?)<\/script>/)[1];

function createFixture(embedded, initialHash) {
  const entries = [{ hash: initialHash, state: null, hostId: 0 }];
  const location = { hash: embedded ? '' : initialHash };
  const listeners = {};
  const routes = [];
  let index = 0;
  let pendingBack = [];
  let readInitial;
  let onChange;
  let installedAppHandlers = 0;
  let nextHostId = 0;
  const current = () => entries[index];
  const enter = (state, hash, hostId) => {
    entries.splice(index + 1, entries.length, { hash: hash ?? current().hash, state, hostId });
    index += 1;
    if (!embedded) location.hash = current().hash;
  };
  const history = {
    get state() { return current().state; },
    pushState(state, _title, hash) {
      assert.ok(!embedded || !hash);
      enter(state, hash, current().hostId);
    },
    back() { pendingBack.push(() => move(-1)); }
  };
  const window = { addEventListener: (name, cb) => { listeners[name] = cb; } };
  if (embedded) {
    window.google = { script: {
      url: { getLocation(cb) { readInitial = cb; } },
      history: {
        setChangeHandler(cb) { onChange = cb; installedAppHandlers += 1; },
        push(state, params, hash) {
          assert.equal(params, null);
          assert.ok(hash);
          nextHostId += 1;
          enter(null, `#${hash}`, nextHostId);
        }
      }
    } };
  }
  function move(direction) {
    const previous = current();
    const target = index + direction;
    assert.ok(target >= 0 && target < entries.length);
    index = target;
    const { hash, state, hostId } = current();
    if (embedded && previous.hostId !== hostId) onChange({ state: {}, location: { hash: hash.slice(1) } });
    else {
      if (!embedded) location.hash = hash;
      listeners.popstate();
      if (!embedded && hash !== previous.hash) listeners.hashchange();
    }
  }
  const ctx = vm.createContext({ window, location, history });
  const navigation = vm.runInContext(script + '\ntripNavigation;', ctx);
  navigation.start((key) => routes.push(key));
  return {
    navigation, routes, move, current, location,
    get depth() { return index; },
    get length() { return entries.length; },
    get backRequests() { return pendingBack.length; },
    get installedAppHandlers() { return installedAppHandlers; },
    readInitial(hash) { readInitial({ hash }); },
    finishBack() {
      const next = pendingBack.shift();
      assert.ok(next);
      next();
    }
  };
}

function imageFixture() {
  let close = null;
  let count = 0;
  return {
    get visible() { return Boolean(close); },
    get timesOpened() { return count; },
    mount(onDismiss) {
      count += 1;
      close = () => {
        close = null;
        onDismiss();
      };
      return close;
    },
    dismiss() { close(); }
  };
}

for (const embedded of [false, true]) {
  const fixture = createFixture(embedded, '#spots');
  const { navigation, routes } = fixture;
  if (embedded) fixture.readInitial('spots');
  assert.equal(fixture.installedAppHandlers, Number(embedded));
  assert.equal(navigation.route, 'spots');
  assert.equal(fixture.location.hash, embedded ? '' : '#spots');
  navigation.navigate('food');
  assert.equal(fixture.current().hash, '#food');
  assert.deepEqual(routes, ['spots', 'food']);

  const image = imageFixture();
  for (let repeat = 0; repeat < 2; repeat += 1) {
    navigation.openImage(image.mount);
    assert.equal(image.visible, true);
    assert.equal(fixture.depth, 2);
    assert.equal(fixture.length, 3);
    image.dismiss();
    assert.equal(fixture.backRequests, 1);
    fixture.finishBack();
    assert.equal(image.visible, false);
    assert.equal(fixture.depth, 1);
  }
  assert.deepEqual(routes, ['spots', 'food']);
  fixture.move(1);
  assert.equal(image.visible, true);
  assert.equal(image.timesOpened, 3);
  fixture.move(-1);
  assert.equal(image.visible, false);
  assert.equal(fixture.backRequests, 0);
  fixture.move(-1);
  assert.equal(navigation.route, 'spots');

  const first = imageFixture();
  const second = imageFixture();
  navigation.openImage(first.mount);
  first.dismiss();
  navigation.openImage(second.mount);
  assert.equal(second.visible, false);
  fixture.finishBack();
  assert.equal(second.visible, true);
  second.dismiss();
  navigation.navigate('schedule');
  fixture.finishBack();
  assert.equal(fixture.current().hash, '#schedule');
  assert.equal(navigation.route, 'schedule');
  assert.equal(second.visible, false);
}

const delayed = createFixture(true, '#trip-day-2');
delayed.navigation.navigate('food');
delayed.readInitial('trip-day-2');
assert.deepEqual(delayed.routes, ['food']);
console.log('Trip navigation passed for native and Apps Script history, including gallery Back, Forward and quick reopen.');
