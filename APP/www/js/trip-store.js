const TripShelfStore = (() => {
  const STORAGE_KEY = 'gua-shell-store-v1';

  function readState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { trips: [], activeTripId: '' };
      const parsed = JSON.parse(raw);
      return {
        trips: Array.isArray(parsed.trips) ? parsed.trips : [],
        activeTripId: typeof parsed.activeTripId === 'string' ? parsed.activeTripId : '',
      };
    } catch (_err) {
      return { trips: [], activeTripId: '' };
    }
  }

  function writeState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('無法儲存旅程書櫃資料：', error);
    }
  }

  function normalizeTripUrl(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    try {
      const parsed = new URL(text);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
      return parsed.toString();
    } catch (_err) {
      return '';
    }
  }

  function makeTripId(type, keyOrUrl) {
    if (type === 'demo') return `demo:${keyOrUrl}`;
    const clean = String(keyOrUrl || '').trim();
    let hash = 0;
    for (let i = 0; i < clean.length; i += 1) {
      hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
    }
    return `${type}:${(hash >>> 0).toString(36)}`;
  }

  function getTrips() {
    return readState().trips;
  }

  function getTrip(tripId) {
    return readState().trips.find((trip) => trip.id === tripId) || null;
  }

  function getActiveTrip() {
    const state = readState();
    return state.trips.find((trip) => trip.id === state.activeTripId) || state.trips[0] || null;
  }

  function setActiveTripId(tripId) {
    const state = readState();
    state.activeTripId = tripId || '';
    writeState(state);
  }

  function upsertTrip(trip) {
    const state = readState();
    const id = trip.id || makeTripId(trip.type || 'gas-bundle', trip.demoKey || trip.url);
    const index = state.trips.findIndex((item) => item.id === id || (trip.url && item.url === trip.url && item.type === trip.type));
    const entry = {
      id,
      name: String(trip.name || '').trim() || '未命名旅程',
      type: trip.type || 'gas-bundle',
      url: trip.url || '',
      token: trip.token || '',
      demoKey: trip.demoKey || '',
      updatedAt: trip.updatedAt || '',
      lastOpenedAt: Date.now(),
    };
    if (index >= 0) {
      state.trips[index] = { ...state.trips[index], ...entry, id: state.trips[index].id };
    } else {
      state.trips.unshift(entry);
    }
    writeState(state);
    return index >= 0 ? state.trips[index] : entry;
  }

  function removeTrip(tripId) {
    const state = readState();
    state.trips = state.trips.filter((trip) => trip.id !== tripId);
    if (state.activeTripId === tripId) {
      state.activeTripId = state.trips[0]?.id || '';
    }
    writeState(state);
    return state;
  }

  return {
    normalizeTripUrl,
    makeTripId,
    getTrips,
    getTrip,
    getActiveTrip,
    setActiveTripId,
    upsertTrip,
    removeTrip,
  };
})();
