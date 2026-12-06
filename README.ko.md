# apps-in-toss-ads

**앱인토스(토스 미니앱)** 웹게임에 배너·전면·보상형 광고를 붙이는 코드입니다. 공개 SDK [`@apps-in-toss/web-framework`](https://www.npmjs.com/package/@apps-in-toss/web-framework) 위에서 돕니다.

ES 모듈 하나(`toss-ads.js`)와 CSS 하나. [English README](README.md)

## 쓰는 법

```js
import { startAds, showInterstitial, showRewarded } from './toss-ads.js';

startAds({                         // 한 번만, 토스 앱 안에서만
  bannerId: '<배너 광고 그룹 id>',
  interstitialId: '<전면 광고 그룹 id>',
  rewardedId: '<보상형 광고 그룹 id>',
  minInterstitialGapMs: 180000,
});

const r = await showInterstitial();   // 'shown' | 'skipped' | 'error' — 기다리는 동안 게임을 멈추고 소리를 끈다
if (await showRewarded()) giveHint(); // userEarnedReward 뒤에만 true
```

```css
@import url('toss-ads.css');
#game { position: fixed; left: 0; right: 0; top: env(safe-area-inset-top, 0px);
        bottom: max(env(safe-area-inset-bottom, 0px), var(--toss-banner-h, 0px)); }
```

## 동작

- **배너**는 아래 고정 칸에. 높이를 `--toss-banner-h` 로 알리고, 광고가 없거나 실패하면 칸을 접고 `0px`.
- **전면·보상형**을 받거나 보여 주는 동안 배너를 떼고, 끝나면 다시 붙인다. 칸은 남겨 둬서 게임 화면이 들썩이지 않는다.
- **전면**은 미리 받아 둔 것이 있고 간격이 지났을 때만. 아니면 바로 `'skipped'` 를 돌려주고 다음 것을 받아 둔다 — 판이 광고 요청을 기다리지 않는다.
- **보상형**은 누를 때 받고, `dismissed` 전에 `userEarnedReward` 가 왔을 때만 `true`.
- 소리·입력은 건드리지 않는다. 멈춤은 게임이 정한다.

## 실제로 겪은 함정

모두 우리 미니앱 중 하나가 한 번 이상 그대로 출시했던 것들입니다.

- **`<body>` 전에 만든 배너 칸 → 배너 노출 0회.** SDK 초기화 콜백이 `<body>` 보다 먼저 올 수 있다. 옛 코드는 칸을 만들고 붙이기에 실패한 뒤 문서 밖의 칸을 계속 썼다. → `ensureSlot()` 이 `isConnected` 를 보고 `DOMContentLoaded` 뒤 다시 붙인다. 「배너가 안 보인다」면 콘솔 광고 실적부터 본다 — 노출 0 이면 숨은 게 아니라 아예 안 붙은 것.
- **광고를 볼 때마다 커지는 배너 칸.** `content-box` 에서 칸 높이(min-height + 안전 여백)를 재서 다시 넣으니 매번 커져 게임 화면이 4분의 1 줄었다. → `border-box`, 높이 고정.
- **`hidden` 으로 안 숨음.** 인라인 `display` 가 `[hidden]` 규칙을 이겨 빈 띠가 터치를 먹었다. → `#toss-banner-slot[hidden]{display:none!important}` 와 `.on` 클래스.
- **토스 안드로이드에서 배너가 붙은 채로는 전면·보상형 이벤트가 안 왔다.** 보상형 `loaded` 가 안 와서 보상형 수익 0. → 전면·보상형을 받거나 보여 주는 동안 배너를 뗀다.
- **`position: fixed` 자식은 줄인 틀을 안 따라온다.** 게임 틀을 배너만큼 줄여도 fixed UI 는 그대로라 대사·단추가 배너 밑에 깔린 채 출시된 적이 있다. 배너 위 끝보다 아래로 내려간 보이는 요소를 fixed 까지 모두 본다.
- **진짜 토스 웹뷰의 안전 여백·배너 높이**는 실기에서만 보인다. 예제·시험은 브라우저 배치만 본다.

## 확인한 것 / 안 한 것

- `test/smoke.mjs` — 헤드리스 크로미움에서 **가짜** SDK(`example/fake-web-framework.js`)로: 칸 붙음·높이 알림, 게임 영역이 배너 위 끝에서 끝남, 전면 미리 받기, 전면 중 배너 뗌, 간격 규칙, 보상 결과, 광고 뒤 배너 복귀·높이 그대로, 페이지 오류 0. `?race=1` 은 가짜 SDK 가 초기화에 즉시 답하게 한다.
- 같은 구조가 우리가 출시한 토스 미니앱들(SDK 3.x)에서 돈다.
- **이 파일은 정리한 사본**이라 가짜 SDK 로만 돌려 봤다. 실제 광고 송출, 안드로이드·iOS 웹뷰 동작, 안전 여백은 이 사본으로는 확인하지 않았다.

## 라이선스

MIT. 토스(비바리퍼블리카)와 관계없는 개인 저장소입니다.
