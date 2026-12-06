/*!
 * toss-ads.js — banner, interstitial and rewarded ads for an Apps in Toss (토스 미니앱)
 * web game, on top of the public SDK @apps-in-toss/web-framework.
 *
 *   startAds({ bannerId, interstitialId, rewardedId })   once, only inside the Toss app
 *   showInterstitial()  → Promise<'shown'|'skipped'|'error'>
 *   showRewarded()      → Promise<boolean>  true only after userEarnedReward
 *
 * - Bottom banner in its own fixed slot. Its height is published as the CSS variable
 *   --toss-banner-h so the game area can shrink by exactly that much.
 * - The banner is taken off while a full-screen ad loads or shows, and put back after.
 * - Interstitials are only shown when one is already loaded and the minimum gap has passed;
 *   otherwise the call returns at once and the next one is preloaded.
 *
 * This file does not touch game audio or input: pause and mute the game yourself while
 * the returned promise is pending. MIT License.
 */
import { loadFullScreenAd, showFullScreenAd, TossAds } from '@apps-in-toss/web-framework';

const opt = {
  bannerId: '', interstitialId: '', rewardedId: '',
  minInterstitialGapMs: 180000,
  bannerHeightVar: '--toss-banner-h',
  bannerSlotId: 'toss-banner-slot',
  bannerOptions: { theme: 'dark', tone: 'grey', variant: 'card' },
  loadTimeoutMs: 15000,
  onImpression: null, // (kind) => void — 'interstitial' | 'rewarded' | 'banner'
};

const safe = (fn, fb) => { try { return fn(); } catch (e) { return fb; } };
const html = document.documentElement;
const setBannerH = (px) => html.style.setProperty(opt.bannerHeightVar, Math.max(0, Math.round(px)) + 'px');
const tell = (kind) => { if (opt.onImpression) safe(() => opt.onImpression(kind)); };

/* ---------------- banner ---------------- */
let fullBusy = 0, slot = null, inner = null, destroyBanner = null, mounting = false, bannerDead = false, initP = null;

function initAds() {
  if (initP) return initP;
  initP = new Promise((resolve) => {
    if (!safe(() => TossAds.initialize.isSupported(), false)) return resolve(false);
    const ok = safe(() => { TossAds.initialize({ callbacks: { onInitialized: () => resolve(true), onInitializationFailed: () => resolve(false) } }); return true; }, false);
    if (!ok) resolve(false);
  });
  return initP;
}

// Returns null until <body> exists. A slot created before <body> and never attached stays
// detached for good — the banner then never shows (we shipped that once: 0 impressions).
function ensureSlot() {
  if (!slot) {
    slot = document.createElement('div');
    slot.id = opt.bannerSlotId;
    // border-box: with content-box, measuring the height (min-height + safe-area padding) and
    // feeding it back grows the slot every time.
    slot.style.boxSizing = 'border-box';
    inner = document.createElement('div');
    inner.className = opt.bannerSlotId + '-inner';
    slot.appendChild(inner);
  }
  if (!slot.isConnected) {
    if (!document.body) return null;
    document.body.appendChild(slot);
    const measure = () => setBannerH(slot.classList.contains('on') ? slot.getBoundingClientRect().height : 0);
    safe(() => new ResizeObserver(measure).observe(slot));
    window.addEventListener('resize', measure);
  }
  return slot;
}

function noFill() {
  if (slot) slot.classList.remove('on');
  setBannerH(0);
  const d = destroyBanner; destroyBanner = null; if (d) safe(() => d());
}

function mountBanner() {
  if (!opt.bannerId || bannerDead || destroyBanner || mounting || fullBusy > 0) return;
  if (!ensureSlot()) { document.addEventListener('DOMContentLoaded', mountBanner, { once: true }); return; }
  mounting = true;
  initAds().then((ready) => {
    mounting = false;
    if (destroyBanner || fullBusy > 0) return;
    if (!ready) { bannerDead = true; return noFill(); }
    slot.classList.add('on');
    setBannerH(slot.getBoundingClientRect().height);
    const res = safe(() => TossAds.attachBanner(opt.bannerId, inner, Object.assign({}, opt.bannerOptions, {
      callbacks: { onNoFill: noFill, onAdFailedToRender: noFill, onAdRendered: () => tell('banner') },
    })), null);
    destroyBanner = res ? res.destroy : null;
    if (!res) noFill();
  });
}

// Keep the slot (and its height) while a full-screen ad runs, so the game does not jump.
function unmountBanner() { const d = destroyBanner; destroyBanner = null; if (d) safe(() => d()); }
function beginFull() { fullBusy += 1; if (fullBusy === 1) unmountBanner(); }
function endFull() { fullBusy = Math.max(0, fullBusy - 1); if (fullBusy === 0) mountBanner(); }

/* ---------------- full-screen ads ---------------- */
const fsSupported = () => safe(() => loadFullScreenAd.isSupported() && showFullScreenAd.isSupported(), false);
const loaded = new Set();
const pending = new Map();

function preload(id) {
  if (!id || !fsSupported()) return Promise.resolve(false);
  if (loaded.has(id)) return Promise.resolve(true);
  if (pending.has(id)) return pending.get(id);
  beginFull();
  const p = new Promise((resolve) => {
    let settled = false, cleanup = () => {};
    const done = (ok) => {
      if (settled) return; settled = true; clearTimeout(timer); pending.delete(id);
      if (ok) loaded.add(id);
      safe(() => cleanup()); resolve(ok); endFull();
    };
    const timer = setTimeout(() => done(false), opt.loadTimeoutMs);
    const started = safe(() => { cleanup = loadFullScreenAd({ options: { adGroupId: id }, onEvent: (e) => e.type === 'loaded' && done(true), onError: () => done(false) }); return true; }, false);
    if (!started) done(false);
  });
  pending.set(id, p);
  return p;
}

// Resolves 'rewarded' | 'shown' | 'dismissed' | 'error'.
function show(id, wantReward) {
  loaded.delete(id);
  beginFull();
  return new Promise((resolve) => {
    let rewarded = false, seen = false, finished = false, cleanup = () => {};
    const finish = (res) => {
      if (finished) return; finished = true; clearTimeout(guard);
      safe(() => cleanup());
      if (res === 'rewarded') tell('rewarded'); else if (res === 'shown' && seen) tell('interstitial');
      resolve(res);
      void preload(id);
      endFull();
    };
    const guard = setTimeout(() => { if (!seen) finish('error'); }, 10000);
    const started = safe(() => {
      cleanup = showFullScreenAd({
        options: { adGroupId: id },
        onEvent: (e) => {
          if (e.type === 'show' || e.type === 'impression') seen = true;
          else if (e.type === 'userEarnedReward') rewarded = true;
          else if (e.type === 'dismissed') finish(wantReward ? (rewarded ? 'rewarded' : 'dismissed') : 'shown');
          else if (e.type === 'failedToShow') finish('error');
        },
        onError: () => finish('error'),
      });
      return true;
    }, false);
    if (!started) finish('error');
  });
}

/* ---------------- public ---------------- */
let rewardBusy = null;
export function showRewarded() {
  if (rewardBusy) return rewardBusy;
  rewardBusy = (async () => {
    if (!opt.rewardedId || !fsSupported()) return false;
    beginFull(); // keep the banner off from load to show
    try {
      if (!(await preload(opt.rewardedId))) return false;
      return (await show(opt.rewardedId, true)) === 'rewarded';
    } finally { endFull(); }
  })().catch(() => false).finally(() => { rewardBusy = null; });
  return rewardBusy;
}

let lastInter = 0, interBusy = null;
export function showInterstitial() {
  if (interBusy) return interBusy;
  if (!opt.interstitialId) return Promise.resolve('skipped');
  if (Date.now() - lastInter < opt.minInterstitialGapMs) return Promise.resolve('skipped');
  if (!fsSupported() || !loaded.has(opt.interstitialId)) { void preload(opt.interstitialId); return Promise.resolve('skipped'); }
  lastInter = Date.now();
  interBusy = show(opt.interstitialId, false).then((r) => (r === 'error' ? 'error' : 'shown'), () => 'error').finally(() => { interBusy = null; });
  return interBusy;
}

export function startAds(options) {
  Object.assign(opt, options || {});
  setBannerH(0);
  const go = () => {
    ensureSlot();
    // Load the interstitial first (no banner yet), then attach the banner. Rewarded loads on demand.
    preload(opt.interstitialId).finally(() => mountBanner());
    if (fullBusy === 0) mountBanner();
  };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
}

export function adsState() {
  return { fullBusy, loaded: [...loaded], lastInter, bannerOn: !!(slot && slot.classList.contains('on')), slotAttached: !!(slot && slot.isConnected) };
}
