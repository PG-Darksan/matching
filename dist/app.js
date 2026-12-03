(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const EVENTS_URL = './data/events.json?v=20261202-3';
  const DEFAULT_CENTER = { lat: 35.6812, lng: 139.7671, label: '東京駅' };
  const DEFAULT_RADIUS_KM = 10;
  const MAX_RADIUS_KM = 100;
  const GEOCODE_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
  const GEOCODE_TIMEOUT_MS = 10000;
  const PREFS_KEY = 'deai-radar.prefs.v1';
  const DOW = ['日', '月', '火', '水', '木', '金', '土'];
  const JST_OFFSET_MS = 9 * 3600 * 1000;

  // Footer visitor counter: each browser is counted once per day with the Abacus counting API.
  // VISITOR_COUNT_OFFSET is added to the number shown (set it to 0 to show the raw count).
  const VISITOR_API = 'https://abacus.jasoncameron.dev';
  const VISITOR_COUNTER = 'matching-hisator-notebook/visitors';
  const VISITOR_COUNT_OFFSET = 0;
  const VISITOR_DAY_KEY = 'deai-radar.visitor-day.v1';

  const PORTAL_PREF_SLUGS = Object.freeze({
    東京: 'tokyo',
    神奈川: 'kanagawa',
    埼玉: 'saitama',
    千葉: 'chiba',
    大阪: 'osaka',
    京都: 'kyoto',
    兵庫: 'hyogo',
    愛知: 'aichi',
    福岡: 'fukuoka',
    北海道: 'hokkaido',
    宮城: 'miyagi',
    広島: 'hiroshima',
    沖縄: 'okinawa',
  });

  const MACHICON_CATEGORY_PATHS = Object.freeze({
    街コン: '',
    婚活パーティー: 'categories/konkatsu/',
    趣味コン: 'interests/',
    スポーツ: 'interests/sports/',
    アウトドア: 'interests/outdoor/',
    料理: 'interests/learn/cooking/',
    謎解き: 'features/escape/',
  });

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
    footerVisitors: document.getElementById('footer-visitors'),
    footerVisitorsCount: document.getElementById('footer-visitors-count'),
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

  let centerSeq = 0;
  let radiusFitTimer = null;
  let geocodeController = null;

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

  // Format event dates in JST (+09:00) so schedules match Japan time regardless of viewer timezone
  function toJstParts(d) {
    const j = new Date(d.getTime() + JST_OFFSET_MS);
    return {
      year: j.getUTCFullYear(),
      month: j.getUTCMonth() + 1,
      day: j.getUTCDate(),
      dow: j.getUTCDay(),
      hours: j.getUTCHours(),
      minutes: j.getUTCMinutes(),
    };
  }

  function formatEventTime(d) {
    const p = toJstParts(d);
    return pad2(p.hours) + ':' + pad2(p.minutes);
  }

  function formatLocalTime(d) {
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

  function cancelPendingFit() {
    if (radiusFitTimer !== null) {
      window.clearTimeout(radiusFitTimer);
      radiusFitTimer = null;
    }
  }

  function getPrefSlug(area) {
    const pref = String(area || '').split('・')[0];
    return PORTAL_PREF_SLUGS[pref] || null;
  }

  function getApplyLinks(ev) {
    const slug = getPrefSlug(ev.area);
    if (!state.isSample) {
      return {
        primaryUrl: ev.url || '',
        primaryLabel: '詳細・申し込み ↗',
        subUrl: '',
        subLabel: '',
      };
    }
    const catPath = MACHICON_CATEGORY_PATHS[ev.category] || '';
    const primaryUrl = ev.url || (slug ? 'https://machicon.jp/areas/' + slug + '/' + catPath : 'https://machicon.jp/');
    const subUrl = slug ? 'https://party-calendar.net/area/' + slug : 'https://party-calendar.net/';
    return {
      primaryUrl: primaryUrl,
      primaryLabel: '街コンジャパンで申し込む ↗',
      subUrl: subUrl,
      subLabel: 'オミカレで探す ↗',
    };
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
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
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

  function updateMarkerSelected(entry, selected) {
    if (!entry) return;
    const iconEl = entry.marker.getElement();
    const pinEl = iconEl ? iconEl.querySelector('.pin') : null;
    if (pinEl) {
      pinEl.classList.toggle('is-selected', selected);
    } else {
      entry.marker.setIcon(pinIcon(String(entry.index + 1), selected));
    }
    entry.marker.setZIndexOffset(selected ? 500 : 0);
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
      const place = [ev.area, ev.venue].filter(Boolean).join('｜');
      popup.appendChild(
        el(
          'span',
          'popup-meta',
          formatEventDate(ev) + (place ? '｜' + place : '') + '（' + formatDistance(item.distance) + '）'
        )
      );
      const links = getApplyLinks(ev);
      if (links.primaryUrl || links.subUrl) {
        const popupActions = el('div', 'popup-actions');
        if (links.primaryUrl) {
          const applyLink = el('a', 'popup-apply-link', links.primaryLabel);
          applyLink.href = links.primaryUrl;
          applyLink.target = '_blank';
          applyLink.rel = 'noopener noreferrer';
          popupActions.appendChild(applyLink);
        }
        if (links.subUrl) {
          const subLink = el('a', 'popup-sub-link', links.subLabel);
          subLink.href = links.subUrl;
          subLink.target = '_blank';
          subLink.rel = 'noopener noreferrer';
          popupActions.appendChild(subLink);
        }
        popup.appendChild(popupActions);
      }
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
        const d = toJstParts(ev.start).dow;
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

  // Nearest upcoming event outside the radius (to suggest a wider search or moving there)
  function nearestOutside() {
    const now = new Date();
    let best = null;
    for (const ev of state.events) {
      if (ev.end < now) continue;
      if (state.category !== 'all' && ev.category !== state.category) continue;
      if (!matchesDate(ev, now)) continue;
      const d = distanceKm(state.center, ev);
      if (d > state.radiusKm && (!best || d < best.distance)) {
        best = { event: ev, distance: d };
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function formatEventDate(ev) {
    const p = toJstParts(ev.start);
    return p.month + '/' + p.day + '(' + DOW[p.dow] + ') ' + formatEventTime(ev.start) + '〜' + formatEventTime(ev.end);
  }

  function renderCategoryChips() {
    const now = new Date();
    const cats = Array.from(new Set(state.events.filter((e) => e.end >= now).map((e) => e.category)));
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
    const isSelected = ev.id === state.selectedId;
    const li = el('li', 'event-card' + (isSelected ? ' is-selected' : ''));
    li.dataset.id = ev.id;
    li.tabIndex = 0;
    li.setAttribute('aria-label', ev.title);
    li.setAttribute('aria-expanded', String(isSelected));

    const p = toJstParts(ev.start);
    const weekend = p.dow === 0 || p.dow === 6;
    const badge = el('div', 'date-badge' + (weekend ? ' is-weekend' : ''));
    badge.appendChild(el('span', 'date-month', p.month + '月'));
    badge.appendChild(el('span', 'date-day', String(p.day)));
    badge.appendChild(el('span', 'date-dow', DOW[p.dow] + '曜'));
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
    fact('日時', formatEventTime(ev.start) + '〜' + formatEventTime(ev.end));
    const placeText = [ev.area, ev.venue].filter(Boolean).join('｜');
    if (placeText) fact('場所', placeText);
    if (ev.ageMin != null && ev.ageMax != null) {
      fact('年齢', ev.ageMin + '〜' + ev.ageMax + '歳');
    } else if (ev.ageMin != null) {
      fact('年齢', ev.ageMin + '歳以上');
    } else if (ev.ageMax != null) {
      fact('年齢', '〜' + ev.ageMax + '歳');
    }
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
    const links = getApplyLinks(ev);
    if (links.primaryUrl) {
      const detail = el('a', 'btn btn-primary btn-sm', links.primaryLabel);
      detail.href = links.primaryUrl;
      detail.target = '_blank';
      detail.rel = 'noopener noreferrer';
      actions.appendChild(detail);
    }
    if (links.subUrl) {
      const sub = el('a', 'btn btn-secondary btn-sm', links.subLabel);
      sub.href = links.subUrl;
      sub.target = '_blank';
      sub.rel = 'noopener noreferrer';
      actions.appendChild(sub);
    }
    const mapsLink = el('a', 'btn btn-secondary btn-sm', '経路 ↗');
    mapsLink.href = 'https://www.google.com/maps/dir/?api=1&destination=' + ev.lat + ',' + ev.lng;
    mapsLink.target = '_blank';
    mapsLink.rel = 'noopener noreferrer';
    actions.appendChild(mapsLink);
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
      if (map) map.closePopup();
    }

    dom.eventList.textContent = '';
    if (results.length === 0) {
      const empty = el('li', 'empty-state');
      empty.appendChild(el('p', '', 'この範囲にはイベントが見つかりませんでした。'));
      const near = nearestOutside();
      const emptyActions = el('div', 'empty-state-actions');
      if (near) {
        const needed = Math.ceil(near.distance + 1);
        if (needed <= MAX_RADIUS_KM && needed > state.radiusKm) {
          const btn = el(
            'button',
            'btn btn-secondary btn-sm',
            '半径を' + needed + 'kmに広げる（最寄り ' + formatDistance(near.distance) + '）'
          );
          btn.type = 'button';
          btn.addEventListener('click', function () {
            setRadius(needed, { fit: true });
          });
          emptyActions.appendChild(btn);
        } else if (near.distance > MAX_RADIUS_KM) {
          const areaLabel = near.event.area || near.event.title;
          empty.appendChild(
            el(
              'p',
              'empty-state-sub',
              '最寄りの掲載イベントは ' + areaLabel + '（約 ' + formatDistance(near.distance) + ' 先・検索上限 ' + MAX_RADIUS_KM + 'km の外）です。'
            )
          );
          const moveBtn = el('button', 'btn btn-secondary btn-sm', areaLabel + ' を中心にする');
          moveBtn.type = 'button';
          moveBtn.addEventListener('click', function () {
            setCenter(near.event.lat, near.event.lng, areaLabel, { fit: true });
          });
          emptyActions.appendChild(moveBtn);
        }
      }
      if (state.isSample) {
        const portalLink = el('a', 'btn btn-primary btn-sm', '街コンジャパンで全国から探す ↗');
        portalLink.href = 'https://machicon.jp/';
        portalLink.target = '_blank';
        portalLink.rel = 'noopener noreferrer';
        emptyActions.appendChild(portalLink);
      }
      if (emptyActions.children.length > 0) empty.appendChild(emptyActions);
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
    cancelPendingFit();
    const prevId = state.selectedId;
    const nextId = prevId === id && !(opts && opts.keepOpen) ? null : id;
    state.selectedId = nextId;

    let selectedCard = null;
    dom.eventList.querySelectorAll('.event-card').forEach(function (card) {
      const isSelected = card.dataset.id === state.selectedId;
      card.classList.toggle('is-selected', isSelected);
      card.setAttribute('aria-expanded', String(isSelected));
      if (isSelected) selectedCard = card;
    });

    if (prevId && prevId !== nextId) {
      updateMarkerSelected(markersById.get(prevId), false);
    }
    if (nextId) {
      updateMarkerSelected(markersById.get(nextId), true);
    }

    if (!state.selectedId) {
      if (map) map.closePopup();
      return;
    }

    const entry = markersById.get(state.selectedId);
    if (entry && opts && opts.panMap && map) {
      map.panTo(entry.marker.getLatLng(), { animate: false });
      entry.marker.openPopup();
    }
    if (opts && opts.scrollList && selectedCard) {
      selectedCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
    if (state.dateFilter !== 'all') params.set('d', state.dateFilter);
    else params.delete('d');
    if (state.sort !== 'distance') params.set('sort', state.sort);
    else params.delete('sort');
    params.delete('previewAd');
    try {
      window.history.replaceState(null, '', window.location.pathname + '?' + params.toString());
    } catch (_) {
      // ignore (e.g. file://)
    }
  }

  function setCenter(lat, lng, label, opts) {
    centerSeq += 1;
    cancelPendingFit();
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
    if (opts && opts.fit) {
      cancelPendingFit();
      fitToRadius();
    }
    if (!(opts && opts.deferPersist)) {
      savePrefs();
      updateUrl();
    }
    render();
  }

  function locate(opts) {
    const silent = Boolean(opts && opts.silent);
    if (!('geolocation' in navigator)) {
      if (!silent) showToast('このブラウザは位置情報に対応していません');
      return;
    }
    const reqSeq = centerSeq;
    if (!silent) dom.locateBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        if (!silent) dom.locateBtn.disabled = false;
        // Do not overwrite a location the user manually selected while geolocation was in flight
        if (silent && reqSeq !== centerSeq) return;
        setCenter(pos.coords.latitude, pos.coords.longitude, '現在地', { fit: true });
        if (!silent) showToast('現在地を中心にしました');
      },
      function (err) {
        if (!silent) dom.locateBtn.disabled = false;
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
    if (geocodeController) geocodeController.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    geocodeController = controller;
    const timer = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, GEOCODE_TIMEOUT_MS)
      : null;
    const url =
      GEOCODE_ENDPOINT +
      '?format=jsonv2&limit=1&countrycodes=jp&accept-language=ja&q=' +
      encodeURIComponent(query);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) return null;
      const hit = list[0];
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!isValidLatLng(lat, lng)) return null;
      return { lat: lat, lng: lng, label: hit.name || query };
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      if (geocodeController === controller) geocodeController = null;
    }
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
    return d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + formatLocalTime(d);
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
      descText = '登録した利用者 ID をログイン済みのアカウントとして確認できなくなったため、広告表示に戻りました。';
    } else if (lic.reason === 'unverified') {
      descText = 'しばらく利用者 ID を確認できていないため、広告表示に戻っています。インターネットに接続すると自動で再確認します。';
    } else {
      descText = 'HisatorNotebook に Google アカウントでログインしている方は、Free プランでも利用者 ID (UID) を入力すると広告が非表示になります。';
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
      'not-pro': 'この利用者 ID はログイン済みのアカウントではありません。HisatorNotebook の設定 →「Google アカウント」でログインしてから、そこに表示される利用者 ID を入力してください。',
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
  // Visitor counter (footer) — same mechanism as Trivia Lab
  // ---------------------------------------------------------------------------
  let visitorCount = null;

  function renderVisitorCount() {
    if (!dom.footerVisitors || !dom.footerVisitorsCount) return;
    if (visitorCount === null) {
      dom.footerVisitors.hidden = true;
      return;
    }
    let text;
    try {
      text = visitorCount.toLocaleString('ja-JP');
    } catch (_) {
      text = String(visitorCount);
    }
    dom.footerVisitorsCount.textContent = text;
    dom.footerVisitors.hidden = false;
  }

  // Counts this browser once per day (later visits that day only read the total).
  // If the counter can't be reached (offline, file://, blocked) it simply stays hidden.
  function loadVisitorCount() {
    if (!dom.footerVisitors || typeof window.fetch !== 'function') return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    const now = new Date();
    const today = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    const lastDay = safeGet(VISITOR_DAY_KEY);
    const alreadyCounted = lastDay === today;
    const url = VISITOR_API + (alreadyCounted ? '/get/' : '/hit/') + VISITOR_COUNTER;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, 8000)
      : 0;
    window
      .fetch(url, { cache: 'no-store', credentials: 'omit', signal: controller ? controller.signal : undefined })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        const raw = data ? (data.value !== undefined ? data.value : data.count) : undefined;
        const n = Number(raw);
        if (raw === undefined || raw === null || !Number.isFinite(n) || n < 0) return;
        if (!alreadyCounted) safeSet(VISITOR_DAY_KEY, today);
        visitorCount = Math.floor(n) + VISITOR_COUNT_OFFSET;
        renderVisitorCount();
      })
      .catch(function () {})
      .then(function () {
        if (timer) window.clearTimeout(timer);
      });
  }

  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // fall through to execCommand fallback
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Events binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    let geocodeReqId = 0;
    dom.placeForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const q = dom.placeInput.value.trim();
      if (!q) return;
      const myReqId = ++geocodeReqId;
      const startSeq = centerSeq;
      const btn = dom.placeForm.querySelector('button');
      btn.disabled = true;
      try {
        const hit = await geocode(q);
        if (myReqId !== geocodeReqId) return;
        if (!hit) {
          showToast('「' + q + '」が見つかりませんでした');
        } else if (startSeq === centerSeq) {
          dom.placeInput.blur();
          setCenter(hit.lat, hit.lng, hit.label, { fit: true });
        }
      } catch (_) {
        if (myReqId !== geocodeReqId) return;
        showToast('地名検索に失敗しました。時間をおいて再度お試しください');
      } finally {
        if (myReqId === geocodeReqId) btn.disabled = false;
      }
    });

    dom.placeInput.addEventListener('blur', function () {
      window.setTimeout(showPendingAdIfAny, 300);
    });

    dom.locateBtn.addEventListener('click', function () {
      locate({ silent: false });
    });

    dom.radiusRange.addEventListener('input', function () {
      setRadius(dom.radiusRange.value, { deferPersist: true });
      cancelPendingFit();
      radiusFitTimer = window.setTimeout(function () {
        radiusFitTimer = null;
        fitToRadius();
      }, 250);
    });

    dom.radiusRange.addEventListener('change', function () {
      savePrefs();
      updateUrl();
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
      updateUrl();
      render();
    });

    dom.sortSelect.addEventListener('change', function () {
      state.sort = dom.sortSelect.value;
      savePrefs();
      updateUrl();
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
      if (navigator.share) {
        try {
          await navigator.share({ title: '出会いレーダー', text: '半径' + state.radiusKm + 'kmの出会いイベント', url: url });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          // Fall back to clipboard copy when Web Share is unavailable or rejected
        }
      }
      const copied = await copyText(url);
      showToast(copied ? 'この条件のURLをコピーしました' : 'URLをコピーできませんでした');
    });

    // Dialogs
    document.querySelectorAll('[data-dialog-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeDialog();
      });
    });
    let overlayPointerDown = null;
    Object.keys(dialogs).forEach(function (name) {
      dialogs[name].addEventListener('mousedown', function (e) {
        overlayPointerDown = e.target === dialogs[name] ? name : null;
      });
      dialogs[name].addEventListener('click', function (e) {
        if (e.target === dialogs[name] && overlayPointerDown === name) closeDialog();
        overlayPointerDown = null;
      });
    });
    document.addEventListener('keydown', function (e) {
      if (!activeDialogName) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDialog();
        return;
      }
      if (e.key === 'Tab') {
        const panel = dialogs[activeDialogName];
        const focusables = Array.from(
          panel.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
        ).filter(function (node) {
          return node.offsetParent !== null;
        });
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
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
    if (['all', 'week', 'month', 'weekend'].includes(params.get('d'))) state.dateFilter = params.get('d');
    if (['distance', 'date', 'price'].includes(params.get('sort'))) state.sort = params.get('sort');
    dom.dateFilter.value = state.dateFilter;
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
    loadVisitorCount();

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
