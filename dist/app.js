(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const EVENTS_URL = './data/events.json';
  const DEFAULT_CENTER = { lat: 35.6812, lng: 139.7671, label: '東京駅' };
  const DEFAULT_RADIUS_KM = 10;
  const MAX_RADIUS_KM = 100;
  const GEOCODE_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
  const PREFS_KEY = 'deai-radar.prefs.v1';
  const DOW = ['日', '月', '火', '水', '木', '金', '土'];

  const licenseApi = window.hisatorLicense || null;

  const dom = {
    placeForm: document.getElementById('place-form'),
    placeInput: document.getElementById('place-input'),
    locateBtn: document.getElementById('locate-btn'),
    centerLabel: document.getElementById('center-label'),
    radiusRange: document.getElementById('radius-range'),
    radiusOut: document.getElementById('radius-out'),
    radiusPresets: document.getElementById('radius-presets'),
    categoryChips: document.getElementById('category-chips'),
    dateFilter: document.getElementById('date-filter'),
    sortSelect: document.getElementById('sort-select'),
    resultCount: document.getElementById('result-count'),
    shareBtn: document.getElementById('share-btn'),
    eventList: document.getElementById('event-list'),
    sampleNote: document.getElementById('sample-note'),
    toast: document.getElementById('toast'),
    dialogLicense: document.getElementById('dialog-license'),
    licenseBody: document.getElementById('license-body'),
    dialogAdPopup: document.getElementById('dialog-ad-popup'),
    headerAdBtns: document.querySelectorAll('[data-open-ad]'),
    licenseOpeners: document.querySelectorAll('[data-open-license]'),
    adPopupLicenseBtn: document.getElementById('ad-popup-license-btn'),
    adPopupDismissBtn: document.getElementById('ad-popup-dismiss-btn'),
  };

  const state = {
    center: Object.assign({}, DEFAULT_CENTER),
    radiusKm: DEFAULT_RADIUS_KM,
    category: 'all',
    dateFilter: 'all',
    sort: 'distance',
    selectedId: null,
    events: [],
    isSample: false,
  };

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------
  function safeGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      // storage unavailable: preferences just aren't remembered
    }
  }

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  // Great-circle distance in km (haversine)
  function distanceKm(a, b) {
    const R = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h =
      Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function formatDistance(km) {
    if (km < 1) return Math.max(10, Math.round((km * 1000) / 10) * 10) + 'm';
    if (km < 10) return km.toFixed(1) + 'km';
    return Math.round(km) + 'km';
  }

  function formatYen(n) {
    return '¥' + Number(n).toLocaleString('ja-JP');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function clampRadius(r) {
    const n = Math.round(Number(r));
    if (!Number.isFinite(n)) return DEFAULT_RADIUS_KM;
    return Math.min(MAX_RADIUS_KM, Math.max(1, n));
  }

  function isValidLatLng(lat, lng) {
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  }

  let toastTimer = null;
  function showToast(text) {
    dom.toast.textContent = text;
    dom.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      dom.toast.hidden = true;
    }, 2600);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  // ---------------------------------------------------------------------------
  // Map
  // ---------------------------------------------------------------------------
  let map = null;
  let radiusCircle = null;
  let centerMarker = null;
  let markerLayer = null;
  const markersById = new Map();

  function initMap() {
    if (typeof window.L === 'undefined') {
      document.getElementById('map').textContent = '地図を読み込めませんでした。通信環境を確認して再読み込みしてください。';
      return;
    }
    map = L.map('map', { zoomControl: true, attributionControl: true }).setView(
      [state.center.lat, state.center.lng],
      12
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);

    radiusCircle = L.circle([state.center.lat, state.center.lng], {
      radius: state.radiusKm * 1000,
      color: '#F7637F',
      weight: 2,
      fillColor: '#FF7A93',
      fillOpacity: 0.08,
      interactive: false,
    }).addTo(map);

    centerMarker = L.marker([state.center.lat, state.center.lng], {
      icon: L.divIcon({ className: '', html: '<div class="center-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      keyboard: false,
      zIndexOffset: 1000,
      title: '検索の中心',
    }).addTo(map);

    markerLayer = L.layerGroup().addTo(map);

    // Keep the map in sync with its box (mobile/desktop layout switch, URL bar collapse)
    if (typeof ResizeObserver === 'function') {
      let resizeTimer = null;
      new ResizeObserver(function () {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(function () {
          map.invalidateSize({ pan: false });
        }, 120);
      }).observe(document.getElementById('map'));
    }

    map.on('click', function (e) {
      setCenter(e.latlng.lat, e.latlng.lng, '地図で選んだ地点', { fit: true });
    });
  }

  function pinIcon(label, selected) {
    return L.divIcon({
      className: '',
      html: '<div class="pin' + (selected ? ' is-selected' : '') + '"><span>' + label + '</span></div>',
      iconSize: [30, 30],
      iconAnchor: [15, 30],
      popupAnchor: [0, -28],
    });
  }

  function fitToRadius() {
    if (!map || !radiusCircle) return;
    // No animation: programmatic moves land immediately (an interrupted zoom animation can
    // leave the panes offset, e.g. when the tab is in the background)
    map.fitBounds(radiusCircle.getBounds(), { padding: [16, 16], animate: false });
  }

  function syncMapCenter() {
    if (!map) return;
    const ll = [state.center.lat, state.center.lng];
    radiusCircle.setLatLng(ll);
    radiusCircle.setRadius(state.radiusKm * 1000);
    centerMarker.setLatLng(ll);
  }

  function renderMarkers(list) {
    if (!map) return;
    markerLayer.clearLayers();
    markersById.clear();
    list.forEach(function (item, i) {
      const ev = item.event;
      const marker = L.marker([ev.lat, ev.lng], {
        icon: pinIcon(String(i + 1), ev.id === state.selectedId),
        title: ev.title,
        zIndexOffset: ev.id === state.selectedId ? 500 : 0,
      });
      const popup = el('div');
      popup.appendChild(el('span', 'popup-title', ev.title));
      popup.appendChild(
        document.createTextNode(formatEventDate(ev) + '｜' + ev.venue + '（' + formatDistance(item.distance) + '）')
      );
      marker.bindPopup(popup);
      marker.on('click', function () {
        selectEvent(ev.id, { scrollList: true, panMap: false, keepOpen: true });
      });
      marker.addTo(markerLayer);
      markersById.set(ev.id, { marker: marker, index: i });
    });
  }

  // ---------------------------------------------------------------------------
  // Events data & filtering
  // ---------------------------------------------------------------------------
  function normalizeEvent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    const start = new Date(raw.start);
    if (!isValidLatLng(lat, lng) || Number.isNaN(start.getTime()) || !raw.title) return null;
    const end = raw.end ? new Date(raw.end) : new Date(start.getTime() + 2 * 3600 * 1000);
    return {
      id: String(raw.id || raw.title + raw.start),
      title: String(raw.title),
      category: String(raw.category || 'その他'),
      start: start,
      end: Number.isNaN(end.getTime()) ? start : end,
      area: String(raw.area || ''),
      venue: String(raw.venue || ''),
      lat: lat,
      lng: lng,
      ageMin: Number.isFinite(raw.ageMin) ? raw.ageMin : null,
      ageMax: Number.isFinite(raw.ageMax) ? raw.ageMax : null,
      priceMale: Number.isFinite(raw.priceMale) ? raw.priceMale : null,
      priceFemale: Number.isFinite(raw.priceFemale) ? raw.priceFemale : null,
      capacity: Number.isFinite(raw.capacity) ? raw.capacity : null,
      description: String(raw.description || ''),
      url: /^https?:\/\//.test(raw.url || '') ? raw.url : '',
    };
  }

  async function loadEvents() {
    try {
      const res = await fetch(EVENTS_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.events;
      state.isSample = Boolean(data && data.sample);
      state.events = (Array.isArray(list) ? list : []).map(normalizeEvent).filter(Boolean);
    } catch (_) {
      state.events = [];
      dom.resultCount.textContent = 'イベントを読み込めませんでした';
      return false;
    }
    return true;
  }

  function matchesDate(ev, now) {
    switch (state.dateFilter) {
      case 'week':
        return ev.start - now <= 7 * 86400000;
      case 'month':
        return ev.start - now <= 30 * 86400000;
      case 'weekend': {
        const d = ev.start.getDay();
        return d === 0 || d === 6;
      }
      default:
        return true;
    }
  }

  function computeResults() {
    const now = new Date();
    const out = [];
    for (const ev of state.events) {
      if (ev.end < now) continue; // finished
      if (state.category !== 'all' && ev.category !== state.category) continue;
      if (!matchesDate(ev, now)) continue;
      const d = distanceKm(state.center, ev);
      if (d > state.radiusKm) continue;
      out.push({ event: ev, distance: d });
    }
    out.sort(function (a, b) {
      if (state.sort === 'date') return a.event.start - b.event.start || a.distance - b.distance;
      if (state.sort === 'price') {
        const pa = a.event.priceFemale == null ? Infinity : a.event.priceFemale;
        const pb = b.event.priceFemale == null ? Infinity : b.event.priceFemale;
        return pa - pb || a.distance - b.distance;
      }
      return a.distance - b.distance || a.event.start - b.event.start;
    });
    return out;
  }

  // Nearest upcoming event outside the radius (to suggest a wider search)
  function nearestOutside() {
    const now = new Date();
    let best = null;
    for (const ev of state.events) {
      if (ev.end < now) continue;
      if (state.category !== 'all' && ev.category !== state.category) continue;
      if (!matchesDate(ev, now)) continue;
      const d = distanceKm(state.center, ev);
      if (d > state.radiusKm && (!best || d < best)) best = d;
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function formatEventDate(ev) {
    const s = ev.start;
    return (s.getMonth() + 1) + '/' + s.getDate() + '(' + DOW[s.getDay()] + ') ' + formatTime(s) + '〜' + formatTime(ev.end);
  }

  function renderCategoryChips() {
    const cats = Array.from(new Set(state.events.map((e) => e.category)));
    if (state.category !== 'all' && !cats.includes(state.category)) state.category = 'all';
    dom.categoryChips.textContent = '';
    ['all'].concat(cats).forEach(function (cat) {
      const btn = el('button', 'chip', cat === 'all' ? 'すべて' : cat);
      btn.type = 'button';
      btn.dataset.cat = cat;
      btn.setAttribute('aria-pressed', String(state.category === cat));
      dom.categoryChips.appendChild(btn);
    });
  }

  function renderRadiusUi() {
    dom.radiusRange.value = String(state.radiusKm);
    dom.radiusOut.textContent = state.radiusKm + ' km';
    dom.radiusPresets.querySelectorAll('[data-r]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.r) === state.radiusKm));
    });
  }

  function buildCard(item, index) {
    const ev = item.event;
    const li = el('li', 'event-card' + (ev.id === state.selectedId ? ' is-selected' : ''));
    li.dataset.id = ev.id;
    li.tabIndex = 0;
    li.setAttribute('aria-label', ev.title);

    const s = ev.start;
    const weekend = s.getDay() === 0 || s.getDay() === 6;
    const badge = el('div', 'date-badge' + (weekend ? ' is-weekend' : ''));
    badge.appendChild(el('span', 'date-month', (s.getMonth() + 1) + '月'));
    badge.appendChild(el('span', 'date-day', String(s.getDate())));
    badge.appendChild(el('span', 'date-dow', DOW[s.getDay()] + '曜'));
    li.appendChild(badge);

    const main = el('div', 'event-main');
    const top = el('div', 'event-meta-top');
    top.appendChild(el('span', 'distance-tag', (index + 1) + '. ' + formatDistance(item.distance)));
    top.appendChild(el('span', 'cat-tag', ev.category));
    main.appendChild(top);
    main.appendChild(el('h2', 'event-title', ev.title));

    const facts = el('ul', 'event-facts');
    function fact(k, v, cls) {
      const row = el('li');
      row.appendChild(el('span', 'k', k));
      row.appendChild(el('span', cls || '', v));
      facts.appendChild(row);
    }
    fact('日時', formatTime(s) + '〜' + formatTime(ev.end));
    fact('場所', ev.area + '｜' + ev.venue);
    if (ev.ageMin != null && ev.ageMax != null) fact('年齢', ev.ageMin + '〜' + ev.ageMax + '歳');
    if (ev.priceMale != null || ev.priceFemale != null) {
      const parts = [];
      if (ev.priceMale != null) parts.push('男性 ' + formatYen(ev.priceMale));
      if (ev.priceFemale != null) parts.push('女性 ' + formatYen(ev.priceFemale));
      fact('料金', parts.join(' / '), 'price');
    }
    if (ev.capacity != null) fact('定員', ev.capacity + '名');
    main.appendChild(facts);

    if (ev.description) main.appendChild(el('p', 'event-desc', ev.description));

    const actions = el('div', 'event-actions');
    const mapsLink = el('a', 'btn btn-secondary btn-sm', '経路を調べる ↗');
    mapsLink.href = 'https://www.google.com/maps/dir/?api=1&destination=' + ev.lat + ',' + ev.lng;
    mapsLink.target = '_blank';
    mapsLink.rel = 'noopener';
    actions.appendChild(mapsLink);
    if (ev.url) {
      const detail = el('a', 'btn btn-primary btn-sm', '詳細・申し込み ↗');
      detail.href = ev.url;
      detail.target = '_blank';
      detail.rel = 'noopener';
      actions.appendChild(detail);
    }
    main.appendChild(actions);

    li.appendChild(main);
    return li;
  }

  function render() {
    const results = computeResults();
    dom.resultCount.textContent = '';
    dom.resultCount.appendChild(document.createTextNode('半径' + state.radiusKm + 'km以内に '));
    dom.resultCount.appendChild(el('strong', '', String(results.length)));
    dom.resultCount.appendChild(document.createTextNode(' 件'));

    if (state.selectedId && !results.some((r) => r.event.id === state.selectedId)) {
      state.selectedId = null;
    }

    dom.eventList.textContent = '';
    if (results.length === 0) {
      const empty = el('li', 'empty-state');
      empty.appendChild(el('p', '', 'この範囲にはイベントが見つかりませんでした。'));
      const near = nearestOutside();
      if (near) {
        const wider = clampRadius(Math.ceil(near + 1));
        if (wider > state.radiusKm) {
          const btn = el('button', 'btn btn-secondary btn-sm', '半径を' + wider + 'kmに広げる（最寄り ' + formatDistance(near) + '）');
          btn.type = 'button';
          btn.addEventListener('click', function () {
            setRadius(wider, { fit: true });
          });
          empty.appendChild(btn);
        }
      }
      dom.eventList.appendChild(empty);
    } else {
      const frag = document.createDocumentFragment();
      results.forEach(function (item, i) {
        frag.appendChild(buildCard(item, i));
      });
      dom.eventList.appendChild(frag);
    }

    dom.sampleNote.hidden = !state.isSample;
    renderMarkers(results);
    renderRadiusUi();
    dom.categoryChips.querySelectorAll('[data-cat]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.cat === state.category));
    });
  }

  function selectEvent(id, opts) {
    state.selectedId = state.selectedId === id && !(opts && opts.keepOpen) ? null : id;
    dom.eventList.querySelectorAll('.event-card').forEach(function (card) {
      card.classList.toggle('is-selected', card.dataset.id === state.selectedId);
    });
    markersById.forEach(function (entry, evId) {
      const selected = evId === state.selectedId;
      entry.marker.setIcon(pinIcon(String(entry.index + 1), selected));
      entry.marker.setZIndexOffset(selected ? 500 : 0);
    });
    if (!state.selectedId) return;
    const entry = markersById.get(state.selectedId);
    if (entry && opts && opts.panMap && map) {
      map.panTo(entry.marker.getLatLng());
      entry.marker.openPopup();
    }
    if (opts && opts.scrollList) {
      const card = dom.eventList.querySelector('.event-card[data-id="' + CSS.escape(state.selectedId) + '"]');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------------------
  // State changes
  // ---------------------------------------------------------------------------
  function savePrefs() {
    safeSet(PREFS_KEY, JSON.stringify({ radiusKm: state.radiusKm, sort: state.sort }));
  }

  function updateUrl() {
    const params = new URLSearchParams(window.location.search);
    params.set('lat', state.center.lat.toFixed(5));
    params.set('lng', state.center.lng.toFixed(5));
    params.set('r', String(state.radiusKm));
    if (state.category !== 'all') params.set('cat', state.category);
    else params.delete('cat');
    params.delete('previewAd');
    try {
      window.history.replaceState(null, '', window.location.pathname + '?' + params.toString());
    } catch (_) {
      // ignore (e.g. file://)
    }
  }

  function setCenter(lat, lng, label, opts) {
    state.center = { lat: lat, lng: lng, label: label };
    dom.centerLabel.textContent = label;
    syncMapCenter();
    if (opts && opts.fit) fitToRadius();
    updateUrl();
    render();
  }

  function setRadius(r, opts) {
    state.radiusKm = clampRadius(r);
    syncMapCenter();
    if (opts && opts.fit) fitToRadius();
    savePrefs();
    updateUrl();
    render();
  }

  function locate(opts) {
    const silent = Boolean(opts && opts.silent);
    if (!('geolocation' in navigator)) {
      if (!silent) showToast('このブラウザは位置情報に対応していません');
      return;
    }
    dom.locateBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        dom.locateBtn.disabled = false;
        setCenter(pos.coords.latitude, pos.coords.longitude, '現在地', { fit: true });
        if (!silent) showToast('現在地を中心にしました');
      },
      function (err) {
        dom.locateBtn.disabled = false;
        if (silent) return;
        if (err && err.code === 1) {
          showToast('位置情報の利用が許可されていません。地名検索か地図タップで指定してください');
        } else {
          showToast('現在地を取得できませんでした');
        }
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
    );
  }

  async function geocode(query) {
    const url =
      GEOCODE_ENDPOINT +
      '?format=jsonv2&limit=1&countrycodes=jp&accept-language=ja&q=' +
      encodeURIComponent(query);
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return null;
    const hit = list[0];
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!isValidLatLng(lat, lng)) return null;
    return { lat: lat, lng: lng, label: hit.name || query };
  }

  // ---------------------------------------------------------------------------
  // Dialogs (ad popup + ad-free settings) — same behaviour as Trivia Lab
  // ---------------------------------------------------------------------------
  const dialogs = { license: dom.dialogLicense, ad: dom.dialogAdPopup };
  let activeDialogName = null;
  let dialogOpener = null;
  let pendingAdPopup = false;
  let currentAdIsPreview = false;
  let licenseMessage = null;

  function getLicenseStatus() {
    if (licenseApi) return licenseApi.getStatus();
    return { plan: 'free', isAdFree: false, uid: null, verifiedAt: null, reason: null };
  }

  function focusFirst(dialogEl) {
    const title = dialogEl.querySelector('.modal-title');
    if (title) title.focus({ preventScroll: true });
  }

  function openDialog(name, opener) {
    const node = dialogs[name];
    if (!node) return;
    if (activeDialogName && activeDialogName !== name) {
      closeDialog({ restoreFocus: false, suppressPendingAd: true });
    }
    activeDialogName = name;
    dialogOpener = opener || document.activeElement;
    if (name === 'license') renderLicensePanel();
    node.hidden = false;
    document.body.style.overflow = 'hidden';
    focusFirst(node);
  }

  function closeDialog(opts) {
    if (!activeDialogName) return;
    const closingName = activeDialogName;
    const restoreFocus = !opts || opts.restoreFocus !== false;
    dialogs[closingName].hidden = true;
    activeDialogName = null;
    document.body.style.overflow = '';
    const opener = dialogOpener;
    dialogOpener = null;

    if (closingName === 'ad') {
      const wasPreview = currentAdIsPreview;
      currentAdIsPreview = false;
      if (!wasPreview && licenseApi) licenseApi.recordAdDismissed();
    }
    if (closingName === 'license') licenseMessage = null;

    if (restoreFocus && opener && document.contains(opener) && opener.offsetParent !== null) {
      opener.focus({ preventScroll: true });
    }

    if (closingName !== 'ad' && pendingAdPopup && !(opts && opts.suppressPendingAd)) {
      pendingAdPopup = false;
      if (!getLicenseStatus().isAdFree) showAdPopupDialog({ preview: false });
    }
  }

  function isTyping() {
    const a = document.activeElement;
    return Boolean(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'range');
  }

  // options.preview: settings preview (doesn't count as shown)
  // options.manual: opened from the header ad button (counts as shown; opens over other dialogs)
  function showAdPopupDialog(options) {
    const preview = Boolean(options && options.preview);
    const manual = Boolean(options && options.manual);
    if (!preview && !manual && getLicenseStatus().isAdFree) return;

    // Don't interrupt typing a place name: show it once the field loses focus
    if (!preview && !manual && isTyping()) {
      pendingAdPopup = true;
      return;
    }
    if (activeDialogName && activeDialogName !== 'ad') {
      if (preview || manual) {
        closeDialog({ restoreFocus: false, suppressPendingAd: true });
      } else {
        pendingAdPopup = true;
        return;
      }
    }
    if (activeDialogName === 'ad') return;

    currentAdIsPreview = preview;
    dom.adPopupDismissBtn.textContent = preview ? '閉じる（プレビュー）' : '閉じる（次は30分後）';
    openDialog('ad', (options && options.openerEl) || document.activeElement);
    // The 30-minute schedule counts from the moment the ad is actually on screen
    if (!preview && licenseApi && typeof licenseApi.recordAdShown === 'function') {
      licenseApi.recordAdShown();
    }
  }

  function showPendingAdIfAny() {
    if (!pendingAdPopup || activeDialogName || isTyping()) return;
    pendingAdPopup = false;
    if (!getLicenseStatus().isAdFree) {
      window.setTimeout(function () {
        showAdPopupDialog({ preview: false });
      }, 0);
    }
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + formatTime(d);
  }

  function applyLicenseUi() {
    const lic = getLicenseStatus();
    dom.headerAdBtns.forEach(function (btn) {
      btn.hidden = lic.isAdFree;
    });
    const footerBtn = document.getElementById('footer-license-btn');
    if (footerBtn) {
      footerBtn.textContent = lic.isAdFree ? 'Hisator ' + lic.plan.toUpperCase() + '（広告非表示）' : '広告非表示';
    }
    if (lic.isAdFree && activeDialogName === 'ad') {
      pendingAdPopup = false;
      closeDialog({ restoreFocus: false, suppressPendingAd: true });
    }
    if (activeDialogName === 'license') renderLicensePanel();
  }

  function renderLicensePanel() {
    const body = dom.licenseBody;
    body.textContent = '';
    const lic = getLicenseStatus();

    const feedbackP = el('p', 'auth-message');
    feedbackP.hidden = true;
    function setMessage(kind, text) {
      licenseMessage = { kind: kind, text: text };
      feedbackP.className = 'auth-message ' + (kind === 'error' ? 'is-error' : 'is-success');
      feedbackP.textContent = text;
      feedbackP.hidden = false;
    }
    if (licenseMessage) setMessage(licenseMessage.kind, licenseMessage.text);

    const statusBox = el('div', 'license-status-card' + (lic.isAdFree ? ' is-pro' : ''));
    const head = el('div', 'license-status-head');
    head.appendChild(
      el(
        'span',
        'license-plan-badge',
        lic.isAdFree ? '✓ HisatorNotebook ' + lic.plan.toUpperCase() + ' で広告非表示中' : '広告あり'
      )
    );
    if (lic.uid) {
      const clearBtn = el('button', 'btn btn-danger btn-sm', '登録を解除');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        licenseMessage = null;
        if (licenseApi) licenseApi.clearUid();
      });
      head.appendChild(clearBtn);
    }
    statusBox.appendChild(head);

    let descText;
    if (lic.isAdFree) {
      descText = 'HisatorNotebook ' + lic.plan.toUpperCase() + ' の利用者 ID で広告を非表示にしています。画面中央の広告とヘッダーの広告ボタンは表示されません。';
    } else if (lic.reason === 'lapsed') {
      descText = '登録した利用者 ID が Pro 以上のプランではなくなったため、広告表示に戻りました。';
    } else if (lic.reason === 'unverified') {
      descText = 'しばらくプランを確認できていないため、広告表示に戻っています。インターネットに接続すると自動で再確認します。';
    } else {
      descText = 'HisatorNotebook の Pro 以上（Pro / Max）をご利用中の方は、利用者 ID (UID) を入力すると広告が非表示になります。';
    }
    statusBox.appendChild(el('p', 'license-status-desc', descText));

    const metaList = el('ul', 'license-meta-list');
    if (lic.uid) metaList.appendChild(el('li', '', '登録中の利用者 ID：' + lic.uid));
    if (lic.isAdFree && lic.verifiedAt) metaList.appendChild(el('li', '', '最終確認：' + formatDateTime(lic.verifiedAt)));
    if (!lic.isAdFree && licenseApi) {
      const nextAt = licenseApi.getNextAdAt();
      if (nextAt) {
        const mins = Math.max(0, Math.ceil((nextAt - Date.now()) / 60000));
        metaList.appendChild(
          el(
            'li',
            '',
            mins === 0
              ? '次回の広告：間もなく画面中央に表示されます（30分に1回）'
              : '次回の広告まで：約 ' + mins + ' 分（30分に1回、画面中央に表示）'
          )
        );
      }
    }
    if (metaList.children.length > 0) statusBox.appendChild(metaList);

    if (!lic.isAdFree && licenseApi) {
      const previewWrap = el('div');
      previewWrap.style.marginTop = '10px';
      const previewBtn = el('button', 'btn btn-secondary btn-sm', '画面中央の広告をプレビュー');
      previewBtn.type = 'button';
      previewBtn.addEventListener('click', function () {
        licenseApi.triggerAdPreview();
      });
      previewWrap.appendChild(previewBtn);
      statusBox.appendChild(previewWrap);
    }
    body.appendChild(statusBox);

    if (lic.isAdFree) {
      body.appendChild(feedbackP);
      return;
    }

    const form = el('form', 'auth-form');
    form.noValidate = true;
    const field = el('div', 'form-field');
    const label = el('label', 'form-label', 'HisatorNotebook の利用者 ID (UID)');
    label.htmlFor = 'adfree-uid-input';
    const input = el('input', 'form-input');
    input.id = 'adfree-uid-input';
    input.type = 'text';
    input.maxLength = 160;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.placeholder = '利用者 ID を貼り付け';
    if (lic.uid) input.value = lic.uid;
    field.appendChild(label);
    field.appendChild(input);
    field.appendChild(
      el('span', 'field-hint', 'HisatorNotebook の設定 →「Google アカウント」にある「利用者 ID (UID)」をコピーして貼り付けてください。')
    );

    const verifyBtn = el('button', 'btn btn-primary', '確認して広告を非表示にする');
    verifyBtn.type = 'submit';

    form.appendChild(field);
    form.appendChild(feedbackP);
    form.appendChild(verifyBtn);

    const errorText = {
      empty: '利用者 ID (UID) を入力してください。',
      format: '利用者 ID の形式が正しくありません。HisatorNotebook からコピーした ID をそのまま貼り付けてください。',
      'not-pro': 'この利用者 ID は Pro 以上のプランではありません。HisatorNotebook でプランをご確認ください。',
      'rate-limit': '確認の回数が多すぎます。1分ほど待ってから再度お試しください。',
      storage: 'ブラウザの保存領域が利用できないため、登録できません。',
      network: '確認できませんでした。インターネット接続を確認して、しばらくしてから再度お試しください。',
    };

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!licenseApi) {
        setMessage('error', errorText.network);
        return;
      }
      verifyBtn.disabled = true;
      verifyBtn.textContent = '確認中...';
      const res = await licenseApi.applyUid(input.value);
      verifyBtn.disabled = false;
      verifyBtn.textContent = '確認して広告を非表示にする';
      if (!res.ok) {
        setMessage('error', errorText[res.reason] || errorText.network);
        return;
      }
      licenseMessage = {
        kind: 'success',
        text: 'HisatorNotebook ' + res.status.plan.toUpperCase() + ' を確認しました！広告を非表示にしました。',
      };
      if (activeDialogName === 'license') renderLicensePanel();
    });
    body.appendChild(form);
  }

  // ---------------------------------------------------------------------------
  // Events binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    dom.placeForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const q = dom.placeInput.value.trim();
      if (!q) return;
      const btn = dom.placeForm.querySelector('button');
      btn.disabled = true;
      try {
        const hit = await geocode(q);
        if (!hit) {
          showToast('「' + q + '」が見つかりませんでした');
        } else {
          dom.placeInput.blur();
          setCenter(hit.lat, hit.lng, hit.label, { fit: true });
        }
      } catch (_) {
        showToast('地名検索に失敗しました。時間をおいて再度お試しください');
      } finally {
        btn.disabled = false;
      }
    });

    dom.placeInput.addEventListener('blur', function () {
      window.setTimeout(showPendingAdIfAny, 300);
    });

    dom.locateBtn.addEventListener('click', function () {
      locate({ silent: false });
    });

    let radiusFitTimer = null;
    dom.radiusRange.addEventListener('input', function () {
      setRadius(dom.radiusRange.value);
      window.clearTimeout(radiusFitTimer);
      radiusFitTimer = window.setTimeout(fitToRadius, 250);
    });

    dom.radiusPresets.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-r]');
      if (btn) setRadius(btn.dataset.r, { fit: true });
    });

    dom.categoryChips.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.dataset.cat;
      updateUrl();
      render();
    });

    dom.dateFilter.addEventListener('change', function () {
      state.dateFilter = dom.dateFilter.value;
      render();
    });

    dom.sortSelect.addEventListener('change', function () {
      state.sort = dom.sortSelect.value;
      savePrefs();
      render();
    });

    dom.eventList.addEventListener('click', function (e) {
      if (e.target.closest('a, button')) return;
      const card = e.target.closest('.event-card');
      if (card) selectEvent(card.dataset.id, { panMap: true });
    });

    dom.eventList.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('.event-card');
      if (!card || e.target !== card) return;
      e.preventDefault();
      selectEvent(card.dataset.id, { panMap: true });
    });

    dom.shareBtn.addEventListener('click', async function () {
      updateUrl();
      const url = window.location.href;
      try {
        if (navigator.share) {
          await navigator.share({ title: '出会いレーダー', text: '半径' + state.radiusKm + 'kmの出会いイベント', url: url });
          return;
        }
        await navigator.clipboard.writeText(url);
        showToast('この条件のURLをコピーしました');
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        showToast('URLをコピーできませんでした');
      }
    });

    // Dialogs
    document.querySelectorAll('[data-dialog-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeDialog();
      });
    });
    Object.keys(dialogs).forEach(function (name) {
      dialogs[name].addEventListener('click', function (e) {
        if (e.target === dialogs[name]) closeDialog();
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && activeDialogName) {
        e.preventDefault();
        closeDialog();
      }
    });

    dom.licenseOpeners.forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDialog('license', btn);
      });
    });

    dom.headerAdBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        showAdPopupDialog({ manual: true, openerEl: btn });
      });
    });

    dom.adPopupLicenseBtn.addEventListener('click', function () {
      closeDialog({ restoreFocus: false, suppressPendingAd: true });
      openDialog('license', document.getElementById('footer-license-btn'));
    });
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  function readInitialState() {
    try {
      const prefs = JSON.parse(safeGet(PREFS_KEY) || 'null');
      if (prefs) {
        if (prefs.radiusKm) state.radiusKm = clampRadius(prefs.radiusKm);
        if (['distance', 'date', 'price'].includes(prefs.sort)) state.sort = prefs.sort;
      }
    } catch (_) {
      // ignore broken prefs
    }
    const params = new URLSearchParams(window.location.search);
    const lat = parseFloat(params.get('lat'));
    const lng = parseFloat(params.get('lng'));
    const fromUrl = isValidLatLng(lat, lng);
    if (fromUrl) state.center = { lat: lat, lng: lng, label: '共有された地点' };
    if (params.get('r')) state.radiusKm = clampRadius(params.get('r'));
    if (params.get('cat')) state.category = params.get('cat');
    dom.sortSelect.value = state.sort;
    dom.centerLabel.textContent = state.center.label;
    return fromUrl;
  }

  async function init() {
    const centerFromUrl = readInitialState();
    initMap();
    syncMapCenter();
    fitToRadius();
    bindEvents();

    if (licenseApi) {
      licenseApi.setAdTriggerHandler(function (opts) {
        showAdPopupDialog(opts);
      });
      licenseApi.onChange(applyLicenseUi);
    }
    applyLicenseUi();

    renderRadiusUi();
    const ok = await loadEvents();
    if (ok) {
      renderCategoryChips();
      render();
    }

    // Use the current location automatically only when the browser already allows it
    if (!centerFromUrl && navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then(function (p) {
          if (p.state === 'granted') locate({ silent: true });
        })
        .catch(function () {});
    }
  }

  init();
})();
