import {
  fetchSelectPreviewPhotos,
  fetchSelectPhotos,
  fetchSelectSession,
  fetchWiderrufText,
  saveSelectRatings,
  submitSelectSession,
  updateSelectSession
} from '../../shared/api-select.js';
import {
  BASIC_10X15_ID,
  PRINT_NONE_ID,
  getProductIncludedPrintQuota,
  getProductIncludedPrintSummary,
  productHasFixedDeliverySpec,
  productHasIncludedPrints
} from '../../shared/product-delivery.js';
import {
  PRINT_METHOD_POINTS,
  getPrintTier,
  getPrintTierCopy
} from '../../shared/print-tier-copy.js';
import { createRequestId, escapeHtml } from '../../shared/utils.js';
import { PRINT_CATALOG, printCatalogName } from '../../shared/print-catalog.js';
import { calm, pen, stroke, swing, swingOnScroll, trackSteps } from '../../shared/wall.js';
import { getCopy, normalizeLang } from './i18n.js';
import { createViewer } from './viewer.js';

// ⚠ additional(추가 인화 단가)은 예약 안내용 shared/print-catalog.js 와 동일하게 유지할 것(값 변경 시 함께 수정).
const PRINT_OPTIONS = [
  { id: PRINT_NONE_ID, label: '출력 없음', retouched: 0, additional: 0 },
  { id: 'basic_10x15', label: '시그니처 10×15cm', retouched: 3, additional: 4 },
  { id: 'premium_10x15', label: '파인아트 10×15cm', retouched: 6, additional: 8 },
  { id: 'photocard_single', label: '포토카드 프린트 (단면)', retouched: 5, additional: 6 },
  { id: 'photocard_double', label: '포토카드 프린트 (양면)', retouched: 7, additional: 9 },
  { id: 'basic_a4', label: '시그니처 A4', retouched: 10, additional: 15 },
  { id: 'premium_a4', label: '파인아트 A4', retouched: 15, additional: 20 },
  { id: 'premium_a3', label: '파인아트 A3', retouched: 32, additional: 38 },
  { id: 'premium_a3plus', label: '파인아트 A3+', retouched: 41, additional: 48 },
  // 액자는 인화가 아니라 추가금 — 쿼터·크레딧 밖이고 원본/보정본 단가가 같다(서버 PRINT_LABELS 와 동일).
  { id: 'frame_a4', label: '액자 (A4 인화용 · 마운트 포함)', retouched: 29, additional: 29 },
  { id: 'frame_a3', label: '액자 (A3 인화용 · 마운트 포함)', retouched: 35, additional: 35 },
  // 대형은 견적형 — 금액 0 으로 요청만 받는다(희망 사이즈는 아래 자유입력으로 세션 메모에 남는다).
  { id: 'wallart_custom', label: '대형·특별 규격 (견적)', retouched: 0, additional: 0 }
];

// 등급 비교 카드용 대표 SKU — 등급 카피는 print-tier-copy.js 가 단일 소스라 getPrintTierCopy(id)로만 읽는다.
const PRINT_TIER_SAMPLE_ID = { signature: 'basic_10x15', fineart: 'premium_10x15' };
// 같은 사이즈의 시그니처 ↔ 파인아트 대응 SKU. 차액 표시(표시 전용)에만 쓰고 계산에는 관여하지 않는다.

// 인화 사이즈(mm) — 가장자리 프리뷰의 용지 비율 계산용 (인화앱 PRINT_SIZE_MM와 일치)
/* 서비스컷·보너스 크레딧(€3)에서 제외할 SKU — 액자는 인화가 아니라 완성품 추가금이다.
   ⚠ 서버 Code.gs selectPrintCreditExempt_ 와 규칙이 일치해야 한다(다르면 화면가≠청구가). */
/* 견적형(대형·특별 규격) — 금액이 아직 없고 희망 사이즈를 자유입력으로 받는다. */
function isQuotePrintId(printId) {
  return /^wallart_/.test(String(normalizePrintTypeId(printId) || ''));
}

function printCreditExempt(printId) {
  return /^frame_|^wallart_/.test(String(printId || ''));
}

const PRINT_SIZE_MM_V2 = {
  basic_10x15: [100, 150], premium_10x15: [100, 150],
  basic_a4: [210, 297], premium_a4: [210, 297],
  premium_a3: [297, 420], premium_a3plus: [329, 483],
  photocard_single: [55, 85], photocard_double: [55, 85],
};
function printAspect(printId) {
  const s = PRINT_SIZE_MM_V2[normalizePrintTypeId(printId)] || [100, 150];
  return s[0] / s[1]; // 세로 기준 w/h
}

/* 화면에 그리는 종이의 긴 변(px) — 큰 종이는 크게 그린다. PC 에서는 CSS 가 1.25배로 키운다 */
const PAPER_PX = { basic_10x15: 88, premium_10x15: 88, photocard_single: 62, photocard_double: 62, basic_a4: 112, premium_a4: 112, premium_a3: 130, premium_a3plus: 134, frame_a4: 122, frame_a3: 134, wallart_custom: 134 };

/* Keys are the wire values sent to the server; the visible label and help text
   are looked up per language in i18n.js. */
const PHOTOCARD_MODES = ['retouched', 'mixed', 'original'];

function photocardModeLabel(mode) {
  const c = copy();
  return mode === 'mixed' ? c.pcModeMixed : mode === 'original' ? c.pcModeOriginal : c.pcModeRetouched;
}

function photocardModeHelp(mode) {
  const c = copy();
  return mode === 'mixed' ? c.pcHintMixed : mode === 'original' ? c.pcHintOriginal : c.pcHintRetouched;
}

// 보정 선택과 출력 선택을 분리한 모델. 서버에 이 플래그를 함께 보낸다.
const SELECT_PRINT_MODEL = 'decoupled';

function getPrintOption(id) {
  const norm = normalizePrintTypeId(id);
  return PRINT_OPTIONS.find((item) => item.id === norm) || PRINT_OPTIONS[0];
}
function printNumKey(num) {
  return stripExt(String(num || '')).trim().toLowerCase();
}
// 출력 대상 사진이 보정 리스트에도 있으면 보정본 단가(retouched), 없으면 추가 인화가(additional).
function isRetouchedPhotoNum(num) {
  // 재주문은 이미 완성된 보정본을 다시 뽑는 것 — 전부 보정본가다(서버 _isReprintRow_ 와 동일 규칙).
  if (isReprintSession()) return true;
  const key = printNumKey(num);
  if (!key) return false;
  return state.photos.some((p) => printNumKey(p.num) === key);
}
// 출력 리스트를 순회하며 포함 쿼터를 사이즈별로 무료 소진하고, 각 행의 무료/과금 수량과 단가를 계산.
// 백엔드 computeSelectDecoupledPrints_ 와 동일한 규칙 (서버가 최종 판정).
/* 포함 쿼터 1장이 상쇄해 주는 금액 — 서버 selectQuotaCredit_ 와 동일 규칙.
   비교 맥락을 맞추려고, 그 행이 보정본이면 쿼터 SKU 의 보정본가를, 추가 인화면 추가 인화가를 쓴다. */
function getQuotaCreditValue(quotaId, isRetouched) {
  const opt = getPrintOption(quotaId);
  return isRetouched ? Number(opt.retouched) || 0 : Number(opt.additional) || 0;
}

function computePrintAnnotations() {
  const quota = getSessionIncludedPrintQuota().map((item) => ({ id: item.id, qty: Number(item.qty) || 0 }));
  // 서비스 컷: 서비스 슬롯 번호마다 인화 1건(1장)에 €3(시그니처 10×15 보정본가) 크레딧. 총 크레딧은 serviceCutCount로 상한.
  // 서버 computeSelectDecoupledPrints_ 와 완전히 동일한 규칙 — 유닛(장) 단위 적용 + 상한, 인화 행 순서대로 소진.
  const serviceCredit = {};
  state.photos.forEach((p) => {
    if (!p?.isService) return;
    const k = printNumKey(p.num);
    if (k) serviceCredit[k] = (serviceCredit[k] || 0) + 1;
  });
  let serviceCreditsRemaining = getServiceCutCount();
  /* 마케팅 동의 보너스 컷도 시그니처 10×15 인화 포함 (사장님 확정 2026-08-07).
     서버 computeSelectDecoupledPrints_ 와 같은 규칙 — 서비스 컷과 겹치지 않게 isService 를 뺀다
     (서비스 슬롯은 isBonus 도 true 라 안 빼면 한 장이 크레딧을 두 번 받는다). */
  const bonusCredit = {};
  state.photos.forEach((p) => {
    if (!p?.isBonus || p?.isService) return;
    const k = printNumKey(p.num);
    if (k) bonusCredit[k] = (bonusCredit[k] || 0) + 1;
  });
  let bonusCreditsRemaining = state.marketing === 'Y' ? getMarketingBonusCount() : 0;
  const basicPrintCredit = Number(getPrintOption('basic_10x15').retouched) || 0;
  /* 쿼터 배정은 행 순서와 무관해야 한다 — 서버 computeSelectDecoupledPrints_ 와 **동일한 2-pass**.
     그리디로 행마다 처리하면 같은 주문이 입력 순서에 따라 총액이 달라진다(파인아트10×15 가 A4 쿼터를 먼저 삼킴).
     ① 1차 전역 정확일치(무료) ② 2차 남은 장을 단가 높은 순으로 최대 크레딧 쿼터에 배정. */
  const rows = state.prints.map((print) => {
    const typeId = normalizePrintTypeId(print.printId);
    const option = getPrintOption(typeId);
    const qty = Math.max(1, Number(print.qty) || 1);
    const isRetouched = isRetouchedPhotoNum(print.photoNum);
    const unit = isRetouched ? Number(option.retouched) || 0 : Number(option.additional) || 0;
    return { print, typeId, option, qty, isRetouched, unit, numKey: printNumKey(print.photoNum) };
  });
  const units = [];
  rows.forEach((r, rowIndex) => {
    /* '출력 없음' 행은 아예 참여시키지 않는다 — 서버 computeSelectDecoupledPrints_ 도 print_none 을 건너뛴다.
       유닛으로 펼치면 단가 0이라 2차 배정에서 남은 포함 쿼터를 집어가고, 리뷰 화면에 그 빈 행이
       '포함'으로 표시된다(서버 청구엔 없는 항목). 금액은 0이라 총액으로는 드러나지 않는다. */
    if (r.typeId === PRINT_NONE_ID) return;
    // 포토카드는 포함 쿼터 대상 밖(사장님 확정 2026-07-26) — 쿼터를 소진하지도, 상쇄받지도 않고 항상 정가.
    // 서버 computeSelectDecoupledPrints_ 의 skipQuota 와 동일 규칙.
    const skipQuota = /^photocard_|^frame_|^wallart_/.test(r.typeId);   // 견적형도 쿼터 밖(서버와 동일)
    for (let k = 0; k < r.qty; k += 1) {
      units.push({ rowIndex, typeId: r.typeId, unit: r.unit, isRetouched: r.isRetouched, credit: 0, matched: false, skipQuota });
    }
  });
  units.forEach((u) => {
    if (u.skipQuota) return;
    const m = quota.find((q) => q.id === u.typeId && q.qty > 0);
    if (m) { m.qty -= 1; u.credit = u.unit; u.matched = true; }
  });
  units.filter((u) => !u.matched && !u.skipQuota)
    .slice()
    .sort((a, b) => b.unit - a.unit)
    .forEach((u) => {
      let best = null;
      let bestCredit = -1;
      quota.forEach((q) => {
        if (!(q.qty > 0)) return;
        const c = getQuotaCreditValue(q.id, u.isRetouched);
        if (c > bestCredit) { bestCredit = c; best = q; }
      });
      if (best) { best.qty -= 1; u.credit = Math.max(0, bestCredit); u.matched = true; }
    });

  const acc = rows.map(() => ({
    includedQty: 0, quotaDiffQty: 0, quotaCredit: 0, amount: 0,
    serviceDiscount: 0, serviceCreditUnits: 0, bonusDiscount: 0, bonusCreditUnits: 0
  }));
  let chargedUnits = 0;
  let volumeBase = 0;   // 볼륨 할인이 걸리는 금액(액자 제외)
  // 서비스/보너스 크레딧은 서버와 같은 순서(행→장, 서비스 먼저)로 적용해야 결과가 일치한다.
  units.forEach((u) => {
    const r = rows[u.rowIndex];
    const a = acc[u.rowIndex];
    let unitCharge = u.matched ? Math.max(0, u.unit - u.credit) : u.unit;
    if (u.matched) {
      if (unitCharge <= 0) a.includedQty += 1;
      else { a.quotaDiffQty += 1; a.quotaCredit += u.credit; }
    }
    if (unitCharge > 0 && r.numKey && serviceCredit[r.numKey] > 0 && serviceCreditsRemaining > 0 && !printCreditExempt(r.typeId)) {
      const disc = Math.min(unitCharge, basicPrintCredit);
      if (disc > 0) {
        unitCharge = Math.max(0, unitCharge - disc);
        a.serviceDiscount += disc;
        a.serviceCreditUnits += 1;
        serviceCredit[r.numKey] -= 1;
        serviceCreditsRemaining -= 1;
      }
    }
    if (unitCharge > 0 && r.numKey && bonusCredit[r.numKey] > 0 && bonusCreditsRemaining > 0 && !printCreditExempt(r.typeId)) {
      const disc = Math.min(unitCharge, basicPrintCredit);
      if (disc > 0) {
        unitCharge = Math.max(0, unitCharge - disc);
        a.bonusDiscount += disc;
        a.bonusCreditUnits += 1;
        bonusCredit[r.numKey] -= 1;
        bonusCreditsRemaining -= 1;
      }
    }
    // 볼륨 할인 기준 장수 — 최종적으로 돈이 붙는 장만. 액자는 인화가 아니라 제외(서버와 동일).
    if (unitCharge > 0 && !printCreditExempt(r.typeId)) { chargedUnits += 1; volumeBase += unitCharge; }
    a.amount += unitCharge;
  });

  const result = rows.map((r, idx) => {
    const a = acc[idx];
    return {
      option: r.option, qty: r.qty, isRetouched: r.isRetouched, unit: r.unit,
      includedQty: a.includedQty, chargedQty: r.qty - a.includedQty,
      quotaDiffQty: a.quotaDiffQty, quotaCredit: a.quotaCredit,
      amount: a.amount, serviceDiscount: a.serviceDiscount, serviceCreditUnits: a.serviceCreditUnits,
      bonusDiscount: a.bonusDiscount, bonusCreditUnits: a.bonusCreditUnits
    };
  });
  result.chargedUnits = chargedUnits;   // 배열에 부착 — 호출부가 볼륨 할인 계산에 쓴다
  result.volumeBase = volumeBase;       // 액자를 뺀 할인 대상 금액 (서버 _volPrintBase 와 같은 규칙)
  result.quotaLeft = quota;             // 배정이 끝나고도 남은 포함 수량 — 다른 사이즈로 바꿔 쓴 것도 쓴 것이다
  return result;
}
/* 상품에 들어 있는 인화를 몇 장 썼는지. 서비스 컷·보너스 컷에는 사진마다 10×15 한 장이 따로 붙는다 */
/* 포함 수량 가운데 쓴 것과 남은 것. 큰 사이즈로 바꾸면서 차액을 덜어 준 것도 쓴 것이다(그걸 '남았다'고 하면 한 장 더 무료인 줄 안다) */
function getPrintQuotaSummary() {
  const left = computePrintAnnotations().quotaLeft;
  return getSessionIncludedPrintQuota().map((q, i) => {
    const total = Number(q.qty) || 0, remaining = left[i].qty;
    return { id: q.id, label: printOptionLabel(getPrintOption(q.id)), total, used: total - remaining, remaining };
  });
}
function renderPrintQuota() {
  const c = copy(), anns = computePrintAnnotations(), size = printOptionLabel(getPrintOption(BASIC_10X15_ID));
  const filled = (service) => state.photos.filter((p) => p.isBonus && !!p.isService === service && String(p.num || '').trim()).length;
  const rows = getPrintQuotaSummary().map((q) => [q.label, q.used, q.total]);
  if (filled(true)) rows.push([`${c.badgeService}, ${size}`, anns.reduce((n, a) => n + a.serviceCreditUnits, 0), filled(true)]);
  if (filled(false) && state.marketing === 'Y') rows.push([`${c.badgeBonus}, ${size}`, anns.reduce((n, a) => n + a.bonusCreditUnits, 0), filled(false)]);
  els.printQuota.innerHTML = rows.length
    ? `<div class="quota"><b>${escapeHtml(c.quotaTitle)}</b><ul>${rows.map(([label, used, total]) => `<li><span>${escapeHtml(label)}</span><span>${used} / ${total}</span></li>`).join('')}</ul><p class="fine">${escapeHtml(c.quotaCopy)}</p><p class="fine">${escapeHtml(c.quotaSwap)}</p></div>`
    : `<div class="quota"><p class="fine">${escapeHtml(isReprintSession() ? c.reprintPickupOnly : c.quotaNoneCopy)}</p></div>`;
}

/* ===== 출력 재주문 모드 =====
 * 촬영이 끝난 고객이 나중에 인화만 더 주문하는 세션이다. 보정이 없고 포함 쿼터도 0 이다.
 * 판별은 세션의 itemGroup 이 'reprint' 인지로 한다 — 서버는 이미 이 값을 payload 에 실어 보내고
 * (Code.gs:24792), getSelectProductKey_ 가 이 그룹을 매칭하지 못해 쿼터가 자동으로 0 이 된다.
 * 쿼터 0 을 스위치로 쓰면 안 된다 — 쿼터 없는 정상 상품(op 등)이 이미 존재한다.
 * v1 은 픽업 전용이다(사장님 확정 2026-09-10). 우편 실비 청구는 A3 우편 요금 실측 후. */
function isReprintSession() {
  return String(state.session?.itemGroup || '').trim().toLowerCase() === 'reprint';
}
/* ===== 출력 없는 세션(마이리얼트립) =====
 * 사장님 확정(2026-09-29): 마이리얼트립 촬영은 출력(인화) 옵션이 없다 — 보정할 사진만 고른다.
 * 정본은 서버 printsDisabled(셀렉 촬영종류·상품 + 예약 결제수단 — 결제수단만 MRT 인 snap 행이 있다).
 * 서버가 그 값을 아직 안 보낼 때(셔틀 배포 전)만 이름으로 짐작한다. 서버도 제출을 막는다. */
function isNoPrintSession() {
  const session = state.session;
  if (!session || isReprintSession()) return false;
  if (Object.prototype.hasOwnProperty.call(session, 'printsDisabled')) return session.printsDisabled === true;
  return /myrealtrip|my real trip|마이리얼트립/i.test(`${session.itemGroup || ''} ${session.product || ''}`);
}
/* 세션에 맞는 문구 — 재주문이면 '…Reprint', 인화가 없는 세션이면 '…NoPrint' 를 먼저 찾는다 */
function npKey(key) {
  const c = copy(), own = isReprintSession() ? `${key}Reprint` : isNoPrintSession() ? `${key}NoPrint` : key;
  return c[own] !== undefined ? own : key;
}
const GALLERY_INITIAL_RENDER = 36;
const GALLERY_RENDER_INCREMENT = 60;
const GALLERY_BATCH_SIZE = 300;
const GALLERY_BATCH_DELAY_MS = 120;
const GALLERY_CACHE_VERSION = 'batch-300-v1';
const MAIL_POSTAL_CITY_PATTERN = /(?:^|[\s,])(?:[A-Z]{1,3}-)?\d{4,5}\s+[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F0-9 .'\-()/]{1,}/i;

const LANG_STORAGE_KEY = 'studio-mean-lang';

function readStoredLang() {
  try {
    return normalizeLang(globalThis.localStorage?.getItem(LANG_STORAGE_KEY));
  } catch {
    return '';
  }
}

const state = {
  express: false,   // 급행(셀렉 때) 선택 — 판매 여부·요금은 session.express(서버 정본)
  sessionId: new URLSearchParams(globalThis.location.search).get('id') || '',
  lang: normalizeLang(new URLSearchParams(globalThis.location.search).get('lang')) || readStoredLang() || 'ko',
  /* true once the customer picks a language by hand — stops the session's
     booking language from overriding their choice on a later render. */
  langChosen: !!normalizeLang(new URLSearchParams(globalThis.location.search).get('lang')) || !!readStoredLang(),
  testMode: new URLSearchParams(globalThis.location.search).get('test') === '1',
  previewMode: new URLSearchParams(globalThis.location.search).get('preview') === '1',
  previewFolder: new URLSearchParams(globalThis.location.search).get('folder') || '',
  session: null,
  photos: [],
  kept: new Map(),         // 목록에서 뺀 사진의 요청·동그라미·인원 — 다시 담으면 돌아온다
  prints: [],
  photocard: defaultPhotocardSelection(),
  marketing: '',
  deliveryMethod: '',
  pickupDate: '',          // 옛 흐름에서 이미 잡힌 픽업 시간 — 안내문에만 쓴다
  pickupTime: '',
  mailName: '',
  mailAddress: '',
  editMode: false,
  selectRequestId: null,   // 같은 제출 시도의 재클릭에 재사용하는 서버 중복 가드 키(입력이 바뀌면 updateSubmitState 가 버린다)
  selectPayloadSig: '',    // 위 id 를 만들 때의 입력 지문 — 단계 이동·언어 전환은 입력이 같으니 id 를 지키고, 지문이 다를 때만 버린다
  submitting: false,       // 전송 중(응답 대기) — 이 동안은 어떤 경로도 selectRequestId 를 버리지 않는다
  printsSeeded: false,
  leftOk: 0,               // '남은 보정 그대로 진행'을 고른 장수 — 같은 수를 두 번 묻지 않는다
  step: 0,
  scroll: {},              // 단계별로 보던 자리 — 뒤로 오면 그 자리에서 이어 본다
  submitted: false,
  survey: { skin: 3, face: 3, body: 3, tone: 3, keep: [], note: '' },   // 보정 방향 설문(1~5, 3=표준) — 2026-10-15
  gallery: {
    loaded: false,
    loading: false,
    failed: '',             // 불러오지 못했을 때의 이유(언어를 바꾸면 다시 그린다)
    prefetch: null,         // boot 가 세션 조회와 동시에 띄운 첫 배치 약속(takeGalleryPrefetch 가 소비)
    photos: [],
    byKey: new Map(),
    filter: '',
    starFilter: 'all',
    ratings: new Map(),     // key: stripExt(name) -> star (1~5)
    filteredList: [],
    renderCount: GALLERY_INITIAL_RENDER,
    warmupStarted: false,
    loadedLimit: 0,
    loadedBatches: 0,
    nextCursor: '',
    fullLoaded: false,
    hasMore: false
  }
};
const $ = (id) => document.getElementById(id);

const els = {
  ...Object.fromEntries([
    'loadingScreen', 'note', 'navBack', 'rail', 'errorPanel', 'errorMessage', 'donePanel', 'doneTitle', 'doneBody', 'doneDriveBtn', 'doneZips', 'appPanel',
    'helloWall', 'welcomeTitle', 'welcomeSub', 'moreBox', 'reprintIntroBox', 'galleryBtn', 'sessionSummary', 'processRetouch', 'process2Text', 'processPrint', 'process3Text', 'process4Text', 'zipDownloadPanel', 'driveLink',
    'colsLess', 'colsMore', 'gallerySearch', 'gallerySelectDownloadAllBtn', 'galleryStarredListBtn', 'galleryStatus', 'galleryLoadingHint', 'galleryGrid', 'galleryEnd',
    's2Title', 'hooks', 'photoCounter', 'photoCounterSub', 'extraCost', 'starShelf', 'shelfTitle', 'pickRetouchBtn', 'pickGrid', 'requestBox', 'allBasicBtn', 'photoList', 'addPhotoBtn',
    'marketingBox', 'marketingCopy', 'marketingYesCard', 'marketingYesBonusLabel', 'marketingNoCard', 'marketingNoLabel', 'photocardBox',
    's3Copy', 'printList', 'addPrintBtn', 'printQuota', 'printVolumeNote', 'printPriceGuide', 'cropNoteBody',
    'submitHint', 'reviewRetouchBlock', 'reviewPhotos', 'reviewLeft', 'reviewPhotocardBlock', 'reviewPhotocard', 'reviewPrintBlock', 'reviewPrints', 'reviewMarketingBlock', 'reviewMarketing',
    'deliveryReviewBlock', 'framePickupOnlyNote', 'deliveryPickupCard', 'deliveryMailCard', 'pickupExistingLine', 'mailAddressBox', 'mailNameInput', 'mailAddressInput', 'reprintPickupBox',
    'reviewDue', 'expressBox', 'expressRow', 'expressInput', 'expressLabel', 'expressNote', 'orderLines', 'vatNote', 'reviewTotal',
    'orderLegalBox', 'earlyStartWhy', 'earlyStartRetouchRow', 'earlyStartRetouchInput', 'earlyStartRetouchText', 'printNoWiderrufNote', 'widerrufInfoLink', 'submitBtn',
    'successPanel', 'doneWall', 'successTitle', 'successCopy', 'successDue', 'successLeft', 'successNext', 'successGuide', 'successDriveLink',
    'stickyBar', 'stickyText', 'stickySub', 'stickyNext', 'footerWithdrawLink'
  ].map((id) => [id, $(id)])),
  banner: $('statusBanner'),
  langButtons: Array.from(document.querySelectorAll('.lang-btn')),
  starFilters: Array.from(document.querySelectorAll('[data-star-filter]')),
  stepPanels: Array.from(document.querySelectorAll('.step-panel'))
};

/* ---------------------------------------------------------------- i18n ----
 * Static copy is marked up in index.html and swapped here:
 *   data-i18n="key"                    -> textContent
 *   data-i18n-attr="attr:key,attr:key" -> attributes (placeholder, aria-label, title)
 * Everything else is drawn by the render functions, which rerenderForLang() runs again.
 */
function copy() {
  return getCopy(state.lang);
}

// 통신 오류는 코드(TIMEOUT·NETWORK·GATEWAY)로 현재 언어 문구를 찾고, 서버가 준 메시지(SERVER)는 그대로 쓴다.
// 예외: 서버 중복 가드(assertPublicRequestId_)의 영어 원문 'Duplicate submission' 은 고객 언어 문구(DUPLICATE)로 바꾼다.
function isDuplicateSubmit(error) {
  return /duplicate submission/i.test(String(error?.message || error || ''));
}
function errText(error) {
  if (isDuplicateSubmit(error)) return copy().apiError.DUPLICATE;
  return copy().apiError?.[error?.code] || error?.message || String(error);
}

function applyCopy() {
  const c = copy();
  document.documentElement.lang = state.lang;
  document.title = c.docTitle;
  state.photos.forEach((p) => { if (isBasicNote(p.note)) p.note = c.basicNote; });   // 단추로 넣은 '기본 보정'은 언어를 따라간다
  renderSurvey();   // 설문 행 글은 i18n 에서 그린다 — 언어 전환 때 다시
  /* site-analytics.js renders the cookie prompt before the session language is
     known, so tell it to re-apply its copy. */
  document.dispatchEvent(new CustomEvent('studiomean:langchange'));

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const value = c[npKey(el.dataset.i18n)];
    if (typeof value === 'string') el.textContent = value;
  });
  document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(',').forEach((pair) => {
      const [attr, key] = pair.split(':').map((part) => part.trim());
      const value = c[key];
      if (attr && typeof value === 'string') el.setAttribute(attr, value);
    });
  });
  if ($('previewBanner')) $('previewBanner').textContent = c.previewBanner;
  els.langButtons.forEach((button) => button.classList.toggle('active', button.dataset.lang === state.lang));
}

function setLang(lang) {
  const next = normalizeLang(lang);
  if (!next || next === state.lang) return;
  state.lang = next;
  state.langChosen = true;
  try {
    globalThis.localStorage?.setItem(LANG_STORAGE_KEY, next);
  } catch {
    // Ignore storage errors and keep the runtime language in memory.
  }
  applyCopy();
  rerenderForLang();
}

/* Re-runs the renderers that emit copy. Dynamic strings inside these
   still come from Korean literals in this file — migrating those is the
   next batch — but the static surface and anything already keyed updates. */
function rerenderForLang() {
  // 완료 화면은 state.session 없이 떠 있으므로 아래 가드보다 먼저 처리해야 언어 전환이 먹는다
  if (state.doneSession) { renderDoneScreen(); return; }
  if (!state.session) return;
  updateMarketingCopy();
  renderPriceGuide();
  renderCropNote();
  renderRetouchScopeNotice();
  renderZipDownloadPanel();
  updateGalleryLoadingNotice();
  if (state.gallery.photos.length) renderGallery();
  if (state.submitted) { drawSuccess(); return; }
  renderHello();
  renderStep();
  if (!state.submitting) els.submitBtn.textContent = submitButtonLabel();   // 보내는 중에는 onSubmit 이 진행 문구를 쥐고 있다
}

function wireLanguageSwitcher() {
  els.langButtons.forEach((button) => {
    button.addEventListener('click', () => setLang(button.dataset.lang));
  });
}

/* Deferred so the whole module body finishes evaluating first: boot() runs
   before the module-level consts below are initialised otherwise, which
   broke ?preview=1 (the customer path only survived because
   `await fetchSelectSession` happened to yield first). */
queueMicrotask(boot);

async function boot() {
  wireEvents();
  wireMarkEditor();
  wireSurvey();
  wireLanguageSwitcher();
  applyCopy();
  if (state.previewMode) {
    try {
      const mock = buildMockSession();
      mock.legal = await fetchWiderrufText().catch(() => null);
      hydrateSession(mock);
      showApp();
      showPreviewBanner();
    } catch (err) {
      console.error('[preview]', err);
      showError('미리보기 초기화 실패: ' + (err.message || err));
    }
    hideLoading();
    return;
  }
  if (!state.sessionId) {
    showError(copy().errNoSessionId);
    return;
  }
  try {
    /* 사진 목록(Drive 열거, 수 초)을 세션 조회와 **동시에** 시작한다 — loadGallery 가 첫 배치로 이 약속을 쓴다.
       sessionStorage 캐시가 있으면 서버에 갈 일이 없으니 시작하지 않는다. 실패는 loadGallery 쪽에서 재시도 버튼으로 흡수. */
    if (!readGalleryCache(getGalleryCacheKey())) {
      state.gallery.prefetch = fetchSelectPhotos(state.sessionId, { limit: GALLERY_BATCH_SIZE, recursive: true, cursor: '' });
      state.gallery.prefetch.catch(() => {});
    }
    const session = await fetchSelectSession(state.sessionId);
    /* 최종작업완료로 마감된 세션 — 오류가 아니라 '끝났습니다' 안내다.
       hydrate 하면 canEdit 이 없어 신규 제출 모드로 열리고, 고객이 다 채운 뒤 제출에서 거절당한다. */
    if (session?.finalLocked) {
      showDoneScreen(session);
      hideLoading();
      return;
    }
    hydrateSession(session);
    showApp();
  } catch (error) {
    console.error(error);
    showError(errText(error));
  }
  hideLoading();
}

function wireEvents() {
  /* 사진은 다 받은 뒤에 보이고, 받은 사진의 비율은 외워 둔다. load·error 는 위로 올라오지 않아 내려가는 길에서 잡는다 */
  document.addEventListener('load', (ev) => { if (ev.target.dataset?.ph) photoLoaded(ev.target); }, true);
  document.addEventListener('error', (ev) => { if (ev.target.dataset?.ph) photoFailed(ev.target); }, true);
  document.addEventListener('click', (ev) => {
    const go = ev.target.closest('[data-go]'), zoom = ev.target.closest('[data-zoom-key]');
    if (go) goStep(Number(go.dataset.go));
    else if (zoom) zoomFrom(zoom.dataset.zoomKey, zoom.dataset.zoomFrom);
  });
  $('noteClose').addEventListener('click', () => els.note.classList.remove('on'));
  $('ask').addEventListener('click', (ev) => { if (ev.target.id === 'ask') ev.target.close(); });   // 창 밖을 누르면 닫는다
  els.navBack.addEventListener('click', () => pageSteps.back(() => goStep(nextStep(-1))));
  els.stickyNext.addEventListener('click', () => goStep(nextTarget()));
  els.galleryBtn.addEventListener('click', () => goStep(1));
  els.addPhotoBtn.addEventListener('click', addPhotoRow);
  els.pickRetouchBtn.addEventListener('click', openRetouchPicker);
  els.allBasicBtn.addEventListener('click', () => { setAllBasic(); renderPhotos(); });
  els.gallerySearch.addEventListener('input', () => {
    state.gallery.filter = els.gallerySearch.value.trim().toLowerCase();
    state.gallery.renderCount = GALLERY_INITIAL_RENDER;
    renderGallery();
  });
  els.galleryLoadingHint.addEventListener('click', (ev) => { if (ev.target.closest('[data-gallery-retry]')) loadGallery({ force: true }); });
  els.gallerySelectDownloadAllBtn.addEventListener('click', downloadAllPhotos);
  els.galleryStarredListBtn.addEventListener('click', downloadStarredList);
  els.starFilters.forEach((btn) => btn.addEventListener('click', () => {
    state.gallery.starFilter = btn.dataset.starFilter;
    state.gallery.renderCount = GALLERY_INITIAL_RENDER;
    renderGallery();
  }));
  wireGallery();
  wirePick();
  wirePicker();
  wireViewer();
  wirePrints();
  els.submitBtn.addEventListener('click', onSubmit);
  document.querySelectorAll('input[name="marketing"]').forEach((input) => {
    input.addEventListener('change', () => setMarketing(input.value));
  });
  document.querySelectorAll('input[name="deliveryMethod"]').forEach((input) => {
    input.addEventListener('change', () => setDeliveryMethod(input.value));
  });
  els.mailNameInput.addEventListener('input', () => { state.mailName = els.mailNameInput.value; updateSubmitState(); });
  els.mailAddressInput.addEventListener('input', () => { state.mailAddress = els.mailAddressInput.value; updateSubmitState(); });
  // 조기 이행 체크는 제출 payload 에 실린다 — 바뀌면 새 제출 시도(updateSubmitState 가 requestId 를 버린다)
  els.earlyStartRetouchInput.addEventListener('change', updateSubmitState);
  els.expressInput.addEventListener('change', () => { state.express = !!els.expressInput.checked; renderOrder(); });
  document.addEventListener('keydown', onKey);
  swingOnScroll();
}

/* 휴대폰의 '뒤로'는 앞 단계로 간다. 창이 떠 있으면 창만 닫는다 */
const pageSteps = trackSteps((n) => {
  const open = document.querySelector('dialog[open]');
  if (open) { open.close(); return true; }
  goStep(n - 1);
  return false;
});

function showError(message) {
  els.errorPanel.classList.remove('hidden');
  els.errorMessage.textContent = message;
  els.appPanel.classList.add('hidden');
  hideLoading();
}

/* 마감된 세션의 완료 화면 — 고객 입장에선 잘못된 게 아니라 다 끝난 것이다. */
function showDoneScreen(session) {
  state.doneSession = session;
  // 세션 언어로 먼저 맞춘다(고객이 URL/저장값으로 직접 고른 경우는 그쪽이 우선).
  if (!state.langChosen) {
    const sessionLang = normalizeLang(session.lang);
    if (sessionLang && sessionLang !== state.lang) {
      state.lang = sessionLang;
      applyCopy();
    }
  }
  els.donePanel.classList.remove('hidden');
  renderDoneScreen();
}

function renderDoneScreen() {
  const session = state.doneSession;
  const c = copy();
  /* 수령 여부를 단정하지 않는다 — 어드민에서 '출력 → 최종작업완료'로 먼저 마감하는 경우가 있어,
     아직 찾아가지 않은 고객에게 '수령하셨습니다'라고 말하면 거짓말이 된다. */
  els.doneTitle.textContent = c.doneTitle;
  els.doneBody.textContent = String(session.handoverAt || '').trim() ? c.doneBodyHandedOver : c.doneBody;
  const link = String(session.driveLink || '').trim();
  els.doneDriveBtn.classList.toggle('hidden', !link);
  if (link) {
    els.doneDriveBtn.href = link;
    els.doneDriveBtn.textContent = c.doneDrive;
  }
  /* 마감 후 원본 수령 — 서버가 finalLocked 페이로드에도 zips 를 실어 보내는 이유가 이 화면이다.
     Drive 폴더 일괄 다운로드는 2GB대에서 깨지므로, 압축본이 연결돼 있으면 여기에도 목록을 그린다. */
  const zips = Array.isArray(session.zips) ? session.zips : [];
  els.doneZips.classList.toggle('hidden', !zips.length);
  els.doneZips.innerHTML = zips.length ? `<h2>${escapeHtml(c.zipListTitle(zips.length))}</h2>${zipRowsHtml(zips)}` : '';
}

function showApp() {
  els.errorPanel.classList.add('hidden');
  els.appPanel.classList.remove('hidden');
  showStep(0);
  scheduleGalleryWarmup();
}

function hideLoading() {
  els.loadingScreen.classList.add('hidden');
}

function hydrateSession(session) {
  state.session = session;
  state.express = !!session?.express?.atSelect;
  applyReprintUi();   // 보정 단계가 없는 세션
  applyNoPrintUi();   // 출력 단계가 없는 세션(마이리얼트립)
  /* 예약할 때의 언어로 연다. 주소(?lang=)나 전에 직접 고른 언어가 먼저다. 인화 없는 세션·재주문의 문구도 여기서 바뀐다(npKey) */
  if (!state.langChosen) state.lang = normalizeLang(session.lang) || state.lang;
  applyCopy();
  state.editMode = !!session.canEdit;
  state.marketing = session.bookingMarketing || session.existingMarketing || '';
  state.deliveryMethod = session.existingDeliveryMethod || '';
  if (session.existingPickupAt) {
    const [pickupDate = '', pickupTime = ''] = String(session.existingPickupAt).trim().split(' ');
    state.pickupDate = pickupDate;
    state.pickupTime = pickupTime;
  }
  state.printsSeeded = false;
  /* 별점(찜) 복원 (2026-08-10) — 서버에 디바운스 저장된 찜 목록. 재진입·제출 후 수정 모두
     전체 찜이 돌아온다(이전엔 보정 선택분만 5점으로 백필됐다). */
  state.gallery.ratings = new Map();
  const storedRatings = session.existingRatings;
  if (storedRatings && typeof storedRatings === 'object') {
    Object.keys(storedRatings).forEach((k) => {
      const star = Number(storedRatings[k]);
      const key = stripExt(String(k || '')).trim().toLowerCase();
      if (key && star >= 1 && star <= 5) state.gallery.ratings.set(key, Math.floor(star));
    });
  }
  state.mailName = String(session.existingMailName || session.name || '').trim();
  state.mailAddress = normalizeMailAddressText(session.existingMailAddress || session.bookingAddress || '');
  const existingPhotos = Array.isArray(session.existingPhotos) ? session.existingPhotos : [];
  state.photos = state.editMode ? existingPhotos.map(normalizePhoto) : [];
  state.survey = normalizeSurvey(state.editMode ? session.existingSurvey : null);   // 보정 방향 설문 복원(수정 모드)
  renderSurvey();
  const existingPrints = Array.isArray(session.existingPrints) ? session.existingPrints : [];
  state.prints = state.editMode
    ? buildDecoupledPrintsFromExisting(existingPhotos, existingPrints)
    : [];
  state.photocard = normalizePhotocardSelection(session.existingPhotocard || extractPhotocardFromPrints(existingPrints));
  if (isNoPrintSession()) { state.prints = []; state.photocard = normalizePhotocardSelection(null); }
  if (session.bookingMarketing === 'Y') state.marketing = 'Y';
  syncMarketingBonusRows();
  syncServiceCutRows();
  state.unusedAtLoad = unusedFreeRetouch() + countUnusedServiceSlots();   // 기한이 지난 뒤에는 이만큼은 더 쓸 수 없다
  loadRatios();
  renderRetouchScopeNotice();
  renderZipDownloadPanel();
  renderPriceGuide();
  renderCropNote();
  syncMarketingUi();
  if (state.session.withdrawUrl) els.footerWithdrawLink.href = `${state.session.withdrawUrl}&lang=${state.lang}`;
  // 갤러리 프리페치: 고객이 첫 화면을 읽는 동안 Drive 사진 목록(수 초)을 미리 받아 1단계가 바로 열린다(loadGallery 가드가 중복 호출 방지)
  setTimeout(() => {
    try { if (!state.gallery.loaded && !state.gallery.loading) loadGallery(); } catch (e) {}
  }, 250);
}

function getSessionProductInput(session = state.session) {
  return {
    itemGroup: session?.itemGroup || '',
    product: session?.product || '',
    id: session?.productId || session?.itemId || '',
    shootDate: session?.date || ''   // 2027년 촬영부터 프로필 포함 인화 +1 (product-delivery.js)
  };
}

/* ===== 여는 화면 ===== */
function renderHello() {
  const c = copy(), s = state.session, reprint = isReprintSession(), edit = state.editMode && !reprint;
  els.welcomeTitle.textContent = s.name ? c.greeting(s.name) : c.heroTitle;
  els.welcomeSub.textContent = edit ? c.welcomeSubEdit : reprint ? '' : c[npKey('heroLede')];
  els.sessionSummary.innerHTML = factRows().map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
  els.process2Text.textContent = c.process2(Number(s.baseRetouchCount || 0) + getServiceCutCount(), euro(s.retouchPrice));
  els.process3Text.textContent = getIncludedPrintSummary() ? c.process3 : c.process3Extra;
  els.process4Text.textContent = c[npKey('process4')];
  els.driveLink.classList.toggle('hidden', !s.driveLink);
  if (s.driveLink) els.driveLink.href = s.driveLink;
  els.galleryBtn.classList.toggle('hidden', !edit);
  const more = edit ? leftSentence() : '';
  els.moreBox.classList.toggle('hidden', !more);
  els.moreBox.textContent = more;
  renderRowWall(els.helloWall, wallPhotos(edit));
}

/* 이 촬영에 들어 있는 것 — 표 한 장으로 */
function factRows() {
  const c = copy(), s = state.session, service = getServiceCutCount(), rows = [];
  if (s.product) rows.push([c.sumProduct, s.product]);
  if (s.date) rows.push([c.sumDate, ymdFull(s.date)]);
  if (!isReprintSession()) {
    rows.push([c.sumBaseRetouch, c.photosUnit(s.baseRetouchCount || 0) + (service ? ` + ${c.sumServiceCutValue(service)}` : '')]);
    const summary = getIncludedPrintSummary();
    if (isNoPrintSession()) rows.push([c.sumPrints, c.sumPrintsFiles]);
    else if (summary) rows.push([c.sumPrints, summary]);
    else if (productHasFixedDeliverySpec(getSessionProductInput(s))) rows.push([c.sumPrints, c.sumPrintsNone]);
    rows.push([c.sumRetouchPrice, c.perPhoto(euro(s.retouchPrice))]);
  }
  if (s.extraInvoiceNumber) rows.push([c.sumExtraInvoice, s.extraInvoiceNumber]);
  if (s.deadline) rows.push([c.sumDeadline, ymdFull(String(s.deadline).slice(0, 10))]);
  return rows;
}

/* 레일에 걸 사진 — 낸 사람에게는 고른 사진, 처음 온 사람에게는 전체에서 고르게 뽑은 사진 */
function wallPhotos(chosenOnly) {
  const n = globalThis.innerWidth >= 900 ? 6 : globalThis.innerWidth >= 600 ? 4 : 3;
  const chosen = [...new Set([...chosenRows().map((p) => p.num), ...state.prints.map((p) => p.photoNum)].map(stripExt))].map((key) => state.gallery.byKey.get(key)).filter(Boolean);
  if (chosenOnly && chosen.length) return chosen.slice(0, n);
  const all = state.gallery.photos;
  return all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.floor((i + 0.5) * all.length / n)]);
}
function renderRowWall(box, photos) {
  const sig = photos.map(phKey).join();
  if (box.dataset.sig === sig) return;   // 같은 사진이면 다시 걸지 않는다(언어를 바꿀 때마다 흔들리지 않게)
  box.dataset.sig = sig;
  box.style.setProperty('--n', photos.length || 1);
  box.classList.toggle('late', !photos.length && !!state.gallery.failed);
  box.innerHTML = photos.map((p, i) => `<div class="hung" style="--i:${i};--rope:${[34, 54, 26, 46, 30, 50][i % 6]}px">${phHtml(p, '(min-width: 900px) 170px, 30vw')}</div>`).join('');
}

/* 돈 — 독일어는 "12,50 €", 한국어·영어는 "€12.50" */
function euro(value) {
  const v = money2(value), s = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return state.lang === 'de' ? `${s.replace('.', ',')} €` : `€${s}`;
}

/* Prices live in PRINT_OPTIONS above (billed values — do not move them).
   Display names come from shared/print-catalog.js, which already carries
   ko/en/de, so the label follows the customer's language. */
function printOptionLabel(option) {
  const item = PRINT_CATALOG.find((entry) => entry.id === option.id);
  return (item && printCatalogName(item, state.lang)) || option.label;
}

function getSelectablePrintOptions() {
  return PRINT_OPTIONS
    .filter((option) => option.id !== PRINT_NONE_ID)
    .map((option) => ({ ...option, label: printOptionLabel(option) }));
}

function getSessionIncludedPrintQuota(session = state.session) {
  if (isNoPrintSession()) return [];
  const validIds = new Set(PRINT_OPTIONS.map((option) => option.id));
  return getProductIncludedPrintQuota(getSessionProductInput(session))
    .filter((item) => validIds.has(item.id) && Number(item.qty) > 0)
    .map((item) => ({ id: item.id, qty: Number(item.qty) || 0 }));
}

function getIncludedPrintSummary(session = state.session) {
  if (isNoPrintSession()) return '';   // 결제수단만 MRT 인 스냅 상품도 이름으로는 출력 포함 상품이다 — 정본은 printsDisabled
  return getProductIncludedPrintSummary(getSessionProductInput(session), state.lang);
}

function normalizePhoto(photo) {
  const isBonus = !!photo?.isBonus;
  // 서비스 컷: 저장된 isService 또는 source==='service' 로 식별 (무료 보정 슬롯, isBonus=true 로 과금 제외).
  const isService = !!photo?.isService || String(photo?.source || '') === 'service';
  // 기존 데이터 호환: source가 없으면 서비스→service, 보너스→bonus, 아니면 manual
  const source = photo?.source || (isService ? 'service' : isBonus ? 'bonus' : 'manual');
  return {
    num: String(photo?.num || ''),
    note: stripMarkLines(String(photo?.note || '')),   // 서버가 메모 끝에 붙인 '◎①…' 표시 줄은 화면에서 떼고, 제출 때 다시 만든다
    marks: normalizeMarks(photo?.marks),
    persons: normalizePersons(photo?.persons),
    printType: normalizePrintTypeId(photo?.printType),
    isBonus,
    isService,
    source
  };
}

/* ===== 보정 위치 표시(동그라미) — 사장님 확정 2026-10-12 =====
 * 한 장에 동그라미 최대 12개. 좌표·반지름은 사진 가로 기준 % 라 화면 크기와 무관하다.
 * 서버(normalizeSelectMarks_)가 같은 규칙으로 다시 자르고, 메모 끝에 '◎① 글 (위치)' 줄을 붙여
 * 메일·어드민·작업지시서가 그대로 읽는다. 화면은 그 줄을 떼고 marks 로 다시 그린다. */
const MARK_MAX = 12;
const MARK_LINE_RE = /^◎[①-⑫]/;
function normalizeMarks(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MARK_MAX).map((m) => ({
    x: Math.min(100, Math.max(0, Number(m?.x) || 0)),
    y: Math.min(100, Math.max(0, Number(m?.y) || 0)),
    r: Math.min(50, Math.max(1, Number(m?.r) || 5)),
    t: String(m?.t || '').trim().slice(0, 120)
  }));
}
function stripMarkLines(note) {
  return String(note || '').split('\n').filter((l) => !MARK_LINE_RE.test(l.trim())).join('\n').trim();
}
const MARK_NUMS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';
function markPosLabel(m) {
  const col = m.x < 33 ? 0 : m.x > 67 ? 2 : 1, row = m.y < 33 ? 0 : m.y > 67 ? 2 : 1;
  return (copy().markPos || [])[row * 3 + col] || '';
}
function markSummaryText(photo) {
  return (photo?.marks || []).map((m, i) => `${MARK_NUMS[i] || (i + 1)} ${m.t || markPosLabel(m)}`).join(' · ');
}
/* 표시가 있는 행은 요청사항 칸이 비어도 완성으로 본다(동그라미 글이 곧 요청) */
function photoHasRequest(photo) {
  return !!String(photo?.note || '').trim() || (photo?.marks || []).some((m) => String(m.t || '').trim());
}

/* ===== 다인 컷 보정 슬롯 (사장님 확정 2026-09-23) ==========================================
 * 프로필(prof)은 1인 기준 가격이라(pb 1장 / pbus 2장 / pp 3장) 한 컷에 여러 명이 나오면
 * 포함 보정 슬롯을 인원수만큼 쓴다 — 1인=1 · 2인=2 · 3인 이상=3. 초과분은 기존 추가보정 단가.
 * 스튜디오·스냅·웨딩·마이리얼트립은 장 단위 그대로.
 * ⚠ 서버 computeSelectExtraRetouch_ 가 청구 정본이다 — 여기는 표시 미러이므로 규칙을 같게 둘 것. */
function isPerPersonRetouchSession() {
  return String(state.session?.itemGroup || '').trim().toLowerCase() === 'prof' && !companionFee();
}
/* 백일·돌 프로필(사장님 확정 2026-12-02): 한 컷 = 보정 1장(아기 기준), 함께 나온 사람은 1명당 companionFee(€15).
   서버(selectCompanionFeeForRow_)가 세션에 companionFee 를 실어 줄 때만 켜진다 — 서버 computeSelectCompanionFee_ 미러. */
function companionFee() {
  return Number(state.session?.companionFee || 0);
}
function showPersonsPicker() {
  return isPerPersonRetouchSession() || companionFee() > 0;
}
const PERSONS_MAX = 6;
function normalizePersons(value) {
  const n = parseInt(value, 10);
  if (!(n > 1)) return 1;
  return n > PERSONS_MAX ? PERSONS_MAX : n;
}
function photoRetouchSlots(photo) {
  return isPerPersonRetouchSession() ? Math.min(3, normalizePersons(photo?.persons)) : 1;
}
// 이 컷에서 아기 말고 함께 나온 사람 수 — 서비스컷(스튜디오가 준 무료 컷)과 빈 행은 받지 않는다
function photoCompanions(photo) {
  if (!(companionFee() > 0)) return 0;
  if (!String(photo?.num || '').trim() && !String(photo?.note || '').trim()) return 0;
  if (photo?.isService) {
    // 서버 computeSelectCompanionFee_ 미러 — 서비스컷수까지만 면제(채워진 서비스 행 순서대로)
    const filledServiceBefore = state.photos.slice(0, state.photos.indexOf(photo))
      .filter((p) => p?.isService && (String(p?.num || '').trim() || String(p?.note || '').trim())).length;
    if (filledServiceBefore < getServiceCutCount()) return 0;
  }
  return normalizePersons(photo?.persons) - 1;
}
function companionTotals() {
  const fee = companionFee();
  const count = state.photos.reduce((sum, p) => sum + photoCompanions(p), 0);
  return { count, fee, amount: money2(count * fee) };
}

function normalizePrintTypeId(typeId) {
  return String(typeId || PRINT_NONE_ID).replace(/_(r|e)$/, '') || PRINT_NONE_ID;
}

function normalizePrint(print) {
  const resolvedId = resolvePrintId(print);
  return {
    photoNum: String(
      print?.photoNum ?? print?.photo ?? print?.num ?? print?.number ?? print?.photoNumber ?? ''
    ),
    printId: resolvedId,
    qty: Math.max(1, Number(print?.qty || 1) || 1),
    finish: (String(print?.finish || (print?.border ? 'border' : '')) === 'border') ? 'border' : 'full',
    note: String(print?.note || '')   // 견적형의 희망 사이즈 — 고칠 때 다시 적지 않게
  };
}

// 수정 모드 진입 시 기존 제출 데이터를 분리형 출력 리스트로 복원.
// - 신규(분리형) 데이터: existingPrints 가 이미 통합 리스트 → 그대로 사용
// - 레거시 데이터: 보정 사진에 붙어있던 printType 을 출력 행으로 승격 + 기존 추가 인화 병합
function buildDecoupledPrintsFromExisting(existingPhotos, existingPrints) {
  const fromPhotos = (existingPhotos || [])
    .filter((p) => !p?.isBonus && normalizePrintTypeId(p?.printType) !== PRINT_NONE_ID)
    .map((p) => ({ photoNum: String(p?.num || ''), printId: normalizePrintTypeId(p?.printType), qty: 1 }));
  const fromPrints = (existingPrints || [])
    .filter((print) => !isPhotocardFallbackPrint(print))
    .map(normalizePrint)
    .filter(hasMeaningfulPrint);
  return fromPhotos.concat(fromPrints);
}

function resolvePrintId(print) {
  const raw = String(
    print?.printId || print?.id || print?.printType || print?.type ||
    print?.paperType || print?.size || print?.label || ''
  ).replace(/_(r|e)$/, '').trim();
  if (!raw) return 'basic_10x15';
  const exact = PRINT_OPTIONS.find((item) => item.id === raw);
  if (exact) return exact.id;
  const normalized = raw.toLowerCase().replace(/\s+/g, '');
  const labelMatch = PRINT_OPTIONS.find((item) => {
    const itemLabel = item.label.toLowerCase().replace(/\s+/g, '');
    return itemLabel === normalized || itemLabel.includes(normalized) || normalized.includes(itemLabel);
  });
  return labelMatch ? labelMatch.id : 'basic_10x15';
}

function hasMeaningfulPrint(print) {
  return !!String(print?.photoNum || '').trim() || Math.max(1, Number(print?.qty || 1) || 1) > 0;
}

function defaultPhotocardSelection() {
  return { mode: 'retouched', frontNum: '', backNum: '', note: '' };
}

function normalizePhotocardSelection(value) {
  const fallback = defaultPhotocardSelection();
  if (!value || typeof value !== 'object') return fallback;
  const mode = PHOTOCARD_MODES.includes(String(value.mode || ''))
    ? String(value.mode)
    : fallback.mode;
  return {
    mode,
    frontNum: String(value.frontNum ?? value.front ?? '').trim(),
    backNum: String(value.backNum ?? value.back ?? '').trim(),
    note: String(value.note || '').trim()
  };
}

function hasIncludedPhotocard() {
  if (isNoPrintSession()) return false;
  if (state.session && state.session.hasPhotocard !== undefined) return state.session.hasPhotocard === true;
  if (state.session?.hasPhotocard === true) return true;
  const itemGroup = String(state.session?.itemGroup || '').toLowerCase().trim();
  const text = `${state.session?.product || ''} ${state.session?.itemGroup || ''}`.toLowerCase();
  return /포토카드|photocard|photo card|fotokarte/.test(text);
}

function textSuggestsNoPhysicalDelivery(text) {
  return /myrealtrip|my real trip|마이리얼트립|출력물\s*없음|인화\s*없음|프린트\s*없음|디지털\s*(전용|만|only)|파일\s*(전용|만)|digital\s*only|files?\s*only|no\s*prints?|prints?\s*not\s*included|without\s*prints?|ohne\s*(druck|ausdruck|abzug)|kein(?:e|en)?\s*(druck|ausdruck|abzug)|nur\s*(digital|datei|dateien)/i.test(String(text || ''));
}

function textSuggestsPhysicalDelivery(text) {
  return /출력|인화|프린트|우편발송|배송|print|prints|printed|druck|ausdruck|abzug|fotokarte|포토카드|photocard|photo card|10\s*[×x]\s*15|6\s*[×x]\s*4|a[34]\b/i.test(String(text || ''));
}

function sessionHasIncludedDeliveryOutput() {
  if (!state.session) return true;
  if (state.session.requiresDelivery === false) return false;
  if (state.session.requiresDelivery === true) return true;
  const input = getSessionProductInput();
  if (productHasFixedDeliverySpec(input)) return productHasIncludedPrints(input);
  const text = [
    state.session.itemGroup,
    state.session.product,
    state.session.productDescription,
    state.session.description
  ].join(' ');
  if (textSuggestsNoPhysicalDelivery(text)) return false;
  return textSuggestsPhysicalDelivery(text);
}

function hasRequestedDeliveryOutput() {
  return state.prints.some((print) => String(print?.photoNum || '').trim() || Number(print?.qty || 0) > 0)
    || hasIncludedPhotocard();
}

function requiresDeliverySelection() {
  /* 재주문 v1 은 픽업 전용이다 — 수령방식을 묻지 않는다(사장님 확정 2026-09-10).
     우편을 열려면 배송비 실비 청구가 먼저 필요하고, A3 우편 요금이 아직 미실측이다. */
  if (isReprintSession() || isNoPrintSession()) return false;
  return sessionHasIncludedDeliveryOutput() || hasRequestedDeliveryOutput();
}

function getIncludedPhotocardCount() {
  const product = String(state.session?.product || '').toLowerCase();
  return /가족사진|family photo|familienfoto|2장|2\s*(double|photo|포토카드|fotokarten)/.test(product) ? 2 : 1;
}

function getPhotocardModeLabel(mode = state.photocard.mode) {
  return photocardModeLabel(mode);
}

function getPhotocardPayload() {
  if (!hasIncludedPhotocard()) return null;
  const mode = PHOTOCARD_MODES.includes(state.photocard.mode)
    ? state.photocard.mode
    : 'retouched';
  return {
    type: 'double_sided',
    included: true,
    qty: getIncludedPhotocardCount(),
    mode,
    modeLabel: getPhotocardModeLabel(mode),
    frontNum: String(state.photocard.frontNum || '').trim(),
    backNum: String(state.photocard.backNum || '').trim(),
    note: String(state.photocard.note || '').trim()
  };
}

function isPhotocardFallbackPrint(print) {
  return !!print?.includedPhotocard || String(print?.printId || '') === 'included_photocard';
}

function extractPhotocardFromPrints(prints) {
  const found = (prints || []).find(isPhotocardFallbackPrint);
  return found?.photocard || null;
}

function getPhotocardPrintFallbackPayload() {
  const payload = getPhotocardPayload();
  if (!payload || state.session?.photocardSupported === true) return null;
  return {
    photoNum: copy().pcPhotoNumField(payload.frontNum || '-', payload.backNum || '-'),
    printId: 'included_photocard',
    qty: payload.qty,
    label: copy().pcPrintLabel(payload.modeLabel),
    price: 0,
    isRetouched: false,
    includedPhotocard: true,
    photocard: payload
  };
}

function getPhotocardWarning() {
  if (!hasIncludedPhotocard()) return '';
  const payload = getPhotocardPayload();
  if (!payload.frontNum || !payload.backNum) {
    return copy().errPhotocardSides;
  }
  return '';
}

function getPhotocardReviewText() {
  const payload = getPhotocardPayload();
  if (!payload) return '';
  const countText = payload.qty > 1 ? ` · ${copy().pcCount(payload.qty)}` : '';
  const noteText = payload.note ? ` · ${payload.note}` : '';
  return copy().pcReview(payload.modeLabel, countText, payload.frontNum || '-', payload.backNum || '-', noteText);
}

function normalizeMailAddressText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function normalizeMailNameText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function getMailNameForSubmission() {
  return normalizeMailNameText(state.mailName);
}

function getMailAddressForSubmission() {
  return normalizeMailAddressText(state.mailAddress);
}

function hasMailAddressPostalCity(value) {
  return MAIL_POSTAL_CITY_PATTERN.test(normalizeMailAddressText(value).replace(/\n/g, ' '));
}

function formatMailAddressForReview(value) {
  return normalizeMailAddressText(value).replace(/\n/g, ', ');
}

// 등급 비교 카드 — 두 등급은 시각적으로 대등해야 한다(우열 표현 금지). 카피는 전부 print-tier-copy.js 원문.
function printTierCardsHtml() {
  return ['signature', 'fineart'].map((tier) => {
    const card = getPrintTierCopy(PRINT_TIER_SAMPLE_ID[tier], state.lang);
    return card ? `<p class="tier"><b>${card.tierName}</b>${card.paperSpec}<br>${card.character}<br>${card.bestFor}</p>` : '';
  }).join('');
}

/* 모든 SKU 는 보정본가/원본가 2개다 — 하나만 보여 주면 문의만 만든다(2026-08-09). */
function renderPriceGuide() {
  const c = copy();
  const row = (cells, head = '') => `<div class="price-row${head}">${cells.map((x) => `<span>${escapeHtml(x)}</span>`).join('')}</div>`;
  els.printPriceGuide.innerHTML = printTierCardsHtml()
    + row([c.priceGuideHeadItem, c.priceGuideHeadRetouched, c.priceGuideHeadOriginal], ' head')
    + getSelectablePrintOptions().map((o) => row(isQuotePrintId(o.id) ? [o.label, '', c.printQuotePending] : [o.label, euro(o.retouched), euro(o.additional)])).join('');
}

function getMarketingBonusCount() {
  const raw = state.session?.marketingBonusCount;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 2;
}

/* ===== 사진 한 장 =====
   자르지 않는다. 비율은 받은 사진에서 재어 이 창이 열려 있는 동안 외워 두고, 아직 모르는 사진은 방금 받은 사진과 같다고 본다. */
const ratios = new Map();
const shown = new Set();   // 이미 한 번 보인 사진 — 다시 그려도 깜박이지 않는다
let lastRatio = 0.6667;
let ratioTimer = 0;
const phKey = (p) => p.id || p.name;
const ratioOf = (p) => ratios.get(phKey(p)) || lastRatio;
function loadRatios() {
  try { Object.entries(JSON.parse(globalThis.sessionStorage.getItem(`selectRatios:${state.sessionId}`)) || {}).forEach(([k, v]) => { if (v > 0) { ratios.set(k, v); lastRatio = v; } }); } catch { /* 저장된 것이 없다 */ }
}
function phHtml(p, sizes, tag = 'span', attrs = '', inner = '') {
  const seen = shown.has(phKey(p));
  return `<${tag} class="ph${seen ? ' on' : ''}" style="--r:${ratioOf(p)}" ${attrs}><img src="${escapeHtml(p.thumb)}" srcset="${escapeHtml(p.thumbSet || '')}" sizes="${sizes}" data-ph="${escapeHtml(phKey(p))}" data-fallback="${escapeHtml(p.fallback || '')}" alt="" draggable="false" loading="${seen ? 'eager' : 'lazy'}" decoding="${seen ? 'sync' : 'async'}" referrerpolicy="no-referrer">${inner}</${tag}>`;
}
function photoLoaded(img) {
  const key = img.dataset.ph, box = img.closest('.ph'), r = Math.round(img.naturalWidth / img.naturalHeight * 1e4) / 1e4;
  box?.classList.add('on');
  box?.classList.remove('bad');
  shown.add(key);
  if (!(r > 0) || ratios.get(key) === r) return;
  ratios.set(key, r); lastRatio = r;
  if (state.step === 3) paintPrints();   // 가로 사진이면 종이도 눕힌다
  document.querySelectorAll(`[data-ph="${CSS.escape(key)}"]`).forEach((im) => im.closest('.ph')?.style.setProperty('--r', r));
  clearTimeout(ratioTimer);
  ratioTimer = setTimeout(() => { try { globalThis.sessionStorage.setItem(`selectRatios:${state.sessionId}`, JSON.stringify(Object.fromEntries(ratios))); } catch { /* 저장 못 해도 된다 */ } }, 1000);
}
function photoFailed(img) {
  const fallback = img.dataset.fallback;
  if (fallback && !img.dataset.tried) { img.dataset.tried = '1'; img.removeAttribute('srcset'); img.src = fallback; return; }
  img.closest('.ph')?.classList.add('bad');
}
const ZOOM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5M10.500 7.500v6M7.500 10.500h6"/></svg>';

function makeBonusPhoto() {
  return { num: '', note: '', persons: 1, printType: PRINT_NONE_ID, isBonus: true, source: 'bonus' };
}

function syncMarketingBonusRows() {
  const bonusCount = getMarketingBonusCount();
  const isSeat = (photo) => photo.isBonus && !photo.isService;
  if (state.marketing === 'Y') {
    const have = state.photos.filter(isSeat).length;
    for (let i = have; i < bonusCount; i += 1) state.photos.push(makeBonusPhoto());
    for (let i = state.photos.length - 1, over = have - bonusCount; i >= 0 && over > 0; i -= 1) {
      if (isSeat(state.photos[i]) && isRetouchRowEmpty(state.photos[i])) { state.photos.splice(i, 1); over -= 1; }
    }
  } else if (state.marketing === 'N') {
    // 보너스 자리에 있던 사진은 버리지 않고 보통 자리로 옮긴다 — 비용이 생기면 화면이 바로 말한다(setMarketing)
    const moved = state.photos.filter((p) => isSeat(p) && !isRetouchRowEmpty(p)).map((p) => ({ ...p, isBonus: false, source: 'gallery' }));
    state.photos = state.photos.filter((p) => !isSeat(p));
    state.photos.splice(firstSeat(), 0, ...moved);
  }
}

/* 보너스·서비스 자리는 늘 목록 끝에 있다 */
function firstSeat() {
  const i = state.photos.findIndex((p) => p.isBonus);
  return i < 0 ? state.photos.length : i;
}

function getServiceCutCount() {
  const n = Number(state.session?.serviceCutCount);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/* ===== 보정 범위 안내 =====
 * 스냅 계열(야외/홈스냅 · 마이리얼트립)은 간단 보정(피부·미백·잔머리·옷 라인·색감)만 기본 포함.
 * 신체 합성·하늘 합성·의상 주름 제거 등 디테일 작업은 기본 범위 밖 — 접수 후 개별 안내.
 *
 * 2026-09-23: 프로필(prof)·스튜디오(stud)에도 안내를 띄운다. 프로필 고객이 얼굴 합성을
 * 요청한 사건(9/23)의 원인이 "이 안내가 스냅·마이리얼트립에만 떴다" 는 것이었다.
 * 다만 제외 목록은 **사장님이 확정한 3가지(합성 · 사람 제거 · 체형 합성)만** 쓴다 —
 * 스냅용 목록에 있는 '의상 주름 제거'까지 얹으면 스튜디오·프로필 상품이 약속하는 범위를
 * 임의로 좁히게 된다. 경고 정규식도 같은 이유로 '주름'을 뺀 좁은 쪽을 쓴다. */
const RETOUCH_SCOPE_SNAP_GROUPS = ['snap', '마이리얼트립'];
const RETOUCH_SCOPE_LIMITED_GROUPS = [...RETOUCH_SCOPE_SNAP_GROUPS, 'prof', 'stud'];
const RETOUCH_SCOPE_WARN_RE = /합성|하늘|스카이|sky|체형|몸매|다리\s*길|비율\s*보정|주름|사람\s*(제거|지워|삭제)|행인|인물\s*(제거|지워|삭제)|지워\s*주/i;
// 촬영군을 가리지 않고 기본 보정이 아닌 것만 — '주름'·'지워 주'(의상 주름 문맥) 제외
const RETOUCH_SCOPE_CORE_RE = /합성|하늘|스카이|sky|체형|몸매|다리\s*길|비율\s*보정|사람\s*(제거|지워|삭제)|행인|인물\s*(제거|지워|삭제)/i;

function sessionGroupKey() {
  return String(state.session?.itemGroup || '').trim().toLowerCase();
}
function isRetouchScopeLimited() {
  const g = sessionGroupKey();
  return RETOUCH_SCOPE_LIMITED_GROUPS.some((k) => g === k.toLowerCase());
}
// 스냅 계열이면 '간단 보정' 전문(全文), 그 외(prof·stud)는 합성류만 다루는 축약본
function isSnapScopeSession() {
  const g = sessionGroupKey();
  return RETOUCH_SCOPE_SNAP_GROUPS.some((k) => g === k.toLowerCase());
}
function retouchScopeWarnRe() {
  return isSnapScopeSession() ? RETOUCH_SCOPE_WARN_RE : RETOUCH_SCOPE_CORE_RE;
}

function retouchScopeNoticeHtml() {
  const c = copy();
  const snap = isSnapScopeSession();
  const items = (list) => `<ul>${list.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
  return `<summary>${escapeHtml(snap ? c.scopeTitle : c.scopeTitleCore)}</summary><p>${escapeHtml(snap ? c.scopeLead : c.scopeLeadCore)}</p>
    <h3>${escapeHtml(c.scopeInHead)}</h3>${items(c.scopeIn)}<h3>${escapeHtml(c.scopeOutHead)}</h3>${items(snap ? c.scopeOut : c.scopeOutCore)}<p class="last">${escapeHtml(c.scopeFoot)}</p>`;
}

function renderRetouchScopeNotice() {
  const limited = isRetouchScopeLimited();
  [$('retouchScopeBox'), $('retouchScopeBox2')].forEach((box) => {
    box.classList.toggle('hidden', !limited);
    box.innerHTML = limited ? retouchScopeNoticeHtml() : '';
  });
  // 정적 가이드의 "옷 주름 펴기" 예시는 **스냅** 기본 범위 밖 — 스냅에서만 허용 예시로 교체
  document.querySelectorAll('.ex-good-wrinkle').forEach((li) => { li.textContent = limited && isSnapScopeSession() ? copy().scopeSwapGood1 : copy().guideGood3; });
}

function retouchNotePlaceholder() {
  const c = copy();
  return isSnapScopeSession() ? c.notePlaceholderLimited : c.notePlaceholderFull;
}

function syncRetouchScopeHint(textarea) {
  if (!isRetouchScopeLimited()) return;
  const flagged = retouchScopeWarnRe().test(String(textarea.value || ''));
  const hint = textarea.parentElement.querySelector('.scope-hint');
  if (flagged && !hint) textarea.insertAdjacentHTML('afterend', `<p class="scope-hint">${escapeHtml(isSnapScopeSession() ? copy().scopeHint : copy().scopeHintCore)}</p>`);
  else if (!flagged && hint) hint.remove();
}

// 서비스 컷: 무료 보정 슬롯(디커플드 모델 — 출력 자동 포함 없음).
// isBonus=true 로 과금/기본장수에서 제외, isService=true 로 마케팅 보너스와 구분, source='service'.
function makeServicePhoto() {
  return { num: '', note: '', persons: 1, printType: PRINT_NONE_ID, isBonus: true, isService: true, source: 'service' };
}

// 어드민이 설정한 서비스컷수만큼 무료 슬롯 자동 유지 (0이면 아무 흔적 없음).
function syncServiceCutRows() {
  const desired = getServiceCutCount();
  const current = state.photos.filter((photo) => photo.isService).length;
  for (let i = current; i < desired; i += 1) state.photos.push(makeServicePhoto());
  if (current > desired) {
    let removeCount = current - desired;
    for (let i = state.photos.length - 1; i >= 0 && removeCount > 0; i -= 1) {
      const photo = state.photos[i];
      if (photo?.isService && !String(photo.num || '').trim() && !String(photo.note || '').trim()) {
        state.photos.splice(i, 1);
        removeCount -= 1;
      }
    }
  }
}

/* 무료 자리부터 쓴다 — 포함 장수를 넘긴 사진은 비어 있는 서비스 컷, 그다음 보너스 자리로 옮긴다.
   서비스 컷은 서버가 다른 사진에 돌려주지 않아 비워 두면 사라지고, 보너스 자리의 사진은 10×15 인화가 딸려 온다. 돈이 늘어나는 일은 없다. */
function settleRows() {
  const base = Number(state.session?.baseRetouchCount || 0);
  for (;;) {
    let used = 0, over = -1;
    state.photos.forEach((p, i) => { if (!p.isBonus && !isRetouchRowEmpty(p)) { used += photoRetouchSlots(p); if (used > base) over = i; } });
    let seat = state.photos.findIndex((p) => p.isService && isRetouchRowEmpty(p));
    if (seat < 0) seat = state.photos.findIndex((p) => p.isBonus && !p.isService && isRetouchRowEmpty(p));
    if (over < 0 || seat < 0) return;
    const { isService } = state.photos[seat];
    state.photos[seat] = { ...state.photos[over], printType: PRINT_NONE_ID, isBonus: true, isService, source: isService ? 'service' : 'bonus' };
    state.photos.splice(over, 1);
  }
}

/* 동의는 자유다(DSGVO Art. 7) — 안 하면 무엇이 달라지는지도 같은 크기로 말한다 */
function updateMarketingCopy() {
  const c = copy(), n = getMarketingBonusCount();
  els.marketingYesBonusLabel.textContent = n > 0 ? c.marketingYesNote(n) : '';
  els.marketingNoLabel.textContent = c.marketingNoNote;
  els.marketingCopy.textContent = state.session?.bookingMarketing === 'Y' ? c.marketingAlready : c.marketingCopy;
}

function setMarketing(value) {
  const before = getRetouchExtraCount();
  state.marketing = value;
  syncMarketingBonusRows();
  settleRows();
  syncMarketingUi();
  renderPick();
  updateSubmitState();
  const more = getRetouchExtraCount() - before;
  if (more > 0) setBanner(copy().bonusGone(more, euro(more * Number(state.session?.retouchPrice || 0))), 'success');
}

function syncMarketingUi() {
  /* 고르기 전에는 어느 쪽도 고른 것처럼 그리지 않는다. 예전엔 값이 비어 있어도 '미동의'를 체크해 그렸는데, 이미 체크된 라디오는 눌러도
     change 가 안 나서 state.marketing 이 빈 채로 남고 "먼저 선택해 주세요"로 막혔다(예약에 동의 값이 없는 세션, 2026-12-30 재현). */
  const value = state.marketing;
  document.querySelectorAll('input[name="marketing"]').forEach((input) => { input.checked = input.value === value; });
  els.marketingYesCard.classList.toggle('active', value === 'Y');
  els.marketingNoCard.classList.toggle('active', value === 'N');
  updateMarketingCopy();
}

function setDeliveryMethod(value) {
  state.deliveryMethod = requiresDeliverySelection() ? value : '';
  syncDeliveryUi();
  updateSubmitState();
}

/* 우편으로 보내지 않는 SKU — 액자·대형(유리 파손) + 파인아트 A3+(329×483, Brief 최대 353mm 초과).
   하나라도 담기면 우편 수령을 잠그고 픽업으로 고정한다(사장님 확정 2026-09-10).
   ⚠ 서버 validateSelectDelivery_ 에도 같은 목록이 있다 — 화면만 막으면 구 번들로 우편 주문이 들어온다.
   ⚠ 볼륨 할인 제외(printCreditExempt)와 **다른 목록**이다. A3+ 는 정상 인화라 할인은 받는다. */
const PICKUP_ONLY_RE = /^(frame_|wallart_|premium_a3plus$)/;
function orderHasPickupOnly() {
  return (state.prints || []).some((p) => PICKUP_ONLY_RE.test(normalizePrintTypeId(p && p.printId)));
}
function pickupOnlyLabels() {
  const seen = new Set();
  (state.prints || []).forEach((p) => {
    const id = normalizePrintTypeId(p && p.printId);
    if (PICKUP_ONLY_RE.test(id)) seen.add(getPrintOption(id).label);
  });
  return [...seen];
}

function syncDeliveryUi() {
  const c = copy(), required = requiresDeliverySelection(), pickupOnly = required && orderHasPickupOnly();
  if (!required) state.deliveryMethod = '';
  if (pickupOnly) state.deliveryMethod = 'pickup';
  const method = state.deliveryMethod;
  els.deliveryReviewBlock.classList.toggle('hidden', !required);
  els.framePickupOnlyNote.classList.toggle('hidden', !pickupOnly);
  if (pickupOnly) els.framePickupOnlyNote.textContent = c.pickupOnlyNote(pickupOnlyLabels().join(', '));   // 무엇 때문에 잠겼는지 말한다 — 이유 없이 우편이 막히면 고장으로 읽힌다
  document.querySelectorAll('input[name="deliveryMethod"]').forEach((input) => {
    input.disabled = pickupOnly && input.value !== 'pickup';
    input.checked = input.value === method;
  });
  els.deliveryMailCard.classList.toggle('is-disabled', pickupOnly);
  els.deliveryPickupCard.classList.toggle('active', method === 'pickup');
  els.deliveryMailCard.classList.toggle('active', method === 'mail');
  const booked = method === 'pickup' && state.pickupDate && state.pickupTime;
  els.pickupExistingLine.classList.toggle('hidden', !booked);
  els.pickupExistingLine.textContent = booked ? c.pickupExisting(`${ymdFull(state.pickupDate)} ${state.pickupTime}`) : '';
  els.mailAddressBox.classList.toggle('hidden', method !== 'mail');
  els.mailNameInput.value = state.mailName || '';
  els.mailAddressInput.value = state.mailAddress || '';
}

function getRegularPhotos() {
  return state.photos.filter((photo) => !photo.isBonus);
}

// 마케팅 보너스를 제외한 보정 선택 수가 기본 포함 장수를 초과하면 유료.
// 갤러리 별점 선택과 직접 추가 모두 같은 기준으로 계산한다.
/* 무료 한도 = 기본 포함 + **남는 마케팅 보너스** (서버 computeSelectExtraRetouch_ 와 동일 규칙).
 * 보너스 칸을 따로 채우지 않아도 기본 N + 보너스 M = N+M 장까지 무료다 — 종전엔 보너스 칸이
 * 비어 있는데 16번째 갤러리 선택에 +10€ 가 붙어 고객 혼란을 만들었다(2026-08-25 강예슬).
 * 채워진 보너스 행(num/note 있음)만 슬롯을 소비하고, 빈 행은 placeholder 로 무시한다. */
/* 보정 슬롯 배분 — 서버 computeSelectExtraRetouch_ 와 같은 규칙·순서(2026-12-10 사장님 확정: 서비스 칸 다인 컷은 1인분만 무료).
 * ① 서비스 행: 서비스컷 하나당 1슬롯 무료, 2~3인 컷의 나머지 인원은 유료 후보
 * ② 보너스 행(동의 시): 남은 보너스 슬롯만큼 무료, 넘치는 인원은 유료 후보
 * ③ 일반 행: 전부 유료 후보 ④ 기본 포함분 + 남은 보너스가 유료 후보를 앞에서부터 흡수
 * 빈 보너스·서비스 행은 슬롯을 쓰지 않는다(placeholder). */
function retouchAllocation() {
  const base = Number(state.session?.baseRetouchCount || 0);
  let serviceLeft = getServiceCutCount();
  let bonusLeft = state.marketing === 'Y' ? getMarketingBonusCount() : 0;
  const cand = state.photos.map((p) => {
    const has = String(p?.num || '').trim() !== '' || String(p?.note || '').trim() !== '';
    const slots = photoRetouchSlots(p);
    if (p?.isService) {
      if (!has) return 0;
      const free = serviceLeft > 0 ? 1 : 0;
      serviceLeft -= free;
      return slots - free;
    }
    if (p?.isBonus) {
      if (!has) return 0;
      const free = Math.min(bonusLeft, slots);
      bonusLeft -= free;
      return slots - free;
    }
    return slots;
  });
  const freeLimit = base + bonusLeft;
  let before = 0;
  const paid = cand.map((c) => {
    const p = Math.max(0, Math.min(c, before + c - freeLimit));
    before += c;
    return p;
  });
  const used = cand.reduce((a, b) => a + b, 0);
  return { cand, paid, freeLimit, used, extra: Math.max(0, used - freeLimit) };
}
/* 안 쓴 무료 보정(기본 포함 + 남은 보너스) — 2026-12-13 고객 신고: 포함 30+보너스 5인데 보너스 칸 3장만 내고 별점 62장은 신청으로 오해.
   막지는 않는다(적게 받는 것도 고객 선택) — 2단계·리뷰에서 알린다. */
function unusedFreeRetouch() {
  const a = retouchAllocation();
  return Math.max(0, a.freeLimit - a.used);
}

function getRetouchExtraCount() {
  return retouchAllocation().extra;
}

// 해당 사진 항목에서 유료로 넘어간 슬롯 수 (0 이면 전부 무료) — 서비스 칸 2인 컷이면 1인분이 유료로 보인다
function photoPaidSlots(photo, photoIndex) {
  return retouchAllocation().paid[photoIndex] || 0;
}

/* ===== 남은 보정 — 제출한 뒤 14일까지 더 고를 수 있다(사장님 2026-12-31) =====
   낸 세션의 날짜는 서버(session.moreUntil)가 정본이고, 처음 내는 세션은 오늘 내는 것으로 센다. */
const MORE_DAYS = 14;
function berlinYmd(days = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + days * 864e5));
}
function moreUntil() {
  return state.editMode ? String(state.session?.moreUntil || '').slice(0, 10) : berlinYmd(MORE_DAYS);
}
function moreClosed() {
  const until = moreUntil();
  return state.editMode && !!until && berlinYmd() > until;
}
const chosenRows = () => state.photos.filter((p) => !isRetouchRowEmpty(p));

/* 지금까지 고른 것 — 제목·레일·아래 막대·묻는 창이 모두 이 숫자를 쓴다. unused 는 안 쓴 무료 보정, left 는 아직 고를 수 있는 것(기한이 지나면 0) */
function pickState() {
  const base = Number(state.session?.baseRetouchCount || 0), bonus = state.marketing === 'Y' ? getMarketingBonusCount() : 0;
  const total = base + getServiceCutCount() + bonus, unused = unusedFreeRetouch() + countUnusedServiceSlots();
  return { base, total, unused, left: moreClosed() ? 0 : unused, used: total - unused, chosen: chosenRows().length, extra: getRetouchExtraCount() };
}

/* "포함된 7장 중 4장을 골랐습니다. 남은 3장은 …까지" — 첫 화면·확인·끝 화면·묻는 창이 같은 문장을 쓴다 */
function leftSentence(until = moreUntil()) {
  const c = copy(), { total, used, left, unused } = pickState();
  if (moreClosed()) return unused ? c.leftClosed(unused, ymdLong(until)) : '';
  if (!left) return '';
  if (!state.editMode && !state.submitted) return c.leftBefore(total, used, left, ymdLong(until));
  return until ? c.leftAfter(total, used, left, ymdLong(until)) : c.leftNoDate(total, used, left);
}

/* ===== 볼륨 할인 (2026-08-09) — 서버 computeSelectVolumeDiscount_ 미러 =====
 * 구간은 세션 페이로드(session.volumeTiers)로 내려온다(설정 시트가 정본이라 드리프트 방지).
 * 페이로드가 없으면(구 세션·프리뷰) 서버 기본값과 동일한 아래 상수를 쓴다. */
const VOLUME_TIER_DEFAULTS = {
  retouch: [{ count: 5, percent: 10 }, { count: 10, percent: 15 }, { count: 20, percent: 20 }],
  print: [{ count: 5, percent: 10 }, { count: 10, percent: 15 }, { count: 20, percent: 20 }]
};
function getVolumeTiers(kind) {
  const fromSession = state.session?.volumeTiers?.[kind];
  const tiers = Array.isArray(fromSession) && fromSession.length ? fromSession : VOLUME_TIER_DEFAULTS[kind] || [];
  return tiers
    .map((t) => ({ count: Number(t.count) || 0, percent: Number(t.percent) || 0 }))
    .filter((t) => t.count > 0 && t.percent > 0 && t.percent <= 50)
    .sort((a, b) => a.count - b.count);
}
function computeVolumeDiscount(kind, count, amount) {
  const tiers = getVolumeTiers(kind);
  const c = Math.max(0, Number(count) || 0);
  const amt = Math.max(0, Number(amount) || 0);
  let applied = null, next = null;
  tiers.forEach((t) => { if (c >= t.count) applied = t; else if (!next) next = t; });
  const percent = applied ? applied.percent : 0;
  return {
    count: c, percent,
    discount: Math.round(amt * percent) / 100,   // 서버와 동일한 반올림(amt*pct/100 센트)
    nextCount: next ? next.count : 0,
    nextPercent: next ? next.percent : 0,
    remainToNext: next ? Math.max(0, next.count - c) : 0
  };
}
const money2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function calcRetouchDiscount() {
  const count = getRetouchExtraCount();
  const raw = count * Number(state.session?.retouchPrice || 0);
  return { count, raw, vd: computeVolumeDiscount('retouch', count, raw) };
}
function calcPrintDiscount(annotations = computePrintAnnotations()) {
  const raw = annotations.reduce((sum, ann) => sum + ann.amount, 0);
  const units = Number(annotations.chargedUnits) || 0;
  /* 할인은 액자를 뺀 금액에만 건다(서버 _volPrintBase). raw 는 총액 표시용이라 액자를 포함한 채 둔다 —
     할인액만 base 로 계산하고 총액에서 빼면 결과가 서버와 일치한다. */
  const base = Number(annotations.volumeBase) || 0;
  return { units, raw, vd: computeVolumeDiscount('print', units, base) };
}

/* ── 급행(2026-09-29) — 서버 getSelectExpressInfo_/computeSelectExpressAmt_ 와 같은 규칙:
   판매(offer: 대상 상품·예약 때 미구매) + 보정할 사진이 한 장 이상. 요금은 서버가 준 fee 그대로(볼륨 할인 밖). */
function hasRetouchSelection() {
  return state.photos.some((p) => String(p?.num || '').trim() || String(p?.note || '').trim());
}
function expressOffered() {
  const x = state.session?.express;
  return !!(x && x.offer && Number(x.fee) > 0 && hasRetouchSelection());
}
function expressAmount() {
  return state.express && expressOffered() ? money2(Number(state.session.express.fee)) : 0;
}
function calcTotal() {
  const r = calcRetouchDiscount();
  const p = calcPrintDiscount();
  return money2((r.raw - r.vd.discount) + (p.raw - p.vd.discount) + expressAmount() + companionTotals().amount);
}

/* ========================================================================
 * 갤러리 (1차 셀렉 — 별점 분류)
 * ====================================================================== */

async function loadGallery(options = {}) {
  const force = !!options.force;
  if (state.gallery.loading) return;
  if (!force && state.gallery.loaded && state.gallery.fullLoaded) return;
  state.gallery.loading = true;
  if (force || !state.gallery.loaded) resetGalleryForLoad();
  updateGalleryLoadingNotice();
  try {
    const cacheKey = getGalleryCacheKey();
    const cached = cacheKey ? readGalleryCache(cacheKey) : null;
    if (cached?.photos?.length) {
      state.gallery.loadedBatches = Number(cached.loadedBatches || 1);
      applyGalleryPayload(cached, { append: false });
      return;
    }

    if (state.previewMode && !(state.previewFolder || state.session?.driveLink)) {
      state.gallery.loadedBatches = 1;
      applyGalleryPayload({ photos: buildMockGalleryPhotos(80), hasMore: false }, { append: false });
      return;
    }

    let cursor = '';
    const seenCursors = new Set();
    while (true) {
      const res = state.previewMode
        ? await fetchSelectPreviewPhotos(state.previewFolder || state.session.driveLink, {
            limit: GALLERY_BATCH_SIZE,
            recursive: true,
            cursor
          })
        : (await takeGalleryPrefetch(cursor)) || await fetchSelectPhotos(state.sessionId, {
            limit: GALLERY_BATCH_SIZE,
            recursive: true,
            cursor
          });
      state.gallery.loadedBatches += 1;
      const nextCursor = String(res?.nextCursor || res?.cursor || '').trim();
      const hasMore = !!(res?.hasMore || nextCursor);
      applyGalleryPayload(res, { append: state.gallery.loaded && state.gallery.photos.length > 0 });
      state.gallery.hasMore = hasMore;
      state.gallery.nextCursor = hasMore ? nextCursor : '';
      state.gallery.fullLoaded = !hasMore;
      updateGalleryLoadingNotice();
      if (!hasMore) break;
      if (!nextCursor) throw new Error(copy().errCursorMissing);
      if (seenCursors.has(nextCursor)) throw new Error(copy().errCursorRepeat);
      seenCursors.add(nextCursor);
      cursor = nextCursor;
      await waitForGalleryBatchDelay();
    }
    if (cacheKey && state.gallery.photos.length) writeGalleryCache(cacheKey, buildGalleryCachePayload());
    state.gallery.failCount = 0;
  } catch (err) {
    // 재시도 실패가 반복되면(2회+) 재시도 버튼만으로는 막다른 길 — 연락 탈출구를 함께 보여준다
    state.gallery.failCount = (state.gallery.failCount || 0) + 1;
    state.gallery.failed = errText(err);
  } finally {
    state.gallery.loading = false;
    updateGalleryLoadingNotice();
    if (state.gallery.failed && state.step === 0) els.helloWall.classList.toggle('late', !state.gallery.photos.length);
  }
}

/* boot 에서 미리 띄운 첫 배치 약속 — 첫 배치(cursor 없음)에서 한 번만 소비한다. 재시도·force 는 새로 받는다. */
function takeGalleryPrefetch(cursor) {
  const p = state.gallery.prefetch;
  state.gallery.prefetch = null;
  return (!cursor && p) ? p : null;
}

function resetGalleryForLoad() {
  state.gallery.photos = [];
  state.gallery.byKey = new Map();
  state.gallery.filteredList = [];
  state.gallery.renderCount = GALLERY_INITIAL_RENDER;
  state.gallery.loaded = false;
  state.gallery.failed = '';
  state.gallery.loadedLimit = 0;
  state.gallery.loadedBatches = 0;
  state.gallery.nextCursor = '';
  state.gallery.fullLoaded = false;
  state.gallery.hasMore = false;
}

function applyGalleryPayload(res, options = {}) {
  const incoming = normalizeGalleryPhotos(Array.isArray(res?.photos) ? res.photos : []);
  const append = !!options.append;
  const photos = append ? state.gallery.photos.slice() : [];
  const seen = new Set(photos.map((photo) => galleryPhotoUniqueKey(photo)));
  incoming.forEach((photo) => {
    const key = galleryPhotoUniqueKey(photo);
    if (!key || seen.has(key)) return;
    seen.add(key);
    photos.push(photo);
  });
  photos.sort(compareGalleryPhotos);
  state.gallery.photos = photos;
  state.gallery.byKey = new Map();
  photos.forEach((p) => state.gallery.byKey.set(stripExt(p.name), p));
  // 이미 낸 사진에 별이 없으면(별점 저장 이전 세션) 5점으로 되살린다 — 찜 목록에서 다시 보이게
  state.photos.forEach((ph) => {
    if (ph.isBonus) return;
    const key = stripExt(ph.num);
    if (key && state.gallery.byKey.has(key) && getStarOf(key) === 0) state.gallery.ratings.set(ratingKey(key), 5);
  });
  state.gallery.loaded = true;
  state.gallery.loadedLimit = photos.length;
  state.gallery.hasMore = galleryPayloadHasMore(res);
  state.gallery.fullLoaded = !state.gallery.hasMore;
  if (append) keepOrRenderGallery(); else renderGallery();
  if (state.session && !state.submitted && state.step !== 1 && !els.photoList.contains(document.activeElement)) renderStep();   // 첫 화면의 벽, 고른 사진들의 그림이 이제 보인다
  refreshPicker();
}

function galleryPayloadHasMore(res) {
  return !!(res?.hasMore || res?.nextCursor || res?.cursor || res?.partial || res?.truncated);
}

function galleryPhotoUniqueKey(photo) {
  const id = String(photo?.id || '').trim();
  if (id) return `id:${id}`;
  const name = stripExt(photo?.name || '');
  return name ? `name:${name}` : '';
}

function compareGalleryPhotos(a, b) {
  const ap = String(a?.folderPath || '');
  const bp = String(b?.folderPath || '');
  if (ap !== bp) return ap.localeCompare(bp, undefined, { numeric: true, sensitivity: 'base' });
  return String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { numeric: true, sensitivity: 'base' });
}

function updateGalleryLoadingNotice() {
  const c = copy(), g = state.gallery, count = g.photos.length;
  els.galleryStatus.textContent = g.fullLoaded || g.failed || !count ? '' : c.galleryLoadingCount(count);
  els.galleryLoadingHint.classList.toggle('hidden', !g.failed && !!count);
  if (g.failed) {
    els.galleryLoadingHint.innerHTML = `<p>${escapeHtml(c.errGalleryLoad)} ${escapeHtml(g.failed)}</p><button type="button" class="ghost-btn" data-gallery-retry>${escapeHtml(c.galleryRetry)}</button>`
      + (g.failCount >= 2 ? `<p class="fine">${escapeHtml(c.galleryContactFallback)} <a href="mailto:studio.mean.de@gmail.com">studio.mean.de@gmail.com</a></p>` : '');
  } else els.galleryLoadingHint.textContent = c.galleryLoadingStart;
}

function waitForGalleryBatchDelay() {
  return new Promise((resolve) => globalThis.setTimeout(resolve, GALLERY_BATCH_DELAY_MS));
}

function normalizeGalleryPhotos(photos) {
  return photos.map((photo) => {
    const id = String(photo?.id || '').trim();
    const name = String(photo?.name || '').trim();
    return {
      ...photo,
      id,
      name,
      thumb: photo?.thumb || buildDriveThumbUrl(id, 360),
      thumbSet: photo?.thumbSet || buildDriveThumbSrcSet(id),
      full: photo?.full || buildDriveThumbUrl(id, 1800),
      fallback: photo?.fallback || buildDriveFallbackUrl(id),
      view: photo?.view || (id ? `https://drive.google.com/file/d/${id}/view` : '#')
    };
  });
}

function buildDriveThumbUrl(id, width) {
  if (!id) return '';
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${width}`;
}

function buildDriveFallbackUrl(id) {
  if (!id) return '';
  return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`;
}

function buildDriveThumbSrcSet(id) {
  if (!id) return '';
  return [240, 360, 480, 720, 960, 1280]
    .map((width) => `${buildDriveThumbUrl(id, width)} ${width}w`)
    .join(', ');
}

function getGalleryCacheKey() {
  if (state.previewMode) return `${GALLERY_CACHE_VERSION}:preview:${state.previewFolder || state.session?.driveLink || 'mock'}`;
  return state.sessionId ? `${GALLERY_CACHE_VERSION}:session:${state.sessionId}` : '';
}

function readGalleryCache(cacheKey) {
  try {
    const raw = globalThis.sessionStorage?.getItem(`selectGallery:${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.photos?.length) return null;
    if (parsed.hasMore || parsed.partial || parsed.truncated || parsed.fullLoaded === false) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeGalleryCache(cacheKey, payload) {
  try {
    globalThis.sessionStorage?.setItem(`selectGallery:${cacheKey}`, JSON.stringify({
      photos: Array.isArray(payload?.photos) ? payload.photos : [],
      count: Number(payload?.count || payload?.photos?.length || 0),
      batchSize: GALLERY_BATCH_SIZE,
      loadedBatches: Number(payload?.loadedBatches || state.gallery.loadedBatches || 0),
      fullLoaded: true,
      hasMore: false,
      partial: false,
      truncated: false
    }));
  } catch {}
}

function buildGalleryCachePayload() {
  return {
    photos: state.gallery.photos,
    count: state.gallery.photos.length,
    loadedBatches: state.gallery.loadedBatches,
    fullLoaded: state.gallery.fullLoaded,
    hasMore: state.gallery.hasMore
  };
}

function scheduleGalleryWarmup() {
  if (state.gallery.warmupStarted || state.gallery.loaded || state.gallery.loading) return;
  state.gallery.warmupStarted = true;
  const startWarmup = () => {
    if (!state.gallery.loaded && !state.gallery.loading) loadGallery();
  };
  if (typeof globalThis.requestIdleCallback === 'function') {
    globalThis.requestIdleCallback(startWarmup, { timeout: 1200 });
  } else {
    globalThis.setTimeout(startWarmup, 180);
  }
}

/* ===== 별점(찜) 영속화 (2026-08-10) =====
 * 별점 변경 2초 후 서버에 저장(연타 병합). 단계 이동·탭 숨김 시 즉시 플러시.
 * 실패는 조용히 둔다 — 다음 변경이 자연 재시도이고, 찜은 UX 보조 데이터라 사용자를 막으면 안 된다.
 * 프리뷰 모드는 세션이 없으므로 저장하지 않는다. */
let ratingsSaveTimer = 0;
let ratingsSaveDirty = false;

function ratingsSnapshot() {
  const out = {};
  state.gallery.ratings.forEach((star, key) => { out[key] = star; });
  return out;
}
function scheduleRatingsSave() {
  if (state.previewMode || !state.sessionId) return;
  ratingsSaveDirty = true;
  clearTimeout(ratingsSaveTimer);
  ratingsSaveTimer = setTimeout(flushRatingsSave, 2000);
}
function flushRatingsSave() {
  if (!ratingsSaveDirty || state.previewMode || !state.sessionId) return;
  ratingsSaveDirty = false;
  clearTimeout(ratingsSaveTimer);
  saveSelectRatings(state.sessionId, ratingsSnapshot()).catch(() => { ratingsSaveDirty = true; });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushRatingsSave();
});

/* 별점 맵 키는 **항상 소문자 정규화**로 통일한다.
 * 서버 복원(existingRatings)은 소문자 키로 넣는데 조회는 원본 케이스로 하고 있었다 —
 * 재방문 세션에서 찜 66장이 픽커에 0장으로 보인 원인(2026-08-25 강예슬).
 * 맵 접근만 이 두 함수로 정규화하고, DOM 갱신 등 부수 호출엔 원본 키를 그대로 넘긴다. */
function ratingKey(photoKey) {
  return String(photoKey || '').trim().toLowerCase();
}

function getStarOf(photoKey) {
  return state.gallery.ratings.get(ratingKey(photoKey)) || 0;
}

function setStarFor(photoKey, star) {
  if (!photoKey) return;
  const s = Math.max(0, Math.min(5, Number(star) || 0));
  const rk = ratingKey(photoKey);
  if (s === 0) state.gallery.ratings.delete(rk);
  else state.gallery.ratings.set(rk, s);
  if (s === 0 && isPhotoInRetouch(photoKey)) togglePhotoInRetouch(photoKey);   // 찜에서 뺀 사진이 보정 목록에 남아 있으면 '찜에서 고른다'가 깨진다
  scheduleRatingsSave();
  paintStars(photoKey, s);
  renderGalleryCounts();
  updateSubmitState();
}

/* 별을 준 사진만 고쳐 그린다 — 격자를 다시 그리면 받던 사진이 끊긴다 */
function paintStars(photoKey, star) {
  const cell = els.galleryGrid.querySelector(`[data-gallery-key="${CSS.escape(photoKey)}"]`);
  const groups = [cell?.querySelector('.cell-stars'), viewing() === photoKey ? $('lb-stars') : null];
  groups.forEach((group) => group?.querySelectorAll('.cell-star').forEach((btn, i) => {
    btn.classList.toggle('on', i < star);
    btn.setAttribute('aria-pressed', String(i + 1 === star));
    btn.classList.remove('pop');
    if (i < star) { void btn.offsetWidth; btn.style.setProperty('--n', i); btn.classList.add('pop'); }
  }));
  if (!cell) return;
  cell.querySelector('.ph').setAttribute('aria-label', copy().photoAria(photoKey, star));
  cell.classList.remove('lift');
  if (star) { void cell.offsetWidth; cell.classList.add('lift'); }
}
const rate = (key, star) => setStarFor(key, getStarOf(key) === star ? 0 : star);   // 같은 별을 다시 누르면 지운다
function galleryList() {
  const { photos, filter, starFilter } = state.gallery;
  return photos.filter((p) => {
    if (filter && !String(p.name || '').toLowerCase().includes(filter)) return false;
    const star = getStarOf(stripExt(p.name));
    return starFilter === 'all' || (starFilter === 'rated' ? star > 0 : starFilter === 'unrated' ? star === 0 : star === Number(starFilter));
  });
}

/* 보정 목록에 넣고 빼기. 뺀 사진의 요청은 외워 두었다가 다시 넣으면 돌려준다 */
function togglePhotoInRetouch(photoKey) {
  const key = stripExt(photoKey);
  if (!key) return;
  const at = rowOf(key);
  if (at >= 0) { removeRow(at); return; }
  state.photos.splice(firstSeat(), 0, { num: key, note: '', marks: [], persons: 1, ...state.kept.get(key), printType: PRINT_NONE_ID, isBonus: false, source: 'gallery' });
  settleRows();
}
const rowOf = (key) => state.photos.findIndex((p) => stripExt(p.num) === key);
function isPhotoInRetouch(photoKey) {
  const key = stripExt(photoKey);
  return !!key && rowOf(key) >= 0;
}
function removeRow(i) {
  const p = state.photos[i], key = stripExt(p.num);
  if (key) state.kept.set(key, { note: p.note, marks: p.marks || [], persons: p.persons });
  if (p.isBonus) state.photos[i] = p.isService ? makeServicePhoto() : makeBonusPhoto();
  else state.photos.splice(i, 1);
}

function renderGallery() {
  const g = state.gallery, list = (g.filteredList = galleryList());
  g.renderCount = Math.min(g.renderCount || GALLERY_INITIAL_RENDER, list.length);
  els.galleryGrid.innerHTML = list.slice(0, g.renderCount).map(galleryCellHtml).join('')
    || (g.loaded ? `<div class="empty-state">${escapeHtml(copy().galleryNoPhotos)}</div>` : '');
  renderGalleryCounts();
  fillGallery();
}

/* 다음 묶음이 왔을 때 — 이미 그린 사진의 차례가 그대로면 뒤에만 잇는다 */
function keepOrRenderGallery() {
  const g = state.gallery, list = galleryList();
  const drawn = Array.from(els.galleryGrid.querySelectorAll('.gallery-cell'), (cell) => cell.dataset.galleryKey);
  if (!drawn.length || drawn.some((key, i) => !list[i] || stripExt(list[i].name) !== key)) { renderGallery(); return; }
  g.filteredList = list;
  renderGalleryCounts();
  fillGallery();
}

function galleryCellHtml(p) {
  const c = copy(), key = stripExt(p.name), star = getStarOf(key), k = escapeHtml(key);
  const stars = [1, 2, 3, 4, 5].map((i) => `<button type="button" class="cell-star${i <= star ? ' on' : ''}" data-set-star="${i}" data-key="${k}" tabindex="-1" aria-pressed="${i === star}" aria-label="${escapeHtml(c['lbStar' + i])}"></button>`).join('');
  return `<div class="gallery-cell" data-gallery-key="${k}">${phHtml(p, gallerySizes(), 'button', `type="button" data-zoom-key="${k}" aria-label="${escapeHtml(c.photoAria(key, star))}"`)}`
    + `<div class="foot"><div class="cell-stars" role="group" aria-label="${escapeHtml(c.starsAria)}">${stars}</div><span class="gallery-name">${k}</span></div></div>`;
}

/* 한 줄에 몇 장 — 휴대폰 1~3, 태블릿 2~5, PC 3~6. 고른 값은 기기에 남긴다 */
function galleryRange() {
  const w = globalThis.innerWidth;
  return w < 600 ? ['s', 1, 3, 2] : w < 900 ? ['m', 2, 5, 3] : ['l', 3, 6, w >= 1280 ? 5 : 4];
}
function galleryCols() {
  const [size, min, max, std] = galleryRange();
  let n = 0;
  try { n = Number(globalThis.localStorage.getItem(`selectCols-${size}`)); } catch { /* 저장된 것이 없다 */ }
  return n >= min && n <= max ? n : std;
}
function setGalleryCols(n) {
  const top = Array.from(els.galleryGrid.querySelectorAll('.gallery-cell')).find((cell) => cell.getBoundingClientRect().bottom > 140);   // 보던 사진이 그대로 보이게
  const was = top?.getBoundingClientRect().top;
  try { globalThis.localStorage.setItem(`selectCols-${galleryRange()[0]}`, n); } catch { /* 저장 못 해도 된다 */ }
  applyGalleryCols();
  if (top) globalThis.scrollBy(0, top.getBoundingClientRect().top - was);
}
let cellWidth = 170;
const gallerySizes = () => `${Math.round(cellWidth)}px`;
function applyGalleryCols() {
  const grid = els.galleryGrid, n = galleryCols(), [, min, max] = galleryRange();
  els.colsLess.disabled = n <= min;
  els.colsMore.disabled = n >= max;
  if (!grid.clientWidth) return;
  grid.style.setProperty('--cols', n);
  const width = (grid.clientWidth - (n - 1) * 14) / n;
  grid.classList.toggle('tiny', width < 132);   // 별 다섯 개가 들어가지 않는 폭 — 사진을 눌러 크게 보며 별을 준다
  if (Math.abs(width - cellWidth) > 2) { cellWidth = width; grid.querySelectorAll('.ph img').forEach((img) => { img.sizes = gallerySizes(); }); }
  fillGallery();
}

/* 고정 60장 증가분은 수백 장짜리 폴더 기준이었다. 갤러리가 클수록 보폭을 넓힌다(작은 갤러리는 기존 60장 그대로). */
function galleryRenderStep(total) {
  return Math.min(240, Math.max(GALLERY_RENDER_INCREMENT, Math.ceil((Number(total) || 0) / 12)));
}
function growGallery() {
  const g = state.gallery, list = g.filteredList, from = els.galleryGrid.querySelectorAll('.gallery-cell').length;
  if (from >= list.length) return false;
  if (!from) els.galleryGrid.innerHTML = '';   // '맞는 사진이 없습니다' 자리에 사진이 왔다
  g.renderCount = Math.min(list.length, from + (from ? galleryRenderStep(list.length) : GALLERY_INITIAL_RENDER));
  els.galleryGrid.insertAdjacentHTML('beforeend', list.slice(from, g.renderCount).map(galleryCellHtml).join(''));
  return true;
}

/* 끝이 화면 가까이 오면 더 그린다 */
function fillGallery() {
  while (state.step === 1 && els.galleryEnd.getBoundingClientRect().top < globalThis.innerHeight + 1200 && growGallery());
}
function wireGallery() {
  new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) fillGallery(); }, { rootMargin: '1200px 0px' }).observe(els.galleryEnd);
  els.galleryGrid.addEventListener('click', (ev) => {
    const star = ev.target.closest('.cell-star');
    if (star) rate(star.dataset.key, Number(star.dataset.setStar));
  });
  els.colsLess.addEventListener('click', () => setGalleryCols(galleryCols() - 1));
  els.colsMore.addEventListener('click', () => setGalleryCols(galleryCols() + 1));
  let width = globalThis.innerWidth;
  globalThis.addEventListener('resize', () => {
    if (globalThis.innerWidth === width) return;   // 휴대폰 주소창이 접히는 것은 세로만 바뀐다
    width = globalThis.innerWidth;
    if (state.step === 1) applyGalleryCols();
    if (state.step === 2) renderHooks();
  });
  document.addEventListener('click', (ev) => { const menu = document.querySelector('.menu[open]'); if (menu && (!menu.contains(ev.target) || ev.target.closest('.menu-row'))) menu.open = false; });
}

function renderGalleryCounts() {
  const total = state.gallery.photos.length;
  const byStar = [0, 0, 0, 0, 0, 0];
  state.gallery.ratings.forEach((v) => { byStar[v] = (byStar[v] || 0) + 1; });
  const rated = state.gallery.ratings.size;
  els.starFilters.forEach((btn) => {
    const key = btn.dataset.starFilter, on = key === state.gallery.starFilter;
    const count = key === 'all' ? total : key === 'rated' ? rated : key === 'unrated' ? Math.max(0, total - rated) : byStar[Number(key)];
    btn.lastElementChild.textContent = count;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('hidden', !on && !count && key !== 'all');
  });
  updateStickyBar();
}

/* 글쇠: 숫자는 별, 화살표는 사진 옮기기. 사진에 초점이 없으면 마우스가 올라가 있는 사진에 별을 준다 */
function onKey(ev) {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.target.closest?.('input, textarea, select')) return;
  const digit = /^[0-5]$/.test(ev.key) ? Number(ev.key) : -1, across = { ArrowLeft: -1, ArrowRight: 1 }[ev.key], down = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
  if ($('lightbox').open) {
    if (across) { ev.preventDefault(); viewer.step(across); }
    else if (digit >= 0 && !viewerMode) setStarFor(viewing(), digit);
    return;
  }
  if (state.step !== 1 || state.submitted || document.querySelector('dialog[open]')) return;
  const cells = Array.from(els.galleryGrid.querySelectorAll('.gallery-cell'));
  const at = cells.indexOf(document.activeElement.closest('.gallery-cell'));
  if (digit >= 0) {
    const cell = cells[at] || els.galleryGrid.querySelector('.gallery-cell:hover');
    if (cell) { ev.preventDefault(); setStarFor(cell.dataset.galleryKey, digit); }
    return;
  }
  if (!across && (!down || at < 0)) return;
  ev.preventDefault();
  const to = at < 0 ? cells.findIndex((cell) => cell.getBoundingClientRect().top > 60) : at + (across || down * galleryCols());
  if (to >= cells.length && growGallery()) { onKey(ev); return; }
  cells[to]?.querySelector('.ph').focus();
}

/* ===== 크게 보기 (viewer.js) ===== */
let viewer = null;
let viewerMode = '';   // '' 별 주기 · 'pick' 보정 목록에 넣고 빼기 · 'look' 보기만
const viewing = () => { const p = $('lightbox').open && viewer.photo(); return p ? stripExt(p.name) : ''; };

/* 누른 곳에 보이던 사진들 사이를 넘긴다. 보정 사진을 고르는 곳에서는 크게 보면서 넣고 뺄 수 있다 */
function zoomFrom(key, from) {
  const list = { shelf: shelfPhotos, chosen: chosenPhotos, sheet: () => picker.list }[from]?.();
  openLightboxByKey(key, list, !from ? '' : from === 'sheet' && picker.mode !== 'retouch' ? 'look' : 'pick');
}

/* ========================================================================
 * 라이트박스 (크게보기)
 * ====================================================================== */
function openLightboxByKey(key, list, mode = '') {
  const photos = [list, state.step === 1 && state.gallery.filteredList, state.gallery.photos].find((l) => l && l.some((p) => stripExt(p.name) === key));
  if (!photos) return;
  viewerMode = mode;
  viewer.open(photos, photos.findIndex((p) => stripExt(p.name) === key));
}
function showInViewer(p, at, count) {
  const c = copy(), key = stripExt(p.name), pick = viewerMode === 'pick', star = getStarOf(key);
  $('lb-name').innerHTML = `<b>${escapeHtml(key)}</b> ${at + 1} / ${count}`;
  // 원본 다운로드 — 낱장(4~7MB)은 Drive 직링크로 문제없이 내려온다. 미리보기 목데이터엔 id 가 없다.
  $('lb-download').classList.toggle('hidden', !p.id || state.previewMode);
  $('lb-download').href = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(p.id)}`;
  $('lb-stars').classList.toggle('hidden', !!viewerMode);
  $('lb-stars').querySelectorAll('.cell-star').forEach((btn, i) => { btn.classList.toggle('on', i < star); btn.classList.remove('pop'); btn.setAttribute('aria-pressed', String(i + 1 === star)); });
  const on = isPhotoInRetouch(key);
  $('lb-pick').classList.toggle('hidden', !pick);
  $('lb-pick').classList.toggle('off', on);
  $('lb-pick').textContent = on ? c.pickRemove : c.pickAdd;
}
function wireViewer() {
  viewer = createViewer($('lightbox'), {
    ratio: ratioOf,
    onShow: showInViewer,
    onClose: () => {   // 넘겨 본 만큼 격자도 따라와 있다
      if (state.step !== 1) return;
      const key = stripExt(viewer.photo().name), find = () => els.galleryGrid.querySelector(`[data-gallery-key="${CSS.escape(key)}"] .ph`);
      while (!find() && growGallery());
      find()?.scrollIntoView({ block: 'nearest' });
      find()?.focus({ preventScroll: true });
    }
  });
  $('lb-stars').addEventListener('click', (ev) => { const btn = ev.target.closest('[data-lb-star]'); if (btn) rate(viewing(), Number(btn.dataset.lbStar)); });
  $('lb-pick').addEventListener('click', () => {
    pickPhoto(viewing());
    const on = isPhotoInRetouch(viewing());
    $('lb-pick').classList.toggle('off', on);
    $('lb-pick').textContent = on ? copy().pickRemove : copy().pickAdd;
  });
}

function stripExt(name) {
  return String(name || '').replace(/\.[a-zA-Z0-9]{2,5}$/, '');
}

/* 분할 압축본 — 각 zip 은 독립적으로 열리는 파일이라(볼륨 분할 아님) 순서 상관없이 받아도 된다. */
function zipRowsHtml(zips) {
  return zips.map((z) => `<a class="zip-row" href="${escapeHtml(z.download)}" target="_blank" rel="noopener"><span>${escapeHtml(z.name)}</span><span>${escapeHtml(z.size)}</span></a>`).join('')
    + `<p class="last">${escapeHtml(copy().zipListNote)}</p>`;
}

/* ========================================================================
 * 다운로드
 * ====================================================================== */
/* 찜(별점) 목록을 파일명 텍스트로 저장 — 별점 높은 순.
   Drive 는 선택 파일만 묶은 ZIP 을 못 만들므로(2GB 이슈·API 제한) 사진 자체가 아니라
   **파일명 목록**을 준다. 고객은 이 목록으로 Drive 폴더에서 검색해 받거나 스튜디오에 전달한다. */
function downloadStarredList() {
  const c = copy();
  const rows = state.gallery.photos
    .map((p) => ({ name: p.name, star: getStarOf(stripExt(p.name)) }))
    .filter((x) => x.star > 0)
    .sort((a, b) => b.star - a.star || String(a.name).localeCompare(String(b.name)));
  // 갤러리가 아직 다 안 불렸으면 별점 맵에만 있는 키도 포함(파일명 확장자 없이라도 목록에 남긴다)
  const seen = new Set(rows.map((x) => ratingKey(stripExt(x.name))));
  state.gallery.ratings.forEach((star, key) => {
    if (!seen.has(key)) rows.push({ name: key, star });
  });
  if (!rows.length) { setBanner(c.starredListEmpty, 'success'); return; }
  const lines = [c.starredListHeader(rows.length), ''].concat(rows.map((x) => `${'★'.repeat(x.star)}	${x.name}`));
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `starred_${state.sessionId || 'select'}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function downloadAllPhotos() {
  const c = copy(), zips = state.session?.zips || [], link = state.session?.driveLink || '';
  // 분할 압축본이 연결돼 있으면 그쪽이 정답 — Drive 폴더 일괄 다운로드는 2GB대에서 깨진다.
  if (zips.length) { await ask({ title: c.zipListTitle(zips.length), html: zipRowsHtml(zips), buttons: [{ label: c.lbClose }] }); return; }
  if (!link) { setBanner(c.downloadNoLink, 'error'); return; }
  // 압축본이 아직 없는 대용량 세션 — 이윤경(260810) 건처럼 Drive 쪽 압축이 실패할 수 있음을 미리 알린다
  const n = await ask({ title: c.downloadAllBtn, text: c.downloadConfirm + (state.gallery.photos.length > 300 ? ` ${c.downloadLargeWarn}` : ''), buttons: [{ label: c.lbClose }, { label: c.downloadGo, main: true }] });
  if (n === 1) globalThis.open(link, '_blank', 'noopener');
}

function renderZipDownloadPanel() {
  const zips = state.session?.zips || [];
  els.zipDownloadPanel.classList.toggle('hidden', !zips.length);
  els.zipDownloadPanel.innerHTML = zips.length ? `<summary>${escapeHtml(copy().zipListTitle(zips.length))}</summary>${zipRowsHtml(zips)}` : '';
}

/* 번호로 넣기 — 드라이브에서 번호를 적어 온 손님, 갤러리에 없는 사진 */
function addPhotoRow() {
  if (pickClosed()) return;
  const at = firstSeat();
  state.photos.splice(at, 0, { num: '', note: '', marks: [], persons: 1, printType: PRINT_NONE_ID, isBonus: false, source: 'manual' });
  renderHooks();
  renderPhotos();
  els.photoList.querySelector(`[data-photo-num="${at}"]`)?.focus();
}
function wirePick() {
  const redraw = () => { settleRows(); renderHooks(); renderPhotos(); updateSubmitState(); };
  els.hooks.addEventListener('click', (ev) => { if (ev.target.closest('[data-pick-more]')) openRetouchPicker(); });
  els.pickGrid.addEventListener('click', (ev) => {
    const cell = ev.target.closest('[data-pick-key]');
    if (cell) pickPhoto(cell.dataset.pickKey, cell.querySelector('img'));
    else if (ev.target.closest('[data-more]')) { shelfCount += PICK_PAGE; renderShelf(); }
  });
  els.photoList.addEventListener('input', (ev) => {
    const { photoNote, photoNum } = ev.target.dataset;
    if (photoNote) { state.photos[photoNote].note = ev.target.value; syncRetouchScopeHint(ev.target); paintRequests(); }
    if (photoNum) state.photos[photoNum].num = ev.target.value;
    updateSubmitState();
  });
  els.photoList.addEventListener('change', (ev) => { if (ev.target.dataset.photoNum) { state.photos[ev.target.dataset.photoNum].num = ev.target.value.trim(); redraw(); } });
  els.photoList.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    const { removePhoto, markPhoto, basic, photoPersons, assign } = btn.dataset;
    if (removePhoto) { removeRow(Number(removePhoto)); redraw(); renderShelf(); }
    else if (markPhoto) openMarkEditor(Number(markPhoto));
    else if (basic) { const p = state.photos[basic]; p.note = isBasicNote(p.note) ? '' : copy().basicNote; redraw(); }
    else if (photoPersons) { state.photos[photoPersons].persons = normalizePersons(btn.dataset.persons); redraw(); }
    else if (assign) openPicker('assign', Number(assign));
  });
}

/* ----- 다음으로 가기 전에 한 번 묻는 것 ----- */
/* 요청이 없는 사진 — 적으러 가거나, 모두 기본 보정으로 */
async function askRequests(here) {
  const list = needRequest(), c = copy();
  if (!list.length) return true;
  here();
  const n = await ask({ title: c.noRequestTitle(list.length), text: c.noRequestText, buttons: [{ label: c.noRequestWrite }, { label: c.allBasicBtn(list.length, list.length === chosenRows().length), attr: 'data-ask-basic' }] });
  if (n === 0) highlightProblem(els.photoList.querySelector(`[data-photo-note="${state.photos.indexOf(list[0])}"]`));
  if (n !== 1) return false;
  setAllBasic();
  renderPhotos();
  return true;
}

/* 포함 장수를 다 쓰지 않았다 — 더 고르거나, 이대로 진행하거나. 두 단추는 같은 무게로 둔다. 같은 수를 두 번 묻지 않는다 */
async function askLeft(here) {
  const c = copy(), { chosen, total, used, left } = pickState();
  if (!left || state.leftOk === left) return true;
  here();
  const hooks = total <= 14 ? `<div class="ask-hooks" aria-hidden="true">${Array.from({ length: total }, (_, i) => { const p = chosenPhotos()[i]; return i < used ? `<i class="on">${p ? `<img src="${escapeHtml(p.thumb)}" alt="" referrerpolicy="no-referrer">` : ''}</i>` : '<i></i>'; }).join('')}</div>` : '';
  const n = await ask({
    title: chosen ? c.leftTitle : c.leftTitleNone,
    html: hooks,
    text: chosen ? leftSentence() : c.leftNone(total, ymdLong(moreUntil())),
    buttons: [{ label: chosen ? c.leftPick(left) : c.leftPickNone }, { label: chosen ? c.leftKeep(chosen) : c.leftKeepNone, attr: 'data-ask-keep' }]
  });
  if (n === 0) highlightProblem(els.starShelf);
  if (n !== 1) return false;
  state.leftOk = left;
  return true;
}

/* ===== 전체 사진에서 고르기 =====
   mode: retouch(보정할 사진)·add(인화할 사진)는 여러 장을 넣고 빼고, assign(번호 칸)·print(인화 한 줄)·card(포토카드 한 면)는 하나 고르면 닫힌다.
   별점 없는 사진도 모두 고를 수 있어야 한다(고객 문의 2026-08-09). 별점은 여기서 바꾸지 않는다. */
const picker = { mode: '', target: -1, filter: 'all', count: PICK_PAGE * 2, list: [] };

/* ===== 보정받을 사진 (2단계) — 레일의 빈 고리를 채운다 ===== */
function renderPick() {
  const c = copy(), { base, total } = pickState();
  els.s2Title.textContent = moreClosed() ? c.s2TitleClosed : total ? c.s2Title(total) : c.s2TitleNone;
  renderHooks();
  renderShelf();
  renderPhotos();
  renderPhotocardBox();
  renderSurvey();
  els.process2Text.textContent = c.process2(base + getServiceCutCount(), euro(state.session?.retouchPrice));
}

/* 이 줄에 붙는 돈 — 다인 컷은 한 장에 여러 슬롯이 유료일 수 있고, 백일·돌 프로필은 함께 나온 분이 더해진다 */
function rowExtra(photo, i) {
  return money2(photoPaidSlots(photo, i) * Number(state.session?.retouchPrice || 0) + photoCompanions(photo) * companionFee());
}
let hooksDrawn = 0;
function renderHooks() {
  const c = copy(), s = pickState();
  const rows = state.photos.map((photo, i) => ({ photo, i })).filter(({ photo }) => !isRetouchRowEmpty(photo))
    .sort((a, b) => Number(photoPaidSlots(a.photo, a.i) > 0) - Number(photoPaidSlots(b.photo, b.i) > 0));   // 추가한 사진은 무료 자리 뒤에 건다
  const regular = rows.reduce((n, { photo }) => n + (photo.isBonus ? 0 : photoRetouchSlots(photo)), 0);
  const free = s.left ? unusedFreeRetouch() : 0, included = Math.min(free, Math.max(0, s.base - regular));
  const empty = [...Array(included).fill(''), ...Array(s.left ? countUnusedServiceSlots() : 0).fill(c.hookService), ...Array(free - included).fill(c.badgeBonus)];
  const count = rows.length + empty.length;
  const born = (n) => (n >= hooksDrawn ? ` born" style="--i:${Math.min(9, n - hooksDrawn)}` : '');
  els.hooks.style.setProperty('--hc', count <= 3 ? 3 : count <= 8 ? 4 : count <= 20 ? 5 : 6);
  els.hooks.innerHTML = rows.map(({ photo, i }, n) => {
    const key = stripExt(photo.num), p = state.gallery.byKey.get(key), paid = rowExtra(photo, i), k = escapeHtml(key);
    return `<button type="button" class="hook${born(n)}" data-hook="${k}" ${p ? `data-zoom-key="${k}" data-zoom-from="chosen"` : ''} aria-label="${escapeHtml(c.hookAria(key))}"><i class="rail-bit"></i>${p ? phHtml(p, '(min-width: 900px) 140px, 58px') : '<span class="void"></span>'}<small${paid ? ' class="paid"' : ''}>${paid ? `+${euro(paid)}` : k}</small></button>`;
  }).join('') + (empty.length || rows.length ? empty : [`+${euro(state.session?.retouchPrice)}`]).map((label, n) => `<button type="button" class="hook${born(rows.length + n)}" data-pick-more aria-label="${escapeHtml(c.pickRetouchBtn)}"><i class="rail-bit"></i><span class="void">${rows.length + n + 1}</span><small>${escapeHtml(label)}</small></button>`).join('');
  hooksDrawn = count;
  paintPickCount();
}

/* 글씨로도 말한다: 몇 장 골랐고, 몇 장 더 고를 수 있고, 추가가 얼마인지 */
function paintPickCount() {
  const c = copy(), s = pickState(), price = Number(state.session?.retouchPrice || 0), comp = companionTotals();
  els.photoCounter.textContent = s.total ? c.picked(s.used, s.total) : c.pickedOnly(s.chosen);
  els.photoCounterSub.textContent = s.left ? c.canPick(s.left) : s.extra || moreClosed() ? '' : c.allPicked(euro(price));
  const vd = calcRetouchDiscount().vd, line = [];
  if (s.extra) line.push(c.extraCostLine(s.extra, euro(s.extra * price - vd.discount), vd.percent));
  if (s.extra && vd.remainToNext > 0) line.push(c.vdNudge(vd.remainToNext, vd.nextPercent));
  if (comp.count) line.push(c.companionLine(comp.count, euro(comp.fee)));
  els.extraCost.textContent = line.join(' · ');
}

/* 별을 준 사진 — 높은 별부터 */
function shelfPhotos() {
  return byStars(state.gallery.photos.filter((p) => getStarOf(stripExt(p.name)) > 0));
}
function byStars(photos) {
  return photos.map((p, i) => [p, i, getStarOf(stripExt(p.name))]).sort((a, b) => b[2] - a[2] || a[1] - b[1]).map(([p]) => p);
}
const chosenPhotos = () => chosenRows().map((r) => state.gallery.byKey.get(stripExt(r.num))).filter(Boolean);
const PICK_PAGE = 60;
let shelfCount = PICK_PAGE;
function renderShelf() {
  const c = copy(), list = shelfPhotos();
  els.shelfTitle.textContent = c.shelfTitle(list.length);
  els.pickGrid.innerHTML = pickCellsHtml(list, shelfCount, 'shelf') || `<p class="empty-state">${escapeHtml(c.shelfEmpty)}</p>`;
}
function pickCellsHtml(list, count, from) {
  return list.slice(0, count).map((p) => pickCellHtml(p, from)).join('')
    + (list.length > count ? `<button type="button" class="gallery-more" data-more="${from}">${escapeHtml(copy().galleryMore(count, list.length))}</button>` : '');
}
function pickCellHtml(p, from) {
  const c = copy(), key = stripExt(p.name), k = escapeHtml(key), star = getStarOf(key), on = isPickMarked(key, from);
  return `<div class="gallery-cell${on ? ' picked' : ''}" data-cell="${k}"><div class="ph-wrap">${phHtml(p, '(min-width: 900px) 170px, 30vw', 'button', `type="button" data-pick-key="${k}" aria-pressed="${on}" aria-label="${escapeHtml(c.photoAria(key, star))}"`, on ? pen('loop') : '')}`
    + `<button type="button" class="zoom" data-zoom-key="${k}" data-zoom-from="${from}" aria-label="${escapeHtml(c.galleryZoomAria)}">${ZOOM_ICON}</button></div>`
    + `<div class="foot"><span class="gallery-name">${star ? `<span class="st on"></span>${star}&ensp;` : ''}${k}</span></div></div>`;
}
function isPickMarked(key, from) {
  if (from === 'shelf' || picker.mode === 'retouch') return isPhotoInRetouch(key);
  if (picker.mode === 'add') return state.prints.some((p) => printNumKey(p.photoNum) === printNumKey(key));
  const now = picker.mode === 'print' ? state.prints[picker.target]?.photoNum : picker.mode === 'card' ? state.photocard[picker.target] : state.photos[picker.target]?.num;
  return !!now && printNumKey(now) === printNumKey(key);
}

/* 사진 한 장을 넣거나 뺀다 — 원래 사진은 제자리에 남아 동그라미가 그려지고, 작은 복사본이 고리로 날아가 걸린다 */
function pickPhoto(key, img) {
  const c = copy(), before = pickState(), on = !isPhotoInRetouch(key);
  if (on && pickClosed()) return;
  togglePhotoInRetouch(key);
  markCells(document, key, on);
  renderHooks();
  if (on && img) fly(img, key);
  renderPhotos();
  updateSubmitState();
  const paid = pickState().extra - before.extra;
  if (on && paid > 0) setBanner(c.pickedPaid(euro(paid * Number(state.session?.retouchPrice || 0))), 'success');
}

/* 기한이 지났다: 쓰지 않은 무료 보정으로는 더 고를 수 없다. 이미 고른 사진을 빼고 다른 사진으로 바꾸는 것은 된다 */
function pickClosed() {
  const { unused } = pickState(), closed = moreClosed() && unused > 0 && unused <= state.unusedAtLoad;
  if (closed) setBanner(copy().pickClosed, 'error');
  return closed;
}
function markCells(root, key, on) {
  root.querySelectorAll(`[data-cell="${CSS.escape(key)}"]`).forEach((cell) => {
    const ph = cell.querySelector('.ph');
    cell.classList.toggle('picked', on);
    ph.setAttribute('aria-pressed', String(on));
    ph.querySelector('.pen')?.remove();
    if (on) { ph.insertAdjacentHTML('beforeend', pen('loop')); stroke(ph.lastElementChild); }
  });
}
function fly(img, key) {
  const hook = els.hooks.querySelector(`[data-hook="${CSS.escape(key)}"]`), target = hook?.querySelector('.ph');
  if (!target) return;
  hook.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (calm.matches) return;
  const a = img.getBoundingClientRect(), b = target.getBoundingClientRect(), bird = img.cloneNode();
  bird.className = 'flyer';
  bird.removeAttribute('data-ph');
  bird.style.cssText = `width:${b.width}px;height:${b.height}px`;
  document.body.append(bird);
  const time = { duration: 420, easing: 'cubic-bezier(.3,.6,.2,1)' };
  target.animate([{ opacity: 0 }, { opacity: 0 }], time.duration);
  bird.animate([{ transform: `translate(${a.left}px, ${a.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transform: `translate(${b.left}px, ${b.top}px)` }], time).onfinish = () => { bird.remove(); hook.classList.add('swung'); };
}

/* ----- 사진별 요청 ----- */
const needRequest = () => state.photos.filter((p) => String(p.num || '').trim() && !photoHasRequest(p));
const isBasicNote = (note) => ['ko', 'en', 'de'].some((lang) => getCopy(lang).basicNote === String(note || '').trim());
function setAllBasic() {
  needRequest().forEach((p) => { p.note = copy().basicNote; });
  updateSubmitState();
}

/* 보정 단계용 — 찜(별점) 사진에서 보정할 사진을 담는다. 토글식 다중 선택이라 픽커가 닫히지 않는다.
   기본 필터는 '별점만'(찜에서 고르는 게 모델), 찜이 없으면 전체. */
/* 사진번호 입력란용 — 찜 썸네일에서 골라 그 행의 번호를 채운다(단일 선택 후 닫힘).
   타이핑 대신 눈으로 고르게 해 달라는 요청(2026-08-25 사장님). */
/* ===== 동그라미 편집기 ===== */
let markEdit = { index: -1, active: -1, drag: null };
/* ===== 보정 방향 설문(세션당 1회, 1~5 · 3=스튜디오 표준) — 2026-10-15 =====
   축 skin·face·tone, keep = 지켜 달라는 것, note = 한마디(120자). 서버 normalizeSelectSurvey_ 와 같은 규칙.
   체형(body)은 2026-12-30 에 뺐다 — 기본 보정 범위 밖이라 묻지 않는다(사장님). 원하는 손님은 사진별 요청란에 적는다.
   전부 3이고 keep·note 가 비면 '표준 보정' — 서버는 빈 칸으로 저장한다. */
const SURVEY_AXES = ['skin', 'face', 'tone'];
const SURVEY_KEEP = ['moles', 'scars', 'dimples', 'gray', 'glasses'];
function normalizeSurvey(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  SURVEY_AXES.forEach((k) => { const n = parseInt(r[k], 10); out[k] = n >= 1 && n <= 5 ? n : 3; });
  out.keep = Array.isArray(r.keep) ? r.keep.map(String).filter((k, i, a) => SURVEY_KEEP.includes(k) && a.indexOf(k) === i) : [];
  out.note = String(r.note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return out;
}
function surveyIsDefault(s) { const n = normalizeSurvey(s); return SURVEY_AXES.every((k) => n[k] === 3) && !n.keep.length && !n.note; }
function surveyText(s, c) {
  const n = normalizeSurvey(s);
  const parts = SURVEY_AXES.map((k) => `${c.surveyAxes[k].label} ${n[k]}`);
  if (n.keep.length) parts.push(`${c.surveyKeepLabel}: ${n.keep.map((k) => c.surveyKeep[k] || k).join(', ')}`);
  if (n.note) parts.push(n.note);
  return parts.join(' · ');
}
function renderSurvey() {
  const box = document.getElementById('surveyBox');
  if (!box) return;
  box.classList.toggle('hidden', isReprintSession());   // 재주문엔 보정이 없다
  const c = copy();
  const sv = (state.survey = normalizeSurvey(state.survey));
  document.getElementById('surveyAxes').innerHTML = SURVEY_AXES.map((k) => {
    const a = c.surveyAxes[k]; const v = sv[k];
    return `<div class="survey-row" role="group" aria-label="${escapeHtml(a.label)}"><div class="survey-row-head"><span>${escapeHtml(a.label)}</span><span class="survey-row-pick">${v === 3 ? escapeHtml(c.surveyStd) : v}</span></div>`
      + `<div class="survey-scale">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="survey-btn" data-axis="${k}" data-val="${n}" aria-pressed="${n === v}">${n}${n === v ? pen('oval') : ''}</button>`).join('')}</div>`
      + `<div class="survey-ends"><span>${escapeHtml(a.lo)}</span><span>${escapeHtml(a.hi)}</span></div></div>`;
  }).join('');
  document.getElementById('surveyKeep').innerHTML = SURVEY_KEEP.map((k) => `<button type="button" class="survey-chip" data-keep="${k}" aria-pressed="${sv.keep.includes(k)}">${escapeHtml(c.surveyKeep[k] || k)}</button>`).join('');
  const note = document.getElementById('surveyNote');
  if (note) { note.placeholder = c.surveyNotePlaceholder; note.setAttribute('aria-label', c.surveyNotePlaceholder); if (note.value.trim() !== sv.note) note.value = sv.note; }
}
function wireSurvey() {
  const box = document.getElementById('surveyBox');
  if (!box) return;
  box.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.survey-btn'); const chip = ev.target.closest('.survey-chip');
    if (btn) state.survey[btn.dataset.axis] = Number(btn.dataset.val);
    else if (chip) { const i = state.survey.keep.indexOf(chip.dataset.keep); if (i >= 0) state.survey.keep.splice(i, 1); else state.survey.keep.push(chip.dataset.keep); }
    else return;
    renderSurvey(); updateSubmitState();
    const again = box.querySelector(btn ? `[data-axis="${btn.dataset.axis}"][data-val="${btn.dataset.val}"]` : `[data-keep="${chip.dataset.keep}"]`);
    again.focus({ preventScroll: true });
    stroke(again.querySelector('.pen'));
  });
  document.getElementById('surveyNote')?.addEventListener('input', (ev) => { state.survey.note = String(ev.target.value || '').slice(0, 120); updateSubmitState(); });
}

/* ===== 동그라미 구운 사진(메일용) — 2026-10-15 =====
   메일은 겹쳐 그리기를 못 하므로 제출 직전에 사진 위에 동그라미를 캔버스로 구워 JPEG 로 보낸다(서버가 세션 폴더/보정표시 에 저장).
   lh3 는 CORS 허용(ACAO *)이라 crossOrigin 로 그릴 수 있다. 실패하면 빈 값 — 서버는 원본 썸네일로 대신하고 ERP 는 겹쳐 그린다. */
const MARK_IMAGE_W = 720;
function markImageSig(photo) { return JSON.stringify(normalizeMarks(photo.marks)); }
function loadCorsImage(url, ms = 8000) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); reject(new Error('load')); };
    img.src = url;
  });
}
async function buildMarkImage(photo) {
  const key = stripExt(photo?.num || '');
  const p = key ? state.gallery.byKey.get(key) : null;
  if (!p || !p.id) return '';
  const img = await loadCorsImage(`https://lh3.googleusercontent.com/d/${encodeURIComponent(p.id)}=w${MARK_IMAGE_W}`);
  const W = Math.min(MARK_IMAGE_W, img.naturalWidth || MARK_IMAGE_W);
  const H = Math.max(1, Math.round(W * (img.naturalHeight || 1) / (img.naturalWidth || 1)));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H);
  normalizeMarks(photo.marks).forEach((m, i) => {
    const cx = m.x / 100 * W, cy = m.y / 100 * H, r = Math.max(6, m.r / 100 * W);   // r 은 사진 가로 기준 %(화면과 동일)
    g.lineWidth = Math.max(5, W / 150); g.strokeStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = Math.max(3, W / 260); g.strokeStyle = '#ffd166'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    const br = Math.max(11, W / 60); const by = Math.max(br + 2, cy - r - br - 4);
    g.fillStyle = '#ffd166'; g.beginPath(); g.arc(cx, by, br, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b1916'; g.font = `bold ${Math.round(br * 1.3)}px -apple-system, "Noto Sans KR", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1), cx, by + 1);
  });
  return cv.toDataURL('image/jpeg', 0.8);
}
async function buildMarkImages() {
  for (const photo of state.photos) {
    if (!photo?.marks?.length) { photo._markImage = ''; photo._markSig = ''; continue; }
    const sig = markImageSig(photo);
    if (photo._markImage && photo._markSig === sig) continue;
    try { photo._markImage = await buildMarkImage(photo); photo._markSig = sig; }
    catch (e) { console.warn('mark image skipped', photo.num, e); photo._markImage = ''; photo._markSig = ''; }
  }
}

function markEls() {
  return { root: $('markEditor'), img: $('markImg'), layer: $('markLayer'), list: $('markList'), title: $('markTitle'), hint: $('markHint'), done: $('markDone'), clear: $('markClearAll') };
}
function openMarkEditor(photoIndex) {
  const photo = state.photos[photoIndex];
  const key = stripExt(photo?.num || '');
  const p = key ? state.gallery.byKey.get(key) : null;
  if (!p) { setBanner(copy().markNeedPhoto, 'error'); return; }
  const E = markEls();
  markEdit = { index: photoIndex, active: -1, drag: null };
  photo.marks = normalizeMarks(photo.marks);
  const c = copy();
  E.title.textContent = c.markTitle(key);
  E.hint.textContent = c.markHint;
  E.done.textContent = c.markDone;
  E.clear.textContent = c.markClearAll;
  E.img.src = p.full || p.thumb;
  E.img.alt = p.name || key;
  renderMarks();
  E.root.showModal();
  fitMarkImage();
}
/* 사진은 스테이지 안에 다 보여야 한다 — 잘리면 잘린 부분엔 표시를 못 한다. 스테이지 실제 높이에 맞춘다. */
function fitMarkImage() {
  if (!$('markEditor').open) return;
  requestAnimationFrame(() => { $('markImg').style.maxHeight = Math.max(160, $('markStage').clientHeight - 24) + 'px'; });
}
function currentMarks() { const ph = state.photos[markEdit.index]; return ph ? (ph.marks = normalizeMarks(ph.marks)) : []; }
function renderMarks() {
  const E = markEls();
  const marks = currentMarks();
  const c = copy();
  E.clear.classList.toggle('hidden', !marks.length);
  E.layer.innerHTML = marks.map((m, i) => `<div class="mark-circle${i === markEdit.active ? ' active' : ''}" data-mark-i="${i}" style="left:${m.x}%;top:${m.y}%;width:${m.r * 2}%;"><span class="mark-no">${i + 1}</span></div>`).join('');
  E.list.innerHTML = marks.length
    ? marks.map((m, i) => `<div class="mark-item" data-mark-item="${i}"><span class="mark-idx">${i + 1}</span><input data-mark-text="${i}" value="${escapeHtml(m.t)}" maxlength="120" placeholder="${escapeHtml(c.markTextPlaceholder)}" aria-label="${escapeHtml(`${c.markTextPlaceholder} ${i + 1}`)}" autocomplete="off"><button type="button" class="text-btn" data-mark-del="${i}">${escapeHtml(c.markDelete)}</button></div>`).join('')
    : `<div class="mark-empty">${escapeHtml(c.markEmpty)}</div>`;
  E.list.querySelectorAll('[data-mark-text]').forEach((input) => {
    input.addEventListener('input', () => { const m = currentMarks()[Number(input.dataset.markText)]; if (m) m.t = input.value.slice(0, 120); });
    input.addEventListener('focus', () => { markEdit.active = Number(input.dataset.markText); E.layer.querySelectorAll('.mark-circle').forEach((el) => el.classList.toggle('active', Number(el.dataset.markI) === markEdit.active)); });
  });
  E.list.querySelectorAll('[data-mark-del]').forEach((btn) => btn.addEventListener('click', () => { currentMarks().splice(Number(btn.dataset.markDel), 1); markEdit.active = -1; renderMarks(); }));
}
function markPointPct(ev) {
  const r = markEls().layer.getBoundingClientRect();
  return { x: Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((ev.clientY - r.top) / r.height) * 100)), w: r.width, h: r.height };
}
function wireMarkEditor() {
  const E = markEls();
  window.addEventListener('resize', fitMarkImage);
  E.img.addEventListener('load', fitMarkImage);
  E.done.addEventListener('click', () => E.root.close());
  E.root.addEventListener('close', () => { markEdit = { index: -1, active: -1, drag: null }; renderPhotos(); updateSubmitState(); });
  E.clear.addEventListener('click', () => { const ph = state.photos[markEdit.index]; if (ph) ph.marks = []; markEdit.active = -1; renderMarks(); });
  E.layer.addEventListener('pointerdown', (ev) => {
    if (markEdit.index < 0) return;
    ev.preventDefault();
    E.layer.setPointerCapture(ev.pointerId);
    const pt = markPointPct(ev);
    const circle = ev.target.closest('.mark-circle');
    if (circle) {
      const i = Number(circle.dataset.markI); const m = currentMarks()[i];
      markEdit.active = i; markEdit.drag = { kind: 'move', i, dx: m.x - pt.x, dy: m.y - pt.y };
      renderMarks();
      return;
    }
    if (currentMarks().length >= MARK_MAX) return;
    markEdit.drag = { kind: 'draw', x0: pt.x, y0: pt.y, el: null };
    const el = document.createElement('div'); el.className = 'mark-circle drawing'; el.style.left = pt.x + '%'; el.style.top = pt.y + '%'; el.style.width = '0%';
    E.layer.appendChild(el); markEdit.drag.el = el;
  });
  E.layer.addEventListener('pointermove', (ev) => {
    const d = markEdit.drag; if (!d) return;
    const pt = markPointPct(ev);
    if (d.kind === 'move') {
      const m = currentMarks()[d.i]; if (!m) return;
      m.x = Math.min(100, Math.max(0, pt.x + d.dx)); m.y = Math.min(100, Math.max(0, pt.y + d.dy));
      const el = E.layer.querySelector(`.mark-circle[data-mark-i="${d.i}"]`); if (el) { el.style.left = m.x + '%'; el.style.top = m.y + '%'; }
      return;
    }
    // 그리기: 시작점이 중심, 끌어낸 거리가 반지름(사진 가로 % — 세로 거리도 가로 기준으로 환산해 원이 찌그러지지 않게)
    const dx = pt.x - d.x0, dy = (pt.y - d.y0) * (pt.h / pt.w);
    d.r = Math.min(50, Math.sqrt(dx * dx + dy * dy));
    if (d.el) d.el.style.width = (d.r * 2) + '%';
  });
  const finish = (ev) => {
    const d = markEdit.drag; if (!d) return;
    markEdit.drag = null;
    if (d.kind === 'draw') {
      if (d.el) d.el.remove();
      const r = Math.max(4, Number(d.r) || 0);          // 탭만 하면 4% 원
      const marks = currentMarks();
      marks.push({ x: d.x0, y: d.y0, r: Math.min(50, r), t: '' });
      markEdit.active = marks.length - 1;
      renderMarks();
      const input = E.list.querySelector(`[data-mark-text="${markEdit.active}"]`); if (input) input.focus();
    }
    try { E.layer.releasePointerCapture(ev.pointerId); } catch (_) {}
  };
  E.layer.addEventListener('pointerup', finish);
  E.layer.addEventListener('pointercancel', finish);
}

function openRetouchPicker() { openPicker('retouch'); }
function openPicker(mode, target = -1) {
  const starred = (mode === 'retouch' || mode === 'assign') && state.gallery.ratings.size > 0;
  Object.assign(picker, { mode, target, filter: starred ? 'starred' : 'all', count: PICK_PAGE * 2 });
  $('printPickerSearch').value = '';
  if (!state.gallery.loaded && !state.gallery.loading) loadGallery();
  $('printPicker').showModal();
  renderPicker();
}

/* ⚠ 고를 때마다 격자를 다시 그리지 말 것 — 받던 드라이브 썸네일이 끊겨 가로줄이 찢긴 채 남는다(2026-08-25). 표시와 제목만 고친다(pickPhoto).
   사진을 아직 받는 중이면 다 받은 뒤 한 번만 다시 그린다(applyGalleryPayload 끝의 refreshPicker). */
function renderPicker() {
  const c = copy(), g = state.gallery, term = $('printPickerSearch').value.toLowerCase().trim();
  const star = (p) => getStarOf(stripExt(p.name)), counts = [1, 2, 3, 4, 5].map((n) => g.photos.filter((p) => star(p) === n).length);
  picker.list = byStars(g.photos.filter((p) => (!term || p.name.toLowerCase().includes(term))
    && (picker.filter === 'all' || (picker.filter === 'starred' ? star(p) > 0 : star(p) === Number(picker.filter)))));
  const chip = (key, label, n) => `<button type="button" class="star-filter${picker.filter === key ? ' active' : ''}" data-pp-filter="${key}" aria-pressed="${picker.filter === key}">${label} <i>${n}</i></button>`;
  $('printPickerChips').innerHTML = chip('all', escapeHtml(c.filterAll), g.photos.length) + chip('starred', escapeHtml(c.filterRated), counts.reduce((a, b) => a + b, 0))
    + [5, 4, 3, 2, 1].filter((n) => counts[n - 1]).map((n) => chip(String(n), `<span class="st on"></span>${n}`, counts[n - 1])).join('');
  paintPickerHead();
  $('printPickerGrid').innerHTML = pickCellsHtml(picker.list, picker.count, 'sheet') || `<p class="empty-state">${escapeHtml(g.loaded ? c.galleryNoPhotos : c.galleryLoadingStart)}</p>`;
}
function refreshPicker() {
  if ($('printPicker').open && (state.gallery.fullLoaded || !$('printPickerGrid').querySelector('.gallery-cell'))) renderPicker();
}
function paintPickerHead() {
  const c = copy(), s = pickState(), many = picker.mode === 'retouch' || picker.mode === 'add';
  $('printPickerTitleText').textContent = picker.mode === 'retouch' || picker.mode === 'assign' ? c.assignPickerTitle : c.printPickerTitle;
  $('printPickerHintText').textContent = picker.mode === 'add' ? c.pickPrintsHint(new Set(state.prints.map((p) => printNumKey(p.photoNum)).filter(Boolean)).size)
    : picker.mode === 'retouch' ? [s.total ? c.picked(s.used, s.total) : c.pickedOnly(s.chosen), s.left ? c.canPick(s.left) : '', els.extraCost.textContent].filter(Boolean).join(' ')
      : c.pickOneHint;
  $('printPickerClose').textContent = many ? c.pickerDone : c.lbClose;
}
function wirePicker() {
  const box = $('printPicker');
  $('printPickerClose').addEventListener('click', () => box.close());
  $('printPickerSearch').addEventListener('input', () => { picker.count = PICK_PAGE * 2; renderPicker(); });
  $('printPickerChips').addEventListener('click', (ev) => { const b = ev.target.closest('[data-pp-filter]'); if (b) { picker.filter = b.dataset.ppFilter; picker.count = PICK_PAGE * 2; renderPicker(); } });
  $('printPickerGrid').addEventListener('click', (ev) => {
    if (ev.target.closest('[data-more]')) { picker.count += PICK_PAGE * 2; renderPicker(); return; }
    const key = ev.target.closest('[data-pick-key]')?.dataset.pickKey;
    if (!key) return;
    if (picker.mode === 'retouch') { pickPhoto(key); paintPickerHead(); return; }
    if (picker.mode === 'add') {
      const at = state.prints.findLastIndex((p) => printNumKey(p.photoNum) === printNumKey(key));
      if (at < 0) addPrintRow(key); else state.prints.splice(at, 1);
      markCells(box, key, isPickMarked(key));
      paintPickerHead();
      return;
    }
    if (picker.mode === 'assign') { const p = state.photos[picker.target]; if (p) { p.num = key; settleRows(); } }
    if (picker.mode === 'print' && state.prints[picker.target]) state.prints[picker.target].photoNum = key;
    if (picker.mode === 'card') state.photocard[picker.target] = key;
    box.close();
  });
  box.addEventListener('close', () => { if (picker.mode === 'card') renderPhotocardBox(); else if (state.step === 2) renderPick(); else if (state.step === 3) renderPrints(); updateSubmitState(); });
}

/* 포함 포토카드 — 앞면·뒷면 사진과 메모 */
function renderPhotocardBox() {
  const box = els.photocardBox, on = hasIncludedPhotocard();
  box.classList.toggle('hidden', !on);
  if (!on) { box.innerHTML = ''; return; }
  const c = copy(), mode = PHOTOCARD_MODES.includes(state.photocard.mode) ? state.photocard.mode : 'retouched';
  const face = (side, label) => {
    const key = stripExt(state.photocard[side]), p = state.gallery.byKey.get(key);
    return `<div class="req-ph"><span class="fine">${escapeHtml(label)}</span>${p ? phHtml(p, '160px', 'button', `type="button" data-card-side="${side}" aria-label="${escapeHtml(`${label} ${key}`)}"`) : `<button type="button" class="blank" data-card-side="${side}">${escapeHtml(key || c.printPickPhoto)}</button>`}</div>`;
  };
  box.innerHTML = `<h2 class="gap">${escapeHtml(c.pcTitle)}</h2><p class="fine">${escapeHtml(c.pcCopy(c.pcCount(Math.max(1, getIncludedPhotocardCount()))))}</p>
    <div class="either">${PHOTOCARD_MODES.map((value) => `<label class="radio-card${mode === value ? ' active' : ''}"><input type="radio" name="photocardMode" value="${value}"${mode === value ? ' checked' : ''}><span><b>${escapeHtml(photocardModeLabel(value))}</b><small>${escapeHtml(photocardModeHelp(value))}</small></span></label>`).join('')}</div>
    <div class="faces">${face('frontNum', c.pcFront)}${face('backNum', c.pcBack)}</div>
    <label class="field">${escapeHtml(c.pcNote)}<textarea data-photocard-note rows="2" placeholder="${escapeHtml(c.pcNotePlaceholder)}">${escapeHtml(state.photocard.note || '')}</textarea></label>`;
  box.querySelectorAll('input[name="photocardMode"]').forEach((input) => input.addEventListener('change', () => { state.photocard.mode = input.value; renderPhotocardBox(); updateSubmitState(); }));
  box.querySelectorAll('[data-card-side]').forEach((btn) => btn.addEventListener('click', () => openPicker('card', btn.dataset.cardSide)));
  box.querySelector('[data-photocard-note]').addEventListener('input', (ev) => { state.photocard.note = ev.target.value; updateSubmitState(); });
}

/* 인원 선택 — 프로필 세션에서만 뜬다. 한 컷에 몇 명이 나오는지는 고객만 아는 정보이고,
   프로필은 1인 기준 가격이라 인원수만큼 보정 슬롯을 쓴다(사장님 확정 2026-09-23).
   기본값 1 — 대다수 프로필 컷이 1인이라 고객이 아무것도 안 만져도 종전과 같게 동작한다. */
function personPickerHtml(photo, index) {
  if (!showPersonsPicker()) return '';
  const c = copy(), current = normalizePersons(photo.persons), companion = companionFee() > 0;
  return `<div class="persons" role="group" aria-label="${escapeHtml(c.personLabel)}">${escapeHtml(c.personLabel)} <small>${escapeHtml(companion ? c.personHintCompanion(euro(companionFee())) : c.personHint)}</small><div class="person-picker">${(companion ? [1, 2, 3, 4, 5, 6] : [1, 2, 3]).map((n) => `<button type="button" class="person-opt${current === n ? ' on' : ''}" data-photo-persons="${index}" data-persons="${n}" aria-pressed="${current === n}">${escapeHtml(companion ? c.personOptExact(n) : c.personOpt(n))}</button>`).join('')}</div></div>`;
}

function renderPhotos() {
  const c = copy();
  els.photoList.innerHTML = state.photos.map((photo, i) => (photo.isBonus && isRetouchRowEmpty(photo) ? '' : requestHtml(photo, i))).join('')
    || `<p class="empty-state">${escapeHtml(c.retouchEmpty)}</p>`;
  els.photoList.querySelectorAll('textarea').forEach(syncRetouchScopeHint);
  paintRequests();
}

/* 적는 동안 바뀌는 것만: '기본 보정' 단추와 한꺼번에 채우는 단추 */
function paintRequests() {
  const n = needRequest().length;
  els.allBasicBtn.classList.toggle('hidden', !n);
  els.allBasicBtn.textContent = copy().allBasicBtn(n, n === chosenRows().length);
  els.photoList.querySelectorAll('[data-basic]').forEach((btn) => {
    const photo = state.photos[btn.dataset.basic], basic = isBasicNote(photo.note);
    btn.setAttribute('aria-pressed', String(basic));
    btn.classList.toggle('hidden', !basic && photoHasRequest(photo));   // 이미 적은 글을 덮어쓰지 않는다
  });
}
function requestHtml(photo, i) {
  const c = copy(), key = stripExt(photo.num), k = escapeHtml(key), p = state.gallery.byKey.get(key), marks = (photo.marks || []).length, paid = rowExtra(photo, i);
  const seat = photo.isService ? c.badgeService : photo.isBonus ? c.badgeBonus : '';
  const thumb = p
    ? phHtml(p, '118px', 'button', `type="button" data-zoom-key="${k}" data-zoom-from="chosen" aria-label="${escapeHtml(c.galleryZoomAria)}"`)
    : `<button type="button" class="blank" data-assign="${i}">${escapeHtml(key && state.gallery.fullLoaded ? c.thumbNotFound : key ? '' : c.thumbEmpty)}</button>`;
  return `<div class="req"><div class="req-ph">${thumb}</div><div>
      <div class="req-head">${!p && photo.source === 'manual' ? `<input data-photo-num="${i}" value="${escapeHtml(photo.num)}" placeholder="${escapeHtml(c.entryPhotoNumPlaceholder)}" aria-label="${escapeHtml(c.entryPhotoNum)}" autocomplete="off">` : `<b>${k}</b>`}${seat ? `<span class="tag">${escapeHtml(seat)}</span>` : ''}${paid ? `<span class="tag paid">+${euro(paid)}</span>` : ''}<button type="button" class="text-btn" data-remove-photo="${i}">${escapeHtml(c.entryRemove)}</button></div>
      <textarea data-photo-note="${i}" rows="3" aria-label="${escapeHtml(`${c.entryNoteLabel} ${key}`)}" placeholder="${escapeHtml(retouchNotePlaceholder())}">${escapeHtml(photo.note || '')}</textarea>
      ${marks ? `<p class="req-marks">${escapeHtml(markSummaryText(photo))}</p>` : ''}
      <div class="req-tools">${p ? `<button type="button" class="text-btn" data-mark-photo="${i}">${escapeHtml(marks ? c.markBtnCount(marks) : c.markBtn)}</button>` : ''}<button type="button" class="text-btn" data-basic="${i}">${escapeHtml(c.basicBtn)}</button></div>
      ${personPickerHtml(photo, i)}</div></div>`;
}

/* 새 인화 한 줄 — 아직 남은 포함 사이즈를 먼저, 없으면 시그니처 10×15 */
function addPrintRow(photoNum) {
  const remaining = getPrintQuotaSummary().find((q) => q.remaining > 0);
  state.prints.push({ photoNum, printId: remaining ? remaining.id : 'basic_10x15', qty: 1, finish: 'full' });
}

/* 포함 인화 미리 채우기 (2026-08-07)
 * 포함 쿼터는 '할인 근거'로만 쓰이고 주문으로는 변환되지 않았다. 그래서 고객이 손으로
 * 넣지 않으면 포함분이 통째로 소실됐다 — 실제 사고: 스튜디오 Basic(A4 1 + 10×15 2) 세션에서
 * A4 1장만 넘어옴(고객이 인화를 한 줄만 추가했고, 그 줄의 기본값이 쿼터 첫 항목인 A4 였다).
 * 출력 단계 진입 시 쿼터를 행으로 펼치고, 보정 리스트 순서대로 사진번호까지 배정한다
 * ('보정본은 출력 선택이 없어도 기본 인화' 규칙을 여기서 실현).
 * 고객이 지운 건 지운 대로 둔다 — 한 세션에 한 번만 채운다. */
function seedIncludedPrints() {
  if (state.printsSeeded) return;
  // 수정 모드는 기존 제출분이 복원돼 있다 — 덮어쓰면 고객이 지웠던 항목이 되살아난다
  if (state.editMode) { state.printsSeeded = true; return; }
  if (state.prints.length) { state.printsSeeded = true; return; }
  // 마이리얼트립·디지털 전용 등 실물 산출이 없는 세션엔 채우지 않는다
  if (!sessionHasIncludedDeliveryOutput()) return;
  const numOf = (photo) => String(photo?.num || '').trim();
  /* 상품 포함 쿼터는 **일반 보정본**에만 배정한다. 보너스·서비스 컷은 각자 10×15 를 따로 받으므로
     (사장님 확정 2026-08-07) 여기서 섞으면 쿼터 한 장을 공짜 컷이 삼켜 일반 보정본이 밀린다. */
  const regularNums = state.photos.filter((p) => !p?.isBonus && !p?.isService).map(numOf).filter(Boolean);
  const bonusNums = state.photos.filter((p) => p?.isBonus && !p?.isService).map(numOf).filter(Boolean);
  const serviceNums = state.photos.filter((p) => p?.isService).map(numOf).filter(Boolean);

  const quota = getSessionIncludedPrintQuota();
  const seeded = [];
  let cursor = 0;
  quota.forEach((item) => {
    for (let i = 0; i < (Number(item.qty) || 0); i += 1) {
      // 보정본이 모자라면 빈칸 — 고객이 고르게 둔다(임의 배정 금지)
      seeded.push({ photoNum: regularNums[cursor] || '', printId: item.id, qty: 1, finish: 'full' });
      cursor += 1;
    }
  });
  // 서비스 컷 / 마케팅 보너스 컷: 슬롯마다 시그니처 10×15 1장 (번호가 아직 비면 건너뛴다 — 크레딧은 번호로 붙는다)
  serviceNums.forEach((num) => seeded.push({ photoNum: num, printId: BASIC_10X15_ID, qty: 1, finish: 'full' }));
  if (state.marketing === 'Y') {
    bonusNums.forEach((num) => seeded.push({ photoNum: num, printId: BASIC_10X15_ID, qty: 1, finish: 'full' }));
  }
  if (!seeded.length) return;
  state.prints.push(...seeded);
  state.printsSeeded = true;
}

/* 보정할 사진을 더 고르고 돌아왔다 — 사진이 비어 있는 포함 인화에 새로 고른 사진을 차례로 넣는다 */
function fillEmptyPrints() {
  const printed = new Set(state.prints.map((p) => printNumKey(p.photoNum)));
  const fresh = getRegularPhotos().map((p) => String(p.num || '').trim()).filter((num) => num && !printed.has(printNumKey(num)));
  state.prints.forEach((p) => { if (!String(p.photoNum || '').trim() && fresh.length) p.photoNum = fresh.shift(); });
}

/* 구간은 세션 페이로드(volumeTiers)가 정본이라 설정 시트를 고치면 문구도 같이 따라온다. */
function renderPrintVolumeNote() {
  const c = copy(), tiers = getVolumeTiers('print'), pd = calcPrintDiscount(), lines = [];
  if (tiers.length) lines.push(`${c.vdTiersLabel}: ${tiers.map((t) => c.vdTierItem(t.count, t.percent)).join(', ')}`);
  if (pd.vd.percent > 0) lines.push(c.vdNowApplied(pd.units, pd.vd.percent, euro(pd.vd.discount)));
  if (pd.vd.remainToNext > 0 && pd.units > 0) lines.push(c.vdRemain(pd.vd.remainToNext, pd.vd.nextPercent));
  els.printVolumeNote.classList.toggle('hidden', !lines.length);
  els.printVolumeNote.innerHTML = lines.map(escapeHtml).join('<br>');
}

/* ===== 인화 (3단계) — 줄은 한 번 만들고, 사이즈·수량·마감을 바꾸면 그 자리에서 고쳐 그린다. 종이가 커지고 작아지는 것이 보인다 ===== */
function renderPrints() {
  const c = copy(), options = getSelectablePrintOptions();
  els.s3Copy.textContent = isReprintSession() ? c.s3CopyReprint : getSessionIncludedPrintQuota().length ? c.s3Copy : c.s3CopyExtra;
  els.printList.innerHTML = state.prints.map((print, i) => `<div class="pr">
      <div class="pr-paper"><button type="button" class="sheet-paper" data-print-pick="${i}"></button><span class="gallery-name"></span><button type="button" class="text-btn" data-print-pick="${i}"></button></div>
      <div class="pr-main">
        <label>${escapeHtml(c.printPaperType)}<select data-print-type="${i}">${options.map((o) => `<option value="${o.id}">${escapeHtml(o.label)}</option>`).join('')}</select></label>
        <p class="pr-note pr-about"></p>
        <div class="edge" role="group" aria-label="${escapeHtml(c.finishGroupAria)}">${['full', 'border'].map((f) => `<button type="button" class="text-btn" data-finish-idx="${i}" data-finish="${f}">${escapeHtml(f === 'full' ? c.finishFull : c.finishBorder)}</button>`).join('')}</div>
        <p class="pr-note pr-finish"></p>
        <label class="pr-quote">${escapeHtml(c.quoteNoteLabel)}<textarea data-quote-note="${i}" rows="2" placeholder="${escapeHtml(c.quoteNotePlaceholder)}">${escapeHtml(print.note || '')}</textarea></label>
        <div class="pr-line"><div class="qty"><button type="button" data-qty-of="${i}" data-by="-1" aria-label="${escapeHtml(c.qtyLess)}">−</button><input data-print-qty="${i}" type="number" inputmode="numeric" min="1" max="99" aria-label="${escapeHtml(c.printQty)}"><button type="button" data-qty-of="${i}" data-by="1" aria-label="${escapeHtml(c.qtyMore)}">+</button></div><strong class="pr-price"></strong></div>
        <p class="pr-note pr-sum"></p>
        <div class="pr-foot"><button type="button" class="text-btn" data-remove-print="${i}">${escapeHtml(c.entryRemove)}</button></div>
      </div></div>`).join('') || `<p class="empty-state">${escapeHtml(c.printEmpty)}</p>`;
  paintPrints();
}
function paintPrints() {
  const c = copy(), anns = computePrintAnnotations();
  els.printList.querySelectorAll('.pr').forEach((row, i) => {
    const print = state.prints[i], ann = anns[i], type = normalizePrintTypeId(print.printId), quote = isQuotePrintId(type), frame = /^frame_/.test(type);
    const key = stripExt(print.photoNum), p = state.gallery.byKey.get(key), r = p ? ratioOf(p) : 0.6667, $r = (s) => row.querySelector(s);

    const paper = $r('.sheet-paper'), long = PAPER_PX[type] || 88, a = quote ? Math.min(r, 1 / r) : printAspect(type.replace('frame_', 'premium_'));
    paper.style.cssText = `--w:${Math.round(r > 1 ? long : long * a)}px;--a:${r > 1 ? 1 / a : a};--m:${!quote && !frame && print.finish === 'border' ? 0.06 : 0}`;   // 종이 방향은 사진을 따른다
    paper.classList.toggle('framed', frame);
    if (paper.dataset.of !== `${key}/${!!p}`) {
      paper.dataset.of = `${key}/${!!p}`;
      paper.classList.toggle('void', !p);
      paper.innerHTML = p ? `<img src="${escapeHtml(p.thumb)}" srcset="${escapeHtml(p.thumbSet || '')}" sizes="170px" data-ph="${escapeHtml(phKey(p))}" data-fallback="${escapeHtml(p.fallback || '')}" alt="" referrerpolicy="no-referrer">` : escapeHtml(key || c.printPickPhoto);
    }
    const pick = key ? c.printChangePhoto : c.printPickPhoto;
    paper.setAttribute('aria-label', `${key} ${pick}`.trim());
    $r('.gallery-name').textContent = key ? c.printOf(key, ann.isRetouched) : '';
    $r('.pr-paper .text-btn').textContent = pick;

    $r('select').value = type;
    $r('.pr-about').innerHTML = [getPrintTierCopy(type, state.lang)?.paper, quote ? escapeHtml(c.printQuoteNote) : ''].filter(Boolean).join('<br>');
    $r('.pr-finish').textContent = quote || frame ? '' : print.finish === 'border' ? c.finishHelpBorder : c.finishHelpFull;
    $r('.edge').classList.toggle('hidden', quote || frame);   // 액자는 마운트가 가장자리를 덮고, 견적형은 규격이 아직 없다
    $r('.edge').querySelectorAll('button').forEach((btn) => btn.setAttribute('aria-pressed', String((print.finish === 'border' ? 'border' : 'full') === btn.dataset.finish)));
    $r('.pr-quote').classList.toggle('hidden', !quote);

    const qty = $r('.qty input');
    if (qty !== document.activeElement) qty.value = print.qty;
    $r('[data-by="-1"]').disabled = print.qty <= 1;
    /* 견적형은 0원이지만 무료가 아니다 — 아직 값이 정해지지 않은 것이다(2026-09-10 라이브 실측) */
    $r('.pr-price').textContent = quote ? c.printQuotePending : ann.amount ? euro(ann.amount) : c.printFree;
    $r('.pr-sum').textContent = quote ? '' : printSumText(ann);
  });
  renderPrintQuota();
  renderPrintVolumeNote();
  updateSubmitState();
}

/* 왜 이 값인지: 포함 / 포함분을 뺀 차액 / 서비스 컷·보너스 컷 할인 / 장수 × 값. 장마다 빼 주는 값이 달라 섞인 줄은 장수만 말한다 */
function printSumText(ann) {
  const c = copy(), off = ann.serviceDiscount + ann.bonusDiscount;
  const main = ann.quotaDiffQty > 0 ? c.printQuotaDiffLine(ann.includedQty, ann.quotaDiffQty, Math.max(0, ann.chargedQty - ann.quotaDiffQty))
    : ann.includedQty >= ann.qty ? c.printIncludedFree
      : ann.includedQty > 0 ? c.printIncludedPlusExtra(ann.includedQty, ann.chargedQty, euro(ann.unit))
        : c.printExtraLine(ann.qty, euro(ann.unit));
  return main + (off > 0 ? ` ${ann.serviceDiscount > 0 ? c.badgeService : c.badgeBonus} −${euro(off)}` : '');
}
function wirePrints() {
  const count = (v) => Math.min(99, Math.max(1, Math.floor(Number(v)) || 1));
  els.addPrintBtn.addEventListener('click', () => openPicker('add'));
  els.printList.addEventListener('click', (ev) => {
    const d = ev.target.closest('button')?.dataset;
    if (!d) return;
    if (d.printPick) openPicker('print', Number(d.printPick));
    else if (d.finishIdx) { state.prints[d.finishIdx].finish = d.finish; paintPrints(); }
    else if (d.qtyOf) { const p = state.prints[d.qtyOf]; p.qty = count(p.qty + Number(d.by)); paintPrints(); }
    else if (d.removePrint) { state.prints.splice(Number(d.removePrint), 1); renderPrints(); }
  });
  els.printList.addEventListener('input', (ev) => {
    const d = ev.target.dataset;
    if (d.printQty) { state.prints[d.printQty].qty = count(ev.target.value); paintPrints(); }
    if (d.quoteNote) { state.prints[d.quoteNote].note = ev.target.value; updateSubmitState(); }
  });
  els.printList.addEventListener('change', (ev) => {
    const d = ev.target.dataset;
    if (d.printType) { state.prints[d.printType].printId = ev.target.value; paintPrints(); }
    if (d.printQty) ev.target.value = state.prints[d.printQty].qty;
  });
}

/* 사진이 비어 있는 인화가 남았다 — 고르거나, 그 줄은 빼고 진행한다. 막지 않는다 */
async function askEmptyPrints(here) {
  const c = copy(), empty = state.prints.filter((p) => !String(p.photoNum || '').trim());
  if (!empty.length) return true;
  here();
  const n = await ask({ title: c.emptyPrintTitle(empty.length), text: c.emptyPrintText, buttons: [{ label: c.printPickPhoto }, { label: c.emptyPrintSkip, attr: 'data-ask-skip' }] });
  if (n === 0) openPicker('print', state.prints.indexOf(empty[0]));
  if (n !== 1) return false;
  state.prints = state.prints.filter((p) => !empty.includes(p));
  renderPrints();
  return true;
}

/* 받는 방법 한 줄 — 제출한 뒤의 표에 쓴다 */
function getDeliveryReviewText() {
  const c = copy(), when = state.pickupDate && state.pickupTime ? `${ymdFull(state.pickupDate)} ${state.pickupTime}` : '';
  if (state.deliveryMethod === 'mail') return [c.deliveryMail, getMailNameForSubmission(), formatMailAddressForReview(getMailAddressForSubmission())].filter(Boolean).join(', ');
  return c.deliveryPickup + (when ? ` (${when})` : '');
}

/* ===== 확인 (4단계) ===== */
function updateReview() {
  const c = copy(), go = (step, label) => `<button type="button" class="text-btn" data-go="${step}">${escapeHtml(label)}</button>`;
  els.submitHint.textContent = state.testMode ? c.submitHintTest : c[npKey('s4Copy')];

  const rows = state.photos.map((photo, i) => [photo, i]).filter(([photo]) => !isRetouchRowEmpty(photo));
  els.reviewPhotos.innerHTML = rows.map(([photo, i]) => {
    const key = stripExt(photo.num), p = state.gallery.byKey.get(key), paid = rowExtra(photo, i), n = normalizePersons(photo.persons);
    const tags = [photo.isService ? c.badgeService : photo.isBonus ? c.badgeBonus : '', showPersonsPicker() && n > 1 ? (companionFee() > 0 ? c.personOptExact(n) : c.personOpt(n)) : ''].filter(Boolean);
    const lines = [String(photo.note || '').trim(), photo.marks?.length ? markSummaryText(photo) : ''].filter(Boolean);
    return `<div class="rev-photo">${p ? phHtml(p, '72px') : '<span class="ph bad"></span>'}<div><b>${escapeHtml(key)}</b>${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}${paid ? `<span class="tag paid">+${euro(paid)}</span>` : ''}<p>${escapeHtml(lines.join('\n'))}</p></div></div>`;
  }).join('') || `<p class="empty-state">${escapeHtml(state.prints.length ? c.reviewNoRetouchPrints : c.reviewNoRetouch)}</p>`;
  $('reviewSurvey').textContent = rows.length ? `${c.reviewSurvey}: ${surveyIsDefault(state.survey) ? c.surveyDefaultText : surveyText(state.survey, c)}` : '';
  const left = isReprintSession() ? '' : leftSentence();
  els.reviewLeft.classList.toggle('hidden', !left);
  els.reviewLeft.innerHTML = left ? `<p>${escapeHtml(left)}</p>${pickState().left ? go(2, c.leftGo) : ''}` : '';

  const card = hasIncludedPhotocard();
  els.reviewPhotocardBlock.classList.toggle('hidden', !card);
  els.reviewPhotocard.textContent = card ? getPhotocardReviewText() : '';

  const anns = computePrintAnnotations(), unused = getPrintQuotaSummary().filter((q) => q.remaining > 0);
  els.reviewPrints.innerHTML = (state.prints.map((print, i) => {
    const a = anns[i], label = printOptionLabel(a.option);
    const price = isQuotePrintId(print.printId) ? c.printQuotePending : a.amount ? euro(a.amount) : a.includedQty >= a.qty ? c.reviewIncluded : c.printFree;
    return `<div class="rev-line"><span>${escapeHtml(c.reviewPrintLine(c.printOf(stripExt(print.photoNum) || '-', a.isRetouched), label, a.qty))}</span><span>${escapeHtml(price)}</span></div>`;
  }).join('') || `<p class="empty-state">${escapeHtml(c.reviewNoPrints)}</p>`)
    /* 무료 포함분을 안 담고 내면 조용히 사라진다. 막지는 않는다(적게 받는 것도 고객 선택) — 몰랐을 수 있어 알린다(2026-08-10) */
    + (unused.length ? `<div class="rev-warn"><p>${escapeHtml(c.unusedQuotaWarn(unused.map((q) => `${q.label} × ${q.remaining}`).join(', ')))}</p>${go(3, c.unusedQuotaGoBtn)}</div>` : '');

  els.reviewMarketing.textContent = state.marketing === 'Y' ? c.marketingYes : c.marketingNo;
  syncDeliveryUi();
  renderOrder();
}

/* 값과 날짜 — 급행을 켜고 끌 때는 이쪽만 다시 그린다 */
function renderOrder() {
  const c = copy(), r = calcRetouchDiscount(), comp = companionTotals(), p = calcPrintDiscount(), x = expressAmount(), lines = [];
  if (r.raw > 0) lines.push([c.lineRetouch(r.count, euro(state.session?.retouchPrice)), euro(r.raw)]);
  if (r.vd.discount > 0) lines.push([c.lineVolume(r.vd.percent), `−${euro(r.vd.discount)}`]);
  if (comp.amount > 0) lines.push([c.companionLine(comp.count, euro(comp.fee)), euro(comp.amount)]);
  if (p.raw > 0) lines.push([c.linePrints, euro(p.raw)]);
  if (p.vd.discount > 0) lines.push([c.lineVolume(p.vd.percent), `−${euro(p.vd.discount)}`]);
  if (x > 0) lines.push([c.lineExpress, euro(x)]);
  els.orderLines.innerHTML = lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
  els.reviewTotal.textContent = euro(calcTotal());
  renderDueBox();
  renderExpressBox();
  syncOrderLegal();
  updateSubmitState();
}

/* 날짜 — 표와 완료 화면에 쓰는 온전한 꼴. 한국어는 "2027년 1월 5일(화)" */
function ymdFull(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(ymd || '');
  if (state.lang === 'ko') return `${m[1]}년 ${ymdShort(ymd)}`;
  return new Intl.DateTimeFormat(state.lang === 'de' ? 'de-DE' : 'en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
}

/* 문장 안에 쓰는 긴 날짜 — "Wednesday, January 13" / "Mittwoch, 13. Januar". 한국어는 짧은 꼴(1월 13일(수))이 곧 문장 꼴이다. */
function ymdLong(ymd) {
  if (state.lang === 'ko' || !/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return ymdShort(ymd);
  return new Intl.DateTimeFormat(state.lang === 'de' ? 'de-DE' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`)).replace(/(\d\.) | (?=\d)/g, '$1\u00a0');
}

function ymdShort(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const wd = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  const W = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] };
  if (state.lang === 'de') return `${W.de[wd]}, ${m[3]}.${m[2]}.`;
  if (state.lang === 'en') return `${W.en[wd]}, ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${Number(m[3])}`;
  return `${Number(m[2])}월\u00a0${Number(m[3])}일\u2060(${W.ko[wd]})`;   // 줄 끝에서 갈라지지 않게
}
function renderExpressBox() {
  const x = state.session?.express, c = copy(), bought = !!x?.atBooking && hasRetouchSelection(), offered = !bought && expressOffered();
  els.expressBox.classList.toggle('hidden', !bought && !offered);
  els.expressRow.classList.toggle('hidden', bought);
  if (bought) { els.expressNote.textContent = c.expressAtBooking; return; }   // 예약 때 이미 산 급행 — 안내만, 다시 팔지 않는다
  if (!offered) return;
  els.expressInput.checked = !!state.express;
  els.expressLabel.textContent = c.expressLabel(euro(x.fee));
  const by = x.estimate?.express?.retouchBy;
  els.expressNote.textContent = !state.express && by ? c.expressWould(ymdLong(by)) : '';
}

/* 보정본을 보내는 날 — 확인 메일과 같은 날짜(서버 retouchDueFromSubmission_: 제출일 +14~21일, 급행 +3일, 휴무일 반영) */
function retouchDue() {
  const x = state.session?.express, est = x?.estimate, c = copy();
  if (!est || !hasRetouchSelection()) return '';
  if (x.atBooking || (state.express && (expressOffered() || x.atSelect))) return est.express?.retouchBy ? c.dueBy(ymdShort(est.express.retouchBy)) : '';
  return est.normal?.retouchFrom ? c.dueRange(ymdShort(est.normal.retouchFrom), ymdShort(est.normal.retouchTo)) : '';
}
function drawDue(box, title) {
  const date = retouchDue();
  box.classList.toggle('hidden', !date);
  if (box.dataset.date === title + date) return;   // 날짜가 그대로면 연필 선을 다시 긋지 않는다
  box.dataset.date = title + date;
  box.innerHTML = date ? `<p>${escapeHtml(title)}</p><b class="due-date">${escapeHtml(date)}${pen('oval')}</b>` : '';
}

function renderDueBox() {
  drawDue(els.reviewDue, copy().dueTitle);
}

/* 화면 아래에 붙는 막대(0~3단계) — 지금까지 고른 것과 다음 단계. 긴 화면 끝까지 내려가지 않아도 된다(2026-12-30). */
const nextTarget = () => (state.step === 0 && state.editMode && !isReprintSession() ? 2 : nextStep(1));   // 이미 낸 분은 고른 사진으로 바로 간다

function updateStickyBar() {
  const on = !!state.session && !state.submitted && state.step < 4 && !els.appPanel.classList.contains('hidden');
  els.stickyBar.classList.toggle('hidden', !on);
  if (!on) return;
  const c = copy(), s = pickState(), total = calcTotal(), cost = total > 0 ? c.stickyCost(euro(total)) : c.stickyNoCost;
  const until = String(state.session.deadline || '').slice(0, 10);
  els.stickyNext.textContent = state.step === 0 ? (state.editMode ? c.startBtnEdit : c.startBtn) : { 2: c.nextToRetouch, 3: c.nextToPrints, 4: c.nextToReview }[nextTarget()];
  const [main, sub] = [
    () => [until ? c.stickyDeadline(ymdShort(until)) : '', ''],
    () => [c.stickyStars(state.gallery.ratings.size), ''],
    () => [s.total ? c.picked(s.used, s.total) : c.pickedOnly(s.chosen), cost],
    () => [c.stickyPrints(state.prints.reduce((n, p) => n + (String(p.photoNum || '').trim() ? p.qty : 0), 0)), cost]
  ][state.step]();
  els.stickyText.textContent = main;
  els.stickySub.textContent = sub;
}

/* ── 유료 추가 주문의 법정 안내 (docs/select-widerruf-plan.md, 2026-09-18) ──
   추가 보정 = 서비스 → 조기 이행 요청 필수 체크(§ 356 Abs. 5 Nr. 2 · § 357a Abs. 2) + 철회 안내 링크.
   인화·액자·포토카드 = 맞춤 제작품 → 철회권 없음 고지(§ 312g Abs. 2 Nr. 1). 합계 > 0 이면 버튼 "zahlungspflichtig"(§ 312j Abs. 3).
   문구는 서버 정본(session.legal ← Code.gs WIDERRUF_TEXT_) — 셀렉 사이트는 CSP 로 예약 사이트 문구 파일을 못 싣는다. */
function legalCopy() {
  const legal = state.session?.legal;
  return legal ? (legal[state.lang] || legal.ko) : null;
}
function hasPaidRetouch() { return calcRetouchDiscount().raw > 0 || companionTotals().amount > 0 || expressAmount() > 0; }   // 급행도 유료 서비스(조기 이행 요청 대상)
/* 조기 이행 요청 문구는 산 것에 맞춘다 — 급행만 산 손님에게 '유료 추가 보정' 이라고 하면 왜 체크하라는지 알 수 없다 */
function earlyStartKind() {
  const r = calcRetouchDiscount().raw > 0 || companionTotals().amount > 0, x = expressAmount() > 0;
  return r && x ? 'Both' : x ? 'Express' : r ? 'Retouch' : '';
}
function earlyStartWarnText() { const k = earlyStartKind(); return copy()[`warnEarlyStart${k}`] || copy().warnEarlyStartRetouch; }
function hasPaidPrints() { return calcPrintDiscount().raw > 0; }
function submitButtonLabel() {
  const L = legalCopy();
  if (L && calcTotal() > 0) return L.orderButton;
  return state.editMode ? copy().submitLabelEdit : copy().submitLabel;
}
function syncOrderLegal() {
  const L = legalCopy(), paidRetouch = !!L && hasPaidRetouch(), paidPrints = !!L && hasPaidPrints();
  els.vatNote.textContent = L && calcTotal() > 0 ? `(${L.vatIncluded})` : '';
  els.orderLegalBox.classList.toggle('hidden', !(paidRetouch || paidPrints));
  [els.earlyStartRetouchRow, els.earlyStartWhy, els.widerrufInfoLink].forEach((el) => el.classList.toggle('hidden', !paidRetouch));
  els.earlyStartRetouchText.textContent = paidRetouch ? L.earlyStartRetouch : '';
  els.earlyStartWhy.textContent = paidRetouch ? (copy()[`earlyStartWhy${earlyStartKind()}`] || '') : '';
  if (!paidRetouch) els.earlyStartRetouchInput.checked = false;   // 유료 보정이 빠졌다가 다시 담기면 다시 명시적으로 체크해야 한다
  els.printNoWiderrufNote.classList.toggle('hidden', !paidPrints);
  els.printNoWiderrufNote.textContent = paidPrints ? L.printNoWiderruf : '';
  els.widerrufInfoLink.textContent = copy().widerrufInfoLink;
  els.widerrufInfoLink.href = `${state.session?.legal?.url || 'https://booking.studio-mean.com/widerruf/'}?lang=${state.lang}`;
  // 하단 「Vertrag widerrufen」 — 예약행이 있으면 서명 ref 가 붙어 /widerruf/ 가 미리 채운다
  if (state.session?.withdrawUrl) els.footerWithdrawLink.href = `${state.session.withdrawUrl}&lang=${state.lang}`;
  if (!els.submitBtn.disabled) els.submitBtn.textContent = submitButtonLabel();
}

/* 보너스·서비스 슬롯은 '안 쓰면 비워 두는 자리'다. 서버(computeSelectExtraRetouch_)도 빈 행은
   슬롯을 소비하지 않는 placeholder 로 보고, 남은 마케팅 보너스는 일반 선택 초과분을 대신 흡수한다.
   그런데 프런트만 '모든 행을 채워야 다음'이라, 마케팅에 동의하고 무료 슬롯을 다 쓰지 않은 고객은
   자기 사진을 전부 채우고도 버튼이 죽어 있었다(2026-08-26 신고 · 재현 확인). 이 카드들엔 삭제
   버튼조차 없어 빠져나갈 길도 없었다. → 완전히 빈 무료 슬롯은 진행을 막지 않는다.
   단 '반쯤 채운' 행(번호만/요청만)은 실수이므로 계속 막는다. */
function isRetouchRowComplete(photo) {
  return !!String(photo?.num || '').trim() && photoHasRequest(photo);
}
function isRetouchRowEmpty(photo) {
  return !String(photo?.num || '').trim() && !photoHasRequest(photo);
}
function countCompleteRetouchRows() {
  return state.photos.filter(isRetouchRowComplete).length;
}
/* 보정 0장 + 출력만 (2026-09-17 이윤경: "보정 선택 안 하면 출력 선택 안 됨") — 보정은 필수가 아니다.
   진행 조건은 '보정 또는 출력(포함 포토카드) 중 하나라도 있음'이고, 확인은 출력 단계에서 한다
   (2단계에서 막으면 출력을 고를 3단계에 닿지 못한다). */
function hasAnySelection() {
  return countCompleteRetouchRows() > 0 || state.prints.length > 0 || hasIncludedPhotocard();
}
// 안 쓰고 남은 서비스 컷 수 — 마케팅 보너스와 달리 서버가 흡수해 주지 않아 그대로 소멸한다
function countUnusedServiceSlots() {
  return state.photos.filter((photo) => photo?.isService && isRetouchRowEmpty(photo)).length;
}

const MAIL_LATIN_RE = /^[\x20-\x7E\r\n\u00A0-\u024F€]*$/;

/* ===== 조건 미충족 안내 =====
   버튼을 비활성으로 잠그면 고객에겐 '이유 없이 죽은 버튼'이라 고장으로 읽힌다 — 실제로
   "셀렉과 내용을 다 넣었는데 다음으로 안 넘어간다" 신고가 그렇게 들어왔다(2026-08-26).
   그래서 버튼은 항상 누를 수 있게 두고, 누르면 **무엇이 · 어디가** 문제인지
   배너 문구 + 해당 칸으로 스크롤 + 테두리 강조 + 포커스로 직접 짚어 준다. (사장님 지시) */
function highlightProblem(el) {
  if (!el) return;
  // goStep 이 맨 위로 스크롤한 직후에도 지지 않도록 한 틱 뒤에 이동한다
  globalThis.setTimeout(() => {
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) { try { el.scrollIntoView(); } catch (_e) {} }
  }, 80);
  el.classList.add('field-problem');
  globalThis.setTimeout(() => el.classList.remove('field-problem'), 2800);
  /* 글 칸에만 커서를 넣는다 — 동의·받는 방법에서 첫 단추에 초점을 주면 그쪽을 권하는 것처럼 보인다 */
  const field = 'input:not([type="radio"]), textarea, select', focusTarget = el.matches(field) ? el : el.querySelector(field);
  if (focusTarget) globalThis.setTimeout(() => { try { focusTarget.focus({ preventScroll: true }); } catch (_) {} }, 520);
}

/* 빠진 것 — 그 단계를 떠날 때(또는 제출할 때) 한 번에 모아 말한다. 하나만 알려 주면 고치고 또 막히는 일이 반복된다.
   각 항목은 {message, el} — el 은 눌렀을 때 이동할 자리. 요청이 없는 사진·남은 보정·사진 없는 인화는 막지 않고 따로 묻는다(leaveStep). */
function collectStepProblems(step) {
  const c = copy(), out = [];
  const push = (message, sel) => out.push({ message, el: sel ? document.querySelector(sel) : null });

  if (step === 1 && !isReprintSession() && state.gallery.ratings.size < 1 && !chosenRows().length && !state.prints.length) push(c.errRateAtLeastOne, '#galleryGrid');

  if (step === 2) {
    if (isNoPrintSession() && !chosenRows().length) push(c.errNothingSelectedNoPrint, '#starShelf');
    state.photos.forEach((photo, i) => { if (!String(photo.num || '').trim() && photoHasRequest(photo)) push(c.errRetouchRow(i + 1), `[data-photo-num="${i}"]`); });
    if (!state.marketing) push(c.errPickMarketing, '#marketingBox');
    const photocard = getPhotocardWarning();
    if (photocard) push(photocard, '#photocardBox');
  }

  if (step === 3) {
    if (isReprintSession() ? !state.prints.length : !hasAnySelection()) push(isReprintSession() ? c.errPickPrint : c.errNothingSelected, '#addPrintBtn');
    // 견적형은 희망 사이즈가 없으면 랩에 견적을 물어볼 수 없다 — 빈 채로 접수하면 되물어야 한다.
    state.prints.forEach((p, i) => { if (isQuotePrintId(p.printId) && !String(p.note || '').trim()) push(c.errQuoteNote(i + 1), `[data-quote-note="${i}"]`); });
  }

  // 유료 추가 보정 — 조기 이행 요청은 명시적 체크여야 한다(묶음 동의·자동 체크 없음)
  if (step === 4 && legalCopy() && hasPaidRetouch() && !els.earlyStartRetouchInput.checked) push(earlyStartWarnText(), '#earlyStartRetouchRow');
  if (step === 4 && requiresDeliverySelection()) {
    if (!state.deliveryMethod) push(c.errPickDelivery, '#deliveryChoiceBox');
    else if (state.deliveryMethod === 'mail') {
      const mailName = getMailNameForSubmission();
      const mailAddress = getMailAddressForSubmission();
      if (!mailName) push(c.warnMailName, '#mailNameInput');
      if (!mailAddress) push(c.warnMailAddress, '#mailAddressInput');
      // 독일 우편은 한글 주소를 판독하지 못한다 — 라틴 문자만 통과(서버도 동일 검증, 여긴 빠른 안내용)
      if (mailName && mailAddress && (!MAIL_LATIN_RE.test(mailName) || !MAIL_LATIN_RE.test(mailAddress))) push(c.warnMailLatin, '#mailAddressInput');
      if (mailAddress && !hasMailAddressPostalCity(mailAddress)) push(c.warnMailPostal, '#mailAddressInput');
    }
  }
  return out;
}

/* 묻는 창. 누른 단추의 번호를 돌려준다 — 그냥 닫으면 -1, 목록의 줄을 누르면 10 + 번호 */
function ask({ title, text = '', html = '', list = [], buttons }) {
  const box = $('ask');
  if (box.open) return Promise.resolve(-1);
  box.innerHTML = `<form method="dialog" class="ask-in"><h2 id="askTitle">${escapeHtml(title)}</h2>${html}${text ? `<p>${escapeHtml(text)}</p>` : ''}`
    + (list.length ? `<div class="ask-list">${list.map((line, i) => `<button value="${10 + i}">${escapeHtml(line)}</button>`).join('')}</div>` : '')
    + `<div class="ask-btns">${buttons.map((b, i) => `<button class="${b.main ? 'btn' : 'ghost-btn'}" value="${i}" ${b.attr || ''}>${escapeHtml(b.label)}</button>`).join('')}</div></form>`;
  box.returnValue = '-1';
  box.showModal();
  return new Promise((done) => box.addEventListener('close', () => done(Number(box.returnValue)), { once: true }));
}

/* 버튼을 눌렀을 때 뜨는 안내 (2026-08-26 사장님 지시: 버튼은 잠그지 않고, 누르면 무엇이 어디가 문제인지 말한다).
   줄을 누르면 창이 닫히고 그 칸으로 간다. */
async function showBlockedModal(problems) {
  const list = (problems || []).slice(0, 6);
  if (!list.length) return;
  const c = copy();
  const n = await ask({ title: c.blockedTitle, list: list.map((p) => p.message), buttons: [{ label: c.blockedGo, main: true }] });
  if (n >= 0) highlightProblem(list[n >= 10 ? n - 10 : 0].el);
}

/* 재주문이면 보정 단계의 흔적을 화면에서 지운다 — 보정이 보이면 고객은 뭔가 빠뜨렸다고 읽는다. */
function applyReprintUi() {
  const on = isReprintSession();
  [els.processRetouch, els.reviewRetouchBlock, els.reviewMarketingBlock, document.querySelector('.guide-correction')].forEach((el) => el.classList.toggle('hidden', on));
  [els.reprintIntroBox, els.reprintPickupBox].forEach((el) => el.classList.toggle('hidden', !on));
}

/* 출력 없는 세션(마이리얼트립) — 출력 단계의 흔적을 지운다. 글은 npKey() 가 고른다. */
function applyNoPrintUi() {
  [els.processPrint, els.reviewPrintBlock].forEach((el) => el.classList.toggle('hidden', isNoPrintSession()));
}

/* 규격·잘림 안내 — print-tier-copy.js 의 PRINT_METHOD_POINTS 원문을 그대로 쓴다.
   🔴 그 파일 헤더가 "UWG 법률 검수를 통과한 원문, 임의로 다듬지 말 것" 이라 여기서 새로 쓰지 않는다. */
function renderCropNote() {
  const pts = (PRINT_METHOD_POINTS[state.lang] || PRINT_METHOD_POINTS.ko || {}).points || [];
  const crop = pts.find((p) => /잘리|crop|Zuschnitt/.test(String(p && p.head)));
  els.cropNoteBody.innerHTML = crop ? crop.body : '';
}

/* 화면 차례 — 재주문에는 보정(2)이 없고, 마이리얼트립에는 인화(3)가 없다 */
function stepOrder() {
  return [0, 1, 2, 3, 4].filter((s) => !(s === 2 && isReprintSession()) && !(s === 3 && isNoPrintSession()));
}
function nextStep(by) {
  const order = stepOrder();
  return order[order.indexOf(state.step) + by];
}

/* 앞으로 갈 때만 본다 — 지금 단계부터 가려는 단계 앞까지 모두 보고, 걸리면 그 단계로 데려가 말한다 */
async function goStep(step) {
  flushRatingsSave();   // 단계 이동 시 찜 저장 플러시(디바운스 대기분)
  const order = stepOrder();
  if (state.submitted || !order.includes(step)) return;
  if (step > state.step) {
    for (const s of order.filter((x) => x >= state.step && x < step)) if (!(await leaveStep(s))) return;
  }
  showStep(step);
}
async function leaveStep(s) {
  const here = () => { if (state.step !== s) showStep(s); };
  if (s === 2) state.photos = state.photos.filter((p) => p.isBonus || !isRetouchRowEmpty(p));   // 번호를 안 적은 빈 칸
  const problems = collectStepProblems(s);
  if (problems.length) { here(); await showBlockedModal(problems); return false; }
  if (s === 2) return (await askRequests(here)) && askLeft(here);
  if (s === 3) return askEmptyPrints(here);
  return true;
}
function showStep(step) {
  const moved = step !== state.step, back = step < state.step;
  state.scroll[state.step] = globalThis.scrollY;
  state.step = step;
  document.body.dataset.step = step;
  els.stepPanels.forEach((panel) => {
    const on = Number(panel.dataset.step) === step;
    panel.classList.toggle('hidden', !on);
    panel.classList.toggle('go', on && moved && !back);
    panel.classList.toggle('back', on && moved && back);
  });
  const order = stepOrder(), at = order.indexOf(step);
  els.rail.style.setProperty('--p', `${(at + 1) / order.length * 100}%`);
  els.rail.setAttribute('aria-label', `${at + 1} / ${order.length}`);
  els.navBack.hidden = at === 0;
  els.note.classList.remove('on');   // 앞 단계의 알림은 두고 온다
  renderStep();
  updateStickyBar();
  if (moved) els.stepPanels[step].querySelector('h1').focus({ preventScroll: true });
  globalThis.scrollTo(0, back ? state.scroll[step] || 0 : 0);
  pageSteps.step(step + 1);
}

/* 지금 보이는 단계를 그린다 — 들어올 때, 언어를 바꿨을 때, 사진이 더 왔을 때 */
function renderStep() {
  if (state.step === 0) renderHello();
  else if (state.step === 1) {
    if (!state.gallery.loaded && !state.gallery.loading) loadGallery();
    if (!els.galleryGrid.children.length) renderGallery();
    applyGalleryCols();
  } else if (state.step === 2) renderPick();
  else if (state.step === 3) { seedIncludedPrints(); fillEmptyPrints(); renderPrints(); }   // 포함 인화를 주문 행으로 미리 채운다(보정 목록이 정해진 뒤라야 사진을 넣을 수 있다)
  else updateReview();
}

/* 제출 payload 에 실리는 입력의 지문 — onSubmit 의 payload 와 같은 필드. 값이 같으면 같은 제출 시도다. */
function payloadSig() {
  return JSON.stringify([
    state.photos.map((p) => [String(p.num || ''), String(p.note || ''), !!p.isBonus, !!p.isService, p.source || '', normalizePersons(p.persons), JSON.stringify(p.marks || [])]),
    state.prints.map((p) => [String(p.photoNum || ''), p.printId, Number(p.qty) || 1, p.finish, String(p.note || '')]),
    state.marketing, state.deliveryMethod, state.mailName, state.mailAddress,
    state.photocard, !!els.earlyStartRetouchInput?.checked, expressAmount() > 0,
    JSON.stringify(normalizeSurvey(state.survey))
  ]);
}
function updateSubmitState() {
  /* 제출 payload 에 실리는 입력이 바뀌는 모든 경로가 여기로 모인다 — 바뀐 선택은 새 제출 시도이므로 requestId 를 버린다.
     단계 이동·언어 전환도 여기를 지나므로 입력 지문이 실제로 달라졌을 때만 버린다 —
     타임아웃 뒤 그대로 재클릭하면 같은 id 로 가서 서버 중복 가드에 걸린다(이중 주문 방지). 전송 중에는 절대 버리지 않는다. */
  if (!state.submitting && state.selectRequestId && payloadSig() !== state.selectPayloadSig) state.selectRequestId = null;
  els.submitBtn.disabled = state.submitted || state.submitting;
  updateStickyBar();
}

/* ========================================================================
 * 미리보기 모드
 * ====================================================================== */
/* ?preview=1&group=prof 로 촬영군을 바꿔 볼 수 있다 — 프로필 전용 UI(인원 선택)와 촬영군별
   보정범위 안내를 고객 세션 없이 확인하기 위한 것(2026-09-23). 미리보기는 배너가 뜨고
   제출이 막히는 기존 디버그 경로라 새 노출면이 아니다. 알 수 없는 값이면 기본 stud. */
const PREVIEW_MOCK_PRODUCTS = {
  stud: { product: '스튜디오 Basic', baseRetouchCount: 3 },
  prof: { product: '1인 프로필 Basic', baseRetouchCount: 1 },
  snap: { product: '야외 스냅 Basic', baseRetouchCount: 7 },
  wed: { product: '프리웨딩 Plus', baseRetouchCount: 30 },
  '마이리얼트립': { product: '1인스냅 60분', baseRetouchCount: 5, printsDisabled: true }
};
function previewYmd(days) { return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10); }
function buildMockSession() {
  const group = new URLSearchParams(globalThis.location.search).get('group') || 'stud';
  const mock = PREVIEW_MOCK_PRODUCTS[group] || PREVIEW_MOCK_PRODUCTS.stud;
  return {
    name: '데모 고객',
    email: 'demo@studio-mean.com',
    date: '2026-04-15',
    itemGroup: PREVIEW_MOCK_PRODUCTS[group] ? group : 'stud',
    product: mock.product,
    baseRetouchCount: mock.baseRetouchCount,
    printsDisabled: !!mock.printsDisabled,
    retouchPrice: 10,
    companionFee: group === 'prof' && new URLSearchParams(globalThis.location.search).get('baby') ? 15 : 0,
    marketingBonusCount: 2,
    serviceCutCount: 2,
    lang: 'ko',
    driveLink: state.previewFolder || 'https://drive.google.com/drive/folders/1J3p6L1xmYnGSi4TzxzOz5Ket2uvkGMLP?usp=drive_link',
    bookingMarketing: '',
    bookingAddress: '',
    deadline: previewYmd(90),
    express: { offer: false, fee: 0, atBooking: false, atSelect: false, estimate: { normal: { retouchFrom: previewYmd(14), retouchTo: previewYmd(21) }, express: { retouchBy: previewYmd(3) } } },
    revisionCount: 0,
    extraInvoiceNumber: '',
    existingDeliveryMethod: '',
    existingPickupAt: '',
    existingMailName: '',
    existingMailAddress: '',
    existingPickupEventId: ''
  };
}

function showPreviewBanner() {
  document.body.insertAdjacentHTML('beforeend', `<div id="previewBanner">${escapeHtml(copy().previewBanner)}</div>`);
}

function buildMockGalleryPhotos(n) {
  return Array.from({ length: n }, (_, i) => {
    const num = String(i + 1).padStart(4, '0');
    const seed = `smean${i}`;
    return {
      id: 'mock-' + num,
      name: `IMG_${num}.jpg`,
      thumb: `https://picsum.photos/seed/${seed}/240/240`,
      full: `https://picsum.photos/seed/${seed}/1200/1200`,
      view: '#'
    };
  });
}

/* ========================================================================
 * 제출
 * ====================================================================== */
async function onSubmit() {
  if (state.submitting || state.submitted) return;
  for (const s of stepOrder()) if (!(await leaveStep(s))) return;   // 빠진 것이 앞 단계에 있으면 그 단계로 데려가 말한다
  if (state.previewMode) {   // 미리보기 — 서버로 보내지 않고 제출 뒤 화면만 보여 준다
    renderSuccess({ totalExtra: calcTotal() });
    setBanner(copy().previewSubmitAlert, 'success');
    return;
  }
  state.submitting = true;
  els.submitBtn.disabled = true;
  els.submitBtn.textContent = state.editMode ? copy().submittingEdit : copy().submitting;
  const deliveryRequired = requiresDeliverySelection();
  await buildMarkImages();   // 동그라미 구운 JPEG(메일용) — 실패해도 제출은 계속
  const printAnnotations = computePrintAnnotations();
  const payload = {
    selectPrintModel: SELECT_PRINT_MODEL,
    survey: normalizeSurvey(state.survey),       // 보정 방향(1~5) — 서버가 다시 자르고 '보정설문JSON' 에 저장
    // 보정 리스트는 출력 정보를 담지 않는다 (분리형)
    photos: state.photos.map((photo) => ({
      num: String(photo.num || ''),
      note: String(photo.note || ''),
      marks: normalizeMarks(photo.marks),         // 동그라미 — 서버가 다시 자르고 메모 끝에 글 줄을 붙인다
      markImage: photo.marks?.length ? (photo._markImage || '') : '',   // 구운 JPEG(data URL) — 서버가 Drive 에 저장하고 JSON 에선 뗀다
      persons: normalizePersons(photo.persons),   // 서버가 상한(3)과 합계를 다시 계산한다
      isBonus: !!photo.isBonus,
      isService: !!photo.isService,
      source: photo.source || (photo.isService ? 'service' : photo.isBonus ? 'bonus' : 'manual')
    })),
    // 출력 리스트: 통합. 서버가 포함 쿼터/과금을 최종 판정하므로 price 는 참고용.
    prints: [
      ...(isNoPrintSession() ? [] : state.prints).map((print, index) => {
        const ann = printAnnotations[index];
        return {
          photoNum: String(print.photoNum || ''),
          printId: normalizePrintTypeId(print.printId),
          qty: Math.max(1, Number(print.qty) || 1),
          isRetouched: ann.isRetouched,
          label: ann.option.label,
          price: ann.unit,
          finish: print.finish === 'border' ? 'border' : 'full',
          // 견적형 희망 사이즈·액자 여부. 서버가 인화주문 항목 문자열과 관리자 알림에 싣는다.
          note: isQuotePrintId(print.printId) ? String(print.note || '').trim().slice(0, 300) : ''
        };
      }),
      ...(() => {
        const fallback = getPhotocardPrintFallbackPayload();
        return fallback ? [fallback] : [];
      })()
    ],
    marketing: state.marketing,
    deliveryMethod: deliveryRequired ? state.deliveryMethod : 'none',
    // 출력 후 픽업예약: 제출 시 일정을 보내지 않는다(백엔드가 연기 처리·구흐름 예약 보존).
    // 과거 슬롯 재검증 오류도 함께 회피된다.
    pickupDate: '',
    pickupTime: '',
    mailName: deliveryRequired && state.deliveryMethod === 'mail' ? getMailNameForSubmission() : '',
    mailAddress: deliveryRequired && state.deliveryMethod === 'mail' ? getMailAddressForSubmission() : '',
    photocard: getPhotocardPayload(),
    earlyStartRetouch: !!(legalCopy() && hasPaidRetouch() && els.earlyStartRetouchInput?.checked),
    express: expressAmount() > 0,   // 요금은 서버가 다시 계산한다(화면 금액은 안 보낸다)
    suppressCustomerEmail: state.testMode
  };
  try {
    /* requestId 는 같은 시도의 재제출(타임아웃 재클릭)에 재사용해야 서버 중복 가드(assertPublicRequestId_)가 작동한다 —
       클릭마다 새로 만들면 가드가 영원히 안 걸려 이중 주문이 가능했다(booking.js 2026-08-31 과 같은 결함).
       입력이 바뀌면 updateSubmitState 가 버린다. */
    if (!state.selectRequestId) {
      state.selectRequestId = createRequestId(state.editMode ? 'select_update' : 'select_submit');
      state.selectPayloadSig = payloadSig();
    }
    const result = state.editMode
      ? await updateSelectSession(state.sessionId, payload, state.selectRequestId)
      : await submitSelectSession(state.sessionId, payload, state.selectRequestId);
    renderSuccess(result);
  } catch (error) {
    console.error(error);
    /* 서버가 명시적으로 거절(SERVER)했거나 스크립트에 닿기 전에 막힌(GATEWAY) 제출은 성립하지 않았다 → 다음 시도는 새 id.
       TIMEOUT·NETWORK 는 서버에 닿았을 수 있으니 id 를 유지한다(재클릭은 중복으로 거절되는 게 맞다). */
    if (isDuplicateSubmit(error)) {
      // 서버가 같은 id 를 이미 접수했다(타임아웃 뒤 재클릭) — 제출은 성립했으니 성공처럼 재제출 버튼을 잠근다. id 는 유지.
      state.submitted = true;
      setBanner(errText(error), 'info');
    } else {
      if (error?.code === 'SERVER' || error?.code === 'GATEWAY') state.selectRequestId = null;
      setBanner(copy().submitFailed(errText(error)), 'error');
    }
  } finally {
    state.submitting = false;
    if (!state.submitted) els.submitBtn.textContent = submitButtonLabel();
    updateSubmitState();
  }
}

/* 알림 한 줄. 창이 떠 있으면 그 안에 넣는다 — 창 밖의 것은 창에 가려진다 */
let noteTimer = 0;

function setBanner(message, variant) {
  els.banner.textContent = message;
  (document.querySelector('dialog[open]') || document.body).append(els.note);
  els.note.classList.remove('on');
  void els.note.offsetWidth;
  els.note.classList.add('on');
  clearTimeout(noteTimer);
  if (variant === 'success') noteTimer = setTimeout(() => els.note.classList.remove('on'), 4500);
}

function renderSuccess(result) {
  state.submitted = true;
  state.selectRequestId = null;
  state.result = result || {};
  els.stepPanels.forEach((panel) => panel.classList.add('hidden'));
  els.successPanel.classList.remove('hidden');
  els.navBack.hidden = true;
  els.note.classList.remove('on');
  updateStickyBar();
  drawSuccess();
  renderRowWall(els.doneWall, wallPhotos(true));
  globalThis.scrollTo(0, 0);
  els.successTitle.focus({ preventScroll: true });
  swing(0.2);
}

/* 제출한 뒤 — 언제 받는지, 남은 보정이 있으면 언제까지 고를 수 있는지, 다음에 무엇이 오는지 */
function drawSuccess() {
  const c = copy(), result = state.result, total = Number(result.totalExtra ?? calcTotal()), rows = chosenRows();
  els.successTitle.textContent = state.editMode ? c.successTitleEdit : c.successTitle;
  els.successCopy.textContent = total > 0 ? c.successCopyPaid : c.successCopyFree;
  drawDue(els.successDue, c.dueTitleAfter);
  const left = isReprintSession() ? '' : leftSentence(String(result.moreUntil || moreUntil()).slice(0, 10));
  els.successLeft.classList.toggle('hidden', !left);
  els.successLeft.textContent = left;

  const prints = state.prints.reduce((n, p) => n + p.qty, 0), notes = rows.filter((p) => String(p.note || '').trim() && !isBasicNote(p.note)).length;
  els.successNext.innerHTML = [   // 실제 순서라 번호를 붙인다
    !state.testMode && !state.previewMode && c.nextMailSent,
    rows.length && c.nextWork(surveyIsDefault(state.survey) ? '' : surveyText(state.survey, c), notes),
    total > 0 && c.nextInvoice,
    requiresDeliverySelection() && prints && (state.deliveryMethod === 'mail' ? c.nextPrintsMail : c.nextPrintsPickup),
    isReprintSession() && c.nextPrintsPickup,
    c[npKey('nextChange')]
  ].filter(Boolean).map((line) => `<li>${escapeHtml(line)}</li>`).join('');

  els.successGuide.innerHTML = [
    [c.sumProduct, state.session?.product],
    !isReprintSession() && [c.reviewRetouch, c.photosUnit(rows.length)],
    !isNoPrintSession() && [c.reviewPrints, c.photosUnit(prints)],
    requiresDeliverySelection() && [c.sumDelivery, getDeliveryReviewText()],
    !isReprintSession() && [c.reviewMarketing, state.marketing === 'Y' ? c.marketingYes : c.marketingNo],
    [c.totalLabel, euro(total)],
    result.invoiceNumber && [c.sumExtraInvoice, result.invoiceNumber]
  ].filter((row) => row && row[1]).map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
  els.successDriveLink.classList.toggle('hidden', !state.session?.driveLink);
  if (state.session?.driveLink) els.successDriveLink.href = state.session.driveLink;
}
