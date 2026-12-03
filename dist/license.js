(function () {
  'use strict';

  // Ad-free via HisatorNotebook: a player enters their HisatorNotebook "User ID (UID)".
  // The HisatorNotebook server answers whether that UID is on Pro or higher (Pro / Max) or is a signed-in Free account
  // via GET /adfree?uid=… → { adFree, plan }. Nothing else about the account is returned.
  const ADFREE_ENDPOINT = 'https://api.hisator-notebook.com/adfree';
  const ADFREE_STORAGE_KEY = 'deai-radar.adfree-uid.v1';
  const AD_SCHEDULE_KEY = 'deai-radar.ad-schedule.v1';
  const AD_INTERVAL_MS = 30 * 60 * 1000; // the ad is shown once every 30 minutes, in the center of the screen
  // When no ad has been shown in the last 30 minutes (incl. a first visit), show one shortly after the page opens.
  const AD_INITIAL_DELAY_MS = 5 * 1000;
  // Re-check the registered UID in the background this often (plans can be cancelled)…
  const REVERIFY_INTERVAL_MS = 12 * 60 * 60 * 1000;
  // …and keep it ad-free while offline for up to this long after the last successful check.
  const OFFLINE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 15000;
  const UID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
  // Any plan can be ad-free: since 2026-12 a signed-in (non-anonymous) Free account counts too.
  const AD_FREE_PLANS = new Set(['free', 'pro', 'max']);

  let currentStatus = createFreeStatus(null, null);
  let adTimerId = null;
  let adTriggerHandler = null;
  let verifying = null;
  const changeListeners = new Set();

  function createFreeStatus(uid, reason) {
    return Object.freeze({
      plan: 'free',
      isAdFree: false,
      uid: uid || null,
      verifiedAt: null,
      reason: reason || null,
    });
  }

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
      return true;
    } catch (_) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      window.localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function normalizeUid(raw) {
    return String(raw || '').replace(/\s+/g, '');
  }

  function readRecord() {
    const raw = safeGet(ADFREE_STORAGE_KEY);
    if (!raw) return null;
    try {
      const rec = JSON.parse(raw);
      if (!rec || typeof rec.uid !== 'string' || !UID_PATTERN.test(rec.uid)) return null;
      return {
        uid: rec.uid,
        plan: AD_FREE_PLANS.has(rec.plan) ? rec.plan : null,
        verifiedAt: Number.isFinite(rec.verifiedAt) ? rec.verifiedAt : null,
        checkedAt: Number.isFinite(rec.checkedAt) ? rec.checkedAt : null,
        lapsed: rec.lapsed === true,
      };
    } catch (_) {
      return null;
    }
  }

  function writeRecord(rec) {
    return safeSet(ADFREE_STORAGE_KEY, JSON.stringify(rec));
  }

  function statusFromRecord(rec) {
    if (!rec) return createFreeStatus(null, null);
    if (rec.lapsed || !rec.plan) return createFreeStatus(rec.uid, 'lapsed');
    if (!rec.verifiedAt || Date.now() - rec.verifiedAt > OFFLINE_GRACE_MS) {
      return createFreeStatus(rec.uid, 'unverified');
    }
    return Object.freeze({
      plan: rec.plan,
      isAdFree: true,
      uid: rec.uid,
      verifiedAt: rec.verifiedAt,
      reason: null,
    });
  }

  // Ask the HisatorNotebook server. Resolves to {ok:true, adFree, plan} or {ok:false, reason}.
  async function lookupUid(uid) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
    try {
      const res = await fetch(ADFREE_ENDPOINT + '?uid=' + encodeURIComponent(uid), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (res.status === 400) return { ok: false, reason: 'format' };
      if (res.status === 429) return { ok: false, reason: 'rate-limit' };
      if (!res.ok) return { ok: false, reason: 'network' };
      const data = await res.json().catch(() => null);
      if (!data || typeof data.adFree !== 'boolean') return { ok: false, reason: 'network' };
      const plan = AD_FREE_PLANS.has(data.plan) ? data.plan : 'free';
      return { ok: true, adFree: data.adFree === true, plan: plan };
    } catch (_) {
      return { ok: false, reason: 'network' };
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  }

  function setStatus(next) {
    const changed =
      next.plan !== currentStatus.plan ||
      next.isAdFree !== currentStatus.isAdFree ||
      next.uid !== currentStatus.uid ||
      next.reason !== currentStatus.reason ||
      next.verifiedAt !== currentStatus.verifiedAt;
    currentStatus = next;
    if (currentStatus.isAdFree) clearAdTimer();
    else scheduleAdCheck();
    if (changed) notifyListeners();
  }

  // Register a UID entered by the player
  async function applyUid(rawUid) {
    const uid = normalizeUid(rawUid);
    if (!uid) return { ok: false, reason: 'empty' };
    if (!UID_PATTERN.test(uid)) return { ok: false, reason: 'format' };
    const result = await lookupUid(uid);
    if (!result.ok) return result;
    if (!result.adFree) return { ok: false, reason: 'not-pro' /* not a signed-in account */ };
    const now = Date.now();
    if (!writeRecord({ uid: uid, plan: result.plan, verifiedAt: now, checkedAt: now, lapsed: false })) {
      return { ok: false, reason: 'storage' };
    }
    setStatus(statusFromRecord(readRecord()));
    return { ok: true, status: currentStatus };
  }

  function clearUid() {
    safeRemove(ADFREE_STORAGE_KEY);
    setStatus(createFreeStatus(null, null));
    return currentStatus;
  }

  // Background re-check of the registered UID (plan cancelled → ads come back)
  function reverify(force) {
    const rec = readRecord();
    if (!rec) return Promise.resolve(currentStatus);
    if (!force && rec.checkedAt && Date.now() - rec.checkedAt < REVERIFY_INTERVAL_MS) {
      return Promise.resolve(currentStatus);
    }
    if (verifying) return verifying;
    verifying = lookupUid(rec.uid)
      .then(function (result) {
        const latest = readRecord();
        if (!latest || latest.uid !== rec.uid) return currentStatus; // changed meanwhile
        const now = Date.now();
        if (result.ok) {
          writeRecord(
            result.adFree
              ? { uid: rec.uid, plan: result.plan, verifiedAt: now, checkedAt: now, lapsed: false }
              : { uid: rec.uid, plan: null, verifiedAt: latest.verifiedAt, checkedAt: now, lapsed: true }
          );
        } else {
          // Offline / server trouble: keep the last result (statusFromRecord applies the grace period)
          writeRecord(Object.assign({}, latest, { checkedAt: now }));
        }
        setStatus(statusFromRecord(readRecord()));
        return currentStatus;
      })
      .finally(function () {
        verifying = null;
      });
    return verifying;
  }

  function notifyListeners() {
    for (const fn of changeListeners) {
      try {
        fn(currentStatus);
      } catch (_) {
        // isolate listener errors
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Ad schedule: once every 30 minutes, counted from when the ad was shown
  // ---------------------------------------------------------------------------
  function clearAdTimer() {
    if (adTimerId !== null) {
      window.clearTimeout(adTimerId);
      adTimerId = null;
    }
  }

  function readNextAdAt() {
    const raw = safeGet(AD_SCHEDULE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.nextShowAt === 'number' && Number.isFinite(parsed.nextShowAt) && parsed.nextShowAt > 0) {
        // Schedules written by the older hourly version may sit up to an hour ahead:
        // cap them once (and save the cap, so it doesn't slide forward on every read)
        const cap = Date.now() + AD_INTERVAL_MS;
        if (parsed.nextShowAt > cap) {
          safeSet(AD_SCHEDULE_KEY, JSON.stringify({ nextShowAt: cap }));
          return cap;
        }
        return parsed.nextShowAt;
      }
    } catch (_) {
      // ignore corrupted
    }
    return null;
  }

  let memoryNextAdAt = null;

  function writeNextAdAt(timestampMs) {
    memoryNextAdAt = timestampMs;
    safeSet(AD_SCHEDULE_KEY, JSON.stringify({ nextShowAt: timestampMs }));
  }

  function ensureNextAdAt() {
    const existing = readNextAdAt();
    if (existing !== null) {
      memoryNextAdAt = existing;
      return existing;
    }
    if (memoryNextAdAt !== null) return memoryNextAdAt;
    // No ad shown yet on this browser: show the first one shortly after opening
    const next = Date.now() + AD_INITIAL_DELAY_MS;
    writeNextAdAt(next);
    return next;
  }

  function scheduleAdCheck() {
    clearAdTimer();
    if (currentStatus.isAdFree) return;

    const nextShowAt = ensureNextAdAt();
    const delay = nextShowAt - Date.now();

    if (delay <= 0) {
      fireAdPopupIfEligible();
      return;
    }

    // Clamp timeout safely (also re-checked on visibilitychange)
    adTimerId = window.setTimeout(function () {
      adTimerId = null;
      scheduleAdCheck();
    }, Math.min(delay, AD_INTERVAL_MS));
  }

  function isPageHidden() {
    return typeof document.visibilityState === 'string' && document.visibilityState === 'hidden';
  }

  function fireAdPopupIfEligible() {
    // Re-read the stored ad-free state right before showing (another tab may have registered a UID)
    const fresh = statusFromRecord(readRecord());
    if (fresh.isAdFree) {
      setStatus(fresh);
      return;
    }
    // Another tab may have just shown the ad (and moved the schedule forward)
    const stored = readNextAdAt();
    if (stored !== null && stored > Date.now()) {
      memoryNextAdAt = stored;
      scheduleAdCheck();
      return;
    }
    // Wait until the tab is visible so the ad is actually seen (re-checked on visibilitychange)
    if (isPageHidden()) return;
    if (typeof adTriggerHandler === 'function') {
      adTriggerHandler({ preview: false });
    }
  }

  // Called by the app when the ad is actually on screen: the next one comes 30 minutes later.
  function recordAdShown() {
    if (currentStatus.isAdFree) {
      clearAdTimer();
      return;
    }
    writeNextAdAt(Date.now() + AD_INTERVAL_MS);
    scheduleAdCheck();
  }

  // Closing the ad does not move the schedule (it is counted from when it was shown);
  // it only makes sure the next check is armed.
  function recordAdDismissed() {
    if (currentStatus.isAdFree) {
      clearAdTimer();
      return;
    }
    const nextAt = readNextAdAt();
    if (nextAt === null || nextAt <= Date.now()) {
      writeNextAdAt(Date.now() + AD_INTERVAL_MS);
    }
    scheduleAdCheck();
  }

  function triggerAdPreview() {
    if (typeof adTriggerHandler === 'function') {
      adTriggerHandler({ preview: true });
    }
  }

  function getNextAdAt() {
    if (currentStatus.isAdFree) return null;
    return ensureNextAdAt();
  }

  function onChange(fn) {
    if (typeof fn === 'function') changeListeners.add(fn);
    return function unsubscribe() {
      changeListeners.delete(fn);
    };
  }

  function setAdTriggerHandler(fn) {
    adTriggerHandler = typeof fn === 'function' ? fn : null;
    if (adTriggerHandler && !currentStatus.isAdFree) {
      const nextAt = readNextAdAt();
      if (nextAt !== null && nextAt <= Date.now()) {
        fireAdPopupIfEligible();
      }
    }
  }

  window.addEventListener('storage', function (event) {
    if (event.storageArea !== window.localStorage) return;
    if (event.key === ADFREE_STORAGE_KEY || event.key === null) {
      setStatus(statusFromRecord(readRecord()));
    } else if (event.key === AD_SCHEDULE_KEY) {
      scheduleAdCheck();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      setStatus(statusFromRecord(readRecord()));
      scheduleAdCheck();
      reverify(false);
    }
  });

  // Start: apply the stored result right away (works offline), then re-check in the background
  currentStatus = statusFromRecord(readRecord());
  scheduleAdCheck();
  reverify(false);

  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('previewAd') === '1' && !currentStatus.isAdFree) {
      window.setTimeout(triggerAdPreview, 150);
    }
  } catch (_) {
    // ignore invalid URL search
  }

  window.hisatorLicense = {
    AD_INTERVAL_MS: AD_INTERVAL_MS,
    UID_PATTERN: UID_PATTERN,
    getStatus: function () {
      return currentStatus;
    },
    applyUid: applyUid,
    clearUid: clearUid,
    reverify: reverify,
    getNextAdAt: getNextAdAt,
    recordAdShown: recordAdShown,
    recordAdDismissed: recordAdDismissed,
    setAdTriggerHandler: setAdTriggerHandler,
    triggerAdPreview: triggerAdPreview,
    onChange: onChange,
  };
})();
