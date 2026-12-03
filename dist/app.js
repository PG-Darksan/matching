(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const EVENTS_URL = './data/events.json?v=20261203-2';
  const DEFAULT_CENTER = { lat: 35.6812, lng: 139.7671, label: '東京駅' };
  const DEFAULT_RADIUS_KM = 10;
  const MAX_RADIUS_KM = 100;
  const PAGE_SIZE = 60;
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

  // All 47 Japanese prefectures for nationwide portal deep-links & area detection
  const PREFECTURES = Object.freeze([
    { short: '北海道', full: '北海道', slug: 'hokkaido', lat: 43.0686, lng: 141.3508, city: 'Sapporo' },
    { short: '青森', full: '青森県', slug: 'aomori', lat: 40.8244, lng: 140.7400, city: 'Aomori' },
    { short: '岩手', full: '岩手県', slug: 'iwate', lat: 39.7020, lng: 141.1545, city: 'Morioka' },
    { short: '宮城', full: '宮城県', slug: 'miyagi', lat: 38.2601, lng: 140.8824, city: 'Sendai' },
    { short: '秋田', full: '秋田県', slug: 'akita', lat: 39.7186, lng: 140.1024, city: 'Akita' },
    { short: '山形', full: '山形県', slug: 'yamagata', lat: 38.2486, lng: 140.3275, city: 'Yamagata' },
    { short: '福島', full: '福島県', slug: 'fukushima', lat: 37.7542, lng: 140.4592, city: 'Fukushima' },
    { short: '茨城', full: '茨城県', slug: 'ibaraki', lat: 36.3708, lng: 140.4760, city: 'Mito' },
    { short: '栃木', full: '栃木県', slug: 'tochigi', lat: 36.5590, lng: 139.8984, city: 'Utsunomiya' },
    { short: '群馬', full: '群馬県', slug: 'gunma', lat: 36.3229, lng: 139.0129, city: 'Takasaki' },
    { short: '埼玉', full: '埼玉県', slug: 'saitama', lat: 35.9063, lng: 139.6240, city: 'Saitama' },
    { short: '千葉', full: '千葉県', slug: 'chiba', lat: 35.6131, lng: 140.1134, city: 'Chiba' },
    { short: '東京', full: '東京都', slug: 'tokyo', lat: 35.6812, lng: 139.7671, city: 'Tokyo' },
    { short: '神奈川', full: '神奈川県', slug: 'kanagawa', lat: 35.4658, lng: 139.6223, city: 'Yokohama' },
    { short: '新潟', full: '新潟県', slug: 'niigata', lat: 37.9122, lng: 139.0616, city: 'Niigata' },
    { short: '富山', full: '富山県', slug: 'toyama', lat: 36.7016, lng: 137.2133, city: 'Toyama' },
    { short: '石川', full: '石川県', slug: 'ishikawa', lat: 36.5781, lng: 136.6480, city: 'Kanazawa' },
    { short: '福井', full: '福井県', slug: 'fukui', lat: 36.0619, lng: 136.2235, city: 'Fukui' },
    { short: '山梨', full: '山梨県', slug: 'yamanashi', lat: 35.6672, lng: 138.5689, city: 'Kofu' },
    { short: '長野', full: '長野県', slug: 'nagano', lat: 36.6431, lng: 138.1887, city: 'Nagano' },
    { short: '岐阜', full: '岐阜県', slug: 'gifu', lat: 35.4095, lng: 136.7566, city: 'Gifu' },
    { short: '静岡', full: '静岡県', slug: 'shizuoka', lat: 34.9717, lng: 138.3891, city: 'Shizuoka' },
    { short: '愛知', full: '愛知県', slug: 'aichi', lat: 35.1709, lng: 136.8815, city: 'Nagoya' },
    { short: '三重', full: '三重県', slug: 'mie', lat: 34.7341, lng: 136.5105, city: 'Tsu' },
    { short: '滋賀', full: '滋賀県', slug: 'shiga', lat: 35.0226, lng: 135.9612, city: 'Otsu' },
    { short: '京都', full: '京都府', slug: 'kyoto', lat: 35.0037, lng: 135.7595, city: 'Kyoto' },
    { short: '大阪', full: '大阪府', slug: 'osaka', lat: 34.7025, lng: 135.4959, city: 'Osaka' },
    { short: '兵庫', full: '兵庫県', slug: 'hyogo', lat: 34.6933, lng: 135.1955, city: 'Kobe' },
    { short: '奈良', full: '奈良県', slug: 'nara', lat: 34.6808, lng: 135.8194, city: 'Nara' },
    { short: '和歌山', full: '和歌山県', slug: 'wakayama', lat: 34.2323, lng: 135.1917, city: 'Wakayama' },
    { short: '鳥取', full: '鳥取県', slug: 'tottori', lat: 35.4938, lng: 134.2260, city: 'Tottori' },
    { short: '島根', full: '島根県', slug: 'shimane', lat: 35.4641, lng: 133.0637, city: 'Matsue' },
    { short: '岡山', full: '岡山県', slug: 'okayama', lat: 34.6665, lng: 133.9185, city: 'Okayama' },
    { short: '広島', full: '広島県', slug: 'hiroshima', lat: 34.3946, lng: 132.4573, city: 'Hiroshima' },
    { short: '山口', full: '山口県', slug: 'yamaguchi', lat: 34.1731, lng: 131.4807, city: 'Yamaguchi' },
    { short: '徳島', full: '徳島県', slug: 'tokushima', lat: 34.0746, lng: 134.5514, city: 'Tokushima' },
    { short: '香川', full: '香川県', slug: 'kagawa', lat: 34.3507, lng: 134.0466, city: 'Takamatsu' },
    { short: '愛媛', full: '愛媛県', slug: 'ehime', lat: 33.8400, lng: 132.7515, city: 'Matsuyama' },
    { short: '高知', full: '高知県', slug: 'kochi', lat: 33.5670, lng: 133.5435, city: 'Kochi' },
    { short: '福岡', full: '福岡県', slug: 'fukuoka', lat: 33.5902, lng: 130.4017, city: 'Fukuoka' },
    { short: '佐賀', full: '佐賀県', slug: 'saga', lat: 33.2643, lng: 130.2974, city: 'Saga' },
    { short: '長崎', full: '長崎県', slug: 'nagasaki', lat: 32.7525, lng: 129.8705, city: 'Nagasaki' },
    { short: '熊本', full: '熊本県', slug: 'kumamoto', lat: 32.8025, lng: 130.7079, city: 'Kumamoto' },
    { short: '大分', full: '大分県', slug: 'oita', lat: 33.2327, lng: 131.6067, city: 'Oita' },
    { short: '宮崎', full: '宮崎県', slug: 'miyazaki', lat: 31.9158, lng: 131.4317, city: 'Miyazaki' },
    { short: '鹿児島', full: '鹿児島県', slug: 'kagoshima', lat: 31.5838, lng: 130.5416, city: 'Kagoshima' },
    { short: '沖縄', full: '沖縄県', slug: 'okinawa', lat: 26.2145, lng: 127.6792, city: 'Naha' },
  ]);

  const PREF_BY_SHORT = Object.fromEntries(PREFECTURES.map(function (p) { return [p.short, p]; }));

  const FIORE_SLUGS = new Set([
    'hokkaido', 'miyagi', 'tokyo', 'chiba', 'aichi', 'shiga', 'kyoto', 'osaka', 'hyogo', 'okayama', 'kagawa', 'fukuoka', 'oita',
  ]);

  const IBJ_SLUGS = new Set([
    'tokyo', 'kanagawa', 'chiba', 'saitama', 'ibaraki', 'tochigi', 'gunma',
    'osaka', 'kyoto', 'hyogo', 'shiga', 'nara', 'wakayama',
    'aichi', 'shizuoka', 'gifu', 'mie', 'hokkaido', 'iwate', 'miyagi', 'akita', 'fukushima',
    'niigata', 'yamanashi', 'nagano', 'toyama', 'ishikawa', 'shimane', 'okayama', 'hiroshima',
    'kagawa', 'ehime', 'kochi', 'fukuoka', 'saga', 'kumamoto', 'oita', 'miyazaki', 'kagoshima', 'okinawa',
  ]);

  const MACHICON_CATEGORY_PATHS = Object.freeze({
    街コン: '',
    婚活パーティー: 'categories/konkatsu/',
    趣味コン: 'interests/',
    スポーツ: 'interests/sports/',
    アウトドア: 'interests/outdoor/',
    料理: 'interests/learn/cooking/',
    謎解き: 'features/escape/',
  });

  // 16 verified active Japanese dating/encounter event sources (9 live-aggregated + 7 external portals)
  const EVENT_SOURCES = Object.freeze([
    {
      id: 'machicon',
      name: '街コンジャパン',
      desc: '全国の街コン・恋活・趣味コンを網羅する大手ポータル',
      aggregated: true,
      urlFor: function (pref, cat) {
        const cp = MACHICON_CATEGORY_PATHS[cat] || '';
        return pref ? 'https://machicon.jp/areas/' + pref.slug + '/' + cp : 'https://machicon.jp/';
      },
    },
    {
      id: 'omikale',
      name: 'オミカレ',
      desc: '全国47都道府県の婚活パーティー比較・口コミサイト',
      aggregated: true,
      urlFor: function (pref) {
        return pref ? 'https://party-calendar.net/area/' + pref.slug : 'https://party-calendar.net/';
      },
    },
    {
      id: 'fiore',
      name: 'フィオーレパーティー',
      desc: '個室・ペアシート中心で1人参加も多い婚活パーティー',
      aggregated: true,
      urlFor: function (pref) {
        return pref && FIORE_SLUGS.has(pref.slug)
          ? 'https://www.fiore-party.com/pref/pref_' + pref.slug
          : 'https://www.fiore-party.com/';
      },
    },
    {
      id: 'otocon',
      name: 'OTOCON',
      desc: '少人数・会話重視で落ち着いた雰囲気の婚活パーティー',
      aggregated: true,
      urlFor: function () {
        return 'https://www.otocon.jp/search';
      },
    },
    {
      id: 'chaneclaire',
      name: 'シャンクレール',
      desc: '全国主要都市で毎日開催の個室・大型婚活パーティー',
      aggregated: true,
      urlFor: function () {
        return 'https://www.2400.co.jp/schedule';
      },
    },
    {
      id: 'rooters',
      name: 'Rooters',
      desc: '普段着で参加しやすいカジュアル街コン・恋活パーティー',
      aggregated: true,
      urlFor: function () {
        return 'https://www.team-rooters.com/schedule';
      },
    },
    {
      id: 'evenz',
      name: 'e-venz',
      desc: '恋活・婚活からアウトドア体験まで多彩な出会いイベント',
      aggregated: true,
      urlFor: function (_pref, cat) {
        if (cat === '婚活パーティー') return 'https://e-venz.com/events/coupling/';
        if (cat === 'アウトドア') return 'https://e-venz.com/events/outdoor/';
        return 'https://e-venz.com/events/koikatsu/';
      },
    },
    {
      id: 'kokuchpro',
      name: 'こくちーずプロ',
      desc: '地域の街コン・カフェ会・少人数交流イベントが豊富',
      aggregated: true,
      urlFor: function (pref) {
        return pref
          ? 'https://www.kokuchpro.com/s/area-' + encodeURIComponent(pref.full) + '/g-8/gs-804/'
          : 'https://www.kokuchpro.com/s/g-8/gs-804/';
      },
    },
    {
      id: 'tunagate',
      name: 'つなげーと',
      desc: '趣味コン・社会人サークル・恋活友活のコミュニティイベント',
      aggregated: true,
      urlFor: function (pref) {
        return pref ? 'https://tunagate.com/search/' + pref.slug + '/2858' : 'https://tunagate.com/search/all/2858';
      },
    },
    {
      id: 'ibj',
      name: 'IBJ Matching',
      desc: '旧PARTY☆PARTY・東証プライムIBJ運営の個室婚活・街コン',
      aggregated: false,
      urlFor: function (pref) {
        return pref && IBJ_SLUGS.has(pref.slug)
          ? 'https://www.partyparty.jp/pref_' + pref.slug
          : 'https://www.partyparty.jp/area_search';
      },
    },
    {
      id: 'tms',
      name: 'TMSイベントポータル',
      desc: '旧エクシオ・全国で開催の1対1会話重視の婚活パーティー',
      aggregated: false,
      urlFor: function () {
        return 'https://www.exeo-japan.co.jp/';
      },
    },
    {
      id: 'whitekey',
      name: 'ホワイトキー',
      desc: 'AIマッチング搭載・全国主要都市の婚活パーティー',
      aggregated: false,
      urlFor: function () {
        return 'https://whitekey.co.jp/';
      },
    },
    {
      id: 'partyplus',
      name: 'シャンクレールプラス',
      desc: 'アニメ・スポーツ・体験型の趣味コン専門サイト',
      aggregated: false,
      urlFor: function () {
        return 'https://partyplus.jp/';
      },
    },
    {
      id: 'peatix',
      name: 'Peatix',
      desc: '交流会・趣味体験・コミュニティ系の出会いイベント',
      aggregated: false,
      urlFor: function () {
        return 'https://feature.peatix.com/discover/dating-relationships/meeting-people';
      },
    },
    {
      id: 'jmty',
      name: 'ジモティー',
      desc: '地元開催のパーティー・街コン・友達作りイベント情報',
      aggregated: false,
      urlFor: function (pref) {
        return pref ? 'https://jmty.jp/' + pref.slug + '/eve-par' : 'https://jmty.jp/all/eve-par';
      },
    },
    {
      id: 'meetup',
      name: 'Meetup',
      desc: '国際交流・英会話・スポーツなどの地域ミートアップ',
      aggregated: false,
      urlFor: function (pref) {
        return 'https://www.meetup.com/find/?keywords=social&location=jp--' + encodeURIComponent(pref ? pref.city : 'Tokyo');
      },
    },
  ]);

  const SOURCE_BY_ID = Object.fromEntries(EVENT_SOURCES.map(function (s) { return [s.id, s]; }));

  const licenseApi = window.hisatorLicense || null;

  const dom = {
    placeForm: document.getElementById('place-form'),
    placeInput: document.getElementById('place-input'),
    locateBtn: document.getElementById('locate-btn'),
    centerLabel: document.getElementById('center-label'),
    radiusRange: document.getElementById('radius-range'),
    radiusOut: document.getElementById('radius-out'),
    radiusPresets: document.getElementById('radius-presets'),
    ageFilterBox: document.querySelector('.age-filter-box'),
    ageInput: document.getElementById('age-input'),
    ageClearBtn: document.getElementById('age-clear-btn'),
    sexToggle: document.getElementById('sex-toggle'),
    ageUnknownOpt: document.getElementById('age-unknown-opt'),
    ageIncludeUnknown: document.getElementById('age-include-unknown'),
    categoryChips: document.getElementById('category-chips'),
    dateFilter: document.getElementById('date-filter'),
    sortSelect: document.getElementById('sort-select'),
    sourceFilter: document.getElementById('source-filter'),
    resultCount: document.getElementById('result-count'),
    shareBtn: document.getElementById('share-btn'),
    sourcesBar: document.getElementById('sources-bar'),
    sourcesMeta: document.getElementById('sources-meta'),
    eventList: document.getElementById('event-list'),
    listMoreWrap: document.getElementById('list-more-wrap'),
    listMoreBtn: document.getElementById('list-more-btn'),
    portalHub: document.getElementById('portal-hub'),
    sampleNote: document.getElementById('sample-note'),
    footerVisitors: document.getElementById('footer-visitors'),
    footerVisitorsCount: document.getElementById('footer-visitors-count'),
    toast: document.getElementById('toast'),
    dialogSources: document.getElementById('dialog-sources'),
    sourcesBody: document.getElementById('sources-body'),
    dialogLicense: document.getElementById('dialog-license'),
    licenseBody: document.getElementById('license-body'),
    dialogAdPopup: document.getElementById('dialog-ad-popup'),
    headerAdBtns: document.querySelectorAll('[data-open-ad]'),
    licenseOpeners: document.querySelectorAll('[data-open-license]'),
    sourcesOpeners: document.querySelectorAll('[data-open-sources]'),
    adPopupLicenseBtn: document.getElementById('ad-popup-license-btn'),
    adPopupDismissBtn: document.getElementById('ad-popup-dismiss-btn'),
  };

  const state = {
    center: Object.assign({}, DEFAULT_CENTER),
    radiusKm: DEFAULT_RADIUS_KM,
    age: null,
    sex: 'all',
    includeUnknownAge: false,
    category: 'all',
    dateFilter: 'all',
    source: 'all',
    sort: 'distance',
    selectedId: null,
    visibleCount: PAGE_SIZE,
    events: [],
    sources: [],
    updatedAt: null,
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

  function formatUpdatedDate(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    const p = toJstParts(d);
    return p.month + '/' + p.day + '更新';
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

  function getPrefInfo(area) {
    const pref = String(area || '').split('・')[0];
    return PREF_BY_SHORT[pref] || null;
  }

  function nearestPrefecture(center) {
    let best = PREF_BY_SHORT['東京'];
    let bestD = Infinity;
    for (let i = 0; i < PREFECTURES.length; i += 1) {
      const p = PREFECTURES[i];
      const d = distanceKm(center, p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function getApplyLinks(ev) {
    const pref = getPrefInfo(ev.area) || nearestPrefecture(state.center);
    if (!state.isSample) {
      const srcName = ev.sourceName || (SOURCE_BY_ID[ev.source] ? SOURCE_BY_ID[ev.source].name : '');
      return {
        primaryUrl: ev.url || '',
        primaryLabel: srcName ? srcName + 'で詳細・申し込み ↗' : '詳細・申し込み ↗',
        subUrl: '',
        subLabel: '',
      };
    }
    const primaryUrl = ev.url || SOURCE_BY_ID.machicon.urlFor(pref, ev.category);
    const subUrl = SOURCE_BY_ID.omikale.urlFor(pref, ev.category);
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
      const badges = el('div', 'popup-badges');
      badges.appendChild(el('span', 'cat-tag', ev.category));
      if (ev.sourceName) {
        const srcBadge = el('span', 'source-tag', ev.sourceName);
        if (ev.source) srcBadge.dataset.src = ev.source;
        badges.appendChild(srcBadge);
      }
      popup.appendChild(badges);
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
    const srcId = String(raw.source || '');
    const srcName = String(raw.sourceName || (SOURCE_BY_ID[srcId] ? SOURCE_BY_ID[srcId].name : ''));
    return {
      id: String(raw.id || raw.title + raw.start),
      source: srcId,
      sourceName: srcName,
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
      ageMaleMin: Number.isFinite(raw.ageMaleMin) ? raw.ageMaleMin : null,
      ageMaleMax: Number.isFinite(raw.ageMaleMax) ? raw.ageMaleMax : null,
      ageFemaleMin: Number.isFinite(raw.ageFemaleMin) ? raw.ageFemaleMin : null,
      ageFemaleMax: Number.isFinite(raw.ageFemaleMax) ? raw.ageFemaleMax : null,
      priceMale: Number.isFinite(raw.priceMale) ? raw.priceMale : null,
      priceFemale: Number.isFinite(raw.priceFemale) ? raw.priceFemale : null,
      capacity: Number.isFinite(raw.capacity) ? raw.capacity : null,
      description: String(raw.description || ''),
      url: /^https?:\/\//.test(raw.url || '') ? raw.url : '',
    };
  }

  function parseUserAge(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    const half = s.replace(/[０-９]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
    });
    if (!/^\d{1,3}$/.test(half)) return null;
    const n = parseInt(half, 10);
    if (!Number.isFinite(n) || n < 18 || n > 99) return null;
    return n;
  }

  function hasAgeInfo(ev) {
    return (
      ev.ageMin != null ||
      ev.ageMax != null ||
      ev.ageMaleMin != null ||
      ev.ageMaleMax != null ||
      ev.ageFemaleMin != null ||
      ev.ageFemaleMax != null
    );
  }

  function inAgeRange(age, min, max) {
    if (min == null && max == null) return state.includeUnknownAge;
    if (min != null && age < min) return false;
    if (max != null && age > max) return false;
    return true;
  }

  function matchesAge(ev) {
    if (state.age == null) return true;
    if (!hasAgeInfo(ev)) return state.includeUnknownAge;
    const hasMale = ev.ageMaleMin != null || ev.ageMaleMax != null;
    const hasFemale = ev.ageFemaleMin != null || ev.ageFemaleMax != null;
    if (state.sex === 'male') {
      return hasMale
        ? inAgeRange(state.age, ev.ageMaleMin, ev.ageMaleMax)
        : inAgeRange(state.age, ev.ageMin, ev.ageMax);
    }
    if (state.sex === 'female') {
      return hasFemale
        ? inAgeRange(state.age, ev.ageFemaleMin, ev.ageFemaleMax)
        : inAgeRange(state.age, ev.ageMin, ev.ageMax);
    }
    if (hasMale && hasFemale) {
      return (
        inAgeRange(state.age, ev.ageMaleMin, ev.ageMaleMax) ||
        inAgeRange(state.age, ev.ageFemaleMin, ev.ageFemaleMax)
      );
    }
    return inAgeRange(state.age, ev.ageMin, ev.ageMax);
  }

  function formatAgeRange(min, max) {
    if (min != null && max != null) return min === max ? min + '歳' : min + '〜' + max + '歳';
    if (min != null) return min + '歳以上';
    if (max != null) return '〜' + max + '歳';
    return '';
  }

  function countUnknownAgeInScope() {
    const now = new Date();
    let count = 0;
    for (const ev of state.events) {
      if (ev.end < now) continue;
      if (state.category !== 'all' && ev.category !== state.category) continue;
      if (state.source !== 'all' && ev.source !== state.source) continue;
      if (!matchesDate(ev, now)) continue;
      if (hasAgeInfo(ev)) continue;
      if (distanceKm(state.center, ev) > state.radiusKm) continue;
      count += 1;
    }
    return count;
  }

  async function loadEvents() {
    try {
      const res = await fetch(EVENTS_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.events;
      state.isSample = Boolean(data && data.sample);
      state.updatedAt = data && data.updated ? String(data.updated) : null;
      state.sources = data && Array.isArray(data.sources) ? data.sources : [];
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

  function computeResults(opts) {
    const ignoreSource = Boolean(opts && opts.ignoreSource);
    const now = new Date();
    const out = [];
    for (const ev of state.events) {
      if (ev.end < now) continue; // finished
      if (state.category !== 'all' && ev.category !== state.category) continue;
      if (!ignoreSource && state.source !== 'all' && ev.source !== state.source) continue;
      if (!matchesDate(ev, now)) continue;
      if (!matchesAge(ev)) continue;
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
      if (state.source !== 'all' && ev.source !== state.source) continue;
      if (!matchesDate(ev, now)) continue;
      if (!matchesAge(ev)) continue;
      const d = distanceKm(state.center, ev);
      if (d > state.radiusKm && (!best || d < best.distance)) {
        best = { event: ev, distance: d };
      }
    }
    return best;
  }

  function countUpcomingBySource() {
    const now = new Date();
    const counts = {};
    for (const ev of state.events) {
      if (ev.end < now || !ev.source) continue;
      counts[ev.source] = (counts[ev.source] || 0) + 1;
    }
    return counts;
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

  function renderSourceFilter() {
    if (!dom.sourceFilter) return;
    const counts = countUpcomingBySource();
    const activeIds = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a];
    });
    if (state.source !== 'all' && !activeIds.includes(state.source)) {
      state.source = 'all';
    }
    dom.sourceFilter.textContent = '';
    const allOpt = el(
      'option',
      '',
      activeIds.length > 0 ? 'すべての情報源（' + activeIds.length + 'サイト掲載）' : 'すべての情報源'
    );
    allOpt.value = 'all';
    dom.sourceFilter.appendChild(allOpt);
    activeIds.forEach(function (sid) {
      const meta = SOURCE_BY_ID[sid];
      const name = meta ? meta.name : sid;
      const opt = el('option', '', name + '（全国 ' + counts[sid] + '件）');
      opt.value = sid;
      dom.sourceFilter.appendChild(opt);
    });
    dom.sourceFilter.value = state.source;
    dom.sourceFilter.hidden = activeIds.length === 0;
  }

  function renderSourcesBar() {
    if (!dom.sourcesBar || !dom.sourcesMeta) return;
    const counts = countUpcomingBySource();
    const activeCount = Object.keys(counts).length;
    const totalUpcoming = Object.values(counts).reduce(function (a, b) { return a + b; }, 0);
    const updatedText = formatUpdatedDate(state.updatedAt);
    const parts = [];
    if (activeCount > 0) {
      parts.push(activeCount + 'サイトから全国' + totalUpcoming.toLocaleString('ja-JP') + '件掲載中');
    } else {
      parts.push('全' + EVENT_SOURCES.length + 'サイトの情報源に対応');
    }
    if (updatedText) parts.push(updatedText);
    dom.sourcesMeta.textContent = parts.join('・');
    dom.sourcesBar.hidden = false;
  }

  function renderPortalHub() {
    if (!dom.portalHub) return;
    const pref = nearestPrefecture(state.center);
    const externalSources = EVENT_SOURCES.filter(function (s) {
      return !s.aggregated;
    });
    dom.portalHub.textContent = '';

    const head = el('div', 'portal-hub-head');
    head.appendChild(el('h2', 'portal-hub-title', pref.full + '周辺を他の情報源でも探す'));
    const allBtn = el('button', 'sources-bar-btn', '全' + EVENT_SOURCES.length + 'サイト一覧');
    allBtn.type = 'button';
    allBtn.addEventListener('click', function () {
      openDialog('sources', allBtn);
    });
    head.appendChild(allBtn);
    dom.portalHub.appendChild(head);

    dom.portalHub.appendChild(
      el(
        'p',
        'portal-hub-sub',
        '地図掲載の9サイトに加え、大手婚活・趣味・地域サイトも' + pref.full + '周辺で直接チェックできます。'
      )
    );

    const grid = el('div', 'portal-hub-grid');
    externalSources.forEach(function (src) {
      const a = el('a', 'portal-link-card');
      a.href = src.urlFor(pref, state.category);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(el('span', 'portal-link-name', src.name + ' ↗'));
      a.appendChild(el('span', 'portal-link-desc', src.desc));
      grid.appendChild(a);
    });
    dom.portalHub.appendChild(grid);
    dom.portalHub.hidden = false;
  }

  function renderRadiusUi() {
    dom.radiusRange.value = String(state.radiusKm);
    dom.radiusOut.textContent = state.radiusKm + ' km';
    dom.radiusPresets.querySelectorAll('[data-r]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.r) === state.radiusKm));
    });
  }

  function renderAgeUi(unknownCount) {
    const active = state.age != null;
    if (dom.ageFilterBox) dom.ageFilterBox.classList.toggle('is-active', active);
    if (dom.ageClearBtn) {
      const hasRaw = Boolean(dom.ageInput && dom.ageInput.value.trim() !== '');
      dom.ageClearBtn.hidden = !active && !hasRaw;
    }
    if (dom.sexToggle) {
      dom.sexToggle.querySelectorAll('[data-sex]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.sex === state.sex));
      });
    }
    if (dom.ageIncludeUnknown) dom.ageIncludeUnknown.checked = state.includeUnknownAge;
    if (dom.ageUnknownOpt) {
      dom.ageUnknownOpt.hidden = !active;
      const labelSpan = dom.ageUnknownOpt.querySelector('span');
      if (labelSpan) {
        const n = typeof unknownCount === 'number' ? unknownCount : 0;
        labelSpan.textContent =
          n > 0
            ? '年齢条件の記載がないイベントも含める（' + n + '件）'
            : '年齢条件の記載がないイベントも含める';
      }
    }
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
    if (ev.sourceName) {
      const srcTag = el('span', 'source-tag', ev.sourceName);
      if (ev.source) srcTag.dataset.src = ev.source;
      top.appendChild(srcTag);
    }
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
    const maleAgeText = formatAgeRange(ev.ageMaleMin, ev.ageMaleMax);
    const femaleAgeText = formatAgeRange(ev.ageFemaleMin, ev.ageFemaleMax);
    if (maleAgeText && femaleAgeText && maleAgeText !== femaleAgeText) {
      fact('年齢', '男性 ' + maleAgeText + ' / 女性 ' + femaleAgeText);
    } else if (maleAgeText && !femaleAgeText) {
      fact('年齢', '男性 ' + maleAgeText);
    } else if (femaleAgeText && !maleAgeText) {
      fact('年齢', '女性 ' + femaleAgeText);
    } else {
      const overallAgeText = formatAgeRange(ev.ageMin, ev.ageMax);
      if (overallAgeText) fact('年齢', overallAgeText);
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
    const unknownAgeCount = state.age != null ? countUnknownAgeInScope() : 0;
    const shown = results.slice(0, state.visibleCount);
    dom.resultCount.textContent = '';
    dom.resultCount.appendChild(document.createTextNode('半径' + state.radiusKm + 'km以内に '));
    dom.resultCount.appendChild(el('strong', '', String(results.length)));
    dom.resultCount.appendChild(document.createTextNode(' 件'));
    if (state.age != null) {
      const sexLabel = state.sex === 'male' ? '・男性' : state.sex === 'female' ? '・女性' : '';
      dom.resultCount.appendChild(el('span', 'results-age-badge', state.age + '歳' + sexLabel));
    }

    if (state.selectedId && !shown.some((r) => r.event.id === state.selectedId)) {
      state.selectedId = null;
      if (map) map.closePopup();
    }

    dom.eventList.textContent = '';
    if (results.length === 0) {
      const empty = el('li', 'empty-state');
      empty.appendChild(el('p', '', 'この条件ではイベントが見つかりませんでした。'));
      const near = nearestOutside();
      const emptyActions = el('div', 'empty-state-actions');
      if (state.age != null && !state.includeUnknownAge && unknownAgeCount > 0) {
        const showUnknownBtn = el(
          'button',
          'btn btn-secondary btn-sm',
          '年齢記載なしのイベント（' + unknownAgeCount + '件）も表示'
        );
        showUnknownBtn.type = 'button';
        showUnknownBtn.addEventListener('click', function () {
          state.includeUnknownAge = true;
          state.visibleCount = PAGE_SIZE;
          savePrefs();
          updateUrl();
          render();
        });
        emptyActions.appendChild(showUnknownBtn);
      }
      if (
        state.category !== 'all' ||
        state.dateFilter !== 'all' ||
        state.source !== 'all' ||
        state.age != null
      ) {
        const resetBtn = el('button', 'btn btn-secondary btn-sm', '絞り込みをすべて解除');
        resetBtn.type = 'button';
        resetBtn.addEventListener('click', function () {
          state.category = 'all';
          state.dateFilter = 'all';
          state.source = 'all';
          state.age = null;
          state.sex = 'all';
          state.includeUnknownAge = false;
          state.visibleCount = PAGE_SIZE;
          dom.dateFilter.value = 'all';
          if (dom.sourceFilter) dom.sourceFilter.value = 'all';
          if (dom.ageInput) dom.ageInput.value = '';
          savePrefs();
          updateUrl();
          render();
        });
        emptyActions.appendChild(resetBtn);
      }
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
      const pref = nearestPrefecture(state.center);
      const openAllBtn = el('button', 'btn btn-primary btn-sm', pref.full + 'の情報源（全' + EVENT_SOURCES.length + 'サイト）を見る');
      openAllBtn.type = 'button';
      openAllBtn.addEventListener('click', function () {
        openDialog('sources', openAllBtn);
      });
      emptyActions.appendChild(openAllBtn);
      if (emptyActions.children.length > 0) empty.appendChild(emptyActions);
      dom.eventList.appendChild(empty);
      if (dom.listMoreWrap) dom.listMoreWrap.hidden = true;
    } else {
      const frag = document.createDocumentFragment();
      shown.forEach(function (item, i) {
        frag.appendChild(buildCard(item, i));
      });
      dom.eventList.appendChild(frag);
      if (dom.listMoreWrap && dom.listMoreBtn) {
        const remaining = results.length - shown.length;
        if (remaining > 0) {
          const nextBatch = Math.min(PAGE_SIZE, remaining);
          dom.listMoreBtn.textContent = 'さらに' + nextBatch + '件を表示（残り ' + remaining + '件）';
          dom.listMoreWrap.hidden = false;
        } else {
          dom.listMoreWrap.hidden = true;
        }
      }
    }

    if (dom.sampleNote) {
      if (state.isSample) {
        dom.sampleNote.textContent =
          '※ 表示しているのはデモ用のサンプルイベントです（実在のイベントではありません）。申し込みリンクや情報源一覧から各エリアの実在イベントを検索・申し込みできます。';
        dom.sampleNote.hidden = false;
      } else {
        dom.sampleNote.textContent =
          '※ 街コンジャパン・オミカレ・フィオーレパーティー・OTOCON・シャンクレール・Rooters・e-venz・こくちーずプロ・つなげーとの公開情報をもとに毎日自動更新しています。最新の空席・料金・開催可否は各公式サイトでご確認ください。';
        dom.sampleNote.hidden = false;
      }
    }

    renderSourcesBar();
    renderPortalHub();
    renderMarkers(shown);
    renderRadiusUi();
    renderAgeUi(unknownAgeCount);
    if (dom.sourceFilter) dom.sourceFilter.value = state.source;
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
    safeSet(
      PREFS_KEY,
      JSON.stringify({
        radiusKm: state.radiusKm,
        sort: state.sort,
        age: state.age,
        sex: state.sex,
        includeUnknownAge: state.includeUnknownAge,
      })
    );
  }

  function updateUrl() {
    const params = new URLSearchParams(window.location.search);
    params.set('lat', state.center.lat.toFixed(5));
    params.set('lng', state.center.lng.toFixed(5));
    params.set('r', String(state.radiusKm));
    if (state.age != null) params.set('age', String(state.age));
    else params.delete('age');
    if (state.sex !== 'all') params.set('sex', state.sex);
    else params.delete('sex');
    if (state.age != null && state.includeUnknownAge) params.set('ageUnknown', '1');
    else params.delete('ageUnknown');
    if (state.category !== 'all') params.set('cat', state.category);
    else params.delete('cat');
    if (state.dateFilter !== 'all') params.set('d', state.dateFilter);
    else params.delete('d');
    if (state.source !== 'all') params.set('src', state.source);
    else params.delete('src');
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
    state.visibleCount = PAGE_SIZE;
    dom.centerLabel.textContent = label;
    syncMapCenter();
    if (opts && opts.fit) fitToRadius();
    updateUrl();
    render();
  }

  function setRadius(r, opts) {
    state.radiusKm = clampRadius(r);
    state.visibleCount = PAGE_SIZE;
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
  const dialogs = { sources: dom.dialogSources, license: dom.dialogLicense, ad: dom.dialogAdPopup };
  let activeDialogName = null;
  let dialogOpener = null;
  let pendingAdPopup = false;
  let currentAdIsPreview = false;
  let licenseMessage = null;

  function renderSourcesPanel() {
    const body = dom.sourcesBody;
    if (!body) return;
    body.textContent = '';
    const pref = nearestPrefecture(state.center);
    const totalCounts = countUpcomingBySource();
    const inRadiusCounts = {};
    computeResults({ ignoreSource: true }).forEach(function (item) {
      const sid = item.event.source;
      if (sid) inRadiusCounts[sid] = (inRadiusCounts[sid] || 0) + 1;
    });

    const areaStrip = el('div', 'sources-modal-area');
    areaStrip.appendChild(el('span', '', '対象エリア：' + pref.full + '周辺（地図の中心に合わせて自動切替）'));
    const updated = formatUpdatedDate(state.updatedAt);
    if (updated) areaStrip.appendChild(el('span', 'source-dir-count', updated));
    body.appendChild(areaStrip);

    // Section 1: 9 live-aggregated sources
    const sec1 = el('section', 'sources-section');
    const liveSources = EVENT_SOURCES.filter(function (s) { return s.aggregated; });
    sec1.appendChild(el('h3', 'sources-section-title', '地図・一覧に掲載中の情報源（' + liveSources.length + 'サイト）'));
    sec1.appendChild(
      el(
        'p',
        'sources-section-desc',
        '各サイトの公開イベント情報を毎日自動で収集・更新しています。情報源ごとの絞り込みや公式サイトへの直接移動ができます。'
      )
    );
    const grid1 = el('div', 'sources-modal-grid');
    liveSources.forEach(function (src) {
      const card = el('div', 'source-dir-card');
      const top = el('div', 'source-dir-top');
      top.appendChild(el('span', 'source-dir-name', src.name));
      const nHere = inRadiusCounts[src.id] || 0;
      const nAll = totalCounts[src.id] || 0;
      const countText = nHere > 0 ? '範囲内 ' + nHere + '件 / 全国 ' + nAll + '件' : '全国 ' + nAll + '件';
      top.appendChild(el('span', 'source-dir-count', countText));
      card.appendChild(top);
      card.appendChild(el('p', 'source-dir-desc', src.desc));

      const acts = el('div', 'source-dir-actions');
      if (nAll > 0) {
        const isCurrent = state.source === src.id;
        const filterBtn = el(
          'button',
          'btn ' + (isCurrent ? 'btn-primary' : 'btn-secondary') + ' btn-sm',
          isCurrent ? '絞り込み解除' : 'この情報源で絞る'
        );
        filterBtn.type = 'button';
        filterBtn.addEventListener('click', function () {
          state.source = isCurrent ? 'all' : src.id;
          state.visibleCount = PAGE_SIZE;
          if (dom.sourceFilter) dom.sourceFilter.value = state.source;
          updateUrl();
          render();
          closeDialog();
          showToast(isCurrent ? '情報源の絞り込みを解除しました' : src.name + ' のイベントで絞り込みました');
        });
        acts.appendChild(filterBtn);
      }
      const siteLink = el('a', 'btn btn-secondary btn-sm', '公式で探す ↗');
      siteLink.href = src.urlFor(pref, state.category);
      siteLink.target = '_blank';
      siteLink.rel = 'noopener noreferrer';
      acts.appendChild(siteLink);
      card.appendChild(acts);
      grid1.appendChild(card);
    });
    sec1.appendChild(grid1);
    body.appendChild(sec1);

    // Section 2: 7 external portal sources
    const sec2 = el('section', 'sources-section');
    const extSources = EVENT_SOURCES.filter(function (s) { return !s.aggregated; });
    sec2.appendChild(el('h3', 'sources-section-title', 'さらに探せる外部サイト（' + extSources.length + 'サイト）'));
    sec2.appendChild(
      el(
        'p',
        'sources-section-desc',
        pref.full + '周辺の大手婚活パーティー・趣味コン・地域イベントサイトへ直接移動して探せます。'
      )
    );
    const grid2 = el('div', 'sources-modal-grid');
    extSources.forEach(function (src) {
      const card = el('div', 'source-dir-card');
      const top = el('div', 'source-dir-top');
      top.appendChild(el('span', 'source-dir-name', src.name));
      card.appendChild(top);
      card.appendChild(el('p', 'source-dir-desc', src.desc));
      const acts = el('div', 'source-dir-actions');
      const siteLink = el('a', 'btn btn-primary btn-sm', pref.short + '周辺で探す ↗');
      siteLink.href = src.urlFor(pref, state.category);
      siteLink.target = '_blank';
      siteLink.rel = 'noopener noreferrer';
      acts.appendChild(siteLink);
      card.appendChild(acts);
      grid2.appendChild(card);
    });
    sec2.appendChild(grid2);
    body.appendChild(sec2);
  }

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
    if (name === 'sources') renderSourcesPanel();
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

    if (dom.ageInput) {
      dom.ageInput.addEventListener('input', function () {
        const parsed = parseUserAge(dom.ageInput.value);
        if (parsed !== state.age) {
          state.age = parsed;
          state.visibleCount = PAGE_SIZE;
          savePrefs();
          updateUrl();
          render();
        } else {
          renderAgeUi(state.age != null ? countUnknownAgeInScope() : 0);
        }
      });

      dom.ageInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          dom.ageInput.blur();
        }
      });

      dom.ageInput.addEventListener('blur', function () {
        const raw = dom.ageInput.value.trim();
        const badInput = Boolean(dom.ageInput.validity && dom.ageInput.validity.badInput);
        if ((raw !== '' || badInput) && parseUserAge(raw) == null) {
          showToast('年齢は18〜99歳の間で入力してください');
        } else if (state.age != null) {
          dom.ageInput.value = String(state.age);
        }
        window.setTimeout(showPendingAdIfAny, 300);
      });
    }

    if (dom.ageClearBtn) {
      dom.ageClearBtn.addEventListener('click', function () {
        if (dom.ageInput) dom.ageInput.value = '';
        state.age = null;
        state.visibleCount = PAGE_SIZE;
        savePrefs();
        updateUrl();
        render();
        if (dom.ageInput) dom.ageInput.focus();
      });
    }

    if (dom.sexToggle) {
      dom.sexToggle.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-sex]');
        if (!btn) return;
        const nextSex = btn.dataset.sex;
        if (!['all', 'male', 'female'].includes(nextSex) || nextSex === state.sex) return;
        state.sex = nextSex;
        state.visibleCount = PAGE_SIZE;
        savePrefs();
        updateUrl();
        render();
      });
    }

    if (dom.ageIncludeUnknown) {
      dom.ageIncludeUnknown.addEventListener('change', function () {
        state.includeUnknownAge = dom.ageIncludeUnknown.checked;
        state.visibleCount = PAGE_SIZE;
        savePrefs();
        updateUrl();
        render();
      });
    }

    dom.categoryChips.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.dataset.cat;
      state.visibleCount = PAGE_SIZE;
      updateUrl();
      render();
    });

    dom.dateFilter.addEventListener('change', function () {
      state.dateFilter = dom.dateFilter.value;
      state.visibleCount = PAGE_SIZE;
      updateUrl();
      render();
    });

    dom.sortSelect.addEventListener('change', function () {
      state.sort = dom.sortSelect.value;
      state.visibleCount = PAGE_SIZE;
      savePrefs();
      updateUrl();
      render();
    });

    if (dom.sourceFilter) {
      dom.sourceFilter.addEventListener('change', function () {
        state.source = dom.sourceFilter.value;
        state.visibleCount = PAGE_SIZE;
        updateUrl();
        render();
      });
    }

    if (dom.listMoreBtn) {
      dom.listMoreBtn.addEventListener('click', function () {
        state.visibleCount += PAGE_SIZE;
        render();
      });
    }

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
      const sexLabel = state.sex === 'male' ? '・男性' : state.sex === 'female' ? '・女性' : '';
      const ageText = state.age != null ? '（' + state.age + '歳' + sexLabel + '）' : '';
      if (navigator.share) {
        try {
          await navigator.share({ title: '出会いレーダー', text: '半径' + state.radiusKm + 'kmの出会いイベント' + ageText, url: url });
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
      if (!dialogs[name]) return;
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

    dom.sourcesOpeners.forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDialog('sources', btn);
      });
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
        if (prefs.age != null) state.age = parseUserAge(prefs.age);
        if (['all', 'male', 'female'].includes(prefs.sex)) state.sex = prefs.sex;
        if (typeof prefs.includeUnknownAge === 'boolean') state.includeUnknownAge = prefs.includeUnknownAge;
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
    if (params.has('age')) state.age = parseUserAge(params.get('age'));
    if (['all', 'male', 'female'].includes(params.get('sex'))) state.sex = params.get('sex');
    if (params.has('ageUnknown')) state.includeUnknownAge = params.get('ageUnknown') === '1';
    if (params.get('cat')) state.category = params.get('cat');
    if (['all', 'week', 'month', 'weekend'].includes(params.get('d'))) state.dateFilter = params.get('d');
    if (params.get('src')) state.source = params.get('src');
    if (['distance', 'date', 'price'].includes(params.get('sort'))) state.sort = params.get('sort');
    dom.dateFilter.value = state.dateFilter;
    dom.sortSelect.value = state.sort;
    dom.centerLabel.textContent = state.center.label;
    if (dom.ageInput) dom.ageInput.value = state.age != null ? String(state.age) : '';
    if (dom.ageIncludeUnknown) dom.ageIncludeUnknown.checked = state.includeUnknownAge;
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
    renderAgeUi(0);
    const ok = await loadEvents();
    if (ok) {
      renderCategoryChips();
      renderSourceFilter();
      render();
    } else {
      renderSourcesBar();
      renderPortalHub();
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
