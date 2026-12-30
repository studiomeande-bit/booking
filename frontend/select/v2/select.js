import {
  fetchSelectPreviewPhotos,
  fetchSelectPhotos,
  fetchSelectPickupCalendar,
  fetchSelectPickupSlots,
  fetchSelectSession,
  fetchWiderrufText,
  saveSelectRatings,
  submitSelectSession,
  updateSelectSession
} from '../../shared/api-select.js';
import {
  BASIC_10X15_ID,
  PRINT_NONE_ID,
  getProductDeliveryLines,
  getProductIncludedPrintQuota,
  getProductIncludedPrintSummary,
  productHasFixedDeliverySpec,
  productHasIncludedPrints
} from '../../shared/product-delivery.js';
import {
  PRINT_METHOD_POINTS,
  getPrintMicrocopy,
  getPrintTier,
  getPrintTierCopy,
  getPrintTierName
} from '../../shared/print-tier-copy.js';
import { createRequestId, escapeHtml, formatMonthLabel, pad2 } from '../../shared/utils.js';
import { PRINT_CATALOG, printCatalogName } from '../../shared/print-catalog.js';
import { getCopy, normalizeLang } from './i18n.js';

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
  return result;
}
// 포함 쿼터 대비 현재 사용/잔여 요약 (출력 단계 안내용).
function getPrintQuotaSummary() {
  const quota = getSessionIncludedPrintQuota();
  const used = {};
  computePrintAnnotations().forEach((ann, i) => {
    const typeId = normalizePrintTypeId(state.prints[i].printId);
    used[typeId] = (used[typeId] || 0) + ann.includedQty;
  });
  return quota.map((q) => ({
    id: q.id,
    label: printOptionLabel(getPrintOption(q.id)),
    total: Number(q.qty) || 0,
    used: used[q.id] || 0,
    remaining: Math.max(0, (Number(q.qty) || 0) - (used[q.id] || 0))
  }));
}

const TOTAL_STEPS = 5; // 0:welcome 1:gallery 2:retouch 3:print 4:review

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
/* 출력 없는 세션이면 'xxxNoPrint' 문구를 쓴다(없으면 원래 키) */
function npKey(key) {
  return isNoPrintSession() && copy()[`${key}NoPrint`] !== undefined ? `${key}NoPrint` : key;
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
  prints: [],
  photocard: defaultPhotocardSelection(),
  marketing: '',
  deliveryMethod: '',
  pickupDate: '',
  pickupTime: '',
  pickupSlots: [],
  pickupCalendarCache: new Map(),
  pickupCalendarYear: 0,
  pickupCalendarMonth: 0,
  pickupEventId: '',
  mailName: '',
  mailAddress: '',
  editMode: false,
  selectRequestId: null,   // 같은 제출 시도의 재클릭에 재사용하는 서버 중복 가드 키(입력이 바뀌면 updateSubmitState 가 버린다)
  selectPayloadSig: '',    // 위 id 를 만들 때의 입력 지문 — 단계 이동·언어 전환은 입력이 같으니 id 를 지키고, 지문이 다를 때만 버린다
  submitting: false,       // 전송 중(응답 대기) — 이 동안은 어떤 경로도 selectRequestId 를 버리지 않는다
  studioA4Dismissed: false,
  printsSeeded: false,
  step: 0,
  submitted: false,
  survey: { skin: 3, face: 3, body: 3, tone: 3, keep: [], note: '' },   // 보정 방향 설문(1~5, 3=표준) — 2026-10-15
  gallery: {
    loaded: false,
    loading: false,
    prefetch: null,         // boot 가 세션 조회와 동시에 띄운 첫 배치 약속(takeGalleryPrefetch 가 소비)
    photos: [],
    byKey: new Map(),
    filter: '',
    starFilter: 'all',
    ratings: new Map(),     // key: stripExt(name) -> star (1~5)
    filteredList: [],
    focusIndex: -1,
    renderCount: GALLERY_INITIAL_RENDER,
    warmupStarted: false,
    loadedLimit: 0,
    loadedBatches: 0,
    nextCursor: '',
    fullLoaded: false,
    hasMore: false
  },
  lightbox: null,
  lightboxImageCache: new Map(),
  lightboxRenderToken: 0
};

const els = {
  langButtons: Array.from(document.querySelectorAll('.lang-btn')),
  loadingScreen: document.getElementById('loadingScreen'),
  banner: document.getElementById('statusBanner'),
  errorPanel: document.getElementById('errorPanel'),
  donePanel: document.getElementById('donePanel'),
  doneTitle: document.getElementById('doneTitle'),
  doneBody: document.getElementById('doneBody'),
  doneDriveBtn: document.getElementById('doneDriveBtn'),
  errorMessage: document.getElementById('errorMessage'),
  appPanel: document.getElementById('appPanel'),
  successPanel: document.getElementById('successPanel'),
  progressRow: document.querySelector('.progress-row'),
  sessionSummary: document.getElementById('sessionSummary'),
  packageSummary: document.getElementById('packageSummary'),
  driveLink: document.getElementById('driveLink'),
  successDriveLink: document.getElementById('successDriveLink'),
  welcomeTitle: document.getElementById('welcomeTitle'),
  welcomeSub: document.getElementById('welcomeSub'),
  startBtn: document.getElementById('startBtn'),
  marketingBox: document.getElementById('marketingBox'),
  marketingBonusTag: document.getElementById('marketingBonusTag'),
  marketingCopy: document.getElementById('marketingCopy'),
  marketingYesBonusLabel: document.getElementById('marketingYesBonusLabel'),
  marketingYesCard: document.getElementById('marketingYesCard'),
  marketingNoCard: document.getElementById('marketingNoCard'),
  photoCounter: document.getElementById('photoCounter'),
  photoCounterSub: document.getElementById('photoCounterSub'),
  extraCost: document.getElementById('extraCost'),
  photoList: document.getElementById('photoList'),
  photocardBox: document.getElementById('photocardBox'),
  addPhotoBtn: document.getElementById('addPhotoBtn'),
  galleryGrid: document.getElementById('galleryGrid'),
  galleryLoadingHint: document.getElementById('galleryLoadingHint'),
  gallerySearch: document.getElementById('gallerySearch'),
  galleryStatus: document.getElementById('galleryStatus'),
  galleryCount: document.getElementById('galleryCount'),
  gallerySelectedSummary: document.getElementById('gallerySelectedSummary'),
  gallerySelectDownloadAllBtn: document.getElementById('gallerySelectDownloadAllBtn'),
  starFilters: Array.from(document.querySelectorAll('[data-star-filter]')),
  printPriceGuide: document.getElementById('printPriceGuide'),
  printList: document.getElementById('printList'),
  addPrintBtn: document.getElementById('addPrintBtn'),
  reviewPhotos: document.getElementById('reviewPhotos'),
  reviewPhotocardBlock: document.getElementById('reviewPhotocardBlock'),
  reviewPhotocard: document.getElementById('reviewPhotocard'),
  reviewPrints: document.getElementById('reviewPrints'),
  reviewMarketing: document.getElementById('reviewMarketing'),
  deliveryReviewBlock: document.getElementById('deliveryReviewBlock'),
  deliveryPickupCard: document.getElementById('deliveryPickupCard'),
  deliveryMailCard: document.getElementById('deliveryMailCard'),
  framePickupOnlyNote: document.getElementById('framePickupOnlyNote'),
  cropNoteBody: document.getElementById('cropNoteBody'),
  printVolumeNote: document.getElementById('printVolumeNote'),
  pickupScheduler: document.getElementById('pickupScheduler'),
  pickupDeferredNote: document.getElementById('pickupDeferredNote'),
  pickupExistingLine: document.getElementById('pickupExistingLine'),
  pickupCalendarStatus: document.getElementById('pickupCalendarStatus'),
  pickupPrevMonthBtn: document.getElementById('pickupPrevMonthBtn'),
  pickupNextMonthBtn: document.getElementById('pickupNextMonthBtn'),
  pickupMonthLabel: document.getElementById('pickupMonthLabel'),
  pickupCalendarGrid: document.getElementById('pickupCalendarGrid'),
  pickupSlotHint: document.getElementById('pickupSlotHint'),
  pickupSlotGrid: document.getElementById('pickupSlotGrid'),
  mailAddressBox: document.getElementById('mailAddressBox'),
  mailNameInput: document.getElementById('mailNameInput'),
  mailAddressInput: document.getElementById('mailAddressInput'),
  reviewDelivery: document.getElementById('reviewDelivery'),
  reviewTotal: document.getElementById('reviewTotal'),
  submitHint: document.getElementById('submitHint'),
  submitBtn: document.getElementById('submitBtn'),
  vatNote: document.getElementById('vatNote'),
  orderLegalBox: document.getElementById('orderLegalBox'),
  earlyStartRetouchRow: document.getElementById('earlyStartRetouchRow'),
  earlyStartWhy: document.getElementById('earlyStartWhy'),
  earlyStartRetouchInput: document.getElementById('earlyStartRetouchInput'),
  expressBox: document.getElementById('expressBox'),
  expressRow: document.getElementById('expressRow'),
  expressInput: document.getElementById('expressInput'),
  expressLabel: document.getElementById('expressLabel'),
  expressNote: document.getElementById('expressNote'),
  earlyStartRetouchText: document.getElementById('earlyStartRetouchText'),
  printNoWiderrufNote: document.getElementById('printNoWiderrufNote'),
  widerrufInfoLink: document.getElementById('widerrufInfoLink'),
  footerWithdrawLink: document.getElementById('footerWithdrawLink'),
  successTitle: document.getElementById('successTitle'),
  successCopy: document.getElementById('successCopy'),
  successName: document.getElementById('successName'),
  successProduct: document.getElementById('successProduct'),
  successPhotoCount: document.getElementById('successPhotoCount'),
  successTotal: document.getElementById('successTotal'),
  successGuide: document.getElementById('successGuide'),
  successNext: document.getElementById('successNext'),
  reviewDue: document.getElementById('reviewDue'),
  stickyBar: document.getElementById('stickyBar'),
  stickyText: document.getElementById('stickyText'),
  stickyNext: document.getElementById('stickyNext'),
  step1NextBtn: document.getElementById('step1NextBtn'),
  step2NextBtn: document.getElementById('step2NextBtn'),
  step3NextBtn: document.getElementById('step3NextBtn'),
  stepWarnings: {
    step1: document.getElementById('step1Warning'),
    step2: document.getElementById('step2Warning'),
    step3: document.getElementById('step3Warning'),
    step4: document.getElementById('step4Warning')
  },
  stepPanels: Array.from(document.querySelectorAll('.step-panel')),
  stepDots: [0, 1, 2, 3, 4].map((i) => document.getElementById(`dot${i}`)),
  navButtons: Array.from(document.querySelectorAll('[data-go]')),
  hoverPreview: document.getElementById('hoverPreview'),
  hpImg: document.getElementById('hp-img'),
  hpCaption: document.getElementById('hp-caption')
};

/* ---------------------------------------------------------------- i18n ----
 * Static copy is marked up in index.html and swapped here:
 *   data-i18n="key"                    -> textContent
 *   data-i18n-html="key"               -> innerHTML (constants in i18n.js only)
 *   data-i18n-attr="attr:key,attr:key" -> attributes (placeholder, aria-label, title)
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
  renderSurvey();   // 설문 행 글은 i18n 에서 그린다 — 언어 전환 때 다시
  /* site-analytics.js renders the cookie prompt before the session language is
     known, so tell it to re-apply its copy. */
  document.dispatchEvent(new CustomEvent('studiomean:langchange'));

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const value = c[el.dataset.i18n];
    if (typeof value === 'string') el.textContent = value;
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const value = c[el.dataset.i18nHtml];
    if (typeof value === 'string') el.innerHTML = value;
  });
  document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(',').forEach((pair) => {
      const [attr, key] = pair.split(':').map((part) => part.trim());
      const value = c[key];
      if (attr && typeof value === 'string') el.setAttribute(attr, value);
    });
  });

  /* Created once at boot, before the session language is known. */
  const previewBanner = document.getElementById('previewBanner');
  if (previewBanner) previewBanner.textContent = c.previewBanner;

  const weekdays = document.getElementById('pickupWeekdays');
  if (weekdays) {
    weekdays.querySelectorAll('span').forEach((cell, index) => {
      if (c.weekdays[index]) cell.textContent = c.weekdays[index];
    });
  }

  els.langButtons.forEach((button) => {
    button.classList.toggle('active', button.dataset.lang === state.lang);
  });

  // 언어 전환 시 JS 로 그린 압축본 패널도 새 언어로 다시 그린다 (data-i18n 밖이라 위 루프가 못 건드림)
  try { renderZipDownloadPanel(); } catch (e) {}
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
  renderHeader();
  renderSessionSummary();
  renderPackageSummary();
  updateMarketingCopy();
  renderPriceGuide();
  renderPhotos();
  renderPhotocardBox();
  renderPrints();
  updatePhotoCounter();
  updateReview();
  updateSubmitState();
  syncDeliveryUi();
  renderStepWarnings();
  renderServiceCutNotice();
  renderRetouchScopeNotice();
  /* The gallery grid and its status line are built once when photos arrive,
     so they need an explicit redraw on a language change. */
  if (state.gallery.photos.length) {
    renderGallery();
    renderGalleryCounts();
    updateGalleryLoadingNotice({ done: !!state.gallery.fullLoaded });
  }
  /* Skip while a submit is in flight — the button then shows a progress label
     that onSubmit owns. updateSubmitState() re-derives disabled separately. */
  if (els.submitBtn && !els.submitBtn.disabled) {
    els.submitBtn.textContent = submitButtonLabel();
  }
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
  renderSurvey();
  wireLanguageSwitcher();
  applyCopy();
  if (state.previewMode) {
    try {
      const mock = buildMockSession();
      mock.legal = await fetchWiderrufText().catch(() => null);
      hydrateSession(mock);
      renderHeader();
      renderSessionSummary();
      renderPackageSummary();
      renderPriceGuide();
      renderPhotos();
      renderPhotocardBox();
      renderPrints();
      updatePhotoCounter();
      updateReview();
      updateSubmitState();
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
    renderHeader();
    renderSessionSummary();
    renderPackageSummary();
    renderPriceGuide();
    renderPhotos();
    renderPhotocardBox();
    renderPrints();
    updatePhotoCounter();
    updateReview();
    updateSubmitState();
    showApp();
    // 출력 후 픽업예약 흐름: 제출 단계에서 달력을 더 이상 열지 않는다.
    // (구흐름에서 이미 잡힌 픽업일시는 state에 하이드레이션되어 안내문에 표시만 한다)
    setBanner(state.editMode ? copy().bannerLoadedEdit : copy().bannerLoaded, 'success');
  } catch (error) {
    console.error(error);
    showError(errText(error));
  }
  hideLoading();
}

function wireEvents() {
  els.startBtn.addEventListener('click', () => goStep(1));
  els.addPhotoBtn.addEventListener('click', addPhotoRow);
  const pickRetouchBtn = document.getElementById('pickRetouchBtn');
  if (pickRetouchBtn) pickRetouchBtn.addEventListener('click', openRetouchPicker);
  if (els.gallerySearch) {
    els.gallerySearch.addEventListener('input', (ev) => {
      state.gallery.filter = String(ev.target.value || '').trim().toLowerCase();
      state.gallery.renderCount = GALLERY_INITIAL_RENDER;
      renderGallery();
    });
  }
  if (els.gallerySelectDownloadAllBtn) {
    els.gallerySelectDownloadAllBtn.addEventListener('click', downloadAllPhotos);
  const starredListBtn = document.getElementById('galleryStarredListBtn');
  if (starredListBtn) starredListBtn.addEventListener('click', downloadStarredList);
  }
  els.starFilters.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.gallery.starFilter = btn.dataset.starFilter;
      state.gallery.renderCount = GALLERY_INITIAL_RENDER;
      els.starFilters.forEach((b) => b.classList.toggle('active', b === btn));
      renderGallery();
    });
  });
  // 출력용 사진 픽커 — 닫기 · 검색 · 오버레이 바깥 클릭
  const ppClose = document.getElementById('printPickerClose');
  if (ppClose) ppClose.addEventListener('click', closePrintPicker);
  const ppSearch = document.getElementById('printPickerSearch');
  if (ppSearch) ppSearch.addEventListener('input', renderPrintPicker);
  const ppOverlay = document.getElementById('printPicker');
  if (ppOverlay) ppOverlay.addEventListener('click', (ev) => { if (ev.target === ppOverlay) closePrintPicker(); });
  wireLightboxOnce();
  wireGalleryKeyboard();
  wireHoverPreview();
  wireGalleryScrollOnce();
  els.addPrintBtn.addEventListener('click', addPrintRow);
  els.submitBtn.addEventListener('click', onSubmit);
  els.stickyNext?.addEventListener('click', () => stickyStepBtn()?.click());
  els.navButtons.forEach((button) => {
    button.addEventListener('click', () => goStep(Number(button.dataset.go)));
  });
  document.querySelectorAll('input[name="marketing"]').forEach((input) => {
    input.addEventListener('change', () => setMarketing(input.value));
  });
  document.querySelectorAll('input[name="deliveryMethod"]').forEach((input) => {
    input.addEventListener('change', () => setDeliveryMethod(input.value));
  });
  els.mailNameInput?.addEventListener('input', () => {
    state.mailName = els.mailNameInput.value;
    updateReview();
  });
  els.mailAddressInput?.addEventListener('input', () => {
    state.mailAddress = els.mailAddressInput.value;
    updateReview();
  });
  // 조기 이행 체크는 제출 payload 에 실린다 — 바뀌면 새 제출 시도(updateSubmitState 가 requestId 를 버린다)
  els.earlyStartRetouchInput?.addEventListener('change', updateSubmitState);
  els.expressInput?.addEventListener('change', () => { state.express = !!els.expressInput.checked; updateReview(); });
  els.pickupPrevMonthBtn?.addEventListener('click', () => movePickupMonth(-1));
  els.pickupNextMonthBtn?.addEventListener('click', () => movePickupMonth(1));
}

function showError(message) {
  setBanner(message, 'error');
  els.errorPanel.classList.remove('hidden');
  els.errorMessage.textContent = message;
  els.appPanel.classList.add('hidden');
  els.successPanel.classList.add('hidden');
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
  els.errorPanel.classList.add('hidden');
  els.appPanel.classList.add('hidden');
  els.successPanel.classList.add('hidden');
  els.progressRow?.classList.add('hidden');
  els.donePanel.classList.remove('hidden');
  renderDoneScreen();
}

function renderDoneScreen() {
  const session = state.doneSession;
  if (!session) return;
  const c = copy();
  /* 수령 여부를 단정하지 않는다 — 어드민에서 '출력 → 최종작업완료'로 먼저 마감하는 경우가 있어,
     아직 찾아가지 않은 고객에게 '수령하셨습니다'라고 말하면 거짓말이 된다. */
  const handedOver = !!String(session.handoverAt || '').trim();
  els.doneTitle.textContent = c.doneTitle;
  els.doneBody.textContent = handedOver ? c.doneBodyHandedOver : c.doneBody;
  setBanner(c.doneTitle, 'success');
  const link = String(session.driveLink || '').trim();
  els.doneDriveBtn.classList.toggle('hidden', !link);
  if (link) {
    els.doneDriveBtn.href = link;
    els.doneDriveBtn.textContent = c.doneDrive;
  }
  /* 마감 후 원본 수령 — 서버가 finalLocked 페이로드에도 zips 를 실어 보내는 이유가 이 화면이다.
     Drive 폴더 일괄 다운로드는 2GB대에서 깨지므로, 압축본이 연결돼 있으면 여기에도 목록을 그린다. */
  let zipBox = document.getElementById('doneZipList');
  if (!zipBox && els.donePanel) {
    zipBox = document.createElement('div');
    zipBox.id = 'doneZipList';
    zipBox.style.cssText = 'margin-top:16px;text-align:left;';
    els.donePanel.appendChild(zipBox);
  }
  if (zipBox) {
    const zips = Array.isArray(session.zips) ? session.zips : [];
    if (zips.length) {
      zipBox.innerHTML = buildZipListHtml(zips);
      zipBox.style.display = '';
    } else {
      zipBox.innerHTML = '';
      zipBox.style.display = 'none';
    }
  }
}

function showApp() {
  els.errorPanel.classList.add('hidden');
  els.appPanel.classList.remove('hidden');
  els.successPanel.classList.add('hidden');
  els.progressRow.classList.remove('hidden');
  els.stepPanels.forEach((panel, index) => panel.classList.toggle('hidden', index !== 0));
  goStep(0);
  scheduleGalleryWarmup();
}

function hideLoading() {
  els.loadingScreen.classList.add('hidden');
}

function hydrateSession(session) {
  state.session = session;
  state.express = !!session?.express?.atSelect;
  applyReprintUi();   // 보정 단계가 없는 세션이면 화면 구조부터 바꾼다(문구·점·버튼)
  applyNoPrintUi();   // 출력 단계가 없는 세션(마이리얼트립)도 같은 방식
  /* The customer booked in some language; open the page in it. An explicit
     ?lang= or a stored manual choice takes precedence. */
  if (!state.langChosen) {
    const sessionLang = normalizeLang(session.lang);
    if (sessionLang && sessionLang !== state.lang) {
      state.lang = sessionLang;
      applyCopy();
    }
  }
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
  state.pickupEventId = session.existingPickupEventId || '';
  state.mailName = String(session.existingMailName || session.name || '').trim();
  state.mailAddress = normalizeMailAddressText(session.existingMailAddress || session.bookingAddress || '');
  const existingPhotos = Array.isArray(session.existingPhotos) ? session.existingPhotos : [];
  state.photos = state.editMode ? existingPhotos.map(normalizePhoto) : [];
  state.survey = normalizeSurvey(state.editMode ? session.existingSurvey : null);   // 보정 방향 설문 복원(수정 모드)
  renderSurvey();
  state.studioA4Dismissed = false;
  const existingPrints = Array.isArray(session.existingPrints) ? session.existingPrints : [];
  state.prints = state.editMode
    ? buildDecoupledPrintsFromExisting(existingPhotos, existingPrints)
    : [];
  state.photocard = normalizePhotocardSelection(session.existingPhotocard || extractPhotocardFromPrints(existingPrints));
  if (isNoPrintSession()) { state.prints = []; state.photocard = normalizePhotocardSelection(null); }
  // 기존 수정 모드에서 이미 선택된 사진들은 갤러리 별점 5점으로 복원 (갤러리 로드 후 반영)
  if (session.bookingMarketing === 'Y') state.marketing = 'Y';
  syncMarketingBonusRows();
  syncServiceCutRows();
  renderServiceCutNotice();
  renderRetouchScopeNotice();
  renderZipDownloadPanel();
  syncMarketingUi();
  syncDeliveryUi();
  seedPickupCalendarCursor();
  updateStickyBar();
  // 갤러리 프리페치: 고객이 스텝0 안내를 읽는 동안 Drive 사진 목록(수 초)을 미리 받아
  // 1차 셀렉 진입이 즉시 열리도록 한다 (진입 시 loadGallery 가드가 중복 호출 방지)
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

function getDefaultPrintTypeForRegularIndex(index, session = state.session) {
  const preset = getIncludedPrintPresetTypes(session, Number(index) + 1);
  return preset[index] || PRINT_NONE_ID;
}

function getIncludedPrintPresetTypes(session, count) {
  const total = Number(count) || 0;
  const preset = [];
  const quota = getSessionIncludedPrintQuota(session);
  quota.forEach((item) => {
    for (let i = 0; i < item.qty; i += 1) preset.push(item.id);
  });
  while (preset.length < total) preset.push(PRINT_NONE_ID);
  return preset.slice(0, total);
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

function isStudioSession() {
  return String(state.session?.itemGroup || '').toLowerCase().trim() === 'stud';
}

function hasStudioIncludedA4Applied() {
  return state.photos.some((photo) => !photo.isBonus && normalizePrintTypeId(photo.printType) === 'basic_a4');
}

function syncStudioIncludedA4Default() {
  return false;
}

function renderStudioIncludedA4Notice() {
  const includedSummary = getIncludedPrintSummary();
  if (!includedSummary) return '';
  const c = copy();
  return `
    <div class="included-print-callout">
      <strong>${escapeHtml(c.includedPrintStrong(includedSummary))}</strong>
      <span>${escapeHtml(c.includedPrintNote)}</span>
    </div>
  `;
}

function normalizePrint(print) {
  const resolvedId = resolvePrintId(print);
  return {
    photoNum: String(
      print?.photoNum ?? print?.photo ?? print?.num ?? print?.number ?? print?.photoNumber ?? ''
    ),
    printId: resolvedId,
    qty: Math.max(1, Number(print?.qty || 1) || 1),
    finish: (String(print?.finish || (print?.border ? 'border' : '')) === 'border') ? 'border' : 'full'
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
  return normalizeMailAddressText(value).replace(/\n/g, ' / ');
}

function renderHeader() {
  const c = copy();
  const name = state.session?.name || '';
  els.welcomeTitle.textContent = name ? c.greeting(name) : c.heroTitle;
  els.welcomeSub.textContent = state.editMode ? c.welcomeSubEdit : c.welcomeSubNew;
  if (state.testMode) {
    els.submitHint.textContent = state.editMode ? c.submitHintTestEdit : c.submitHintTestNew;
    return;
  }
  els.submitHint.textContent = state.editMode ? c.submitHintEdit : c.submitHintNew;
}

function renderSessionSummary() {
  const s = state.session;
  const c = copy();
  els.sessionSummary.innerHTML = `
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumName)}</div><div class="summary-value">${escapeHtml(s.name || '')}</div></div>
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumProduct)}</div><div class="summary-value">${escapeHtml(s.product || '')}</div></div>
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumDate)}</div><div class="summary-value">${escapeHtml(s.date || '')}</div></div>
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumBaseRetouch)}</div><div class="summary-value">${escapeHtml(c.photosUnit(s.baseRetouchCount || 0))}</div></div>
    ${getServiceCutCount() > 0 ? `<div class="summary-item service"><div class="summary-label">${escapeHtml(c.sumServiceCut)}</div><div class="summary-value">${escapeHtml(c.sumServiceCutValue(getServiceCutCount()))}</div></div>` : ''}
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumRetouchPrice)}</div><div class="summary-value">€${escapeHtml(s.retouchPrice || 0)}</div></div>
    <div class="summary-item"><div class="summary-label">${escapeHtml(c.sumExtraInvoice)}</div><div class="summary-value">${escapeHtml(s.extraInvoiceNumber || '-')}</div></div>
  `;
}

function renderPackageSummary() {
  const s = state.session;
  const input = getSessionProductInput(s);
  const includedSummary = getIncludedPrintSummary(s);
  const hasFixedSpec = !isNoPrintSession() && productHasFixedDeliverySpec(input);
  // 포함 인화의 등급명만 병기(설명 문장은 붙이지 않는다 — Step 3에서 안내한다).
  const includedTierSuffix = (() => {
    const names = [...new Set(getSessionIncludedPrintQuota(s).map((q) => getPrintTier(q.id)).filter(Boolean))]
      .map((tier) => getPrintTierName(tier, state.lang))
      .filter(Boolean);
    return names.length ? ` (${names.join(' · ')})` : '';
  })();
  const c = copy();
  const includedLine = includedSummary
    ? `<div class="guide-copy">${c.pkgIncludedHtml(escapeHtml(includedSummary), includedTierSuffix)}</div>`
    : hasFixedSpec
      ? `<div class="guide-copy">${c.pkgIncludedNoneHtml}</div>`
      : '';
  const deliveryLines = getProductDeliveryLines(input, state.lang, { includeNoPrintLine: false })
    .filter((line) => !/보정본|retouched|retusch/i.test(line))
    .filter((line) => !isNoPrintSession() || !/^(출력물|Prints included|Drucke inklusive|No prints included|Keine Drucke)/i.test(line));
  const autoPrintNotice = includedSummary
    ? `<div class="guide-copy">${c.pkgAutoPrintHtml}</div>`
    : '';
  els.packageSummary.innerHTML = `
    <div class="detail-title">${escapeHtml(c.pkgTitle)}</div>
    <div class="guide-copy">${c.pkgBaseHtml(escapeHtml(s.baseRetouchCount || 0), escapeHtml(s.retouchPrice || 0))}</div>
    ${getServiceCutCount() > 0 ? `<div class="guide-copy service-cut-inline">${c[npKey('pkgServiceCutHtml')](getServiceCutCount())}</div>` : ''}
    ${includedLine}
    ${autoPrintNotice}
    ${deliveryLines.length ? `<div class="guide-copy">${deliveryLines.map(escapeHtml).join(' · ')}</div>` : ''}
    ${s.deadline ? `<div class="guide-copy">${escapeHtml(c.pkgDeadline(String(s.deadline).slice(0, 10)))}</div>` : ''}
    ${s.revisionCount ? `<div class="guide-copy">재수정 요청 횟수: ${escapeHtml(s.revisionCount)}회</div>` : ''}
  `;
  if (s.driveLink) {
    els.driveLink.href = s.driveLink;
    els.driveLink.classList.remove('hidden');
  }
}

// 등급 비교 카드 — 두 등급은 시각적으로 대등해야 한다(우열 표현 금지). 카피는 전부 print-tier-copy.js 원문.
function printTierCardsHtml() {
  const cards = ['signature', 'fineart'].map((tier) => {
    const tierCard = getPrintTierCopy(PRINT_TIER_SAMPLE_ID[tier], state.lang);
    if (!tierCard) return '';
    return `
      <div class="tier-card">
        <div class="tier-card-name">${tierCard.tierName}</div>
        <div class="tier-card-line">${tierCard.paperSpec}</div>
        <div class="tier-card-line">${tierCard.character}</div>
        <div class="tier-card-line">${tierCard.bestFor}</div>
      </div>`;
  }).join('');
  return cards ? `<div class="paper-tiers">${cards}</div>` : '';
}

function renderPriceGuide() {
  /* 가격표는 전용 그리드로 그린다 (2026-08-09 정리). 이전엔 .review-item 재사용이라
     모바일 스택 규칙(column)에 말려 라벨/가격이 세로로 흩어졌다. 그리고 원본가 하나만
     보여줬는데 모든 SKU 는 보정본가/원본가 2개다 — 반쪽 정보는 문의만 만든다. */
  const c = copy();
  const priceRows = getSelectablePrintOptions().map((opt) => `
    <div class="price-guide-row">
      <span class="pg-name">${escapeHtml(opt.label)}</span>
      <span class="pg-price">€${opt.retouched}</span>
      <span class="pg-price">€${opt.additional}</span>
    </div>
  `).join('');
  const table = `
    <div class="price-guide-table">
      <div class="price-guide-row price-guide-head">
        <span class="pg-name">${escapeHtml(c.priceGuideHeadItem)}</span>
        <span class="pg-price">${escapeHtml(c.priceGuideHeadRetouched)}</span>
        <span class="pg-price">${escapeHtml(c.priceGuideHeadOriginal)}</span>
      </div>
      ${priceRows}
    </div>`;
  els.printPriceGuide.innerHTML = printTierCardsHtml() + table;
  // Step 3 안내 문장은 정적 HTML 에 박지 않고 모듈에서 주입한다 — 카피가 개정되면 여기 한 곳만 바뀐다.
  const tierNote = document.getElementById('printStepTierNote');
  if (tierNote) tierNote.textContent = getPrintMicrocopy('selectStepNote', state.lang);
}

function getMarketingBonusCount() {
  const raw = state.session?.marketingBonusCount;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 2;
}

function makeBonusPhoto() {
  return { num: '', note: '', persons: 1, printType: PRINT_NONE_ID, isBonus: true, source: 'bonus' };
}

function syncMarketingBonusRows() {
  const bonusCount = getMarketingBonusCount();
  const bonusIndexes = state.photos
    .map((photo, index) => (photo.isBonus && !photo.isService ? index : -1))
    .filter((index) => index >= 0);
  if (state.marketing === 'Y') {
    for (let i = bonusIndexes.length; i < bonusCount; i += 1) state.photos.push(makeBonusPhoto());
    if (bonusIndexes.length > bonusCount) {
      let removeCount = bonusIndexes.length - bonusCount;
      for (let i = state.photos.length - 1; i >= 0 && removeCount > 0; i -= 1) {
        const photo = state.photos[i];
        if (photo?.isBonus && !photo.isService && !String(photo.num || '').trim() && !String(photo.note || '').trim()) {
          state.photos.splice(i, 1);
          removeCount -= 1;
        }
      }
    }
  } else if (state.marketing === 'N') {
    state.photos = state.photos.filter((photo) => !photo.isBonus || photo.isService);
  }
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

function retouchScopeNoticeHtml(compact) {
  const c = copy();
  const snap = isSnapScopeSession();
  const items = (list) => list.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  const outList = snap ? c.scopeOut : c.scopeOutCore;
  return `
    <div class="detail-title">${escapeHtml(snap ? c.scopeTitle : c.scopeTitleCore)}</div>
    <div class="guide-copy">${snap ? c.scopeLeadHtml : c.scopeLeadCoreHtml}</div>
    <div class="guide-examples">
      <div class="guide-ex good">
        <div class="guide-ex-head">${escapeHtml(c.scopeInHead)}</div>
        <ul>${items(c.scopeIn)}</ul>
      </div>
      <div class="guide-ex bad">
        <div class="guide-ex-head">${escapeHtml(c.scopeOutHead)}</div>
        <ul>${items(outList)}</ul>
      </div>
    </div>
    ${compact ? '' : `<div class="guide-copy lettering-note">${c.scopeFootHtml}</div>`}
  `;
}

function renderRetouchScopeNotice() {
  const box1 = document.getElementById('retouchScopeBox');
  const box2 = document.getElementById('retouchScopeBox2');
  const limited = isRetouchScopeLimited();
  [box1, box2].forEach((box, i) => {
    if (!box) return;
    if (!limited) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = retouchScopeNoticeHtml(i === 1);
  });
  // 정적 가이드의 "옷 주름 펴기" 예시는 **스냅** 기본 범위 밖 — 스냅에서만 허용 예시로 교체
  if (limited && isSnapScopeSession()) {
    document.querySelectorAll('.ex-good-wrinkle').forEach((li) => {
      li.textContent = li.textContent.includes('0031')
        ? copy().scopeSwapGood1
        : copy().scopeSwapGood2;
    });
  }
}

function retouchNotePlaceholder() {
  const c = copy();
  return isSnapScopeSession() ? c.notePlaceholderLimited : c.notePlaceholderFull;
}

function syncRetouchScopeHint(textarea) {
  if (!isRetouchScopeLimited()) return;
  const row = textarea.closest('.field-full');
  if (!row) return;
  let hint = row.querySelector('.scope-hint');
  const flagged = retouchScopeWarnRe().test(String(textarea.value || ''));
  if (flagged && !hint) {
    hint = document.createElement('div');
    hint.className = 'scope-hint';
    hint.textContent = isSnapScopeSession() ? copy().scopeHint : copy().scopeHintCore;
    row.appendChild(hint);
  } else if (!flagged && hint) {
    hint.remove();
  }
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

function renderServiceCutNotice() {
  const box = document.getElementById('serviceCutBox');
  if (!box) return;
  const count = getServiceCutCount();
  if (count <= 0) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  const c = copy();
  box.innerHTML = `<div class="service-cut-title">${escapeHtml(c.serviceCutTitle(count))}</div><div class="service-cut-copy">${c[npKey('serviceCutCopyHtml')]}</div>`;
}

function updateMarketingCopy() {
  const c = copy();
  const count = getMarketingBonusCount();
  const countLabel = c.photosUnit(count);
  if (els.marketingBonusTag) {
    els.marketingBonusTag.textContent = count > 0 ? c.marketingBonusTagOn(countLabel) : c.marketingBonusTagOff;
  }
  if (els.marketingYesBonusLabel) {
    els.marketingYesBonusLabel.textContent = count > 0 ? c.marketingYesBonusOn(countLabel) : c.marketingYesBonusOff;
  }
  if (!els.marketingCopy) return;
  if (state.session?.bookingMarketing === 'Y') {
    els.marketingCopy.textContent = count > 0 ? c.marketingAlreadyOn(countLabel) : c.marketingAlreadyOff;
    return;
  }
  els.marketingCopy.innerHTML = count > 0 ? c.marketingCopyOnHtml(countLabel) : c.marketingCopyOffHtml;
}

function setMarketing(value) {
  state.marketing = value;
  syncMarketingBonusRows();
  syncMarketingUi();
  renderPhotos();
  updatePhotoCounter();
  updateReview();
}

function syncMarketingUi() {
  /* 고르기 전에는 어느 쪽도 고른 것처럼 그리지 않는다. 예전엔 값이 비어 있어도 '미동의'를 체크해 그렸는데, 이미 체크된 라디오는 눌러도
     change 가 안 나서 state.marketing 이 빈 채로 남고 1단계가 "먼저 선택해 주세요"로 막혔다(예약에 동의 값이 없는 세션, 2026-12-30 재현). */
  const value = state.marketing;
  document.querySelectorAll('input[name="marketing"]').forEach((input) => {
    input.checked = input.value === value;
  });
  els.marketingYesCard.classList.toggle('active', value === 'Y');
  els.marketingNoCard.classList.toggle('active', value === 'N');
  updateMarketingCopy();
  updateSubmitState();
}

function seedPickupCalendarCursor() {
  if (state.pickupDate) {
    const seeded = new Date(`${state.pickupDate}T00:00:00`);
    if (!Number.isNaN(seeded.getTime())) {
      state.pickupCalendarYear = seeded.getFullYear();
      state.pickupCalendarMonth = seeded.getMonth();
      return;
    }
  }
  const today = new Date();
  state.pickupCalendarYear = today.getFullYear();
  state.pickupCalendarMonth = today.getMonth();
}

function setDeliveryMethod(value) {
  if (!requiresDeliverySelection()) {
    state.deliveryMethod = '';
    syncDeliveryUi();
    updateReview();
    return;
  }
  state.deliveryMethod = value;
  syncDeliveryUi();
  // 출력 후 픽업예약 흐름: 픽업을 선택해도 여기서 시간을 예약하지 않는다.
  // 인화 완료 후 이메일로 받는 예약 페이지에서 일정을 신청한다.
  updateReview();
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
  const deliveryRequired = requiresDeliverySelection();
  if (!deliveryRequired) state.deliveryMethod = '';
  const pickupOnly = deliveryRequired && orderHasPickupOnly();
  if (pickupOnly) state.deliveryMethod = 'pickup';
  const method = deliveryRequired ? state.deliveryMethod : '';
  if (els.framePickupOnlyNote) {
    els.framePickupOnlyNote.classList.toggle('hidden', !pickupOnly);
    // 무엇 때문에 잠겼는지 말한다 — 이유 없이 우편이 막히면 고장으로 읽힌다.
    if (pickupOnly) els.framePickupOnlyNote.textContent = copy().pickupOnlyNote(pickupOnlyLabels().join(' · '));
  }
  document.querySelectorAll('input[name="deliveryMethod"]').forEach((input) => {
    input.disabled = !deliveryRequired || (pickupOnly && input.value !== 'pickup');
    input.checked = input.value === method;
  });
  els.deliveryMailCard?.classList.toggle('is-disabled', pickupOnly);
  els.deliveryReviewBlock?.classList.toggle('hidden', !deliveryRequired);
  els.deliveryPickupCard?.classList.toggle('active', method === 'pickup');
  els.deliveryMailCard?.classList.toggle('active', method === 'mail');
  els.pickupScheduler?.classList.add('hidden'); // 출력 후 픽업예약: 제출 단계 스케줄러 비활성
  els.pickupDeferredNote?.classList.toggle('hidden', !deliveryRequired || method !== 'pickup');
  if (els.pickupExistingLine) {
    const hasExisting = method === 'pickup' && state.pickupDate && state.pickupTime;
    els.pickupExistingLine.classList.toggle('hidden', !hasExisting);
    els.pickupExistingLine.textContent = hasExisting ? copy().pickupExisting(state.pickupDate, state.pickupTime) : '';
  }
  els.mailAddressBox?.classList.toggle('hidden', !deliveryRequired || method !== 'mail');
  if (els.mailNameInput) els.mailNameInput.value = state.mailName || '';
  if (els.mailAddressInput) els.mailAddressInput.value = state.mailAddress || '';
  if (els.submitHint) {
    const c = copy();
    /* 재주문은 requiresDeliverySelection()=false 라 '출력물 수령이 없는 상품입니다' 가 뜬다 —
       출력이 주문의 전부인 흐름에서 정반대로 읽힌다(실측 2026-09-10). */
    els.submitHint.textContent = isReprintSession()
      ? (c.reprintPickupOnly || c.submitHintNoDelivery)
      : (deliveryRequired ? c.submitHintDelivery : c.submitHintNoDelivery);
  }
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
function getRetouchFreeLimit() {
  return retouchAllocation().freeLimit;
}

// 유료 후보 슬롯 합계(무료 서비스·보너스분 제외) — prof 다인 컷은 인원수만큼
function getRetouchUsedSlots() {
  return retouchAllocation().used;
}

function getRetouchExtraCount() {
  return retouchAllocation().extra;
}

// 해당 사진 항목에서 유료로 넘어간 슬롯 수 (0 이면 전부 무료) — 서비스 칸 2인 컷이면 1인분이 유료로 보인다
function photoPaidSlots(photo, photoIndex) {
  return retouchAllocation().paid[photoIndex] || 0;
}

function isPhotoPaid(photo, photoIndex) {
  return photoPaidSlots(photo, photoIndex) > 0;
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
      applyGalleryPayload(cached, { append: false });
      state.gallery.loadedBatches = Number(cached.loadedBatches || Math.ceil(state.gallery.photos.length / GALLERY_BATCH_SIZE) || 1);
      state.gallery.fullLoaded = true;
      state.gallery.hasMore = false;
      state.gallery.nextCursor = '';
      updateGalleryLoadingNotice({ done: true });
      return;
    }

    if (state.previewMode && !(state.previewFolder || state.session?.driveLink)) {
      applyGalleryPayload({ photos: buildMockGalleryPhotos(80), hasMore: false }, { append: false });
      state.gallery.loadedBatches = 1;
      state.gallery.fullLoaded = true;
      state.gallery.hasMore = false;
      state.gallery.nextCursor = '';
      updateGalleryLoadingNotice({ done: true });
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
      applyGalleryPayload(res, { append: state.gallery.loaded && state.gallery.photos.length > 0 });
      state.gallery.loadedBatches += 1;
      const nextCursor = String(res?.nextCursor || res?.cursor || '').trim();
      const hasMore = !!(res?.hasMore || nextCursor);
      state.gallery.hasMore = hasMore;
      state.gallery.nextCursor = hasMore ? nextCursor : '';
      state.gallery.fullLoaded = !hasMore;
      updateGalleryLoadingNotice({ done: !hasMore });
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
    if (els.galleryLoadingHint) {
      const contactHtml = state.gallery.failCount >= 2
        ? `<div style="margin-top:10px;font-size:13px;color:#6b6b60;">${escapeHtml(copy().galleryContactFallback)}<br><a href="mailto:studio.mean.de@gmail.com" style="color:inherit;font-weight:600;">studio.mean.de@gmail.com</a></div>`
        : '';
      els.galleryLoadingHint.style.display = '';
      els.galleryLoadingHint.innerHTML = `
        <div>${escapeHtml(copy().errGalleryLoadHtml(err.message || err))}</div>
        <button type="button" class="gallery-more" data-gallery-retry style="margin-top:12px;">${escapeHtml(copy().galleryRetry)}</button>
        ${contactHtml}
      `;
      els.galleryLoadingHint.querySelector('[data-gallery-retry]')?.addEventListener('click', () => {
        state.gallery.loaded = false;
        state.gallery.loading = false;
        loadGallery({ force: true });
      });
    }
    if (els.galleryStatus) els.galleryStatus.textContent = copy().galleryLoadFailedShort;
  } finally {
    state.gallery.loading = false;
  }
}

function showGalleryPartialNotice(res) {
  if (!res?.partial && !res?.truncated && !res?.hasMore) return;
  updateGalleryLoadingNotice();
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
  state.gallery.focusIndex = -1;
  state.gallery.renderCount = GALLERY_INITIAL_RENDER;
  state.gallery.loaded = false;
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
  state.photos.forEach((ph) => {
    if (ph.isBonus) return;
    const key = stripExt(ph.num);
    if (key && state.gallery.byKey.has(key) && getStarOf(key) === 0) {
      state.gallery.ratings.set(ratingKey(key), 5);
    }
  });
  state.gallery.loaded = true;
  state.gallery.loadedLimit = photos.length;
  state.gallery.hasMore = galleryPayloadHasMore(res);
  state.gallery.fullLoaded = !state.gallery.hasMore;
  state.gallery.renderCount = append
    ? Math.min(Math.max(state.gallery.renderCount || GALLERY_INITIAL_RENDER, GALLERY_INITIAL_RENDER), photos.length || GALLERY_INITIAL_RENDER)
    : Math.min(GALLERY_INITIAL_RENDER, photos.length || GALLERY_INITIAL_RENDER);
  renderGallery();
  renderPhotos();
  renderPhotocardBox();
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

function updateGalleryLoadingNotice(options = {}) {
  const done = !!options.done;
  const count = state.gallery.photos.length;
  const c = copy();
  if (els.galleryStatus) {
    els.galleryStatus.textContent = done
      ? c.galleryAllLoaded(count)
      : count
        ? c.galleryLoadingCount(count)
        : c.galleryLoadingStart;
  }
  if (!els.galleryLoadingHint) return;
  if (done) {
    els.galleryLoadingHint.style.display = 'none';
    return;
  }
  els.galleryLoadingHint.style.display = '';
  els.galleryLoadingHint.innerHTML = count
    ? escapeHtml(c.galleryHintWithCount(count))
    : escapeHtml(c.galleryHintStart);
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
  const prev = getStarOf(photoKey);
  const rk = ratingKey(photoKey);
  if (s === 0) state.gallery.ratings.delete(rk);
  else state.gallery.ratings.set(rk, s);
  syncPhotosFromRatings(photoKey, prev, s);
  scheduleRatingsSave();
  renderGalleryCell(photoKey);
  renderGalleryCounts();
  renderPhotos();
  renderPhotocardBox();
  updatePhotoCounter();
  updateReview();
}

/* 별점 = 찜 목록 저장 **만** 한다 (사장님 확정 2026-08-09: "미리 보정으로 셋팅하지 말것").
 * 보정 목록(state.photos)은 보정 단계에서 찜 목록을 보고 직접 골라 담는다(togglePhotoInRetouch).
 * 여기서 하는 유일한 동기화: 찜 해제(별점 0) 시 보정 목록에서도 제거 — 찜에서 뺀 사진이
 * 보정에 남아 있으면 "찜에서 고른다"는 모델이 깨진다. */
function syncPhotosFromRatings(photoKey, prev, next) {
  if (next !== 0) return;   // 별점 부여/조정은 보정 목록 무변화 — 찜 저장일 뿐
  const existingIdx = state.photos.findIndex((p) => !p.isBonus && stripExt(p.num) === photoKey);
  if (existingIdx >= 0) state.photos.splice(existingIdx, 1);
}

/* 보정 목록 담기/빼기 — 픽커(보정 모드)에서 호출. 삽입 위치는 보너스 슬롯 앞(기존 규칙 유지). */
function togglePhotoInRetouch(photoKey) {
  const key = stripExt(photoKey);
  if (!key) return;
  const existingIdx = state.photos.findIndex((p) => !p.isBonus && stripExt(p.num) === key);
  if (existingIdx >= 0) {
    state.photos.splice(existingIdx, 1);
  } else {
    const bonusIndex = state.photos.findIndex((p) => p.isBonus);
    const regularIndex = state.photos.filter((photo) => !photo.isBonus).length;
    const entry = { num: key, note: '', persons: 1, printType: getDefaultPrintTypeForRegularIndex(regularIndex), isBonus: false, source: 'gallery' };
    if (bonusIndex >= 0) state.photos.splice(bonusIndex, 0, entry);
    else state.photos.push(entry);
  }
}
function isPhotoInRetouch(photoKey) {
  const key = stripExt(photoKey);
  return !!key && state.photos.some((p) => !p.isBonus && stripExt(p.num) === key);
}

function renderGallery() {
  if (!els.galleryGrid) return;
  const searchTerm = state.gallery.filter;
  const starFilter = state.gallery.starFilter;
  const all = state.gallery.photos;
  let list = all;
  if (searchTerm) {
    list = list.filter((p) => String(p.name || '').toLowerCase().includes(searchTerm));
  }
  if (starFilter && starFilter !== 'all') {
    if (starFilter === 'rated') list = list.filter((p) => getStarOf(stripExt(p.name)) > 0);
    else if (starFilter === 'unrated') list = list.filter((p) => getStarOf(stripExt(p.name)) === 0);
    else list = list.filter((p) => getStarOf(stripExt(p.name)) === Number(starFilter));
  }
  state.gallery.filteredList = list;
  if (state.gallery.focusIndex >= list.length) state.gallery.focusIndex = list.length - 1;
  const visibleCount = Math.min(state.gallery.renderCount || GALLERY_INITIAL_RENDER, list.length);
  const visible = list.slice(0, visibleCount);
  const html = visible.map((p, idx) => galleryCellHtml(p, idx)).join('');
  const moreHtml = visibleCount < list.length
    ? `<button type="button" class="gallery-more" data-gallery-more>${escapeHtml(copy().galleryMore(visibleCount, list.length))}</button>`
    : '';
  els.galleryGrid.innerHTML = html
    ? `${html}${moreHtml}`
    : `<div class="empty-state" style="grid-column:1/-1;">${escapeHtml(copy().galleryNoPhotos)}</div>`;
  bindGalleryCellEvents();
  renderGalleryCounts();
}

function galleryCellHtml(p, idx) {
  const key = stripExt(p.name);
  const star = getStarOf(key);
  const selected = star > 0 ? ' has-star' : '';
  const focused = idx === state.gallery.focusIndex ? ' focused' : '';
  const layoutClass = galleryLayoutClass(p, idx);
  const sizes = galleryImageSizes(layoutClass);
  const c = copy();
  const starsHtml = [1, 2, 3, 4, 5].map((i) => `<button type="button" class="cell-star${i <= star ? ' on' : ''}" data-set-star="${i}" data-key="${escapeHtml(key)}" aria-label="${escapeHtml(c['lbStar' + i])}">★</button>`).join('');
  return `<div class="gallery-cell ${layoutClass}${selected}${focused}" data-gallery-key="${escapeHtml(key)}" data-gallery-idx="${idx}" title="${escapeHtml(p.name)}">
      <img src="${escapeHtml(p.thumb)}" srcset="${escapeHtml(p.thumbSet || '')}" sizes="${escapeHtml(sizes)}" data-full="${escapeHtml(p.full || p.thumb)}" data-fallback="${escapeHtml(p.fallback || '')}" alt="" loading="lazy" decoding="async" fetchpriority="${idx < 8 ? 'high' : 'low'}" referrerpolicy="no-referrer">
      <button type="button" class="gallery-zoom" data-zoom-key="${escapeHtml(key)}" aria-label="${escapeHtml(c.galleryZoomAria)}" title="${escapeHtml(c.galleryZoomTitle)}">${escapeHtml(c.galleryZoom)}</button>
      ${star > 0 ? `<div class="cell-star-badge">${escapeHtml(c.starBadge(star))}</div>` : ''}
      <div class="cell-stars">${starsHtml}</div>
      <div class="gallery-name">${escapeHtml(p.name)}</div>
    </div>`;
}

function handleGalleryImageLoad(img) {
  if (!img) return;
  img.closest('.gallery-cell')?.classList.remove('is-broken');
  img.style.opacity = '1';
}

function handleGalleryImageError(img) {
  if (!img) return;
  const fallback = String(img.dataset.fallback || '').trim();
  if (!img.dataset.fallbackTried && fallback) {
    img.dataset.fallbackTried = '1';
    img.removeAttribute('srcset');
    img.src = fallback;
    return;
  }
  img.style.opacity = '0';
  img.closest('.gallery-cell')?.classList.add('is-broken');
}

function galleryLayoutClass(photo, idx) {
  const seed = `${stripExt(photo?.name || '')}:${idx}`;
  const value = hashString(seed) % 12;
  if (value === 0 || value === 7) return 'size-hero';
  if (value === 1 || value === 5 || value === 10) return 'size-tall';
  if (value === 2 || value === 8) return 'size-wide';
  if (value === 3 || value === 11) return 'size-small';
  return 'size-square';
}

function galleryImageSizes(layoutClass) {
  if (layoutClass === 'size-wide' || layoutClass === 'size-hero') {
    return '(max-width: 680px) 96vw, (max-width: 1100px) 62vw, 38vw';
  }
  return '(max-width: 680px) 48vw, (max-width: 1100px) 31vw, 19vw';
}

function hashString(input) {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) - hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function renderGalleryCell(photoKey) {
  renderGallery();
}

function cssEscape(s) {
  return String(s).replace(/["\\]/g, '\\$&');
}

function bindGalleryCellEvents() {
  els.galleryGrid.querySelectorAll('.gallery-cell img').forEach((img) => {
    img.addEventListener('load', () => handleGalleryImageLoad(img));
    img.addEventListener('error', () => handleGalleryImageError(img));
    if (img.complete) {
      if (img.naturalWidth > 0) handleGalleryImageLoad(img);
      else handleGalleryImageError(img);
    }
  });
  els.galleryGrid.querySelectorAll('.gallery-cell').forEach((cell) => {
    cell.addEventListener('click', (ev) => {
      if (ev.target.closest('.gallery-zoom') || ev.target.closest('.cell-star')) return;
      state.gallery.focusIndex = Number(cell.dataset.galleryIdx || 0);
      els.galleryGrid.querySelectorAll('.gallery-cell.focused').forEach((c) => c.classList.remove('focused'));
      cell.classList.add('focused');
      openLightboxByKey(cell.dataset.galleryKey);
    });
  });
  els.galleryGrid.querySelectorAll('.gallery-zoom').forEach((btn) => {
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openLightboxByKey(btn.dataset.zoomKey); });
  });
  els.galleryGrid.querySelectorAll('.cell-star').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const key = btn.dataset.key;
      const val = Number(btn.dataset.setStar);
      const curr = getStarOf(key);
      setStarFor(key, curr === val ? 0 : val); // 같은 별 누르면 해제
    });
  });
  els.galleryGrid.querySelectorAll('[data-gallery-more]').forEach((button) => {
    button.addEventListener('click', () => expandGalleryRenderCount());
  });
}

/* 고정 60장 증가분은 수백 장짜리 폴더 기준이었다. 원본을 통째로 올린 1,800장 폴더에서는
   끝까지 보려면 서른 번을 더 불러야 하고, 매 단계가 그리드 전체를 다시 그린다 —
   고객이 "스크롤이 계속 내려간다"고 말한 그 느낌이 우리 페이지에서도 똑같이 난다.
   갤러리가 클수록 보폭을 넓혀 단계 수를 12회 언저리로 묶는다(작은 갤러리는 기존 60장 그대로). */
function galleryRenderStep(total) {
  return Math.min(240, Math.max(GALLERY_RENDER_INCREMENT, Math.ceil((Number(total) || 0) / 12)));
}

function expandGalleryRenderCount() {
  const total = state.gallery.filteredList.length;
  if ((state.gallery.renderCount || 0) >= total) return;
  state.gallery.renderCount = Math.min(total, (state.gallery.renderCount || GALLERY_INITIAL_RENDER) + galleryRenderStep(total));
  renderGallery();
}

function wireGalleryScrollOnce() {
  if (state._galleryScrollWired || !els.galleryGrid) return;
  state._galleryScrollWired = true;
  els.galleryGrid.addEventListener('scroll', () => {
    const remaining = els.galleryGrid.scrollHeight - (els.galleryGrid.scrollTop + els.galleryGrid.clientHeight);
    if (remaining < 520) expandGalleryRenderCount();
  }, { passive: true });
}

function renderGalleryCounts() {
  const total = state.gallery.photos.length;
  const rated = state.gallery.ratings.size;
  const byStar = [0, 0, 0, 0, 0, 0];
  state.gallery.ratings.forEach((v) => { byStar[v] = (byStar[v] || 0) + 1; });
  const c = copy();
  if (els.galleryCount) {
    els.galleryCount.textContent = c.galleryRatedOf(rated, total);
  }
  updateStickyBar();
  if (els.gallerySelectedSummary) {
    els.gallerySelectedSummary.innerHTML = rated
      ? c.galleryDistributionHtml(byStar, rated)
      : escapeHtml(c.galleryNoRatings);
  }
  // 필터 버튼 카운트 업데이트
  els.starFilters.forEach((btn) => {
    const key = btn.dataset.starFilter;
    let count = 0;
    if (key === 'all') count = total;
    else if (key === 'rated') count = rated;
    else if (key === 'unrated') count = total - rated;
    else count = byStar[Number(key)] || 0;
    const baseLabel = btn.textContent.replace(/\s*\(\d+\)\s*$/, '');
    btn.textContent = `${baseLabel} (${count})`;
  });
}

/* ========================================================================
 * 키보드 단축키 — 갤러리 포커스 기반
 * ====================================================================== */
function wireGalleryKeyboard() {
  document.addEventListener('keydown', (ev) => {
    if (state.step !== 1) return;
    if (document.getElementById('lightbox')?.classList.contains('open')) return;
    const tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    const list = state.gallery.filteredList;
    if (!list.length) return;
    const cols = computeGalleryCols();
    if (ev.key >= '0' && ev.key <= '5') {
      const focused = list[state.gallery.focusIndex];
      if (!focused) return;
      ev.preventDefault();
      setStarFor(stripExt(focused.name), Number(ev.key));
      return;
    }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); moveGalleryFocus(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); moveGalleryFocus(-1); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); moveGalleryFocus(cols); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); moveGalleryFocus(-cols); }
    else if (ev.key === ' ') {
      ev.preventDefault();
      const focused = list[state.gallery.focusIndex];
      if (focused) openLightboxByKey(stripExt(focused.name));
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const focused = list[state.gallery.focusIndex];
      if (focused) openLightboxByKey(stripExt(focused.name));
    }
  });
}

function computeGalleryCols() {
  if (!els.galleryGrid) return 1;
  const gridWidth = els.galleryGrid.clientWidth;
  const sample = els.galleryGrid.querySelector('.gallery-cell');
  if (!sample) return 1;
  const cellWidth = sample.clientWidth || 120;
  const cs = globalThis.getComputedStyle(els.galleryGrid);
  const gap = parseFloat(cs.gap || '6') || 6;
  return Math.max(1, Math.floor((gridWidth + gap) / (cellWidth + gap)));
}

function moveGalleryFocus(delta) {
  const list = state.gallery.filteredList;
  if (!list.length) return;
  const prev = state.gallery.focusIndex < 0 ? 0 : state.gallery.focusIndex;
  const next = Math.max(0, Math.min(list.length - 1, prev + delta));
  state.gallery.focusIndex = next;
  while (state.gallery.renderCount <= next) {
    state.gallery.renderCount = Math.min(list.length, state.gallery.renderCount + galleryRenderStep(list.length));
  }
  renderGallery();
  els.galleryGrid.querySelectorAll('.gallery-cell.focused').forEach((c) => c.classList.remove('focused'));
  const target = els.galleryGrid.querySelector(`[data-gallery-idx="${next}"]`);
  if (target) {
    target.classList.add('focused');
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

/* ========================================================================
 * 마우스오버 프리뷰
 * ====================================================================== */
function wireHoverPreview() {
  if (!els.hoverPreview || !els.galleryGrid) return;
  let rafId = null;
  let lastEvent = null;
  const apply = () => {
    rafId = null;
    if (!lastEvent) return;
    const hp = els.hoverPreview;
    const pad = 16;
    const vw = globalThis.innerWidth;
    const vh = globalThis.innerHeight;
    const rect = hp.getBoundingClientRect();
    let x = lastEvent.clientX + 20;
    let y = lastEvent.clientY + 20;
    if (x + rect.width + pad > vw) x = lastEvent.clientX - rect.width - 20;
    if (y + rect.height + pad > vh) y = Math.max(pad, vh - rect.height - pad);
    if (y < pad) y = pad;
    hp.style.left = `${x}px`;
    hp.style.top = `${y}px`;
  };
  els.galleryGrid.addEventListener('mouseover', (ev) => {
    const cell = ev.target.closest('.gallery-cell');
    if (!cell) return;
    if ('ontouchstart' in globalThis) return; // 터치 환경에선 프리뷰 비활성화
    const img = cell.querySelector('img');
    if (!img) return;
    els.hpImg.src = img.dataset.full || img.src;
    els.hpCaption.textContent = cell.getAttribute('title') || '';
    els.hoverPreview.classList.add('visible');
    lastEvent = ev;
    if (rafId == null) rafId = requestAnimationFrame(apply);
  });
  els.galleryGrid.addEventListener('mousemove', (ev) => {
    if (!els.hoverPreview.classList.contains('visible')) return;
    lastEvent = ev;
    if (rafId == null) rafId = requestAnimationFrame(apply);
  });
  els.galleryGrid.addEventListener('mouseout', (ev) => {
    const to = ev.relatedTarget;
    if (to && to.closest && to.closest('.gallery-cell')) return;
    els.hoverPreview.classList.remove('visible');
    els.hpImg.src = '';
  });
  document.addEventListener('scroll', () => {
    els.hoverPreview.classList.remove('visible');
  }, { passive: true });
}

/* ========================================================================
 * 라이트박스 (크게보기)
 * ====================================================================== */
function openLightboxByKey(key) {
  const list = state.gallery.filteredList.length ? state.gallery.filteredList : state.gallery.photos;
  const idx = list.findIndex((p) => stripExt(p.name) === key);
  if (idx < 0) return;
  state.lightbox = { list, index: idx };
  renderLightbox();
  document.getElementById('lightbox')?.classList.add('open');
  els.hoverPreview?.classList.remove('visible');
}

function getLightboxImageRecord(url) {
  return state.lightboxImageCache.get(url) || null;
}

function markLightboxImageRecord(url, patch) {
  if (!url) return null;
  const current = state.lightboxImageCache.get(url) || { status: 'idle', promise: null, img: null };
  const next = { ...current, ...patch };
  state.lightboxImageCache.set(url, next);
  return next;
}

function preloadLightboxUrl(url) {
  if (!url) return Promise.reject(new Error('missing-url'));
  const existing = getLightboxImageRecord(url);
  if (existing?.status === 'loaded') return Promise.resolve(url);
  if (existing?.status === 'loading' && existing.promise) return existing.promise;

  const loader = new Image();
  loader.decoding = 'async';
  loader.referrerPolicy = 'no-referrer';

  const promise = new Promise((resolve, reject) => {
    loader.onload = async () => {
      try {
        if (typeof loader.decode === 'function') await loader.decode().catch(() => {});
      } catch {}
      markLightboxImageRecord(url, { status: 'loaded', promise: Promise.resolve(url), img: loader });
      resolve(url);
    };
    loader.onerror = () => {
      markLightboxImageRecord(url, { status: 'error', promise: null, img: null });
      reject(new Error(`image-load-failed:${url}`));
    };
  });

  markLightboxImageRecord(url, { status: 'loading', promise, img: loader });
  loader.src = url;
  return promise;
}

function primeLightboxPhoto(photo) {
  if (!photo) return Promise.reject(new Error('missing-photo'));
  const candidates = [photo.full, photo.fallback, photo.thumb].filter(Boolean);
  let chain = Promise.reject();
  candidates.forEach((url) => {
    chain = chain.catch(() => preloadLightboxUrl(url));
  });
  return chain;
}

function warmLightboxNeighbors(list, index) {
  if (!Array.isArray(list) || !list.length) return;
  [-2, -1, 1, 2].forEach((offset) => {
    const photo = list[index + offset];
    if (photo) primeLightboxPhoto(photo).catch(() => {});
  });
}

function renderLightbox() {
  const lb = state.lightbox;
  if (!lb) return;
  const p = lb.list[lb.index];
  if (!p) return;
  const img = document.getElementById('lb-img');
  if (img) {
    const primary = p.full || p.thumb || '';
    const fallback = p.fallback || p.thumb || primary;
    const thumb = p.thumb || fallback || primary;
    const primaryReady = primary ? getLightboxImageRecord(primary)?.status === 'loaded' : false;
    const fallbackReady = fallback ? getLightboxImageRecord(fallback)?.status === 'loaded' : false;
    const initialSrc = primaryReady ? primary : (fallbackReady ? fallback : (thumb || primary || fallback));
    const token = String(++state.lightboxRenderToken);
    img.dataset.renderToken = token;
    img.dataset.fullTarget = primary;
    img.dataset.fallbackTarget = fallback;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = null;
    img.src = initialSrc;

    primeLightboxPhoto(p)
      .then((resolvedUrl) => {
        if (!state.lightbox || state.lightbox.list !== lb.list || state.lightbox.index !== lb.index) return;
        if (img.dataset.renderToken !== token) return;
        if (img.src !== resolvedUrl) img.src = resolvedUrl;
      })
      .catch(() => {
        if (!state.lightbox || state.lightbox.list !== lb.list || state.lightbox.index !== lb.index) return;
        if (img.dataset.renderToken !== token) return;
        if (fallback && img.src !== fallback) img.src = fallback;
      });

    warmLightboxNeighbors(lb.list, lb.index);
  }
  const nameEl = document.getElementById('lb-name');
  if (nameEl) nameEl.textContent = `${stripExt(p.name)} · ${lb.index + 1} / ${lb.list.length}`;
  // 원본 다운로드 — 낱장(4~7MB)은 Drive 직링크로 문제없이 내려온다. 미리보기 목데이터엔 id 가 없다.
  const dlBtn = document.getElementById('lb-download');
  if (dlBtn) {
    const fid = String(p.id || '').trim();
    if (fid && !state.previewMode) {
      dlBtn.href = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fid)}`;
      dlBtn.style.display = '';
    } else {
      dlBtn.style.display = 'none';
    }
  }
  const key = stripExt(p.name);
  const star = getStarOf(key);
  document.querySelectorAll('#lb-stars .lb-star').forEach((btn) => {
    btn.classList.toggle('on', Number(btn.dataset.lbStar) <= star);
  });
  const prev = document.getElementById('lb-prev');
  const next = document.getElementById('lb-next');
  if (prev) prev.disabled = lb.index === 0;
  if (next) next.disabled = lb.index >= lb.list.length - 1;
}

function closeLightbox() {
  document.getElementById('lightbox')?.classList.remove('open');
  state.lightbox = null;
}

function lightboxStep(delta) {
  const lb = state.lightbox;
  if (!lb) return;
  const ni = lb.index + delta;
  if (ni < 0 || ni >= lb.list.length) return;
  lb.index = ni;
  renderLightbox();
}

function wireLightboxOnce() {
  if (state._lightboxWired) return;
  state._lightboxWired = true;
  document.getElementById('lb-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox')?.addEventListener('click', (ev) => { if (ev.target.id === 'lightbox') closeLightbox(); });
  document.getElementById('lb-prev')?.addEventListener('click', () => lightboxStep(-1));
  document.getElementById('lb-next')?.addEventListener('click', () => lightboxStep(1));
  document.querySelectorAll('#lb-stars .lb-star').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lb = state.lightbox; if (!lb) return;
      const p = lb.list[lb.index]; if (!p) return;
      const key = stripExt(p.name);
      const val = Number(btn.dataset.lbStar);
      const curr = getStarOf(key);
      setStarFor(key, curr === val ? 0 : val);
      renderLightbox();
    });
  });
  document.addEventListener('keydown', (ev) => {
    if (!document.getElementById('lightbox')?.classList.contains('open')) return;
    if (ev.key === 'Escape') closeLightbox();
    else if (ev.key === 'ArrowLeft') lightboxStep(-1);
    else if (ev.key === 'ArrowRight') lightboxStep(1);
    else if (ev.key >= '0' && ev.key <= '5') {
      ev.preventDefault();
      const lb = state.lightbox; if (!lb) return;
      const p = lb.list[lb.index]; if (!p) return;
      setStarFor(stripExt(p.name), Number(ev.key));
      renderLightbox();
    }
  });
}

function stripExt(name) {
  return String(name || '').replace(/\.[a-zA-Z0-9]{2,5}$/, '');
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
  if (!rows.length) { alert(c.starredListEmpty); return; }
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

function downloadAllPhotos() {
  { const d=document.querySelector('#zipDownloadPanel details'); if (d) d.open = true; }
  if (state.previewMode) {
    alert(copy().downloadPreviewAlert);
    return;
  }
  // 분할 압축본이 연결돼 있으면 그쪽이 정답 — Drive 폴더 일괄 다운로드는 2GB대에서 깨진다.
  if (state.session?.zips?.length) {
    const panel = document.getElementById('zipDownloadPanel');
    if (panel) { panel.style.display = ''; panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    return;
  }
  const driveLink = state.session?.driveLink || '';
  if (!driveLink) { alert(copy().downloadNoLink); return; }
  // 압축본이 아직 없는 대용량 세션 — 이윤경(260810) 건처럼 Drive 쪽 압축이 실패할 수 있음을 미리 알린다
  const large = state.gallery.photos.length > 300;
  if (!confirm(copy().downloadConfirm + (large ? '\n\n' + copy().downloadLargeWarn : ''))) return;
  globalThis.open(driveLink, '_blank', 'noopener');
}

/* 분할 압축본 목록 — 갤러리 툴바 패널과 마감(done) 화면이 같은 마크업을 쓴다.
   각 zip 은 독립적으로 열리는 파일이라(볼륨 분할 아님) 순서 상관없이 받아도 된다. */
function buildZipListHtml(zips) {
  const c = copy();
  const rows = zips.map((z) => `
    <a href="${escapeHtml(z.download)}" target="_blank" rel="noopener"
       style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border:1px solid #e2ddd4;border-radius:9px;background:#fff;text-decoration:none;color:#2d2a26;font-size:13px;">
      <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">📦 ${escapeHtml(z.name)}</span>
      <span style="flex:none;color:#8a8375;">${escapeHtml(z.size)} ⬇</span>
    </a>`).join('');
  /* 접이식(2026-08-25 레이아웃 정리) — 펼친 목록이 갤러리 위 공간을 크게 차지했다.
     기본은 접힘, 제목 클릭으로 펼친다. '전체 다운로드' 버튼도 이 패널로 스크롤한다. */
  return `
    <details class="zip-panel-details">
      <summary style="font-weight:700;cursor:pointer;list-style:revert;">${escapeHtml(c.zipListTitle(zips.length))}</summary>
      <div style="display:grid;gap:6px;margin-top:8px;">${rows}</div>
      <div style="margin-top:8px;font-size:12px;color:#8a8375;">${escapeHtml(c.zipListNote)}</div>
    </details>`;
}

function renderZipDownloadPanel() {
  const panel = document.getElementById('zipDownloadPanel');
  if (!panel) return;
  const zips = state.session?.zips || [];
  if (!zips.length) { panel.style.display = 'none'; panel.innerHTML = ''; return; }
  panel.innerHTML = buildZipListHtml(zips);
  panel.style.display = '';
  const btn = els.gallerySelectDownloadAllBtn;
  if (btn) btn.textContent = copy().zipListBtn(zips.length);
}

/* ========================================================================
 * 보정 사진 목록 (Step 2)
 * ====================================================================== */
function addPhotoRow() {
  const bonusIndex = state.photos.findIndex((photo) => photo.isBonus);
  const regularIndex = state.photos.filter((photo) => !photo.isBonus).length;
  // 수동 추가 = source='manual' (기본 장수 초과 시 유료)
  const newPhoto = { num: '', note: '', persons: 1, printType: getDefaultPrintTypeForRegularIndex(regularIndex), isBonus: false, source: 'manual' };
  if (bonusIndex >= 0) state.photos.splice(bonusIndex, 0, newPhoto);
  else state.photos.push(newPhoto);
  renderPhotos();
  updatePhotoCounter();
  updateReview();
}

/* ===== 출력용 사진 픽커 (2026-08-09) =====
 * 고객 문의: "별점을 주면 전부 보정으로 분류되고, 별점 없는 사진은 출력 단계에서
 * 읽지를 못 한다." — 둘 다 사실이었다. 별점은 보정 선택 전용이고, 출력 단계는 번호
 * 자유입력뿐이라 갤러리를 다시 볼 방법이 없었다. 여기서 갤러리를 픽커로 다시 연다.
 * 별점 조작은 픽커에서 막는다 — 여기서 별을 바꾸면 보정 리스트가 바뀌어 버린다. */
let printPickerTarget = -1;
let printPickerFilter = 'all';   // 'all' | 'starred' — 열 때마다 리셋
let printPickerMode = 'print';   // 'print'(출력행 1개 채움·닫힘) | 'retouch'(보정 담기 토글·유지)

function openPickerShared() {
  const overlay = document.getElementById('printPicker');
  if (!overlay) return false;
  const search = document.getElementById('printPickerSearch');
  if (search) search.value = '';
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  // 갤러리가 아직 안 불렸으면(직접 링크 진입 등) 지금 불러온다
  if (!state.gallery.loaded && !state.gallery.loading) {
    try { loadGallery(); } catch (e) {}
  }
  renderPrintPicker();
  return true;
}

function openPrintPicker(index) {
  printPickerMode = 'print';
  printPickerTarget = Number(index);
  printPickerFilter = 'all';
  openPickerShared();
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
    return `<div class="survey-row" data-axis="${k}"><div class="survey-row-head"><span class="survey-row-label">${escapeHtml(a.label)}</span><span class="survey-row-pick">${v === 3 ? escapeHtml(c.surveyStd) : v}</span></div>`
      + `<div class="survey-scale">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="survey-btn${n === 3 ? ' std' : ''}" data-axis="${k}" data-val="${n}" aria-pressed="${n === v}">${n}</button>`).join('')}</div>`
      + `<div class="survey-ends"><span>1 · ${escapeHtml(a.lo)}</span><span>5 · ${escapeHtml(a.hi)}</span></div></div>`;
  }).join('');
  document.getElementById('surveyKeep').innerHTML = SURVEY_KEEP.map((k) => `<button type="button" class="survey-chip" data-keep="${k}" aria-pressed="${sv.keep.includes(k)}">${escapeHtml(c.surveyKeep[k] || k)}</button>`).join('');
  const note = document.getElementById('surveyNote');
  if (note) { note.placeholder = c.surveyNotePlaceholder; if (note.value.trim() !== sv.note) note.value = sv.note; }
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
  return { root: document.getElementById('markEditor'), img: document.getElementById('markImg'), layer: document.getElementById('markLayer'),
    list: document.getElementById('markList'), title: document.getElementById('markTitle'), hint: document.getElementById('markHint'),
    done: document.getElementById('markDone'), clear: document.getElementById('markClearAll'), close: document.getElementById('markClose'), canvas: document.getElementById('markCanvas') };
}
function openMarkEditor(photoIndex) {
  const photo = state.photos[photoIndex];
  const key = stripExt(photo?.num || '');
  const p = key ? state.gallery.byKey.get(key) : null;
  if (!p) { setBanner(copy().markNeedPhoto, 'error'); return; }
  const E = markEls();
  if (!E.root) return;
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
  E.root.classList.add('open');
  E.root.setAttribute('aria-hidden', 'false');
  fitMarkImage();
}
/* 사진은 스테이지 안에 다 보여야 한다 — 잘리면 잘린 부분엔 표시를 못 한다. 스테이지 실제 높이에 맞춘다(패널이 뷰포트로 눌리면 68vh 보다 작다). */
function fitMarkImage() {
  const E = markEls();
  if (!E.root || !E.root.classList.contains('open')) return;
  requestAnimationFrame(() => {
    const stage = document.getElementById('markStage');
    if (stage && E.img) E.img.style.maxHeight = Math.max(160, stage.clientHeight - 8) + 'px';
  });
}
function closeMarkEditor() {
  const E = markEls();
  if (!E.root) return;
  E.root.classList.remove('open');
  E.root.setAttribute('aria-hidden', 'true');
  const i = markEdit.index;
  markEdit = { index: -1, active: -1, drag: null };
  if (i >= 0) { renderPhotos(); updatePhotoCounter(); updateReview(); }
}
function currentMarks() { const ph = state.photos[markEdit.index]; return ph ? (ph.marks = normalizeMarks(ph.marks)) : []; }
function renderMarks() {
  const E = markEls();
  const marks = currentMarks();
  const c = copy();
  E.layer.innerHTML = marks.map((m, i) => `<div class="mark-circle${i === markEdit.active ? ' active' : ''}" data-mark-i="${i}" style="left:${m.x}%;top:${m.y}%;width:${m.r * 2}%;"><span class="mark-no">${MARK_NUMS[i] || (i + 1)}</span></div>`).join('');
  E.list.innerHTML = marks.length
    ? marks.map((m, i) => `<div class="mark-item${i === markEdit.active ? ' active' : ''}" data-mark-item="${i}"><span class="mark-idx">${MARK_NUMS[i] || (i + 1)}</span><input data-mark-text="${i}" value="${escapeHtml(m.t)}" maxlength="120" placeholder="${escapeHtml(c.markTextPlaceholder)}"><button type="button" class="mark-del" data-mark-del="${i}" aria-label="${escapeHtml(c.markDelete)}" title="${escapeHtml(c.markDelete)}">✕</button></div>`).join('')
    : `<div class="mark-empty">${escapeHtml(c.markEmpty)}</div>`;
  E.list.querySelectorAll('[data-mark-text]').forEach((input) => {
    input.addEventListener('input', () => { const m = currentMarks()[Number(input.dataset.markText)]; if (m) m.t = input.value.slice(0, 120); });
    input.addEventListener('focus', () => { markEdit.active = Number(input.dataset.markText); E.layer.querySelectorAll('.mark-circle').forEach((el) => el.classList.toggle('active', Number(el.dataset.markI) === markEdit.active)); E.list.querySelectorAll('.mark-item').forEach((el) => el.classList.toggle('active', Number(el.dataset.markItem) === markEdit.active)); });
  });
  E.list.querySelectorAll('[data-mark-del]').forEach((btn) => btn.addEventListener('click', () => { currentMarks().splice(Number(btn.dataset.markDel), 1); markEdit.active = -1; renderMarks(); }));
}
function markPointPct(ev) {
  const r = markEls().layer.getBoundingClientRect();
  return { x: Math.min(100, Math.max(0, ((ev.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((ev.clientY - r.top) / r.height) * 100)), w: r.width, h: r.height };
}
function wireMarkEditor() {
  const E = markEls();
  if (!E.root) return;
  E.close.addEventListener('click', closeMarkEditor);
  window.addEventListener('resize', fitMarkImage);
  E.img.addEventListener('load', fitMarkImage);
  E.done.addEventListener('click', closeMarkEditor);
  E.clear.addEventListener('click', () => { const ph = state.photos[markEdit.index]; if (ph) ph.marks = []; markEdit.active = -1; renderMarks(); });
  E.root.addEventListener('click', (ev) => { if (ev.target === E.root) closeMarkEditor(); });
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

function openAssignPicker(photoIndex) {
  printPickerMode = 'assign';
  printPickerTarget = Number(photoIndex);
  const starred = state.gallery.photos.some((p) => getStarOf(stripExt(p.name)) > 0)
    || state.gallery.ratings.size > 0;
  printPickerFilter = starred ? 'starred' : 'all';
  openPickerShared();
}

function openRetouchPicker() {
  printPickerMode = 'retouch';
  printPickerTarget = -1;
  const starred = state.gallery.photos.some((p) => getStarOf(stripExt(p.name)) > 0)
    || state.gallery.ratings.size > 0;
  printPickerFilter = starred ? 'starred' : 'all';
  openPickerShared();
}

function closePrintPicker() {
  const overlay = document.getElementById('printPicker');
  if (overlay) { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', 'true'); }
  const wasRetouch = printPickerMode === 'retouch';
  printPickerTarget = -1;
  printPickerMode = 'print';
  if (wasRetouch) {   // 보정 담기 결과를 목록·요약·진행 가드에 반영
    renderPhotos();
    updateReview();
    updateSubmitState();
  }
}

function renderPrintPicker() {
  const grid = document.getElementById('printPickerGrid');
  if (!grid) return;
  const c = copy();
  if (!state.gallery.loaded) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">${escapeHtml(c.galleryLoadingHint)}</div>`;
    // 로드가 끝나면 자동 갱신 — loadGallery 완료 콜백을 건드리지 않고 폴링(픽커가 열려 있는 동안만)
    setTimeout(() => {
      const ov = document.getElementById('printPicker');
      if (ov && ov.classList.contains('open')) renderPrintPicker();
    }, 700);
    return;
  }
  /* 첫 배치(loaded) 이후에도 전체 로드가 끝날 때까지 배치가 계속 붙는다.
     ⚠ 진행 중에 그리드를 재렌더하면 안 된다 — grid.innerHTML 재생성마다 로딩 중이던
     Drive 썸네일이 abort 되어 부분 디코드 상태(여러 사진 가로줄 찢김)로 화면에 남는다
     (2026-08-25 강예슬, 1차 수정 후에도 배치 재렌더 경로로 재발).
     진행 중엔 **그리드 밖 텍스트만**(필터 칩 카운트·하단 안내) 갱신하고,
     전체 로드가 끝난 시점에 **한 번만** 재렌더한다 — 그때는 이미지가 캐시에 있어 안 끊긴다. */
  if (!state.gallery.fullLoaded && !renderPrintPicker._waitingFull) {
    renderPrintPicker._waitingFull = true;
    const tick = () => {
      const ov = document.getElementById('printPicker');
      if (!ov || !ov.classList.contains('open')) { renderPrintPicker._waitingFull = false; return; }
      if (state.gallery.fullLoaded) {
        renderPrintPicker._waitingFull = false;
        renderPrintPicker();   // 최종 1회 — 전체 사진·별점 반영
        return;
      }
      // 그리드는 두고 카운트 칩만 최신화
      const starredNow = state.gallery.photos.reduce((n2, p) => n2 + (getStarOf(stripExt(p.name)) > 0 ? 1 : 0), 0);
      const starBtn = document.querySelector('#printPickerChips [data-pp-filter="starred"]');
      if (starBtn) starBtn.textContent = copy().printPickerFilterStarred(starredNow);
      setTimeout(tick, 900);
    };
    setTimeout(tick, 900);
  }
  const term = String(document.getElementById('printPickerSearch')?.value || '').toLowerCase().trim();
  let list = state.gallery.photos;
  if (term) list = list.filter((p) => String(p.name || '').toLowerCase().includes(term));
  if (printPickerFilter === 'starred') list = list.filter((p) => getStarOf(stripExt(p.name)) > 0);
  else if (/^[1-5]$/.test(printPickerFilter)) list = list.filter((p) => getStarOf(stripExt(p.name)) === Number(printPickerFilter));
  /* 별점(1차 셀렉) 사진 우선 정렬 — 점수 높은 순, 같은 점수면 원래 순서. 찜해 둔 사진을
     맨 위에서 바로 보고 고르라는 취지(사장님 확정 2026-08-09). 별점 없는 사진도 뒤에 그대로. */
  list = list.map((p, i) => ({ p, i, star: getStarOf(stripExt(p.name)) }))
    .sort((a, b) => (b.star - a.star) || (a.i - b.i))
    .map((x) => x.p);
  const starBuckets = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  state.gallery.photos.forEach((p) => { const st = getStarOf(stripExt(p.name)); if (st >= 1 && st <= 5) starBuckets[st] += 1; });
  const starredCount = starBuckets[1] + starBuckets[2] + starBuckets[3] + starBuckets[4] + starBuckets[5];
  const chips = document.getElementById('printPickerChips');
  if (chips) {
    chips.innerHTML = [
      `<button type="button" class="star-filter${printPickerFilter === 'all' ? ' active' : ''}" data-pp-filter="all">${escapeHtml(c.printPickerFilterAll)}</button>`,
      `<button type="button" class="star-filter${printPickerFilter === 'starred' ? ' active' : ''}" data-pp-filter="starred">${escapeHtml(c.printPickerFilterStarred(starredCount))}</button>`,
      /* 점수별 필터(2026-08-25 요청) — 그 점수가 실제로 있는 것만 노출, 라벨은 갤러리 starBadge 재사용 */
      ...[5, 4, 3, 2, 1].filter((n2) => starBuckets[n2] > 0).map((n2) =>
        `<button type="button" class="star-filter${printPickerFilter === String(n2) ? ' active' : ''}" data-pp-filter="${n2}">${escapeHtml(c.starBadge(n2))} (${starBuckets[n2]})</button>`)
    ].join('');
    chips.querySelectorAll('[data-pp-filter]').forEach((b) => {
      b.addEventListener('click', () => { printPickerFilter = b.dataset.ppFilter; renderPrintPicker(); });
    });
  }
  // 모드별 헤더 — 보정 모드는 담긴 장수를 제목에 실시간 표시
  const retouchMode = printPickerMode === 'retouch';
  const titleEl = document.getElementById('printPickerTitleText');
  const hintEl = document.getElementById('printPickerHintText');
  const pickedCount = state.photos.filter((p) => !p.isBonus).length;
  if (titleEl) titleEl.textContent = retouchMode ? c.retouchPickerTitle(pickedCount) : printPickerMode === 'assign' ? c.assignPickerTitle : c.printPickerTitle;
  if (hintEl) hintEl.textContent = retouchMode ? c.retouchPickerHint : c.printPickerHint;
  const current = printNumKey(state.prints[printPickerTarget]?.photoNum);
  // 픽커는 전량 렌더하지 않고 상위 N + 더보기 (갤러리와 같은 예산 감각, 검색이 주 탐색 수단)
  const visible = list.slice(0, 120);
  grid.innerHTML = visible.map((p) => {
    const key = stripExt(p.name);
    const star = getStarOf(key);
    const marked = retouchMode ? isPhotoInRetouch(key) : (current && printNumKey(key) === current);
    return `<div class="gallery-cell${star > 0 ? ' has-star' : ''}${marked ? ' is-current' : ''}" title="${escapeHtml(p.name)}">
        <img src="${escapeHtml(p.thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        ${star > 0 ? `<div class="cell-star-badge">${escapeHtml(c.starBadge(star))}</div>` : ''}
        ${retouchMode && marked ? `<div class="picker-picked-badge">✓ ${escapeHtml(c.retouchPickedBadge)}</div>` : ''}
        <div class="gallery-name">${escapeHtml(p.name)}</div>
        <button type="button" class="print-picker-cell-pick" data-pick-key="${escapeHtml(key)}" aria-label="${escapeHtml(p.name)}"></button>
        <button type="button" class="gallery-zoom picker-zoom" data-zoom-key="${escapeHtml(key)}" aria-label="${escapeHtml(c.galleryZoomAria)}" title="${escapeHtml(c.galleryZoomTitle)}">${escapeHtml(c.galleryZoom)}</button>
      </div>`;
  }).join('') + (list.length > visible.length
    ? `<div class="empty-state" style="grid-column:1/-1;">${escapeHtml(c.printPickerMore(list.length - visible.length))}</div>`
    : (visible.length ? '' : `<div class="empty-state" style="grid-column:1/-1;">${escapeHtml(c.galleryNoPhotos)}</div>`));
  /* 확대(크게 보기) — 본문 갤러리와 같은 라이트박스를 연다. 라이트박스는 픽커보다
     DOM 뒤라 위에 뜨고, 닫으면 픽커가 그대로 남는다(2026-08-25 요청). */
  grid.querySelectorAll('.picker-zoom').forEach((btn) => {
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openLightboxByKey(btn.dataset.zoomKey); });
  });
  grid.querySelectorAll('[data-pick-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.pickKey || '';
      if (printPickerMode === 'retouch') {
        /* 토글 시 **전체 재렌더 금지** — renderPrintPicker() 를 부르면 grid.innerHTML 이
           통째로 재생성되어 로딩 중이던 Drive 썸네일 120장이 클릭마다 끊기고 재요청된다.
           그 결과 여러 사진의 가로줄이 섞인 찢김이 화면에 남았다(2026-08-25 강예슬 실화면).
           해당 셀의 표시와 제목 카운트만 갱신한다. */
        togglePhotoInRetouch(key);
        const cell = btn.closest('.gallery-cell');
        const marked = isPhotoInRetouch(key);
        if (cell) {
          cell.classList.toggle('is-current', marked);
          let badge = cell.querySelector('.picker-picked-badge');
          if (marked && !badge) {
            badge = document.createElement('div');
            badge.className = 'picker-picked-badge';
            badge.textContent = `✓ ${c.retouchPickedBadge}`;
            cell.appendChild(badge);
          } else if (!marked && badge) {
            badge.remove();
          }
        }
        const titleNow = document.getElementById('printPickerTitleText');
        if (titleNow) titleNow.textContent = c.retouchPickerTitle(state.photos.filter((ph) => !ph.isBonus).length);
        return;
      }
      if (printPickerMode === 'assign') {
        const ph = state.photos[printPickerTarget];
        if (ph) ph.num = key;
        closePrintPicker();
        renderPhotos();
        updateReview();
        updateSubmitState();
        return;
      }
      if (printPickerTarget >= 0 && state.prints[printPickerTarget]) {
        state.prints[printPickerTarget].photoNum = key;
      }
      closePrintPicker();
      renderPrints();   // 단가(보정본/원본) 재판정 포함
      updateReview();
    });
  });
}

function thumbHtmlForNum(num) {
  const key = stripExt(num);
  const c = copy();
  if (!key) return `<div class="entry-thumb placeholder">${escapeHtml(c.thumbEmpty)}</div>`;
  const p = state.gallery.byKey.get(key);
  if (!p) return `<div class="entry-thumb placeholder">${c.thumbNotFoundHtml(escapeHtml(key))}</div>`;
  return `<div class="entry-thumb" data-zoom-entry="${escapeHtml(key)}">
    <img src="${escapeHtml(p.full || p.thumb)}" data-full="${escapeHtml(p.full || p.thumb)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
    <button type="button" class="entry-thumb-zoom" data-zoom-entry="${escapeHtml(key)}" aria-label="${escapeHtml(c.thumbZoomAria)}" title="${escapeHtml(c.thumbZoomAria)}">${escapeHtml(c.thumbZoom)}</button>
  </div>`;
}

// 가장자리 마감(풀프레임/테두리) 토글 + 용지 비율 프리뷰. 인화앱 주문모드가 이 값대로 자동 셋팅한다.
/* 견적형 행 — 가장자리 마감 대신 '희망 사이즈·액자 여부' 자유입력을 띄운다.
   이 값이 랩 견적을 받을 때 쓰는 유일한 정보라, 비어 있으면 제출을 막는다(canSubmit). */
function printQuoteNoteHtml(index, print) {
  const c = copy();
  const v = String(print.note || '');
  return `
    <div class="field-full quote-field">
      <label for="quoteNote${index}">${escapeHtml(c.quoteNoteLabel)}</label>
      <textarea id="quoteNote${index}" data-quote-note="${index}" rows="2"
        placeholder="${escapeHtml(c.quoteNotePlaceholder)}">${escapeHtml(v)}</textarea>
      <div class="finish-help">${escapeHtml(c.quoteNoteHelp)}</div>
    </div>`;
}

function printFinishHtml(index, print) {
  // 견적형은 규격이 정해지지 않아 마감 선택이 의미가 없다 — 대신 희망 사이즈를 받는다.
  if (isQuotePrintId(print.printId)) return printQuoteNoteHtml(index, print);
  /* 액자 행은 가장자리 마감을 고르지 않는다 — 마운트가 인화 가장자리를 덮는 물건이라
     full/border 선택이 결과에 아무 영향이 없다. 선택지를 주면 고객이 오해한다. */
  if (/^frame_/.test(normalizePrintTypeId(print.printId))) return '';
  const finish = print.finish === 'border' ? 'border' : 'full';
  const asp = printAspect(print.printId);
  // 저장된 값에 _r/_e 접미어가 붙어 있을 수 있어 등급 조회 전에 정규화한다.
  const tierId = normalizePrintTypeId(print.printId);
  const tier = getPrintTier(tierId);
  const tierClass = tier === 'signature' || tier === 'fineart' ? ` is-${tier}` : '';
  const tierCopy = getPrintTierCopy(tierId, state.lang);
  const key = stripExt(print.photoNum || '');
  const g = key ? state.gallery.byKey.get(key) : null;
  const src = g ? (g.thumb || g.full) : '';
  const inner = src
    ? `<img src="${escapeHtml(src)}" referrerpolicy="no-referrer" alt="" loading="lazy" decoding="async">`
    : `<span class="finish-preview-empty">${escapeHtml(copy().finishPreviewEmpty)}</span>`;
  const c = copy();
  return `
    <div class="field-full finish-field">
      <label>${escapeHtml(c.finishLabel)}</label>
      <div class="finish-toggle" role="group" aria-label="${escapeHtml(c.finishGroupAria)}">
        <button type="button" class="finish-opt${finish === 'full' ? ' active' : ''}" data-finish-idx="${index}" data-finish="full">${escapeHtml(c.finishFull)}</button>
        <button type="button" class="finish-opt${finish === 'border' ? ' active' : ''}" data-finish-idx="${index}" data-finish="border">${escapeHtml(c.finishBorder)}</button>
      </div>
      <div class="finish-preview finish-${finish}">
        <div class="finish-paper${tierClass}" style="aspect-ratio:${asp.toFixed(4)}">${inner}</div>
      </div>
      <div class="finish-help">${escapeHtml(finish === 'border' ? c.finishHelpBorder : c.finishHelpFull)}</div>
      ${tierCopy?.texture ? `<div class="finish-help">${tierCopy.texture}</div>` : ''}
    </div>`;
}

function renderPhotocardBox() {
  if (!els.photocardBox) return;
  if (!hasIncludedPhotocard()) {
    els.photocardBox.classList.add('hidden');
    els.photocardBox.innerHTML = '';
    return;
  }
  const mode = PHOTOCARD_MODES.includes(state.photocard.mode)
    ? state.photocard.mode
    : 'retouched';
  const c = copy();
  const countText = c.pcCount(Math.max(1, getIncludedPhotocardCount()));
  const modeCards = PHOTOCARD_MODES.map((value) => `
      <label class="radio-card photocard-mode-card${mode === value ? ' active' : ''}">
        <input type="radio" name="photocardMode" value="${value}"${mode === value ? ' checked' : ''}>
        <span><b>${escapeHtml(photocardModeLabel(value))}</b><small>${escapeHtml(photocardModeHelp(value))}</small></span>
      </label>
    `).join('');

  els.photocardBox.classList.remove('hidden');
  els.photocardBox.innerHTML = `
    <div class="detail-title">${escapeHtml(c.pcTitle)}</div>
    <div class="guide-copy">${escapeHtml(c.pcCopy(countText))}</div>
    <div class="photocard-mode-grid">${modeCards}</div>
    <div class="entry-grid photocard-fields">
      <div class="field field-photo">
        <label>${escapeHtml(c.pcFront)}</label>
        <input data-photocard-side="frontNum" value="${escapeHtml(state.photocard.frontNum || '')}" placeholder="${escapeHtml(c.entryPhotoNumPlaceholder)}">
        ${thumbHtmlForNum(state.photocard.frontNum || '')}
      </div>
      <div class="field field-photo">
        <label>${escapeHtml(c.pcBack)}</label>
        <input data-photocard-side="backNum" value="${escapeHtml(state.photocard.backNum || '')}" placeholder="${escapeHtml(c.printPhotoNumPlaceholder)}">
        ${thumbHtmlForNum(state.photocard.backNum || '')}
      </div>
      <div class="field-full">
        <label>${escapeHtml(c.pcNote)}</label>
        <textarea data-photocard-note placeholder="${escapeHtml(c.pcNotePlaceholder)}">${escapeHtml(state.photocard.note || '')}</textarea>
      </div>
    </div>
  `;

  els.photocardBox.querySelectorAll('input[name="photocardMode"]').forEach((input) => {
    input.addEventListener('change', () => {
      state.photocard.mode = input.value;
      renderPhotocardBox();
      updateReview();
    });
  });
  els.photocardBox.querySelectorAll('[data-photocard-side]').forEach((input) => {
    input.addEventListener('input', () => {
      state.photocard[input.dataset.photocardSide] = input.value;
      const row = input.closest('.field');
      if (row) {
        const thumb = row.querySelector('.entry-thumb, .entry-thumb.placeholder');
        if (thumb) {
          const wrap = document.createElement('div');
          wrap.innerHTML = thumbHtmlForNum(input.value);
          thumb.replaceWith(wrap.firstElementChild);
        }
      }
      wirePhotocardZoom();
      updateReview();
    });
  });
  els.photocardBox.querySelector('[data-photocard-note]')?.addEventListener('input', (event) => {
    state.photocard.note = event.target.value;
    updateReview();
  });
  wirePhotocardZoom();
}

function wirePhotocardZoom() {
  if (!els.photocardBox) return;
  els.photocardBox.querySelectorAll('[data-zoom-entry]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openLightboxByKey(btn.dataset.zoomEntry);
    });
  });
  els.photocardBox.querySelectorAll('.entry-thumb[data-zoom-entry]').forEach((thumb) => {
    thumb.addEventListener('click', () => openLightboxByKey(thumb.dataset.zoomEntry));
  });
}

/* 인원 선택 — 프로필 세션에서만 뜬다. 한 컷에 몇 명이 나오는지는 고객만 아는 정보이고,
   프로필은 1인 기준 가격이라 인원수만큼 보정 슬롯을 쓴다(사장님 확정 2026-09-23).
   기본값 1 — 대다수 프로필 컷이 1인이라 고객이 아무것도 안 만져도 종전과 같게 동작한다. */
function personPickerHtml(photo, index) {
  if (!showPersonsPicker()) return '';
  const c = copy();
  const current = normalizePersons(photo.persons);
  const companion = companionFee() > 0;
  const opts = (companion ? [1, 2, 3, 4, 5, 6] : [1, 2, 3]).map((n) => `
    <button type="button" class="person-opt${current === n ? ' on' : ''}" data-photo-persons="${index}" data-persons="${n}">
      ${escapeHtml(companion ? c.personOptExact(n) : c.personOpt(n))}
    </button>`).join('');
  const hint = companion ? c.personHintCompanion(companionFee()) : c.personHint;
  return `
    <div class="field field-full field-persons">
      <label>${escapeHtml(c.personLabel)} <small style="color:#8e6235;">${escapeHtml(hint)}</small></label>
      <div class="person-picker">${opts}</div>
    </div>`;
}

function renderPhotos() {
  const c = copy();
  const retouchIntro = `<div class="included-print-callout"><strong>${escapeHtml(c.retouchIntroTitle)}</strong><span>${escapeHtml(c[npKey('retouchIntroCopy')])}</span></div>`;
  if (!state.photos.length) {
    els.photoList.innerHTML = `${retouchIntro}<div class="empty-state">${escapeHtml(c.retouchEmpty)}</div>`;
    return;
  }
  const retouchPrice = Number(state.session?.retouchPrice || 0);
  els.photoList.innerHTML = retouchIntro + state.photos.map((photo, index) => {
    const paidSlots = photoPaidSlots(photo, index);
    const source = photo.source || (photo.isBonus ? 'bonus' : 'manual');
    // 다인 컷은 한 장에 여러 슬롯이 유료일 수 있다 — 금액을 그대로 곱해 보여준다
    const photoExtra = money2(paidSlots * retouchPrice + photoCompanions(photo) * companionFee());
    const extra = photoExtra > 0 ? `<span class="extra-badge">+€${photoExtra}</span>` : '';
    const bonus = photo.isService
      ? `<span class="service-badge">${escapeHtml(c.badgeService)}</span>`
      : photo.isBonus
        ? `<span class="bonus-badge">${escapeHtml(c.badgeBonus)}</span>`
        : source === 'gallery'
          ? `<span class="gallery-badge">${escapeHtml(c.badgeGallery)}</span>`
          : `<span class="manual-badge">${escapeHtml(c.badgeManual)}</span>`;
    const key = stripExt(photo.num);
    const star = key ? getStarOf(key) : 0;
    const starChip = star ? `<span class="entry-star-chip">${escapeHtml(c.starBadge(star))}</span>` : '';
    return `
      <div class="entry-card${photo.isService ? ' service' : photo.isBonus ? ' bonus' : ''}">
        <div class="entry-head">
          <div class="entry-label">#${index + 1} ${starChip} ${bonus} ${extra}</div>
          ${photo.isBonus ? '' : `<button type="button" class="remove-btn" data-remove-photo="${index}">${escapeHtml(c.entryRemove)}</button>`}
        </div>
        <div class="entry-grid">
          <div class="field field-photo field-full">
            <label>${escapeHtml(c.entryPhotoNum)}</label>
            <input data-photo-num="${index}" value="${escapeHtml(photo.num || '')}" placeholder="${escapeHtml(c.entryPhotoNumPlaceholder)}">
            ${thumbHtmlForNum(photo.num || '')}
          </div>
          ${personPickerHtml(photo, index)}
          <div class="field-full">
            <label>${escapeHtml(c.entryNoteLabel)} <small style="color:#8e6235;">${escapeHtml(c.entryNoteHint)}</small></label>
            <textarea data-photo-note="${index}" placeholder="${escapeHtml(retouchNotePlaceholder())}">${escapeHtml(photo.note || '')}</textarea>
            <div class="entry-mark-row">
              <button type="button" class="entry-mark-btn" data-mark-photo="${index}">◎ ${escapeHtml((photo.marks || []).length ? c.markBtnCount((photo.marks || []).length) : c.markBtn)}</button>
              ${(photo.marks || []).length ? `<span class="entry-mark-summary">${escapeHtml(markSummaryText(photo))}</span>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  els.photoList.querySelectorAll('[data-photo-num]').forEach((input) => {
    /* 빈 입력란을 클릭하면 찜 픽커가 떠서 썸네일로 고른다. 값이 이미 있으면 그냥 편집
       (수기 입력을 막지 않는다 — 픽커는 빈 칸의 진입로일 뿐). */
    input.addEventListener('click', () => {
      if (!String(input.value || '').trim()) openAssignPicker(Number(input.dataset.photoNum));
    });
    input.addEventListener('input', () => {
      state.photos[Number(input.dataset.photoNum)].num = input.value;
      // 썸네일만 갱신하기 위해 해당 row만 교체
      const row = input.closest('.field');
      if (row) {
        const thumb = row.querySelector('.entry-thumb, .entry-thumb.placeholder');
        if (thumb) {
          const wrap = document.createElement('div');
          wrap.innerHTML = thumbHtmlForNum(input.value);
          thumb.replaceWith(wrap.firstElementChild);
        }
      }
      updatePhotoCounter();
      if (state.prints.length) renderPrints(); // 보정본/원본 단가 판정이 바뀔 수 있음
      updateReview();
    });
  });
  els.photoList.querySelectorAll('[data-mark-photo]').forEach((button) => {
    button.addEventListener('click', () => openMarkEditor(Number(button.dataset.markPhoto)));
  });
  els.photoList.querySelectorAll('[data-photo-persons]').forEach((button) => {
    button.addEventListener('click', () => {
      const i = Number(button.dataset.photoPersons);
      state.photos[i].persons = normalizePersons(button.dataset.persons);
      renderPhotos();          // 유료 배지가 뒤 항목까지 밀릴 수 있어 목록 전체를 다시 그린다
      updatePhotoCounter();
      updateReview();
    });
  });
  els.photoList.querySelectorAll('[data-photo-note]').forEach((input) => {
    input.addEventListener('input', () => {
      state.photos[Number(input.dataset.photoNote)].note = input.value;
      syncRetouchScopeHint(input);
      updatePhotoCounter();
      updateReview();
    });
    syncRetouchScopeHint(input); // 복원 시 기존 요청에도 즉시 표시
  });
  els.photoList.querySelectorAll('[data-remove-photo]').forEach((button) => {
    button.addEventListener('click', () => {
      const i = Number(button.dataset.removePhoto);
      /* 별점은 유지한다 — 별점은 1차 셀렉(찜)이고 보정은 그중 일부다. 예전엔 여기서 별점까지
         지워서, "13장 찜 → 보정 3장만" 으로 정리하는 순간 찜 목록이 파괴됐다(고객 신고 사례).
         남은 별점은 출력 픽커에서 우선 표시되어 인화 선택의 기준이 된다. */
      state.photos.splice(i, 1);
      renderPhotos();
      updatePhotoCounter();
      if (state.prints.length) renderPrints();
      updateReview();
    });
  });
  // 엔트리 썸네일 확대
  els.photoList.querySelectorAll('[data-zoom-entry]').forEach((btn) => {
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openLightboxByKey(btn.dataset.zoomEntry); });
  });
  els.photoList.querySelectorAll('.entry-thumb[data-zoom-entry]').forEach((thumb) => {
    thumb.addEventListener('click', () => openLightboxByKey(thumb.dataset.zoomEntry));
  });
}

function updatePhotoCounter() {
  const selected = state.photos.length;
  const base = Number(state.session?.baseRetouchCount || 0);
  const extra = getRetouchExtraCount();
  const retouchPrice = Number(state.session?.retouchPrice || 0);
  const galleryCount = state.photos.filter((p) => p.source === 'gallery' && !p.isBonus).length;
  const manualCount = state.photos.filter((p) => (p.source || 'manual') === 'manual' && !p.isBonus).length;
  const bonusCount = state.photos.filter((p) => p.isBonus && !p.isService).length;
  const serviceCount = state.photos.filter((p) => p.isService).length;
  const c = copy();
  /* 프로필은 '장수'가 아니라 '보정 슬롯'이 한도다 — 다인 컷을 담는 순간 카운터가 움직여야
     고객이 추가금 이유를 그 자리에서 안다(2026-09-23). 그 외 촬영군은 종전 문구 그대로. */
  els.photoCounter.textContent = isPerPersonRetouchSession()
    ? c.counterSlots(getRetouchUsedSlots(), getRetouchFreeLimit(), selected)
    : c.counterMain(state.photos.filter((p) => String(p?.num || '').trim()).length, base, serviceCount);
  const parts = [];
  if (galleryCount) parts.push(c.counterGallery(galleryCount));
  if (manualCount) parts.push(c.counterManual(manualCount));
  if (bonusCount) parts.push(c.counterBonus(bonusCount));
  if (serviceCount) parts.push(c.counterService(serviceCount));
  els.photoCounterSub.textContent = parts.length
    ? parts.join(' · ') + (extra > 0 ? c.counterOverBase(base) : c.counterNoExtra)
    : c.counterEmpty;
  // 볼륨 할인 반영 + "n장 더 담으면 x%" 업셀 넛지 (2026-08-09)
  const rvd = computeVolumeDiscount('retouch', extra, extra * retouchPrice);
  let extraLine = extra > 0
    ? c.extraCostLine(extra, retouchPrice, extra * retouchPrice)
    : c.extraCostNone;
  if (rvd.discount > 0) extraLine += ' ' + c.vdApplied(rvd.percent, money2(extra * retouchPrice - rvd.discount));
  if (extra > 0 && rvd.remainToNext > 0) extraLine += ' ' + c.vdNudge(rvd.remainToNext, rvd.nextPercent);
  const comp = companionTotals();
  if (comp.count > 0) extraLine = (extra > 0 ? extraLine + ' · ' : '') + c.companionLine(comp.count, comp.fee, comp.amount);
  els.extraCost.textContent = extraLine;
}

/* ========================================================================
 * 추가 인화 (Step 3)
 * ====================================================================== */
function addPrintRow() {
  // 기본값: 아직 남은 포함 쿼터 사이즈를 우선 제안, 없으면 시그니처 10×15
  const remaining = getPrintQuotaSummary().find((q) => q.remaining > 0);
  state.prints.push({ photoNum: '', printId: remaining ? remaining.id : 'basic_10x15', qty: 1, finish: 'full' });
  renderPrints();
  updateReview();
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

function renderServiceCutPrintNote() {
  const total = getServiceCutCount();
  if (total <= 0) return '';
  const used = computePrintAnnotations().reduce((n, ann) => n + (ann.serviceCreditUnits || 0), 0);
  const nums = state.photos
    .filter((p) => p?.isService && String(p.num || '').trim())
    .map((p) => stripExt(p.num))
    .join(', ');
  const c = copy();
  const target = nums ? c.serviceCutPrintTargetHtml(escapeHtml(nums)) : escapeHtml(c.serviceCutPrintTargetNone);
  const sizeName = escapeHtml(printOptionLabel(getPrintOption('basic_10x15')));
  return `<div class="service-cut-print-note">${c.serviceCutPrintNoteHtml(used, total, target, sizeName)}</div>`;
}

function renderPrintQuotaBanner() {
  const summary = getPrintQuotaSummary();
  const serviceNote = renderServiceCutPrintNote();
  if (!summary.length) {
    return `<div class="included-print-callout"><strong>${escapeHtml(copy().quotaNoneTitle)}</strong><span>${escapeHtml(copy().quotaNoneCopy)}</span>${serviceNote}</div>`;
  }
  const chips = summary.map((q) => {
    const done = q.remaining === 0;
    return `<span class="quota-chip${done ? ' used' : ''}">${escapeHtml(q.label)} <b>${q.used}/${q.total}</b></span>`;
  }).join('');
  // 포함/추가(차액) 관계를 말하는 유일한 자리 — 등급 라벨이나 옵션 텍스트에는 넣지 않는다.
  const c = copy();
  return `<div class="included-print-callout"><strong>${escapeHtml(c.quotaTitle)}</strong><span>${escapeHtml(c.quotaCopy)}</span><span>${getPrintMicrocopy('quotaUpgradeNote', state.lang)}</span><div class="quota-chips">${chips}</div>${serviceNote}</div>`;
}

/* 인화 볼륨 할인 안내 — 종전엔 **고객에게 한 번도 보이지 않았다**(2026-09-10 발견).
   할인 구간을 모르면 더 담을 이유가 생기지 않아 할인이 제 일을 못 한다.
   구간은 세션 페이로드(volumeTiers)가 정본이라 설정 시트를 고치면 문구도 같이 따라온다. */
function renderPrintVolumeNote() {
  const box = els.printVolumeNote;
  if (!box) return;
  const tiers = getVolumeTiers('print');
  if (!tiers.length) { box.innerHTML = ''; box.classList.add('hidden'); return; }
  const c = copy();
  const pd = calcPrintDiscount();
  const parts = [`<b>${escapeHtml(c.vdTiersLabel)}</b> ${escapeHtml(tiers.map((t) => c.vdTierItem(t.count, t.percent)).join(' · '))}`];
  if (pd.vd.percent > 0) {
    parts.push(`<span class="vd-on">${escapeHtml(c.vdNowApplied(pd.units, pd.vd.percent, money2(pd.vd.discount)))}</span>`);
  }
  if (pd.vd.remainToNext > 0 && pd.vd.nextPercent > 0 && pd.units > 0) {
    parts.push(`<span class="vd-next">${escapeHtml(c.vdRemain(pd.vd.remainToNext, pd.vd.nextPercent))}</span>`);
  }
  box.innerHTML = parts.join('<br>');
  box.classList.remove('hidden');
}

function renderPrints() {
  const c = copy();
  renderPrintVolumeNote();
  const banner = renderPrintQuotaBanner();
  if (!state.prints.length) {
    els.printList.innerHTML = `${banner}<div class="empty-state">${escapeHtml(copy().printEmpty)}</div>`;
    return;
  }
  const annotations = computePrintAnnotations();
  els.printList.innerHTML = banner + state.prints.map((print, index) => {
    const ann = annotations[index];
    const option = ann.option;
    /* 견적형은 €0 이지만 **무료가 아니다** — 아직 값이 정해지지 않은 것이다.
       '무료'로 찍으면 고객이 대형 액자를 공짜로 이해한다(2026-09-10 라이브 실측에서 그렇게 나왔다). */
    const isQuote = isQuotePrintId(print.printId);
    const priceRight = isQuote
      ? `<strong class="quote">${escapeHtml(c.printQuotePending)}</strong>`
      : ann.amount === 0
        ? `<strong class="free">${escapeHtml(ann.serviceDiscount > 0 ? c.printFreeService : c.printFree)}</strong>`
        : `<strong class="paid">€${ann.amount}</strong>`;
    const tierBadge = ann.isRetouched
      ? `<span class="included-print-badge">${escapeHtml(c.printBadgeRetouched)}</span>`
      : `<span class="manual-badge">${escapeHtml(c.printBadgeOriginal)}</span>`;
    const serviceLine = ann.serviceDiscount > 0
      ? `<div class="review-note">${escapeHtml(c.printServiceLine(ann.serviceDiscount, ann.amount > 0))}</div>`
      : '';
    /* 쿼터 차액이 섞인 행은 '추가 N × €단가'가 성립하지 않는다(장마다 상쇄액이 다를 수 있다).
       그럴 땐 장수와 실제 합계만 말한다. */
    const breakdown = (isQuote
      ? `<div class="review-note">${escapeHtml(c.printQuoteNote)}</div>`
      : ann.quotaDiffQty > 0
      ? `<div class="review-note">${escapeHtml(c.printQuotaDiffLine(ann.includedQty, ann.quotaDiffQty, Math.max(0, ann.chargedQty - ann.quotaDiffQty), ann.amount))}</div>`
      : ann.includedQty > 0 && ann.chargedQty > 0
        ? `<div class="review-note">${escapeHtml(c.printIncludedPlusExtra(ann.includedQty, ann.chargedQty, ann.unit))}</div>`
        : ann.includedQty > 0
          ? `<div class="review-note">${escapeHtml(c.printIncludedFree)}</div>`
          : `<div class="review-note">${escapeHtml(c.printExtraLine(ann.qty, ann.unit))}</div>`) + (isQuote ? '' : serviceLine);
    return `
      <div class="entry-card">
        <div class="entry-head">
          <div class="entry-label">${escapeHtml(c.printEntryLabel(index + 1))} ${tierBadge}</div>
          <button type="button" class="remove-btn" data-remove-print="${index}">${escapeHtml(c.entryRemove)}</button>
        </div>
        <div class="entry-grid">
          <div class="field">
            <label>${escapeHtml(c.printPhotoNum)}</label>
            <input data-print-photo="${index}" value="${escapeHtml(print.photoNum || '')}" placeholder="${escapeHtml(c.printPhotoNumPlaceholder)}">
            <button type="button" class="ghost-btn" style="margin-top:6px;width:100%;" data-print-pick="${index}">${escapeHtml(c.printPickFromGallery)}</button>
            ${thumbHtmlForNum(print.photoNum || '')}
          </div>
          <div class="field">
            <label>${escapeHtml(c.printQty)}</label>
            <input data-print-qty="${index}" type="number" min="1" value="${escapeHtml(print.qty || 1)}">
          </div>
          <div class="field-full">
            <label>${escapeHtml(c.printPaperType)}</label>
            <select data-print-type="${index}">
              ${getSelectablePrintOptions().map((item) => `<option value="${item.id}"${item.id === print.printId ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}
            </select>
            ${getPrintTierCopy(normalizePrintTypeId(print.printId), state.lang)?.paper ? `<div class="finish-help print-paper-note">${getPrintTierCopy(normalizePrintTypeId(print.printId), state.lang).paper}</div>` : ''}
          </div>
        </div>
        ${printFinishHtml(index, print)}
        <div class="price-line">
          <span>${breakdown}</span>
          ${priceRight}
        </div>
      </div>
    `;
  }).join('');

  // 인화 볼륨 할인 상태 + 업셀 넛지 — 유료 장수·금액 기준 (2026-08-09)
  {
    const pd = calcPrintDiscount(annotations);
    if (pd.raw > 0 || pd.vd.remainToNext > 0) {
      const bits = [];
      if (pd.vd.discount > 0) bits.push(`<b style="color:#0e7a4f;">${escapeHtml(c.vdPrintApplied(pd.units, pd.vd.percent, money2(pd.raw - pd.vd.discount)))}</b>`);
      if (pd.units > 0 && pd.vd.remainToNext > 0) bits.push(escapeHtml(c.vdPrintNudge(pd.vd.remainToNext, pd.vd.nextPercent)));
      if (bits.length) els.printList.innerHTML += `<div class="volume-hint">${bits.join(' · ')}</div>`;
    }
  }

  els.printList.querySelectorAll('[data-print-photo]').forEach((input) => {
    input.addEventListener('input', () => {
      state.prints[Number(input.dataset.printPhoto)].photoNum = input.value;
      const row = input.closest('.field');
      if (row) {
        const thumb = row.querySelector('.entry-thumb, .entry-thumb.placeholder');
        if (thumb) {
          const wrap = document.createElement('div');
          wrap.innerHTML = thumbHtmlForNum(input.value);
          thumb.replaceWith(wrap.firstElementChild);
        }
      }
      updateReview();
    });
    // 입력을 마치면 보정본/원본 단가 판정을 반영해 행을 다시 그린다 (타이핑 중 포커스 유지)
    input.addEventListener('change', () => { renderPrints(); updateReview(); });
  });
  els.printList.querySelectorAll('[data-print-pick]').forEach((btn) => {
    btn.addEventListener('click', () => openPrintPicker(Number(btn.dataset.printPick)));
  });
  els.printList.querySelectorAll('[data-print-qty]').forEach((input) => {
    input.addEventListener('input', () => {
      state.prints[Number(input.dataset.printQty)].qty = Math.max(1, Number(input.value) || 1);
      renderPrints();
      updateReview();
    });
  });
  els.printList.querySelectorAll('[data-print-type]').forEach((select) => {
    select.addEventListener('change', () => {
      state.prints[Number(select.dataset.printType)].printId = select.value;
      renderPrints();
      updateReview();
    });
  });
  els.printList.querySelectorAll('[data-finish-idx]').forEach((button) => {
    button.addEventListener('click', () => {
      const i = Number(button.dataset.finishIdx);
      state.prints[i].finish = button.dataset.finish === 'border' ? 'border' : 'full';
      renderPrints();
      updateReview();
    });
  });
  // 프리뷰 용지 방향을 실제 사진 방향에 맞춰(가로 사진→가로 용지) 인화앱 자동 셋팅과 동일하게 보이도록.
  els.printList.querySelectorAll('.finish-paper img').forEach((img) => {
    const orient = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;
      const paper = img.closest('.finish-paper');
      if (!paper) return;
      const asp = Number(paper.style.aspectRatio) || 0.66;
      const portrait = asp <= 1;
      const wantLandscape = img.naturalWidth > img.naturalHeight;
      paper.style.aspectRatio = (wantLandscape === portrait) ? (1 / asp).toFixed(4) : asp.toFixed(4);
    };
    if (img.complete) orient(); else img.addEventListener('load', orient);
  });
  els.printList.querySelectorAll('[data-remove-print]').forEach((button) => {
    button.addEventListener('click', () => {
      state.prints.splice(Number(button.dataset.removePrint), 1);
      renderPrints();
      updateReview();
    });
  });
  els.printList.querySelectorAll('[data-quote-note]').forEach((ta) => {
    ta.addEventListener('input', () => {
      state.prints[Number(ta.dataset.quoteNote)].note = ta.value;
      updateSubmitState();   // 비어 있으면 제출 가드가 잡는다 — 다시 그리지 않아 커서가 유지된다
    });
  });
  els.printList.querySelectorAll('[data-zoom-entry]').forEach((btn) => {
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); openLightboxByKey(btn.dataset.zoomEntry); });
  });
  els.printList.querySelectorAll('.entry-thumb[data-zoom-entry]').forEach((thumb) => {
    thumb.addEventListener('click', () => openLightboxByKey(thumb.dataset.zoomEntry));
  });
}

/* ========================================================================
 * 픽업 캘린더
 * ====================================================================== */
function buildPickupCacheKey(year, month) { return `${year}_${month}`; }

async function ensurePickupCalendarLoaded() {
  const key = buildPickupCacheKey(state.pickupCalendarYear, state.pickupCalendarMonth);
  if (!state.pickupCalendarCache.has(key)) {
    const calendar = await fetchSelectPickupCalendar(state.pickupCalendarYear, state.pickupCalendarMonth);
    state.pickupCalendarCache.set(key, calendar || { unavail: [], slotCounts: {}, slotsByDate: {} });
  }
  renderPickupCalendar();
}

async function movePickupMonth(offset) {
  const next = new Date(state.pickupCalendarYear, state.pickupCalendarMonth + offset, 1);
  state.pickupCalendarYear = next.getFullYear();
  state.pickupCalendarMonth = next.getMonth();
  await ensurePickupCalendarLoaded();
  if (state.pickupDate && !state.pickupDate.startsWith(`${state.pickupCalendarYear}-${pad2(state.pickupCalendarMonth + 1)}`)) {
    renderPickupSlots([]);
  }
}

function renderPickupCalendar() {
  if (!els.pickupMonthLabel || !els.pickupCalendarGrid) return;
  const key = buildPickupCacheKey(state.pickupCalendarYear, state.pickupCalendarMonth);
  const calendar = state.pickupCalendarCache.get(key) || { unavail: [], slotCounts: {}, slotsByDate: {} };
  const unavailable = new Set(Array.isArray(calendar.unavail) ? calendar.unavail : []);
  const slotCounts = calendar.slotCounts || {};
  const firstWeekday = new Date(state.pickupCalendarYear, state.pickupCalendarMonth, 1).getDay();
  const daysInMonth = new Date(state.pickupCalendarYear, state.pickupCalendarMonth + 1, 0).getDate();
  const cells = [];

  els.pickupMonthLabel.textContent = formatMonthLabel(state.pickupCalendarYear, state.pickupCalendarMonth);
  els.pickupCalendarStatus.textContent = copy().pickupOnSiteOnly;

  for (let index = 0; index < firstWeekday; index += 1) {
    cells.push('<div class="pickup-day is-empty" aria-hidden="true"></div>');
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${state.pickupCalendarYear}-${pad2(state.pickupCalendarMonth + 1)}-${pad2(day)}`;
    const isDisabled = unavailable.has(dateStr);
    const isSelected = state.pickupDate === dateStr;
    const slotCount = Number(slotCounts[dateStr] || 0);
    cells.push(`
      <button type="button" class="pickup-day${isDisabled ? ' is-disabled' : ''}${isSelected ? ' selected' : ''}" data-pickup-date="${dateStr}" ${isDisabled ? 'disabled' : ''}>
        <span>${day}</span>
        ${slotCount ? `<small>${slotCount}개</small>` : ''}
      </button>
    `);
  }

  els.pickupCalendarGrid.innerHTML = cells.join('');
  els.pickupCalendarGrid.querySelectorAll('[data-pickup-date]').forEach((button) => {
    button.addEventListener('click', () => selectPickupDate(button.dataset.pickupDate));
  });
}

async function selectPickupDate(date) {
  state.pickupDate = date;
  state.pickupTime = '';
  renderPickupCalendar();
  await loadPickupSlots(date);
  updateReview();
}

async function loadPickupSlots(date) {
  const key = buildPickupCacheKey(state.pickupCalendarYear, state.pickupCalendarMonth);
  const calendar = state.pickupCalendarCache.get(key) || {};
  const monthSlots = calendar.slotsByDate || {};
  const slots = monthSlots[date] || await fetchSelectPickupSlots(date, state.pickupEventId);
  state.pickupSlots = Array.isArray(slots) ? slots : [];
  if (state.pickupTime && !state.pickupSlots.includes(state.pickupTime)) state.pickupTime = '';
  if (calendar && !calendar.slotsByDate) calendar.slotsByDate = monthSlots;
  if (calendar && monthSlots && !monthSlots[date]) monthSlots[date] = state.pickupSlots;
  if (calendar) {
    const unavailable = Array.isArray(calendar.unavail) ? new Set(calendar.unavail) : new Set();
    const slotCounts = calendar.slotCounts || {};
    if (state.pickupSlots.length) {
      unavailable.delete(date);
      slotCounts[date] = state.pickupSlots.length;
    } else {
      unavailable.add(date);
      delete slotCounts[date];
    }
    calendar.unavail = Array.from(unavailable);
    calendar.slotCounts = slotCounts;
    state.pickupCalendarCache.set(key, calendar);
  }
  els.pickupSlotHint.textContent = state.pickupDate
    ? copy().pickupSlotsFor(state.pickupDate)
    : copy().pickupSlotHint;
  renderPickupCalendar();
  renderPickupSlots(state.pickupSlots);
}

function renderPickupSlots(slots) {
  const list = Array.isArray(slots) ? slots : [];
  if (!list.length) {
    els.pickupSlotGrid.innerHTML = `<div class="empty-state">${escapeHtml(state.pickupDate ? copy().pickupNoSlots : copy().pickupNoDate)}</div>`;
    return;
  }
  els.pickupSlotGrid.innerHTML = list.map((time) => `
    <button type="button" class="pickup-slot-btn${state.pickupTime === time ? ' selected' : ''}" data-pickup-time="${escapeHtml(time)}">${escapeHtml(time)}</button>
  `).join('');
  els.pickupSlotGrid.querySelectorAll('[data-pickup-time]').forEach((button) => {
    button.addEventListener('click', () => {
      state.pickupTime = button.dataset.pickupTime;
      renderPickupSlots(state.pickupSlots);
      updateReview();
    });
  });
}

function getDeliveryReviewText() {
  const c = copy();
  if (!requiresDeliverySelection()) return c.deliveryNone;
  if (state.deliveryMethod === 'pickup') {
    if (state.pickupDate && state.pickupTime) return c.deliveryPickupAt(state.pickupDate, state.pickupTime);
    return c.deliveryPickupLater;
  }
  if (state.deliveryMethod === 'mail') {
    const mailName = getMailNameForSubmission();
    const mailAddress = getMailAddressForSubmission();
    if (!mailName && !mailAddress) return c.deliveryMailNeedBoth;
    if (!mailName) return c.deliveryMailNeedName;
    if (!mailAddress) return c.deliveryMailNeedAddress;
    return c.deliveryMailFull(mailName, formatMailAddressForReview(mailAddress));
  }
  return c.deliveryNotChosen;
}

function validateDeliverySelection() {
  if (!requiresDeliverySelection()) return true;
  if (!state.deliveryMethod) { setBanner(copy().errPickDelivery, 'error'); return false; }
  if (state.deliveryMethod === 'pickup') {
    // 출력 후 픽업예약: 제출 시 일정 불필요 — 인화 완료 후 예약 페이지에서 신청
    return true;
  }
  const mailName = getMailNameForSubmission();
  const mailAddress = getMailAddressForSubmission();
  if (!mailName) { setBanner(copy().warnMailName, 'error'); return false; }
  if (!mailAddress) { setBanner(copy().warnMailAddress, 'error'); return false; }
  // 독일 우편은 한글 주소를 판독하지 못한다 — 라틴 문자만 통과(서버도 동일 검증, 여긴 빠른 안내용)
  if (!MAIL_LATIN_RE.test(mailName) || !MAIL_LATIN_RE.test(mailAddress)) {
    setBanner(copy().warnMailLatin, 'error'); return false;
  }
  if (!hasMailAddressPostalCity(mailAddress)) { setBanner(copy().warnMailPostal, 'error'); return false; }
  state.mailName = mailName;
  state.mailAddress = mailAddress;
  if (els.mailNameInput) els.mailNameInput.value = mailName;
  if (els.mailAddressInput) els.mailAddressInput.value = mailAddress;
  return true;
}

/* ========================================================================
 * 검토 단계
 * ====================================================================== */
function updateReview() {
  const c = copy();
  const rs = document.getElementById('reviewSurvey');
  if (rs) rs.textContent = `${c.reviewSurvey}: ${surveyIsDefault(state.survey) ? c.surveyDefaultText : surveyText(state.survey, c)}`;
  const base = Number(state.session?.baseRetouchCount || 0);
  const retouchPrice = Number(state.session?.retouchPrice || 0);

  // 안 쓴 무료 슬롯(빈 보너스·서비스 행)은 보정이 아니다 — 목록에 찍으면 보정 0장 주문이 보정 주문처럼 보인다
  const reviewRows = state.photos.map((photo, index) => [photo, index]).filter(([photo]) => !(photo.isBonus && isRetouchRowEmpty(photo)));
  els.reviewPhotos.innerHTML = reviewRows.length
    ? reviewRows.map(([photo, index]) => {
        const source = photo.source || (photo.isBonus ? 'bonus' : 'manual');
        const paidSlots = photoPaidSlots(photo, index);
        const photoExtra = money2(paidSlots * retouchPrice + photoCompanions(photo) * companionFee());
        const extra = photoExtra > 0
          ? `+€${photoExtra}`
          : photo.isService
            ? c.badgeService
            : photo.isBonus
              ? c.badgeBonus
              : source === 'gallery'
                ? c.badgeGallery
                : c.reviewIncluded;
        return `
          <div class="review-item">
            <div>
              <strong>${escapeHtml(photo.num || c.reviewPhotoFallback(index + 1))}</strong>${showPersonsPicker() && normalizePersons(photo.persons) > 1 ? ` <span class="person-chip">${escapeHtml(companionFee() > 0 ? c.personOptExact(normalizePersons(photo.persons)) : c.personOpt(normalizePersons(photo.persons)))}</span>` : ''}
              <div class="review-note">${escapeHtml(photo.note || '')}${(photo.marks || []).length ? `<br>◎ ${escapeHtml(markSummaryText(photo))}` : ''}</div>
            </div>
            <div style="text-align:right;">
              <div class="review-note">${extra}</div>
            </div>
          </div>
        `;
      }).join('')
    : `<div class="empty-state">${escapeHtml(c.reviewNoRetouch)}</div>`;
  {
    const r = calcRetouchDiscount();
    if (r.vd.discount > 0) {
      els.reviewPhotos.innerHTML += `<div class="review-item volume-line"><span>${escapeHtml(c.vdReviewRetouch(r.count, r.vd.percent))}</span><strong>-€${r.vd.discount}</strong></div>`;
    }
    const comp = companionTotals();
    if (comp.count > 0) {
      els.reviewPhotos.innerHTML += `<div class="review-item volume-line"><span>${escapeHtml(c.companionLine(comp.count, comp.fee, comp.amount))}</span><strong>+€${comp.amount}</strong></div>`;
    }
    const unusedFree = countCompleteRetouchRows() > 0 ? unusedFreeRetouch() : 0;
    if (unusedFree > 0) {
      els.reviewPhotos.innerHTML += `<div class="review-note unused-quota-warn">⚠️ ${escapeHtml(c.noteRetouchUnused(unusedFree, countCompleteRetouchRows()))} <button type="button" class="linklike" data-go-retouch-step>${escapeHtml(c.unusedRetouchGoBtn)}</button></div>`;
      const goBtn = els.reviewPhotos.querySelector('[data-go-retouch-step]');
      if (goBtn) goBtn.addEventListener('click', () => goStep(2));
    }
  }

  const printAnnotations = computePrintAnnotations();
  els.reviewPrints.innerHTML = state.prints.length
    ? state.prints.map((print, index) => {
        const ann = printAnnotations[index];
        const tier = ann.isRetouched ? c.reviewTierRetouched : c.reviewTierOriginal;
        const priceText = ann.amount === 0 ? c.printFree : `€${ann.amount}`;
        const detail = (ann.includedQty > 0 && ann.chargedQty > 0
          ? c.reviewIncludedPlusExtra(ann.includedQty, ann.chargedQty)
          : ann.includedQty > 0
            ? c.reviewIncludedOnly
            : '') + (ann.serviceDiscount > 0 ? c.reviewServiceTag : '');
        return `
          <div class="review-item">
            <span>${escapeHtml(print.photoNum || '-')} · ${escapeHtml(ann.option.label)} × ${escapeHtml(print.qty || 1)} · ${tier}${detail}</span>
            <strong>${priceText}</strong>
          </div>
        `;
      }).join('')
    : `<div class="empty-state">${escapeHtml(c.reviewNoPrints)}</div>`;
  {
    const pDisc = calcPrintDiscount(printAnnotations);
    if (pDisc.vd.discount > 0) {
      els.reviewPrints.insertAdjacentHTML('beforeend', `<div class="review-item volume-line"><span>${escapeHtml(c.vdReviewPrint(pDisc.units, pDisc.vd.percent))}</span><strong>-€${pDisc.vd.discount}</strong></div>`);
    }
  }
  /* 포함 인화 미사용 경고 (2026-08-10) — 무료 포함분을 안 담고 제출하면 조용히 소실된다.
     제출을 막지는 않는다(적게 받는 것도 고객 선택) — 다만 몰랐을 가능성이 커서 리뷰에서 알린다. */
  {
    const unusedQuota = getPrintQuotaSummary().filter((q) => q.remaining > 0);
    if (unusedQuota.length) {
      const detail = unusedQuota.map((q) => `${q.label} ×${q.remaining}`).join(' · ');
      els.reviewPrints.insertAdjacentHTML('beforeend',
        `<div class="review-note unused-quota-warn">⚠️ ${escapeHtml(c.unusedQuotaWarn(detail))} <button type="button" class="linklike" data-go-print-step>${escapeHtml(c.unusedQuotaGoBtn)}</button></div>`);
      const goBtn = els.reviewPrints.querySelector('[data-go-print-step]');
      if (goBtn) goBtn.addEventListener('click', () => goStep(3));
    }
  }
  // 출력이 전부 시그니처일 때만 되돌아가는 방법을 한 줄로 안내(버튼·강조 없음).
  if (state.prints.length && state.prints.every((print) => getPrintTier(normalizePrintTypeId(print.printId)) === 'signature')) {
    els.reviewPrints.insertAdjacentHTML('beforeend', `<div class="review-note">${getPrintMicrocopy('reviewBackNote', state.lang)}</div>`);
  }

  if (els.reviewPhotocardBlock && els.reviewPhotocard) {
    const visible = hasIncludedPhotocard();
    els.reviewPhotocardBlock.classList.toggle('hidden', !visible);
    els.reviewPhotocard.textContent = visible ? getPhotocardReviewText() : '';
  }
  els.reviewMarketing.textContent = state.marketing === 'Y' ? c.marketingYes : c.marketingNo;
  syncDeliveryUi();
  if (els.reviewDelivery) els.reviewDelivery.textContent = requiresDeliverySelection() ? getDeliveryReviewText() : '';
  renderDueBox();
  renderExpressBox();
  const total = calcTotal();
  els.reviewTotal.textContent = total === 0 ? c.printFree : `€${total}`;
  syncOrderLegal();
  updateSubmitState();
  renderStepWarnings();
}

/* 문장 안에 쓰는 긴 날짜 — "Wednesday, January 13" / "Mittwoch, 13. Januar". 한국어는 짧은 꼴(1월 13일(수))이 곧 문장 꼴이다. */
function ymdLong(ymd) {
  if (state.lang === 'ko' || !/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return ymdShort(ymd);
  return new Intl.DateTimeFormat(state.lang === 'de' ? 'de-DE' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
}

function ymdShort(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const wd = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  const W = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] };
  if (state.lang === 'de') return `${W.de[wd]}, ${m[3]}.${m[2]}.`;
  if (state.lang === 'en') return `${W.en[wd]}, ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${Number(m[3])}`;
  return `${Number(m[2])}월 ${Number(m[3])}일(${W.ko[wd]})`;
}
function renderExpressBox() {
  if (!els.expressBox) return;
  const x = state.session?.express;
  const c = copy();
  if (x?.atBooking && hasRetouchSelection()) {        // 예약 때 이미 산 급행 — 안내만, 다시 팔지 않는다
    els.expressBox.classList.remove('hidden');
    els.expressRow?.classList.add('hidden');
    els.expressNote.textContent = c.expressAtBooking;
    return;
  }
  const offered = expressOffered();
  els.expressBox.classList.toggle('hidden', !offered);
  els.expressRow?.classList.remove('hidden');
  if (!offered) return;
  if (els.expressInput) els.expressInput.checked = !!state.express;
  els.expressLabel.textContent = c.expressLabel(money2(Number(x.fee)));
  const est = x.estimate || {};
  els.expressNote.textContent = !state.express && est.express?.retouchBy ? c.expressWould(ymdLong(est.express.retouchBy)) : '';
}

/* 보정본 받는 날 — 확인 메일과 같은 날짜(서버 retouchDueFromSubmission_: 제출일 +14~21일, 급행 +3일, 휴무일 반영).
   급행을 팔지 않는 세션에도 보인다(전에는 급행 칸 안에만 있었다). before=true 는 제출 전 문장("오늘 제출하시면"). */
function retouchDueLine(before) {
  const x = state.session?.express, est = x?.estimate, c = copy();
  if (!est || !hasRetouchSelection()) return '';
  if (x.atBooking || (state.express && (expressOffered() || x.atSelect))) {
    return est.express?.retouchBy ? (before ? c.dueExpressBefore : c.dueExpressAfter)(ymdLong(est.express.retouchBy)) : '';
  }
  return est.normal?.retouchFrom ? (before ? c.dueNormalBefore : c.dueNormalAfter)(ymdLong(est.normal.retouchFrom), ymdLong(est.normal.retouchTo)) : '';
}
function renderDueBox() {
  if (!els.reviewDue) return;
  const line = retouchDueLine(true);
  els.reviewDue.classList.toggle('hidden', !line);
  els.reviewDue.innerHTML = line ? `<div class="due-title">${escapeHtml(copy().dueTitle)}</div><div class="due-line">${escapeHtml(line)}</div>` : '';
}

/* 화면 아래에 붙는 줄(1~3단계) — 지금까지 고른 것과 다음 단계. 긴 화면 끝까지 내려가지 않아도 된다(2026-12-30). */
function stickyStepBtn() {
  return [els.startBtn, els.step1NextBtn, els.step2NextBtn, els.step3NextBtn][state.step] || null;
}
function updateStickyBar() {
  if (!els.stickyBar) return;
  const btn = stickyStepBtn();
  const on = !!btn && !!state.session && !state.submitted && !els.appPanel?.classList.contains('hidden');
  els.stickyBar.classList.toggle('hidden', !on);
  document.body.classList.toggle('has-sticky-bar', on);
  if (!on) return;
  const c = copy(), total = calcTotal(), cost = total > 0 ? c.stickyCost(total) : c.stickyNoCost;
  els.stickyNext.textContent = btn.textContent;
  els.stickyNext.classList.toggle('needs-input', btn.classList.contains('needs-input'));
  const until = ymdShort(String(state.session?.deadline || '').slice(0, 10));
  els.stickyText.textContent = state.step === 0 ? (until ? c.stickyDeadline(until) : '')
    : state.step === 1 ? c.stickyStars(state.gallery.ratings.size)
    : state.step === 2 ? `${els.photoCounter.textContent} · ${cost}`
      : `${c.stickyPrints(state.prints.filter((p) => String(p?.photoNum || '').trim()).length)} · ${cost}`;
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
  const L = legalCopy();
  const paidRetouch = !!L && hasPaidRetouch();
  const paidPrints = !!L && hasPaidPrints();
  if (els.vatNote) els.vatNote.textContent = L && calcTotal() > 0 ? `(${L.vatIncluded})` : '';
  els.orderLegalBox?.classList.toggle('hidden', !(paidRetouch || paidPrints));
  els.earlyStartRetouchRow?.classList.toggle('hidden', !paidRetouch);
  if (els.earlyStartRetouchText) els.earlyStartRetouchText.textContent = paidRetouch ? L.earlyStartRetouch : '';
  if (els.earlyStartWhy) {
    els.earlyStartWhy.classList.toggle('hidden', !paidRetouch);
    els.earlyStartWhy.textContent = paidRetouch ? (copy()[`earlyStartWhy${earlyStartKind()}`] || '') : '';
  }
  // 유료 보정이 빠졌다가 다시 담기면 다시 명시적으로 체크해야 한다
  if (!paidRetouch && els.earlyStartRetouchInput) els.earlyStartRetouchInput.checked = false;
  els.printNoWiderrufNote?.classList.toggle('hidden', !paidPrints);
  if (els.printNoWiderrufNote) els.printNoWiderrufNote.textContent = paidPrints ? L.printNoWiderruf : '';
  if (els.widerrufInfoLink) {
    els.widerrufInfoLink.classList.toggle('hidden', !paidRetouch);
    els.widerrufInfoLink.textContent = copy().widerrufInfoLink;
    els.widerrufInfoLink.href = `${state.session?.legal?.url || 'https://booking.studio-mean.com/widerruf/'}?lang=${state.lang}`;
  }
  // 하단 「Vertrag widerrufen」 — 예약행이 있으면 서명 ref 가 붙어 /widerruf/ 가 미리 채운다
  if (els.footerWithdrawLink && state.session?.withdrawUrl) els.footerWithdrawLink.href = `${state.session.withdrawUrl}&lang=${state.lang}`;
  if (els.submitBtn && !els.submitBtn.disabled) els.submitBtn.textContent = submitButtonLabel();
}

function validateStep1() {
  if (!state.marketing) {
    setBanner(copy().errPickMarketing, 'error');
    return false;
  }
  // 별점(찜) 1장 이상이면 진행 — 보정 담기는 2단계 픽커에서 한다(자동 채움 제거, 2026-08-09).
  // canProceedStep1 과 반드시 같은 조건이어야 한다: 버튼만 켜지고 클릭이 튕기면 "고장"으로 보인다.
  const regularCount = state.photos.filter((p) => !p.isBonus).length;
  if (state.gallery.ratings.size < 1 && regularCount < 1 && !state.prints.length) {
    setBanner(copy().errRateAtLeastOne, 'error');
    return false;
  }
  return true;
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
function findIncompleteRetouchIndex() {
  return state.photos.findIndex((photo) => {
    if (photo?.isBonus && isRetouchRowEmpty(photo)) return false;   // 미사용 무료 슬롯 — 통과
    return !isRetouchRowComplete(photo);
  });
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

function validateStep2() {
  if (isReprintSession()) return true;   // 재주문은 보정 자체가 없다
  const invalid = findIncompleteRetouchIndex();
  if (invalid >= 0) {
    setBanner(copy().errRetouchRow(invalid + 1), 'error');
    return false;
  }
  const photocardWarning = getPhotocardWarning();
  if (photocardWarning) {
    setBanner(photocardWarning, 'error');
    return false;
  }
  return true;
}

const MAIL_LATIN_RE = /^[\x20-\x7E\r\n\u00A0-\u024F€]*$/;
function validateStep3() {
  if (!isReprintSession() && !hasAnySelection()) { setBanner(copy()[npKey('errNothingSelected')], 'error'); return false; }
  const invalid = state.prints.findIndex((print) => !String(print.photoNum || '').trim());
  if (invalid >= 0) { setBanner(copy().errPrintRow(invalid + 1), 'error'); return false; }
  // 견적형은 희망 사이즈가 없으면 랩에 견적을 물어볼 수 없다 — 빈 채로 접수하면 되물어야 한다.
  const noQuote = state.prints.findIndex((p) => isQuotePrintId(p.printId) && !String(p.note || '').trim());
  if (noQuote >= 0) { setBanner(copy().errQuoteNote(noQuote + 1), 'error'); return false; }
  return true;
}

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
  const focusTarget = (el.matches && el.matches('input,textarea,select')) ? el : (el.querySelector && el.querySelector('input,textarea,select'));
  if (focusTarget) globalThis.setTimeout(() => { try { focusTarget.focus({ preventScroll: true }); } catch (_) {} }, 520);
}

/* 미충족 항목을 **전부** 모은다. 하나만 알려 주면 고치고 또 막히는 일이 반복된다.
   각 항목은 {message, el} — el 은 눌렀을 때 이동할 대상. */
function collectStepProblems(step) {
  const c = copy();
  const pick = (sel) => document.querySelector(sel);
  const out = [];
  const push = (message, el) => { if (message) out.push({ message, el: el || null }); };

  if (step === 1) {
    if (!state.marketing) push(c.errPickMarketing, pick('#marketingBox'));
    const regularCount = state.photos.filter((p) => !p.isBonus).length;
    if (state.gallery.ratings.size < 1 && regularCount < 1 && !state.prints.length) push(c.errRateAtLeastOne, pick('#galleryGrid'));
  }

  if (step === 2) {
    state.photos.forEach((photo, i) => {
      if (photo && photo.isBonus && isRetouchRowEmpty(photo)) return;   // 안 쓴 무료 슬롯은 문제가 아니다
      if (isRetouchRowComplete(photo)) return;
      const numEl = pick(`[data-photo-num="${i}"]`);
      const noteEl = pick(`[data-photo-note="${i}"]`);
      const emptyNum = numEl && !String(numEl.value || '').trim();
      push(c.errRetouchRow(i + 1), emptyNum ? numEl : (noteEl || numEl));
    });
    const photocard = getPhotocardWarning();
    if (photocard) push(photocard, pick('#photocardBox'));
  }

  if (step === 3) {
    if (!isReprintSession() && !hasAnySelection()) push(c[npKey('errNothingSelected')], pick(isNoPrintSession() ? '#pickRetouchBtn' : '#addPrintBtn'));
    state.prints.forEach((print, i) => {
      if (String(print.photoNum || '').trim()) return;
      push(c.errPrintRow(i + 1), pick(`[data-print-photo="${i}"]`) || pick('#printList'));
    });
  }

  if (step === 4 && requiresDeliverySelection()) {
    if (!state.deliveryMethod) push(c.errPickDelivery, pick('#deliveryChoiceBox'));
    else if (state.deliveryMethod === 'mail') {
      const mailName = getMailNameForSubmission();
      const mailAddress = getMailAddressForSubmission();
      if (!mailName) push(c.warnMailName, pick('#mailNameInput'));
      if (!mailAddress) push(c.warnMailAddress, pick('#mailAddressInput'));
      if (mailName && mailAddress && (!MAIL_LATIN_RE.test(mailName) || !MAIL_LATIN_RE.test(mailAddress))) push(c.warnMailLatin, pick('#mailAddressInput'));
      if (mailAddress && !hasMailAddressPostalCity(mailAddress)) push(c.warnMailPostal, pick('#mailAddressInput'));
    }
  }
  return out;
}

function closeBlockedModal() {
  const existing = document.getElementById('blockedModal');
  if (existing) existing.remove();
}

/* 버튼을 눌렀을 때 뜨는 안내 팝업 (2026-08-26 사장님 지시).
   목록의 각 항목을 누르면 팝업이 닫히고 그 칸으로 스크롤·강조·포커스된다. */
function showBlockedModal(problems) {
  closeBlockedModal();
  const list = (problems || []).filter((p) => p && p.message);
  if (!list.length) return;
  const c = copy();
  const shown = list.slice(0, 6);            // 너무 길면 팝업이 스크롤 덩어리가 된다
  const rest = list.length - shown.length;
  const wrap = document.createElement('div');
  wrap.id = 'blockedModal';
  wrap.className = 'blocked-modal';
  wrap.innerHTML = `
    <div class="blocked-card" role="dialog" aria-modal="true" aria-labelledby="blockedModalTitle">
      <div class="blocked-title" id="blockedModalTitle">${escapeHtml(c.blockedTitle)}</div>
      <p class="blocked-intro">${escapeHtml(c.blockedIntro(list.length))}</p>
      <ol class="blocked-list">${shown.map((p, i) => `<li><button type="button" data-blocked-idx="${i}">${escapeHtml(p.message)}</button></li>`).join('')}</ol>
      ${rest > 0 ? `<p class="blocked-rest">+ ${rest}</p>` : ''}
      <div class="blocked-actions">
        <button type="button" class="ghost-btn" data-blocked-close>${escapeHtml(c.blockedClose)}</button>
        <button type="button" class="primary-btn" data-blocked-go>${escapeHtml(c.blockedGo)}</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);

  const jumpTo = (index) => {
    const target = shown[index] && shown[index].el;
    closeBlockedModal();
    highlightProblem(target);
  };
  wrap.querySelectorAll('[data-blocked-idx]').forEach((btn) => {
    btn.addEventListener('click', () => jumpTo(Number(btn.dataset.blockedIdx)));
  });
  wrap.querySelector('[data-blocked-go]').addEventListener('click', () => jumpTo(0));
  wrap.querySelector('[data-blocked-close]').addEventListener('click', closeBlockedModal);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeBlockedModal(); });   // 바깥 클릭으로 닫기
  const onEsc = (e) => { if (e.key === 'Escape') { closeBlockedModal(); globalThis.removeEventListener('keydown', onEsc); } };
  globalThis.addEventListener('keydown', onEsc);
  globalThis.setTimeout(() => { try { wrap.querySelector('[data-blocked-go]').focus(); } catch (_) {} }, 60);
}

/* 재주문이면 보정 단계의 흔적을 화면에서 지운다. goStep 이 2번을 건너뛰어도
   점과 버튼 라벨이 '보정'을 가리키고 있으면 고객은 뭔가 빠뜨렸다고 읽는다. */
function applyReprintUi() {
  if (!isReprintSession()) return;
  document.body.classList.add('is-reprint');
  const c = copy();
  els.stepDots[2]?.classList.add('hidden');
  document.getElementById('reprintIntroBox')?.classList.remove('hidden');
  document.getElementById('reprintPickupBox')?.classList.remove('hidden');
  // 최종 확인에서 재주문과 무관한 블록을 지운다 — '선택된 보정 사진이 없습니다' 는 오해를 부른다.
  document.getElementById('reviewRetouchBlock')?.classList.add('hidden');
  document.getElementById('reviewMarketingBlock')?.classList.add('hidden');
  // 보정 단계 안내(진행 순서 2번)와 수령방식 선택 안내는 재주문에 해당하지 않는다.
  document.querySelector('[data-i18n-html="process2Html"]')?.classList.add('hidden');
  document.querySelector('[data-i18n-html="process4Html"]')?.classList.add('hidden');
  /* ⚠ step1NextBtn 도 data-go="2" 다(앞으로 가는 버튼). 아래 뒤로가기 루프보다 **먼저**
     처리하고 루프에서 제외해야 한다 — 안 그러면 '← 갤러리로' 로 덮인다(실측 2026-09-10). */
  const next1 = document.getElementById('step1NextBtn');
  if (next1) { next1.dataset.go = '3'; next1.textContent = c.reprintStep1Next || c.step3Next; }
  document.querySelectorAll('[data-go="2"]').forEach((btn) => {
    btn.dataset.go = '1';
    btn.textContent = c.navBackGallery || btn.textContent;
  });
}

/* 출력 없는 세션(마이리얼트립) — 출력 단계의 흔적을 지운다. 라벨은 textContent 가 아니라 **i18n 키**를 바꾼다
   (언어를 바꾸면 applyCopy 가 키로 다시 그리므로, 글자만 바꾸면 원래 '출력 선택으로 →' 가 되살아난다). */
function applyNoPrintUi() {
  if (!isNoPrintSession()) return;
  document.body.classList.add('is-no-print');
  els.stepDots[3]?.classList.add('hidden');
  document.querySelector('[data-i18n-html="process3Html"]')?.classList.add('hidden');
  els.reviewPrints?.closest('.review-block')?.classList.add('hidden');
  const c = copy();
  const swap = (el, attr, key) => {
    if (!el) return;
    el.dataset[attr] = key;
    if (attr === 'i18nHtml') el.innerHTML = c[key]; else el.textContent = c[key];
  };
  swap(document.getElementById('step2NextBtn'), 'i18n', 'step3Next');
  swap(document.querySelector('[data-i18n="heroLede"]'), 'i18n', 'heroLedeNoPrint');
  swap(document.querySelector('[data-i18n="star3Desc"]'), 'i18n', 'star3DescNoPrint');
  swap(document.querySelector('[data-i18n-html="s1CopyHtml"]'), 'i18nHtml', 's1CopyHtmlNoPrint');
  swap(document.querySelector('[data-i18n-html="s1TouchHtml"]'), 'i18nHtml', 's1TouchHtmlNoPrint');
  swap(document.querySelector('[data-i18n-html="process4Html"]'), 'i18nHtml', 'process4HtmlNoPrint');
  swap(document.querySelector('[data-i18n-html="s2CopyHtml"]'), 'i18nHtml', 's2CopyHtmlNoPrint');
}

/* 규격·잘림 안내 — print-tier-copy.js 의 PRINT_METHOD_POINTS 원문을 그대로 쓴다.
   🔴 그 파일 헤더가 "UWG 법률 검수를 통과한 원문, 임의로 다듬지 말 것" 이라 여기서 새로 쓰지 않는다.
   예약 페이지에는 있었는데 정작 인화를 주문하는 이 화면엔 없었다(2026-09-10). */
function renderCropNote() {
  if (!els.cropNoteBody) return;
  const pts = (PRINT_METHOD_POINTS[state.lang] || PRINT_METHOD_POINTS.ko || {}).points || [];
  const crop = pts.find((p) => /잘리|crop|Zuschnitt/.test(String(p && p.head)));
  els.cropNoteBody.innerHTML = crop ? crop.body : '';
}

function goStep(step) {
  flushRatingsSave();   // 단계 이동 시 찜 저장 플러시(디바운스 대기분)
  // 재주문에는 보정 단계가 없다 — 어느 방향으로 들어와도 2번을 건너뛴다.
  if (step === 2 && isReprintSession()) return goStep(state.step > 2 ? 1 : 3);
  /* 출력 없는 세션은 3번(출력 선택)을 건너뛴다. 앞으로 갈 때는 2단계 검사(보정 칸·포토카드)를 먼저 거쳐야 한다 —
     바로 4로 보내면 validateStep2 가 안 돌아 반쯤 쓴 보정 칸이 최종 확인까지 간다. */
  if (step === 3 && isNoPrintSession()) {
    if (state.step > 3) return goStep(2);
    if (!validateStep2()) { showBlockedModal(collectStepProblems(2)); return; }
    return goStep(4);
  }
  if (step === 2 && !validateStep1()) { showBlockedModal(collectStepProblems(1)); return; }
  if (step === 3 && !validateStep2()) { showBlockedModal(collectStepProblems(2)); return; }
  if (step === 4 && !validateStep3()) { showBlockedModal(collectStepProblems(3)); return; }
  if (state.submitted) return;
  state.step = step;
  els.progressRow.classList.remove('hidden');
  els.stepPanels.forEach((panel) => panel.classList.toggle('active', Number(panel.dataset.step) === step));
  els.stepPanels.forEach((panel) => panel.classList.remove('hidden'));
  const reprint = isReprintSession();
  const noPrint = isNoPrintSession();
  els.stepDots.forEach((dot, index) => {
    // className 을 통째로 다시 쓰므로 재주문의 보정 점 숨김을 여기서 다시 붙여야 한다.
    dot.className = `step-dot${index === step ? ' active' : index < step ? ' done' : ''}${reprint && index === 2 ? ' hidden' : ''}${noPrint && index === 3 ? ' hidden' : ''}`;
  });
  if (step === 1 && !state.gallery.loaded && !state.gallery.loading) loadGallery();
  if (step === 3) {
    renderCropNote();
    seedIncludedPrints();          // 포함 인화를 주문 행으로 미리 채운다(보정 리스트 확정 후라야 번호 배정 가능)
    renderPrints();                // 보정 리스트 기준 포함 쿼터/단가 최신화
    updateSubmitState();           // 채워진 행이 제출 가드/배송 필요 여부에 즉시 반영되게
  }
  if (step === 4) updateReview();
  updateStickyBar();
  globalThis.scrollTo({ top: 0, behavior: 'smooth' });
}

function canSubmit() {
  if (isReprintSession()) {
    /* 재주문: 보정·포토카드 조건은 없고 **인화 한 줄 이상**이 조건이다.
       (촬영 고객은 보정만 받고 출력 없이 끝낼 수 있지만, 재주문은 출력이 주문 자체다) */
    if (!state.prints.length) return false;
    if (state.prints.some((print) => !String(print.photoNum || '').trim())) return false;
    return true;   // v1 은 픽업 전용 — 수령방식 입력 자체가 없다
  }
  if (!state.marketing) return false; // Step 1에서 이미 체크됨
  if (!hasAnySelection()) return false;
  if (findIncompleteRetouchIndex() >= 0) return false;
  if (getPhotocardWarning()) return false;
  if (state.prints.some((print) => !String(print.photoNum || '').trim())) return false;
  if (state.prints.some((p) => isQuotePrintId(p.printId) && !String(p.note || '').trim())) return false;
  if (!requiresDeliverySelection()) return true;
  if (!state.deliveryMethod) return false;
  if (state.deliveryMethod === 'mail') {
    const mailName = getMailNameForSubmission();
    const mailAddress = getMailAddressForSubmission();
    if (!mailName || !mailAddress || !hasMailAddressPostalCity(mailAddress)) return false;
  }
  return true;
}

/* 아직 조건이 안 찬 버튼도 **누를 수 있게** 둔다 — 눌렀을 때 이유를 짚어 주는 편이
   비활성으로 침묵하는 것보다 낫다. 시각적으로만 '아직 덜 됐음'을 표시한다.
   이미 제출된 세션만 진짜로 잠근다(중복 제출 방지). */
function markStepBtn(btn, ready) {
  if (!btn) return;
  btn.disabled = false;
  btn.classList.toggle('needs-input', !ready);
}
/* 제출 payload 에 실리는 입력의 지문 — onSubmit 의 payload 와 같은 필드. 값이 같으면 같은 제출 시도다. */
function payloadSig() {
  return JSON.stringify([
    state.photos.map((p) => [String(p.num || ''), String(p.note || ''), !!p.isBonus, !!p.isService, p.source || '', JSON.stringify(p.marks || [])]),
    state.prints.map((p) => [String(p.photoNum || ''), p.printId, Number(p.qty) || 1, p.finish, String(p.note || '')]),
    state.marketing, state.deliveryMethod, state.mailName, state.mailAddress,
    state.photocard, !!els.earlyStartRetouchInput?.checked, expressAmount() > 0,
    JSON.stringify(normalizeSurvey(state.survey))
  ]);
}
function updateSubmitState() {
  /* 제출 payload 에 실리는 입력이 바뀌는 모든 경로(사진·메모·출력·배송·주소·포토카드·마케팅 동의·조기 이행)가
     updateReview 를 거쳐 여기로 모인다 — 바뀐 선택은 새 제출 시도이므로 requestId 를 버린다.
     단계 이동(goStep)·언어 전환도 여기를 지나므로 입력 지문이 실제로 달라졌을 때만 버린다 —
     타임아웃 뒤 그대로 재클릭하면 같은 id 로 가서 서버 중복 가드에 걸린다(이중 주문 방지). 전송 중에는 절대 버리지 않는다. */
  if (!state.submitting && state.selectRequestId && payloadSig() !== state.selectPayloadSig) state.selectRequestId = null;
  markStepBtn(els.step1NextBtn, canProceedStep1());
  markStepBtn(els.step2NextBtn, canProceedStep2());
  markStepBtn(els.step3NextBtn, canProceedStep3());
  markStepBtn(els.submitBtn, canSubmit());
  els.submitBtn.disabled = state.submitted;
  renderStepWarnings();
  updateStickyBar();
}

function canProceedStep1() {
  if (!state.marketing) return false;
  // 별점(찜) 1장 이상이면 진행 — 보정 담기는 다음 단계에서 한다. 수정 모드는 복원된 보정 목록으로도 통과
  const regularCount = state.photos.filter((p) => !p.isBonus).length;
  return state.gallery.ratings.size >= 1 || regularCount >= 1 || state.prints.length >= 1;
}

function canProceedStep2() {
  return findIncompleteRetouchIndex() < 0 && !getPhotocardWarning();
}

function canProceedStep3() {
  if (!isReprintSession() && !hasAnySelection()) return false;
  return !state.prints.some((print) => !String(print.photoNum || '').trim());
}

function renderStepWarnings() {
  const c = copy();
  const bonusCount = getMarketingBonusCount();
  const step1Message = canProceedStep1()
    ? ''
    : !state.marketing
      ? c.warnMarketing(bonusCount)
      : c.warnNoStars;
  const incompleteIdx = findIncompleteRetouchIndex();
  const unusedService = countUnusedServiceSlots();
  const step2Message = canProceedStep2()
    // 진행은 되지만 알려야 할 것: 보정 0장이면 원본 출력만 된다 / 서비스 컷은 안 쓰면 소멸(보너스와 달리 흡수 안 됨)
    ? (countCompleteRetouchRows() < 1
      ? (isNoPrintSession() ? c.errNothingSelectedNoPrint : c.noteNoRetouch(Number(state.session?.baseRetouchCount || 0)))
      : unusedService > 0 ? c.noteServiceSlotsUnused(unusedService)
      : unusedFreeRetouch() > 0 ? c.noteRetouchUnused(unusedFreeRetouch(), countCompleteRetouchRows()) : '')
    : getPhotocardWarning()
        ? getPhotocardWarning()
        // "다 넣었는데 안 넘어감"을 막으려면 몇 번 칸인지 짚어야 한다
        : incompleteIdx >= 0
          ? c.errRetouchRow(incompleteIdx + 1)
          : c.warnRetouchIncomplete;
  const step3Message = canProceedStep3() ? '' : !hasAnySelection() ? c.errNothingSelected : c.warnPrintNumbers;
  const step4Message = canSubmit()
    ? ''
    : !requiresDeliverySelection()
      ? c[npKey('warnReviewAgain')]
      : !state.deliveryMethod
      ? c.warnDeliveryMethod
      : state.deliveryMethod === 'mail' && !getMailNameForSubmission()
        ? c.warnMailName
      : state.deliveryMethod === 'mail' && !getMailAddressForSubmission()
        ? c.warnMailAddress
        : state.deliveryMethod === 'mail' && !hasMailAddressPostalCity(getMailAddressForSubmission())
          ? c.warnMailPostal
          : c.warnReviewAgain;

  if (els.stepWarnings.step1) els.stepWarnings.step1.textContent = step1Message;
  if (els.stepWarnings.step2) els.stepWarnings.step2.textContent = step2Message;
  if (els.stepWarnings.step3) els.stepWarnings.step3.textContent = step3Message;
  if (els.stepWarnings.step4) els.stepWarnings.step4.textContent = step4Message;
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
  const el = document.createElement('div');
  el.id = 'previewBanner';
  /* was white on #f59e0b (Tailwind amber, outside the palette) at 2.15:1.
     Palette warning surface with body text instead, and the amber kept as
     a bottom rule so the strip still reads as a warning. */
  el.style.cssText = 'position:fixed;top:0;left:0;right:0;background:var(--sm-warn-bg);color:var(--sm-text);border-bottom:2px solid var(--sm-warn);padding:8px 14px;text-align:center;font-weight:700;font-size:13px;z-index:10000;box-shadow:0 2px 6px rgba(0,0,0,.15);';
  el.innerHTML = escapeHtml(copy().previewBanner);
  document.body.appendChild(el);
  document.body.style.paddingTop = '36px';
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
  // 문제가 이전 단계에 있으면 그 단계로 되돌린 뒤 짚어 준다(숨은 패널은 스크롤해도 안 보인다)
  if (!validateStep2()) { goStep(2); showBlockedModal(collectStepProblems(2)); return; }
  if (!validateStep3()) { goStep(3); showBlockedModal(collectStepProblems(3)); return; }
  if (!validateDeliverySelection()) { showBlockedModal(collectStepProblems(4)); return; }
  // 유료 추가 보정 — 조기 이행 요청은 명시적 체크여야 한다(묶음 동의·자동 체크 없음)
  if (legalCopy() && hasPaidRetouch() && !els.earlyStartRetouchInput?.checked) {
    setBanner(earlyStartWarnText(), 'error');
    els.orderLegalBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (state.previewMode) {   // 미리보기 — 서버로 보내지 않고 제출 뒤 화면만 보여 준다
    renderSuccess({ totalExtra: calcTotal() });
    setBanner(copy().previewSubmitAlert, 'success');
    return;
  }
  els.submitBtn.disabled = true;
  els.submitBtn.textContent = state.editMode ? copy().submittingEdit : copy().submitting;
  const deliveryRequired = requiresDeliverySelection();
  const printAnnotations = computePrintAnnotations();
  await buildMarkImages();   // 동그라미 구운 JPEG(메일용) — 실패해도 제출은 계속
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
    state.submitting = true;
    const result = state.editMode
      ? await updateSelectSession(state.sessionId, payload, state.selectRequestId)
      : await submitSelectSession(state.sessionId, payload, state.selectRequestId);
    setBanner(state.editMode ? copy().submitDoneEdit : copy().submitDone, 'success');
    renderSuccess(result);
  } catch (error) {
    console.error(error);
    /* 서버가 명시적으로 거절(SERVER)했거나 스크립트에 닿기 전에 막힌(GATEWAY) 제출은 성립하지 않았다 → 다음 시도는 새 id.
       TIMEOUT·NETWORK 는 서버에 닿았을 수 있으니 id 를 유지한다(재클릭은 중복으로 거절되는 게 맞다). */
    if (isDuplicateSubmit(error)) {
      // 서버가 같은 id 를 이미 접수했다(타임아웃 뒤 재클릭) — 제출은 성립했으니 성공처럼 재제출 버튼을 잠근다. id 는 유지.
      state.submitted = true;
      setBanner(errText(error), 'success');
    } else {
      if (error?.code === 'SERVER' || error?.code === 'GATEWAY') state.selectRequestId = null;
      setBanner(copy().submitFailed(errText(error)), 'error');
    }
  } finally {
    state.submitting = false;
    if (!state.submitted) {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = submitButtonLabel();
    }
  }
}

function setBanner(message, variant) {
  els.banner.textContent = message;
  els.banner.className = `banner ${variant}`;
}

function renderSuccess(result) {
  state.submitted = true;
  state.selectRequestId = null;
  els.progressRow.classList.add('hidden');
  els.stepPanels.forEach((panel) => panel.classList.add('hidden'));
  els.successPanel.classList.remove('hidden');
  const c = copy();
  els.successTitle.textContent = state.editMode ? c.successTitleEdit : c.successTitle;
  els.successCopy.textContent = calcTotal() > 0 ? c.successCopyPaid : c.successCopyFree;
  updateStickyBar();
  els.successName.textContent = state.session?.name || '-';
  els.successProduct.textContent = state.session?.product || '-';
  els.successPhotoCount.textContent = c.photosUnit(state.photos.length);
  const finalTotal = Number(result?.totalExtra ?? calcTotal());
  els.successTotal.textContent = finalTotal === 0 ? c.successFree : `€${finalTotal}`;
  const deliverySummaryLine = requiresDeliverySelection()
    ? `<div class="guide-copy">${escapeHtml(c.successDeliveryLine(getDeliveryReviewText()))}</div>`
    : '';
  els.successGuide.innerHTML = `
    <div class="detail-title">${escapeHtml(c.successSummaryTitle)}</div>
    <div class="guide-copy">${escapeHtml(isNoPrintSession()
      ? c.successSummaryLineNoPrint(state.photos.length, state.marketing === 'Y' ? c.consentYes : c.consentNo)
      : c.successSummaryLine(state.photos.length, state.prints.length, state.marketing === 'Y' ? c.consentYes : c.consentNo))}</div>
    ${deliverySummaryLine}
    ${result?.invoiceNumber ? `<div class="guide-copy">${c.successInvoiceHtml(escapeHtml(result.invoiceNumber))}</div>` : ''}
  `;
  /* 다음 순서 — 실제 순서라 번호를 붙인다. 날짜는 확인 메일과 같은 계산. */
  if (els.successNext) {
    const realRows = state.photos.filter((p) => String(p?.num || '').trim());
    const due = retouchDueLine(false);
    const steps = [];
    if (!state.testMode && !state.previewMode) steps.push(c.nextMailSent);
    if (due) steps.push(due, c.nextWork(surveyIsDefault(state.survey) ? c.surveyDefaultText : surveyText(state.survey, c), realRows.filter((p) => String(p.note || '').trim()).length, surveyIsDefault(state.survey)));
    if (finalTotal > 0) steps.push(c.nextInvoice);
    if (requiresDeliverySelection() && state.prints.length) steps.push(state.deliveryMethod === 'mail' ? c.nextPrintsMail : c.nextPrintsPickup);
    steps.push(c.nextChange);
    els.successNext.innerHTML = steps.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  }
  if (state.session?.driveLink) {
    els.successDriveLink.href = state.session.driveLink;
    els.successDriveLink.classList.remove('hidden');
  }
  globalThis.scrollTo({ top: 0, behavior: 'smooth' });
}
