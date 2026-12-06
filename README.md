# apps-in-toss-ads

Banner, interstitial and rewarded ads for an **Apps in Toss** (토스 미니앱) web game, on top of the public SDK [`@apps-in-toss/web-framework`](https://www.npmjs.com/package/@apps-in-toss/web-framework).

One ES module (`toss-ads.js`) and one stylesheet. [한국어 README](README.ko.md)

## Use

```js
import { startAds, showInterstitial, showRewarded } from './toss-ads.js';

// Once, and only when running inside the Toss app.
startAds({
  bannerId: '<banner ad group id>',
  interstitialId: '<interstitial ad group id>',
  rewardedId: '<rewarded ad group id>',
  minInterstitialGapMs: 180000,
});

// Between rounds. Pause and mute the game while the promise is pending.
const r = await showInterstitial();   // 'shown' | 'skipped' | 'error'

// From a "watch an ad" button.
if (await showRewarded()) giveHint(); // true only after userEarnedReward
```

```css
@import url('toss-ads.css');
/* The slot already includes the bottom safe area, so shrink the game area by whichever is larger. */
#game { position: fixed; left: 0; right: 0; top: env(safe-area-inset-top, 0px);
        bottom: max(env(safe-area-inset-bottom, 0px), var(--toss-banner-h, 0px)); }
```

Ad group ids come from the Apps in Toss console. Options: `bannerOptions` (passed to `TossAds.attachBanner`), `bannerHeightVar` (default `--toss-banner-h`), `loadTimeoutMs`, `onImpression(kind)`.

## Behaviour

- **Banner** lives in its own fixed slot at the bottom. Its height goes to `--toss-banner-h`; on no-fill or failure the slot folds and the variable goes to `0px`.
- **Full-screen ads** (interstitial and rewarded) take the banner off while they load and show, and put it back afterwards. The slot itself stays, so the game area does not jump.
- **Interstitial** is shown only if one is already loaded and `minInterstitialGapMs` has passed. Otherwise the call returns `'skipped'` at once and the next one is loaded — a round never waits on an ad request.
- **Rewarded** loads on demand and resolves `true` only when the SDK sends `userEarnedReward` before `dismissed`.
- The module does not touch audio or input. Your game decides what "paused" means.

## Pitfalls we hit

Each of these shipped at least once in one of our mini-apps.

- **Banner slot created before `<body>` → zero banner impressions.** The SDK's initialise callback can arrive before `<body>` exists. The old code created the slot, failed to append it, and kept handing out the detached element. → `ensureSlot()` checks `isConnected` and retries after `DOMContentLoaded`. If banners "don't show", check the console's ad report first: 0 impressions means the banner never mounted, not that it is hidden.
- **Slot height growing after every ad.** With `content-box`, measuring the slot (min-height + safe-area padding) and feeding the value back made it grow each time, until the game was a quarter shorter. → The slot is `border-box` with a fixed height.
- **`hidden` did not hide the slot.** An inline `display` beat the browser's `[hidden]` rule and left an empty strip that ate taps. → `#toss-banner-slot[hidden] { display: none !important; }` and the `.on` class.
- **On Toss for Android, full-screen ad events did not arrive while a banner was attached.** Rewarded `loaded` never came, so rewarded revenue was zero. → The banner is destroyed while any full-screen ad loads or shows.
- **`position: fixed` children ignore a shrunk container.** Shrinking the game box by the banner height does not move fixed-position UI inside the game; one release had dialogue and buttons under the banner. Check every element that is visible below the banner's top edge, including fixed ones.
- **Safe areas and banner height in the real Toss web view** only show up on a device. The example and test check the layout in a browser, not in Toss.

## What is tested, and what is not

- `test/smoke.mjs` runs the example in headless Chromium with a **fake** SDK (`example/fake-web-framework.js`): slot attached and height published, game area ending at the banner's top edge, interstitial preloaded, banner off during a full-screen ad, gap rule, rewarded result, banner back with the same height, no page errors. `?race=1` makes the fake SDK answer its initialise call immediately.
  ```
  CHROME=/path/to/chrome node test/smoke.mjs
  ```
- The same structure runs in our released Toss mini-apps (SDK 3.x).
- **This file is a cleaned-up copy** and has been run only against the fake. Real ad delivery, Android/iOS web view behaviour and safe areas were not checked for this copy.

## License

MIT. Not affiliated with Toss / Viva Republica.
