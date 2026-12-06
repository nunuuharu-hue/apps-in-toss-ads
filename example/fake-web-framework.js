/* Fake of the three exports toss-ads.js uses from @apps-in-toss/web-framework.
 * NOT the real SDK — just enough to run the example and the smoke test in a browser.
 * ?race=1 makes TossAds.initialize answer synchronously (the real app can answer before <body> exists). */
const race = /[?&]race=1/.test(location.search);
const AD_MS = 500;
window.__fake = { banners: 0, destroyed: 0, shows: [], loads: [] };

const sup = (fn) => { fn.isSupported = () => true; return fn; };

export const TossAds = {
  initialize: sup(({ callbacks }) => { if (race) callbacks.onInitialized(); else setTimeout(callbacks.onInitialized, 100); }),
  attachBanner(id, el, o) {
    window.__fake.banners++;
    const b = document.createElement('div');
    b.textContent = 'FAKE BANNER ' + id;
    b.style.cssText = 'height:100%;display:flex;align-items:center;justify-content:center;background:#2a5;color:#fff;font:14px sans-serif';
    el.appendChild(b);
    setTimeout(() => o.callbacks.onAdRendered && o.callbacks.onAdRendered(), 50);
    return { destroy() { window.__fake.destroyed++; b.remove(); } };
  },
};

export const loadFullScreenAd = sup(({ options, onEvent }) => {
  window.__fake.loads.push(options.adGroupId);
  const t = setTimeout(() => onEvent({ type: 'loaded' }), 150);
  return () => clearTimeout(t);
});

export const showFullScreenAd = sup(({ options, onEvent }) => {
  window.__fake.shows.push(options.adGroupId);
  window.__fake.bannerDuringShow = !!document.querySelector('#toss-banner-slot-inner, .toss-banner-slot-inner div');
  const el = document.createElement('div');
  el.textContent = 'FAKE FULL-SCREEN AD';
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#222;color:#fff;font:bold 22px sans-serif';
  document.body.appendChild(el);
  onEvent({ type: 'show' }); onEvent({ type: 'impression' });
  setTimeout(() => {
    if (/reward/.test(options.adGroupId)) onEvent({ type: 'userEarnedReward' });
    el.remove();
    onEvent({ type: 'dismissed' });
  }, AD_MS);
  return () => {};
});
