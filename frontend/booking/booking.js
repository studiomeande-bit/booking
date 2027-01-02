import { buildGutscheinReleaseUrl, checkPrizeCode, fetchCalendarBatch, fetchInitData, fetchQuote, fetchReturnEligibility, fetchSlots, fetchSlotsMonth, holdGutschein, joinWaitlist, lookupAddress, lookupContact, pingPartnerClick, pingSiteEvent, submitBooking } from '../shared/api-booking.js';
import { getProductDeliveryLines, getProductDeliverySpec, getProductIncludedPrintQuota, productHasFixedDeliverySpec } from '../shared/product-delivery.js';
import { groupPrintCatalogByGrade, printCatalogGradeLabel, printCatalogName } from '../shared/print-catalog.js';
import { PRINT_METHOD_POINTS, PRINT_TIERS, getPrintMicrocopy, getPrintTier } from '../shared/print-tier-copy.js';
import { createRequestId, escapeHtml, formatMonthLabel, isPersonName, NAME_RULE_TEXT, pad2 } from '../shared/utils.js';
import { CONFIG } from '../shared/config.js';
import './film.js';
import { bgPhoto, kitHtml, LOOK, pen, planHtml, routeHtml, showMonth, syncRetouch, syncWall, thumbs, tilePicture, trackSteps, travel, turnTiles, watchChoices, watchWall } from './wall.js';

const LANG_STORAGE_KEY = 'studio-mean-lang';
const SUPPORTED_LANGS = new Set(['ko', 'en', 'de']);
const WEDDING_EARLY_BOOKING_MONTHS = 6;
const WEDDING_EARLY_BOOKING_DISCOUNT_RATE = 10;
// 여권 5인 이상 가족 단체 할인 — 할인율은 서버 설정(pass_family_discount)에서 온다. Code.gs PASS_FAMILY_DISCOUNT_MIN_PEOPLE 과 같이 고칠 것.
const PASS_FAMILY_DISCOUNT_MIN_PEOPLE = 5;

// 여권 촬영시간(분): 1인 15 · 2인 20 · 3인 30 · 4인 40 · 이후 인당 +10. Code.gs getPassportComboDurationMin_ 과 동일.
function passportDurationMin(people) {
  const n = Math.max(1, parseInt(people, 10) || 1);
  const table = [0, 15, 20, 30, 40];
  return n <= 4 ? table[n] : 40 + (n - 4) * 10;
}
const WEDDING_MARKETING_DISCOUNT_RATE = 5;
const WEDDING_TOTAL_MAX_DISCOUNT_RATE = WEDDING_EARLY_BOOKING_DISCOUNT_RATE + WEDDING_MARKETING_DISCOUNT_RATE;
// v2 (2026-09-18): 철회 안내 + 여권 무구속 예약 + 조기 이행 요청 — docs/widerruf-function-plan.md
const CONTRACT_TERMS_VERSION = 'studio_mean_standard_shooting_contract_v2';
/* 조기 이행 요청을 받는 창 — 철회기간 14일 + 확정 대기 여유 7일. Code.gs WIDERRUF_EARLY_START_WINDOW_DAYS_ 와 같은 값. */
const EARLY_START_WINDOW_DAYS = 21;
const DEFAULT_SHOOTING_LOCATION = 'Holzweg-Passage 3, 61440 Oberursel';
const INIT_CACHE_KEY = 'studioMeanBookingInit:v2';
/* 첫 화면 즉시 렌더용 스냅샷 TTL.
   실측(2026-07-27): 라이브 init 응답이 3.7~4.6초인데 그중 3.5초는 Apps Script 웹앱의
   디스패치·302 오버헤드다(아무 일도 안 하는 경로도 3.5~4.1초). 서버로는 줄일 수 없으므로
   체감은 이 캐시로만 좋아진다. sessionStorage(탭 닫으면 소멸)에서 localStorage 로 옮기고
   TTL 을 12시간으로 늘려, 재방문 고객이 로딩 화면을 보지 않게 한다.
   스냅샷은 화면을 먼저 그리기 위한 것일 뿐 — 부팅은 항상 서버를 다시 불러 덮어쓰고(boot()),
   최종 금액은 견적·제출 시점에 서버가 다시 계산한다(가격은 서버가 권위). */
const INIT_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const CONTACT_COUNTRY_PRESETS = [
  { value: '+49', label: 'DE +49' },
  { value: '+82', label: 'KR +82' },
  { value: '+1', label: 'US +1' },
  { value: '+44', label: 'UK +44' },
  { value: '+33', label: 'FR +33' },
  { value: '+31', label: 'NL +31' },
  { value: '+43', label: 'AT +43' },
  { value: '+41', label: 'CH +41' }
];
const EMAIL_DOMAIN_PRESETS = ['@gmail.com', '@googlemail.com', '@yahoo.com', '@naver.com', '@icloud.com', '@outlook.com', '@hotmail.com', '@kakao.com'];

function roundCurrency(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function formatEuroAmount(value) {
  const rounded = roundCurrency(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function trimPromoDate(dateStr) {
  return String(dateStr || '').trim().slice(0, 10);
}

/* 첫 화면 언어가 어디서 왔는지 — 퍼널 '방문'에 같이 적는다(url · saved · browser · fallback).
   fallback = 브라우저 선호 언어에 ko/en/de 가 없어 영어로 떨어진 방문(2026-12-13: 영어 전환율 해석용). */
let langOrigin = 'browser';
function readStoredLang() {
  const urlLang = readUrlLang();
  if (urlLang) {
    persistLang(urlLang);
    langOrigin = 'url';
    return urlLang;
  }
  try {
    const saved = globalThis.localStorage?.getItem(LANG_STORAGE_KEY);
    if (SUPPORTED_LANGS.has(saved)) {
      langOrigin = 'saved';
      return saved;
    }
  } catch { /* ignore */ }
  return detectBrowserLang();
}

/* 주소(?lang)도 저장값도 없으면 브라우저 언어를 따른다. 예전에는 한국어 고정이라, 구글 프로필의
   예약 버튼·검색 결과처럼 언어 표시 없는 주소로 들어온 독일어·영어권 방문자가 한국어 화면을 봤다
   (2026-10-12 지표 점검). 선호 언어 목록에 ko/en/de 가 하나도 없으면 영어. */
function detectBrowserLang() {
  try {
    const prefs = globalThis.navigator?.languages?.length ? globalThis.navigator.languages : [globalThis.navigator?.language];
    for (const pref of prefs) {
      const lang = normalizeLang(pref);
      if (lang) return lang;
    }
  } catch { /* ignore */ }
  langOrigin = 'fallback';
  return 'en';
}

function readUrlLang() {
  try {
    const params = new URLSearchParams(globalThis.location?.search || '');
    return normalizeLang(params.get('lang') || params.get('language') || params.get('locale'));
  } catch {
    return '';
  }
}

function normalizeLang(value) {
  const lang = String(value || '').trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.has(lang) ? lang : '';
}

/* Keeps <html lang> in sync so screen readers pick the right voice and
   Chrome does not offer to translate a page that is already in the user's language. */
function syncDocumentLang(lang) {
  document.documentElement.lang = lang;
  /* site-analytics.js captured the language before the switch; let it re-apply. */
  document.dispatchEvent(new CustomEvent('studiomean:langchange'));
}

function persistLang(lang) {
  try {
    globalThis.localStorage?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors and keep runtime language in memory.
  }
}

function parseLocalDateOnly(dateStr) {
  const match = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

function addMonthsClamped(date, months) {
  const result = new Date(date.getTime());
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDay));
  return result;
}

function isWeddingEarlyBookingEligible(dateStr, baseDate = new Date()) {
  const shootDate = parseLocalDateOnly(dateStr);
  if (!shootDate) return false;
  const thresholdBase = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 12, 0, 0, 0);
  const threshold = addMonthsClamped(thresholdBase, WEDDING_EARLY_BOOKING_MONTHS);
  return shootDate.getTime() >= threshold.getTime();
}

function getWeddingCopy() {
  if (state.lang === 'en') {
    return {
      benefitEyebrow: 'Wedding Benefit',
      benefitTitle: `Reserve early and save up to ${WEDDING_TOTAL_MAX_DISCOUNT_RATE}% on your wedding booking.`,
      benefitBody: `Book at least ${WEDDING_EARLY_BOOKING_MONTHS} months ahead for ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% off, and receive another ${WEDDING_MARKETING_DISCOUNT_RATE}% off when you agree to marketing / portfolio usage.`,
      earlyTitle: 'Early booking discount',
      earlyBody: 'Automatically applies when the selected shoot date is at least 6 months away from today.',
      earlyPendingNoDate: 'Select the shoot date to check this benefit.',
      earlyPendingDate: `Available for bookings made ${WEDDING_EARLY_BOOKING_MONTHS} months or more in advance.`,
      earlyActive: `Scheduled · ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% off`,
      marketingTitle: 'Marketing consent discount',
      marketingBody: 'Agree to website / SNS / portfolio usage and receive an additional wedding discount.',
      marketingPending: `Agree to receive an extra ${WEDDING_MARKETING_DISCOUNT_RATE}% off.`,
      marketingActive: `Scheduled · ${WEDDING_MARKETING_DISCOUNT_RATE}% off`,
      refundTitle: 'Deposit refund guide',
      refundBody: 'Wedding deposit refunds are handled according to the cancellation timing below.',
      refundRanges: [
        '60+ days before the shoot: 100% refund',
        '59 to 30 days before: 70% refund',
        '29 to 14 days before: 50% refund',
        '13 to 7 days before: 30% refund',
        '6 days before to same day: no refund'
      ],
      refundSub: 'The refund is calculated based on the date when the cancellation request is received.',
      appliedLabel: 'Current estimated savings',
      marketingLabel: `[Optional] Agree to marketing / SNS / portfolio usage for an extra ${WEDDING_MARKETING_DISCOUNT_RATE}% wedding discount.`,
      marketingSub: 'If you agree, the final images may be used for Studio mean website, social media, and portfolio promotion.',
      reviewDiscounts: 'Applied discounts'
    };
  }
  if (state.lang === 'de') {
    return {
      benefitEyebrow: 'Wedding Benefit',
      benefitTitle: `Früh buchen und bis zu ${WEDDING_TOTAL_MAX_DISCOUNT_RATE}% Hochzeitsrabatt sichern.`,
      benefitBody: `Bei einer Reservierung mindestens ${WEDDING_EARLY_BOOKING_MONTHS} Monate im Voraus erhalten Sie ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% Rabatt. Mit Marketing-/Portfolio-Einwilligung kommen weitere ${WEDDING_MARKETING_DISCOUNT_RATE}% dazu.`,
      earlyTitle: 'Frühbucher-Rabatt',
      earlyBody: 'Wird automatisch angewendet, wenn der gewählte Shooting-Termin mindestens 6 Monate ab heute entfernt ist.',
      earlyPendingNoDate: 'Bitte zuerst das Shooting-Datum wählen.',
      earlyPendingDate: `Gilt bei Buchungen mindestens ${WEDDING_EARLY_BOOKING_MONTHS} Monate im Voraus.`,
      earlyActive: `Vorgemerkt · ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% Rabatt`,
      marketingTitle: 'Marketing-Einwilligungsrabatt',
      marketingBody: 'Bei Einwilligung für Website / SNS / Portfolio gibt es zusätzlich einen Hochzeitsrabatt.',
      marketingPending: `Mit Einwilligung zusätzliche ${WEDDING_MARKETING_DISCOUNT_RATE}% Rabatt.`,
      marketingActive: `Vorgemerkt · ${WEDDING_MARKETING_DISCOUNT_RATE}% Rabatt`,
      refundTitle: 'Info zur Anzahlung & Rückerstattung',
      refundBody: 'Für die Hochzeits-Anzahlung gelten je nach Stornozeitpunkt folgende Erstattungsstufen.',
      refundRanges: [
        'Ab 60 Tagen vor dem Shooting: 100% Rückerstattung',
        '59 bis 30 Tage vorher: 70% Rückerstattung',
        '29 bis 14 Tage vorher: 50% Rückerstattung',
        '13 bis 7 Tage vorher: 30% Rückerstattung',
        'Ab 6 Tagen vorher bis am Shootingtag: keine Rückerstattung'
      ],
      refundSub: 'Maßgeblich ist das Datum, an dem die Stornierungsanfrage bei uns eingeht.',
      appliedLabel: 'Aktuell geplanter Rabatt',
      marketingLabel: `[Optional] Marketing / SNS / Portfolio-Nutzung zustimmen und zusätzliche ${WEDDING_MARKETING_DISCOUNT_RATE}% Hochzeitsrabatt erhalten.`,
      marketingSub: 'Bei Zustimmung dürfen die finalen Bilder für die Website, Social Media und das Portfolio von Studio mean verwendet werden.',
      reviewDiscounts: 'Angewendete Rabatte'
    };
  }
  return {
    benefitEyebrow: 'Wedding Benefit',
    benefitTitle: `웨딩은 미리 예약하면 최대 ${WEDDING_TOTAL_MAX_DISCOUNT_RATE}%까지 할인됩니다.`,
    benefitBody: `촬영일이 오늘 기준 ${WEDDING_EARLY_BOOKING_MONTHS}개월 이상 남아 있으면 ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% 할인, 마케팅/포트폴리오 활용에 동의하면 추가 ${WEDDING_MARKETING_DISCOUNT_RATE}% 할인이 더해집니다.`,
    earlyTitle: '얼리 예약 할인',
    earlyBody: '선택한 촬영일이 오늘 기준 6개월 이상 남아 있으면 자동 적용됩니다.',
    earlyPendingNoDate: '촬영 날짜를 선택하면 적용 여부를 바로 확인할 수 있습니다.',
    earlyPendingDate: `촬영일이 ${WEDDING_EARLY_BOOKING_MONTHS}개월 이상 남아 있으면 적용됩니다.`,
    earlyActive: `적용 예정 · ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% 할인`,
    marketingTitle: '마케팅 동의 할인',
    marketingBody: '웹사이트 / SNS / 포트폴리오 활용에 동의하시면 웨딩 예약에 추가 할인이 적용됩니다.',
    marketingPending: `동의 시 추가 ${WEDDING_MARKETING_DISCOUNT_RATE}% 할인`,
    marketingActive: `적용 예정 · ${WEDDING_MARKETING_DISCOUNT_RATE}% 할인`,
    refundTitle: '예약금 환불 안내',
    refundBody: '웨딩 예약금은 취소 접수 시점에 따라 아래 기준으로 환불됩니다.',
    refundRanges: [
      '촬영일 60일 전까지: 100% 환불',
      '촬영일 59~30일 전: 70% 환불',
      '촬영일 29~14일 전: 50% 환불',
      '촬영일 13~7일 전: 30% 환불',
      '촬영일 6일 전부터 당일: 환불 불가'
    ],
    refundSub: '환불 금액은 실제 취소 요청이 접수된 날짜를 기준으로 계산됩니다.',
    appliedLabel: '현재 예상 할인',
    marketingLabel: `[선택] 마케팅/SNS/포트폴리오 활용 동의 시 추가 ${WEDDING_MARKETING_DISCOUNT_RATE}% 할인`,
    marketingSub: '동의하시면 촬영 결과물을 Studio mean 웹사이트, SNS, 포트폴리오 홍보 용도로 활용할 수 있으며 웨딩 추가 할인도 함께 적용됩니다.',
    reviewDiscounts: '적용 할인'
  };
}

const COUNTRY_OPTIONS = [
  { code: 'KR', label: { ko: '한국', en: 'Korea', de: 'Korea' } },
  { code: 'DE', label: { ko: '독일', en: 'Germany', de: 'Deutschland' } },
  { code: 'JP', label: { ko: '일본', en: 'Japan', de: 'Japan' } },
  { code: 'CN', label: { ko: '중국', en: 'China', de: 'China' } },
  { code: 'US', label: { ko: '미국', en: 'USA', de: 'USA' } },
  { code: 'OTHER', label: { ko: '기타', en: 'Other', de: 'Andere' } }
];

const GROUP_META = {
  pass: {
    label: { ko: '여권/비자', en: 'Passport / Visa', de: 'Pass / Visum' },
    sub: {
      ko: '한국 여권, 독일 E-passbild, 해외 비자 사진',
      en: 'Korean passport, German E-passbild, visa photos',
      de: 'Koreanischer Pass, deutsches E-Passbild, Visafotos'
    }
  },
  /* 컬러프로필 = UI 전용 타일(사장님 2026-12-13, 2027-01-01 예약부터). 데이터 그룹은 prof — 프로필 타일에서는 빼서 시작가 €65 앵커를 지킨다.
     서버가 2026년엔 카탈로그에서 숨기므로 hideIfEmpty 가 시대 스위치. 연령·분위기·옵션·급행·재방문 할인 없음. */
  cp: {
    realGroup: 'prof',
    hideIfEmpty: true,
    productFilter: (product) => isColorProfile(product),
    label: { ko: '컬러프로필', en: 'Color Profile', de: 'Farbporträt' },
    sub: {
      ko: '이력서·자격증·학교 제출용 컬러 증명사진: 현장에서 바로 받아 가요',
      en: 'Colour ID-style portrait for CVs, certificates and school. Take it home the same visit',
      de: 'Porträt mit Farbhintergrund für Lebenslauf, Zertifikate und Schule – direkt vor Ort zum Mitnehmen'
    }
  },
  prof: {
    productFilter: (product) => !isColorProfile(product),
    label: { ko: '프로필', en: 'Profile', de: 'Profil' },
    sub: {
      ko: '개인 프로필, 키즈, 시니어: 한 사람이 주인공',
      en: 'Personal profile, kids, seniors. One person in focus',
      de: 'Persönliches Profil, Kinder, Senioren – eine Person im Mittelpunkt'
    }
  },
  /* 백일·돌 · 형제·자매 = UI 전용 타일 (사장님 2026-12-08). 데이터 그룹은 그대로(prof / stud) — productFilter 로 상품만 고른다.
     bizTrack 은 biz 타일만 쓴다. 가족사진은 프로필에 끼우지 않고 스튜디오로 안내(tileGuide). */
  /* 2027-01-01 예약부터 백일·돌 = 별도 라인(bdb/bd/bdp, stud 그룹 — 사장님 2026-12-09). 서버가 그 전엔 카탈로그에서 숨기므로
     '라인이 카탈로그에 있나'(hasBabyLineProducts)가 유일한 시대 스위치다. anyGroup = 데이터 그룹(prof/stud)을 가리지 않는다. */
  baby: {
    realGroup: 'prof',
    anyGroup: true,
    productFilter: (product) => (hasBabyLineProducts() ? BABY_LINE_PRODUCT_IDS : BABY_TILE_PRODUCT_IDS).includes(product.id),
    label: { ko: '백일 · 돌', en: '100 Days & 1st Birthday', de: '100 Tage & 1. Geburtstag' },
    sub: {
      ko: '아기 단독 촬영 · 형제 추가 가능. 가족사진은 스튜디오에서 함께 찍어요.',
      en: 'Baby-only session, siblings can be added. Family photos are taken in a Studio session.',
      de: 'Baby allein, Geschwister zubuchbar. Familienfotos im Studio-Shooting.'
    },
    subNext: {
      ko: '아기 단독 · 가족과 함께(3인 기준): 상차림·아기 한복 무료',
      en: 'Baby alone or with the family (3 people). Table setup & baby hanbok included',
      de: 'Baby allein oder mit Familie (3 Personen) – Tischaufbau & Baby-Hanbok inklusive'
    }
  },
  stud: {
    productFilter: (product) => product.id !== SIBLING_SESSION_PRODUCT_ID && !isBabyLineProduct(product),
    label: { ko: '스튜디오', en: 'Studio', de: 'Studio' },
    sub: {
      ko: '가족, 커플, 그룹: 2명 이상 함께 (백일·돌 가족사진은 상차림 무료)',
      en: 'Family, couple, group. Two or more people together (free table setup for 100-day / 1st birthday)',
      de: 'Familie, Paar, Gruppe – ab zwei Personen (Tischdeko zum 100. Tag / 1. Geburtstag gratis)'
    },
    subNext: {
      ko: '가족, 커플, 그룹: 2명 이상 함께 (백일·돌은 "백일 · 돌"에서 예약해 주세요)',
      en: 'Family, couple, group. Two or more people together (for 100-day / 1st birthday, see "100 Days & 1st Birthday")',
      de: 'Familie, Paar, Gruppe – ab zwei Personen (100. Tag / 1. Geburtstag bitte unter „100 Tage & 1. Geburtstag")'
    }
  },
  sib: {
    realGroup: 'stud',
    hideIfEmpty: true,   // 상품 'sib' 을 상품설정 시트에 넣기 전엔 타일을 숨긴다
    productFilter: (product) => product.id === SIBLING_SESSION_PRODUCT_ID,
    label: { ko: '형제 · 자매', en: 'Siblings', de: 'Geschwister' },
    sub: {
      ko: '아이들끼리만 함께 찍는 세션 (모두 만 2세 ~ 만 13세)',
      en: 'A session just for the kids together (all aged 2 to 13)',
      de: 'Ein Shooting nur für die Kinder (alle zwischen 2 und 13 Jahren)'
    }
  },
  snap: {
    label: { ko: '야외/홈스냅', en: 'Outdoor/Home', de: 'Outdoor/Home' },
    sub: {
      ko: '야외 또는 홈스냅, 커플, 가족, 백일/돌 스냅',
      en: 'Outdoor or home snap, couples, families, baby sessions',
      de: 'Outdoor oder Home-Shooting, Paare, Familien, Baby-Sessions'
    }
  },
  wed: {
    label: { ko: '프리웨딩 (커플 화보)', en: 'Pre-Wedding (Couple Shoot)', de: 'Pre-Wedding (Paarshooting)' },
    sub: {
      ko: '결혼 전에 찍는 커플 컨셉 화보입니다. 결혼식 당일 촬영은 "웨딩·가족 행사"에서 예약해 주세요.',
      en: 'A styled couple shoot before your wedding day. For wedding-day coverage, choose "Wedding & Family Events".',
      de: 'Ein Paarshooting vor der Hochzeit. Für die Begleitung am Hochzeitstag bitte "Hochzeit & Familienfeiern" wählen.'
    }
  },
  // famevt/b2b는 UI 전용 타일 — 실제 데이터 그룹은 'biz' (realGroup). 백엔드/상품 시맨틱 불변.
  famevt: {
    realGroup: 'biz',
    label: { ko: '웨딩 · 가족 행사', en: 'Wedding & Family Events', de: 'Hochzeit & Familienfeiern' },
    sub: {
      ko: '결혼식(암트) 당일, 피로연·파티, 돌잔치: 행사 현장을 촬영합니다.',
      en: 'Civil wedding day, reception or party, first-birthday (dol). We cover your event as it happens.',
      de: 'Standesamtliche Trauung, Empfang oder Party, Familienfeiern. Wir begleiten Ihr Fest vor Ort.'
    }
  },
  b2b: {
    realGroup: 'biz',
    consultOnly: true,
    label: { ko: '기업 · 단체 촬영 (B2B)', en: 'Business & Corporate (B2B)', de: 'Business & Firmen (B2B)' },
    sub: {
      ko: '기업 행사, 공연·전시, 출장 촬영(임직원 프로필·공간·제품): 상담 후 맞춤 견적을 드립니다.',
      en: 'Corporate events, performances & exhibitions, on-site shoots (staff portraits, spaces, products). Custom quote after a short consultation.',
      de: 'Firmenevents, Auftritte & Ausstellungen, Vor-Ort-Shootings (Mitarbeiterporträts, Räume, Produkte). Individuelles Angebot nach kurzer Beratung.'
    }
  }
};

const BABY_TILE_PRODUCT_IDS = ['pbus', 'pp'];   // 영유아 프로필은 Business 부터(Basic 불가)
/* 2027 백일·돌 라인 — 서버 BABY_LINE_PRODUCT_IDS_ / GROUP_BASE_PEOPLE_ 의 거울(기본 인원: 아기 단독 1, 베이직·플러스 3). */
const BABY_LINE_PRODUCT_IDS = ['bdb', 'bd', 'bdp'];
const BABY_LINE_BASE_PEOPLE = { bdb: 1, bd: 3, bdp: 3 };
function isBabyLineProduct(product = state.selectedProduct) { return BABY_LINE_PRODUCT_IDS.includes(product?.id); }
function hasBabyLineProducts() { return (state.init?.products || []).some((item) => isBabyLineProduct(item)); }
function getGroupBasePeople(item) { return item?.t === 'group' ? (BABY_LINE_BASE_PEOPLE[item.id] || 2) : 2; }
/* 인원 추가비 — 서버 calculateQuote_ 와 같은 식. 2027 예약부터(=라인이 카탈로그에 있으면) 총 5인 이상이면 추가비 10% 할인. */
function getExtraPeopleFee(item, people) {
  if (!item || !(item.t === 'group' || item.t === 'snap')) return 0;   // 마이리얼트립은 공개 카탈로그에 없다
  const extra = Math.max(0, people - getGroupBasePeople(item));
  const fee = extra * 30;
  return (hasBabyLineProducts() && people >= 5) ? Math.round(fee * 0.9 * 100) / 100 : fee;
}
const SIBLING_SESSION_PRODUCT_ID = 'sib';
function isKidsSession(product = state.selectedProduct) { return product?.id === SIBLING_SESSION_PRODUCT_ID; }
const COLOR_PROFILE_PRODUCT_ID = 'cp';
function isColorProfile(product = state.selectedProduct) {
  return product?.id === COLOR_PROFILE_PRODUCT_ID;
}
/* 야외 스냅의 도시·영상·추가 옵션(사장님 2026-12-31) — 서버 SNAP_CITY_·SNAP_VIDEO_·SNAP_EXTRAS_ 의 거울(게이트 check-outdoor-packages).
   도시 상품이 카탈로그에 있을 때만 장소부터 묻는다: 이 화면이 서버보다 먼저 나가면 예전 목록 그대로다. */
const SNAP_CITY_SLOT = { mz: 'snap_mz', hd: 'snap_hd' };
const SNAP_VIDEO = { opv: 'only', oprmv: 'only', opb: 'both', oprmb: 'both' };
const SNAP_EXTRAS = {
  ext30: { fee: 60, min: 30, items: ['ob', 'op', 'oprm', 'mz', 'opv', 'opb', 'oprmv', 'oprmb'] },
  pre3: { fee: 25, min: 0, items: ['ob', 'op', 'oprm', 'mz', 'hd', 'opb', 'oprmb'] },
  reel: { fee: 60, min: 0, items: ['op', 'oprm', 'mz', 'hd'] }
};
const SNAP_PLACES = ['ffm', 'mz', 'hd', 'home'];
function hasSnapPlaces() { return getInitProducts().some((item) => SNAP_CITY_SLOT[item.id]); }
function isSnapCity(product = state.selectedProduct) { return !!SNAP_CITY_SLOT[product?.id]; }
function isHomeShoot(product = state.selectedProduct) { return product?.g === 'snap' && state.snapPlace === 'home'; }
function isVideoOnly(product = state.selectedProduct) { return SNAP_VIDEO[product?.id] === 'only'; }
function snapBaseId(id) { return SNAP_VIDEO[id] ? id.slice(0, -1) : id || ''; }   // opv·opb → op
function getSnapExtra(key, item) { return SNAP_EXTRAS[key]?.items.includes(item?.id) ? SNAP_EXTRAS[key] : null; }
function slotGroupOf(product) { return SNAP_CITY_SLOT[product?.id] || (isOutdoorSnap(product) ? 'snap_out' : product?.g || ''); }   // 빈 시간을 묻는 묶음 — 도시는 이동 시간이, 야외는 해 지는 시각이 걸린다
function isOutdoorSnap(product = state.selectedProduct) { return product?.g === 'snap' && hasSnapPlaces() && !isHomeShoot(product); }
/* 촬영 장소 — 도시 상품은 정해져 있고, 나머지는 손님이 적은 곳 */
function getBookingPlace(product = state.selectedProduct) {
  return isSnapCity(product) ? look().place.at[product.id] : String(els.locationInput?.value || '').trim();
}
function calendarHintText() { return isOutdoorSnap() ? look().place.days[state.selectedProduct.id] || look().place.days.ffm : getCopy().calendarLoadedHint; }
const EVENT_PRODUCT_CATEGORIES = [
  {
    key: 'civil',
    track: 'famevt',
    title: { ko: '암트 결혼식 (본식)', en: 'Civil wedding ceremony', de: 'Standesamtliche Trauung' },
    sub: { ko: '결혼식 당일, 암트(관청)에서 진행되는 본식을 촬영합니다.', en: 'We photograph your civil ceremony on the wedding day itself.', de: 'Wir fotografieren Ihre standesamtliche Trauung am Hochzeitstag.' }
  },
  {
    key: 'wedparty',
    track: 'famevt',
    title: { ko: '웨딩 피로연 · 파티', en: 'Wedding reception & party', de: 'Hochzeitsempfang & Party' },
    sub: { ko: '본식 후 이어지는 식사 자리나 파티까지 함께 촬영합니다.', en: 'Coverage that continues into your dinner, reception or party after the ceremony.', de: 'Begleitung beim Essen, Empfang oder der Party nach der Trauung.' }
  },
  {
    key: 'family',
    track: 'famevt',
    title: { ko: '돌잔치 / 가족 파티', en: 'First birthday & family party', de: 'Dol & Familienfeier' },
    sub: { ko: '돌잔치, 생일, 가족 모임을 찍습니다.', en: 'First birthdays (dol), birthdays and family gatherings.', de: 'Erster Geburtstag (Dol), Geburtstage und Familienfeiern.' }
  },
  {
    key: 'private',
    track: 'b2b',
    title: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
    sub: { ko: '공연, 전시, 커뮤니티 행사, 개인 이벤트입니다.', en: 'Performances, exhibitions, community events and private events.', de: 'Auftritte, Ausstellungen, Community-Events und private Veranstaltungen.' }
  },
  {
    key: 'corporate',
    track: 'b2b',
    title: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
    sub: { ko: '세미나, 컨퍼런스, 브랜드 행사, 사내 행사입니다.', en: 'Seminars, conferences, brand events and company gatherings.', de: 'Seminare, Konferenzen, Brand Events und Firmenfeiern.' }
  }
];

const EVENT_PRODUCT_SECTIONS = [
  {
    key: 'civil-core',
    category: 'civil',
    title: { ko: '암트 결혼식만', en: 'Ceremony only', de: 'Nur Trauung' },
    sub: { ko: '암트 결혼식만 진행하는 기본 구성입니다.', en: 'Coverage for the civil ceremony only.', de: 'Begleitung nur für die standesamtliche Trauung.' },
    ids: ['amtp', 'amtv']
  },
  {
    key: 'civil-after',
    category: 'wedparty',
    title: { ko: '본식 + 피로연 / 파티', en: 'Ceremony + reception / party', de: 'Trauung + Empfang / Party' },
    sub: { ko: '본식부터 이어지는 자리까지 하루를 함께 기록합니다.', en: 'We stay with you from the ceremony into the celebration.', de: 'Wir begleiten Sie von der Trauung bis in die Feier.' },
    ids: ['amtpr', 'amtvr', 'amtpp', 'amtvp']
  },
  {
    key: 'family',
    category: 'family',
    title: { ko: '돌잔치 / 가족 파티', en: 'First birthday & family party', de: 'Dol & Familienfeier' },
    sub: { ko: '돌상, 케이크, 가족 단체사진, 행사 순간들을 담습니다.', en: 'Dol table, cake, family group shots and the moments in between.', de: 'Dol-Tisch, Kuchen, Familienfotos und die Momente dazwischen.' },
    ids: ['dolp', 'evp', 'evv']
  },
  {
    key: 'private',
    category: 'private',
    title: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
    sub: { ko: '공연, 전시, 커뮤니티 행사, 개인 이벤트를 위한 맞춤 견적입니다.', en: 'Custom quotes for performances, exhibitions, community events and private events.', de: 'Individuelle Angebote für Auftritte, Ausstellungen, Community-Events und private Veranstaltungen.' },
    ids: ['evp', 'evv', 'biz']
  },
  {
    key: 'corporate',
    category: 'corporate',
    title: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
    sub: { ko: '세미나, 컨퍼런스, 브랜드 행사, 사내 행사를 위한 맞춤 견적입니다.', en: 'Custom quotes for seminars, conferences, brand events and company gatherings.', de: 'Individuelle Angebote für Seminare, Konferenzen, Brand Events und Firmenfeiern.' },
    ids: ['evp', 'evv', 'biz']
  }
];

const EVENT_PRODUCT_CATEGORY_OVERRIDES = {
  family: {
    evp: {
      title: { ko: '가족 파티 사진 (맞춤 상담)', en: 'Family party photo (custom)', de: 'Familienfeier Foto (individuell)' },
      kicker: { ko: '2시간 초과 · 대규모', en: 'Longer or larger events', de: 'Längere / größere Feiern' },
      summary: { ko: '2시간이 넘거나 인원·장소가 큰 파티는 내용을 보고 견적을 드립니다.', en: 'For parties longer than 2 hours or with many guests. We quote after checking the details.', de: 'Für längere Feiern oder viele Gäste. Angebot nach Absprache.' }
    },
    evv: {
      title: { ko: '가족 파티 영상 (맞춤 상담)', en: 'Family party video (custom)', de: 'Familienfeier Video (individuell)' },
      kicker: { ko: '돌잔치 / 가족 파티', en: 'Family party', de: 'Familienfeier' },
      summary: { ko: '행사 시간과 편집 범위를 확인한 뒤 견적을 드립니다.', en: 'We quote after checking event length and editing scope.', de: 'Angebot nach Dauer und Schnittumfang.' }
    },
    biz: {
      title: { ko: '돌잔치/가족 파티 상담', en: 'Family party consultation', de: 'Familienfeier Beratung' },
      kicker: { ko: '돌잔치 / 가족 파티', en: 'Family party', de: 'Familienfeier' },
      summary: { ko: '돌상/장소/진행 순서부터 정리', en: 'Start with setup, venue and schedule', de: 'Dekoration, Ort und Ablauf zuerst klären' }
    }
  },
  private: {
    evp: {
      title: { ko: '일반 행사 사진', en: 'General event photo', de: 'Event Foto' },
      kicker: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
      summary: { ko: '공연, 전시, 커뮤니티 행사, 개인 이벤트', en: 'Performance, exhibition, community event, private event', de: 'Auftritt, Ausstellung, Community-Event, private Veranstaltung' }
    },
    evv: {
      title: { ko: '일반 행사 영상', en: 'General event video', de: 'Event Video' },
      kicker: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
      summary: { ko: '촬영 시간과 편집 범위 확인 후 견적', en: 'Quote after hours and edit scope check', de: 'Angebot nach Dauer und Schnittumfang' }
    },
    biz: {
      title: { ko: '일반 행사 상담', en: 'General event consultation', de: 'Event Beratung' },
      kicker: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' }
    }
  },
  corporate: {
    evp: {
      title: { ko: '기업 행사 사진', en: 'Corporate event photo', de: 'Firmenevent Foto' },
      kicker: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
      summary: { ko: '세미나, 컨퍼런스, 브랜드 행사, 사내 행사', en: 'Seminar, conference, brand event, company gathering', de: 'Seminar, Konferenz, Brand Event, Firmenfeier' }
    },
    evv: {
      title: { ko: '기업 행사 영상', en: 'Corporate event video', de: 'Firmenevent Video' },
      kicker: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
      summary: { ko: '촬영 시간과 편집 범위 확인 후 견적', en: 'Quote after hours and edit scope check', de: 'Angebot nach Dauer und Schnittumfang' }
    },
    biz: {
      title: { ko: '기업 행사 상담', en: 'Corporate event consultation', de: 'Firmenevent Beratung' },
      kicker: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
      summary: { ko: '행사 규모와 납품 목적부터 정리', en: 'Start with event scale and delivery goals', de: 'Umfang und Lieferziel zuerst klären' }
    }
  }
};

const EVENT_PRODUCT_CARD_META = {
  biz: {
    title: { ko: '상담 먼저', en: 'Consultation first', de: 'Beratung zuerst' },
    kicker: { ko: '맞춤 상담', en: 'Custom', de: 'Individuell' },
    type: { ko: '사진 · 영상 · 사진+영상', en: 'Photo · Video · Hybrid', de: 'Foto · Video · Hybrid' },
    summary: { ko: '어떤 상품이 맞을지 애매할 때', en: 'For requests that need sorting first', de: 'Wenn der Umfang zuerst geklärt werden soll' }
  },
  amtp: {
    title: { ko: '암트 결혼식 사진', en: 'Civil wedding photo', de: 'Standesamt Foto' },
    kicker: { ko: '암트 결혼식만', en: 'Ceremony only', de: 'Nur Trauung' },
    type: { ko: '사진', en: 'Photo', de: 'Foto' },
    summary: { ko: '90분 · 원본 전체 · 보정본 15장', en: '90 min · all originals · 15 retouched', de: '90 Min. · alle Originale · 15 retuschiert' }
  },
  dolp: {
    title: { ko: '돌잔치/가족파티 사진', en: 'Family party photo', de: 'Familienfeier Foto' },
    kicker: { ko: '돌잔치 / 가족 파티', en: 'Family party', de: 'Familienfeier' },
    type: { ko: '사진', en: 'Photo', de: 'Foto' },
    summary: { ko: '2시간 · 원본 전체 · 보정본 15장', en: '2h · all originals · 15 retouched', de: '2 Std. · alle Originale · 15 retuschiert' }
  },
  amtv: {
    title: { ko: '암트 결혼식 영상', en: 'Civil wedding video', de: 'Standesamt Video' },
    kicker: { ko: '암트 결혼식만', en: 'Ceremony only', de: 'Nur Trauung' },
    type: { ko: '영상', en: 'Video', de: 'Video' },
    summary: { ko: '동선 확인 후 견적', en: 'Quote after schedule check', de: 'Angebot nach Ablaufprüfung' }
  },
  amtpr: {
    title: { ko: '피로연 포함 사진', en: 'Reception photo', de: 'Empfang Foto' },
    kicker: { ko: '암트 + 피로연', en: 'Ceremony + reception', de: 'Trauung + Empfang' },
    type: { ko: '사진', en: 'Photo', de: 'Foto' },
    summary: { ko: '간단한 식사/축하 자리까지', en: 'For a simple reception after the ceremony', de: 'Für kleinen Empfang nach der Trauung' }
  },
  amtvr: {
    title: { ko: '피로연 포함 영상', en: 'Reception video', de: 'Empfang Video' },
    kicker: { ko: '암트 + 피로연', en: 'Ceremony + reception', de: 'Trauung + Empfang' },
    type: { ko: '영상', en: 'Video', de: 'Video' },
    summary: { ko: '동선과 편집 범위 확인 후 견적', en: 'Quote after route and edit scope check', de: 'Angebot nach Ablauf und Schnittumfang' }
  },
  amtpp: {
    title: { ko: '파티 포함 사진', en: 'Party photo', de: 'Party Foto' },
    kicker: { ko: '암트 + 파티', en: 'Ceremony + party', de: 'Trauung + Party' },
    type: { ko: '사진', en: 'Photo', de: 'Foto' },
    summary: { ko: '리셉션/파티까지 길게 기록', en: 'Longer coverage through reception or party', de: 'Längere Begleitung bis Empfang oder Party' }
  },
  amtvp: {
    title: { ko: '파티 포함 영상', en: 'Party video', de: 'Party Video' },
    kicker: { ko: '암트 + 파티', en: 'Ceremony + party', de: 'Trauung + Party' },
    type: { ko: '영상', en: 'Video', de: 'Video' },
    summary: { ko: '행사 규모와 편집 범위 확인 후 견적', en: 'Quote after event scale and edit scope check', de: 'Angebot nach Umfang und Schnittumfang' }
  },
  evp: {
    title: { ko: '행사 사진', en: 'Event photo', de: 'Event Foto' },
    kicker: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
    type: { ko: '사진', en: 'Photo', de: 'Foto' },
    summary: { ko: '돌잔치, 기업행사, 공연, 파티', en: 'Birthday, corporate, performance, party', de: 'Geburtstag, Firma, Auftritt, Party' }
  },
  evv: {
    title: { ko: '행사 영상', en: 'Event video', de: 'Event Video' },
    kicker: { ko: '일반 행사', en: 'General event', de: 'Allgemeines Event' },
    type: { ko: '영상', en: 'Video', de: 'Video' },
    summary: { ko: '촬영 시간과 편집 범위 확인 후 견적', en: 'Quote after hours and edit scope check', de: 'Angebot nach Dauer und Schnittumfang' }
  }
};

const OPTION_META = {
  dog: {
    groups: ['stud', 'snap'],
    label: { ko: '반려동물 (+€15)', en: 'Pet (+€15)', de: 'Haustier (+15 €)' }
  },
  bg: {
    groups: ['prof', 'stud'],
    label: { ko: '배경 추가 (+€20)', en: 'Extra background (+€20)', de: 'Zusätzlicher Hintergrund (+20 €)' }
  },
  outfit: {
    groups: ['prof', 'stud', 'snap'],
    label: { ko: '의상 추가 (+€20)', en: 'Extra outfit (+€20)', de: 'Extra Outfit (+20 €)' }
  },
  /* 프리웨딩 영상(2026-12-09) — 3분 하이라이트 +€300, Plus·Premium. 2026 예약 Premium 은 영상 포함이라 안 판다(서버 getWeddingVideoOptionFee_). */
  video: {
    groups: ['wed'],
    label: { ko: '3분 하이라이트 영상 (+€300)', en: '3-min highlight video (+€300)', de: '3-Min.-Highlight-Video (+300 €)' }
  },
  /* 급행(2026-09-29) — 요금은 상품마다 다르다(상품가 × expressRate%). 라벨의 금액은 optionLabelFor 가 붙인다.
     서버 calculateQuote_ 가 정본이고, 판매 대상이 아니면 서버가 키를 지운다. */
  express: {
    groups: ['prof', 'stud', 'snap', 'wed'],
    label: { ko: '급행: 원본 3일, 보정 3일', en: 'Express: originals in 3 days, retouching in 3 days', de: 'Express: Originale in 3 Tagen, Retusche in 3 Tagen' }
  },
  /* 야외 스냅 추가 옵션 — 금액과 파는 상품은 SNAP_EXTRAS */
  ext30: {
    groups: ['snap'],
    label: { ko: '30분 연장', en: 'Add 30 minutes', de: '30 Minuten verlängern' },
    note: { ko: '한 곳을 더 들르거나 여유 있게 찍습니다.', en: 'Time for one more spot, or for a slower pace.', de: 'Zeit für einen weiteren Ort oder für mehr Ruhe.' }
  },
  pre3: {
    groups: ['snap'],
    label: { ko: '당일 미리보기 3장', en: '3 preview photos the same evening', de: '3 Vorschaufotos am selben Abend' },
    note: { ko: '저희가 고른 3장을 보정해 촬영한 날 저녁까지 보내 드립니다.', en: 'We pick 3 photos, retouch them and send them by the evening of your shoot.', de: 'Wir suchen 3 Fotos aus, bearbeiten sie und senden sie Ihnen noch am selben Abend.' }
  },
  reel: {
    groups: ['snap'],
    label: { ko: '세로 릴스 30초', en: '30-second vertical reel', de: '30-sekündiges Hochkant-Reel' },
    note: { ko: '인스타그램에 올리기 좋은 짧은 영상 1편입니다. 촬영 후 3주 안에 보내 드립니다.', en: 'One short video made for Instagram, within 3 weeks of your shoot.', de: 'Ein kurzes Video für Instagram, innerhalb von 3 Wochen nach dem Shooting.' }
  }
};
/* 이 상품에 파는 옵션인가 — 서버도 같은 목록으로 거른다 */
function isOptionSold(key, product) {
  if (!product || !OPTION_META[key]?.groups.includes(product.g) || isColorProfile(product)) return false;
  if (SNAP_EXTRAS[key]) return hasSnapPlaces() && !!getSnapExtra(key, product);
  if (key === 'express') return getExpressFee(product) > 0;
  return key !== 'video' || getVideoOptionFee(product) > 0;
}

const WEDDING_VIDEO_OPTION_FEE = 300;
function getVideoOptionFee(item) {
  if (!item || item.g !== 'wed' || item.t === 'custom' || !(Number(item.p) > 0)) return 0;
  if (item.id === 'wprm' && Number(item.pNext) > 0) return 0;   // 2026 예약 Premium = 영상 포함 옛 상품(서버가 pNext 를 실을 때만)
  return WEDDING_VIDEO_OPTION_FEE;
}
/* 2027 새 가격 안내 — 서버 공개 카탈로그는 '지금 예약 가격'(2026-12-31까지 옛 가격)을 p 에, 시트 새 가격을 pNext 에 싣는다.
   해가 바뀌면 pNext 가 없어 저절로 사라진다(사장님 2026-12-09 "26년 12월 31일까지 예약 시 26년 가격"). */
function nextPriceNote(product) {
  if (!(Number(product?.pNext) > 0)) return '';
  const p = formatEuroAmount(Number(product.pNext));
  return state.lang === 'en' ? `From bookings made in 2027: €${p}`
    : state.lang === 'de' ? `Für Buchungen ab 2027: ${p} €`
      : `2027년 예약부터 €${p}`;
}
/* 급행 요금 — 서버 getExpressFeeForItem_ 와 같은 식(상품 목록가 × 요율%, 할인 전). 0 이면 판매하지 않는다. */
function getExpressFee(item) {
  if (!item || !OPTION_META.express.groups.includes(item.g) || isColorProfile(item) || SNAP_VIDEO[item.id]) return 0;   // 컬러프로필 = 현장 수령, 영상은 편집에 3주
  const p = Number(item.p || 0);
  if (!(p > 0) || item.t === 'custom' || isQuoteOnlyProduct(item)) return 0;
  if (state.init?.settings?.expressRate == null) return 0;   // 급행을 모르는 서버(배포 전·폴백) — 팔면 요금 없이 키만 저장된다
  const raw = String(state.init.settings.expressRate).trim();
  const rate = raw === '' ? 20 : Number(raw);
  if (!(rate > 0)) return 0;
  return roundCurrency(p * rate / 100);
}
function ymdLabel(ymd) { return ymd ? formatDateLabel(ymd, true) : ''; }
function optionLabelFor(key, item) {
  const meta = OPTION_META[key];
  const label = meta ? (meta.label[state.lang] || meta.label.ko) : key;
  const fee = key === 'express' ? getExpressFee(item) : getSnapExtra(key, item)?.fee || 0;
  return fee > 0 ? `${label} (+${priceText(fee)})` : label;
}

const BUSINESS_MODE_META = [
  { key: 'photo', label: { ko: '행사 사진', en: 'Event Photo', de: 'Event Foto' } },
  { key: 'video', label: { ko: '행사 영상', en: 'Event Video', de: 'Event Video' } },
  { key: 'hybrid', label: { ko: '사진+영상 (하이브리드)', en: 'Photo + Video (Hybrid)', de: 'Foto + Video (Hybrid)' } }
];

const BUSINESS_HOURS_META = [2, 3, 4, 5, 6, 7, 8];

const BUSINESS_VIDEO_EDIT_META = [
  { key: 'raw', label: { ko: '촬영만 · 원본 제공', en: 'Raw Footage Only', de: 'Nur Aufnahme / Rohmaterial' } },
  { key: 'basic', label: { ko: '기본 편집 · 2~5분', en: 'Basic Edit · 2–5 min', de: 'Basis-Schnitt · 2–5 Min.' } },
  { key: 'full', label: { ko: '풀 편집 · 10분 이상', en: 'Full Edit · 10+ min', de: 'Vollschnitt · 10+ Min.' } }
];

const BUSINESS_ADDON_META = [
  { key: 'sns', label: { ko: 'SNS 숏폼 요청', en: 'SNS Short Form Request', de: 'SNS Kurzformat Anfrage' } },
  { key: 'rush', label: { ko: '긴급 납품 요청', en: 'Rush Delivery Request', de: 'Express-Lieferung Anfrage' } },
  { key: 'branding', label: { ko: '자막/로고/BGM 요청', en: 'Subtitle / Logo / BGM Request', de: 'Untertitel / Logo / BGM Anfrage' } }
];

// 행사/기업 촬영 가격은 상담 후 견적으로만 안내한다 — 단가표를 프론트 번들에 싣지 않는다 (roadmap #10 Phase 1).

const AGE_META = [
  { key: 'baby', label: { ko: '영유아', en: 'Infant', de: 'Kleinkind' } },
  { key: 'kids', label: { ko: '키즈 (-€10)', en: 'Kids (-€10)', de: 'Kinder (−10 €)' } },
  { key: 'adult', label: { ko: '성인', en: 'Adult', de: 'Erwachsene' } },
  { key: 'senior', label: { ko: '시니어', en: 'Senior', de: 'Senior' } }
];

const BABY_TYPE_META = [
  { key: 'infant', label: { ko: '일반 영유아', en: 'No special occasion', de: 'Ohne besonderen Anlass' } },
  { key: 'baekil', label: { ko: '백일', en: '100 Days', de: '100 Tage' } },
  { key: 'dol', label: { ko: '돌', en: '1st Birthday', de: '1. Geburtstag' } }
];

const BG_META = [
  { key: 'white', color: '#f6f4ef', label: { ko: '화이트', en: 'White', de: 'Weiß' } },
  { key: 'grey', color: '#d9d9d6', label: { ko: '그레이', en: 'Gray', de: 'Grau' } },
  { key: 'black', color: '#2d2a26', label: { ko: '블랙', en: 'Black', de: 'Schwarz' } },
  { key: 'beige', color: '#d9c3a3', label: { ko: '베이지', en: 'Beige', de: 'Beige' } },
  { key: 'pink', color: '#efc9d1', label: { ko: '핑크', en: 'Pink', de: 'Pink' } },
  { key: 'sky', color: '#c9dff2', label: { ko: '하늘색', en: 'Sky blue', de: 'Himmelblau' } }
];

const BG_REC_META = {
  white: {
    outfits: {
      ko: '올 화이트, 데님, 파스텔톤, 블랙',
      en: 'All white, denim, pastel tones, black',
      de: 'Ganz in Weiß, Denim, Pastelltöne, Schwarz'
    },
    desc: {
      ko: '가장 깨끗하고 화사한 느낌. 광고나 프로필 사진의 정석입니다.',
      en: 'The cleanest and brightest mood. A classic choice for advertising or profile photos.',
      de: 'Der sauberste und hellste Look. Ein Klassiker für Werbe- oder Profilfotos.'
    },
    guide: {
      ko: 'Classic & Clean',
      en: 'Classic & Clean',
      de: 'Klassisch & Clean'
    }
  },
  grey: {
    outfits: {
      ko: '무채색(블랙/화이트), 네이비, 버건디',
      en: 'Monotones (black/white), navy, burgundy',
      de: 'Monotöne (Schwarz/Weiß), Navy, Bordeaux'
    },
    desc: {
      ko: '도회적이고 지적인 분위기. 비즈니스 프로필에 잘 어울립니다.',
      en: 'Urban and intelligent mood. Works especially well for business profiles.',
      de: 'Urban und intelligent. Besonders passend für Business-Profile.'
    },
    guide: {
      ko: 'Classic & Clean',
      en: 'Classic & Clean',
      de: 'Klassisch & Clean'
    }
  },
  black: {
    outfits: {
      ko: '블랙, 다크 그레이, 골드/실버 포인트',
      en: 'Black, dark grey, gold/silver accents',
      de: 'Schwarz, Dunkelgrau, Gold-/Silber-Akzente'
    },
    desc: {
      ko: '시크하고 고급스러운 느낌. 인물의 윤곽과 표정에 집중하기 좋습니다.',
      en: 'Chic and luxurious. Great for emphasizing facial lines and expressions.',
      de: 'Schick und hochwertig. Ideal, um Konturen und Ausdruck zu betonen.'
    },
    guide: {
      ko: 'Classic & Clean',
      en: 'Classic & Clean',
      de: 'Klassisch & Clean'
    }
  },
  beige: {
    outfits: {
      ko: '브라운, 아이보리, 웜톤 그린',
      en: 'Brown, ivory, warm green tones',
      de: 'Braun, Elfenbein, warme Grüntöne'
    },
    desc: {
      ko: '따뜻하고 부드러운 감성. 자연스러운 라이프스타일 컷에 추천합니다.',
      en: 'Warm and soft. Recommended for natural lifestyle-style portraits.',
      de: 'Warm und weich. Ideal für natürliche Lifestyle-Aufnahmen.'
    },
    guide: {
      ko: 'Warm & Natural',
      en: 'Warm & Natural',
      de: 'Warm & Natürlich'
    }
  },
  pink: {
    outfits: {
      ko: '화이트, 라이트 그레이, 진한 로즈',
      en: 'White, light grey, deep rose',
      de: 'Weiß, Hellgrau, dunkles Rosé'
    },
    desc: {
      ko: '사랑스럽고 로맨틱한 연출. 소품을 활용한 컨셉 촬영에 좋습니다.',
      en: 'Lovely and romantic. Great for styled sessions with props.',
      de: 'Lieblich und romantisch. Passt gut zu Konzeptshootings mit Requisiten.'
    },
    guide: {
      ko: 'Cool & Fresh',
      en: 'Cool & Fresh',
      de: 'Kühl & Frisch'
    }
  },
  sky: {
    outfits: {
      ko: '화이트, 레몬 옐로우, 네이비',
      en: 'White, lemon yellow, navy',
      de: 'Weiß, Zitronengelb, Navy'
    },
    desc: {
      ko: '청량하고 깨끗한 이미지. 여름 시즌이나 스포티한 컨셉에 잘 어울립니다.',
      en: 'Clear and refreshing. Fits summer or sporty concepts very well.',
      de: 'Klar und frisch. Passt besonders gut zu sommerlichen oder sportlichen Konzepten.'
    },
    guide: {
      ko: 'Cool & Fresh',
      en: 'Cool & Fresh',
      de: 'Kühl & Frisch'
    }
  }
};

const SURVEY_META = [
  { key: 'clean', label: { ko: '깔끔/모던', en: 'Clean / Modern', de: 'Sauber / Modern' } },
  { key: 'warm', label: { ko: '따뜻/자연', en: 'Warm / Natural', de: 'Warm / Natürlich' } },
  { key: 'pro', label: { ko: '전문/포멀', en: 'Professional / Formal', de: 'Professionell / Formal' } },
  { key: 'unique', label: { ko: '트렌디/유니크', en: 'Trendy / Unique', de: 'Trendy / Einzigartig' } },
  { key: 'baby', label: { ko: '백일/돌', en: 'Baby / Birthday', de: 'Baby / Geburtstag' } }
];

const COPY = {
  ko: {
    heroTitle: '예약하기',
    hero: '원하시는 촬영 종류와 일정을 선택한 뒤 예약 정보를 입력해 주세요.',
    loadingCopy: '예약 페이지를 준비하고 있습니다.',
    noticeTitle: '공지사항',
    closureTitle: '한국 일정으로 잠시 쉬어갑니다',
    closureBody: '2026년 10월 21일(수)부터 11월 25일(수)까지는 한국 일정으로 스튜디오 촬영이 어렵습니다.',
    closureMeta: '11월 26일(목)부터 정상 촬영을 재개합니다. 그 이후 일정은 지금도 예약·문의하실 수 있어요.',
    promoHighlightEyebrow: 'Studio mean 시즌 이벤트',
    promoHighlightTitle: '시즌 이벤트',
    promoHighlightBody(names) {
      return names
        ? `${names} 예약을 전용 이벤트 페이지에서 바로 진행하실 수 있습니다.`
        : '전용 이벤트 페이지에서 일정과 패키지를 보고 바로 예약하실 수 있습니다.';
    },
    promoHighlightState: '예약 가능',
    promoHighlightNamesLabel: '패키지',
    promoHighlightPeriodLabel: '기간',
    promoHighlightButton: '이벤트 예약하기',
    promoHighlightButtonSub: '패키지·일정 보기',
    consultationCtaTitle: '상담이 필요한 촬영은 먼저 알려주세요',
    consultationCtaBody: '웨딩, 기업행사, 영상 촬영, 방문/전화 상담은 상담 설문으로 일정과 촬영 범위를 보내 주세요.',
    consultationCtaMeta: '내용 확인 후 견적과 실제 예약 전환을 안내드립니다.',
    consultationCtaButton: '상담 설문 작성하기',
    quoteConsultationCopy: '일정, 장소, 촬영 범위를 먼저 정리하면 더 정확한 견적과 상담 예약을 바로 받을 수 있습니다.',
    quoteConsultationButton: '상담 설문으로 이동',
    groupMetaPriceLabel: '시작가',
    groupMetaDurationLabel: '소요',
    groupMetaDeliveryLabel: '전달',
    groupMetaPlaceLabel: '장소',
    step1Title: '1. 촬영 종류 선택',
    step2Title: '2. 세부 상품 선택',
    step3Title: '3. 날짜 및 시간 선택',
    step4Title: '4. 시간 선택',
    step5Title: '4. 예약 정보',
    groupHelp: '먼저 촬영 종류를 선택해 주세요.',
    initSuccess: '촬영 종류를 선택해 주세요.',
    step2Hint: '세부 내용을 선택해 주세요.',
    loadCalendar: '달력을 불러오는 중입니다.',
    calendarLoaded: '예약 가능한 날짜를 확인해 주세요.',
    calendarFail: '달력 조회 실패',
    slotHintEmpty: '날짜를 선택하면 예약 가능 시간이 표시됩니다.',
    noSlots: '예약 가능한 시간이 없습니다.',
    invalidForm: '이름, 연락처, 이메일은 필수입니다.',
    submitDone: '예약 신청이 정상적으로 접수되었습니다.',
    submitCardTitle: '예약 신청이 접수되었습니다.',
    submitCardCopy: '확인 메일을 보내드렸습니다. 관리자 확인 후 순차적으로 안내드립니다.',
    voucherPromoTitle: '소중한 추억을 선물하세요 ',
    voucherPromoBody: '사랑하는 분께 Studio mean에서의 특별한 하루를 선물해 보세요. 기프트 바우처는 이메일 또는 인스타 DM으로 편하게 문의해 주세요.',
    voucherPromoCta: '기프트 바우처 문의',
    submitCardName: '이름',
    submitCardEmail: '이메일',
    submitCardDateTime: '예약 일시',
    submitCardProduct: '상품',
    submitCardPrice: '예상 금액',
    submitCardNote: '메일이 보이지 않으면 스팸함도 함께 확인해 주세요.',
    submitCardReturn: '재촬영 할인 대상 예약으로 접수되었습니다.',
    submitCardAction: '새 예약 시작',
    submitFail: '예약 제출 실패',
    /* 통신 오류 문구 — api-core 의 err.code 로 찾는다(SERVER 는 서버 메시지를 그대로 쓴다). */
    apiError: {
      TIMEOUT: '서버 응답이 너무 오래 걸립니다. 예약이 접수되었을 수 있으니 확인 메일을 먼저 확인해 주세요. 메일이 없으면 다시 제출해 주세요.',
      NETWORK: '서버 연결에 실패했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
      GATEWAY: '서버가 일시적으로 응답하지 못했습니다. 잠시 후 다시 시도해 주세요.'
    },
    productHelp: '상품을 선택하면 설명과 예약 가능 일정을 불러옵니다.',
    formHelp: '기본 예약 정보를 입력한 뒤 제출합니다.',
    earliestSlotTitle: '가장 빠른 날짜',
    earliestSlotLoading: '상품에 맞는 가장 빠른 예약 가능 시간을 찾고 있습니다.',
    earliestSlotEmpty: '현재 바로 안내할 수 있는 빠른 슬롯이 없습니다. 달력에서 다른 날짜를 확인해 주세요.',
    earliestSlotAction: '선택 후 바로 날짜와 시간을 이어서 고르실 수 있습니다.',
    generalTitle: '촬영 정보',
    generalCopy: '인원이나 옵션을 선택하면 예상 금액이 다시 계산됩니다.',
    passportTitle: '나라와 인원',
    passportCopy: '원하는 촬영국가와 인원 구성을 추가하면 국가별 추가 비용이 함께 반영됩니다.',
    passportHint: '기본 1개 국가는 포함되며, 추가 국가는 1개당 €5가 반영됩니다.',
    // 2026-10-06 정진호: 자녀 2명 한국+독일 · 부모 2명 독일인데 '4명 한국+독일' 한 구성으로 예약(예상 140, 실제 130)
    passportSplitHint: '가족마다 제출할 나라가 다르면 ‘구성 추가하기’로 나눠 주세요. 예를 들어 아이 2명은 한국과 독일, 부모 2명은 독일입니다.',
    passportFamilyHint: (rate, min) => `${min}인 이상 가족·단체는 ${rate}% 할인이 자동 적용됩니다(회사·기관 청구 건 제외).`,
    sameDayRebookNote: (rate) => `촬영 당일, 촬영을 마친 뒤 다음 촬영을 예약하시면 ${rate}% 할인이 자동 적용됩니다. 같은 이름과 연락처(전화 또는 이메일)로 예약해 주세요. 여권·비자 사진은 제외입니다.`,
    passportPeopleLabel: '인원수',
    peopleCustomPlaceholder: '6명 이상 직접입력',
    passportConfigLabel: '구성 {index}',
    passportConfigAdd: '구성 추가하기',
    passportCountryLabel: '제출할 나라',
    generalPeopleLabel: '인원',
    ageFieldLabel: '촬영 대상 연령',
    ageFieldHint: '영유아 만 0~2세, 키즈 만 3~13세, 성인 만 14~69세, 시니어 만 70세 이상',
    profileAgeLabel: '나이',
    profileAgePlaceholder: '예: 만 7세 / 72세',
    babyTypeFieldLabel: '백일/돌 구분',
    babyTypeHint: '분위기에서 백일/돌을 고르셨어요. 어느 쪽인지 선택해 주세요.',
    babyStudioUpsell: (price) => `가족사진도 찍으실 계획이면 <b>가족·커플 사진</b>으로 예약해 주세요. 프로필은 아기 혼자 찍는 구성이라, 가족이 함께 나온 사진을 보정하면 아기 외 한 분마다 €15가 추가됩니다. 스튜디오 Basic(€${price}, 2인 기준, 한 분 추가 €30)은 백일·돌 촬영을 45분 동안 하고, 상차림과 A4 인화가 포함되며, 가족사진과 아기 사진을 자유롭게 고르실 수 있습니다.`,
    siblingLabel: '형제 추가 (만 13세 이하)',
    siblingNone: '추가 안 함',
    siblingOption: (n, fee) => `${n}명 (+€${fee})`,
    siblingHint: '촬영 시간은 그대로예요. 형제 단독 보정 1장 · 함께 찍은 보정 1장 · 6x4 인화 1장 포함 (첫째 €35, 그다음부터 1명당 €30).',
    babyTileGuide: (price) => `<b>가족사진도 찍으실 계획이면 ‘가족·커플 사진’으로 예약해 주세요.</b><ul><li>가족이 함께 나온 사진도 추가 보정비가 없습니다.</li><li>스튜디오 Basic은 €${price}, 2인 기준이고 한 분 추가마다 €30입니다.</li><li>백일·돌 촬영은 45분 동안 하고, 상차림과 A4 인화가 포함됩니다.</li></ul>`,
    babyTileStudioBtn: '가족·커플 사진 보기',
    babyLineGuide: (pb, pbasic, pplus) => `<b>모든 백일·돌 상품에 상차림과 아기 한복이 무료로 포함됩니다.</b><ul><li>아기 단독 €${pb}: 아기 혼자 찍습니다. 보정본 3장, 인화 10×15 cm 3장</li><li>베이직 €${pbasic}: 아기와 보호자 2명. 가족 1장과 아기 4장 보정, 인화 A4 1장과 10×15 cm 4장, 돌잡이 소품</li><li>플러스 €${pplus}: 아기와 보호자 2명. 가족 2장과 아기 6장 보정, 인화 A4 2장과 10×15 cm 6장, 배경 2가지, 아기 의상 3벌</li></ul>A4로 인화할 사진은 사진을 고르실 때 정하시면 됩니다. 형제나 조부모 한 분 추가는 €30, 추가 보정은 1장 €15입니다.`,
    babyLineUpsell: (price) => `백일·돌 촬영이라면 <b>'백일 · 돌' 상품</b>을 추천드려요. 상차림·아기 한복이 무료이고, 베이직(€${price}, 3인 기준)은 가족사진까지 포함돼요. 프로필 상품에는 상차림·한복이 포함되지 않아요.`,
    babyLineBtn: '백일 · 돌 상품 보기',
    siblingTileGuide: '부모님이 함께 나오는 사진과 상차림은 없습니다. 만 2세가 안 된 아기나 백일·돌 아기가 있으면 ‘백일·돌 사진’이나 ‘가족·커플 사진’에서 예약해 주세요.',
    studioFamilyLabel: '가족 구성',
    studioFamilyPlaceholder: '예: 부모님 2명 + 아이 2명',
    kidsAgesLabel: '아이들 나이 (만 2~13세)',
    kidsAgesPlaceholder: '예: 만 4세, 만 7세',
    optionFieldLabel: '추가 옵션',
    reshootingTitle: '재촬영 약관 동의',
    passAddonTitle: '여권사진도 같이 찍기',
    passAddonCopy: '같은 날 여권사진도 찍습니다.',
    passAddonPeopleLabel: '여권사진 찍으실 인원',
    locationLabel: '희망 촬영 장소',
    locationPlaceholder: '예: 프랑크푸르트 뢰머, 마인 강변',
    businessLabel: '행사 상세 내용',
    bizModeLabel: '촬영 유형',
    bizHoursLabel: '촬영 시간',
    bizEditLabel: '영상 편집',
    bizAddonLabel: '추가 요청',
    bizAddonHelp: '추가 요청은 예약 접수 후 세부 내용에 따라 별도 비용이 안내될 수 있습니다.',
    businessPlaceholder: '예: 예상 인원, 행사 순서, 꼭 남기고 싶은 장면',
    surveyFieldLabel: '원하는 분위기',
    bgFieldLabel: '배경',
    nameLabel: '이름',
    phoneLabel: '연락처',
    emailLabel: '이메일',
    emailGmailHint: '사진 전달은 Google Drive 링크로 이루어지므로 <b>Gmail 주소</b>를 권장드립니다.',
    emailGmailWarn: 'Gmail이 아니면 Drive 링크 수신에 문제가 생길 수 있습니다. 가능하면 Gmail 주소를 사용해 주세요.',
    requiredInfoLabel: '필수 예약 정보',
    requiredInfoCopy: '이름, 연락처, 이메일만 먼저 입력하시면 예약을 계속 진행할 수 있습니다.',
    optionalInfoLabel: '선택 입력',
    optionalInfoCopy: '필요하실 때만 적어 주세요.',
    addressLabel: '주소 (인보이스용, 선택)',
    addressPlaceholder: '인보이스가 필요한 경우만 입력해 주세요',
    businessInvoiceLabel: '회사 이름으로 인보이스 받기',
    businessInvoiceSub: '회사, 프리랜서, 기관 이름으로 인보이스가 필요하실 때만 체크해 주세요.',
    businessInvoiceFieldsTitle: '인보이스 정보',
    businessInvoiceFieldsCopy: '인보이스에 들어갈 내용을 적어 주세요.',
    businessCompanyNameLabel: '사업자명 / 회사명',
    businessInvoiceEmailLabel: '인보이스 받을 이메일',
    businessCompanyAddressLabel: '사업자 주소',
    businessVatIdLabel: 'USt-IdNr. / VAT ID',
    businessInvoiceRefLabel: '주문번호 / 참조번호',
    payerNameLabel: '입금자명 (계좌이체 시)',
    payerNamePlaceholder: '통장에 적힌 이름 그대로',
    babyNameLabel: '아기 이름',
    babyNamePlaceholder: '',
    otherCountryLabel: '기타 국가명',
    otherCountryPlaceholder: '예: France',
    memoLabel: '요청사항',
    heardLabel: '어떻게 알고 오셨나요? (선택)',
    heardHint: '이 답은 통계에만 쓰고, 예약 정보에는 저장하지 않습니다.',
    heardOptions: { '': '선택해 주세요', insta: '인스타그램', threads: '스레드', google: '구글 검색·지도', blog: '네이버·블로그·커뮤니티', friend: '지인 소개', walkby: '지나가다가', back: '예전에 온 적이 있습니다', other: '기타' },
    refLabel: '원하시는 컷 (선택)',
    refHint: '인스타그램에서 마음에 드는 사진을 찾아 게시물 링크를 붙여 넣어 주세요. 참고해서 장소와 빛에 맞게 찍겠습니다. 예약한 뒤에 보내셔도 됩니다.',
    refBrowse: '@studio_mean 사진 보기',
    refHow: '게시물 아래 종이비행기를 누르면 ‘링크 복사’가 있습니다.',
    refTag: '원하는 컷',
    dressNote: (no) => `드레스 ${no}번을 입고 싶습니다.`,
    consentTitle: '표준 촬영 계약서 및 예약 조건',
    consentCopy: '예약을 완료하기 전 아래 표준 촬영 계약 조건을 확인해 주세요. 본 조건은 예약 시 선택 또는 입력한 촬영 상품, 일정, 장소, 비용, 납품 방식 및 별도 합의사항과 함께 적용됩니다.',
    requiredConsentLabel: '필수 동의',
    optionalConsentLabel: '선택 동의',
    selectAllLabel: '필수 항목 전체 선택',
    selectAllSub: '표준 계약 및 개인정보 필수 항목을 한 번에 체크합니다.',
    contractTerms: [
      { t: '계약 당사자', p: '촬영자: Studio mean<br>의뢰자: 예약 시 입력한 고객 정보 기준' },
      { t: '촬영 계약 내용', p: '본 계약은 예약 시 선택 또는 입력한 촬영 상품, 촬영일, 촬영 시간, 촬영 장소, 비용, 납품 방식 및 별도 요청사항을 기준으로 합니다.<br>Studio mean은 해당 예약 내용에 따라 촬영을 준비하고 진행합니다.<br>촬영 전 필요한 예식 순서, 동선, 현장 담당자 정보, 촬영 제한 사항 또는 장소 규정은 의뢰자가 사전에 공유해야 합니다.' },
      { t: '비용 및 결제', p: '모든 금액은 brutto 기준입니다.<br>계약금이 있는 상품의 경우 계약금 입금 후 예약이 확정됩니다.<br>잔금은 촬영 당일 또는 촬영 후 7일 이내, 원본 또는 결과물 전달 전까지 지급합니다.<br>세금 표기는 최종 Rechnung 기준으로 처리합니다.' },
      { t: '납품 및 원본 전달', p: '납품 내용과 방식은 선택한 상품 또는 별도 합의 내용을 기준으로 합니다.<br>원본 전달이 포함된 경우, 기술적으로 사용 가능한 촬영 원본 디지털 파일을 전달합니다.<br>테스트 컷, 심한 중복 컷, 초점 실패, 노출 실패, 카메라 오류 등 납품 가치가 없는 파일은 제외될 수 있습니다.<br>RAW 파일은 상품 또는 별도 합의에 포함된 경우에만 제공됩니다.<br>RAW 파일 전달이 포함된 경우, 저장매체는 의뢰자가 준비하며 수령은 방문 수령으로 진행합니다.' },
      { t: '포함되지 않는 항목', p: '각 상품에 기본 포함된 인화는 상품 설명에 표시된 만큼 제공됩니다. 별도 합의가 없는 한 상세 보정, 색감 보정본, 피부 보정, 합성, 앨범, <b>기본 포함분 외 추가 인화</b>, 영상 촬영, 영상 편집, 추가 촬영 시간, 별도 출장비, 주차비, 입장료, 장소 촬영 허가비는 포함되지 않습니다.' },
      { t: '취소 및 환불', storno: true, p: '촬영 30일 전까지 취소: 계약금 100% 환불<br>촬영 29~8일 전 취소: 계약금의 50% 환불<br>촬영 7~2일 전 취소: 계약금의 25% 환불<br>촬영 전날·당일 취소 또는 노쇼: 환불 불가<br>웨딩·프리웨딩 촬영에는 별도 환불 규정(촬영일 60/30/14/7일 기준)이 적용됩니다.' },
      { t: '저작권 및 이용권', p: '촬영물의 저작권 및 원저작권은 Studio mean에 있습니다.<br>고객은 전달받은 사진 또는 영상을 개인 보관, 가족 및 지인 공유, 개인 SNS 게시, 개인 인화 목적으로 사용할 수 있습니다.<br>상업적 사용, 재판매, 제3자 브랜드 또는 매체 제공, 대량 편집 및 2차 제작은 별도 서면 동의가 필요합니다.' },
      { t: '외부 공개 및 마케팅 사용', p: '본 표준 계약 동의에는 Studio mean이 식별 가능한 사진 또는 영상을 포트폴리오, SNS, 웹사이트, 광고 또는 홍보 자료로 사용하는 허락이 포함되지 않습니다.<br>외부 공개가 필요한 경우 별도 서면 동의를 받습니다.' },
      { t: '개인정보 및 보관', p: '개인정보와 이미지 파일은 예약, 계약 이행, 커뮤니케이션, 청구, 납품, 보관 목적에 한해 처리됩니다.<br>전달 파일은 납품 후 3개월 동안 보관될 수 있으며 이후 삭제될 수 있습니다.<br>보정 대상 사진 선택(셀렉)은 원본 전달일로부터 3개월 이내 접수 기준이며, 안내에도 불구하고 기한 내 접수되지 않으면 보관 파일은 삭제되고 보정 제공 의무는 종료됩니다.' }
    ],
    contractTermsSummary: '전체 계약 조건 보기',
    contractTermsSummaryHint: '필수 동의 전 필요한 경우 펼쳐서 확인해 주세요.',
    contractTermsLabel: '[필수] 표준 촬영 계약서 및 예약 조건에 동의합니다.',
    contractTermsSub: '예약 시 선택한 상품·일정·장소·비용과 위 표준 계약 조건이 함께 적용됩니다.',
    passConsentLabel: '[필수] 무구속 방문 예약 안내를 확인했고, 스튜디오 촬영에는 위 표준 촬영 조건이 적용되는 데 동의합니다.',
    passConsentSub: '예약은 무료이며, 계약은 스튜디오에서 촬영할 때 성립합니다.',
    widerrufSummary: '철회 안내 (Widerrufsbelehrung)',
    widerrufSummaryHint: '소비자는 계약 후 14일 안에 철회할 수 있습니다. 펼쳐서 전문과 서식을 확인해 주세요.',
    earlyStartGroupLabel: '철회기간 중 촬영',
    earlyStartCheckLabel: '[필수] 철회기간 중 촬영 시작 요청',
    earlyStartSub: '촬영일이 철회기간(14일) 안이라 이 요청이 있어야 예약할 수 있습니다. 더 먼 날짜를 고르시면 이 항목은 사라집니다.',
    earlyStartMissing: '철회기간 중 촬영 시작 요청에 체크해 주세요.',
    gdprLabel: '[필수] 개인정보가 예약, 결제, 촬영 진행, 파일 전달 목적으로 처리되는 것에 동의합니다.',
    gdprSub: '수집 항목은 예약·결제·촬영 진행·파일 전달에 필요한 범위로 한정되며, 별도 동의 없이 외부에 공개되지 않습니다.',
    aiLabel: '[필수] AI 보정 및 처리 안내에 동의합니다.',
    aiSub: '촬영본 보정과 결과물 제작 과정에서 AI 기반 도구가 보조적으로 활용될 수 있음을 안내합니다.',
    marketingLabel: '[선택] 마케팅/SNS/포트폴리오 활용에 동의합니다.',
    marketingSub: '촬영 결과물을 Studio mean의 웹사이트 및 SNS 홍보 용도로 활용하는 것에 동의합니다.',
    submitLabel: '예약 제출',
    submitLoading: '제출 중...',
    calendarPrompt: '상품을 먼저 선택하세요.',
    calendarEmpty: '상품 선택 후 달력을 불러옵니다.',
    calendarLoadedHint: '예약 가능 날짜를 선택해 주세요.',
    calendarMonthEmpty: '이 달에는 예약 가능한 날짜가 없어요. 다른 달을 확인해 주세요.',
    calendarMonthEmptyHint: '다른 달에서 예약 가능한 날짜를 선택해 주세요.',
    monthPrev: '이전 달',
    monthNext: '다음 달',
    slotPanelTitle: '예약 가능 시간',
    slotGridEmpty: '',
    selectProductDetailEmpty: '상품을 선택하면 설명과 예상 금액이 여기에 표시됩니다.',
    selectCategoryEmpty: '카테고리를 먼저 선택해 주세요.',
    noOptions: '추가 옵션이 없습니다.',
    noCalendar: '달력 데이터가 없습니다.',
    calendarLoadError: '달력을 불러오지 못했습니다.',
    peopleUnit: '명',
    reviewEmpty: '상품, 날짜, 시간이 선택되면 예약 요약이 표시됩니다.',
    reviewPrice: '예상 금액',
    reviewProduct: '상품',
    reviewDate: '날짜',
    reviewTime: '시간',
    reviewPeople: '인원',
    reviewCountries: '촬영 국가',
    reviewProfileAge: '나이',
    reviewStudioFamily: '가족 구성',
    reviewBusinessInvoice: '인보이스',
    reviewBusinessCompanyName: '사업자명',
    reviewBusinessInvoiceEmail: '인보이스 이메일',
    reviewBusinessCompanyAddress: '사업자 주소',
    reviewBusinessVatId: 'VAT 번호',
    reviewBusinessInvoiceRef: '참조번호',
    reviewPayerName: '입금자명',
    reviewOptions: '추가 옵션',
    reviewSurvey: '원하는 분위기',
    reviewLocation: '촬영 장소',
    reviewBusiness: '행사 상세',
    reviewBusinessPackage: '행사 패키지',
    reviewMemo: '요청사항',
    reviewMarketing: '마케팅 동의',
    countryRequired: '촬영 국가를 최소 1개 선택해 주세요.',
    locationRequired: '희망 촬영 장소를 입력해 주세요.',
    businessInvoiceRequired: '사업자용 인보이스를 선택한 경우 사업자명과 사업자 주소를 입력해 주세요.',
    businessInvoiceEmailInvalid: '인보이스 받을 이메일 주소를 확인해 주세요.',
    consentRequired: '필수 동의 항목을 체크해 주세요.',
    slotLoadingForDate: '{date} 기준 예약 가능 시간을 불러오는 중입니다.',
    slotLoading: '예약 가능한 시간을 불러오는 중입니다.',
    slotLoadedForDate: '{date} 기준 예약 가능 시간입니다.',
    slotFailForDate: '{date} 기준 예약 가능 시간 조회에 실패했습니다.',
    slotSectionRecommended: '추천 시간',
    slotSectionFastConfirm: '추천 시간',
    slotSectionMore: '추가 가능 시간',
    slotFastConfirmLabel: '추천',
    slotFastConfirmCopy: '스튜디오가 이 시간대에 가장 자연스럽게 준비되어 있습니다.',
    slotRequestOnlyLabel: '일반 시간',
    slotRequestOnlyCopy: '운영 확인 후 예약 확정이 진행됩니다.',
    slotMoreToggle: '다른 시간 더 보기',
    slotMoreHide: '추천 시간만 보기',
    slotUntilLabel: '예상 종료',
    slotNearLabel: '기준 예약과 {distance}분 간격',
    initFail: '초기화 실패',
    yes: '동의',
    no: '미동의',
    holidayNotice: '설정된 휴무일과 마감된 일정은 달력에서 자동으로 선택 불가 처리됩니다.',
    holidayListLabel: '예정 휴무일',
    legendFullLabel: '마감 (대기 등록)',
    legendClosedLabel: '휴무일',
    calendarFullShort: '마감',
    calendarClosedShort: '휴무'
  },
  en: {
    heroTitle: 'Book Your Session',
    hero: 'Choose your shoot type and schedule, then enter your booking details.',
    loadingCopy: 'Preparing the booking page.',
    noticeTitle: 'Notice',
    closureTitle: 'Away Oct 21 – Nov 25, back on Nov 26',
    closureBody: 'From Wednesday 21 October to Wednesday 25 November 2026 we are in Korea, so no shoots take place at the studio.',
    closureMeta: 'We are back for you from Thursday 26 November. Dates after that can already be booked and enquired about today.',
    promoHighlightEyebrow: 'Studio mean seasonal event',
    promoHighlightTitle: 'Seasonal event',
    promoHighlightBody(names) {
      return names
        ? `You can view and book ${names} directly on the event page.`
        : 'See the dates and package on the event page and book right away.';
    },
    promoHighlightState: 'Now Booking',
    promoHighlightNamesLabel: 'Packages',
    promoHighlightPeriodLabel: 'Period',
    promoHighlightButton: 'Book the event',
    promoHighlightButtonSub: 'View package & dates',
    consultationCtaTitle: 'Need a consultation first?',
    consultationCtaBody: 'For weddings, corporate events, video work, phone calls, or studio visits, please start with the consultation form.',
    consultationCtaMeta: 'After consultation, the request can be converted into an actual booking.',
    consultationCtaButton: 'Open consultation form',
    quoteConsultationCopy: 'Share the schedule, location and scope first so we can prepare a clearer quote and consultation appointment.',
    quoteConsultationButton: 'Go to consultation form',
    groupMetaPriceLabel: 'Starting at',
    groupMetaDurationLabel: 'Duration',
    groupMetaDeliveryLabel: 'Delivery',
    groupMetaPlaceLabel: 'Place',
    step1Title: '1. Choose Category',
    step2Title: '2. Choose Package',
    step3Title: '3. Select Date & Time',
    step4Title: '4. Select Time',
    step5Title: '4. Booking Details',
    groupHelp: 'Choose the main category first.',
    initSuccess: 'Please choose your shoot type.',
    step2Hint: 'Please choose the details.',
    loadCalendar: 'Loading the calendar.',
    calendarLoaded: 'Please review the available dates.',
    calendarFail: 'Calendar request failed',
    slotHintEmpty: 'Select a date to see available time slots.',
    noSlots: 'No available time slots.',
    invalidForm: 'Name, phone, and email are required.',
    submitDone: 'Your booking request was submitted successfully.',
    submitCardTitle: 'Your booking request has been received.',
    submitCardCopy: 'A confirmation email has been sent. We will follow up after reviewing the request.',
    voucherPromoTitle: 'Gift a cherished memory ',
    voucherPromoBody: 'Give someone you love a special day at Studio mean. For gift vouchers, just reach out by email or Instagram DM.',
    voucherPromoCta: 'Ask about gift vouchers',
    submitCardName: 'Name',
    submitCardEmail: 'Email',
    submitCardDateTime: 'Booking time',
    submitCardProduct: 'Package',
    submitCardPrice: 'Estimated price',
    submitCardNote: 'If you do not see the email, please check your spam folder as well.',
    submitCardReturn: 'This booking was received with the same-day reshoot discount.',
    submitCardAction: 'Start another booking',
    submitFail: 'Booking submission failed',
    apiError: {
      TIMEOUT: 'The server is taking too long to respond. Your booking may already have been received. Please check your email first. If there is no email, submit again.',
      NETWORK: 'Could not reach the server. Please check your connection and try again.',
      GATEWAY: 'The server did not respond properly. Please try again in a moment.'
    },
    productHelp: 'Choose a package to see the description and available schedule.',
    formHelp: 'Enter the basic booking details and submit.',
    earliestSlotTitle: 'Earliest available date',
    earliestSlotLoading: 'Checking the earliest available time for this package.',
    earliestSlotEmpty: 'No quick slot is available right now. Please review the calendar for other dates.',
    earliestSlotAction: 'After choosing the package, you can continue straight to the date and time.',
    generalTitle: 'Session details',
    generalCopy: 'Changing people or options recalculates the estimated price.',
    passportTitle: 'Countries and people',
    passportCopy: 'Add each country and people combination to reflect the correct passport / visa quote.',
    passportHint: 'One country is included. Each additional country adds €5.',
    passportSplitHint: 'If not everyone needs photos for the same countries, add another group (for example, 2 children for Korea and Germany, 2 parents for Germany only).',
    passportFamilyHint: (rate, min) => `Families and groups of ${min} or more get ${rate}% off automatically (not for company invoices).`,
    sameDayRebookNote: (rate) => `Book your next session on the day of a shoot, once it has finished, and ${rate}% off is applied automatically. Please use the same name and phone or email. Passport/visa photos are excluded.`,
    passportPeopleLabel: 'People',
    peopleCustomPlaceholder: '6+ people (enter manually)',
    passportConfigLabel: 'Group {index}',
    passportConfigAdd: 'Add another group',
    passportCountryLabel: 'Countries',
    generalPeopleLabel: 'People',
    ageFieldLabel: 'Age group',
    ageFieldHint: 'Infants 0 to 2, kids 3 to 13, adults 14 to 69, seniors 70 and over',
    profileAgeLabel: 'Age',
    profileAgePlaceholder: 'e.g. 7 years old / 72 years old',
    babyTypeFieldLabel: 'Baby Session Type',
    babyTypeHint: 'You chose Baby / Birthday as the mood. Please pick which one.',
    babyStudioUpsell: (price) => `Planning family photos too? Then <b>Families and couples</b> suits you better. This session is for the baby alone: every other person in a retouched photo costs €15. Studio Basic (€${price} for 2 people, €30 per extra person) gives 100-day and first-birthday sessions 45 minutes, includes the table setup and an A4 print, and lets you choose freely between family and baby photos.`,
    siblingLabel: 'Add siblings (aged 13 or under)',
    siblingNone: 'No siblings',
    siblingOption: (n, fee) => `${n} (+€${fee})`,
    siblingHint: 'Session length stays the same. Includes 1 retouched photo of the sibling, 1 retouched photo together and one 6x4 print (first sibling €35, each further sibling €30).',
    babyTileGuide: (price) => `<b>Planning family photos too? Then please book “Families and couples”.</b><ul><li>Photos with the family are retouched at no extra cost.</li><li>Studio Basic is €${price} for 2 people, €30 for each extra person.</li><li>100-day and first-birthday sessions take 45 minutes, with the table setup and an A4 print included.</li></ul>`,
    babyTileStudioBtn: 'See families and couples',
    babyLineGuide: (pb, pbasic, pplus) => `<b>The table setup and a baby hanbok are free with every package.</b><ul><li>Baby Only, €${pb}: the baby alone. 3 retouched photos, 3 prints at 10×15 cm (4×6 in)</li><li>Basic, €${pbasic}: the baby and 2 people. 1 family photo and 4 baby photos retouched, 1 print at A4 and 4 at 10×15 cm, props for the doljabi</li><li>Plus, €${pplus}: the baby and 2 people. 2 family photos and 6 baby photos retouched, 2 prints at A4 and 6 at 10×15 cm, 2 backdrops, 3 baby outfits</li></ul>You decide which photos become A4 prints when you choose your photos. Each extra person (siblings, grandparents) costs €30, each extra retouched photo €15.`,
    babyLineUpsell: (price) => `For a 100-day or first-birthday shoot we recommend our <b>100 Days & 1st Birthday packages</b>: the table setup and baby hanbok are free, and Basic (€${price}, 3 people) includes family photos. Profile sessions do not include the table or hanbok.`,
    babyLineBtn: 'See 100 Days & 1st Birthday',
    siblingTileGuide: 'There are no photos with parents and no table setup. With a baby under 2, or for 100 days and first birthdays, please book “100 days and 1st birthday” or “Families and couples”.',
    studioFamilyLabel: 'Family members',
    studioFamilyPlaceholder: 'e.g. 2 parents + 2 children',
    kidsAgesLabel: 'Ages of the kids (2 to 13)',
    kidsAgesPlaceholder: 'e.g. 4 and 7',
    optionFieldLabel: 'Add-ons',
    reshootingTitle: 'Reshooting consent',
    passAddonTitle: 'Add passport photos?',
    passAddonCopy: 'Yes, please take passport photos in the same session.',
    passAddonPeopleLabel: 'People for passport photos',
    locationLabel: 'Where would you like to shoot?',
    locationPlaceholder: 'e.g. Frankfurt Römer, the Main riverside',
    businessLabel: 'Event details',
    bizModeLabel: 'Session type',
    bizHoursLabel: 'Coverage',
    bizEditLabel: 'Video edit',
    bizAddonLabel: 'Optional requests',
    bizAddonHelp: 'Optional requests are reviewed after booking and may require an extra quote.',
    businessPlaceholder: 'e.g. number of guests, schedule, moments you want us to catch',
    surveyFieldLabel: 'What mood would you like for your photos?',
    bgFieldLabel: 'Backdrop',
    nameLabel: 'Name',
    phoneLabel: 'Phone',
    emailLabel: 'Email',
    emailGmailHint: 'Photos are delivered via a Google Drive link, so a <b>Gmail address</b> is recommended.',
    emailGmailWarn: 'A non-Gmail address may have trouble receiving the Drive link. Please use Gmail if possible.',
    requiredInfoLabel: 'Required details',
    requiredInfoCopy: 'Only name, phone, and email are needed to keep going with the booking.',
    optionalInfoLabel: 'Optional details',
    optionalInfoCopy: 'Invoice details and extra notes are only needed if they matter for this booking.',
    addressLabel: 'Address (optional, for invoice)',
    addressPlaceholder: 'Enter only if you need an invoice',
    businessInvoiceLabel: 'Invoice for a company',
    businessInvoiceSub: 'Check this only if the invoice should be issued to a company, freelancer, or organization.',
    businessInvoiceFieldsTitle: 'Invoice details',
    businessInvoiceFieldsCopy: 'What details should appear on the invoice?',
    businessCompanyNameLabel: 'Company name',
    businessInvoiceEmailLabel: 'Invoice email',
    businessCompanyAddressLabel: 'Company address',
    businessVatIdLabel: 'USt-IdNr. / VAT ID',
    businessInvoiceRefLabel: 'PO / reference number',
    payerNameLabel: 'Payer name (bank transfer)',
    payerNamePlaceholder: 'As it appears on your bank account',
    babyNameLabel: 'Your baby’s name',
    babyNamePlaceholder: '',
    otherCountryLabel: 'Other country',
    otherCountryPlaceholder: 'e.g. France',
    memoLabel: 'Notes',
    heardLabel: 'How did you hear about us? (optional)',
    heardHint: 'We only use your answer for our statistics. It isn’t saved with your booking details.',
    heardOptions: { '': 'Please choose', insta: 'Instagram', threads: 'Threads', google: 'Google Search or Maps', blog: 'Blog or online community', friend: 'Recommended by someone', walkby: 'Walked past the studio', back: 'I’ve been here before', other: 'Other' },
    refLabel: 'Shots you’d like (optional)',
    refHint: 'Seen a photo you love on Instagram? Paste the link to the post here. We’ll use it as inspiration and adapt it to the location and light. You can also send it after you book.',
    refBrowse: 'Browse @studio_mean',
    refHow: 'Tap the paper plane below the post, then “Copy link”.',
    refTag: 'Shots I’d like',
    dressNote: (no) => `I’d like to wear dress no. ${no}.`,
    consentTitle: 'Standard photography contract and booking terms',
    consentCopy: 'Please read the standard contract terms below before completing your booking. They apply together with the shooting package, date, location, price, delivery method and any separate agreements selected or entered at booking.',
    requiredConsentLabel: 'Required',
    optionalConsentLabel: 'Optional',
    selectAllLabel: 'Select all required items',
    selectAllSub: 'Checks the standard contract and privacy consent items together.',
    contractTerms: [
      { t: 'Contracting parties', p: 'Photographer: Studio mean<br>Client: as per the customer details entered at booking' },
      { t: 'Scope of the shoot', p: 'This agreement is based on the shooting package, date, time, location, price, delivery method and any special requests selected or entered at booking.<br>Studio mean prepares and carries out the shoot on the basis of those booking details.<br>The client shares the schedule, routes, on-site contact person, photographic restrictions or venue rules in good time before the shoot.' },
      { t: 'Fees and payment', p: 'All amounts are gross (incl. VAT).<br>For packages with a deposit, the booking is confirmed once the deposit has been received.<br>The balance is due on the day of the shoot or within 7 days after it, and in any case before the files or results are delivered.<br>Tax is shown as stated on the final invoice (Rechnung).' },
      { t: 'Delivery and original files', p: 'The content and method of delivery follow the booked package or a separate agreement.<br>Where original files are included, technically usable original digital files are delivered.<br>Test shots, heavy duplicates, out-of-focus or clearly mis-exposed frames, camera errors and files with no delivery value may be sorted out.<br>RAW files are provided only if they are included in the package or in a separate agreement.<br>Where RAW files are delivered, the client provides the storage medium and collection takes place in person at the studio.' },
      { t: 'Services not included', p: 'The prints included in each package are as stated in the package description. Unless separately agreed, detailed retouching, colour-graded selects, skin retouching, composings, albums, <b>prints beyond the quantity included in the package</b>, video recording, video editing, additional shooting time, separate travel costs, parking fees, entrance fees or venue permit fees are not included.' },
      { t: 'Cancellation and refund', storno: true, p: 'Cancellation up to 30 days before the shoot: 100% of the deposit refunded<br>29-8 days before the shoot: 50% of the deposit<br>7-2 days before the shoot: 25% of the deposit<br>Cancellation on the previous day, on the day of the shoot, or no-show: no refund<br>A separate refund schedule applies to wedding and prewedding shoots (60/30/14/7 days before the shoot).' },
      { t: 'Copyright and usage rights', p: 'The copyright and related rights in the images remain with Studio mean.<br>The client receives a simple right of use for private archiving, sharing with family and friends, private social media use and private prints.<br>Commercial use, resale, provision to third-party brands or media, and extensive editing or derivative work require separate written consent.' },
      { t: 'Publication and marketing use', p: 'This standard contract consent does not include permission for Studio mean to use identifiable photos or videos for portfolio, social media, website, advertising or self-promotion.<br>If external publication is desired, separate written consent is obtained for it.' },
      { t: 'Data protection and storage', p: 'Personal data and image files are processed only for booking, performance of the contract, communication, invoicing, delivery and storage.<br>Delivered files may be retained for 3 months after delivery and may be deleted thereafter.<br>Photo selection for retouching must be submitted within 3 months of delivery of the originals; if no selection is received within this period despite reminders, stored files are deleted and the retouching obligation ends.' }
    ],
    contractTermsSummary: 'View all contract terms',
    contractTermsSummaryHint: 'Expand to read them before giving the required consent.',
    contractTermsLabel: '[Required] I agree to the standard photography contract and booking terms.',
    contractTermsSub: 'The package, date, location and price selected at booking apply together with the standard terms above.',
    passConsentLabel: '[Required] I have read the note on the non-binding reservation and agree that the standard shooting terms above apply to the shoot at the studio.',
    passConsentSub: 'The reservation is free; the contract is concluded when you are photographed at the studio.',
    widerrufSummary: 'Withdrawal instructions (Widerrufsbelehrung)',
    widerrufSummaryHint: 'Consumers may withdraw within 14 days of the contract. Expand for the full text and the form.',
    earlyStartGroupLabel: 'Shoot during the withdrawal period',
    earlyStartCheckLabel: '[Required] Request to start during the withdrawal period',
    earlyStartSub: 'Your shoot falls within the 14-day withdrawal period, so this request is needed to book it. Choose a later date and this item disappears.',
    earlyStartMissing: 'Please tick the request to start during the withdrawal period.',
    gdprLabel: '[Required] I agree that my personal data is processed for booking, payment, carrying out the shoot and delivering the files.',
    gdprSub: 'Data is limited to what is needed for booking, payment, carrying out the shoot and delivering files, and is not published without separate consent.',
    aiLabel: '[Required] I agree to the AI retouching and processing notice.',
    aiSub: 'AI-based tools may be used as supporting tools during the retouching and delivery workflow.',
    marketingLabel: '[Optional] I agree to marketing/SNS/portfolio usage.',
    marketingSub: 'I agree that the final images may be used on Studio mean website and social media for promotion.',
    submitLabel: 'Submit Booking',
    submitLoading: 'Submitting...',
    calendarPrompt: 'Choose a package first.',
    calendarEmpty: 'Choose a package to load the calendar.',
    calendarLoadedHint: 'Choose an available date.',
    calendarMonthEmpty: 'No open dates this month. Please check another month.',
    calendarMonthEmptyHint: 'Choose an available date in another month.',
    monthPrev: 'Previous month',
    monthNext: 'Next month',
    slotPanelTitle: 'Available times',
    slotGridEmpty: '',
    selectProductDetailEmpty: 'Select a package to see the description and estimated price.',
    selectCategoryEmpty: 'Please choose a category first.',
    noOptions: 'No additional options available.',
    noCalendar: 'No calendar data available.',
    calendarLoadError: 'Unable to load the calendar.',
    peopleUnit: ' person',
    reviewEmpty: 'A booking summary appears here after you choose product, date, and time.',
    reviewPrice: 'Estimated price',
    reviewProduct: 'Product',
    reviewDate: 'Date',
    reviewTime: 'Time',
    reviewPeople: 'People',
    reviewCountries: 'Country',
    reviewProfileAge: 'Age',
    reviewStudioFamily: 'Family members',
    reviewBusinessInvoice: 'Invoice',
    reviewBusinessCompanyName: 'Company name',
    reviewBusinessInvoiceEmail: 'Invoice email',
    reviewBusinessCompanyAddress: 'Company address',
    reviewBusinessVatId: 'VAT ID',
    reviewBusinessInvoiceRef: 'Reference',
    reviewPayerName: 'Payer name',
    reviewOptions: 'Add-ons',
    reviewSurvey: 'Preferred mood',
    reviewLocation: 'Location',
    reviewBusiness: 'Event details',
    reviewBusinessPackage: 'Event package',
    reviewMemo: 'Notes',
    reviewMarketing: 'Marketing',
    countryRequired: 'Please choose at least one country.',
    locationRequired: 'Please enter your preferred shooting location.',
    businessInvoiceRequired: 'Please enter the company name and company address for a business invoice.',
    businessInvoiceEmailInvalid: 'Please check the invoice email format.',
    consentRequired: 'Please check the required consent items.',
    slotLoadingForDate: 'Loading available times for {date}.',
    slotLoading: 'Loading available times.',
    slotLoadedForDate: 'Available times for {date}.',
    slotFailForDate: 'Failed to load available times for {date}.',
    slotSectionRecommended: 'Recommended times',
    slotSectionFastConfirm: 'Recommended times',
    slotSectionMore: 'More available times',
    slotFastConfirmLabel: 'Recommended',
    slotFastConfirmCopy: 'The studio is best prepared around this time.',
    slotRequestOnlyLabel: 'Standard',
    slotRequestOnlyCopy: 'We will confirm this time after a quick review.',
    slotMoreToggle: 'Show more times',
    slotMoreHide: 'Show recommended times only',
    slotUntilLabel: 'Estimated end',
    slotNearLabel: '{distance} min from the nearest booking',
    initFail: 'Initialization failed',
    yes: 'Agreed',
    no: 'Not agreed',
    holidayNotice: 'Configured holidays and blocked dates are automatically disabled in the calendar.',
    holidayListLabel: 'Upcoming closed dates',
    legendFullLabel: 'Fully booked (waitlist)',
    legendClosedLabel: 'Closed day',
    calendarFullShort: 'Full',
    calendarClosedShort: 'Closed'
  },
  de: {
    heroTitle: 'Termin buchen',
    hero: 'Wählen Sie zuerst die gewünschte Aufnahmeart und den Termin, danach geben Sie Ihre Buchungsdaten ein.',
    loadingCopy: 'Buchungsseite wird vorbereitet.',
    noticeTitle: 'Hinweis',
    closureTitle: '21.10.–25.11. keine Shootings, ab 26.11. wieder für euch da',
    closureBody: 'Von Mittwoch, 21. Oktober bis Mittwoch, 25. November 2026 sind wir in Korea – in dieser Zeit finden keine Shootings im Studio statt.',
    closureMeta: 'Ab Donnerstag, 26. November sind wir wieder für euch da. Termine danach könnt ihr schon jetzt buchen und anfragen.',
    promoHighlightEyebrow: 'Studio mean Saisonaktion',
    promoHighlightTitle: 'Saisonaktion',
    promoHighlightBody(names) {
      return names
        ? `${names} können direkt über die Event-Seite angesehen und gebucht werden.`
        : 'Termine und Paket finden Sie auf der Event-Seite – dort können Sie direkt buchen.';
    },
    promoHighlightState: 'Jetzt buchbar',
    promoHighlightNamesLabel: 'Pakete',
    promoHighlightPeriodLabel: 'Zeitraum',
    promoHighlightButton: 'Aktion buchen',
    promoHighlightButtonSub: 'Paket & Termine ansehen',
    consultationCtaTitle: 'Erst Beratung gewünscht?',
    consultationCtaBody: 'Für Hochzeiten, Firmenevents, Video, Telefontermine oder Studiobesuche nutzen Sie bitte zuerst das Beratungsformular.',
    consultationCtaMeta: 'Nach der Beratung kann die Anfrage direkt in eine Buchung umgewandelt werden.',
    consultationCtaButton: 'Beratungsformular öffnen',
    quoteConsultationCopy: 'Mit Ablauf, Ort und Umfang vorab können wir ein klareres Angebot und einen Beratungstermin vorbereiten.',
    quoteConsultationButton: 'Zum Beratungsformular',
    groupMetaPriceLabel: 'Ab',
    groupMetaDurationLabel: 'Dauer',
    groupMetaDeliveryLabel: 'Lieferung',
    groupMetaPlaceLabel: 'Ort',
    step1Title: '1. Hauptkategorie wählen',
    step2Title: '2. Paket wählen',
    step3Title: '3. Datum & Uhrzeit wählen',
    step4Title: '4. Uhrzeit wählen',
    step5Title: '4. Buchungsdaten',
    groupHelp: 'Wählen Sie zuerst die Hauptkategorie.',
    initSuccess: 'Bitte wählen Sie die gewünschte Aufnahmeart.',
    step2Hint: 'Bitte wählen Sie die Details.',
    loadCalendar: 'Kalender wird geladen.',
    calendarLoaded: 'Bitte prüfen Sie die verfügbaren Termine.',
    calendarFail: 'Kalenderabfrage fehlgeschlagen',
    slotHintEmpty: 'Wählen Sie ein Datum, um verfügbare Zeiten zu sehen.',
    noSlots: 'Keine verfügbaren Termine.',
    invalidForm: 'Name, Telefon und E-Mail sind erforderlich.',
    submitDone: 'Ihre Buchungsanfrage wurde erfolgreich übermittelt.',
    submitCardTitle: 'Ihre Buchungsanfrage ist eingegangen.',
    submitCardCopy: 'Eine Bestätigungs-E-Mail wurde gesendet. Nach Prüfung melden wir uns bei Ihnen.',
    voucherPromoTitle: 'Verschenken Sie eine schöne Erinnerung ',
    voucherPromoBody: 'Schenken Sie einem lieben Menschen einen besonderen Tag bei Studio mean. Gutscheine gerne per E-Mail oder Instagram-DM anfragen.',
    voucherPromoCta: 'Gutschein anfragen',
    submitCardName: 'Name',
    submitCardEmail: 'E-Mail',
    submitCardDateTime: 'Termin',
    submitCardProduct: 'Paket',
    submitCardPrice: 'Geschätzter Preis',
    submitCardNote: 'Falls keine E-Mail sichtbar ist, prüfen Sie bitte auch den Spam-Ordner.',
    submitCardReturn: 'Diese Buchung wurde mit Rabatt für erneute Aufnahme erfasst.',
    submitCardAction: 'Neue Buchung starten',
    submitFail: 'Buchung fehlgeschlagen',
    apiError: {
      TIMEOUT: 'Der Server antwortet zu langsam. Ihre Buchung ist möglicherweise schon eingegangen. Bitte prüfen Sie zuerst Ihre E-Mails. Ohne E-Mail bitte erneut absenden.',
      NETWORK: 'Keine Verbindung zum Server. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.',
      GATEWAY: 'Der Server hat vorübergehend nicht geantwortet. Bitte versuchen Sie es in Kürze erneut.'
    },
    productHelp: 'Wählen Sie ein Paket, um Beschreibung und verfügbare Termine zu sehen.',
    formHelp: 'Geben Sie die Basisdaten ein und senden Sie die Anfrage ab.',
    earliestSlotTitle: 'Frühestmöglicher Termin',
    earliestSlotLoading: 'Der früheste verfügbare Termin für dieses Paket wird geprüft.',
    earliestSlotEmpty: 'Im Moment ist kein schneller Termin verfügbar. Bitte prüfen Sie weitere Daten im Kalender.',
    earliestSlotAction: 'Nach der Auswahl können Sie direkt mit Datum und Uhrzeit weitergehen.',
    generalTitle: 'Angaben zu Ihrem Shooting',
    generalCopy: 'Bei Änderung von Personen oder Optionen wird der geschätzte Preis neu berechnet.',
    passportTitle: 'Länder und Personen',
    passportCopy: 'Fügen Sie Land- und Personenkombinationen hinzu, damit das Angebot korrekt berechnet wird.',
    passportHint: 'Ein Land ist inklusive. Jedes weitere Land kostet 5 € extra.',
    passportSplitHint: 'Wenn nicht alle Fotos für dieselben Länder benötigen, fügen Sie bitte eine weitere Gruppe hinzu (zum Beispiel 2 Kinder für Korea und Deutschland, 2 Eltern nur für Deutschland).',
    passportFamilyHint: (rate, min) => `Familien und Gruppen ab ${min} Personen erhalten automatisch ${rate} % Rabatt (nicht bei Firmenrechnung).`,
    sameDayRebookNote: (rate) => `Wenn Sie am Tag Ihres Shootings – nach dessen Ende – Ihren nächsten Termin buchen, erhalten Sie automatisch ${rate} % Rabatt. Bitte mit demselben Namen und derselben Telefonnummer oder E-Mail buchen. Ausgenommen sind Pass- und Visabilder.`,
    passportPeopleLabel: 'Personenzahl',
    peopleCustomPlaceholder: 'Ab 6 Personen direkt eingeben',
    passportConfigLabel: 'Gruppe {index}',
    passportConfigAdd: 'Weitere Gruppe hinzufügen',
    passportCountryLabel: 'Länder',
    generalPeopleLabel: 'Personen',
    ageFieldLabel: 'Altersgruppe',
    ageFieldHint: 'Kleinkinder 0 bis 2, Kinder 3 bis 13, Erwachsene 14 bis 69, Senioren ab 70 Jahren',
    profileAgeLabel: 'Alter',
    profileAgePlaceholder: 'z. B. 7 Jahre / 72 Jahre',
    babyTypeFieldLabel: 'Baby-Aufnahmetyp',
    babyTypeHint: 'Sie haben Baby / Geburtstag als Stimmung gewählt. Bitte wählen Sie, welches.',
    babyStudioUpsell: (price) => `Sie möchten auch Familienfotos? Dann passt <b>Familien und Paare</b> besser. Dieses Shooting ist für das Baby allein gedacht: Für jede weitere Person auf einem bearbeiteten Bild kommen 15 € hinzu. Studio Basic (${price} € für 2 Personen, 30 € je weitere Person) dauert zum 100. Tag und 1. Geburtstag 45 Minuten, Tischdeko und ein A4-Abzug sind inklusive, und Sie wählen frei zwischen Familien- und Babyfotos.`,
    siblingLabel: 'Geschwister dazubuchen (bis 13 Jahre)',
    siblingNone: 'Keine Geschwister',
    siblingOption: (n, fee) => `${n} (+${fee} €)`,
    siblingHint: 'Die Shooting-Dauer bleibt gleich. Inklusive 1 retuschiertes Einzelfoto, 1 retuschiertes gemeinsames Foto und 1 Abzug 10x15 (erstes Geschwisterkind 35 €, jedes weitere 30 €).',
    babyTileGuide: (price) => `<b>Sie möchten auch Familienfotos? Dann buchen Sie bitte „Familien und Paare“.</b><ul><li>Familienfotos bearbeiten wir ohne Aufpreis.</li><li>Studio Basic kostet ${price} € für 2 Personen, jede weitere Person 30 €.</li><li>Zum 100. Tag und 1. Geburtstag dauert das Shooting 45 Minuten, Tischdeko und ein A4-Abzug sind inklusive.</li></ul>`,
    babyTileStudioBtn: 'Familien und Paare ansehen',
    babyLineGuide: (pb, pbasic, pplus) => `<b>Tischdeko und Baby-Hanbok sind in allen Paketen kostenlos dabei.</b><ul><li>Nur Baby, ${pb} €: das Baby allein. 3 bearbeitete Bilder, 3 Abzüge in 10×15 cm</li><li>Basic, ${pbasic} €: das Baby und 2 Personen. 1 Familienbild und 4 Babybilder bearbeitet, 1 Abzug in A4 und 4 in 10×15 cm, Requisiten fürs Doljabi</li><li>Plus, ${pplus} €: das Baby und 2 Personen. 2 Familienbilder und 6 Babybilder bearbeitet, 2 Abzüge in A4 und 6 in 10×15 cm, 2 Hintergründe, 3 Baby-Outfits</li></ul>Welche Bilder wir in A4 drucken, bestimmen Sie bei der Bildauswahl. Jede weitere Person (Geschwister, Großeltern) kostet 30 €, jedes weitere bearbeitete Bild 15 €.`,
    babyLineUpsell: (price) => `Für den 100. Tag oder 1. Geburtstag empfehlen wir die <b>Pakete zum 100. Tag & 1. Geburtstag</b>: Tischaufbau und Baby-Hanbok sind kostenlos, und Basic (${price} €, 3 Personen) enthält Familienfotos. Profil-Shootings enthalten keinen Tisch und keinen Hanbok.`,
    babyLineBtn: '100 Tage & 1. Geburtstag ansehen',
    siblingTileGuide: 'Fotos mit Eltern und Tischdeko gehören nicht dazu. Mit einem Baby unter 2 Jahren oder zum 100. Tag und 1. Geburtstag buchen Sie bitte „100. Tag und 1. Geburtstag“ oder „Familien und Paare“.',
    studioFamilyLabel: 'Familienmitglieder',
    studioFamilyPlaceholder: 'z. B. 2 Eltern + 2 Kinder',
    kidsAgesLabel: 'Alter der Kinder (2 bis 13 Jahre)',
    kidsAgesPlaceholder: 'z. B. 4 und 7 Jahre',
    optionFieldLabel: 'Extras',
    reshootingTitle: 'Einwilligung zum Nachshooting',
    passAddonTitle: 'Passfotos im selben Termin?',
    passAddonCopy: 'Ja, bitte auch Passfotos aufnehmen.',
    passAddonPeopleLabel: 'Personen für die Passfotos',
    locationLabel: 'Gewünschter Aufnahmeort',
    locationPlaceholder: 'z. B. Frankfurter Römer, Mainufer',
    businessLabel: 'Zum Anlass',
    bizModeLabel: 'Aufnahmetyp',
    bizHoursLabel: 'Stunden',
    bizEditLabel: 'Videoschnitt',
    bizAddonLabel: 'Zusatzanfragen',
    bizAddonHelp: 'Zusatzwünsche werden nach der Buchung geprüft und ggf. separat angeboten.',
    businessPlaceholder: 'z. B. Anzahl der Gäste, Ablauf, Momente, die nicht fehlen dürfen',
    surveyFieldLabel: 'Welche Bildstimmung wünschen Sie?',
    bgFieldLabel: 'Hintergrund',
    nameLabel: 'Name',
    phoneLabel: 'Telefon',
    emailLabel: 'E-Mail',
    emailGmailHint: 'Die Bildübergabe erfolgt per Google-Drive-Link, daher empfehlen wir eine <b>Gmail-Adresse</b>.',
    emailGmailWarn: 'Mit anderen E-Mail-Adressen kann es Probleme beim Empfang des Drive-Links geben. Wenn möglich, bitte Gmail verwenden.',
    requiredInfoLabel: 'Pflichtangaben',
    requiredInfoCopy: 'Name, Telefon und E-Mail reichen zunächst aus, um mit der Buchung weiterzugehen.',
    optionalInfoLabel: 'Optionale Angaben',
    optionalInfoCopy: 'Rechnungsdaten und zusätzliche Hinweise nur ergänzen, wenn sie für diese Buchung nötig sind.',
    addressLabel: 'Adresse (optional, für Rechnung)',
    addressPlaceholder: 'Nur eingeben, wenn eine Rechnung benötigt wird',
    businessInvoiceLabel: 'Rechnung an eine Firma',
    businessInvoiceSub: 'Nur ankreuzen, wenn die Rechnung auf eine Firma, freiberufliche Tätigkeit oder Organisation ausgestellt werden soll.',
    businessInvoiceFieldsTitle: 'Rechnungsdaten',
    businessInvoiceFieldsCopy: 'Welche Angaben sollen auf der Rechnung stehen?',
    businessCompanyNameLabel: 'Firmenname',
    businessInvoiceEmailLabel: 'E-Mail für Rechnung',
    businessCompanyAddressLabel: 'Firmenadresse',
    businessVatIdLabel: 'USt-IdNr. / VAT ID',
    businessInvoiceRefLabel: 'Bestell- / Referenznummer',
    payerNameLabel: 'Name des Kontoinhabers (Überweisung)',
    payerNamePlaceholder: 'Wie bei Ihrer Bank hinterlegt',
    babyNameLabel: 'Name Ihres Babys',
    babyNamePlaceholder: '',
    otherCountryLabel: 'Anderes Land',
    otherCountryPlaceholder: 'z. B. Frankreich',
    memoLabel: 'Hinweise',
    heardLabel: 'Wie sind Sie auf uns aufmerksam geworden? (optional)',
    heardHint: 'Ihre Antwort nutzen wir nur für unsere Statistik. Sie wird nicht bei Ihren Buchungsdaten gespeichert.',
    heardOptions: { '': 'Bitte wählen', insta: 'Instagram', threads: 'Threads', google: 'Google-Suche oder Maps', blog: 'Blog oder Online-Forum', friend: 'Persönliche Empfehlung', walkby: 'Im Vorbeigehen gesehen', back: 'Ich war schon einmal hier', other: 'Sonstiges' },
    refLabel: 'Ihre Wunschbilder (optional)',
    refHint: 'Gefällt Ihnen ein Foto auf Instagram? Fügen Sie hier den Link zum Beitrag ein. Wir nehmen es als Inspiration und setzen es passend zu Ort und Licht um. Sie können den Link auch nach der Buchung nachreichen.',
    refBrowse: '@studio_mean ansehen',
    refHow: 'Tippen Sie unter dem Beitrag auf den Papierflieger, dann auf „Link kopieren“.',
    refTag: 'Wunschbilder',
    dressNote: (no) => `Ich möchte das Kleid Nr. ${no} tragen.`,
    consentTitle: 'Standard-Fotovertrag und Buchungsbedingungen',
    consentCopy: 'Bitte prüfen Sie vor Abschluss der Buchung die folgenden Standard-Vertragsbedingungen. Diese Bedingungen gelten zusammen mit dem bei der Buchung ausgewählten oder eingegebenen Shooting-Paket, Termin, Ort, Preis, Lieferart und gesonderten Vereinbarungen.',
    requiredConsentLabel: 'Pflicht',
    optionalConsentLabel: 'Optional',
    selectAllLabel: 'Alle Pflichtangaben auswählen',
    selectAllSub: 'Bestätigt Standardvertrag und Datenschutz zusammen.',
    contractTerms: [
      { t: 'Vertragsparteien', p: 'Auftragnehmer: Studio mean<br>Auftraggeberin bzw. Auftraggeber: gemäß den bei der Buchung eingegebenen Kundendaten' },
      { t: 'Vertragsinhalt', p: 'Dieser Vertrag richtet sich nach dem bei der Buchung ausgewählten oder eingegebenen Shooting-Paket, Termin, Zeitraum, Ort, Preis, Lieferart und besonderen Wünschen.<br>Studio mean bereitet das Shooting auf Grundlage dieser Buchungsdaten vor und führt es entsprechend durch.<br>Ablaufplan, Wege, Ansprechpartner vor Ort, fotografische Einschränkungen oder Regeln der Location teilt die Auftraggeberin bzw. der Auftraggeber rechtzeitig vor dem Termin mit.' },
      { t: 'Vergütung und Zahlung', p: 'Alle Beträge verstehen sich brutto.<br>Bei Buchungen mit Anzahlung ist der Termin nach Eingang der Anzahlung verbindlich reserviert.<br>Der Restbetrag ist am Shootingtag oder innerhalb von 7 Tagen nach dem Termin, jedenfalls vor Lieferung der Dateien oder Ergebnisse, fällig.<br>Die steuerliche Ausweisung erfolgt gemäß Rechnung.' },
      { t: 'Lieferung und Originaldateien', p: 'Inhalt und Art der Lieferung richten sich nach dem gebuchten Paket oder einer gesonderten Vereinbarung.<br>Wenn Originaldateien enthalten sind, werden technisch verwertbare digitale Originaldateien geliefert.<br>Testaufnahmen, starke Dubletten, unscharfe oder deutlich fehlbelichtete Aufnahmen, Kamerafehler und Dateien ohne Lieferwert können aussortiert werden.<br>RAW-Dateien werden nur geliefert, wenn sie im Paket oder in einer gesonderten Vereinbarung enthalten sind.<br>Wenn RAW-Dateien geliefert werden, stellt die Auftraggeberin bzw. der Auftraggeber das Speichermedium bereit. Die Übergabe erfolgt persönlich bei Abholung vor Ort.' },
      { t: 'Nicht enthaltene Leistungen', p: 'Die im jeweiligen Paket enthaltenen Abzüge sind in der Paketbeschreibung angegeben. Soweit nicht gesondert vereinbart, sind Detailretusche, farblich bearbeitete Auswahlbilder, Hautretusche, Composings, Alben, <b>Abzüge über die im Paket enthaltene Menge hinaus</b>, Videoaufnahmen, Videoschnitt, zusätzliche Shootingzeit, gesonderte Reisekosten, Parkgebühren, Eintrittsgebühren oder Genehmigungsgebühren der Location nicht enthalten.' },
      { t: 'Stornierung und Erstattung', storno: true, p: 'Bis 30 Tage vor dem Termin: 100% der Anzahlung wird erstattet<br>29-8 Tage vor dem Termin: 50% der Anzahlung<br>7-2 Tage vor dem Termin: 25% der Anzahlung<br>Stornierung am Vortag, am Shootingtag oder Nichterscheinen: keine Erstattung<br>Für Hochzeits- und Prewedding-Shootings gilt eine gesonderte Erstattungsstaffel (60/30/14/7 Tage vor dem Termin).' },
      { t: 'Urheberrecht und Nutzungsrecht', p: 'Die Urheber- und Leistungsschutzrechte an den Aufnahmen verbleiben bei Studio mean.<br>Die Kundin bzw. der Kunde erhält ein einfaches Nutzungsrecht für private Archivierung, Weitergabe an Familie und Freunde, private Social-Media-Nutzung und private Prints.<br>Kommerzielle Nutzung, Weiterverkauf, Weitergabe an Marken oder Medien sowie umfangreiche Bearbeitung oder Weiterverarbeitung bedürfen einer gesonderten schriftlichen Zustimmung.' },
      { t: 'Veröffentlichung und Werbung', p: 'Diese Standard-Vertragszustimmung enthält keine Einwilligung, identifizierbare Fotos oder Videos für Portfolio, Social Media, Website, Werbung oder Eigenwerbung von Studio mean zu verwenden.<br>Falls eine externe Veröffentlichung gewünscht wird, wird dafür eine gesonderte schriftliche Einwilligung eingeholt.' },
      { t: 'Datenschutz und Speicherung', p: 'Personenbezogene Daten und Bilddateien werden zur Buchung, Vertragsdurchführung, Kommunikation, Abrechnung, Lieferung und Speicherung verarbeitet.<br>Gelieferte Dateien können nach Lieferung 3 Monate gesichert und danach gelöscht werden.<br>Die Fotoauswahl für die Retusche ist innerhalb von 3 Monaten nach Lieferung der Originale einzureichen; geht trotz Erinnerungen keine Auswahl ein, werden gespeicherte Dateien gelöscht und die Retusche-Verpflichtung endet.' }
    ],
    contractTermsSummary: 'Alle Vertragsbedingungen anzeigen',
    contractTermsSummaryHint: 'Bei Bedarf vor der Pflichtzustimmung ausklappen.',
    contractTermsLabel: '[Pflicht] Ich stimme dem Standard-Fotovertrag und den Buchungsbedingungen zu.',
    contractTermsSub: 'Das bei der Buchung gewählte Paket, der Termin, der Ort und der Preis gelten zusammen mit den obigen Standardbedingungen.',
    passConsentLabel: '[Pflicht] Ich habe den Hinweis zur unverbindlichen Reservierung gelesen und bin einverstanden, dass für die Aufnahme im Studio die obigen Standardbedingungen gelten.',
    passConsentSub: 'Die Reservierung ist kostenfrei; der Vertrag kommt bei der Aufnahme im Studio zustande.',
    widerrufSummary: 'Widerrufsbelehrung',
    widerrufSummaryHint: 'Verbraucher können binnen 14 Tagen nach Vertragsschluss widerrufen. Zum Lesen der Belehrung und des Formulars ausklappen.',
    earlyStartGroupLabel: 'Termin innerhalb der Widerrufsfrist',
    earlyStartCheckLabel: '[Pflicht] Beginn vor Ablauf der Widerrufsfrist',
    earlyStartSub: 'Ihr Termin liegt innerhalb der 14-tägigen Widerrufsfrist; ohne diese Erklärung ist die Buchung nicht möglich. Bei einem späteren Termin entfällt sie.',
    earlyStartMissing: 'Bitte bestätigen Sie den Beginn vor Ablauf der Widerrufsfrist.',
    gdprLabel: '[Pflicht] Ich stimme zu, dass meine personenbezogenen Daten für Buchung, Zahlung, Durchführung des Shootings und Lieferung der Dateien verarbeitet werden.',
    gdprSub: 'Die Daten beschränken sich auf das, was für Buchung, Zahlung, Durchführung des Shootings und Lieferung nötig ist, und werden ohne gesonderte Einwilligung nicht veröffentlicht.',
    aiLabel: '[Pflicht] Ich stimme dem Hinweis zur KI-Bearbeitung zu.',
    aiSub: 'KI-basierte Werkzeuge können unterstützend bei Retusche und Auslieferung eingesetzt werden.',
    marketingLabel: '[Optional] Ich stimme Marketing/SNS/Portfolio-Nutzung zu.',
    marketingSub: 'Ich bin einverstanden, dass die Ergebnisse zu Werbezwecken auf der Website und in sozialen Medien von Studio mean genutzt werden dürfen.',
    submitLabel: 'Buchung senden',
    submitLoading: 'Wird gesendet...',
    calendarPrompt: 'Bitte zuerst ein Paket wählen.',
    calendarEmpty: 'Bitte zuerst ein Paket wählen, um den Kalender zu laden.',
    calendarLoadedHint: 'Bitte wählen Sie ein verfügbares Datum.',
    calendarMonthEmpty: 'In diesem Monat sind keine Termine frei. Bitte prüfen Sie einen anderen Monat.',
    calendarMonthEmptyHint: 'Bitte wählen Sie einen freien Termin in einem anderen Monat.',
    monthPrev: 'Vorheriger Monat',
    monthNext: 'Nächster Monat',
    slotPanelTitle: 'Verfügbare Zeiten',
    slotGridEmpty: '',
    selectProductDetailEmpty: 'Wählen Sie ein Paket, um Beschreibung und geschätzten Preis zu sehen.',
    selectCategoryEmpty: 'Bitte zuerst eine Kategorie wählen.',
    noOptions: 'Keine zusätzlichen Optionen verfügbar.',
    noCalendar: 'Keine Kalenderdaten vorhanden.',
    calendarLoadError: 'Kalender konnte nicht geladen werden.',
    peopleUnit: ' Person',
    reviewEmpty: 'Hier erscheint eine Zusammenfassung, sobald Produkt, Datum und Uhrzeit gewählt wurden.',
    reviewPrice: 'Geschätzter Preis',
    reviewProduct: 'Produkt',
    reviewDate: 'Datum',
    reviewTime: 'Uhrzeit',
    reviewPeople: 'Personen',
    reviewCountries: 'Land',
    reviewProfileAge: 'Alter',
    reviewStudioFamily: 'Familienmitglieder',
    reviewBusinessInvoice: 'Rechnung',
    reviewBusinessCompanyName: 'Firmenname',
    reviewBusinessInvoiceEmail: 'Rechnungs-E-Mail',
    reviewBusinessCompanyAddress: 'Firmenadresse',
    reviewBusinessVatId: 'VAT-ID',
    reviewBusinessInvoiceRef: 'Referenz',
    reviewPayerName: 'Kontoinhaber',
    reviewOptions: 'Optionen',
    reviewSurvey: 'Stimmung',
    reviewLocation: 'Aufnahmeort',
    reviewBusiness: 'Eventdetails',
    reviewBusinessPackage: 'Event-Paket',
    reviewMemo: 'Hinweise',
    reviewMarketing: 'Marketing',
    countryRequired: 'Bitte wählen Sie mindestens ein Land aus.',
    locationRequired: 'Bitte geben Sie den gewünschten Aufnahmeort ein.',
    businessInvoiceRequired: 'Bitte geben Sie Firmenname und Firmenadresse für die Geschäftsrechnung ein.',
    businessInvoiceEmailInvalid: 'Bitte prüfen Sie das Format der Rechnungs-E-Mail.',
    consentRequired: 'Bitte bestätigen Sie die Pflicht-Einwilligungen.',
    slotLoadingForDate: 'Verfügbare Zeiten für {date} werden geladen.',
    slotLoading: 'Verfügbare Zeiten werden geladen.',
    slotLoadedForDate: 'Verfügbare Zeiten für {date}.',
    slotFailForDate: 'Verfügbare Zeiten für {date} konnten nicht geladen werden.',
    slotSectionRecommended: 'Empfohlene Zeiten',
    slotSectionFastConfirm: 'Empfohlene Zeiten',
    slotSectionMore: 'Weitere Zeiten',
    slotFastConfirmLabel: 'Empfohlen',
    slotFastConfirmCopy: 'Das Studio ist rund um diese Zeit optimal vorbereitet.',
    slotRequestOnlyLabel: 'Weitere Zeiten',
    slotRequestOnlyCopy: 'Diese Zeit wird nach einer kurzen Prüfung bestätigt.',
    slotMoreToggle: 'Weitere Zeiten anzeigen',
    slotMoreHide: 'Nur empfohlene Zeiten anzeigen',
    slotUntilLabel: 'Voraussichtliches Ende',
    slotNearLabel: '{distance} Min. Abstand zur nächsten Buchung',
    initFail: 'Initialisierung fehlgeschlagen',
    yes: 'Zustimmung',
    no: 'Keine Zustimmung',
    holidayNotice: 'Eingestellte Ruhetage und gesperrte Termine werden im Kalender automatisch deaktiviert.',
    holidayListLabel: 'Kommende Ruhetage',
    legendFullLabel: 'Ausgebucht (Warteliste)',
    legendClosedLabel: 'Ruhetag',
    calendarFullShort: 'Voll',
    calendarClosedShort: 'Ruhe'
  }
};

const state = {
  init: null,
  lang: readStoredLang(),
  selectedGroup: '',
  bizTrack: '',
  tileKey: '',
  siblingCount: 0,
  snapPlace: '',     // 야외 스냅의 장소: ffm · mz · hd · home (SNAP_PLACES)
  videoFormat: '',   // 영상 방향: portrait · landscape
  selectedProduct: null,
  calendarYear: new Date().getFullYear(),
  calendarMonth: new Date().getMonth(),
  selectedDate: '',
  selectedSlot: '',
  selectedSlotMeta: null,
  showAllSlots: false,
  selectedCountries: [],
  passportConfigs: [],
  passportPersonCountries: [],
  optionKeys: [],
  surveyKeys: [],
  ageGroup: 'adult',
  babyType: 'infant',
  bgColors: [],
  businessMode: 'photo',
  businessHours: '2',
  businessVideoEdit: 'raw',
  businessAddonKeys: [],
  eventCategory: '',
  activeStep: 1,
  returnEligible: false,
  returnNoticeTimer: null,
  returnNoticeToken: 0,
  quoteToken: 0,
  quoteMemo: null,          // { key, at, promise } — 같은 견적 요청 재사용(refreshQuote)
  earliestSlotToken: 0,
  calendarRequestToken: 0,
  slotRequestToken: 0,
  calendarWarmupStarted: false,
  calendarWarmupInFlight: new Set(),
  quote: null,
  earliestSlotInfo: null,
  calendarCache: new Map(),
  slotCache: new Map(),
  slotPrefetchInFlight: new Map(),
  calendarBatchInFlight: new Map(),   // `${year}_${month}_${g}_${duration}` → 진행 중 calendar-batch 약속(fetchAndStoreCalendarBatch)
  slotMonthFlights: new Map(),   // `${year}_${month}_${g}_${duration}` → { promise, at, done } — 월 단위 슬롯 일괄 조회(prefetchSlotsMonth)
  gutschein: null,
  gutscheinDraftId: '',
  gutscheinTimer: null,
  prize: null
};

const els = {
  shell: document.querySelector('.shell'),
  hero: document.querySelector('.hero'),
  heroLangPanel: document.getElementById('heroLangPanel'),
  heroTitle: document.getElementById('heroTitle'),
  banner: document.getElementById('statusBanner'),
  noticePanel: document.getElementById('noticePanel'),
  noticeTitle: document.getElementById('noticeTitle'),
  noticeBody: document.getElementById('noticeBody'),
  noticeMeta: document.getElementById('noticeMeta'),
  closureBanner: document.getElementById('closureBanner'),
  closureBannerTitle: document.getElementById('closureBannerTitle'),
  closureBannerBody: document.getElementById('closureBannerBody'),
  closureBannerMeta: document.getElementById('closureBannerMeta'),
  promoHighlightPanel: document.getElementById('promoHighlightPanel'),
  promoHighlightEyebrow: document.getElementById('promoHighlightEyebrow'),
  promoHighlightTitle: document.getElementById('promoHighlightTitle'),
  promoHighlightBody: document.getElementById('promoHighlightBody'),
  promoHighlightState: document.getElementById('promoHighlightState'),
  promoHighlightNames: document.getElementById('promoHighlightNames'),
  promoHighlightPeriod: document.getElementById('promoHighlightPeriod'),
  promoHighlightButton: document.getElementById('promoHighlightButton'),
  promoHighlightButtonSub: document.getElementById('promoHighlightButtonSub'),
  heroLead: document.getElementById('heroLead'),
  loadingCopy: document.getElementById('loadingCopy'),
  groupHelp: document.getElementById('groupHelp'),
  groupGrid: document.getElementById('groupGrid'),
  tilesStop: document.getElementById('tilesStop'),
  productHelp: document.getElementById('productHelp'),
  productGrid: document.getElementById('productGrid'),
  productDetail: document.getElementById('productDetail'),
  quickSlotBox: document.getElementById('quickSlotBox'),
  passportPanel: document.getElementById('passportPanel'),
  passportCountries: document.getElementById('passportCountries'),
  passportAddConfigBtn: document.getElementById('passportAddConfigBtn'),
  passportHint: document.getElementById('passportHint'),
  generalPanel: document.getElementById('generalPanel'),
  generalCopy: document.getElementById('generalCopy'),
  ageField: document.getElementById('ageField'),
  ageGrid: document.getElementById('ageGrid'),
  seniorWarning: document.getElementById('seniorWarning'),
  profileAgeField: document.getElementById('profileAgeField'),
  profileAgeInput: document.getElementById('profileAgeInput'),
  babyTypeField: document.getElementById('babyTypeField'),
  babyTypeHint: document.getElementById('babyTypeHint'),
  babyTypeGrid: document.getElementById('babyTypeGrid'),
  babyStudioUpsell: document.getElementById('babyStudioUpsell'),
  tileGuide: document.getElementById('tileGuide'),
  siblingField: document.getElementById('siblingField'),
  siblingLabel: document.getElementById('siblingLabel'),
  siblingCount: document.getElementById('siblingCount'),
  siblingHint: document.getElementById('siblingHint'),
  optionField: document.getElementById('optionField'),
  reshootingField: document.getElementById('reshootingField'),
  reshootingConsent: document.getElementById('reshootingConsent'),
  earlyStartConsent: document.getElementById('earlyStartConsent'),
  reshootingText: document.getElementById('reshootingText'),
  peopleField: document.getElementById('peopleField'),
  generalPeople: document.getElementById('generalPeople'),
  generalPeopleCustom: document.getElementById('generalPeopleCustom'),
  studioFamilyField: document.getElementById('studioFamilyField'),
  studioFamilyInput: document.getElementById('studioFamilyInput'),
  optionGrid: document.getElementById('optionGrid'),
  passAddonField: document.getElementById('passAddonField'),
  passAddonToggle: document.getElementById('passAddonToggle'),
  passAddonPeopleField: document.getElementById('passAddonPeopleField'),
  passAddonPeople: document.getElementById('passAddonPeople'),
  passAddonPriceTag: document.getElementById('passAddonPriceTag'),
  bgField: document.getElementById('bgField'),
  bgHelp: document.getElementById('bgHelp'),
  bgGrid: document.getElementById('bgGrid'),
  bgRecList: document.getElementById('bgRecList'),
  calendarHint: document.getElementById('calendarHint'),
  monthLabel: document.getElementById('monthLabel'),
  calendarWeekdays: document.getElementById('calendarWeekdays'),
  calendarGrid: document.getElementById('calendarGrid'),
  slotPanelTitle: document.getElementById('slotPanelTitle'),
  slotHint: document.getElementById('slotHint'),
  slotGrid: document.getElementById('slotGrid'),
  reviewBox: document.getElementById('reviewBox'),
  formHelp: document.getElementById('formHelp'),
  form: document.getElementById('bookingForm'),
  addressField: document.getElementById('addressField'),
  businessInvoiceFields: document.getElementById('businessInvoiceFields'),
  otherCountryField: document.getElementById('otherCountryField'),
  locationField: document.getElementById('locationField'),
  locationInfo: document.getElementById('locationInfo'),
  locationInput: document.getElementById('locationInput'),
  businessField: document.getElementById('businessField'),
  bizConfigField: document.getElementById('bizConfigField'),
  bizMode: document.getElementById('bizMode'),
  bizHours: document.getElementById('bizHours'),
  bizEdit: document.getElementById('bizEdit'),
  bizEditField: document.getElementById('bizEditField'),
  bizAddonGrid: document.getElementById('bizAddonGrid'),
  bizAddonHelp: document.getElementById('bizAddonHelp'),
  businessInput: document.getElementById('businessInput'),
  surveyField: document.getElementById('surveyField'),
  surveyGrid: document.getElementById('surveyGrid'),
  babyNameField: document.getElementById('babyNameField'),
  payerNameField: document.getElementById('payerNameField'),
  submitBtn: document.getElementById('submitBtn'),
  stepWarnings: {
    step1: document.getElementById('step1Warning'),
    step2: document.getElementById('step2Warning'),
    step3: document.getElementById('step3Warning'),
    step5: document.getElementById('step5Warning')
  },
  resultBox: document.getElementById('resultBox'),
  successPanel: document.getElementById('successPanel'),
  loadingScreen: document.getElementById('loadingScreen'),
  prevMonthBtn: document.getElementById('prevMonthBtn'),
  nextMonthBtn: document.getElementById('nextMonthBtn'),
  langButtons: Array.from(document.querySelectorAll('.lang-btn')),
  wizardButtons: {
    step1Next: document.getElementById('step1NextBtn'),
    step2Back: document.getElementById('step2BackBtn'),
    step2Next: document.getElementById('step2NextBtn'),
    step3Back: document.getElementById('step3BackBtn'),
    step3Next: document.getElementById('step3NextBtn'),
    step5Back: document.getElementById('step5BackBtn')
  },
  stepPanels: {
    step1: document.getElementById('stepPanel1'),
    step2: document.getElementById('stepPanel2'),
    step3: document.getElementById('stepPanel3'),
    step5: document.getElementById('stepPanel5')
  }
};

/* ⚠ boot() 호출은 이 파일 **맨 끝**에 있다. 여기서 부르면 안 된다.
   boot() 의 캐시 분기는 첫 await 이전에 동기로 renderInitData 까지 실행하는데, 그 시점엔 이 아래에
   선언된 모듈 최상위 const 들이 아직 TDZ 라 ReferenceError 로 죽는다(실측: FAMEVT_PRODUCT_IDS,
   booking.js:2917 → getGroupProducts → renderGroups). 캐시가 없을 땐 await 뒤에 렌더해서 안 터졌기에
   "같은 탭에서 5분 내 새로고침한 고객만 로딩 화면에서 멈추는" 형태로 오래 숨어 있었다. */
/* 서비스 페이지에서 넘어온 방문은 촬영 종류가 이미 정해져 있다 — ?g=prof 처럼 타일 키(GROUP_META)를 받으면
   1단계를 건너뛴다. 상품 목록이 있어야 selectGroup 이 동작하므로 init 렌더 뒤에, 페이지 로드당 한 번만. */
let deepLinkGroupDone = false;
function applyDeepLinkGroup() {
  if (deepLinkGroupDone || !hasUsableProductData(state.init)) return;
  try {
    const key = String(new URLSearchParams(window.location.search).get('g') || '').trim().toLowerCase();
    // hideIfEmpty 타일은 카탈로그에 상품이 없는 동안 숨는다 — 그동안은 ?g= 도 모르는 키처럼 넘긴다(열면 고를 것이 없는 빈 2단계였다).
    // 저장해 둔 카탈로그(12시간)가 낡아서 숨은 것일 수 있다 — 연 링크만 끝난 것으로 적어, 새 카탈로그가 오면 한 번 더 본다.
    const tileShown = key && Object.prototype.hasOwnProperty.call(GROUP_META, key) && (!GROUP_META[key].hideIfEmpty || getGroupProducts(key).length);
    if (tileShown && !state.selectedGroup) {
      deepLinkGroupDone = true;
      selectGroup(key, { tapped: false });
    }
  } catch (error) {
    console.error(error);   // 편의 기능 — 실패해도 1단계부터 그대로 진행된다
  }
}

/* 다른 화면에서 이어 온 것: 드레스 페이지의 ?dress=03 은 요청사항에, 상품권의 ?code= 는 상품권 칸에 적어 둔다. 손님이 고치거나 지우실 수 있다.
   값이 아니라 기본값(defaultValue)에 적는다 — 촬영·상품을 고를 때마다 form.reset() 이 칸을 비우는데, 기본값은 그때 되살아난다 */
function applyLinkExtras() {
  const params = new URLSearchParams(window.location.search), no = params.get('dress') || '';
  if (/^0[1-6]$/.test(no)) els.form.elements.memo.defaultValue = getCopy().dressNote(no);
  const code = String(params.get('code') || '').trim().toUpperCase();
  if (/^[A-Z0-9-]{6,30}$/.test(code)) { document.getElementById('gutscheinCodeInput').defaultValue = code; document.getElementById('extrasBox').open = true; }
}

/* 촬영이나 구성을 바꿔도 손님이 적은 것은 남긴다. 동의, 상품권, 아기 이름처럼 상품에 딸린 것은 새로 받는다 */
const KEPT_FIELDS = ['name', 'phone', 'email', 'address', 'refLinks', 'memo', 'heardFrom', 'businessInvoiceNeeded', 'businessCompanyName', 'businessCompanyAddress', 'businessVatId', 'businessInvoiceEmail', 'businessInvoiceRef'];
function clearChoices() {
  const fields = [...KEPT_FIELDS.map((key) => els.form.elements[key]), getPhoneCountrySelect(els.form.elements.phone)].filter(Boolean);
  const typed = fields.map((field) => (field.type === 'checkbox' ? field.checked : field.value));
  els.form.reset();
  fields.forEach((field, i) => { if (field.type === 'checkbox') field.checked = typed[i]; else if (field.value !== typed[i]) field.value = typed[i]; });
}

async function boot() {
  wireEvents();
  applyCopy();
  applyLinkExtras();
  pingFunnelOnce('visit', { targets: [langOrigin] });
  const cachedInit = readInitDataCache();
  if (cachedInit) {
    renderInitData(cachedInit);
    applyDeepLinkGroup();
    setBanner(getIdleBannerText(), 'success');
    hideLoadingScreen();
  }
  try {
    const initData = await fetchInitData();
    const normalizedInitData = normalizeInitData(initData);
    if (hasUsableProductData(normalizedInitData)) writeInitDataCache(normalizedInitData);
    renderInitData(normalizedInitData);
    applyDeepLinkGroup();
    setBanner(getIdleBannerText(), 'success');
  } catch (error) {
    console.error(error);
    if (!cachedInit) setBanner(`${getCopy().initFail}: ${errText(error)}`, 'error');
  } finally {
    if (!cachedInit) hideLoadingScreen();
  }
}

function renderInitData(initData) {
  state.init = normalizeInitData(initData);
  renderPassportHint();   // 가족 할인 요율은 init 설정값
  syncSelectedProductWithInitData();
  if (hasSnapPlaces() && state.selectedProduct?.g === 'snap' && !state.snapPlace) state.snapPlace = isSnapCity() ? state.selectedProduct.id : 'ffm';   // 저장된 옛 목록으로 고른 구성 — 장소를 다시 묻지 않는다
  const visibleProducts = getVisibleProductsForSelectedGroup();
  renderGroups();
  renderProducts(visibleProducts);
  renderPassportCountries();
  renderSurveyChips();
  renderGeneralPanel();
  renderProductDetail();
  renderReview();
  refreshStepLocks();
  renderNoticePanel();
  renderPromoHighlightPanel();
}

function getInitProducts(initData = state.init) {
  return Array.isArray(initData?.products) ? initData.products : [];
}

function hasUsableProductData(initData) {
  return getInitProducts(initData).length > 0;
}

function mergeProductsById(primaryProducts, fallbackProducts) {
  const merged = [];
  const seen = new Set();
  [...(primaryProducts || []), ...(fallbackProducts || [])].forEach((product) => {
    const key = String(product?.id || '').trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(product);
  });
  return merged;
}

function normalizeInitData(initData) {
  const normalized = initData && typeof initData === 'object' ? { ...initData } : {};
  const incomingProducts = getInitProducts(normalized);
  const fallbackProducts = getInitProducts(state.init);
  let products = incomingProducts;
  if (!products.length && fallbackProducts.length) {
    products = fallbackProducts;
  } else if (fallbackProducts.length) {
    const selectedGroupProducts = state.selectedGroup
      ? fallbackProducts.filter((product) => product.g === state.selectedGroup)
      : [];
    const selectedProductGroup = state.selectedProduct?.g || state.selectedGroup;
    const selectedProductProducts = selectedProductGroup
      ? fallbackProducts.filter((product) => product.g === selectedProductGroup)
      : [];
    if (selectedGroupProducts.length && !products.some((product) => product.g === state.selectedGroup)) {
      products = mergeProductsById(products, selectedGroupProducts);
    }
    if (state.selectedProduct?.id && !products.some((product) => product.id === state.selectedProduct.id)) {
      products = mergeProductsById(products, selectedProductProducts);
    }
  }
  normalized.products = products;
  return normalized;
}

function getVisibleProductsForSelectedGroup(initData = state.init) {
  const products = getInitProducts(initData);
  if (!state.selectedGroup) return [];
  const tileMeta = GROUP_META[state.tileKey] || {};
  const filter = tileMeta.productFilter;
  // anyGroup 타일(백일·돌)은 상품을 고르면 selectedGroup 이 그 상품 그룹으로 바뀐다 — 그룹으로 거르면 상품이 사라진다
  return products.filter((item) => (tileMeta.anyGroup || item.g === state.selectedGroup) && (!filter || filter(item)));
}

function syncSelectedProductWithInitData() {
  if (!state.selectedProduct?.id) return;
  const products = getInitProducts();
  const latestProduct = products.find((item) => item.id === state.selectedProduct.id);
  if (latestProduct) {
    state.selectedProduct = latestProduct;
    state.selectedGroup = latestProduct.g || state.selectedGroup;
    return;
  }
  state.selectedProduct = null;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.quote = null;
  state.earliestSlotInfo = null;
}

function readInitDataCache() {
  try {
    const raw = globalThis.localStorage?.getItem(INIT_CACHE_KEY)
      // 이전 배포에서 sessionStorage 에 남은 스냅샷도 한 번은 살려 쓴다(전환 시 빈 화면 방지)
      || globalThis.sessionStorage?.getItem(INIT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.savedAt || Date.now() - Number(parsed.savedAt) > INIT_CACHE_TTL_MS) return null;
    return hasUsableProductData(parsed.data) ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeInitDataCache(data) {
  try {
    globalThis.localStorage?.setItem(INIT_CACHE_KEY, JSON.stringify({
      savedAt: Date.now(),
      data
    }));
  } catch {}
}

function hideLoadingScreen() {
  if (!els.loadingScreen) return;
  window.setTimeout(() => {
    els.loadingScreen.classList.add('is-hidden');
  }, 180);
}

function wireEvents() {
  wireLook();
  els.prevMonthBtn.addEventListener('click', () => changeMonth(-1));
  els.nextMonthBtn.addEventListener('click', () => changeMonth(1));
  els.form.addEventListener('submit', onSubmit);
  setupBookingContactHelpers();
  document.getElementById('gutscheinApplyBtn')?.addEventListener('click', applyGutscheinCode);
  document.getElementById('gutscheinCodeInput')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); applyGutscheinCode(); }
  });
  window.addEventListener('pagehide', () => {
    if (state.gutschein) fireGutscheinRelease(state.gutschein.code, state.gutschein.holdToken);
  });
  els.wizardButtons.step1Next?.addEventListener('click', () => {
    if (!state.selectedGroup) {
      setBanner(
        state.lang === 'en'
          ? 'Please choose a shoot category first.'
          : state.lang === 'de'
            ? 'Bitte wählen Sie zuerst eine Aufnahmekategorie.'
            : '촬영 종류를 먼저 선택해 주세요.',
        'error'
      );
      return;
    }
    goToStep(2);
  });
  els.wizardButtons.step2Back?.addEventListener('click', () => goToStep(1));
  els.wizardButtons.step2Next?.addEventListener('click', async () => {
    if (!state.selectedProduct) {
      setBanner(
        state.lang === 'en'
          ? 'Please choose a package first.'
          : state.lang === 'de'
            ? 'Bitte wählen Sie zuerst ein Paket.'
            : '세부 상품을 먼저 선택해 주세요.',
        'error'
      );
      return;
    }
    if (state.selectedProduct.g === 'pass' && !hasPassportCountrySelections()) {
      setBanner(getCopy().countryRequired, 'error');
      return;
    }
    if (state.selectedProduct.g === 'pass' && state.selectedCountries.includes('OTHER') && !String(els.form.elements.otherCountry?.value || '').trim()) {
      setBanner(
        state.lang === 'en'
          ? 'Please enter the other country name.'
          : state.lang === 'de'
            ? 'Bitte geben Sie den Namen des anderen Landes ein.'
            : '기타 국가명을 입력해 주세요.',
        'error'
      );
      return;
    }
    if ((state.selectedProduct.g === 'snap' || state.selectedProduct.g === 'wed') && !getBookingPlace()) {
      setBanner(getLocationRequiredText(), 'error');
      return;
    }
    if (getMaxUnlockedStep() < 3) return;
    els.calendarGrid.classList.remove('empty-state');
    els.calendarGrid.innerHTML = renderPanelLoading(getCopy().loadCalendar);
    els.slotGrid.classList.add('empty-state');
    els.slotGrid.innerHTML = `<div class="empty-state">${escapeHtml(getCopy().slotGridEmpty)}</div>`;
    goToStep(3);
    await refreshQuote();
    // 스텝2에서 인원·옵션을 바꿔 총소요가 달라졌으면 이전에 고른 시간은 무효 — 화면만 지워지고 상태가 남아 그대로 제출되던 문제
    if (state.selectedSlot && state.slotPickedDuration !== getCalendarDuration()) {
      state.selectedSlot = '';
      state.selectedSlotMeta = null;
      state.bookingRequestId = null;
      updateSubmitState();
    }
    if (!state.selectedDate && state.earliestSlotInfo?.dateKey) {   // 이번 달이 다 찼으면 빈 날이 있는 달부터 보여 준다
      const [year, month] = state.earliestSlotInfo.dateKey.split('-').map(Number);
      state.calendarYear = year;
      state.calendarMonth = month - 1;
    }
    els.calendarHint.textContent = calendarHintText();
    setBanner(getCopy().loadCalendar, 'loading');
    await loadCalendar();
  });
  els.wizardButtons.step3Back?.addEventListener('click', () => goToStep(2));
  els.wizardButtons.step3Next?.addEventListener('click', () => {
    if (!state.selectedDate) {
      setBanner(
        state.lang === 'en'
          ? 'Please choose a date first.'
          : state.lang === 'de'
            ? 'Bitte wählen Sie zuerst ein Datum.'
            : '날짜를 먼저 선택해 주세요.',
        'error'
      );
      return;
    }
    if (!state.selectedSlot) {
      setBanner(
        state.lang === 'en'
          ? 'Please choose an available time first.'
          : state.lang === 'de'
            ? 'Bitte wählen Sie zuerst eine verfügbare Uhrzeit.'
            : '예약 가능한 시간을 먼저 선택해 주세요.',
        'error'
      );
      return;
    }
    goToStep(5);
  });
  els.wizardButtons.step5Back?.addEventListener('click', () => goToStep(3));
  els.form.elements.otherCountry?.addEventListener('input', async () => {
    await handleQuoteInputChange();
    refreshStepLocks();
  });
  els.form.elements.marketing?.addEventListener('change', handleMarketingChange);
  els.form.elements.contractTermsConsent?.addEventListener('change', () => { syncSelectAllRequired(); refreshStepLocks(); });
  els.form.elements.gdprConsent?.addEventListener('change', () => { syncSelectAllRequired(); refreshStepLocks(); });
  els.form.elements.name?.addEventListener('input', () => { renderReturnNotice(); refreshStepLocks(); syncNameWarn(false); });
  els.form.elements.name?.addEventListener('change', () => syncNameWarn(true));
  els.form.elements.phone?.addEventListener('input', () => { renderReturnNotice(); refreshStepLocks(); scheduleContactLookup(); });
  els.form.elements.email?.addEventListener('input', () => { renderReturnNotice(); refreshStepLocks(); scheduleContactLookup(); });
  els.form.elements.email?.addEventListener('change', maybeLookupContact);
  els.form.elements.phone?.addEventListener('change', maybeLookupContact);
  els.form.elements.address?.addEventListener('input', refreshStepLocks);
  els.form.elements.businessInvoiceNeeded?.addEventListener('change', async () => {
    syncConditionalFields();
    await handleQuoteInputChange(); // 여권 5인 이상 가족 할인은 법인 인보이스 체크 시 빠진다
    renderReview();
    refreshStepLocks();
  });
  ['businessCompanyName', 'businessCompanyAddress', 'businessVatId', 'businessInvoiceEmail', 'businessInvoiceRef'].forEach((fieldName) => {
    els.form.elements[fieldName]?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  });
  els.profileAgeInput?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.studioFamilyInput?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.form.elements.babyName?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.reshootingConsent?.addEventListener('change', () => { syncSelectAllRequired(); refreshStepLocks(); });
  els.earlyStartConsent?.addEventListener('change', refreshStepLocks);
  document.getElementById('selectAllRequired')?.addEventListener('change', (event) => { toggleAllRequired(event); refreshStepLocks(); });
  els.locationInput?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.businessInput?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.bizMode?.addEventListener('change', async () => {
    state.businessMode = els.bizMode.value || 'photo';
    if (!businessModeUsesVideo(state.businessMode)) state.businessVideoEdit = 'raw';
    renderBusinessOptions();
    await handleQuoteInputChange();
    refreshStepLocks();
  });
  els.bizHours?.addEventListener('change', async () => {
    state.businessHours = els.bizHours.value || '2';
    await handleQuoteInputChange();
    refreshStepLocks();
  });
  els.bizEdit?.addEventListener('change', async () => {
    state.businessVideoEdit = els.bizEdit.value || 'raw';
    await handleQuoteInputChange();
    refreshStepLocks();
  });
  els.form.elements.memo?.addEventListener('input', () => { renderReview(); refreshStepLocks(); });
  els.passportAddConfigBtn?.addEventListener('click', () => {
    syncPassportConfigs();
    state.passportConfigs.push(createDefaultPassportConfig());
    renderPassportCountries();
    handleQuoteInputChange();   // 새 구성엔 국가가 없다 — 버튼과 안내 문구는 이 함수가 견적 응답 전에 바로 맞춘다
  });
  els.generalPeople.addEventListener('change', () => {
    els.generalPeopleCustom?.classList.toggle('hidden-field', els.generalPeople.value !== 'custom');
    handleQuoteInputChange();
  });
  els.generalPeopleCustom?.addEventListener('input', handleQuoteInputChange);
  els.generalPeopleCustom?.addEventListener('change', () => {
    const v = parseInt(els.generalPeopleCustom.value, 10) || 0;
    if (v > 0 && v <= 5) { els.generalPeople.value = String(v); els.generalPeopleCustom.classList.add('hidden-field'); }
    else els.generalPeopleCustom.value = String(Math.max(6, Math.min(99, v || 6)));
    handleQuoteInputChange();
  });
  els.passAddonToggle?.addEventListener('change', () => {
    els.passAddonPeopleField?.classList.toggle('hidden-field', !els.passAddonToggle.checked);
    handleQuoteInputChange();
  });
  els.passAddonPeople?.addEventListener('change', handleQuoteInputChange);
  els.siblingCount?.addEventListener('change', () => {
    state.siblingCount = Number(els.siblingCount.value) || 0;
    renderReview();
    handleQuoteInputChange().then(() => refreshStepLocks());
  });
  els.langButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.lang) setLang(button.dataset.lang);
    });
  });
}

function getContactHelperCopy() {
  if (state.lang === 'en') {
    return {
      emailDomain: 'Email domain',
      addressPlaceholder: 'Postcode or address',
      addressButton: 'Check address',
      addressEmpty: 'Enter a postcode or address.',
      addressChecking: 'Checking address...',
      addressDone: 'Address checked',
      addressFail: 'Could not find the address.'
    };
  }
  if (state.lang === 'de') {
    return {
      emailDomain: 'E-Mail-Domain',
      addressPlaceholder: 'PLZ oder Adresse',
      addressButton: 'Adresse prüfen',
      addressEmpty: 'Bitte PLZ oder Adresse eingeben.',
      addressChecking: 'Adresse wird geprüft...',
      addressDone: 'Adresse geprüft',
      addressFail: 'Adresse wurde nicht gefunden.'
    };
  }
  return {
    emailDomain: '이메일 도메인',
    addressPlaceholder: '우편번호 또는 주소',
    addressButton: '주소 확인',
    addressEmpty: '우편번호나 주소를 입력해 주세요.',
    addressChecking: '주소 확인 중...',
    addressDone: '주소 확인 완료',
    addressFail: '주소를 찾지 못했습니다.'
  };
}

function splitPhoneValue(value, fallbackCountryCode = '+49') {
  let clean = String(value || '').trim().replace(/[^\d+]/g, '');
  if (!clean) return { code: '', rest: '', value: '' };
  if (clean.startsWith('00')) clean = `+${clean.slice(2)}`;
  const fallback = String(fallbackCountryCode || '+49').trim().replace(/[^\d+]/g, '') || '+49';
  if (!clean.startsWith('+')) {
    clean = clean.startsWith('0') ? `${fallback}${clean.slice(1)}` : `${fallback}${clean}`;
  }
  const knownCodes = CONTACT_COUNTRY_PRESETS.map((item) => item.value).sort((a, b) => b.length - a.length);
  let code = knownCodes.find((candidate) => clean.startsWith(candidate)) || '';
  let rest = '';
  if (code) {
    rest = clean.slice(code.length);
  } else {
    const match = clean.match(/^(\+\d{1,3})(\d+)$/);
    if (!match) return { code: '', rest: '', value: clean };
    code = match[1];
    rest = match[2];
  }
  return { code, rest, value: clean };
}

function formatPhoneDisplay(value, fallbackCountryCode = '+49') {
  const parsed = splitPhoneValue(value, fallbackCountryCode);
  if (!parsed.code) return parsed.value || String(value || '').trim();
  let rest = parsed.rest || '';
  const chunks = [];
  if (rest.length > 6) {
    chunks.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  while (rest.length > 4) {
    chunks.push(rest.slice(0, 3));
    rest = rest.slice(3);
  }
  if (rest) chunks.push(rest);
  return `${parsed.code}${chunks.length ? ` ${chunks.join(' ')}` : ''}`;
}

function dispatchContactFieldInput(field) {
  try {
    field.dispatchEvent(new Event('input', { bubbles: true }));
  } catch {}
}

function getPhoneCountrySelect(input) {
  return input?.closest('.contact-helper-control')?.querySelector('[data-role="phone-country"]') || null;
}

function applyPhoneCountryPreset(input, countryCode) {
  if (!input) return;
  const formatted = formatPhoneDisplay(input.value, countryCode || '+49');
  input.value = formatted;
  const parsed = splitPhoneValue(formatted, countryCode || '+49');
  const select = getPhoneCountrySelect(input);
  if (select && parsed.code && CONTACT_COUNTRY_PRESETS.some((item) => item.value === parsed.code)) {
    select.value = parsed.code;
  }
  dispatchContactFieldInput(input);
}

function normalizeEmailInput(input) {
  if (!input) return;
  input.value = String(input.value || '').trim().replace(/\s+/g, '').toLowerCase();
  dispatchContactFieldInput(input);
}

function enhanceBookingPhoneInput(input) {
  if (!input || input.dataset.contactEnhanced === 'phone') return;
  input.dataset.contactEnhanced = 'phone';
  input.setAttribute('inputmode', 'tel');
  input.placeholder = input.placeholder || '+49 176 60939400';

  const wrapper = document.createElement('div');
  wrapper.className = 'contact-helper-control contact-helper-phone';
  const select = document.createElement('select');
  select.dataset.role = 'phone-country';
  select.setAttribute('aria-label', 'Phone country code');
  CONTACT_COUNTRY_PRESETS.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.value;
    option.textContent = item.label;
    select.appendChild(option);
  });
  input.parentNode.insertBefore(wrapper, input);
  wrapper.appendChild(select);
  wrapper.appendChild(input);

  input.addEventListener('blur', () => applyPhoneCountryPreset(input, select.value));
  select.addEventListener('change', () => applyPhoneCountryPreset(input, select.value));
}

function enhanceBookingEmailInput(input) {
  if (!input || input.dataset.contactEnhancedEmail === '1') return;
  input.dataset.contactEnhancedEmail = '1';

  const wrapper = document.createElement('div');
  wrapper.className = 'contact-helper-control contact-helper-email';
  const select = document.createElement('select');
  select.dataset.role = 'email-domain';
  select.setAttribute('aria-label', getContactHelperCopy().emailDomain);
  const emptyOption = document.createElement('option');
  emptyOption.value = '';
  emptyOption.textContent = getContactHelperCopy().emailDomain;
  select.appendChild(emptyOption);
  EMAIL_DOMAIN_PRESETS.forEach((domain) => {
    const option = document.createElement('option');
    option.value = domain;
    option.textContent = domain;
    select.appendChild(option);
  });
  input.parentNode.insertBefore(wrapper, input);
  wrapper.appendChild(input);
  wrapper.appendChild(select);

  input.addEventListener('blur', () => normalizeEmailInput(input));
  select.addEventListener('change', () => {
    const domain = select.value;
    if (!domain) return;
    const local = String(input.value || '').trim().split('@')[0];
    if (local) {
      input.value = `${local}${domain}`;
      normalizeEmailInput(input);
    } else {
      input.focus();
    }
    select.value = '';
  });
}

function enhanceBookingAddressInput(field) {
  if (!field || field.dataset.addressEnhanced === '1') return;
  field.dataset.addressEnhanced = '1';
  const copy = getContactHelperCopy();
  const row = document.createElement('div');
  row.className = 'contact-helper-address';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.autocomplete = 'postal-code';
  searchInput.placeholder = copy.addressPlaceholder;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = copy.addressButton;
  const message = document.createElement('div');
  message.className = 'contact-helper-message';
  row.appendChild(searchInput);
  row.appendChild(button);
  row.appendChild(message);
  field.parentNode.insertBefore(row, field.nextSibling);

  const runLookup = async () => {
    const query = String(searchInput.value || field.value || '').trim();
    if (!query) {
      message.textContent = getContactHelperCopy().addressEmpty;
      message.classList.remove('is-success');
      return;
    }
    button.disabled = true;
    message.textContent = getContactHelperCopy().addressChecking;
    message.classList.remove('is-success');
    try {
      const res = await lookupAddress({ query });
      if (res?.found) {
        field.value = res.formattedAddress || res.displayAddress || query;
        message.textContent = [res.postalCode, res.city, res.countryCode].filter(Boolean).join(' · ') || getContactHelperCopy().addressDone;
        message.classList.add('is-success');
        dispatchContactFieldInput(field);
        renderReview();
        refreshStepLocks();
      } else {
        message.textContent = res?.message || getContactHelperCopy().addressFail;
      }
    } catch (error) {
      message.textContent = error?.message || getContactHelperCopy().addressFail;
    } finally {
      button.disabled = false;
    }
  };

  button.addEventListener('click', runLookup);
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runLookup();
    }
  });
}

function normalizeBookingContactFields() {
  const fields = els.form?.elements;
  if (!fields) return;
  const phone = fields.phone;
  if (phone) {
    const select = getPhoneCountrySelect(phone);
    applyPhoneCountryPreset(phone, select?.value || '+49');
  }
  normalizeEmailInput(fields.email);
  normalizeEmailInput(fields.businessInvoiceEmail);
}

function setupBookingContactHelpers() {
  const fields = els.form?.elements;
  if (!fields) return;
  enhanceBookingPhoneInput(fields.phone);
  enhanceBookingEmailInput(fields.email);
  enhanceBookingAddressInput(fields.address);
  enhanceBookingEmailInput(fields.businessInvoiceEmail);
  enhanceBookingAddressInput(fields.businessCompanyAddress);
}

function getCopy() {
  return COPY[state.lang] || COPY.ko;
}

// 통신 오류는 코드(TIMEOUT·NETWORK·GATEWAY)로 현재 언어 문구를 찾고, 서버가 준 메시지(SERVER)는 그대로 쓴다.
function errText(error) {
  return getCopy().apiError?.[error?.code] || error?.message || String(error);
}

/* 상담 창구는 홈페이지 문의 폼으로 통합됐다 (2026-08-26) — 실제 문의가 전부 그쪽으로 들어왔고,
   여기서만 도달되던 /consultation 은 유입이 사실상 없었다. 언어별 경로로 바로 보낸다.
   (구 /consultation URL 도 netlify 에서 301 로 넘어가지만, 링크는 처음부터 새 주소를 가리킨다.) */
const CONTACT_PATH_BY_LANG = { ko: '/ko/contact/', en: '/en/contact/', de: '/contact/' };
function getConsultationUrl() {
  const path = CONTACT_PATH_BY_LANG[state.lang] || CONTACT_PATH_BY_LANG.de;
  return `https://studio-mean.com${path}`;
}

function syncConsultationLinks() {
  const href = getConsultationUrl();
  document.querySelectorAll('[data-consultation-link], #consultationCtaLink').forEach((link) => {
    link.setAttribute('href', href);
  });
}

function syncLanguageControls() {
  els.langButtons.forEach((item) => item.classList.toggle('active', item.dataset.lang === state.lang));
  syncDocumentLang(state.lang);
}

function setLang(lang) {
  if (!SUPPORTED_LANGS.has(lang)) return;
  if (state.lang && lang !== state.lang) pingFunnelOnce('lang_switch', { targets: [`${state.lang}_${lang}`] });
  state.lang = lang;
  persistLang(lang);
  updateLangQueryParam(lang);
  syncLanguageControls();
  applyCopy();
  renderGroups();
  renderProducts(state.selectedGroup ? getVisibleProductsForSelectedGroup() : (state.init?.products || []));
  renderPassportCountries();
  renderSurveyChips();
  renderGeneralPanel();
  renderProductDetail();
  renderReview();
  refreshStepLocks();
  if (state.selectedProduct) {
    els.calendarHint.textContent = calendarHintText();
  }
}

function updateLangQueryParam(lang) {
  try {
    const url = new URL(globalThis.location.href);
    url.searchParams.set('lang', lang);
    globalThis.history?.replaceState(globalThis.history.state, '', url.toString());
  } catch {
    // Keep language switching functional even if history state is unavailable.
  }
}

function createDefaultPassportConfig(defaultCountries = []) {
  return { countries: [...defaultCountries], people: 1 };
}

function syncPassportConfigs() {
  if (!Array.isArray(state.passportConfigs) || !state.passportConfigs.length) {
    state.passportConfigs = [createDefaultPassportConfig(['KR'])];
  }
  state.passportConfigs = state.passportConfigs.map((config, index) => {
    const countries = Array.isArray(config?.countries) ? config.countries.filter(Boolean) : [];
    const people = Math.max(1, Number(config?.people || 1));
    if (index === 0 && !countries.length) return { countries: ['KR'], people };
    return { countries, people };
  });
}

function getPassportPeopleCount() {
  syncPassportConfigs();
  return state.passportConfigs.reduce((sum, config) => sum + Number(config.people || 1), 0);
}

function getSelectedPeopleValue(selectEl, inputEl, fallback = 1) {
  const selected = String(selectEl?.value || fallback);
  if (selected === 'custom') {
    const custom = Math.max(6, Number(inputEl?.value || 6));
    return Number.isFinite(custom) ? custom : 6;
  }
  const parsed = Number(selected || fallback);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function syncPassportPersonCountries() {
  syncPassportConfigs();
  state.passportPersonCountries = state.passportConfigs.flatMap((config) =>
    Array.from({ length: Math.max(1, Number(config.people || 1)) }, () => [...config.countries])
  );
  state.selectedCountries = [
    ...new Set(
      state.passportPersonCountries.flatMap((codes) => Array.isArray(codes) ? codes.filter(Boolean) : [])
    )
  ];
}

function hasPassportCountrySelections() {
  if (state.selectedProduct?.g !== 'pass') return true;
  syncPassportConfigs();
  return state.passportConfigs.every((config) => Array.isArray(config.countries) && config.countries.length > 0);
}

function getPassportCountryReviewLabel() {
  syncPassportConfigs();
  return state.passportConfigs.map((config) => {
    const label = (Array.isArray(config.countries) ? config.countries : [])
      .map((code) => {
        const item = COUNTRY_OPTIONS.find((entry) => entry.code === code);
        return item ? (item.label[state.lang] || item.label.ko) : code;
      })
      .join(' + ');
    return state.lang === 'en'
      ? `${config.people} ${config.people > 1 ? 'people' : 'person'}: ${label}`
      : state.lang === 'de'
        ? `${config.people} ${config.people > 1 ? 'Personen' : 'Person'}: ${label}`
        : `${config.people}명: ${label}`;
  }).join(' / ');
}

function buildPassportMemoPrefix() {
  if (state.selectedProduct?.g !== 'pass') return '';
  syncPassportConfigs();
  const rows = state.passportConfigs.map((config) => {
    const label = (Array.isArray(config.countries) ? config.countries : [])
      .map((code) => {
        const item = COUNTRY_OPTIONS.find((entry) => entry.code === code);
        return item ? (item.label.ko || item.label.en || code) : code;
      })
      .join('+');
    return `${config.people}명:${label}`;
  }).join(', ');
  return rows ? `[국가별 신청] ${rows}` : '';
}

function fillCopy(template, vars = {}) {
  return Object.entries(vars).reduce((acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)), template);
}

function formatDateLabel(dateKey, short = false) {
  const [year, month, day] = String(dateKey || '').split('-').map(Number);
  if (!year || !month || !day) return String(dateKey || '');
  const date = new Date(year, month - 1, day);
  if (state.lang === 'ko') return `${short ? '' : `${year}년 `}${month}월 ${day}일(${'일월화수목금토'[date.getDay()]})`;
  return new Intl.DateTimeFormat(state.lang === 'de' ? 'de-DE' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(short ? {} : { year: 'numeric' }) }).format(date);
}

function formatDateTimeLabel(dateKey, timeLabel) {
  const datePart = formatDateLabel(dateKey);
  const timePart = String(timeLabel || '').trim();
  return timePart ? `${datePart} ${timePart}` : datePart;
}

function getBusinessInvoiceFormData(source = null) {
  const formData = source instanceof FormData ? source : new FormData(els.form);
  return {
    needed: formData.get('businessInvoiceNeeded') === 'on',
    companyName: String(formData.get('businessCompanyName') || '').trim(),
    companyAddress: String(formData.get('businessCompanyAddress') || '').trim(),
    vatId: String(formData.get('businessVatId') || '').trim(),
    invoiceEmail: String(formData.get('businessInvoiceEmail') || '').trim(),
    reference: String(formData.get('businessInvoiceRef') || '').trim()
  };
}

/* 여권 안내 + 5인 이상 가족·단체 할인 — 요율·인원은 서버 설정과 같은 값(요약의 '가족 단체 할인 적용됨' 줄과 동일).
   applyCopy 는 init 도착 전에도 돌아서, init 을 받은 뒤 renderInitData 에서 한 번 더 부른다. */
function renderPassportHint() {
  if (!els.passportHint) return;
  const copy = getCopy();
  const rate = Number(state.init?.settings?.passFamilyDiscount || 10) || 10;
  els.passportHint.textContent = `${copy.passportHint} ${copy.passportSplitHint} ${copy.passportFamilyHint(rate, PASS_FAMILY_DISCOUNT_MIN_PEOPLE)}`;
}

/* 촬영 당일 다음 예약 할인(엔진의 재방문 할인) 사전 안내 — 대상은 여권·비자가 아닌 상품(엔진 isReturnDiscountEligibleItem_ 와 같은 규칙).
   할인은 당일 촬영이 끝난 뒤 같은 이름 + 전화 또는 이메일이 맞을 때 서버가 판정한다(checkReturnCustomer_). */
function getSameDayRebookNote(item) {
  if (!item || item.g === 'pass' || item.t === 'passport' || isColorProfile(item)) return '';
  const rate = Number(state.init?.settings?.returnDiscount || 10) || 10;
  return getCopy().sameDayRebookNote(rate);
}

function applyCopy() {
  const copy = getCopy();
  document.documentElement.lang = state.lang;
  syncLanguageControls();
  applyLookCopy();
  const gutscheinTitle = document.getElementById('gutscheinTitle');
  if (gutscheinTitle) gutscheinTitle.textContent = state.lang === 'en' ? 'Gift voucher' : state.lang === 'de' ? 'Gutschein' : '상품권 / Gutschein';
  if (els.noticeTitle) els.noticeTitle.textContent = copy.noticeTitle;
  renderClosureBanner();
  if (els.loadingCopy) els.loadingCopy.textContent = copy.loadingCopy;
  syncConsultationLinks();
  setText('generalTitle', copy.generalTitle);
  setText('generalCopy', copy.generalCopy);
  setText('passportTitle', copy.passportTitle);
  setText('passportCopy', copy.passportCopy);
  setText('passportPeopleLabel', copy.passportPeopleLabel);
  setText('passportCountryLabel', copy.passportCountryLabel);
  setText('passportAddConfigBtn', copy.passportConfigAdd);
  setText('generalPeopleLabel', copy.generalPeopleLabel);
  setText('ageFieldLabel', copy.ageFieldLabel);
  setText('ageFieldHint', copy.ageFieldHint);
  setText('profileAgeLabel', copy.profileAgeLabel);
  if (els.profileAgeInput) els.profileAgeInput.placeholder = copy.profileAgePlaceholder;
  setText('babyTypeFieldLabel', copy.babyTypeFieldLabel);
  setText('babyTypeHint', copy.babyTypeHint);
  renderStudioFamilyField();
  setText('optionFieldLabel', copy.optionFieldLabel);
  setText('reshootingTitle', copy.reshootingTitle);
  setText('passAddonTitle', copy.passAddonTitle);
  setText('passAddonCopy', copy.passAddonCopy);
  setText('passAddonPeopleLabel', copy.passAddonPeopleLabel);
  setText('locationLabel', copy.locationLabel);
  setText('businessLabel', copy.businessLabel);
  setText('bizModeLabel', copy.bizModeLabel);
  setText('bizHoursLabel', copy.bizHoursLabel);
  setText('bizEditLabel', copy.bizEditLabel);
  setText('bizAddonLabel', copy.bizAddonLabel);
  setText('surveyFieldLabel', copy.surveyFieldLabel);
  setText('bgFieldLabel', copy.bgFieldLabel);
  setText('nameLabel', copy.nameLabel);
  syncNameWarn(true);
  setText('phoneLabel', copy.phoneLabel);
  setText('emailLabel', copy.emailLabel);
  const emailGmailHint = document.getElementById('emailGmailHint');
  const emailGmailWarn = document.getElementById('emailGmailWarn');
  if (emailGmailHint) emailGmailHint.innerHTML = copy.emailGmailHint;
  if (emailGmailWarn) emailGmailWarn.textContent = copy.emailGmailWarn;
  setText('addressLabel', copy.addressLabel);
  setText('businessInvoiceLabel', copy.businessInvoiceLabel);
  setText('businessInvoiceSub', copy.businessInvoiceSub);
  setText('businessInvoiceFieldsTitle', copy.businessInvoiceFieldsTitle);
  setText('businessInvoiceFieldsCopy', copy.businessInvoiceFieldsCopy);
  setText('businessCompanyNameLabel', copy.businessCompanyNameLabel);
  setText('businessInvoiceEmailLabel', copy.businessInvoiceEmailLabel);
  setText('businessCompanyAddressLabel', copy.businessCompanyAddressLabel);
  setText('businessVatIdLabel', copy.businessVatIdLabel);
  setText('businessInvoiceRefLabel', copy.businessInvoiceRefLabel);
  setText('payerNameLabel', copy.payerNameLabel);
  setText('babyNameLabel', copy.babyNameLabel);
  setText('otherCountryLabel', copy.otherCountryLabel);
  setText('memoLabel', copy.memoLabel);
  ['refLabel', 'refHint', 'refBrowse', 'refHow'].forEach((key) => setText(key, copy[key]));
  setText('heardLabel', copy.heardLabel);
  setText('heardHint', copy.heardHint);
  const heard = els.form.elements.heardFrom;
  if (heard) {   // 배포 순간 옛 HTML 에 새 스크립트가 붙어도 화면이 멎지 않게
    const picked = heard.value;   // 언어를 바꿔도 고른 답은 남긴다
    heard.innerHTML = Object.entries(copy.heardOptions).map(([key, label]) => `<option value="${key}">${label}</option>`).join('');
    heard.value = picked;
  }
  setText('consentTitle', copy.consentTitle);
  setText('consentCopy', copy.consentCopy);
  renderContractTerms(copy);
  renderWiderrufText(copy);
  setText('requiredConsentLabel', copy.requiredConsentLabel);
  setText('optionalConsentLabel', copy.optionalConsentLabel);
  setText('selectAllLabel', copy.selectAllLabel);
  setText('selectAllSub', copy.selectAllSub);
  setText('contractTermsLabel', copy.contractTermsLabel);
  setText('contractTermsSub', copy.contractTermsSub);
  setText('gdprLabel', copy.gdprLabel);
  setText('gdprSub', copy.gdprSub);
  syncMarketingConsentCopy(copy);
  renderPassportHint();
  els.prevMonthBtn.setAttribute('aria-label', copy.monthPrev);
  els.nextMonthBtn.setAttribute('aria-label', copy.monthNext);
  showMonth(els.monthLabel, formatMonthLabel(state.calendarYear, state.calendarMonth, state.lang));
  if (els.slotPanelTitle) els.slotPanelTitle.textContent = copy.slotPanelTitle;
  setText('legendFullLabel', copy.legendFullLabel);
  setText('legendClosedLabel', copy.legendClosedLabel);
  els.submitBtn.textContent = getSubmitLabel(copy);
  if (els.generalPeopleCustom) els.generalPeopleCustom.placeholder = copy.peopleCustomPlaceholder;
  if (els.locationInput) els.locationInput.placeholder = copy.locationPlaceholder;
  if (els.businessInput) els.businessInput.placeholder = copy.businessPlaceholder;
  if (els.form?.elements?.address) els.form.elements.address.placeholder = copy.addressPlaceholder;
  if (els.form?.elements?.payerName) els.form.elements.payerName.placeholder = copy.payerNamePlaceholder;
  if (els.form?.elements?.babyName) els.form.elements.babyName.placeholder = copy.babyNamePlaceholder;
  if (els.form?.elements?.otherCountry) els.form.elements.otherCountry.placeholder = copy.otherCountryPlaceholder;
  const prevLabel = state.lang === 'en' ? 'Back' : state.lang === 'de' ? 'Zurück' : '이전';
  const nextLabel = state.lang === 'en' ? 'Next' : state.lang === 'de' ? 'Weiter' : '다음';
  setText('step1NextBtn', nextLabel);
  setText('step2BackBtn', prevLabel);
  setText('step2NextBtn', nextLabel);
  setText('step3BackBtn', prevLabel);
  setText('step3NextBtn', nextLabel);
  setText('step5BackBtn', prevLabel);
  if (state.selectedDate) {
    const template = state.selectedSlot ? copy.slotLoadedForDate : copy.slotLoadingForDate;
    els.slotHint.textContent = fillCopy(template, { date: formatDateLabel(state.selectedDate) });
  } else {
    els.slotHint.textContent = copy.slotHintEmpty;
  }
  if (!state.selectedProduct && !els.reviewBox.querySelector('.review-list')) {
    els.reviewBox.textContent = copy.reviewEmpty;
  }
  if (!state.selectedProduct) {
    els.calendarHint.textContent = copy.calendarPrompt;
    els.calendarGrid.classList.add('empty-state');
    els.calendarGrid.innerHTML = `<div class="empty-state">${escapeHtml(copy.calendarEmpty)}</div>`;
    els.slotGrid.classList.add('empty-state');
    els.slotGrid.innerHTML = `<div class="empty-state">${escapeHtml(copy.slotGridEmpty)}</div>`;
  } else if (!state.selectedDate && els.slotGrid.classList.contains('empty-state')) {
    els.slotGrid.innerHTML = `<div class="empty-state">${escapeHtml(copy.slotGridEmpty)}</div>`;
  }
  renderEarliestSlotBox();
  if (els.locationInfo) {
    els.locationInfo.textContent = state.lang === 'en'
      ? 'Travel is free within 30 km of our studio (Oberursel). This covers all of Frankfurt. 30–60 km +€30, 60–100 km +€70, beyond 100 km by consultation. Any travel fee is confirmed with your booking confirmation.'
      : state.lang === 'de'
        ? 'Bis 30 km ab Studio (Oberursel) ist die Anfahrt kostenlos. Ganz Frankfurt inklusive. 30–60 km +30 €, 60–100 km +70 €, über 100 km nach Absprache. Eine etwaige Anfahrtspauschale bestätigen wir mit der Buchungsbestätigung.'
        : '스튜디오(오버우어젤)에서 30km까지는 출장비가 없습니다. 프랑크푸르트 전 지역이 여기에 들어갑니다. 30~60km는 €30, 60~100km는 €70이 추가되고, 100km가 넘으면 상담으로 안내드립니다. 출장비는 예약 확정 메일에 함께 적어 드립니다.';
  }
  if (els.reshootingText) {
    els.reshootingText.textContent = state.lang === 'en'
      ? 'Reshooting Policy (Required). If the child cannot continue due to shyness or condition issues, a reshoot may be arranged within 4 weeks at 30% of the original shoot fee.'
      : state.lang === 'de'
        ? 'Nachshooting-Einwilligung (Pflicht). Wenn das Kind am Drehtag wegen Schüchternheit oder Verfassung nicht normal mitmachen kann, kann innerhalb von 4 Wochen ein Nachshooting für 30% des Ursprungspreises vereinbart werden.'
        : '재촬영 약관 동의 (필수): 촬영 당일 아이의 낯가림이나 컨디션 난조로 정상 진행이 어려울 경우, 원 촬영 비용의 30%를 추가 지불하고 4주 이내 재촬영 일정을 잡을 수 있습니다.';
  }
  // 굿샤인 입력 UI — EN/DE 고객에게 한국어 그대로 노출되던 부분(2026-08-31)
  setText('gutscheinCopy', state.lang === 'en'
    ? 'Have a Studio mean gift voucher? Enter the code and apply it.'
    : state.lang === 'de'
      ? 'Sie haben einen Studio mean Gutschein? Code eingeben und anwenden.'
      : 'Studio mean 상품권(Gutschein)이 있다면 코드를 입력하고 적용해 주세요.');
  setText('gutscheinApplyBtn', state.lang === 'en' ? 'Apply' : state.lang === 'de' ? 'Einlösen' : '적용');
  const gIn = document.getElementById('gutscheinCodeInput');
  if (gIn) gIn.placeholder = state.lang === 'ko' ? '예: SM-XXXXXX' : 'z.B. SM-XXXXXX';
  renderPeopleOptions();
  renderWeekdayHeader();
  renderReturnNotice();
  renderNoticePanel();
  renderPromoHighlightPanel();
  // 이미 렌더된 달력·슬롯 배지가 이전 언어로 잔류하지 않게 캐시로 재렌더
  try {
    if (state.selectedProduct && els.calendarGrid && !els.calendarGrid.classList.contains('empty-state')) {
      const dur = getCalendarDuration();
      // 요일 줄과 날짜는 늘 함께 바뀐다(독일어만 월요일 시작) — 지금 그려진 달을 그대로 다시 그린다
      if (els.calendarGrid.querySelector('[data-date]')) renderCalendar(state.calendarDrawn);
      else if (els.calendarGrid.querySelector('.skeleton')) els.calendarGrid.innerHTML = renderCalendarSkeleton();
      if (state.selectedDate) {
        const cs = getCachedSlots(`${state.selectedDate}_${slotGroupOf(state.selectedProduct)}_${dur}`);
        if (Array.isArray(cs)) renderSlots(cs);
      }
    }
  } catch (e) {}
  syncConsentVisibility();
  syncSelectAllRequired();
  renderContractPriceSummary();
  refreshBannerCopy();
}

function syncMarketingConsentCopy(copy = getCopy()) {
  const weddingCopy = getWeddingCopy();
  const isWedding = state.selectedProduct?.g === 'wed';
  setText('marketingLabel', isWedding ? weddingCopy.marketingLabel : copy.marketingLabel);
  setText('marketingSub', isWedding ? weddingCopy.marketingSub : copy.marketingSub);
}

function getLocalizedNoticeText() {
  const settings = state.init?.settings || {};
  const text = String((state.lang === 'en' ? settings.en : state.lang === 'de' ? settings.de : settings.ko) || '').trim();
  // 설정 시트의 공지에는 끝나는 날이 없다. '2026년 12월 31일까지'라고 적힌 가격 안내는 그날이 지나면 띄우지 않는다
  return berlinTodayStr() > '2026-12-31' && /2026년 12월 31일|31 December 2026|31\. Dezember 2026/.test(text) ? '' : text;
}

/* 한국 일정 휴무 공지 — 종료일이 지나면 자동으로 사라진다(수동 정리 불필요).
 * 슬롯 자체는 백엔드 custom_holidays 로 이미 막혀 있고, 이 배너는 그 이유를 알리는 안내다. */
const CLOSURE_NOTICE = { until: '2026-11-25' };

function berlinTodayStr() {
  // 브라우저 로컬이 아니라 스튜디오 기준(Europe/Berlin)으로 판단해야 해외 접속자도 같은 날짜를 본다
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
  } catch (err) {
    return new Date().toISOString().slice(0, 10);
  }
}

function renderClosureBanner() {
  if (!els.closureBanner) return;
  const copy = COPY[state.lang] || COPY.ko;
  const expired = berlinTodayStr() > CLOSURE_NOTICE.until;
  if (expired || !copy.closureTitle) {
    els.closureBanner.classList.add('hidden-field');
    return;
  }
  els.closureBanner.classList.remove('hidden-field');
  if (els.closureBannerTitle) els.closureBannerTitle.textContent = copy.closureTitle;
  if (els.closureBannerBody) els.closureBannerBody.textContent = copy.closureBody;
  if (els.closureBannerMeta) els.closureBannerMeta.textContent = copy.closureMeta;
}

function renderNoticePanel() {
  if (!els.noticePanel || !els.noticeBody) return;
  const notice = getLocalizedNoticeText();
  if (!notice) {
    els.noticePanel.classList.add('hidden-field');
    els.noticeBody.innerHTML = '';
    return;
  }
  els.noticePanel.classList.remove('hidden-field');
  els.noticeBody.innerHTML = notice ? escapeHtml(notice.replace(/[\p{Extended_Pictographic}\uFE0F]\s?/gu, '').trim()).replace(/\n/g, '<br>') : '';
}

function getPromoOverrideCopy() {
  const override = state.init?.settings?.promoContent?.[state.lang];
  if (!override || typeof override !== 'object' || Array.isArray(override)) return null;
  return override;
}

function formatPromoDateLabel(dateStr) {
  const trimmed = trimPromoDate(dateStr);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return '';
  if (state.lang === 'de') return trimmed.split('-').reverse().join('.');
  if (state.lang === 'ko') return trimmed.replaceAll('-', '.');
  return trimmed;
}

function formatPromoPeriodLabel(start, end) {
  const startLabel = formatPromoDateLabel(start);
  const endLabel = formatPromoDateLabel(end);
  if (!startLabel || !endLabel) return '';
  if (startLabel === endLabel) return startLabel;
  return `${startLabel} - ${endLabel}`;
}

function isHeroIntroStepVisible() {
  return !els.hero?.classList.contains('hidden-step') && state.activeStep === 1;
}

function getPromoProductLabels() {
  const promoProducts = Array.isArray(state.init?.promoProducts) ? state.init.promoProducts : [];
  return promoProducts.map((item) => {
    if (state.lang === 'en') return String(item?.nameEn || item?.nameKo || '').trim();
    if (state.lang === 'de') return String(item?.nameDe || item?.nameKo || '').trim();
    return String(item?.nameKo || '').trim();
  }).filter(Boolean);
}

function renderPromoHighlightPanel() {
  if (!els.promoHighlightPanel) return;
  els.promoHighlightPanel.querySelector('.promo-highlight-button')?.setAttribute('href', `/promo/?lang=${encodeURIComponent(state.lang)}`);
  const settings = state.init?.settings || {};
  if (!settings.promoEnabled || !isHeroIntroStepVisible()) {
    els.promoHighlightPanel.classList.add('hidden-field');
    return;
  }
  const copy = getCopy();
  const override = getPromoOverrideCopy();
  const productLabels = getPromoProductLabels();
  const eyebrow = String(override?.eyebrow || copy.promoHighlightEyebrow || '').trim();
  // 상품이 하나면 그 이름이 제목 — 이벤트 이름을 코드에 박지 않는다(2026-12-13, Schultüte 문구가 연말 미니세션에 남았던 일).
  const titleFromProduct = !override?.heroTitle && productLabels.length === 1;
  const title = String(override?.heroTitle || (titleFromProduct ? productLabels[0] : '') || copy.promoHighlightTitle || '').trim();
  const lead = String(override?.heroLead || '').trim();
  const period = formatPromoPeriodLabel(settings.promoStart, settings.promoEnd);
  const defaultBody = typeof copy.promoHighlightBody === 'function'
    ? copy.promoHighlightBody(titleFromProduct ? '' : productLabels.join(', '))
    : String(copy.promoHighlightBody || '').trim();

  if (els.promoHighlightEyebrow) els.promoHighlightEyebrow.textContent = eyebrow;
  if (els.promoHighlightTitle) els.promoHighlightTitle.textContent = title;
  if (els.promoHighlightBody) els.promoHighlightBody.textContent = lead || defaultBody;
  if (els.promoHighlightState) els.promoHighlightState.textContent = copy.promoHighlightState;
  if (els.promoHighlightButton) els.promoHighlightButton.textContent = copy.promoHighlightButton;
  if (els.promoHighlightButtonSub) els.promoHighlightButtonSub.textContent = copy.promoHighlightButtonSub;

  if (els.promoHighlightNames) {
    const hasNames = productLabels.length > 0 && !titleFromProduct;
    els.promoHighlightNames.classList.toggle('hidden-field', !hasNames);
    els.promoHighlightNames.textContent = hasNames
      ? `${copy.promoHighlightNamesLabel} · ${productLabels.join(' · ')}`
      : '';
  }

  if (els.promoHighlightPeriod) {
    const hasPeriod = !!period;
    els.promoHighlightPeriod.classList.toggle('hidden-field', !hasPeriod);
    els.promoHighlightPeriod.textContent = hasPeriod
      ? `${copy.promoHighlightPeriodLabel} · ${period}`
      : '';
  }

  els.promoHighlightPanel.classList.remove('hidden-field');
}

function syncHeroIntroPanels() {
  renderPromoHighlightPanel();
}

function refreshBannerCopy() {
  if (!els.banner) return;
  if (els.banner.classList.contains('error')) return;
  if (state.resultBox && !state.resultBox.hidden) return;
  if (els.banner.classList.contains('loading')) {
    setBanner(getCopy().loadCalendar, 'loading');
    return;
  }
  setBanner(getIdleBannerText(), 'success');
}

/* 배너의 평소 문구. 종류를 고른 뒤에도 '촬영 종류를 선택해 주세요'를 쓰던 곳들이 여기를 지난다 —
   홈페이지의 ?g= 링크로 오면 종류가 이미 정해진 첫 화면에 그 문구가 보였다. */
function getIdleBannerText() {
  const copy = getCopy();
  if (!state.selectedGroup || state.activeStep < 2) return copy.initSuccess;   // 종류를 고른 채 1단계로 돌아와도 1단계는 종류를 묻는다
  return state.activeStep >= 3 && state.selectedProduct ? copy.calendarLoaded : copy.step2Hint;
}

function renderPanelLoading(message) {
  return `
    <div class="panel-loading">
      <div class="panel-loading-copy">
        <div>${escapeHtml(message)}</div>
        <div class="panel-loading-dots" aria-hidden="true"><span></span><span></span><span></span></div>
      </div>
    </div>
  `;
  syncConsultationLinks();
}

function setCalendarBusy(isBusy) {
  if (els.prevMonthBtn) els.prevMonthBtn.disabled = isBusy;
  if (els.nextMonthBtn) els.nextMonthBtn.disabled = isBusy;
}

function updateMonthNavAvailability() {
  const now = new Date();
  const minTs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const currentTs = new Date(state.calendarYear, state.calendarMonth, 1).getTime();
  const { year: maxYear, month: maxMonth } = getMaxBookingMonth();
  const maxTs = new Date(maxYear, maxMonth, 1).getTime();
  if (els.prevMonthBtn) els.prevMonthBtn.disabled = !!els.prevMonthBtn.disabled || currentTs <= minTs;
  if (els.nextMonthBtn) els.nextMonthBtn.disabled = !!els.nextMonthBtn.disabled || currentTs >= maxTs;
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function getContractQuoteLabel() {
  return '상담 후 견적 / Angebot nach Beratung';
}

function formatContractBruttoAmount(value) {
  return `${priceText(value)} brutto`;
}

function getContractPriceSnapshot() {
  const item = state.selectedProduct;
  if (!item) {
    return {
      quoteOnly: false,
      total: 0,
      deposit: 0,
      balance: 0,
      location: DEFAULT_SHOOTING_LOCATION
    };
  }
  const quote = state.quote || getPreviewQuote() || {};
  const quoteOnly = !!quote.isQuoteOnly || isQuoteOnlyProduct(item);
  const total = roundCurrency(Number(quote.totalPrice ?? getEstimatedPrice()) || 0);
  let deposit = quote.depositAmount !== undefined && quote.depositAmount !== null
    ? roundCurrency(quote.depositAmount)
    : 0;
  if (!quoteOnly && quote.depositAmount === undefined && total > 100 && item.g !== 'pass' && item.g !== 'biz' && item.g !== 'promo') {
    deposit = item.g === 'wed' ? roundCurrency(total * 0.20) : 50;
  }
  const balance = quote.balanceAmount !== undefined && quote.balanceAmount !== null
    ? roundCurrency(quote.balanceAmount)
    : roundCurrency(Math.max(0, total - deposit));
  const location = needsBookingLocation(item) ? getBookingPlace(item) : DEFAULT_SHOOTING_LOCATION;   // 출장 촬영에 스튜디오 주소를 채우지 않는다
  const prize = quoteOnly ? null : getActivePrize();
  if (prize) {
    // 서버(processForm_)와 같은 셈: 상품 기본가만 빼고, 남은 금액이 €100 을 넘을 때만 계약금
    const discountAmount = roundCurrency(Math.min(total, prize.baseAmount));
    const discountedTotal = roundCurrency(Math.max(0, total - discountAmount));
    const adjustedDeposit = discountedTotal > 100 ? deposit : 0;
    return {
      quoteOnly,
      total: discountedTotal,
      deposit: adjustedDeposit,
      balance: roundCurrency(Math.max(0, discountedTotal - adjustedDeposit)),
      location,
      gutschein: null,
      prize: { code: prize.code, discountAmount, originalTotal: total }
    };
  }
  const gs = quoteOnly ? null : getActiveGutschein();
  if (gs) {
    const discountedTotal = roundCurrency(Math.max(0, total - gs.discountAmount));
    const adjustedDeposit = Math.min(deposit, discountedTotal);
    return {
      quoteOnly,
      total: discountedTotal,
      deposit: adjustedDeposit,
      balance: roundCurrency(Math.max(0, discountedTotal - adjustedDeposit)),
      location,
      gutschein: { code: gs.code, discountAmount: gs.discountAmount, originalTotal: total }
    };
  }
  return {
    quoteOnly,
    total,
    deposit,
    balance,
    location,
    gutschein: null
  };
}

const GUTSCHEIN_MSG = {
  ko: {
    empty: '상품권 코드를 입력해 주세요.',
    noProduct: '상품과 일정을 먼저 선택해 주세요.',
    noPrice: '상담 후 견적 상품에는 온라인으로 적용할 수 없습니다. 상담 시 말씀해 주세요.',
    checking: '확인 중…',
    NOT_FOUND: '코드를 찾을 수 없습니다. 다시 확인해 주세요.',
    USED: '이미 사용된 상품권입니다.',
    CANCELLED: '취소된 상품권입니다.',
    INACTIVE: '아직 활성화되지 않은 상품권입니다. 스튜디오에 문의해 주세요.',
    EXPIRED: '유효기간이 지난 상품권입니다.',
    HELD: '다른 예약에서 사용 중인 코드입니다. 15분 후 다시 시도해 주세요.',
    PRODUCT_MISMATCH: '이 상품에는 사용할 수 없는 상품권입니다.',
    error: '적용에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    applied: (code, d) => `${code} 적용됨: 할인 -€${d}`,
    holdNote: '예약 제출 전까지 아래 시간 동안 코드가 확보됩니다.',
    holdExpired: '적용 시간이 만료되었습니다. [적용]을 다시 눌러 주세요.',
    consumed: '상품권이 예약에 적용되었습니다. 감사합니다!',
    PRIZE_NOT_FOUND: '당첨 코드를 찾을 수 없습니다. 다시 확인해 주세요.',
    PRIZE_USED: '이미 사용된 당첨 코드입니다.',
    PRIZE_CANCELLED: '사용할 수 없는 당첨 코드입니다. 스튜디오에 문의해 주세요.',
    PRIZE_EXPIRED: '사용 기한이 지난 당첨 코드입니다.',
    PRIZE_PRODUCT_MISMATCH: '이 상품에는 사용할 수 없는 당첨 코드입니다. 당첨된 상품을 골라 주세요.',
    PRIZE_DATE_RANGE: '당첨 코드는 2027년 6월 30일까지의 촬영에만 쓸 수 있어요. 날짜를 다시 골라 주세요.',
    PRIZE_WEEKDAY: '당첨 코드는 화~금요일 촬영에만 쓸 수 있어요. 날짜를 다시 골라 주세요.',
    prizeApplied: (code) => `${code} 이벤트 당첨 적용: 상품 금액 €0`,
    prizeNote: '화~금요일, 2027년 6월 30일까지 촬영할 수 있어요. 추가 인원·옵션은 기존 금액대로예요.',
    prizeConsent: '이벤트 당첨 예약은 사진 소개 동의가 필요해요.',
    prizeConsumed: '당첨 예약이 접수되었습니다. 감사합니다!',
    sendNow: (b) => `바뀐 금액을 확인하시고 맨 아래 ‘${b}’ 버튼을 한 번 더 눌러 주세요.`,
    sendWithout: (b) => `상품권 없이 예약하시려면 맨 아래 ‘${b}’ 버튼을 한 번 더 눌러 주세요.`,
    remove: '제거'
  },
  en: {
    empty: 'Please enter a voucher code.',
    noProduct: 'Please choose a service and time first.',
    noPrice: 'This service is quoted after consultation. The voucher can be applied during the consultation.',
    checking: 'Checking…',
    NOT_FOUND: 'Code not found. Please check again.',
    USED: 'This voucher has already been used.',
    CANCELLED: 'This voucher has been cancelled.',
    INACTIVE: 'This voucher is not activated yet. Please contact the studio.',
    EXPIRED: 'This voucher has expired.',
    HELD: 'This code is currently in use by another booking. Please try again in 15 minutes.',
    PRODUCT_MISMATCH: 'This voucher cannot be used for the selected service.',
    error: 'Could not apply the voucher. Please try again shortly.',
    applied: (code, d) => `${code} applied. Discount −€${d}`,
    holdNote: 'The code is reserved for you for the time below until you submit.',
    holdExpired: 'The reservation time expired. Please press [Apply] again.',
    consumed: 'Your voucher was applied to the booking. Thank you!',
    PRIZE_NOT_FOUND: 'Prize code not found. Please check again.',
    PRIZE_USED: 'This prize code has already been used.',
    PRIZE_CANCELLED: 'This prize code is no longer valid. Please contact the studio.',
    PRIZE_EXPIRED: 'This prize code has expired.',
    PRIZE_PRODUCT_MISMATCH: 'This prize code is not valid for the selected service. Please choose the service you won.',
    PRIZE_DATE_RANGE: 'The prize code is valid for shoots until 30 June 2027. Please choose another date.',
    PRIZE_WEEKDAY: 'The prize code is valid Tuesday–Friday only. Please choose another date.',
    prizeApplied: (code) => `${code} prize applied. Service price €0`,
    prizeNote: 'Bookable Tuesday–Friday until 30 June 2027. Extra people and options are charged as usual.',
    prizeConsent: 'Prize bookings require consent to feature the photos.',
    prizeConsumed: 'Your prize booking was received. Thank you!',
    sendNow: (b) => `Please check the new total, then press “${b}” at the bottom again.`,
    sendWithout: (b) => `To book without the voucher, press “${b}” at the bottom again.`,
    remove: 'Remove'
  },
  de: {
    empty: 'Bitte geben Sie einen Gutscheincode ein.',
    noProduct: 'Bitte wählen Sie zuerst Leistung und Termin.',
    noPrice: 'Diese Leistung wird nach Beratung angeboten. Der Gutschein kann bei der Beratung angerechnet werden.',
    checking: 'Wird geprüft…',
    NOT_FOUND: 'Code nicht gefunden. Bitte erneut prüfen.',
    USED: 'Dieser Gutschein wurde bereits eingelöst.',
    CANCELLED: 'Dieser Gutschein wurde storniert.',
    INACTIVE: 'Dieser Gutschein ist noch nicht aktiviert. Bitte kontaktieren Sie das Studio.',
    EXPIRED: 'Dieser Gutschein ist abgelaufen.',
    HELD: 'Dieser Code wird gerade in einer anderen Buchung verwendet. Bitte in 15 Minuten erneut versuchen.',
    PRODUCT_MISMATCH: 'Dieser Gutschein gilt nicht für die gewählte Leistung.',
    error: 'Der Gutschein konnte nicht angewendet werden. Bitte später erneut versuchen.',
    applied: (code, d) => `${code} angewendet. Rabatt −${d} €`,
    holdNote: 'Der Code ist bis zum Absenden für die unten angezeigte Zeit reserviert.',
    holdExpired: 'Die Reservierungszeit ist abgelaufen. Bitte erneut auf „Einlösen“ klicken.',
    consumed: 'Ihr Gutschein wurde auf die Buchung angewendet. Vielen Dank!',
    PRIZE_NOT_FOUND: 'Gewinncode nicht gefunden. Bitte erneut prüfen.',
    PRIZE_USED: 'Dieser Gewinncode wurde bereits eingelöst.',
    PRIZE_CANCELLED: 'Dieser Gewinncode ist nicht mehr gültig. Bitte kontaktieren Sie das Studio.',
    PRIZE_EXPIRED: 'Dieser Gewinncode ist abgelaufen.',
    PRIZE_PRODUCT_MISMATCH: 'Dieser Gewinncode gilt nicht für die gewählte Leistung. Bitte wählen Sie die gewonnene Leistung.',
    PRIZE_DATE_RANGE: 'Der Gewinncode gilt für Shootings bis 30.06.2027. Bitte wählen Sie ein anderes Datum.',
    PRIZE_WEEKDAY: 'Der Gewinncode gilt nur dienstags bis freitags. Bitte wählen Sie ein anderes Datum.',
    prizeApplied: (code) => `${code} Gewinn angewendet. Leistung 0 €`,
    prizeNote: 'Buchbar dienstags bis freitags bis 30.06.2027. Zusätzliche Personen und Optionen werden wie üblich berechnet.',
    prizeConsent: 'Für Gewinn-Buchungen ist die Einwilligung zur Fotoverwendung nötig.',
    prizeConsumed: 'Ihre Gewinn-Buchung ist eingegangen. Vielen Dank!',
    sendNow: (b) => `Bitte prüfen Sie den neuen Betrag und drücken Sie ganz unten noch einmal auf „${b}“.`,
    sendWithout: (b) => `Wenn Sie ohne Gutschein buchen möchten, drücken Sie ganz unten noch einmal auf „${b}“.`,
    remove: 'Entfernen'
  }
};

function gutscheinMsg() {
  return GUTSCHEIN_MSG[state.lang] || GUTSCHEIN_MSG.ko;
}

function getActiveGutschein() {
  const gs = state.gutschein;
  if (!gs) return null;
  if (Date.now() >= gs.expireMs) {
    removeGutschein(false, { reason: 'expired', silentRender: true });
    return null;
  }
  if (state.selectedProduct && gs.productId && state.selectedProduct.id !== gs.productId) {
    removeGutschein(true, { silentRender: true });
    return null;
  }
  return gs;
}

/* ===== 이벤트 당첨 코드(굿샤인 아님, 2026-12-17) — 상품권 입력칸을 같이 쓰고 접두어로 가른다.
   ⚠ 접두어는 Code.gs PRIZE_CODE_PREFIX_ 와 같아야 한다(check-prize-code 게이트가 본다). */
const PRIZE_CODE_PATTERN = /^NY27-[A-Z0-9]{6}$/;
const PRIZE_VALID_WEEKDAYS = [2, 3, 4, 5];   // 화~금

function getActivePrize() {
  const pz = state.prize;
  if (!pz) return null;
  if (state.selectedProduct && state.selectedProduct.id !== pz.productId) {
    clearPrize({ silentRender: true });
    return null;
  }
  return pz;
}

function isPrizeDateBlocked(dateKey) {
  const pz = state.prize;
  if (!pz) return false;
  if (pz.validUntil && dateKey > pz.validUntil) return true;
  const dow = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return !PRIZE_VALID_WEEKDAYS.includes(dow);
}

function clearPrize(opts = {}) {
  if (!state.prize) return;
  state.prize = null;
  if (!opts.keepResult) renderGutscheinResult('hidden');
  if (!opts.silentRender) {
    renderContractPriceSummary();
    rerenderCalendarFromCache();
    updateSubmitState();
  }
}

function rerenderCalendarFromCache() {
  if (!state.selectedProduct) return;
  const cached = state.calendarCache.get(`${state.calendarYear}_${state.calendarMonth}_${slotGroupOf(state.selectedProduct)}_${getCalendarDuration()}`);
  if (cached) renderCalendar(cached);
}

function renderPrizeApplied() {
  const box = document.getElementById('gutscheinResult');
  const pz = state.prize;
  if (!box || !pz) return;
  const t = gutscheinMsg();
  box.hidden = false;
  box.className = 'gutschein-result is-applied';
  box.innerHTML = `
    <div class="gs-line gs-strong">${escapeHtml(t.prizeApplied(pz.code))}</div>
    <div class="gs-line">${escapeHtml(t.prizeNote)}</div>
    <div class="gs-line gs-timer"><button type="button" id="gutscheinRemoveBtn" class="gs-remove">${escapeHtml(t.remove)}</button></div>`;
  document.getElementById('gutscheinRemoveBtn')?.addEventListener('click', () => clearPrize());
}

async function applyPrizeCode(code) {
  const btn = document.getElementById('gutscheinApplyBtn');
  const quote = state.quote || getPreviewQuote() || {};
  if (btn) btn.disabled = true;
  renderGutscheinResult('checking');
  try {
    const res = await checkPrizeCode({
      code,
      productId: state.selectedProduct.id,
      date: state.selectedDate || '',
      quoteTotal: roundCurrency(Number(quote.totalPrice ?? getEstimatedPrice()) || 0)
    });
    if (!res || !res.ok) {
      clearPrize({ keepResult: true });
      renderGutscheinResult('error', `PRIZE_${(res && res.reason) || 'NOT_FOUND'}`);
      return;
    }
    if (state.gutschein) removeGutschein(true, { silentRender: true });
    state.prize = {
      code: res.code,
      productId: res.productId,
      validUntil: String(res.validUntil || ''),
      baseAmount: roundCurrency(Number(res.baseAmount || res.discountAmount || 0))
    };
    renderPrizeApplied();
    renderContractPriceSummary();
    rerenderCalendarFromCache();
    updateSubmitState();
  } catch (error) {
    console.error(error);
    renderGutscheinResult('error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderGutscheinResult(kind, extra) {
  const box = document.getElementById('gutscheinResult');
  if (!box) return;
  const t = gutscheinMsg();
  if (kind === 'hidden') {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  if (kind === 'applied' && state.gutschein) {
    const gs = state.gutschein;
    box.className = 'gutschein-result is-applied';
    box.innerHTML = `
      <div class="gs-line gs-strong">${escapeHtml(t.applied(gs.code, formatEuroAmount(gs.discountAmount)))}</div>
      <div class="gs-line">${escapeHtml(t.holdNote)}</div>
      <div class="gs-line gs-timer"><span id="gutscheinCountdown">--:--</span>
        <button type="button" id="gutscheinRemoveBtn" class="gs-remove">${escapeHtml(t.remove)}</button>
      </div>`;
    document.getElementById('gutscheinRemoveBtn')?.addEventListener('click', () => removeGutschein(true));
    updateGutscheinCountdownLabel();
    return;
  }
  const messageMap = {
    empty: t.empty, noProduct: t.noProduct, noPrice: t.noPrice, checking: t.checking,
    expired: t.holdExpired, consumed: t.consumed, error: t.error
  };
  const reasonText = extra && t[extra] ? t[extra] : null;
  const text = reasonText || messageMap[kind] || t.error;
  const good = kind === 'consumed';
  box.className = `gutschein-result ${good ? 'is-applied' : (kind === 'checking' ? 'is-checking' : 'is-error')}`;
  box.innerHTML = `<div class="gs-line">${escapeHtml(text)}</div>`;
}

function updateGutscheinCountdownLabel() {
  const label = document.getElementById('gutscheinCountdown');
  const gs = state.gutschein;
  if (!label || !gs) return;
  const remainMs = Math.max(0, gs.expireMs - Date.now());
  const mm = String(Math.floor(remainMs / 60000)).padStart(2, '0');
  const ss = String(Math.floor((remainMs % 60000) / 1000)).padStart(2, '0');
  label.textContent = `${mm}:${ss}`;
}

function startGutscheinCountdown() {
  stopGutscheinCountdown();
  state.gutscheinTimer = window.setInterval(() => {
    const gs = state.gutschein;
    if (!gs) { stopGutscheinCountdown(); return; }
    if (Date.now() >= gs.expireMs) {
      removeGutschein(false, { reason: 'expired' });
      return;
    }
    updateGutscheinCountdownLabel();
  }, 1000);
}

function stopGutscheinCountdown() {
  if (state.gutscheinTimer) {
    window.clearInterval(state.gutscheinTimer);
    state.gutscheinTimer = null;
  }
}

function fireGutscheinRelease(code, holdToken) {
  try {
    fetch(buildGutscheinReleaseUrl({ code, holdToken }), { keepalive: true, cache: 'no-store' }).catch(() => {});
  } catch { /* ignore */ }
}

function removeGutschein(fireRelease = true, opts = {}) {
  const gs = state.gutschein;
  stopGutscheinCountdown();
  state.gutschein = null;
  if (gs && fireRelease) fireGutscheinRelease(gs.code, gs.holdToken);
  renderGutscheinResult(opts.reason === 'expired' ? 'expired' : 'hidden');
  if (!opts.silentRender) renderContractPriceSummary();
}

async function applyGutscheinCode() {
  const input = document.getElementById('gutscheinCodeInput');
  const btn = document.getElementById('gutscheinApplyBtn');
  const code = String(input?.value || '').trim().toUpperCase();
  if (!code) { renderGutscheinResult('empty'); return; }
  if (!state.selectedProduct) { renderGutscheinResult('noProduct'); return; }
  const quote = state.quote || getPreviewQuote() || {};
  if (quote.isQuoteOnly || isQuoteOnlyProduct(state.selectedProduct)) { renderGutscheinResult('noPrice'); return; }
  if (PRIZE_CODE_PATTERN.test(code)) { await applyPrizeCode(code); return; }
  if (state.prize) clearPrize({ keepResult: true, silentRender: true });
  const quoteTotal = roundCurrency(Number(quote.totalPrice ?? getEstimatedPrice()) || 0);
  const depositAmount = roundCurrency(Number(quote.depositAmount || 0) || 0);
  if (!state.gutscheinDraftId) state.gutscheinDraftId = createRequestId('gsdraft');
  const previous = state.gutschein;
  if (btn) { btn.disabled = true; }
  renderGutscheinResult('checking');
  try {
    const res = await holdGutschein({
      code,
      productId: state.selectedProduct.id,
      quoteTotal,
      depositAmount,
      bookingDraftId: state.gutscheinDraftId,
      holdToken: previous && previous.code === code ? previous.holdToken : ''
    }, createRequestId('gshold'));
    if (!res || !res.ok) {
      renderGutscheinResult('error', res && res.reason);
      return;
    }
    if (previous && previous.code !== res.code) fireGutscheinRelease(previous.code, previous.holdToken);
    state.gutschein = {
      code: res.code,
      holdToken: res.holdToken,
      discountAmount: roundCurrency(Number(res.discountAmount || 0)),
      adjustedTotal: roundCurrency(Number(res.adjustedTotal || 0)),
      holdExpiresAt: res.holdExpiresAt || '',
      expireMs: Date.now() + (Number(res.holdTtlSec || 900)) * 1000,
      productId: state.selectedProduct.id
    };
    renderGutscheinResult('applied');
    startGutscheinCountdown();
    renderContractPriceSummary();
  } catch (error) {
    console.error(error);
    renderGutscheinResult('error');
  } finally {
    if (btn) { btn.disabled = false; }
  }
}

function renderContractPriceSummary() {
  const box = document.getElementById('contractPriceSummary');
  if (!box) return;
  if (!state.selectedProduct) {
    box.innerHTML = '';
    return;
  }
  const snapshot = getContractPriceSnapshot();
  const quoteLabel = getContractQuoteLabel();
  const value = (amount) => snapshot.quoteOnly ? quoteLabel : formatContractBruttoAmount(amount);
  const L = state.lang === 'en'
    ? { reg: 'Regular price', prize: 'Prize', gut: 'Gift voucher', total: 'Total', dep: 'Deposit', bal: 'Balance' }
    : state.lang === 'de'
      ? { reg: 'Regulär', prize: 'Gewinn', gut: 'Gutschein', total: 'Gesamtbetrag', dep: 'Anzahlung', bal: 'Restbetrag' }
      : { reg: '정상가 / Regulär', prize: '이벤트 당첨 / Gewinn', gut: '상품권 / Gutschein', total: '총 비용 / Gesamtbetrag', dep: '계약금 / Anzahlung', bal: '잔금 / Restbetrag' };
  const rows = [];
  if (snapshot.prize) {
    rows.push([L.reg, formatContractBruttoAmount(snapshot.prize.originalTotal)]);
    rows.push([`${L.prize} (${snapshot.prize.code})`, `-${formatContractBruttoAmount(snapshot.prize.discountAmount)}`]);
  }
  if (snapshot.gutschein) {
    rows.push([L.reg, formatContractBruttoAmount(snapshot.gutschein.originalTotal)]);
    rows.push([`${L.gut} (${snapshot.gutschein.code})`, `-${formatContractBruttoAmount(snapshot.gutschein.discountAmount)}`]);
  }
  rows.push([L.total, value(snapshot.total)]);
  rows.push([L.dep, value(snapshot.deposit)]);
  rows.push([L.bal, value(snapshot.balance)]);
  box.innerHTML = rows.map(([label, amount]) => `<div><span>${escapeHtml(label)}:</span> ${escapeHtml(amount)}</div>`).join('');
}

function getContractSubmissionData(formData = new FormData(els.form)) {
  const snapshot = getContractPriceSnapshot();
  return {
    contract_terms_version: CONTRACT_TERMS_VERSION,
    contract_terms_accepted: formData.get('contractTermsConsent') === 'on',
    privacy_terms_accepted: formData.get('gdprConsent') === 'on',
    early_start_requested: needsEarlyStartConsent() && !!els.earlyStartConsent?.checked,
    accepted_at: new Date().toISOString(),
    accepted_language: state.lang || 'ko',
    selected_service: getDisplayProductTitle(state.selectedProduct) || getProductLabel(state.selectedProduct),
    shooting_date: state.selectedDate || '',
    shooting_time: state.selectedSlot || '',
    shooting_location: snapshot.location,
    total_price_brutto: snapshot.quoteOnly ? '' : snapshot.total,
    deposit_price_brutto: snapshot.quoteOnly ? '' : snapshot.deposit,
    balance_price_brutto: snapshot.quoteOnly ? '' : snapshot.balance
  };
}

/* '필수 항목 전체 선택'은 그 순간 필수인 항목을 전부 커버해야 한다.
   재촬영 동의(영아·키즈 필수, 스텝2 소속)가 빠져 있어서 — 고객이 스텝5에서 전체 선택을 누르고
   제출하면 "재촬영 약관에 동의해 주세요"에 막히는데 그 체크박스는 세 단계 앞 화면 밖에 있었다
   ("동의가 안 눌린다" 신고의 정체, 2026-08-31). 필수일 때만 함께 체크한다 —
   필수가 아닌데 미리 켜 두면 약관을 보지 않은 동의가 된다. */
function toggleAllRequired(event) {
  const checked = !!event?.target?.checked;
  if (els.form.elements.contractTermsConsent) els.form.elements.contractTermsConsent.checked = checked;
  if (els.form.elements.gdprConsent) els.form.elements.gdprConsent.checked = checked;
  if (needsReshootingConsent() && els.reshootingConsent) els.reshootingConsent.checked = checked;
  syncSelectAllRequired();
}

function syncSelectAllRequired() {
  const el = document.getElementById('selectAllRequired');
  if (!el) return;
  const contract = !!els.form.elements.contractTermsConsent?.checked;
  const gdpr = !!els.form.elements.gdprConsent?.checked;
  const reshoot = !needsReshootingConsent() || !!els.reshootingConsent?.checked;
  el.checked = contract && gdpr && reshoot;
}

function syncConsentVisibility() {
  const isPass = state.selectedGroup === 'pass' || state.selectedProduct?.g === 'pass';
  const consentBox = document.getElementById('consentBox');
  const marketingRow = document.getElementById('marketingRow');
  const optionalConsentGroup = document.getElementById('optionalConsentGroup');
  if (consentBox) consentBox.classList.toggle('pass-mode', isPass);
  const toggleRow = (row, hidden) => {
    if (!row) return;
    row.classList.toggle('hidden-field', hidden);
    row.hidden = hidden;
    row.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    row.style.display = hidden ? 'none' : '';
    row.querySelectorAll('input').forEach((input) => {
      input.disabled = hidden;
    });
  };
  toggleRow(marketingRow, isPass);
  const prizeNote = document.getElementById('prizeConsentNote');
  if (prizeNote) {
    const needed = !isPass && !!getActivePrize();
    prizeNote.hidden = !needed;
    prizeNote.textContent = needed ? gutscheinMsg().prizeConsent : '';
    marketingRow?.classList.toggle('prize-required', needed);
  }
  if (optionalConsentGroup) optionalConsentGroup.classList.toggle('hidden-field', isPass);
  if (isPass) {
    if (els.form.elements.marketing) els.form.elements.marketing.checked = false;
  }
  syncWiderrufConsent();
  syncSelectAllRequired();
}

function renderReturnNotice() {
  const box = document.getElementById('returnNotice');
  if (!box) return;
  const selected = state.selectedProduct;
  const isPassportProduct = selected?.g === 'pass' || selected?.t === 'passport';
  const name = String(els.form.elements.name?.value || '').trim();
  const phone = String(els.form.elements.phone?.value || '').trim();
  const email = String(els.form.elements.email?.value || '').trim();
  const show = !!(name && phone && email && !isPassportProduct);
  box.classList.toggle('hidden-field', !show);
  if (!show) {
    box.textContent = '';
    state.returnEligible = false;
    if (state.returnNoticeTimer) clearTimeout(state.returnNoticeTimer);
    return;
  }
  if (!state.returnEligible) box.classList.add('hidden-field');
  if (state.returnNoticeTimer) clearTimeout(state.returnNoticeTimer);
  const token = ++state.returnNoticeToken;
  state.returnNoticeTimer = setTimeout(async () => {
    try {
      const result = await fetchReturnEligibility({ name, phone, email, itemGroup: selected?.g || '', product: selected?.nameKo || selected?.nameDe || selected?.nameEn || '' });
      if (token !== state.returnNoticeToken) return;
      const nextEligible = !!result?.eligible;
      const changed = state.returnEligible !== nextEligible;
      state.returnEligible = nextEligible;
      if (!state.returnEligible) {
        box.classList.add('hidden-field');
        box.textContent = '';
        if (changed && state.selectedProduct) await refreshQuote();
        return;
      }
      box.classList.remove('hidden-field');
      box.textContent = state.lang === 'en'
        ? 'Same-day discount is available after any finished shoot today, including passport photos, when the new booking is not passport / visa.'
        : state.lang === 'de'
          ? 'Der Tagesrabatt gilt nach einem heutigen Shooting, auch nach Passfotos, wenn die neue Buchung kein Pass-/Visafoto ist.'
          : '당일 촬영을 마친 뒤 여권/비자가 아닌 상품을 새로 예약하면 할인이 자동 적용됩니다. 이전 촬영이 여권/비자인 경우도 가능합니다.';
      if (changed && state.selectedProduct) await refreshQuote();
    } catch (error) {
      if (token !== state.returnNoticeToken) return;
      const changed = state.returnEligible;
      state.returnEligible = false;
      box.classList.add('hidden-field');
      box.textContent = '';
      if (changed && state.selectedProduct) await refreshQuote();
    }
  }, 350);
}

/* 계약 조건 본문의 최소 서식(<br> 줄바꿈, <b> 강조)만 노드로 만든다.
   HTML 문자열을 그대로 주입하지 않고 텍스트 노드로 조립해, 문구가 나중에 어디서 오든 주입 경로가 없다. */
function appendContractText(target, raw) {
  String(raw || '').split(/<br\s*\/?>/i).forEach((segment, index) => {
    if (index > 0) target.appendChild(document.createElement('br'));
    segment.split(/(<b>.*?<\/b>)/i).forEach((part) => {
      if (!part) return;
      const bold = /^<b>/i.test(part);
      const text = bold ? part.replace(/^<b>/i, '').replace(/<\/b>$/i, '') : part;
      if (bold) {
        const strong = document.createElement('strong');
        strong.textContent = text;
        target.appendChild(strong);
      } else {
        target.appendChild(document.createTextNode(text));
      }
    });
  });
}

/* 표준 촬영 계약 조건 — 선택한 언어로만 렌더한다.
   예전에는 index.html 에 KO+DE 를 그대로 박아 두어 **영어 고객이 자기가 체크하는 필수 동의문과
   계약 전문을 한 글자도 읽을 수 없었다**(동의 없이는 예약 자체가 불가능한 항목이다).
   조건 본문은 COPY[lang].contractTerms 한 곳에만 두고, 언어 전환 때 이 함수가 다시 그린다. */
function renderContractTerms(copy = getCopy()) {
  setText('contractTermsSummary', copy.contractTermsSummary);
  setText('contractTermsSummaryHint', copy.contractTermsSummaryHint);
  const list = document.getElementById('contractTermsList');
  if (!list) return;
  list.replaceChildren();
  (Array.isArray(copy.contractTerms) ? copy.contractTerms : []).forEach((item) => {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = item.t || '';
    const body = document.createElement('p');
    appendContractText(body, item.p);
    // 취소 규정 아래 "법정 철회권은 별개" 한 줄 — 없으면 30/8/2일 규정이 철회권을 가리는 문구가 된다(UWG)
    if (item.storno && window.SM_WIDERRUF_TEXT) appendContractText(body, `<br>${window.SM_WIDERRUF_TEXT[widerrufLangKey()].stornoNote}`);
    li.append(title, body);
    list.appendChild(li);
  });
  const section = document.getElementById('contractTermsSection');
  if (section) section.setAttribute('aria-label', copy.consentTitle || '');
}

/* ── 소비자 철회 (docs/widerruf-function-plan.md) ──
   문구 정본은 widerruf/widerruf-text.js(window.SM_WIDERRUF_TEXT) — Code.gs 와 한 글자씩 대조된다(scripts/check-widerruf.mjs).
   여권은 무구속 방문 예약(계약은 스튜디오에서 성립)이라 철회 안내 대신 무구속 고지를 띄운다. */
function widerrufLangKey() {
  return state.lang === 'en' || state.lang === 'de' ? state.lang : 'ko';
}

function berlinToday() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); }
}

/* 조기 이행 요청(§ 356 Abs. 5 Nr. 2 · § 357a Abs. 2) — 촬영일이 베를린 오늘부터 창 안이면 필수. 서버 bookingNeedsEarlyStart_ 와 같은 판정. */
function needsEarlyStartConsent(product = state.selectedProduct) {
  if (!product || product.g === 'pass' || !/^\d{4}-\d{2}-\d{2}$/.test(state.selectedDate || '')) return false;
  const days = Math.round((Date.parse(`${state.selectedDate}T00:00:00Z`) - Date.parse(`${berlinToday()}T00:00:00Z`)) / 86400000);
  return days <= EARLY_START_WINDOW_DAYS;
}

function renderWiderrufText(copy = getCopy()) {
  setText('widerrufSummary', copy.widerrufSummary);
  setText('widerrufSummaryHint', copy.widerrufSummaryHint);
  setText('earlyStartGroupLabel', copy.earlyStartGroupLabel);
  setText('earlyStartSub', copy.earlyStartSub);
  setText('earlyStartLabel', copy.earlyStartCheckLabel);
  const W = window.SM_WIDERRUF_TEXT;
  const box = document.getElementById('widerrufText');
  if (!W || !box) return;
  const lang = widerrufLangKey();
  const el = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
  const block = (t, langAttr) => {
    const wrap = document.createElement('div');
    wrap.lang = langAttr;
    wrap.appendChild(el('h4', t.title));
    t.sections.forEach((s) => { wrap.appendChild(el('h5', s.h)); s.ps.forEach((p) => wrap.appendChild(el('p', p))); });
    wrap.append(el('h5', t.noteTitle), el('p', t.note));
    return wrap;
  };
  box.replaceChildren(el('p', W[lang].intro, 'widerruf-intro'));
  if (lang !== 'de') box.append(el('p', W[lang].bindingNote, 'widerruf-binding'), block(W[lang], lang));
  const original = block(W.de, 'de');
  original.className = lang !== 'de' ? 'widerruf-original' : '';
  original.appendChild(el('h5', W.de.formTitle));
  if (lang !== 'de') original.appendChild(el('p', W[lang].formNote, 'widerruf-binding'));
  original.appendChild(el('p', W.de.formNote));
  W.de.form.forEach((line) => original.appendChild(el('p', line, 'widerruf-form-line')));
  box.appendChild(original);
  setText('earlyStartText', W[lang].earlyStart); // 고객이 체크하는 의사표시 문장 그대로 — 확정 메일이 같은 문장을 인용한다
}

/* § 312j Abs. 3 BGB — 돈을 내야 하는 예약의 제출 버튼은 "zahlungspflichtig" 문구여야 한다(아니면 Abs. 4: 계약 불성립).
   여권(무료·무구속 예약)·상담 견적(값 미정)·0원 예약은 결제 의무가 없어 기존 문구. 문구는 widerruf-text.js 정본. */
function getSubmitLabel(copy = getCopy()) {
  const product = state.selectedProduct;
  const W = window.SM_WIDERRUF_TEXT;
  if (!product || !W || state.selectedGroup === 'pass' || product.g === 'pass') return copy.submitLabel;
  const snap = getContractPriceSnapshot();
  return !snap.quoteOnly && Number(snap.total) > 0 ? W[widerrufLangKey()].bookButton : copy.submitLabel;
}

/* 매 갱신마다(updateSubmitState → syncConsentVisibility) 부른다 — 촬영일·상품이 바뀌면 필수 여부가 바뀐다. */
function syncWiderrufConsent() {
  const product = state.selectedProduct;
  const isPass = state.selectedGroup === 'pass' || product?.g === 'pass';
  const W = window.SM_WIDERRUF_TEXT;
  const copy = getCopy();
  const section = document.getElementById('widerrufSection');
  if (section) section.hidden = isPass;
  const passNote = document.getElementById('passReservationNote');
  if (passNote) {
    passNote.hidden = !isPass;
    passNote.textContent = isPass && W ? W[widerrufLangKey()].passNote : '';
  }
  setText('contractTermsLabel', isPass ? copy.passConsentLabel : copy.contractTermsLabel);
  setText('contractTermsSub', isPass ? copy.passConsentSub : copy.contractTermsSub);
  // 제출 중('제출 중...')에는 onSubmit 이 버튼 문구를 쥐고 있다
  if (els.submitBtn && els.submitBtn.textContent !== copy.submitLoading) els.submitBtn.textContent = getSubmitLabel(copy);
  const need = needsEarlyStartConsent(product);
  const group = document.getElementById('earlyStartGroup');
  if (group) group.hidden = !need;
  if (els.earlyStartConsent) {
    els.earlyStartConsent.disabled = !need;
    if (!need) els.earlyStartConsent.checked = false; // 날짜를 바꿨다 돌아오면 다시 명시적으로 체크해야 한다
  }
}

let groupsHtml = '';
const withoutPhotos = (html) => html.replace(/<img[^>]*>/g, '');   // 저절로 바뀐 사진 때문에 타일 전체를 다시 그리지 않는다
function renderGroups() {
  const L = look();
  const groups = Object.keys(GROUP_META).filter((key) => !GROUP_META[key].hideIfEmpty || getGroupProducts(key).length);
  const html = groups.map((key, i) => {
    const on = getTileKey() === key;
    return `
      <button type="button" class="group-card${on ? ' selected' : ''}" style="--i:${i}" data-group="${escapeHtml(key)}" aria-pressed="${on}">
        ${tilePicture(key)}
        <span class="g-name">${escapeHtml(L.names[key])}</span>
        ${getTileFacts(key).map((line) => `<span class="g-facts">${escapeHtml(line)}</span>`).join('')}
        <span class="g-price">${escapeHtml(getTilePrice(key))}</span>
      </button>`;
  }).join('');
  els.tilesStop.title = L.stop; els.tilesStop.setAttribute('aria-label', L.stop);
  if (withoutPhotos(html) === withoutPhotos(groupsHtml)) return;   // 같은 화면을 다시 그리면 사진이 깜빡이고 걸리는 움직임이 되풀이된다
  const ask = document.getElementById('consultationCtaPanel') || renderGroups.ask;
  renderGroups.ask = ask;
  if (!groupsHtml && getInitProducts().length) els.groupGrid.classList.add('arrive');
  if (getInitProducts().length) groupsHtml = html;
  els.groupGrid.innerHTML = html;
  if (groups.length % 2) els.groupGrid.append(ask); else els.groupGrid.after(ask);   // 타일이 홀수면 빈자리에 문의 쪽지가 걸린다
  els.groupGrid.querySelectorAll('[data-group]').forEach((button) => {
    button.addEventListener('click', () => travel(button, () => selectGroup(button.dataset.group)));
  });
}

// 웨딩·가족 행사(famevt) 타일이 커버하는 biz 상품 (B2C 예약형)
const FAMEVT_PRODUCT_IDS = ['amtp', 'amtv', 'amtpr', 'amtvr', 'amtpp', 'amtvp', 'dolp', 'evp', 'evv'];

function getGroupProducts(groupKey) {
  const tileMeta = GROUP_META[groupKey] || {};
  const realKey = tileMeta.realGroup || groupKey;
  let list = (state.init?.products || []).filter((product) => product && (tileMeta.anyGroup || product.g === realKey));
  if (tileMeta.productFilter) list = list.filter(tileMeta.productFilter);
  if (groupKey === 'famevt') list = list.filter((product) => FAMEVT_PRODUCT_IDS.includes(product.id));
  if (groupKey === 'b2b') list = []; // 상담형 — 가격/시간 메타는 "상담 견적/유동적" 폴백
  return list;
}

/* 독일어 달력은 월요일부터, 한국어와 영어 달력은 일요일부터 — 요일 줄과 첫날의 빈칸이 같은 값을 쓴다 */
const weekStart = () => (state.lang === 'de' ? 1 : 0);

function renderWeekdayHeader() {
  const labels = state.lang === 'en'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : state.lang === 'de'
      ? ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
      : ['일', '월', '화', '수', '목', '금', '토'];
  els.calendarWeekdays.innerHTML = labels.map((label) => `<div class="calendar-weekday">${escapeHtml(label)}</div>`).join('');
}

function syncStepPanels() {
  const maxStep = getMaxUnlockedStep();
  if (state.activeStep > maxStep) state.activeStep = maxStep;
  /* 단계 전환은 여러 곳에서 activeStep 을 직접 바꾼 뒤 전부 여기를 지난다 — 퍼널 '상품선택'은 여기서 센다. */
  if (state.activeStep >= 2) pingFunnelOnce('start');
  if (state.activeStep >= 3) pingFunnelOnce('step3');
  if (state.activeStep >= 4) pingFunnelOnce('step4');
  Object.entries(els.stepPanels).forEach(([key, panel]) => {
    const step = Number(key.replace('step', ''));
    if (!panel) return;
    panel.classList.toggle('hidden-step', step !== state.activeStep || step > maxStep);
  });
  updateWizardButtons(maxStep);
  renderStepWarnings();   // 버튼과 그 이유 문구는 항상 같이 맞춘다 — 따로 두면 날짜를 고른 뒤에도 '날짜를 선택해야…'가 남았다
  syncHeroIntroPanels();
  syncLook();
}

function refreshStepLocks() {
  syncStepPanels();
  updateSubmitState();
}

function needsReshootingConsent(product = state.selectedProduct) {
  if (!product) return false;
  if (product.g === 'prof' && (state.ageGroup === 'kids' || state.ageGroup === 'baby')) return true;
  if (product.g === 'stud' && state.surveyKeys.includes('baby')) return true;
  return false;
}

function needsBookingLocation(product = state.selectedProduct) {
  return !!product && (product.g === 'snap' || product.g === 'wed' || product.g === 'biz');
}

function needsBusinessDetails(product = state.selectedProduct) {
  return !!product && product.g === 'biz';
}

function isBabyBirthdayType(value = state.babyType) {
  return value === 'baekil' || value === 'dol';
}

function needsBabyTypeChoice(product = state.selectedProduct) {
  if (!product) return false;
  return (product.g === 'prof' && state.ageGroup === 'baby') || state.surveyKeys.includes('baby');
}

/* '백일/돌 구분'을 요구한 쪽이 연령인지 분위기인지 — 이 필드를 어디에 둘지 결정한다. */
function babyTypeAskedBySurvey() {
  return state.surveyKeys.includes('baby')
    && !(state.selectedProduct?.g === 'prof' && state.ageGroup === 'baby');
}

/* '백일/돌 구분'은 마크업상 '촬영 대상 연령' 바로 아래에 있는데, 분위기에서 백일/돌을 고르면
   그 필드는 화면 한참 위라 고객이 다시 위로 올라가 골라야 했다(사장님 지적).
   선택을 유발한 컨트롤 바로 아래로 옮겨서, 고른 자리에서 이어서 답하게 한다. */
function placeBabyTypeField() {
  if (!els.babyTypeField) return;
  const bySurvey = babyTypeAskedBySurvey();
  const anchor = bySurvey ? els.surveyField : els.ageField;
  // 분위기 필드가 숨겨져 있으면(여권·기업) 옮길 자리가 아니다 — 원래 자리를 지킨다.
  if (anchor && !(bySurvey && anchor.classList.contains('hidden-field'))
      && anchor.nextElementSibling !== els.babyTypeField) {
    anchor.insertAdjacentElement('afterend', els.babyTypeField);
  }
  els.babyTypeHint?.classList.toggle('hidden-field', !bySurvey || isBabyLineProduct());   // 라인은 '백일/돌' 분위기가 자동
}

/* 분위기에서 백일/돌을 막 고른 순간, 이어서 답해야 할 칸으로 시선을 옮겨 준다.
   강조(field-attention)는 건드리지 않는다 — 미입력 표시는 syncStep2RequiredFieldState 가 단독으로 관리한다. */
function focusBabyTypeField() {
  const field = els.babyTypeField;
  if (!field || field.classList.contains('hidden-field')) return;
  try { field.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { field.scrollIntoView(); }
}

function isBabyTile(product = state.selectedProduct) {
  return state.tileKey === 'baby' && (!product || product.g === 'prof');
}

function requiresExplicitBabyBirthdayType(product = state.selectedProduct) {
  return !!product && (state.surveyKeys.includes('baby') || isBabyTile(product)) && !isBabyBirthdayType(state.babyType);
}

/* 형제 옵션 — 프로필 + 백일·돌일 때만 (서버 getSiblingAddonCount_ 와 같은 조건). 첫째 €35, 그 뒤 1명당 €30. 촬영 시간은 그대로(12/08 정정). */
const SIBLING_ADDON_MAX = 3;
function getSiblingAddonFee(n) { return n > 0 ? 35 + (n - 1) * 30 : 0; }
function needsSiblingOption(product = state.selectedProduct) {
  return !!product && product.g === 'prof' && state.ageGroup === 'baby' && isBabyBirthdayType(state.babyType);
}
function getActiveSiblingCount(product = state.selectedProduct) {
  return needsSiblingOption(product) ? Math.max(0, Math.min(SIBLING_ADDON_MAX, Number(state.siblingCount) || 0)) : 0;
}
function renderSiblingField() {
  const field = els.siblingField;
  if (!field) return;
  const show = needsSiblingOption();
  field.classList.toggle('hidden-field', !show);
  if (!show) return;
  const copy = getCopy();
  els.siblingLabel.textContent = copy.siblingLabel;
  els.siblingHint.textContent = copy.siblingHint;
  els.siblingCount.innerHTML = Array.from({ length: SIBLING_ADDON_MAX + 1 }, (_, n) => {
    const label = n ? copy.siblingOption(n, formatEuroAmount(getSiblingAddonFee(n))) : copy.siblingNone;
    return `<option value="${n}"${n === getActiveSiblingCount() ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
}

/* 타일 안내 — 백일·돌: 가족사진은 스튜디오가 왜 나은지 + 스튜디오로 가는 버튼. 형제·자매: 세션 규칙. */
function renderTileGuide() {
  const el = els.tileGuide;
  if (!el) return;
  const copy = getCopy();
  let html = '';
  if (state.tileKey === 'baby' && hasBabyLineProducts()) {
    const price = (id) => formatEuroAmount(Number((state.init?.products || []).find((item) => item?.id === id)?.p || 0));
    html = copy.babyLineGuide(price('bdb'), price('bd'), price('bdp'));
  } else if (state.tileKey === 'baby') {
    const sb = (state.init?.products || []).find((item) => item?.id === 'sb');
    html = Number(sb?.p) > 0 ? copy.babyTileGuide(formatEuroAmount(Number(sb.p))) : '';
    if (html) html += `<button type="button" class="ghost-btn" data-tile-jump="stud">${escapeHtml(copy.babyTileStudioBtn)}</button>`;
  } else if (state.tileKey === 'sib') {
    html = copy.siblingTileGuide;
  }
  el.classList.toggle('hidden-field', !html);
  el.innerHTML = html;
  el.querySelector('[data-tile-jump]')?.addEventListener('click', (event) => {
    selectGroup(event.currentTarget.dataset.tileJump);
  });
}

function getActiveBabyType(product = state.selectedProduct) {
  if (!needsBabyTypeChoice(product)) return '';
  if (state.surveyKeys.includes('baby') && !isBabyBirthdayType(state.babyType)) return '';
  return state.babyType || '';
}

function needsBabyNameForBooking(product = state.selectedProduct) {
  if (!product) return false;
  return (product.g === 'prof' && state.ageGroup === 'baby' && isBabyBirthdayType(state.babyType))
    || state.surveyKeys.includes('baby');
}

function needsProfileAgeField(product = state.selectedProduct) {
  return !!product && product.g === 'prof' && ['baby', 'kids', 'senior'].includes(state.ageGroup);
}

function needsStudioFamilyField(product = state.selectedProduct) {
  return !!product && product.g === 'stud';
}

function getProfileAgeValue(product = state.selectedProduct) {
  if (!needsProfileAgeField(product)) return '';
  return String(els.profileAgeInput?.value || '').trim();
}

/* 형제·자매는 아이들끼리만 찍는다 — '가족 구성(부모님 2명 + …)' 대신 아이들 나이를 묻는다. 값은 같은 칸(studioFamilyMembers)으로 간다. */
function renderStudioFamilyField() {
  const copy = getCopy(), kids = isKidsSession();
  els.studioFamilyField?.classList.toggle('hidden-field', !needsStudioFamilyField());
  setText('studioFamilyLabel', kids ? copy.kidsAgesLabel : copy.studioFamilyLabel);
  if (els.studioFamilyInput) els.studioFamilyInput.placeholder = kids ? copy.kidsAgesPlaceholder : copy.studioFamilyPlaceholder;
}

function getStudioFamilyValue(product = state.selectedProduct) {
  if (!needsStudioFamilyField(product)) return '';
  return String(els.studioFamilyInput?.value || '').trim();
}

function getBabyTypeLabel(key = state.babyType, lang = state.lang) {
  const item = BABY_TYPE_META.find((meta) => meta.key === key);
  return item?.label?.[lang] || item?.label?.ko || key || '';
}

function getStep2MissingFields(product = state.selectedProduct) {
  if (!product) return [];
  const missing = [];
  if (product.g === 'biz' && !state.eventCategory) missing.push('eventCategory');
  if (SNAP_VIDEO[product.id] && !state.videoFormat) missing.push('videoFormat');
  if (requiresExplicitBabyBirthdayType(product)) missing.push('babyType');
  if (needsBookingLocation(product) && !getBookingPlace(product)) missing.push('location');
  if (needsBusinessDetails(product) && !String(els.businessInput?.value || '').trim()) missing.push('business');
  return missing;
}

function getBusinessDetailsRequiredMessage() {
  return state.lang === 'en'
    ? 'Enter event details to continue.'
    : state.lang === 'de'
      ? 'Geben Sie die Veranstaltungsdetails ein.'
      : '행사 상세 내용을 입력해야 다음으로 넘어갈 수 있습니다.';
}

function getLocationRequiredText() { return isHomeShoot() ? look().place.homeMiss : getCopy().locationRequired; }

function getStep2MissingMessage(missingFields) {
  const missing = new Set(missingFields || []);
  if (missing.has('videoFormat')) return look().format.miss;
  if (missing.has('eventCategory')) {
    return state.lang === 'en'
      ? 'Please choose what you are celebrating.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie, was gefeiert wird.'
        : '어떤 행사인지 골라 주세요.';
  }
  if (missing.has('babyType')) {
    return state.lang === 'en'
      ? 'Is this for 100 days or for the first birthday?'
      : state.lang === 'de'
        ? 'Ist das Shooting zum 100. Tag oder zum 1. Geburtstag?'
        : '백일 촬영인지 돌 촬영인지 선택해 주세요.';
  }
  if (missing.has('location') && missing.has('business')) {
    return state.lang === 'en'
      ? 'Please tell us the location and what the event is.'
      : state.lang === 'de'
        ? 'Bitte nennen Sie uns den Ort und den Anlass.'
        : '촬영 장소와 행사 내용을 적어 주세요.';
  }
  if (missing.has('location')) return getLocationRequiredText();
  if (missing.has('business')) return getBusinessDetailsRequiredMessage();
  return '';
}

function syncStep2RequiredFieldState(product = state.selectedProduct) {
  const missing = new Set(getStep2MissingFields(product));
  document.getElementById('wayField')?.classList.toggle('field-attention', missing.has('videoFormat'));
  els.babyTypeField?.classList.toggle('field-attention', missing.has('babyType'));
  els.locationInput?.classList.toggle('field-attention', missing.has('location'));
  els.businessInput?.classList.toggle('field-attention', missing.has('business'));
}

function getMaxUnlockedStep() {
  const hasGroup = !!state.selectedGroup;
  const hasProduct = !!state.selectedProduct;
  const isPass = state.selectedProduct?.g === 'pass';
  const hasRequiredStep2 = !hasProduct ? false : (
    (isPass
      ? hasPassportCountrySelections() && (!state.selectedCountries.includes('OTHER') || !!String(els.form.elements.otherCountry?.value || '').trim())
      : getStep2MissingFields(state.selectedProduct).length === 0)
  );
  const hasDate = !!state.selectedDate;
  const hasSlot = !!state.selectedSlot;
  if (!hasGroup) return 1;
  if (state.bizTrack === 'b2b') return 2; // B2B는 상담 연결 카드(스텝2)까지만 — 날짜/슬롯 예약 스텝 잠금 (슬롯 미점유)
  if (!hasProduct) return 2;
  if (!hasRequiredStep2) return 2;
  if (!hasDate || !hasSlot) return 3;
  return 5;
}

function scrollToStepTop() {
  window.scrollTo(0, 0);
  if (state.activeStep > 1) els.stepPanels[`step${state.activeStep}`]?.querySelector('h2')?.focus({ preventScroll: true });
}

function goToStep(step) {
  const next = Math.max(1, Math.min(5, step));
  const maxStep = getMaxUnlockedStep();
  const prev = state.activeStep;
  state.activeStep = Math.min(next, maxStep);
  syncStepPanels();
  // 1단계와 그 뒤는 배너의 평소 문구가 다르다 — 1단계를 드나들 때 맞춘다(오류·불러오는 중 문구는 refreshBannerCopy 가 그대로 둔다)
  if (prev === 1 || state.activeStep === 1) refreshBannerCopy();
  scrollToStepTop(state.activeStep);
}

function updateWizardButtons(maxStep) {
  if (els.wizardButtons.step1Next) els.wizardButtons.step1Next.disabled = maxStep < 2;
  if (els.wizardButtons.step2Next) els.wizardButtons.step2Next.disabled = maxStep < 3;
  if (els.wizardButtons.step3Next) els.wizardButtons.step3Next.disabled = maxStep < 5;
}

function renderStepWarnings() {
  const product = state.selectedProduct;
  const isPass = product?.g === 'pass';
  syncStep2RequiredFieldState(product);
  const step1Message = state.selectedGroup ? '' : (
    state.lang === 'en'
      ? 'Choose the main shoot category to continue.'
      : state.lang === 'de'
        ? 'Wählen Sie zuerst die Hauptkategorie aus.'
        : '촬영 종류를 선택해야 다음으로 넘어갈 수 있습니다.'
  );
  let step2Message = '';
  if (state.bizTrack === 'b2b') {
    step2Message = state.lang === 'en'
      ? 'Please choose what you need. We reply with a quote.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie aus, was Sie brauchen. Wir antworten mit einem Angebot.'
        : '필요하신 촬영을 고르시면 견적을 보내 드립니다.';
  } else if (state.selectedGroup === 'biz' && !state.eventCategory) {
    step2Message = state.lang === 'en'
      ? 'Please choose what you are celebrating.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie, was gefeiert wird.'
        : '어떤 행사인지 골라 주세요.';
  } else if (state.selectedGroup && !product) {
    step2Message = state.lang === 'en'
      ? 'Please choose a package.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie ein Paket.'
        : '구성을 골라 주세요.';
  } else if (isPass && !hasPassportCountrySelections()) {
    step2Message = getCopy().countryRequired;
  } else if (isPass && state.selectedCountries.includes('OTHER') && !String(els.form.elements.otherCountry?.value || '').trim()) {
    step2Message = state.lang === 'en'
      ? 'Enter the other country name.'
      : state.lang === 'de'
        ? 'Geben Sie den Namen des anderen Landes ein.'
        : '기타 국가명을 입력해야 합니다.';
  } else {
    step2Message = getStep2MissingMessage(getStep2MissingFields(product));
  }

  let step3Message = '';
  if (!state.selectedDate) {
    step3Message = state.lang === 'en'
      ? 'Please choose a date.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie ein Datum.'
        : '날짜를 골라 주세요.';
  } else if (!state.selectedSlot) {
    step3Message = state.lang === 'en'
      ? 'Please choose a time.'
      : state.lang === 'de'
        ? 'Bitte wählen Sie eine Uhrzeit.'
        : '시간을 골라 주세요.';
  }

  const formData = new FormData(els.form);
  const email = String(formData.get('email') || '').trim();
  const emailOk = isEmailFieldValid(email);
  const contractOk = formData.get('contractTermsConsent') === 'on';
  const gdprOk = formData.get('gdprConsent') === 'on';
  const babyNameOk = !needsBabyNameForBooking(product) || !!String(formData.get('babyName') || '').trim();
  const reshootingOk = !needsReshootingConsent(product) || !!els.reshootingConsent?.checked;
  const earlyStartOk = !needsEarlyStartConsent(product) || !!els.earlyStartConsent?.checked;
  let step5Message = '';
  if (!String(formData.get('name') || '').trim() || !String(formData.get('phone') || '').trim() || !email) {
    step5Message = state.lang === 'en'
      ? 'Please enter your name, phone number, and email address.'
      : state.lang === 'de'
        ? 'Bitte geben Sie Ihren Namen, Ihre Telefonnummer und Ihre E-Mail-Adresse an.'
        : '이름, 연락처, 이메일을 적어 주세요.';
  } else if (!isPersonName(formData.get('name'))) {
    step5Message = NAME_RULE_TEXT[state.lang] || NAME_RULE_TEXT.ko;
  } else if (!emailOk) {
    step5Message = state.lang === 'en'
      ? 'Enter a valid email address.'
      : state.lang === 'de'
        ? 'Geben Sie eine gültige E-Mail-Adresse ein.'
        : '올바른 이메일 형식을 입력해 주세요.';
  } else if (!contractOk || !gdprOk) {
    step5Message = state.lang === 'en'
      ? 'Please check the required boxes.'
      : state.lang === 'de'
        ? 'Bitte setzen Sie noch die erforderlichen Häkchen.'
        : '필수 동의 항목에 체크해 주세요.';
  } else if (!babyNameOk) {
    step5Message = state.lang === 'en'
      ? 'Please enter your baby’s name.'
      : state.lang === 'de'
        ? 'Bitte geben Sie noch den Namen Ihres Babys an.'
        : '아기 이름을 적어 주세요.';
  } else if (!reshootingOk) {
    step5Message = state.lang === 'en'
      ? 'Please accept the reshoot terms.'
      : state.lang === 'de'
        ? 'Bitte bestätigen Sie noch die Bedingungen für ein erneutes Shooting.'
        : '재촬영 조건에 동의해 주세요.';
  } else if (!earlyStartOk) {
    step5Message = getCopy().earlyStartMissing;
  } else if (getActivePrize() && formData.get('marketing') !== 'on') {
    step5Message = gutscheinMsg().prizeConsent;
  }

  if (els.stepWarnings.step1) els.stepWarnings.step1.textContent = step1Message;
  if (els.stepWarnings.step2) els.stepWarnings.step2.textContent = step2Message;
  if (els.stepWarnings.step3) els.stepWarnings.step3.textContent = step3Message;
  if (els.stepWarnings.step5) els.stepWarnings.step5.textContent = step5Message;
}

function renderSurveyChips() {
  /* 2027 예약부터 스튜디오의 '백일/돌'은 백일·돌 라인에서만(사장님 2026-12-09) — 라인 상품은 칩이 켜진 채 잠긴다. */
  const product = state.selectedProduct;
  const lockBabySurvey = isBabyLineProduct(product);
  const allowBabySurvey = product?.g === 'snap' || (product?.g === 'stud' && (lockBabySurvey || !hasBabyLineProducts()));
  if (!allowBabySurvey) {
    state.surveyKeys = state.surveyKeys.filter((key) => key !== 'baby');
  } else if (lockBabySurvey && !state.surveyKeys.includes('baby')) {
    state.surveyKeys.push('baby');
  }
  const surveyItems = SURVEY_META.filter((item) => {
    if (item.key !== 'baby') return true;
    return allowBabySurvey;
  });
  els.surveyGrid.innerHTML = surveyItems.map((item) => {
    const label = item.label[state.lang] || item.label.ko;
    const selected = state.surveyKeys.includes(item.key) ? ' selected' : '';
    return `<button type="button" class="survey-chip${selected}" data-survey="${item.key}">${escapeHtml(label)}</button>`;
  }).join('');
  els.surveyGrid.querySelectorAll('[data-survey]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.survey;
      if (key === 'baby' && lockBabySurvey) return;   // 백일·돌 라인은 백일/돌이 전제
      const index = state.surveyKeys.indexOf(key);
      if (index >= 0) state.surveyKeys.splice(index, 1);
      else {
        state.surveyKeys.push(key);
        if (key === 'baby' && !isBabyBirthdayType(state.babyType)) state.babyType = '';
      }
      if (key === 'baby' && index >= 0 && !(state.selectedProduct?.g === 'prof' && state.ageGroup === 'baby')) {
        state.babyType = 'infant';
      }
      renderSurveyChips();
      renderBabyTypeChips();
      syncConditionalFields();
      renderReview();
      refreshStepLocks();
      if (key === 'baby') handleQuoteInputChange().then(() => refreshStepLocks());
      // 백일/돌을 방금 켰고 아직 어느 쪽인지 안 골랐으면, 그 칸으로 바로 데려간다.
      if (key === 'baby' && index < 0 && !isBabyBirthdayType(state.babyType)) focusBabyTypeField();
    });
  });
}

function renderAgeChips() {
  const isPb = state.selectedProduct?.id === 'pb';
  const isPbus = state.selectedProduct?.id === 'pbus';
  const isPp = state.selectedProduct?.id === 'pp';
  els.ageGrid.innerHTML = AGE_META.map((item) => {
    let label = item.label[state.lang] || item.label.ko;
    const disabled = isPb && item.key === 'baby';
    if (isPb && item.key === 'senior') {
      label += state.lang === 'en'
        ? ', free on weekdays'
        : state.lang === 'de'
          ? ', werktags kostenlos'
          : ', 평일 무료';
    } else if ((isPbus || isPp) && item.key === 'senior') {
      label += state.lang === 'en'
        ? ', €50 off on weekdays'
        : state.lang === 'de'
          ? ', werktags 50 € weniger'
          : ', 평일 €50 할인';
    }
    if (disabled) {
      label += state.lang === 'en'
        ? ', not available'
        : state.lang === 'de'
          ? ', nicht möglich'
          : ' · 선택 불가';
    }
    const selected = state.ageGroup === item.key ? ' subtle-selected' : '';
    return `<button type="button" class="survey-chip${selected}" data-age="${item.key}" ${disabled ? 'disabled' : ''}>${escapeHtml(label)}</button>`;
  }).join('');
  els.ageGrid.querySelectorAll('[data-age]').forEach((button) => {
    button.addEventListener('click', () => {
      state.ageGroup = button.dataset.age;
      if (state.ageGroup !== 'baby') state.babyType = 'infant';
      else if (!state.babyType) state.babyType = 'infant';
      renderAgeChips();
      renderBabyTypeChips();
      renderSeniorWarning();
      syncConditionalFields();
      handleQuoteInputChange();
      refreshStepLocks();
    });
  });
  renderSeniorWarning();
}

function renderSeniorWarning() {
  if (!els.seniorWarning) return;
  const product = state.selectedProduct;
  const show = product?.id === 'pb' && state.ageGroup === 'senior' && !!state.selectedDate;
  if (!show) {
    els.seniorWarning.style.display = 'none';
    els.seniorWarning.textContent = '';
    return;
  }
  const d = new Date(`${state.selectedDate}T12:00:00`);
  const day = d.getDay();
  if (day >= 2 && day <= 5) {
    els.seniorWarning.style.display = 'none';
    els.seniorWarning.textContent = '';
    return;
  }
  els.seniorWarning.style.display = 'block';
  els.seniorWarning.textContent = state.lang === 'en'
    ? 'The senior solo profile free benefit is only available on weekdays (Tue-Fri). A regular rate applies for weekend bookings.'
    : state.lang === 'de'
      ? 'Das kostenlose Senior-Profil gilt nur an Wochentagen (Di-Fr). Für Wochenenden gilt der reguläre Preis.'
      : '시니어 단독 프로필 무료 혜택은 평일(화-금)에만 제공됩니다.\n주말로 예약하실 경우 정상가가 적용됩니다.';
}

function getPreviewQuote() {
  const item = state.selectedProduct;
  if (!item) return null;
  const people = getPeopleCount();
  const optionKeys = [...state.optionKeys];
  syncPassportPersonCountries();
  const passPersonCountries = item.g === 'pass' ? state.passportPersonCountries.map((codes) => [...codes]) : [];
  const passCountries = item.g === 'pass'
    ? [...new Set(passPersonCountries.flatMap((codes) => (Array.isArray(codes) ? codes : []).filter((code) => code && code !== 'OTHER')))]
    : [];
  const otherCountry = item.g === 'pass' ? String(els.form.elements.otherCountry?.value || '').trim() : '';
  const totalCountries = item.g === 'pass'
    ? passPersonCountries.reduce((sum, codes) => {
      const count = (Array.isArray(codes) ? codes : []).filter((code) => code && code !== 'OTHER').length;
      return sum + count;
    }, 0) + (otherCountry ? 1 : 0)
    : 0;
  let total = Number(item.p || 0);
  let familyDiscount = 0;

  if (isGenericBusinessProduct(item)) {
    const business = getBusinessSelection();
    return {
      itemId: item.id,
      itemGroup: item.g,
      itemType: item.t,
      people: 1,
      totalPrice: business.price,
      duration: business.duration,
      prep: Number(item.prep || 0),
      totalDuration: business.duration + Number(item.prep || 0),
      product: item,
      marketingDiscount: 0,
      returnDiscount: 0,
      familyDiscount: 0,
      passAddon: false,
      passAddonPeople: 0,
      passAddonDur: 0,
      passAddonPrice: 0,
      passCountries: [],
      otherCountry: '',
      totalCountries: 0,
      optionKeys: [],
      isQuoteOnly: true,
      weekendSurcharge: 0,
      businessMode: business.mode,
      businessHours: business.hours,
      businessVideoEdit: business.edit,
      businessAddonKeys: [...state.businessAddonKeys],
      businessLabel: business.label
    };
  }

  if (item.t === 'passport') {
    // '기타'(OTHER)도 한 나라로 센다 — 서버 calculateQuote_ 와 같은 규칙(2026-09-25, 사장님 결정).
    // 안내 문구 "추가 국가는 1개당 €5" 에 기타 예외가 없다. 화면과 청구가 갈리지 않게 서버와 동시에 바꾼다.
    total = passPersonCountries.reduce((sum, codes) => {
      const extra = Math.max(0, (Array.isArray(codes) ? codes : []).filter((code) => !!code).length - 1) * 5;
      return sum + Number(item.p || 0) + extra;
    }, 0);
    if (!passPersonCountries.length) total = item.p * people;
    if (people >= PASS_FAMILY_DISCOUNT_MIN_PEOPLE && !els.form?.elements?.businessInvoiceNeeded?.checked) {
      const familyRate = Number(state.init?.settings?.passFamilyDiscount || 10) || 10;
      familyDiscount = roundCurrency(total * (familyRate / 100));
      total = roundCurrency(total - familyDiscount);
    }
  }
  else if (getExtraPeopleFee(item, people) > 0) total += getExtraPeopleFee(item, people);   // 기본 인원(라인 1/3)·5인+ 10% — 서버와 같은 식
  else if (item.t === 'snap' && people === 1 && !isSnapCity(item)) total -= 30;

  const weekendSurcharge = getWeekendSurcharge(item, state.selectedDate);
  if (weekendSurcharge) total += weekendSurcharge;

  const optMeta = { dog: 15, bg: 20, outfit: 20, video: getVideoOptionFee(item) };
  optionKeys.forEach((key) => {
    total += optMeta[key] || getSnapExtra(key, item)?.fee || 0;
  });
  const siblingCount = getActiveSiblingCount(item);
  const siblingFee = getSiblingAddonFee(siblingCount);
  total += siblingFee;

  const ageGroup = item.g === 'prof' ? state.ageGroup : 'adult';
  let seniorFree = false;
  let seniorDiscApplied = false;

  if (item.g === 'prof') {
    if (ageGroup === 'kids') total = Math.max(0, total - 10);
    else if (ageGroup === 'senior' && state.selectedDate) {
      const d = new Date(`${state.selectedDate}T12:00:00`);
      const day = d.getDay();
      if (item.id === 'pb') {
        if (day >= 2 && day <= 5) {
          seniorFree = true;
          total = 0;
        }
      } else if (item.id === 'pbus' || item.id === 'pp') {
        if (day >= 2 && day <= 5) {
          total = Math.max(0, total - 50);
          seniorDiscApplied = true;
        } else if (day === 6 && item.id === 'pp') {
          total = Math.max(0, total - 30);
          seniorDiscApplied = true;
        }
      }
    }
  }

  // 얼리 예약 10%: 프리웨딩(wed) + 암트 결혼식(amt*) — 서버 calculateQuote_ 와 같은 규칙 (2026-11-05)
  const weddingEarlyItem = item.g === 'wed' || /^amt/.test(String(item.id || ''));
  const weddingDiscountBase = weddingEarlyItem ? roundCurrency(Math.max(0, total)) : 0;
  let earlyBirdDiscount = 0;
  if (weddingEarlyItem && state.selectedDate && isWeddingEarlyBookingEligible(state.selectedDate)) {
    earlyBirdDiscount = roundCurrency(weddingDiscountBase * (WEDDING_EARLY_BOOKING_DISCOUNT_RATE / 100));
  }

  let marketingDiscount = 0;
  const marketing = els.form.elements.marketing?.checked || false;
  if (item.g === 'wed' && marketing) {
    marketingDiscount = roundCurrency(weddingDiscountBase * (WEDDING_MARKETING_DISCOUNT_RATE / 100));
  }
  if (weddingEarlyItem) total = roundCurrency(total - earlyBirdDiscount - marketingDiscount);
  // 급행 — 서버 calculateQuote_ 와 같은 자리(할인 뒤·여권 콤보 전). 판매 대상이 아니면 0
  const expressFee = optionKeys.includes('express') ? getExpressFee(item) : 0;
  total = roundCurrency(total + expressFee);
  let passAddonDur = 0;
  let passAddonPrice = 0;
  const passAddon = (item.g === 'prof' || item.g === 'stud') && !!els.passAddonToggle?.checked;
  const passAddonPeople = Number(els.passAddonPeople?.value || 1);
  if (passAddon) {
    const passItem = (state.init?.products || []).find((prod) => prod.g === 'pass');
    passAddonPrice = Number(passItem?.p || 0) * passAddonPeople;
    total += passAddonPrice;
    passAddonDur = passportDurationMin(passAddonPeople);
  }

  // 서버 calculateQuote_ 와 같은 규칙: 백일·돌 스튜디오 Basic 45분 (형제 옵션은 시간 추가 없음)
  const duration = item.t === 'passport'
    ? passportDurationMin(people)
    : optionKeys.reduce((sum, key) => sum + (getSnapExtra(key, item)?.min || 0), 0) + Math.max(Number(item.d || 0), item.id === 'sb' && !hasBabyLineProducts() && isBabyBirthdayType(getActiveBabyType(item)) ? 45 : 0);   // 2027 예약은 라인으로
  const prep = Number(item.prep || 0);
  return {
    itemId: item.id,
    itemGroup: item.g,
    itemType: item.t,
    people,
    totalPrice: roundCurrency(Math.max(0, total)),
    duration,
    prep,
    totalDuration: duration + prep + passAddonDur,
    product: item,
    siblingCount,
    siblingFee,
    earlyBirdDiscount,
    marketingDiscount,
    returnDiscount: 0,
    familyDiscount,
    passAddon,
    passAddonPeople,
    passAddonDur,
    passAddonPrice,
    passCountries,
    passPersonCountries,
    otherCountry,
    totalCountries,
    optionKeys,
    expressFee,
    weekendSurcharge,
    isQuoteOnly: isQuoteOnlyProduct(item)
  };
}

/* 백일·돌 프로필 → 스튜디오 추천 (사장님 2026-12-08). 가족사진은 프로필 옵션으로 싸게 끼우지 않고 스튜디오로 올려 보낸다 —
   같은 보정 3장에 스튜디오 Basic 3인 €200/45분 슬롯이 Pro+가족컷 €160/75분 슬롯보다 시간당 두 배. 가격은 상품 데이터에서 읽는다. */
function renderBabyStudioUpsell() {
  const el = els.babyStudioUpsell;
  if (!el) return;
  const show = !isBabyTile() && state.selectedProduct?.g === 'prof' && state.ageGroup === 'baby' && isBabyBirthdayType(state.babyType);
  if (hasBabyLineProducts()) {   // 2027 — 백일·돌은 라인으로 안내(상차림·한복 무료는 라인만)
    const bd = (state.init?.products || []).find((item) => item?.id === 'bd');
    const price = Number(bd?.p || 0);
    el.classList.toggle('hidden-field', !(show && price > 0));
    el.innerHTML = show && price > 0 ? `${getCopy().babyLineUpsell(formatEuroAmount(price))} <button type="button" class="ghost-btn" data-tile-jump="baby">${escapeHtml(getCopy().babyLineBtn)}</button>` : '';
    el.querySelector('[data-tile-jump]')?.addEventListener('click', () => selectGroup('baby'));
    return;
  }
  const sb = (state.init?.products || []).find((item) => item?.id === 'sb');
  const price = Number(sb?.p || 0);
  el.classList.toggle('hidden-field', !(show && price > 0));
  el.innerHTML = show && price > 0 ? getCopy().babyStudioUpsell(formatEuroAmount(price)) : '';
}

function renderBabyTypeChips() {
  const forceBirthdayChoice = isBabyTile() || (state.surveyKeys.includes('baby') && !(state.selectedProduct?.g === 'prof' && state.ageGroup === 'baby'));
  const items = forceBirthdayChoice ? BABY_TYPE_META.filter((item) => item.key !== 'infant') : BABY_TYPE_META;
  els.babyTypeGrid.innerHTML = items.map((item) => {
    const label = item.label[state.lang] || item.label.ko;
    const selected = state.babyType === item.key ? ' subtle-selected' : '';
    return `<button type="button" class="survey-chip${selected}" data-baby-type="${item.key}">${escapeHtml(label)}</button>`;
  }).join('');
  els.babyTypeGrid.querySelectorAll('[data-baby-type]').forEach((button) => {
    button.addEventListener('click', () => {
      state.babyType = button.dataset.babyType;
      renderBabyTypeChips();
      syncConditionalFields();
      renderReview();
      refreshStepLocks();
      // 백일·돌이면 스튜디오 Basic 촬영이 45분 — 견적(슬롯 길이)을 다시 받아 달력도 맞춘다
      handleQuoteInputChange().then(() => refreshStepLocks());
    });
  });
  renderBabyStudioUpsell();
}

function getBgSelectionLimit(product) {
  if (!product || (product.g !== 'prof' && product.g !== 'stud')) return 0;
  const desc = `${product.descKo || ''}\n${product.descEn || ''}\n${product.descDe || ''}`;
  if (/제한 없음|Unlimited|unlimited|unbegrenzt/i.test(desc)) return -1;
  const match = desc.match(/(\d+)\s*(개|배경|background|backgrounds|Hintergrund|Hintergründe)/i);
  let limit = match ? (Number(match[1]) || 1) : 1;
  if (state.optionKeys.includes('bg')) limit += 1;
  return limit;
}

function renderBgChips() {
  const limit = getBgSelectionLimit(state.selectedProduct);
  if (limit === -1) {
    els.bgHelp.textContent = state.lang === 'en'
      ? 'Choose as many backdrops as you like.'
      : state.lang === 'de'
        ? 'Sie können so viele Hintergründe wählen, wie Sie möchten.'
        : '배경은 원하시는 만큼 고르실 수 있습니다.';
  } else {
    els.bgHelp.textContent = state.lang === 'en'
      ? (limit > 1 ? `Choose up to ${limit} backdrops.` : 'Choose 1 backdrop.')
      : state.lang === 'de'
        ? (limit > 1 ? `Sie können bis zu ${limit} Hintergründe wählen.` : 'Sie können einen Hintergrund wählen.')
        : (limit > 1 ? `배경을 ${limit}가지까지 고르실 수 있습니다.` : '배경을 1가지 고르실 수 있습니다.');
  }
  els.bgGrid.innerHTML = BG_META.map((item) => {
    const label = item.label[state.lang] || item.label.ko;
    const selected = state.bgColors.includes(item.key) ? ' subtle-selected' : '';
    return `<button type="button" class="survey-chip bg-roll${selected}" data-bg="${item.key}" aria-pressed="${!!selected}" style="--c:${item.color}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span></button>`;
  }).join('');
  els.bgGrid.querySelectorAll('[data-bg]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.bg;
      const idx = state.bgColors.indexOf(key);
      if (idx >= 0) state.bgColors.splice(idx, 1);
      else if (limit === 1) state.bgColors = [key];
      else if (limit > 1 && state.bgColors.length >= limit) {
        setBanner(
          state.lang === 'en'
            ? `You can only choose ${limit} backgrounds for this package.`
            : state.lang === 'de'
              ? `Für dieses Paket können nur ${limit} Hintergründe gewählt werden.`
              : `이 상품은 배경을 ${limit}개까지만 선택할 수 있습니다.`,
          'error'
        );
        return;
      } else state.bgColors.push(key);
      renderBgChips();
      renderReview();
      refreshStepLocks();
    });
  });
  renderBgRecommendations();
}

function renderBgRecommendations() {
  if (!els.bgRecList) return;
  if (!state.bgColors.length) {
    els.bgRecList.innerHTML = '';
    return;
  }
  const outfitPrefix = state.lang === 'en'
    ? 'Recommended outfit'
    : state.lang === 'de'
      ? 'Empfohlenes Outfit'
      : '추천 의상';
  const guideLead = state.lang === 'en'
    ? 'Choosing clothes one tone lighter or darker than the background usually gives the cleanest result.'
    : state.lang === 'de'
      ? 'Kleidung in einem Ton heller oder dunkler als der Hintergrund ergibt meist das sauberste Ergebnis.'
      : '배경보다 한 톤 밝거나 어두운 톤온톤 의상을 선택하시면 실패 없는 결과물을 얻기 좋습니다.';
  els.bgRecList.innerHTML = state.bgColors.map((key, index) => {
    const bg = BG_META.find((item) => item.key === key);
    const rec = BG_REC_META[key];
    if (!bg || !rec) return '';
    const label = bg.label[state.lang] || bg.label.ko;
    const outfits = rec.outfits[state.lang] || rec.outfits.ko;
    const desc = rec.desc[state.lang] || rec.desc.ko;
    return `
      <div class="bg-rec-card">
        ${bgPhoto(key, look())}
        <div><b>${escapeHtml(label)}</b><p>${escapeHtml(desc)}</p><p><b>${escapeHtml(outfitPrefix)}</b> ${escapeHtml(outfits)}</p>${index ? '' : `<p class="fine">${escapeHtml(guideLead)}</p>`}</div>
      </div>
    `;
  }).join('');
}

function getProductLabel(product) {
  if (!product) return '';
  if (state.lang === 'en') return product.nameEn || product.nameKo;
  if (state.lang === 'de') return product.nameDe || product.nameKo;
  return product.nameKo || product.nameEn || product.nameDe;
}

function getLocalizedText(value, fallback = '') {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  return value[state.lang] || value.ko || value.en || value.de || fallback;
}

function getProductDurationLabel(duration) {
  const minutes = Number(duration || 0);
  if (state.lang === 'en') return `${minutes} min`;
  if (state.lang === 'de') return `${minutes} Min`;
  return `촬영 ${minutes}분`;
}

function getCompositionCopy() {
  if (state.lang === 'en') {
    return {
      title: 'What’s included',
      included: 'Included',
      notes: 'Extras and conditions',
      price: 'Price',
      shootTime: 'Shoot time',
      studioA4: '1 A4 print included',
      printGradeNote: getPrintMicrocopy('bookingGradeNote', 'en'),
      printGradeNoteMixed: getPrintMicrocopy('bookingGradeNoteMixed', 'en')
    };
  }
  if (state.lang === 'de') {
    return {
      title: 'Das ist dabei',
      included: 'Inklusive',
      notes: 'Aufpreise und Bedingungen',
      price: 'Preis',
      shootTime: 'Shootingzeit',
      studioA4: '1 A4-Abzug inklusive',
      printGradeNote: getPrintMicrocopy('bookingGradeNote', 'de'),
      printGradeNoteMixed: getPrintMicrocopy('bookingGradeNoteMixed', 'de')
    };
  }
  return {
    title: '이 구성에 들어 있는 것',
    included: '포함',
    notes: '추가 요금과 조건',
    price: '금액',
    shootTime: '촬영 시간',
    studioA4: '시그니처 A4 1장 포함',
    printGradeNote: getPrintMicrocopy('bookingGradeNote', 'ko'),
    printGradeNoteMixed: getPrintMicrocopy('bookingGradeNoteMixed', 'ko')
  };
}

// 포함 인화 등급 캡션. 상품 id 하드코딩 대신 product-delivery 스펙의 prints[] → 등급 매핑으로 판정한다.
// 포함 인화가 없거나(op·oprm) 등급 체계 밖 규격(여권 pass)이면 캡션을 붙이지 않는다 — 사실오류 방지.
function getCompositionPrintGradeNote(product, copy) {
  const quota = getProductIncludedPrintQuota(product);
  if (!quota.length) return '';
  const tiers = quota.map((item) => getPrintTier(item.id));
  if (tiers.some((tier) => !tier || tier === 'photocard')) return '';
  const fineart = quota.filter((item) => getPrintTier(item.id) === 'fineart');
  if (!fineart.length) return copy.printGradeNote;
  /* Mixed 문구는 "A3 1장은 파인아트"라고 **문자 그대로** 말한다(print-tier-copy.js bookingGradeNoteMixed).
     조건을 'fineart 가 하나라도 있으면'으로 두면, product-delivery.js 에 premium_a4 나 A3 2장을 추가하는 순간
     코드 변경 없이 예약 페이지가 거짓말을 한다. 카피가 서술하는 구성(premium_a3 정확히 1장)일 때만 쓴다. */
  const isSingleA3 = fineart.length === 1 && fineart[0].id === 'premium_a3' && Number(fineart[0].qty) === 1;
  return isSingleA3 ? copy.printGradeNoteMixed : '';
}

function normalizeCompositionPart(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\u2713\u2714\u2705]\ufe0f?\s*/u, '')
    .replace(/^\[(?:상세|detail|details?)\]\s*/i, '')
    .replace(/^includes?:\s*/i, '')
    .replace(/^inkl\.?\s*/i, '')
    .replace(/^포함\s*[:：]?\s*/i, '')
    .trim();
}

function splitCompositionLine(line) {
  return String(line || '')
    .split(/\s*\|\s*|(?:\s+\/\s+|\s+\/|\/\s+)/)
    .map(normalizeCompositionPart)
    .filter(Boolean);
}

function isCompositionDurationPart(value) {
  const text = String(value || '').toLowerCase();
  if (/studio|스튜디오|studio/.test(text) && /incl|포함|inkl|included/.test(text)) return false;
  return /^촬영\s*(약\s*)?\d+/.test(value)
    || /^약\s*\d+\s*(분|시간)/.test(value)
    || /^ca\.?\s*\d+/.test(text)
    || /^\d+\s*(min|std|hour|hours)\b/.test(text);
}

function isCompositionConditionPart(value) {
  const text = String(value || '').toLowerCase();
  const includedPattern = /포함|included|incl\.?|inklusive|inkl\.?/i;
  if (includedPattern.test(value)) return false;
  return /추가|인원 추가|평일|토요일|할인|add-?on|additional|weekday|saturday|wochentag|samstag|€\d+ each|je \d+€|\+\s*\d+\s*€|\+€|\+\s*\d+\s*(?:€|eur|euro|분|min|시간|h|std|명|person|personen)\b/.test(text);
}

function isCompositionDeliveryPart(value) {
  return /원본|클라우드|구글|보정본|편집본|출력|인화|프린트|우편발송|배송|디지털|파일|qr\s*코드|e-?passbild|original|originale|cloud|retouch|retouched|bearbeitung|retusch|print|prints?|druck|ausdruck|abzug|digital|datei|a[34]\b|10\s*[×x]\s*15|6\s*[×x]\s*4|video|영상/i.test(String(value || ''));
}

function uniqueCompositionParts(parts) {
  const seen = new Set();
  return parts.filter((part) => {
    const key = part.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getProductComposition(product) {
  if (!product) return { included: [], notes: [] };
  const hasFixedDeliverySpec = productHasFixedDeliverySpec(product);
  const lines = getProductDescription(product)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  // 날짜를 고른 뒤엔 그 촬영일 기준 구성(2027년 촬영부터 프로필 +1장 — product-delivery.js)
  const included = getProductDeliveryLines(state.selectedDate ? { ...product, shootDate: state.selectedDate } : product, state.lang, { includeNoPrintLine: true });
  const notes = [];

  lines.forEach((line) => {
    const parts = splitCompositionLine(line);
    (parts.length ? parts : [normalizeCompositionPart(line)]).forEach((part) => {
      if (!part || isCompositionDurationPart(part)) return;
      if (hasFixedDeliverySpec && isCompositionDeliveryPart(part) && !/add-?on retouch|€\d+ each|je \d+€/i.test(part)) return;
      if (isCompositionConditionPart(part)) notes.push(part);
      else included.push(part);
    });
  });

  return {
    included: uniqueCompositionParts(included),
    notes: uniqueCompositionParts(notes)
  };
}

function getProductCardCompositionItems(product) {
  const composition = getProductComposition(product);
  const priority = composition.included.filter((part) => !/google|cloud|구글|클라우드|원본|originale|originals/i.test(part));
  const fallback = composition.included.filter((part) => !priority.includes(part));
  const rank = (part) => {
    if (/보정본|retouched|retuschierte/i.test(part)) return 1;
    if (/출력물|인화|print|prints?|druck|abzug|a[34]|10\s*[×x]\s*15|6\s*[×x]\s*4/i.test(part)) return 2;
    if (/배경|의상|background|outfit|hintergrund/i.test(part)) return 3;
    if (isCompositionPeopleBasisPart(product, part)) return 4;
    return 8;
  };
  return [...priority, ...fallback]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 4);
}

function getCompositionPartKey(value) {
  return normalizeCompositionPart(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function getProductDetailIntro(product, desc, composition) {
  const raw = String(desc || '').trim();
  if (!raw) return '';
  const hasFixedDeliverySpec = productHasFixedDeliverySpec(product);
  const captured = new Set([...(composition?.included || []), ...(composition?.notes || [])].map(getCompositionPartKey));
  const lines = raw.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const remaining = lines.filter((line) => {
    const parts = splitCompositionLine(line);
    const meaningfulParts = parts.length ? parts : [normalizeCompositionPart(line)];
    if (hasFixedDeliverySpec && meaningfulParts.every((part) => !part || isCompositionDeliveryPart(part) || isCompositionDurationPart(part))) return false;
    const allCaptured = meaningfulParts.every((part) => {
      if (!part || isCompositionDurationPart(part)) return true;
      if (product?.g === 'stud' && /a4/i.test(part)) return true;
      return captured.has(getCompositionPartKey(part));
    });
    if (allCaptured) return false;
    if (isCompositionDurationPart(line) || isCompositionConditionPart(line)) return false;
    return line.length >= 16;
  });
  return uniqueCompositionParts(remaining).slice(0, 2).join('\n');
}

function isCompositionPeopleBasisPart(product, part) {
  if (!(product?.t === 'group' || product?.t === 'snap' || product?.g === 'stud' || product?.g === 'snap')) return false;
  const text = String(part || '').toLowerCase();
  return /\d+\s*인\s*기준/.test(text)
    || /base price.*\d+\s*people/.test(text)
    || /\d+\s*people.*included/.test(text)
    || /\d+\s*personen/.test(text);
}

function renderProductCompositionPanel(product) {
  if (!product || product.g === 'pass') return '';   // 여권은 나라를 고르면 그 아래에 무엇을 받는지 적힌다
  const kit = !isQuoteOnlyProduct(product);
  const copy = getCompositionCopy();
  const composition = getProductComposition(product);
  const detailIncluded = composition.included.filter((part) => !isCompositionPeopleBasisPart(product, part));
  const detailNotes = composition.notes.filter((part) => !isCompositionPeopleBasisPart(product, part));
  if (!detailIncluded.length && !detailNotes.length) return '';
  const printGradeNote = getCompositionPrintGradeNote(product, copy);
  const printGradeNoteHtml = printGradeNote
    ? `<div class="package-composition-note">${printGradeNote}</div>`
    : '';
  return `
    <section class="package-composition-panel">
      <div class="package-composition-title">${escapeHtml(copy.title)}</div>
      ${kit || detailIncluded.length ? `
        <div class="package-composition-section">
          ${kit ? renderKit(product) : `<ul class="package-composition-list">${detailIncluded.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`}
          ${printGradeNoteHtml}
        </div>
      ` : printGradeNoteHtml}
      ${detailNotes.length ? `
        <div class="package-composition-section muted">
          <div class="package-composition-label">${escapeHtml(copy.notes)}</div>
          <ul class="package-composition-list">
            ${detailNotes.map((item) => `<li>${escapeHtml(state.lang === 'de' ? item.replace(/(\d) ?€/g, '$1\u00a0€') : item)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}
    </section>
  `;
}

function getProductPriceLabel(product) {
  if (!product) return '';
  if (product.id === 'amtp') {
    if (state.lang === 'en') return 'Weekdays €350, Sat €400';
    if (state.lang === 'de') return 'Mo bis Fr 350 €, Sa 400 €';
    return '평일 €350, 토요일 €400';
  }
  return isQuoteOnlyProduct(product) ? getQuotePriceLabel() : priceText(product.p);
}

function getSelectedEventCategoryMeta() {
  return EVENT_PRODUCT_CATEGORIES.find((item) => item.key === state.eventCategory) || null;
}

function getSelectedEventCategoryLabel() {
  const meta = getSelectedEventCategoryMeta();
  return meta ? getLocalizedText(meta.title) : '';
}

function getEventProductCardMeta(product) {
  if (!product) return {};
  const base = EVENT_PRODUCT_CARD_META[product.id] || {};
  const override = EVENT_PRODUCT_CATEGORY_OVERRIDES[state.eventCategory]?.[product.id] || {};
  return { ...base, ...override };
}

function getDisplayProductTitle(product) {
  if (product?.g === 'biz' && state.eventCategory) {
    const eventTitle = getLocalizedText(getEventProductCardMeta(product).title, '');
    if (eventTitle) return eventTitle;
  }
  return getProductLabel(product);
}

function businessModeUsesVideo(mode) {
  return mode === 'video' || mode === 'hybrid';
}

function getBusinessSelection() {
  const mode = state.businessMode || 'photo';
  const hours = Number(state.businessHours || 2);
  const edit = state.businessVideoEdit || 'raw';
  const modeLabel = BUSINESS_MODE_META.find((item) => item.key === mode)?.label[state.lang]
    || BUSINESS_MODE_META.find((item) => item.key === mode)?.label.ko
    || mode;
  const editLabel = businessModeUsesVideo(mode)
    ? (BUSINESS_VIDEO_EDIT_META.find((item) => item.key === edit)?.label[state.lang]
      || BUSINESS_VIDEO_EDIT_META.find((item) => item.key === edit)?.label.ko
      || edit)
    : '';
  const label = businessModeUsesVideo(mode)
    ? `${modeLabel} · ${hours}${state.lang === 'en' ? 'h' : state.lang === 'de' ? ' Std.' : '시간'} · ${editLabel}`
    : `${modeLabel} · ${hours}${state.lang === 'en' ? 'h' : state.lang === 'de' ? ' Std.' : '시간'}`;
  return { mode, hours, edit, price: 0, label, duration: hours * 60 };
}

function isGenericBusinessProduct(product) {
  return !!product && product.g === 'biz' && product.id === 'biz';
}

function isQuoteOnlyProduct(product) {
  return !!product && (product.t === 'custom' || Number(product.p || 0) <= 0);
}

function getSaturdaySurcharge(product) {
  if (!product) return 0;
  return { amtp: 50, dolp: 50, ob: 20, op: 30, oprm: 40, opv: 30, opb: 30, oprmv: 40, oprmb: 40, mz: 30, hd: 50, cp: 10 }[product.id] || 0;
}

function isSaturdayDate(dateStr) {
  return !!dateStr && new Date(`${dateStr}T12:00:00`).getDay() === 6;
}

function getWeekendSurcharge(product, dateStr) {
  return isSaturdayDate(dateStr) ? getSaturdaySurcharge(product) : 0;
}

function getQuotePriceLabel() {
  if (state.lang === 'en') return 'Custom quote';
  if (state.lang === 'de') return 'Angebot nach Beratung';
  return '상담 후 견적';
}

function getGeneralPanelHelpCopy(product) {
  if (product?.g === 'biz' || state.selectedGroup === 'biz') {
    if (state.lang === 'en') return 'Event details and optional requests update the consultation summary.';
    if (state.lang === 'de') return 'Eventdetails und Zusatzwünsche aktualisieren die Beratungsübersicht.';
    return '행사 정보와 추가 요청을 선택하면 상담 요약이 갱신됩니다.';
  }
  return getCopy().generalCopy;
}

function getProductDescription(product) {
  if (!product) return '';
  const text = (state.lang === 'en' ? product.descEn : state.lang === 'de' ? product.descDe : '') || product.descKo || product.descEn || '';
  // 2027-01-01 부터 받는 예약은 추가 보정 1장 €15 — 시트 설명에는 2026년 값(€10)이 적혀 있다(서버 getRetouchInfo_ 와 같은 날짜)
  return new Date().getFullYear() >= 2027 ? text.replace(/(추가 보정|Add-on retouch|Extra retouched photos) €10(?!\d)/g, '$1 €15').replace(/(Weitere bearbeitete Bilder je) 10€/g, '$1 15€') : text;
}

function getShootDuration() {
  if (state.quote?.duration) return Number(state.quote.duration) || 0;
  if (!state.selectedProduct) return 0;
  return Number(state.selectedProduct.d || 0);
}

function getCalendarDuration() {
  if (state.quote?.totalDuration) return Number(state.quote.totalDuration) || 0;
  if (!state.selectedProduct) return 0;
  return Number(state.selectedProduct.d || 0) + Number(state.selectedProduct.prep || 0);
}

function getPrepDuration() {
  if (state.quote?.prep !== undefined) return Number(state.quote.prep) || 0;
  if (!state.selectedProduct) return 0;
  return Number(state.selectedProduct.prep || 0);
}

function getEstimatedPrice() {
  if (state.quote?.totalPrice !== undefined) return Number(state.quote.totalPrice) || 0;
  if (!state.selectedProduct) return 0;
  if (isGenericBusinessProduct(state.selectedProduct)) return getBusinessSelection().price;
  return Number(state.selectedProduct.p || 0);
}

function getPeopleCount() {
  if (!state.selectedProduct) return 1;
  if (state.selectedProduct.g === 'biz') return 1;
  return state.selectedProduct.g === 'pass'
    ? getPassportPeopleCount()
    : getSelectedPeopleValue(els.generalPeople, els.generalPeopleCustom, getDefaultPeopleForProduct(state.selectedProduct));
}

function getDefaultPeopleForProduct(product) {
  if (!product) return 1;
  if (isBabyLineProduct(product)) return BABY_LINE_BASE_PEOPLE[product.id] || 1;
  if (product.g === 'stud' || product.g === 'snap') return 2;
  return 1;
}

function getPeopleOptionLabel(count, product) {
  const copy = getCopy();
  if (product?.t === 'snap' && count === 1 && !isSnapCity(product)) {
    return state.lang === 'en'
      ? '1 person (-€30)'
      : state.lang === 'de'
        ? '1 Person (−30 €)'
        : '1명(-€30)';
  }
  const baseLabel = state.lang === 'en'
    ? `${count}${count > 1 ? ' people' : copy.peopleUnit}`
    : state.lang === 'de'
      ? `${count} ${count > 1 ? 'Personen' : 'Person'}`
      : `${count}${copy.peopleUnit}`;
  if (!product) return baseLabel;
  const surcharge = getExtraPeopleFee(product, count);
  if (surcharge > 0) return `${baseLabel} (+${priceText(surcharge)})`;
  return baseLabel;
}

function getPassAddonPeopleLabel(count) {
  const extraDur = { 1: 15, 2: 20, 3: 30, 4: 40 }[count] || 40;
  const baseLabel = state.lang === 'en'
    ? `${count}${count > 1 ? ' people' : ' person'}`
    : state.lang === 'de'
      ? `${count} ${count > 1 ? 'Personen' : 'Person'}`
      : `${count}명`;
  const minUnit = state.lang === 'en' ? ' min' : state.lang === 'de' ? ' Min.' : '분';
  return `${baseLabel} (+${extraDur}${minUnit})`;
}

function renderPeopleOptions() {
  const product = state.selectedProduct;
  const generalDefault = String(getDefaultPeopleForProduct(product));
  const currentGeneralCount = getSelectedPeopleValue(els.generalPeople, els.generalPeopleCustom, Number(generalDefault));
  const addonValue = String(els.passAddonPeople?.value || '1');

  if (els.generalPeople) {
    const isSiblingSession = isKidsSession(product);   // 형제·자매 세션은 아이 2~3명
    els.generalPeople.innerHTML = (isSiblingSession ? [2, 3] : [1, 2, 3, 4, 5])
      .map((count) => `<option value="${count}">${escapeHtml(getPeopleOptionLabel(count, product))}</option>`)
      .concat(isSiblingSession ? [] : `<option value="custom">${state.lang === 'en' ? '6+ people (enter manually)' : state.lang === 'de' ? 'Ab 6 Personen direkt eingeben' : '6명 이상 직접입력'}</option>`)
      .join('');
    /* 고객이 직접입력 칸에 타이핑하는 도중에는 값·표시를 건드리지 않는다 —
       매 키입력의 재렌더가 '1'을 치는 순간 6으로 되돌려 12명 입력이 불가능했다(2026-08-31 전수 리뷰).
       클램프는 change(블러) 시점에만. */
    if (document.activeElement === els.generalPeopleCustom) {
      els.generalPeople.value = 'custom';
      els.generalPeopleCustom.classList.remove('hidden-field');
    } else if (currentGeneralCount > 5) {
      els.generalPeople.value = 'custom';
      if (els.generalPeopleCustom) {
        els.generalPeopleCustom.value = String(currentGeneralCount);
        els.generalPeopleCustom.classList.remove('hidden-field');
      }
    } else {
      els.generalPeople.value = String(isSiblingSession ? Math.min(3, Math.max(2, currentGeneralCount)) : currentGeneralCount);
      els.generalPeopleCustom?.classList.add('hidden-field');
    }
  }
  syncPassportPersonCountries();
  if (els.passAddonPeople) {
    els.passAddonPeople.innerHTML = [1, 2, 3, 4]
      .map((count) => `<option value="${count}">${escapeHtml(getPassAddonPeopleLabel(count))}</option>`)
      .join('');
    els.passAddonPeople.value = addonValue;
  }
}

function renderBusinessOptions() {
  if (!els.bizMode || !els.bizHours || !els.bizEdit || !els.bizAddonGrid || !els.bizAddonHelp) return;
  const showConfig = isGenericBusinessProduct(state.selectedProduct);
  if (!showConfig) {
    els.bizConfigField?.classList.add('hidden-field');
    els.bizEditField?.classList.add('hidden-field');
    els.bizAddonGrid.innerHTML = '';
    els.bizAddonHelp.textContent = '';
    return;
  }
  els.bizConfigField?.classList.remove('hidden-field');
  els.bizMode.innerHTML = BUSINESS_MODE_META
    .map((item) => `<option value="${item.key}">${escapeHtml(item.label[state.lang] || item.label.ko)}</option>`)
    .join('');
  els.bizHours.innerHTML = BUSINESS_HOURS_META
    .map((hours) => {
      const label = state.lang === 'en'
        ? `${hours} hours`
        : state.lang === 'de'
          ? `${hours} Stunden`
          : `${hours}시간`;
      return `<option value="${hours}">${escapeHtml(label)}</option>`;
    })
    .join('');
  els.bizEdit.innerHTML = BUSINESS_VIDEO_EDIT_META
    .map((item) => `<option value="${item.key}">${escapeHtml(item.label[state.lang] || item.label.ko)}</option>`)
    .join('');
  els.bizMode.value = state.businessMode;
  els.bizHours.value = state.businessHours;
  els.bizEdit.value = state.businessVideoEdit;
  els.bizEditField?.classList.toggle('hidden-field', !businessModeUsesVideo(state.businessMode));
  els.bizAddonHelp.textContent = getCopy().bizAddonHelp;
  els.bizAddonGrid.innerHTML = BUSINESS_ADDON_META.map((item) => {
    const selected = state.businessAddonKeys.includes(item.key) ? ' selected' : '';
    return `<button type="button" class="chip-btn toggle-chip${selected}" data-biz-addon="${item.key}">${escapeHtml(item.label[state.lang] || item.label.ko)}</button>`;
  }).join('');
  els.bizAddonGrid.querySelectorAll('[data-biz-addon]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.bizAddon;
      const index = state.businessAddonKeys.indexOf(key);
      if (index >= 0) state.businessAddonKeys.splice(index, 1);
      else state.businessAddonKeys.push(key);
      renderBusinessOptions();
      renderReview();
      refreshStepLocks();
    });
  });
}

function getPeoplePricingNote(product, people) {
  if (!product) return '';
  const groupDiscountNote = (hasBabyLineProducts() && people >= 5)
    ? (state.lang === 'en' ? ' 5+ people: 10% off the extra person fee.' : state.lang === 'de' ? ' Ab 5 Personen: 10 % Rabatt auf den Personenaufpreis.' : ' 5인 이상이라 인원 추가비 10% 할인이 적용됐어요.')
    : '';
  if (isBabyLineProduct(product)) {
    const base = BABY_LINE_BASE_PEOPLE[product.id] || 1;
    const extra = getExtraPeopleFee(product, people);
    if (extra > 0) {
      return (state.lang === 'en'
        ? `${people} people selected: +€${formatEuroAmount(extra)} extra person fee applied.`
        : state.lang === 'de'
          ? `${people} Personen gewählt: Aufpreis +${formatEuroAmount(extra)} € angewendet.`
          : `${people}명 선택: 인원 추가비 €${formatEuroAmount(extra)}가 반영되었습니다.`) + groupDiscountNote;
    }
    if (base === 1) {
      return state.lang === 'en'
        ? 'Base price is for the baby alone. Parents or siblings joining: +€30 per person (retouching a family photo: +€15 per photo at selection). With the family, the Basic package is usually better value.'
        : state.lang === 'de'
          ? 'Der Grundpreis gilt nur fürs Baby. Eltern oder Geschwister dazu: +30 € pro Person (Retusche eines Familienfotos: +15 € pro Foto bei der Auswahl). Mit Familie ist das Basic-Paket meist günstiger.'
          : '기본가는 아기 혼자 기준이에요. 부모님·형제가 함께 찍으면 1인당 €30 (가족컷 보정은 셀렉 때 1장당 €15). 가족과 함께라면 베이직이 더 유리해요.';
    }
    return state.lang === 'en'
      ? `Base price includes ${base} people (baby + 2). Each additional person (siblings, grandparents): +€30.`
      : state.lang === 'de'
        ? `Der Grundpreis gilt für ${base} Personen (Baby + 2). Jede weitere Person (Geschwister, Großeltern): +30 €.`
        : `기본가는 ${base}인 기준(아기 + 보호자 2)이에요. 형제·조부모 등 1인 추가마다 €30.`;
  }
  if (product.t === 'group') {
    if (people <= 2) {
      return state.lang === 'en'
        ? 'Base price includes up to 2 people. From the 3rd person: +€30 each.'
        : state.lang === 'de'
          ? 'Der Grundpreis gilt für bis zu 2 Personen. Ab der 3. Person: +30 € pro Person.'
          : '기본가는 2인 기준입니다. 3인부터 1인당 €30가 추가됩니다.';
    }
    const extra = formatEuroAmount(getExtraPeopleFee(product, people));
    return (state.lang === 'en'
      ? `${people} people selected: +€${extra} extra person fee applied.`
      : state.lang === 'de'
        ? `${people} Personen gewählt: Aufpreis +${extra} € angewendet.`
        : `${people}명 선택: 인원 추가비 €${extra}가 반영되었습니다.`) + groupDiscountNote;
  }
  if (product.t === 'snap') {
    if (isSnapCity(product) && people <= 2) return look().place.people;
    if (people === 2) {
      return state.lang === 'en'
        ? 'Base price includes 2 people. 1 person gets -€30, 3+ people add +€30 each.'
        : state.lang === 'de'
          ? 'Der Grundpreis gilt für 2 Personen. 1 Person: −30 €, ab 3 Personen: +30 € pro Person.'
          : '기본가는 2인 기준입니다. 1인은 -€30, 3인부터 1인당 €30가 추가됩니다.';
    }
    if (people === 1) {
      return state.lang === 'en'
        ? 'Solo outdoor booking discount -€30 applied.'
        : state.lang === 'de'
          ? 'Outdoor-Einzelbuchung: Rabatt −30 € angewendet.'
          : '야외스냅 1인 할인 -€30이 적용되었습니다.';
    }
    const extra = formatEuroAmount(getExtraPeopleFee(product, people));
    return (state.lang === 'en'
      ? `${people} people selected: +€${extra} extra person fee applied.`
      : state.lang === 'de'
        ? `${people} Personen gewählt: Aufpreis +${extra} € angewendet.`
        : `${people}명 선택: 인원 추가비 €${extra}가 반영되었습니다.`) + groupDiscountNote;
  }
  if (product.g === 'pass') {
    return state.lang === 'en'
      ? `Price shown is for ${people} ${people > 1 ? 'people' : 'person'}.`
      : state.lang === 'de'
        ? `Der Preis gilt für ${people} ${people > 1 ? 'Personen' : 'Person'}.`
        : `${people}명 기준 금액입니다.`;
  }
  return '';
}

function scrollSlotPanelIntoView() {
  if (window.innerWidth > 960) return;
  const panel = document.querySelector('.slot-panel');
  if (!panel) return;
  const offset = 12;
  const top = Math.max(0, panel.getBoundingClientRect().top + window.scrollY - offset);
  window.scrollTo({ top, behavior: 'smooth' });
}

function getProductPolicyNote(product) {
  if (!product) return '';
  const de = state.lang === 'de', en = state.lang === 'en';
  if (product.id === 'pb') return en ? 'Profile Basic is free for seniors on weekdays (Tuesday to Friday).' : de ? 'Profil Basic ist für Senioren von Dienstag bis Freitag kostenlos.' : '프로필 Basic은 시니어에게 평일(화~금) 무료입니다.';
  const saturday = product.id === 'pp';
  if (!saturday && product.id !== 'pbus') return '';
  return en ? `Seniors pay €50 less on weekdays${saturday ? ' and €30 less on Saturdays' : ''}. The discount appears once you choose a date.`
    : de ? `Senioren zahlen werktags 50 €${saturday ? ' und samstags 30 €' : ''} weniger. Den Rabatt sehen Sie, sobald Sie ein Datum wählen.`
      : `시니어는 평일 €50${saturday ? ', 토요일 €30' : ''} 할인됩니다. 날짜를 고르시면 바로 반영됩니다.`;
}

function getProductGuideList(product) {
  if (!product) return [];
  if (product.g === 'pass') {
    return state.lang === 'en'
      ? ['Bring your passport or ID information to avoid mismatches.', 'Please check the exact visa photo requirements before visiting.', 'Extra countries are added to the price automatically.']
      : state.lang === 'de'
        ? ['Bitte bringen Sie Ihre Pass- oder Ausweisdaten korrekt mit.', 'Prüfen Sie vorab die genauen Visumfoto-Anforderungen des Ziellandes.', 'Weitere Länder rechnen wir automatisch dazu.']
        : ['여권/신분증 정보가 정확한지 미리 확인해 주세요.', '비자 사진은 국가별 규격을 방문 전 다시 확인해 주세요.', '추가하신 나라는 금액에 자동으로 더해집니다.'];
  }
  if (product.g === 'prof') {
    return state.lang === 'en'
      ? ['Please prepare one or two outfits that match the selected background and mood.', 'Simple accessories work best for profile sessions.', 'If you add passport photos, the session takes a little longer.']
      : state.lang === 'de'
        ? ['Bitte bereiten Sie ein bis zwei Outfits passend zum Hintergrund und zur Stimmung vor.', 'Schlichte Accessoires funktionieren bei Profilshootings am besten.', 'Mit zusätzlichen Passfotos dauert der Termin etwas länger.']
        : ['선택한 배경과 분위기에 맞는 의상 1~2벌을 준비해 주세요.', '프로필 촬영은 심플한 액세서리가 가장 잘 어울립니다.', '여권사진도 같이 찍으시면 시간이 조금 더 걸립니다.'];
  }
  if (product.g === 'stud') {
    return state.lang === 'en'
      ? ['Please come a few minutes early if there are several of you.']
      : state.lang === 'de'
        ? ['Bitte kommen Sie ein paar Minuten früher, wenn Sie zu mehreren sind.']
        : ['여러 분이 함께 찍으시면 몇 분 일찍 와 주세요.'];
  }
  if (isSnapCity(product)) return look().place.know[product.id];
  if (product.g === 'snap' || product.g === 'wed') {
    return state.lang === 'en'
      ? ['Tell us where you would like to shoot and we will plan the time around that place.', 'If the weather is bad, we will suggest an alternative.']
      : state.lang === 'de'
        ? ['Nennen Sie uns Ihren Wunschort, dann planen wir den Termin passend dazu.', 'Bei schlechtem Wetter schlagen wir Ihnen eine Alternative vor.']
        : ['원하시는 장소를 적어 주시면 그 장소에 맞춰 일정을 잡습니다.', '날씨가 좋지 않으면 다른 날짜나 장소를 제안해 드립니다.'];
  }
  if (product.g === 'biz') {
    return state.lang === 'en'
      ? [
          'Please briefly tell us what you are celebrating, how the event will run, and which photos matter most to you.',
          'SNS, rush delivery, and branding requests are reviewed after booking.'
        ]
      : state.lang === 'de'
        ? [
            'Schreiben Sie uns bitte kurz, was gefeiert wird, wie der Ablauf aussieht und welche Bilder Ihnen wichtig sind.',
            'SNS, Express-Lieferung und Branding-Wünsche werden nach der Buchung einzeln geprüft.'
          ]
        : [
            '어떤 행사인지, 순서가 어떻게 되는지, 꼭 필요한 사진이 무엇인지 짧게 적어 주세요.',
            'SNS, 긴급 납품, 자막/로고/BGM 요청은 예약 접수 후 개별 검토됩니다.'
          ];
  }
  return [];
}

function getVisitGuideList(product) {
  if (!product) return [];
  if (product.g === 'pass' || product.g === 'prof' || product.g === 'stud') {
    return state.lang === 'en'
      ? ['Studio mean, Holzweg-Passage 3, 61440 Oberursel', 'The studio is on the 1st floor (one flight up) under the ALIN / Das Boots sign.', 'There is no dedicated parking lot, so nearby street parking or Parkhaus options are recommended.']
      : state.lang === 'de'
        ? ['Studio mean, Holzweg-Passage 3, 61440 Oberursel', 'Das Studio befindet sich im 1. Stock unter dem Schild ALIN / Das Boots.', 'Es gibt keinen eigenen Parkplatz. Straßenrand oder nahe Parkhäuser werden empfohlen.']
        : ['Studio mean, Holzweg-Passage 3, 61440 Oberursel', '도착하시면 ALIN / Das Boots 간판 밑 문으로 들어오셔서 2층으로 올라오시면 됩니다.', '전용 주차장은 없으며 주변 길가 또는 파크하우스 이용을 추천드립니다.'];
  }
  return state.lang === 'en'
    ? ['The final meeting location is confirmed after review and via email.', 'Please keep your phone number available in case we need to coordinate quickly.']
    : state.lang === 'de'
      ? ['Der endgültige Treffpunkt wird nach Prüfung per E-Mail bestätigt.', 'Bitte halten Sie Ihre Telefonnummer für eine kurzfristige Abstimmung bereit.']
      : ['최종 만남 장소는 예약 검토 후 메일로 다시 안내드립니다.', '빠른 조율이 필요할 수 있으니 연락 가능한 번호를 정확히 남겨 주세요.'];
}

function isEventPeriodActive() {
  const settings = state.init?.settings || {};
  if (!settings.eventRate || !settings.eventStart || !settings.eventEnd) return false;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
  return todayStr >= String(settings.eventStart) && todayStr <= String(settings.eventEnd);
}

function getEventPeriodLabel() {
  const settings = state.init?.settings || {};
  const rate = Number(settings.eventRate || 0);
  if (!rate || !isEventPeriodActive()) return '';
  return state.lang === 'en'
    ? `Event ${rate}% Off`
    : state.lang === 'de'
      ? `Aktion ${rate}% Rabatt`
      : `이벤트 ${rate}% 할인`;
}

/* addon:false — 여권 추가촬영 줄을 뺀다(예약 내용 확인의 '적용 할인' 칸용. 추가촬영은 할인이 아니다). */
function getAppliedDiscountLines({ addon = true } = {}) {
  const item = state.selectedProduct;
  if (!item || !state.quote) return [];
  const lines = [];
  if (state.quote.eventDiscount > 0) {
    lines.push(state.lang === 'en'
      ? `Event discount -€${state.quote.eventDiscount} applied.`
      : state.lang === 'de'
        ? `Aktionsrabatt -${state.quote.eventDiscount}€ angewendet.`
        : `이벤트 할인 -€${state.quote.eventDiscount}가 적용되었습니다.`);
  }
  if (state.quote.familyDiscount > 0) {
    const rate = Number(state.init?.settings?.passFamilyDiscount || 10) || 10;
    lines.push(state.lang === 'en'
      ? `Family group discount ${rate}% for ${PASS_FAMILY_DISCOUNT_MIN_PEOPLE}+ people (-€${formatEuroAmount(state.quote.familyDiscount)}) applied.`
      : state.lang === 'de'
        ? `Familienrabatt ${rate}% ab ${PASS_FAMILY_DISCOUNT_MIN_PEOPLE} Personen (-${formatEuroAmount(state.quote.familyDiscount)}€) angewendet.`
        : `가족 단체 할인 ${rate}% (${PASS_FAMILY_DISCOUNT_MIN_PEOPLE}인 이상, -€${formatEuroAmount(state.quote.familyDiscount)})가 적용되었습니다.`);
  }
  if (state.quote.returnDiscount > 0) {
    const rate = Number(state.init?.settings?.returnDiscount || 10) || 10;
    lines.push(state.lang === 'en'
      ? `Same-day reshoot discount ${rate}% (-€${formatEuroAmount(state.quote.returnDiscount)}) applied.`
      : state.lang === 'de'
        ? `Rabatt für erneute Aufnahme ${rate}% (-${formatEuroAmount(state.quote.returnDiscount)}€) angewendet.`
        : `당일 재촬영 할인 ${rate}% (-€${formatEuroAmount(state.quote.returnDiscount)})가 적용되었습니다.`);
  }
  if (item.g === 'prof') {
    if (state.ageGroup === 'kids') {
      lines.push(state.lang === 'en'
        ? 'Kids discount -€10 applied.'
        : state.lang === 'de'
          ? 'Kinderrabatt −10 € angewendet.'
          : '키즈 할인 -€10이 적용되었습니다.');
    }
    if (state.ageGroup === 'senior' && state.selectedDate) {
      const d = new Date(`${state.selectedDate}T12:00:00`);
      const day = d.getDay();
      const isWd = day >= 2 && day <= 5;
      const isSat = day === 6;
      if (item.id === 'pb' && isWd && state.quote.totalPrice === 0) {
        lines.push(state.lang === 'en'
          ? 'Senior weekday free benefit applied.'
          : state.lang === 'de'
            ? 'Senioren-Vorteil werktags kostenlos angewendet.'
            : '시니어 평일 무료 혜택이 적용되었습니다.');
      }
      if ((item.id === 'pbus' || item.id === 'pp') && isWd) {
        lines.push(state.lang === 'en'
          ? 'Senior weekday discount -€50 applied.'
          : state.lang === 'de'
            ? 'Seniorenrabatt werktags −50 € angewendet.'
            : '시니어 평일 할인 -€50이 적용되었습니다.');
      }
      if (item.id === 'pp' && isSat) {
        lines.push(state.lang === 'en'
          ? 'Senior Saturday discount -€30 applied.'
          : state.lang === 'de'
            ? 'Seniorenrabatt Samstag −30 € angewendet.'
            : '시니어 토요일 할인 -€30이 적용되었습니다.');
      }
    }
  }
  if (item.t === 'snap' && getPeopleCount() === 1 && !isSnapCity(item)) {
    lines.push(state.lang === 'en'
      ? 'Solo outdoor discount -€30 applied.'
      : state.lang === 'de'
        ? 'Solo-Outdoor-Rabatt −30 € angewendet.'
        : '야외 1인 촬영 할인 -€30이 적용되었습니다.');
  }
  if (state.quote.earlyBirdDiscount > 0) {
    lines.push(state.lang === 'en'
      ? `Early booking discount ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% (-€${formatEuroAmount(state.quote.earlyBirdDiscount)}) applied.`
      : state.lang === 'de'
        ? `Frühbucher-Rabatt ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% (-${formatEuroAmount(state.quote.earlyBirdDiscount)}€) angewendet.`
        : `얼리 예약 할인 ${WEDDING_EARLY_BOOKING_DISCOUNT_RATE}% (-€${formatEuroAmount(state.quote.earlyBirdDiscount)})가 적용되었습니다.`);
  }
  if (item.g === 'wed' && state.quote.marketingDiscount > 0) {
    lines.push(state.lang === 'en'
      ? `Marketing consent discount ${WEDDING_MARKETING_DISCOUNT_RATE}% (-€${formatEuroAmount(state.quote.marketingDiscount)}) applied.`
      : state.lang === 'de'
        ? `Marketing-Einwilligungsrabatt ${WEDDING_MARKETING_DISCOUNT_RATE}% (-${formatEuroAmount(state.quote.marketingDiscount)}€) angewendet.`
        : `마케팅 동의 할인 ${WEDDING_MARKETING_DISCOUNT_RATE}% (-€${formatEuroAmount(state.quote.marketingDiscount)})가 적용되었습니다.`);
  }
  if (addon && (item.g === 'prof' || item.g === 'stud') && els.passAddonToggle?.checked) {
    const price = getPassAddonPrice();
    lines.push(state.lang === 'en'
      ? `Passport add-on applied (+€${price}).`
      : state.lang === 'de'
        ? `Passfoto-Zusatz wurde angewendet (+${price} €).`
        : `여권 추가촬영이 적용되었습니다 (+€${price}).`);
  }
  return lines;
}

/* 여권 추가촬영 금액 — 서버 견적은 합계에만 넣고 이 값은 돌려주지 않는다. 없으면 화면 계산값을 쓴다(같은 식·같은 상품표). */
function getPassAddonPrice() {
  return state.quote?.passAddonPrice || getPreviewQuote()?.passAddonPrice || 0;
}

/* 여권 추가촬영 체크는 #bookingForm 밖에 있어 form.reset() 이 풀지 못한다 — 종류·상품을 바꾸면 다른 옵션처럼 비운다.
   안 비우면 다음에 고른 프로필·스튜디오 상품에 €30가 붙은 채 시작했다. */
function resetPassAddon() {
  if (els.passAddonToggle) els.passAddonToggle.checked = false;
  if (els.passAddonPeople) els.passAddonPeople.value = '1';
}

function getAppliedDiscountNote() {
  return getAppliedDiscountLines().join(' ');
}

function getWeddingBenefitBoxHtml() {
  if (state.selectedProduct?.g !== 'wed') return '';
  const copy = getWeddingCopy();
  const earlyActive = Number(state.quote?.earlyBirdDiscount || 0) > 0;
  const marketingActive = Number(state.quote?.marketingDiscount || 0) > 0;
  const totalDiscount = Number(state.quote?.earlyBirdDiscount || 0) + Number(state.quote?.marketingDiscount || 0);
  const appliedLine = totalDiscount > 0
    ? `<div class="wedding-benefit-applied">${escapeHtml(copy.appliedLabel)} <strong>−${priceText(totalDiscount)}</strong></div>`
    : '';
  const earlyStatus = !state.selectedDate
    ? copy.earlyPendingNoDate
    : earlyActive
      ? copy.earlyActive
      : copy.earlyPendingDate;
  const marketingStatus = marketingActive ? copy.marketingActive : copy.marketingPending;
  const refundRanges = Array.isArray(copy.refundRanges) && copy.refundRanges.length
    ? `<ul class="wedding-refund-list">${copy.refundRanges.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';
  return `
    <section class="wedding-benefit-box">
      <div class="wedding-benefit-eyebrow">${escapeHtml(copy.benefitEyebrow)}</div>
      <div class="wedding-benefit-title">${escapeHtml(copy.benefitTitle)}</div>
      <div class="wedding-benefit-body">${escapeHtml(copy.benefitBody)}</div>
      ${appliedLine}
      <div class="wedding-benefit-grid">
        <article class="wedding-benefit-card${earlyActive ? ' active' : ''}">
          <div class="wedding-benefit-card-title">${escapeHtml(copy.earlyTitle)}</div>
          <div class="wedding-benefit-card-body">${escapeHtml(copy.earlyBody)}</div>
          <div class="wedding-benefit-status${earlyActive ? ' active' : ''}">${escapeHtml(earlyStatus)}</div>
        </article>
        <article class="wedding-benefit-card${marketingActive ? ' active' : ''}">
          <div class="wedding-benefit-card-title">${escapeHtml(copy.marketingTitle)}</div>
          <div class="wedding-benefit-card-body">${escapeHtml(copy.marketingBody)}</div>
          <div class="wedding-benefit-status${marketingActive ? ' active' : ''}">${escapeHtml(marketingStatus)}</div>
        </article>
      </div>
      <div class="wedding-refund-box">
        <div class="wedding-refund-title">${escapeHtml(copy.refundTitle)}</div>
        <div class="wedding-refund-copy">${escapeHtml(copy.refundBody)}</div>
        ${refundRanges}
        <div class="wedding-refund-sub">${escapeHtml(copy.refundSub)}</div>
      </div>
    </section>
  `;
}

function getSecondaryPriceNote() {
  const item = state.selectedProduct;
  if (!item) return '';
  const sat = getSaturdaySurcharge(item);
  if (sat && !state.selectedDate) {
    if (state.lang === 'en') return `Weekday base price. Saturday adds +€${sat}.`;
    if (state.lang === 'de') return `Basispreis für Wochentage. Samstag +${sat}€.`;
    return `평일 기준 금액입니다. 토요일 선택 시 +${sat}€가 적용됩니다.`;
  }
  if (state.quote?.weekendSurcharge || getWeekendSurcharge(item, state.selectedDate)) {
    const amount = state.quote?.weekendSurcharge || getWeekendSurcharge(item, state.selectedDate);
    if (state.lang === 'en') return `Saturday surcharge +€${amount} applied.`;
    if (state.lang === 'de') return `Samstagszuschlag +${amount}€ angewendet.`;
    return `토요일 요금 +${amount}€가 적용되었습니다.`;
  }
  const discountNote = getAppliedDiscountLines();
  const peopleNote = getPeoplePricingNote(item, getPeopleCount());
  if (!discountNote.length) return peopleNote;
  if (!peopleNote) return '';
  if (item.t === 'snap' && getPeopleCount() === 1) return '';
  return peopleNote;
}

function renderProducts(products) {
  renderTileGuide();
  els.productGrid.className = state.selectedGroup === 'biz' ? 'product-grid event-product-grid' : 'product-grid';
  let safeProducts = Array.isArray(products) ? products : [];
  if (!safeProducts.length && state.selectedGroup) {
    const fallbackProducts = getVisibleProductsForSelectedGroup();
    if (fallbackProducts.length) safeProducts = fallbackProducts;
  }
  if (state.selectedGroup === 'biz') {
    renderEventProducts(safeProducts);
    return;
  }
  if (state.selectedGroup === 'snap' && hasSnapPlaces()) {
    renderSnapStep();
    return;
  }
  els.productGrid.classList.toggle('only-one', safeProducts.length === 1 && !!state.selectedProduct);   // 고를 것이 하나뿐이면 목록 대신 바로 내용
  const cards = safeProducts.map((product) => renderPackageRow(product, getProductLabel(product), [getEventPeriodLabel(), nextPriceNote(product)])).join('');
  els.productGrid.innerHTML = cards || `<div class="empty-state">${escapeHtml(getCopy().selectCategoryEmpty)}</div>`;
  els.productGrid.querySelectorAll('.product-card').forEach((button) => {
    button.addEventListener('click', () => selectProduct(button.dataset.id));
  });
}

/* 야외 스냅은 장소부터 고른다(사장님 2026-12-31). 도시는 구성이 하나라 고르는 대로 정해지고,
   프랑크푸르트와 집은 이어서 구성을 고른다. 영상 상품은 목록에 따로 늘어놓지 않고 아래 '사진과 영상' 칸에서 바꾼다. */
function renderSnapStep() {
  const L = look(), P = L.place, products = getVisibleProductsForSelectedGroup(), find = (id) => products.find((item) => item.id === id);
  const base = products.filter((item) => !isSnapCity(item) && !SNAP_VIDEO[item.id]), city = find(state.snapPlace);
  const chosen = SNAP_PLACES.includes(state.snapPlace) && (!SNAP_CITY_SLOT[state.snapPlace] || (city && state.selectedProduct === city));
  if (!chosen) {
    const from = L.from(formatEuroAmount(Math.min(...base.map((item) => Number(item.p)))), true);
    els.productGrid.innerHTML = SNAP_PLACES.filter((key) => !SNAP_CITY_SLOT[key] || find(key)).map((key) => {
      const item = SNAP_CITY_SLOT[key] && find(key), kit = item && getKit(item);
      return `
        <button type="button" class="product-card" data-place="${key}">
          <span class="pc-name">${escapeHtml(P.name[key])}</span><span class="pc-price">${escapeHtml(item ? priceText(item.p) : from)}</span>
          <span class="pc-facts">${escapeHtml(P.line[key])}</span>
          ${item ? `<span class="pc-facts">${escapeHtml([kit.time, L.ret(kit.count), P.incl].join(', '))}</span>` : ''}
        </button>`;
    }).join('');
    els.productGrid.querySelectorAll('[data-place]').forEach((button) => button.addEventListener('click', () => pickSnapPlace(button.dataset.place)));
    return;
  }
  els.productGrid.innerHTML = `
    <p class="place-line"><span>${escapeHtml(city ? `${priceText(city.p)}, ${P.incl}` : P.name[state.snapPlace])}</span> <button type="button" class="text-btn">${escapeHtml(P.change)}</button></p>
    ${city ? '' : base.map((item) => renderPackageRow(item, getProductLabel(item), [getEventPeriodLabel()])).join('')}`;
  els.productGrid.querySelector('.place-line button').addEventListener('click', () => pickSnapPlace(''));
  els.productGrid.querySelectorAll('.product-card').forEach((button) => {
    button.addEventListener('click', () => { if (snapBaseId(state.selectedProduct?.id) !== button.dataset.id) selectProduct(button.dataset.id); });   // 영상으로 바꿔 둔 구성을 다시 눌러도 그대로 둔다
  });
}

function pickSnapPlace(place) {
  if (els.locationInput) els.locationInput.value = '';   // 적어 둔 동네 이름이 집 주소 칸에 남지 않게
  lastGroupTapAt = performance.now();
  selectGroup('snap', { tapped: false, place });
  scrollToStepTop();
}

/* 사진 · 사진 대신 영상 · 함께 — 같은 구성의 다른 상품이다(op · opv · opb). 영상이면 세로와 가로를 꼭 고른다. */
let formatHtml = '';
function renderFormatBox() {
  const box = document.getElementById('formatBox'), product = state.selectedProduct, F = look().format, base = snapBaseId(product?.id);
  const kinds = !box || product?.g !== 'snap' || !hasSnapPlaces() ? [] : [['photo', base], ['only', `${base}v`], ['both', `${base}b`]].map(([kind, id]) => [kind, getInitProducts().find((item) => item.id === id)]).filter(([, item]) => item);
  const chip = (attr, on, [name, text], price, icon = '') => `<button type="button" class="survey-chip event-type${on ? ' selected' : ''}" ${attr} aria-pressed="${on}">${icon}<b>${escapeHtml(name)}${price ? ` <i>${escapeHtml(price)}</i>` : ''}</b><span>${escapeHtml(text)}</span></button>`;
  const html = kinds.length < 2 ? '' : `
    <div class="form-block" role="group" aria-labelledby="formatLabel"><span class="block-label" id="formatLabel">${escapeHtml(F.h)}</span><div class="event-types" id="formatGrid">${kinds.map(([kind, item]) => {
      const more = Number(item.p) - Number(kinds[0][1].p);
      return chip(`data-format="${item.id}"`, item === product, kind === 'photo' ? [F.photo, getKitLine(item)] : F[kind], more > 0 ? `+${priceText(more)}` : '');
    }).join('')}</div></div>
    ${SNAP_VIDEO[product.id] ? `<div class="form-block" id="wayField" role="group" aria-labelledby="wayLabel"><span class="block-label" id="wayLabel">${escapeHtml(F.way)}</span><div class="event-types two" id="wayGrid">${['portrait', 'landscape'].map((way) => chip(`data-way="${way}"`, state.videoFormat === way, F[way], '', `<em class="frame ${way}" aria-hidden="true"></em>`)).join('')}</div></div>` : ''}`;
  if (!box || html === formatHtml) return;   // 견적이 올 때마다 다시 그리면 누른 자리의 초점이 사라진다
  const at = box.contains(document.activeElement) ? document.activeElement : null, again = at && (at.dataset.way ? `[data-way="${at.dataset.way}"]` : `[data-format="${at.dataset.format}"]`);
  formatHtml = html;
  box.innerHTML = html;
  box.classList.toggle('hidden-field', !html);
  if (again) box.querySelector(again)?.focus({ preventScroll: true });
  box.querySelectorAll('[data-format]').forEach((button) => button.addEventListener('click', () => switchSnapFormat(button.dataset.format)));
  box.querySelectorAll('[data-way]').forEach((button) => button.addEventListener('click', () => { state.videoFormat = button.dataset.way; renderFormatBox(); renderReview(); renderProductDetail(); refreshStepLocks(); }));
}
/* 인원·장소·분위기는 그대로 두고 상품만 갈아탄다. 시간이 길어지면 handleQuoteInputChange 가 날짜를 비운다. */
async function switchSnapFormat(id) {
  const product = getInitProducts().find((item) => item.id === id);
  if (!product || product === state.selectedProduct) return;
  state.selectedProduct = product;
  state.optionKeys = state.optionKeys.filter((key) => isOptionSold(key, product));
  if (!SNAP_VIDEO[id]) state.videoFormat = '';
  renderProducts(getVisibleProductsForSelectedGroup());
  await handleQuoteInputChange();
}

function renderEventProducts(products) {
  // B2B 트랙: 상품 카드 대신 상담 연결 카드 (슬롯 예약 없음)
  if (state.bizTrack === 'b2b') {
    renderB2bConsultCards();
    return;
  }
  if (els.generalCopy) els.generalCopy.textContent = getGeneralPanelHelpCopy({ g: 'biz' });
  const productById = new Map((products || []).map((product) => [product.id, product]));
  const trackCategories = EVENT_PRODUCT_CATEGORIES.filter((category) => !state.bizTrack || category.track === state.bizTrack);
  const selectorHtml = `
    <div class="event-types">
      ${trackCategories.map((category) => `
        <button type="button" class="survey-chip event-type${category.key === state.eventCategory ? ' selected' : ''}" data-event="${escapeHtml(category.key)}" aria-pressed="${category.key === state.eventCategory}">
          <b>${escapeHtml(getLocalizedText(category.title))}</b><span>${escapeHtml(getLocalizedText(category.sub))}</span>
        </button>`).join('')}
    </div>
  `;
  if (!state.eventCategory) {
    els.productGrid.innerHTML = selectorHtml;
    wireEventCategorySelect();
    return;
  }

  const sections = EVENT_PRODUCT_SECTIONS.filter((section) => section.category === state.eventCategory).map((section) => {
    const cards = section.ids.map((id) => productById.get(id)).filter(Boolean).map((product) => {
      const cardMeta = getEventProductCardMeta(product);
      return renderPackageRow(product, getLocalizedText(cardMeta.title, getProductLabel(product)), isQuoteOnlyProduct(product) ? [getLocalizedText(cardMeta.summary, '')] : []);
    }).join('');
    if (!cards) return '';
    return `
      <section class="event-product-section">
        <div class="event-product-section-head">
          <div>
            <div class="event-product-section-title">${escapeHtml(getLocalizedText(section.title))}</div>
            <p>${escapeHtml(getLocalizedText(section.sub))}</p>
          </div>
        </div>
        <div class="event-product-list">${cards}</div>
      </section>
    `;
  }).join('');

  els.productGrid.innerHTML = `${selectorHtml}${sections || `<div class="empty-state">${escapeHtml(getCopy().selectCategoryEmpty)}</div>`}`;
  wireEventCategorySelect();
  els.productGrid.querySelectorAll('.product-card').forEach((button) => {
    button.addEventListener('click', () => selectProduct(button.dataset.id));
  });
}

// B2B 상담 연결 카드 — 상품/슬롯 예약 없이 상담 설문으로 딥링크 (type 프리셀렉트)
const B2B_CONSULT_CARDS = [
  {
    key: 'corporate-event',
    type: 'event',
    title: { ko: '기업 행사', en: 'Corporate event', de: 'Firmenevent' },
    summary: {
      ko: '세미나, 컨퍼런스, 브랜드 행사, 사내 행사를 사진·영상으로 기록합니다.',
      en: 'Photo and video coverage for seminars, conferences, brand and company events.',
      de: 'Foto- und Videobegleitung für Seminare, Konferenzen, Brand- und Firmenevents.'
    }
  },
  {
    key: 'onsite',
    type: 'corporate',
    title: { ko: '기업 출장 촬영', en: 'On-site business shoot', de: 'Business Vor-Ort-Shooting' },
    summary: {
      ko: '임직원 프로필, 팀 단체사진, 사무실과 매장, 제품, 인터뷰 영상을 회사로 찾아가 찍습니다.',
      en: 'Staff portraits, team photos, office and store spaces, products, interview videos. We come to you.',
      de: 'Mitarbeiterporträts, Teamfotos, Büro- und Ladenräume, Produkte, Interviewvideos. Wir kommen zu Ihnen.'
    }
  },
  {
    key: 'general-event',
    type: 'event',
    title: { ko: '공연 · 전시 · 일반 행사', en: 'Performance, exhibition & events', de: 'Auftritte, Ausstellungen & Events' },
    summary: {
      ko: '공연, 전시, 커뮤니티·개인 이벤트의 현장을 촬영합니다.',
      en: 'Coverage for performances, exhibitions, community and private events.',
      de: 'Begleitung von Auftritten, Ausstellungen, Community- und Privatevents.'
    }
  }
];

function renderB2bConsultCards() {
  const heading = state.lang === 'en'
    ? 'Tell us about your project. We reply with a custom quote within 1–2 business days.'
    : state.lang === 'de'
      ? 'Erzählen Sie uns von Ihrem Projekt. Sie erhalten innerhalb von 1–2 Werktagen ein individuelles Angebot.'
      : '어떤 촬영이 필요한지 알려주시면, 1–2 영업일 내에 맞춤 견적을 보내드립니다.';
  const ctaLabel = state.lang === 'en' ? 'Request a quote' : state.lang === 'de' ? 'Angebot anfordern' : '견적 요청하기';
  const priceNote = state.lang === 'en' ? 'Custom quote' : state.lang === 'de' ? 'Individuelles Angebot' : '상담 후 맞춤 견적';
  const cards = B2B_CONSULT_CARDS.map((card) => {
    const url = `/consultation/?lang=${encodeURIComponent(state.lang)}&type=${encodeURIComponent(card.type)}&from=b2b&topic=${encodeURIComponent(card.key)}`;
    return `
      <a class="product-card b2b-consult-card" href="${escapeHtml(url)}">
        <span class="pc-name">${escapeHtml(getLocalizedText(card.title))}</span><span class="pc-price">${escapeHtml(priceNote)}</span>
        <span class="pc-facts">${escapeHtml(getLocalizedText(card.summary))}</span>
        <span class="pc-go">${escapeHtml(ctaLabel)}</span>
      </a>
    `;
  }).join('');
  els.productGrid.innerHTML = `
    <p class="b2b-lead">${escapeHtml(heading)}</p>
    <div class="event-product-list b2b-consult-list">${cards}</div>
  `;
}

function wireEventCategorySelect() {
  els.productGrid.querySelectorAll('[data-event]').forEach((button) => {
    button.addEventListener('click', () => { if (button.dataset.event !== state.eventCategory) changeEventCategory(button.dataset.event); });
  });
}

function changeEventCategory(categoryKey) {
  state.eventCategory = categoryKey;
  state.selectedProduct = null;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  state.quote = null;
  state.earliestSlotInfo = null;
  state.businessMode = 'photo';
  state.businessHours = '2';
  state.businessVideoEdit = 'raw';
  state.businessAddonKeys = [];
  if (els.businessInput) els.businessInput.value = '';
  renderProducts((state.init?.products || []).filter((item) => item.g === 'biz'));
  renderGeneralPanel();
  renderProductDetail();
  renderEarliestSlotBox();
  renderReview();
  clearCalendarSelection();
  refreshStepLocks();
}

function getCalendarWarmupTasks() {
  const products = (state.init?.products || []).filter(Boolean);
  const combos = new Map();
  products.forEach((product) => {
    if (!product?.g) return;
    const totalDur = Number(product.d || 0) + Number(product.prep || 0);
    const key = `${slotGroupOf(product)}_${totalDur}`;
    if (!combos.has(key)) combos.set(key, { itemGroup: slotGroupOf(product), totalDur });
  });
  const base = new Date();
  const tasks = [];
  for (let offset = 0; offset < 4; offset += 1) {
    const d = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    combos.forEach((combo) => {
      tasks.push({
        year: d.getFullYear(),
        month: d.getMonth(),
        itemGroup: combo.itemGroup,
        totalDur: combo.totalDur
      });
    });
  }
  return tasks;
}

async function warmCalendarRange(tasks) {
  for (const task of tasks) {
    const key = `${task.year}_${task.month}_${task.itemGroup}_${task.totalDur}`;
    if (state.calendarCache.has(key) || state.calendarWarmupInFlight.has(key)) continue;
    state.calendarWarmupInFlight.add(key);
    try {
      await fetchAndStoreCalendarBatch(task.year, task.month, task.totalDur, task.itemGroup);
    } catch (error) {
      console.error(error);
    } finally {
      state.calendarWarmupInFlight.delete(key);
    }
  }
}

function startCalendarWarmup() {
  window.setTimeout(() => {
    const now = new Date();
    const warmGroups = [
      { g: 'stud', d: 60 },
      { g: 'prof', d: 45 },
      { g: 'pass', d: 30 }
    ];
    for (const { g, d } of warmGroups) {
      const key = `${now.getFullYear()}_${now.getMonth()}_${g}_${d}`;
      if (state.calendarCache.has(key) || state.calendarWarmupInFlight.has(key)) continue;
      state.calendarWarmupInFlight.add(key);
      fetchAndStoreCalendarBatch(now.getFullYear(), now.getMonth(), d, g)
        .catch(() => {})
        .finally(() => state.calendarWarmupInFlight.delete(key));
    }
  }, 1500);
}

async function warmSelectedProductCalendar(product, durationOverride) {
  if (!product) return;
  const totalDur = Number(durationOverride || Number(product.d || 0) + Number(product.prep || 0));
  const base = new Date();
  const currentMonth = new Date(base.getFullYear(), base.getMonth(), 1);
  const currentKey = `${currentMonth.getFullYear()}_${currentMonth.getMonth()}_${slotGroupOf(product)}_${totalDur}`;
  if (!state.calendarCache.has(currentKey) && !state.calendarWarmupInFlight.has(currentKey)) {
    state.calendarWarmupInFlight.add(currentKey);
    try {
      await fetchAndStoreCalendarBatch(currentMonth.getFullYear(), currentMonth.getMonth(), totalDur, slotGroupOf(product));
    } catch (error) {
      console.error(error);
    } finally {
      state.calendarWarmupInFlight.delete(currentKey);
    }
  }

  const tasks = [];
  for (let offset = 1; offset <= 2; offset += 1) {
    const d = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    tasks.push({
      year: d.getFullYear(),
      month: d.getMonth(),
      itemGroup: slotGroupOf(product),
      totalDur
    });
  }
  window.setTimeout(() => {
    warmCalendarRange(tasks);
  }, 40);
}

// 현재 달은 가용성 변동에 민감해 짧게, 미래 달은 서버 캐시(30분)와 정렬해 길게 유지
const MONTH_CACHE_TTL_CURRENT_MS = 4 * 60 * 1000;
const MONTH_CACHE_TTL_FUTURE_MS = 20 * 60 * 1000;
/* 예약 지평선의 마지막 달 — 정본은 서버 PUBLIC_API_CONFIG.MAX_BOOKING_DATE_STR(/api/init settings.maxBookingDate).
   폴백은 init 도착 전·구형 캐시용일 뿐이고, 서버가 지평선 너머 달을 전부 마감으로 돌려주므로 틀려도 예약은 안 새어 나간다. */
function getMaxBookingMonth() {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(state.init?.settings?.maxBookingDate || '2027-06-30'))
    || ['', '2027', '06'];
  return { year: Number(m[1]), month: Number(m[2]) - 1 };
}

function getMonthCacheTtlMs(year, month) {
  const now = new Date();
  return (year === now.getFullYear() && month === now.getMonth())
    ? MONTH_CACHE_TTL_CURRENT_MS
    : MONTH_CACHE_TTL_FUTURE_MS;
}

function getMonthStorageKey(year, month, itemGroup, duration) {
  return `booking:month:v2:${year}_${month}_${itemGroup}_${duration}`;
}

function readMonthStorage(year, month, itemGroup, duration) {
  try {
    const raw = window.localStorage.getItem(getMonthStorageKey(year, month, itemGroup, duration));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.savedAt || !parsed.data) return null;
    if (Date.now() - Number(parsed.savedAt) > getMonthCacheTtlMs(year, month)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeMonthStorage(year, month, itemGroup, duration, data) {
  try {
    window.localStorage.setItem(
      getMonthStorageKey(year, month, itemGroup, duration),
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

/* 타일을 두 번 연달아 누르면(더블탭·더블클릭) 두 번째 탭이 방금 열린 2단계에 떨어진다 — 화면이 바뀌면서 손가락
   밑에 상품 카드·여권 국가 칩·이전 버튼·링크가 들어와, 고객이 고르지 않은 상품·국가가 골라지거나 1단계로 되돌아갔다.
   타일을 누른 뒤 잠깐(GROUP_TAP_GUARD_MS) 동안의 탭은 버린다. 코드가 낸 클릭(isTrusted=false)은 그대로 둔다. */
const GROUP_TAP_GUARD_MS = 700;
let lastGroupTapAt = -Infinity;
document.addEventListener('click', (event) => {
  if (!event.isTrusted || performance.now() - lastGroupTapAt >= GROUP_TAP_GUARD_MS) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

/* tapped: 고객이 타일(또는 2단계 안의 타일 바로가기 버튼)을 누른 경우 — 새 단계의 맨 위를 보여 주고, 뒤따르는 탭을 버린다.
   예전엔 화면이 1단계에서 내려가 있던 자리 그대로 2단계가 열려, 목록 아래쪽 타일(야외스냅 등)은 상품이 하나도 안 보이고
   회색 버튼만 보였다. 주소의 ?g= 로 들어온 첫 화면(applyDeepLinkGroup)은 고객이 누른 게 아니라서 둘 다 하지 않는다. */
function selectGroup(groupKey, { tapped = true, place = '' } = {}) {
  if (tapped) lastGroupTapAt = performance.now();
  if (tapped && state.selectedGroup && state.tileKey === groupKey) { goToStep(2); return; }   // 되돌아와 같은 촬영을 다시 누르면 고른 내용을 그대로 둔다
  clearSubmitResult();
  // famevt/b2b는 UI 타일 — 실제 그룹은 biz. bizTrack으로 트랙만 구분 (백엔드 시맨틱 불변)
  const tileMeta = GROUP_META[groupKey] || {};
  const realGroupKey = tileMeta.realGroup || groupKey;
  state.bizTrack = tileMeta.realGroup === 'biz' ? groupKey : '';
  state.tileKey = groupKey;
  state.siblingCount = 0;
  state.snapPlace = place;
  state.videoFormat = '';
  const groupProducts = tileMeta.productFilter
    ? getGroupProducts(groupKey)
    : (state.init?.products || []).filter((item) => item.g === realGroupKey);
  const only = SNAP_CITY_SLOT[place] ? place : groupProducts.length === 1 && tileMeta.realGroup !== 'biz' ? groupProducts[0].id : '';
  if (only) {
    state.selectedGroup = realGroupKey;
    state.activeStep = 2;
    selectProduct(only);   // 첫 await 전에 2단계 패널을 이미 연다 — 바로 아래 스크롤이 그 패널을 잡는다
    if (tapped) scrollToStepTop(state.activeStep);
    return;
  }
  state.selectedGroup = realGroupKey;
  state.activeStep = 2;
  state.selectedProduct = null;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  state.quote = null;
  state.earliestSlotInfo = null;
  state.selectedCountries = [];
  state.passportConfigs = [];
  state.passportPersonCountries = [];
  state.optionKeys = [];
  state.surveyKeys = [];
  state.ageGroup = 'adult';
  state.babyType = 'infant';
  state.bgColors = [];
  state.businessMode = 'photo';
  state.businessHours = '2';
  state.businessVideoEdit = 'raw';
  state.businessAddonKeys = [];
  state.eventCategory = '';
  clearChoices();
  resetPassAddon();
  els.generalPeople.value = '1';
  els.generalPeopleCustom?.classList.add('hidden-field');
  els.generalPeopleCustom && (els.generalPeopleCustom.value = '');
  renderPeopleOptions();
  els.submitBtn.disabled = true;
  renderGroups();
  renderProducts(groupProducts);
  renderPassportPanel();
  renderSurveyChips();
  renderAgeChips();
  renderBabyTypeChips();
  renderBgChips();
  renderGeneralPanel();
  renderProductDetail();
  renderEarliestSlotBox();
  renderReview();
  clearCalendarSelection();
  refreshStepLocks();
  syncConsentVisibility();
  setBanner(getIdleBannerText(), 'success');
  if (tapped) scrollToStepTop(state.activeStep);
}

async function selectProduct(productId) {
  clearSubmitResult();
  state.activeStep = 2;
  state.selectedProduct = (state.init?.products || []).find((item) => item.id === productId) || null;
  state.selectedGroup = state.selectedProduct?.g || state.selectedGroup;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  state.quote = null;
  state.earliestSlotInfo = null;
  state.optionKeys = [];
  if (state.selectedProduct?.g !== 'pass') {
    state.selectedCountries = [];
    state.passportConfigs = [];
    state.passportPersonCountries = [];
  } else {
    state.passportConfigs = [createDefaultPassportConfig(['KR'])];
    syncPassportPersonCountries();
  }
  state.videoFormat = '';
  state.surveyKeys = [];
  state.ageGroup = 'adult';
  state.babyType = 'infant';
  state.siblingCount = 0;
  if (isBabyTile()) {   // 백일·돌 타일 — 연령은 영유아로 고정, 백일/돌은 고객이 고른다
    state.ageGroup = 'baby';
    state.babyType = '';
  }
  if (isBabyLineProduct()) {   // 2027 백일·돌 라인 — '백일/돌' 분위기를 켠 채 시작(상차림·아기 이름·재촬영 동의가 이 키로 돈다), 백일/돌은 고객이 고른다
    state.surveyKeys = ['baby'];
    state.babyType = '';
  }
  state.bgColors = [];
  state.businessMode = 'photo';
  state.businessHours = '2';
  state.businessVideoEdit = 'raw';
  state.businessAddonKeys = [];
  if (state.selectedProduct?.g !== 'biz') state.eventCategory = '';
  clearChoices();
  renderReturnNotice();   // 당일 재방문 할인은 상품마다 다르다
  resetPassAddon();
  els.generalPeople.value = String(getDefaultPeopleForProduct(state.selectedProduct));
  els.generalPeopleCustom?.classList.add('hidden-field');
  els.generalPeopleCustom && (els.generalPeopleCustom.value = '');
  renderPeopleOptions();
  els.submitBtn.disabled = true;
  renderGroups();
  renderProducts(getVisibleProductsForSelectedGroup());
  renderPassportPanel();
  renderSurveyChips();
  renderAgeChips();
  renderBabyTypeChips();
  renderBgChips();
  renderGeneralPanel();
  refreshStepLocks();
  syncConsentVisibility();
  /* 아래 두 줄은 고른 상품에만 달려 있다 — 견적 응답 뒤에 쓰면, 그 사이 '다음'을 누른 고객에게 달력 위 안내가
     '상품을 먼저 선택하세요'(또는 이전 상품 이름)로 남고, 3단계 배너를 1단계 문구가 덮었다. */
  if (state.selectedProduct) {
    els.calendarHint.textContent = calendarHintText();
    setBanner(getIdleBannerText(), 'success');
  }
  await refreshQuote();
  updateEarliestSlotBox().catch((error) => console.error(error));
  warmSelectedProductCalendar(state.selectedProduct, getCalendarDuration());
  refreshStepLocks();
}

function renderPassportPanel() {
  const isPass = state.selectedProduct?.g === 'pass';
  els.passportPanel.classList.toggle('hidden', !isPass);
  if (isPass) {
    syncPassportPersonCountries();
    renderPassportCountries();
  }
}

function renderGeneralPanel() {
  const product = state.selectedProduct;
  const showGeneral = !!product && product.g !== 'pass';
  renderFormatBox();
  els.generalPanel.classList.toggle('hidden', !showGeneral);
  if (!showGeneral) {
    els.optionGrid.innerHTML = '';
    els.optionField?.classList.add('hidden-field');
    syncConditionalFields();
    return;
  }
  if (els.generalCopy) els.generalCopy.textContent = getGeneralPanelHelpCopy(product);
  const showPeople = !(product.g === 'prof' || product.g === 'wed' || product.g === 'biz');
  els.peopleField.classList.toggle('hidden', !showPeople);
  const showPassAddon = product.g === 'prof' || product.g === 'stud';
  els.passAddonField.classList.toggle('hidden-field', !showPassAddon);
  els.passAddonPeopleField.classList.toggle('hidden-field', !(showPassAddon && els.passAddonToggle?.checked));
  if (els.passAddonPriceTag) {
    els.passAddonPriceTag.textContent = showPassAddon && els.passAddonToggle?.checked
      ? `+${priceText(getPassAddonPrice())}`
      : '';
  }
  renderAgeChips();
  renderBabyTypeChips();
  renderBgChips();
  renderBusinessOptions();
  const optionMarkup = Object.entries(OPTION_META)
    .filter(([key]) => isOptionSold(key, product))
    .map(([key, meta]) => {
      const label = optionLabelFor(key, product);
      const selected = state.optionKeys.includes(key) ? ' selected' : '';
      const [, name, fee] = label.match(/^(.*?)\s*\((\+.*)\)$/) || ['', label, ''];
      return `<button type="button" class="chip-btn toggle-chip${selected}" data-option="${key}" aria-pressed="${!!selected}"><span>${escapeHtml(name)}${meta.note ? `<small>${escapeHtml(getLocalizedText(meta.note))}</small>` : ''}</span><b>${escapeHtml(fee)}</b></button>`;
    }).join('');
  const hasOptions = !!optionMarkup;
  els.optionField?.classList.toggle('hidden-field', !hasOptions);
  els.optionGrid.innerHTML = optionMarkup;
  renderPeopleOptions();
  els.optionGrid.querySelectorAll('[data-option]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.option;
      const index = state.optionKeys.indexOf(key);
      if (index >= 0) state.optionKeys.splice(index, 1);
      else state.optionKeys.push(key);
      handleQuoteInputChange();
      refreshStepLocks();
    });
  });
  syncConditionalFields();
  syncConsentVisibility();
}

function listAvailableDatesForMonthData(data, year, month) {
  const safeData = data && typeof data === 'object' ? data : {};
  const unavail = new Set(Array.isArray(safeData.unavail) ? safeData.unavail : []);
  const closed = new Set(Array.isArray(safeData.closed) ? safeData.closed : []);
  const today = new Date();
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()); // 예약 기준 시간대 — 로컬 날짜로 재면 한국 방문자에게 베를린 당일이 잠긴다
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const result = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    if (dateKey < todayKey) continue;
    if (closed.has(dateKey) || unavail.has(dateKey)) continue;
    result.push(dateKey);
  }
  return result;
}

function renderEarliestSlotBox() {
  const box = els.quickSlotBox, info = state.earliestSlotInfo;
  if (!box) return;
  const known = !!(state.selectedProduct && info?.dateKey && info?.time);
  box.classList.toggle('hidden-field', !known);
  box.innerHTML = known ? `<span>${escapeHtml(getCopy().earliestSlotTitle)}</span> <b>${escapeHtml(formatDateTimeLabel(info.dateKey, info.time))}</b>` : '';
}

async function getCalendarMonthData(year, month, duration, itemGroup) {
  const cacheKey = `${year}_${month}_${itemGroup}_${duration}`;
  let batch = state.calendarCache.get(cacheKey);
  if (!batch) {
    batch = readMonthStorage(year, month, itemGroup, duration);
    if (batch) state.calendarCache.set(cacheKey, batch);
  }
  if (batch) return batch;
  const fetched = await fetchAndStoreCalendarBatch(year, month, duration, itemGroup);
  return state.calendarCache.get(cacheKey) || fetched || null;
}

async function findEarliestAvailableSlot(product, duration) {
  if (!product) return null;
  const months = [{ year: state.calendarYear, month: state.calendarMonth }];
  const maxMonth = getMaxBookingMonth();
  for (let ahead = 1; ahead <= (isSnapCity(product) ? 4 : 1); ahead += 1) {   // 하이델베르크는 시작 자리가 하루 한두 개라 첫 빈 날이 몇 달 뒤일 수 있다
    const next = new Date(state.calendarYear, state.calendarMonth + ahead, 1);
    if (next.getFullYear() < maxMonth.year || (next.getFullYear() === maxMonth.year && next.getMonth() <= maxMonth.month)) months.push({ year: next.getFullYear(), month: next.getMonth() });
  }
  for (const ref of months) {
    prefetchSlotsMonth(ref.year, ref.month, product, duration);   // 후보 날짜 조회가 이 월 단위 응답에 올라탄다
    const batch = await getCalendarMonthData(ref.year, ref.month, duration, slotGroupOf(product));
    const candidateDates = listAvailableDatesForMonthData(batch, ref.year, ref.month).slice(0, 6);
    for (const dateKey of candidateDates) {
      let slots;
      try { slots = await prefetchSlotsForDate(dateKey, product, duration); }   // 캐시·진행 중 요청 재사용 — 클릭과 겹쳐도 1회
      catch (error) { console.error(error); slots = []; }
      if (Array.isArray(slots) && slots.length) {
        const first = typeof slots[0] === 'string' ? slots[0] : slots[0]?.time;
        if (first) return { dateKey, time: first };
      }
    }
  }
  return null;
}

async function updateEarliestSlotBox() {
  if (!state.selectedProduct || !els.quickSlotBox) {
    state.earliestSlotInfo = null;
    renderEarliestSlotBox();
    return;
  }
  const token = ++state.earliestSlotToken;
  state.earliestSlotInfo = { loading: true };
  renderEarliestSlotBox();
  let nextInfo = null;
  try { nextInfo = await findEarliestAvailableSlot(state.selectedProduct, getCalendarDuration()); }
  catch (e) { console.error(e); nextInfo = null; } // 실패 시 '로딩 중'에 영영 머무르지 않는다
  if (token !== state.earliestSlotToken) return;
  state.earliestSlotInfo = nextInfo || null;
  renderEarliestSlotBox();
  // 날짜 화면이 이미 열려 있으면 그 달로 옮긴다 — 첫 빈 날보다 앞선 달에는 고를 날이 없다. 손님이 더 뒤의 달을 보고 있으면 그대로 둔다
  const [year, month] = (nextInfo?.dateKey || '').split('-').map(Number);
  if (state.activeStep !== 3 || state.selectedDate || !month || year * 12 + month - 1 <= state.calendarYear * 12 + state.calendarMonth) return;
  state.calendarYear = year;
  state.calendarMonth = month - 1;
  await loadCalendar();
}

/* 기타 국가 입력칸을 여권 패널(스텝2) 안으로 옮긴다 — 원래 스텝4 폼 안에 있어
   'OTHER 선택 → 스텝2에서 잠김 ↔ 입력칸은 스텝4' 상호 데드락으로 예약이 영구히 막혔다(2026-08-31).
   input에 form="bookingForm"이 있어 폼 밖으로 나가도 FormData/elements에 그대로 잡힌다. */
function placeOtherCountryField(group) {
  if (!els.otherCountryField) return;
  const passportHint = document.getElementById('passportHint');
  if (group === 'pass' && passportHint) {
    if (passportHint.nextElementSibling !== els.otherCountryField) passportHint.insertAdjacentElement('afterend', els.otherCountryField);
  } else if (els.babyNameField && els.babyNameField.nextElementSibling !== els.otherCountryField) {
    els.babyNameField.insertAdjacentElement('afterend', els.otherCountryField);
  }
}

function syncConditionalFields() {
  renderBabyStudioUpsell();
  const group = state.selectedProduct?.g || '';
  const needsBabyType = needsBabyTypeChoice(state.selectedProduct);
  const needsBabyName = needsBabyNameForBooking(state.selectedProduct);
  const needsPayerName = Number(state.quote?.depositAmount || getPreviewQuote()?.depositAmount || 0) > 0;
  const needsBusinessInvoice = !!els.form?.elements?.businessInvoiceNeeded?.checked;
  syncPassportPersonCountries();
  els.addressField?.classList.toggle('hidden-field', needsBusinessInvoice);
  els.businessInvoiceFields?.classList.toggle('hidden-field', !needsBusinessInvoice);
  const showOtherCountry = group === 'pass' && state.selectedCountries.includes('OTHER');
  els.otherCountryField.classList.toggle('hidden-field', !showOtherCountry);
  // 숨길 때 값을 비운다 — OTHER 해제 후 잔존한 국가명이 장부·확인메일에 저장되던 문제(2026-08-31)
  if (!showOtherCountry && els.form?.elements?.otherCountry?.value) els.form.elements.otherCountry.value = '';
  placeOtherCountryField(group);
  els.locationField.classList.toggle('hidden-field', !(group === 'snap' || group === 'wed' || group === 'biz') || isSnapCity());
  setText('locationLabel', isHomeShoot() ? look().place.homeLabel : getCopy().locationLabel);
  els.locationInput.placeholder = isHomeShoot() ? look().place.homeEx : getCopy().locationPlaceholder;
  els.businessField.classList.toggle('hidden-field', group !== 'biz');
  els.surveyField.classList.toggle('hidden-field', !group || group === 'pass' || group === 'biz' || isColorProfile());
  els.ageField.classList.toggle('hidden-field', group !== 'prof' || isBabyTile() || isColorProfile());
  renderSiblingField();
  els.profileAgeField?.classList.toggle('hidden-field', !needsProfileAgeField());
  els.babyTypeField.classList.toggle('hidden-field', !needsBabyType);
  // 숨김 여부를 정한 뒤에 자리를 잡는다 — 분위기 필드가 아직 숨겨져 있으면 그 아래로 옮기지 않는다.
  placeBabyTypeField();
  els.babyNameField.classList.toggle('hidden-field', !needsBabyName);
  renderStudioFamilyField();
  els.payerNameField.classList.toggle('hidden-field', !needsPayerName);
  els.reshootingField.classList.toggle('hidden-field', !needsReshootingConsent(state.selectedProduct));
  els.bgField.classList.toggle('hidden-field', !(group === 'prof' || group === 'stud'));
  document.getElementById('refField').classList.toggle('hidden-field', !wantsReference());
  if (group === 'biz') renderBusinessOptions();
  syncMarketingConsentCopy();
  syncMemoPlaceholder();
}

/* 원하는 컷(인스타그램 링크)은 규격이 정해진 여권·컬러 프로필 사진만 빼고 모두에게 묻는다 */
function wantsReference() {
  return !!state.selectedProduct && state.selectedProduct.g !== 'pass' && !isColorProfile();
}

function syncMemoPlaceholder() {
  const memo = els.form?.elements?.memo;
  if (!memo) return;
  if (state.surveyKeys.includes('baby') || (state.selectedProduct?.g === 'prof' && state.ageGroup === 'baby')) {
    memo.placeholder = state.lang === 'en'
      ? "Please write the baby's name in Korean or English. Add any requests here as well."
      : state.lang === 'de'
        ? 'Bitte den Namen des Kindes auf Koreanisch oder Englisch angeben. Weitere Wünsche bitte ebenfalls hier notieren.'
        : '아기 이름을 한글 또는 영문으로 적어주세요. 기타 요청사항도 함께 작성해 주세요.';
    return;
  }
  memo.placeholder = state.lang === 'en'
    ? 'Share any requests or notes for the shoot.'
    : state.lang === 'de'
      ? 'Bitte teilen Sie uns besondere Wünsche oder Hinweise zum Shooting mit.'
      : '촬영 전에 전달할 요청사항이 있다면 적어 주세요.';
}

function getQuoteRequest() {
  const product = state.selectedProduct;
  if (!product) return null;
  syncPassportPersonCountries();
  return {
    itemId: product.id,
    people: product.g === 'pass' ? getPassportPeopleCount() : getSelectedPeopleValue(els.generalPeople, els.generalPeopleCustom, getDefaultPeopleForProduct(product)),
    optionKeys: [...state.optionKeys],
    passCountries: product.g === 'pass'
      ? [...new Set(state.passportPersonCountries.flatMap((codes) => (Array.isArray(codes) ? codes : []).filter((code) => code && code !== 'OTHER')))]
      : [],
    passPersonCountries: product.g === 'pass' ? state.passportPersonCountries.map((codes) => [...codes]) : [],
    otherCountry: product.g === 'pass' ? String(els.form.elements.otherCountry?.value || '').trim() : '',
    date: state.selectedDate || '',
    marketing: els.form.elements.marketing?.checked || false,
    isReturn: product.g !== 'pass' && product.t !== 'passport' && !!state.returnEligible,
    ageGroup: product.g === 'prof' ? state.ageGroup : 'adult',
    babyType: getActiveBabyType(product),
    siblingCount: getActiveSiblingCount(product),
    bgColors: [...state.bgColors],
    businessMode: isGenericBusinessProduct(product) ? state.businessMode : '',
    businessHours: isGenericBusinessProduct(product) ? Number(state.businessHours || 2) : '',
    businessVideoEdit: isGenericBusinessProduct(product) ? state.businessVideoEdit : '',
    businessAddonKeys: isGenericBusinessProduct(product) ? [...state.businessAddonKeys] : [],
    passAddon: (product.g === 'prof' || product.g === 'stud') && !!els.passAddonToggle?.checked,
    passAddonPeople: Number(els.passAddonPeople?.value || 1)
  };
}

/* 서버 견적은 요청 payload 의 순수 함수다(시간은 payload 에 없다). '다음'·시간 선택처럼 입력이 안 바뀐 재호출이 같은 quote 를
   1초씩 또 부르던 것(2026-09-20 실측: 한 흐름에 4회, 그중 2회는 직전과 같은 payload)을 막는다 — 같은 payload 면 진행 중·완료된
   약속을 재사용한다. 가격·이벤트 설정이 바뀔 수 있어 5분 뒤엔 다시 묻고, 실패한 약속은 버린다. 청구 정본은 제출 시 서버 재계산. */
const QUOTE_MEMO_TTL_MS = 5 * 60 * 1000;
function fetchQuoteMemo(request) {
  const key = JSON.stringify(request);
  const memo = state.quoteMemo;
  if (memo && memo.key === key && Date.now() - memo.at < QUOTE_MEMO_TTL_MS) return memo.promise;
  const promise = fetchQuote(request);
  state.quoteMemo = { key, at: Date.now(), promise };
  promise.catch(() => { if (state.quoteMemo && state.quoteMemo.promise === promise) state.quoteMemo = null; });
  return promise;
}

async function refreshQuote() {
  if (!state.selectedProduct) return;
  const token = ++state.quoteToken;
  state.quotePending = true;   // 답이 오기 전의 견적에는 '사진 받는 날'이 없다
  state.quote = getPreviewQuote();
  renderGeneralPanel();
  renderProductDetail();
  renderReview();
  try {
    const nextQuote = await fetchQuoteMemo(getQuoteRequest());
    if (token !== state.quoteToken) return;
    state.quote = nextQuote;
  } catch (error) {
    console.error(error);
  }
  state.quotePending = false;
  renderGeneralPanel();
  renderProductDetail();
  renderReview();
}

async function handleQuoteInputChange() {
  refreshStepLocks();   // 다음 버튼과 그 이유 문구는 견적 응답을 기다리지 않는다 — 여권 국가를 골라도 1~2초 '국가를 선택해 주세요'가 남았다
  const prevDuration = getCalendarDuration();
  await refreshQuote();
  const nextDuration = getCalendarDuration();
  const shouldReloadCalendar = !state.selectedDate || prevDuration !== nextDuration;
  if (shouldReloadCalendar) clearCalendarSelection();
  if (prevDuration !== nextDuration) updateEarliestSlotBox().catch((error) => console.error(error));
  if (state.selectedProduct && shouldReloadCalendar && state.activeStep >= 3) {
    els.calendarHint.textContent = calendarHintText();
    setBanner(getCopy().loadCalendar, 'loading');
    await loadCalendar();
  }
}

async function handleMarketingChange() {
  refreshStepLocks();   // 당첨 코드 예약은 이 체크가 제출 조건 — 견적 응답을 기다리지 않고 버튼을 맞춘다
  await refreshQuote();
}

function renderPassportCountries() {
  syncPassportConfigs();
  const copy = getCopy();
  els.passportCountries.innerHTML = state.passportConfigs.map((config, index) => {
    const rowLabel = state.passportConfigs.length > 1 ? fillCopy(copy.passportConfigLabel, { index: index + 1 }) : copy.passportCountryLabel;
    const selectedCodes = Array.isArray(config.countries) ? config.countries : [];
    const chips = COUNTRY_OPTIONS.map((item) => {
      const label = item.label[state.lang] || item.label.ko;
      const selected = selectedCodes.includes(item.code) ? ' selected' : '';
      return `<button type="button" class="chip-btn${selected}" data-config-index="${index}" data-country="${item.code}" aria-pressed="${!!selected}">${escapeHtml(label)}</button>`;
    }).join('');
    const removeButton = index > 0
      ? `<button type="button" class="ghost-btn" data-remove-config="${index}">${state.lang === 'en' ? 'Remove' : state.lang === 'de' ? 'Entfernen' : '구성 삭제'}</button>`
      : '';
    return `<div class="form-block passport-config-row">
      <div class="passport-config-head">
        <span class="block-label">${escapeHtml(rowLabel)}</span>
        ${removeButton}
      </div>
      <div class="chip-grid">${chips}</div>
      ${selectedCodes.length ? `<ul class="land-list">${[...new Set(selectedCodes.map((code) => look().land[code] || look().land.any))].map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}
      <label class="inline-field">
        <span>${escapeHtml(copy.passportPeopleLabel)}</span>
        <select data-passport-config-people="${index}">
          ${[1, 2, 3, 4, 5].map((count) => `<option value="${count}" ${Number(config.people || 1) === count ? 'selected' : ''}>${escapeHtml(getPeopleOptionLabel(count, { t: 'pass' }))}</option>`).join('')}
          <option value="custom" ${Number(config.people || 1) > 5 ? 'selected' : ''}>${state.lang === 'en' ? '6+ people (enter manually)' : state.lang === 'de' ? 'Ab 6 Personen direkt eingeben' : '6명 이상 직접입력'}</option>
        </select>
        <input class="${Number(config.people || 1) > 5 ? '' : 'hidden-field'}" data-passport-config-custom="${index}" type="number" min="6" step="1" value="${Number(config.people || 1) > 5 ? escapeHtml(String(config.people)) : ''}" placeholder="${state.lang === 'en' ? 'Enter people' : state.lang === 'de' ? 'Personenzahl eingeben' : '인원수 입력'}">
      </label>
    </div>`;
  }).join('');
  els.passportCountries.querySelectorAll('.chip-btn').forEach((button) => {
    button.addEventListener('click', () => setPassportCountry(Number(button.dataset.configIndex), button.dataset.country));
  });
  els.passportCountries.querySelectorAll('[data-passport-config-people]').forEach((select) => {
    select.addEventListener('change', () => {
      const index = Number(select.dataset.passportConfigPeople);
      const customInput = els.passportCountries.querySelector(`[data-passport-config-custom="${index}"]`);
      if (select.value === 'custom') {
        customInput?.classList.remove('hidden-field');
        setPassportConfigPeople(index, Math.max(6, Number(customInput?.value || 6)));
      } else {
        customInput?.classList.add('hidden-field');
        setPassportConfigPeople(index, Number(select.value || 1));
      }
    });
  });
  els.passportCountries.querySelectorAll('[data-passport-config-custom]').forEach((input) => {
    // 타이핑 중에는 재렌더 없이 상태·견적만 갱신 — 재렌더가 포커스를 죽여 6명 초과 입력이 불가능했다(2026-08-31)
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.passportConfigCustom);
      syncPassportConfigs();
      if (!state.passportConfigs[idx]) return;
      state.passportConfigs[idx].people = Math.max(1, parseInt(input.value, 10) || 6);
      syncPassportPersonCountries();
      handleQuoteInputChange().then(() => refreshStepLocks());
    });
    input.addEventListener('change', () => {
      const idx = Number(input.dataset.passportConfigCustom);
      const v = Math.max(6, Math.min(99, parseInt(input.value, 10) || 6));
      input.value = String(v);
      setPassportConfigPeople(idx, v);
    });
  });
  els.passportCountries.querySelectorAll('[data-remove-config]').forEach((button) => {
    button.addEventListener('click', () => removePassportConfig(Number(button.dataset.removeConfig)));
  });
}

function setPassportCountry(configIndex, code) {
  syncPassportConfigs();
  const selected = new Set(Array.isArray(state.passportConfigs[configIndex]?.countries) ? state.passportConfigs[configIndex].countries : []);
  if (selected.has(code)) selected.delete(code);
  else selected.add(code);
  state.passportConfigs[configIndex].countries = [...selected];
  syncPassportPersonCountries();
  renderPassportCountries();
  syncConditionalFields();
  handleQuoteInputChange().then(() => refreshStepLocks());
}

function setPassportConfigPeople(configIndex, people) {
  syncPassportConfigs();
  if (!state.passportConfigs[configIndex]) return;
  state.passportConfigs[configIndex].people = Math.max(1, Number(people || 1));
  syncPassportPersonCountries();
  renderPassportCountries();
  handleQuoteInputChange().then(() => refreshStepLocks());
}

function removePassportConfig(configIndex) {
  syncPassportConfigs();
  if (configIndex <= 0 || configIndex >= state.passportConfigs.length) return;
  state.passportConfigs.splice(configIndex, 1);
  syncPassportPersonCountries();
  renderPassportCountries();
  syncConditionalFields();
  handleQuoteInputChange().then(() => refreshStepLocks());
}

// 예약 때 인화(출력) 안내 — 사진촬영 계열(프로필/스튜디오/스냅/웨딩)만. 사이즈(cm)·추가 단가·수령방식을
// 촬영 전에 미리 보여준다. 실제 주문은 촬영 후 셀렉 단계에서. (여권/기업/견적형은 별도 흐름이라 제외)
const PRINT_INFO_GROUPS = new Set(['prof', 'stud', 'snap', 'wed']);
function renderPrintInfoSection(product) {
  if (!product || !PRINT_INFO_GROUPS.has(product.g) || isVideoOnly(product)) return '';
  const lang = state.lang;
  const t = (ko, en, de) => (lang === 'en' ? en : lang === 'de' ? de : ko);
  // print-tier-copy.js 의 고정 카피는 법률 검수를 통과한 원문이라 그대로 raw 보간한다
  // (PRINT_METHOD_POINTS.body 에는 의도된 <br> 이 들어있어 escapeHtml 하면 태그가 노출된다).
  const pick = (field) => (field && (field[lang] || field.ko)) || '';
  const tierCompare = ['signature', 'fineart'].map((grade) => {
    const tier = PRINT_TIERS[grade];
    if (!tier) return '';
    return `
        <div class="print-tier-compare-item">
          <div class="print-tier-compare-name">${printCatalogGradeLabel(grade, lang)}</div>
          <p class="print-tier-compare-line">${pick(tier.character)}</p>
          <p class="print-tier-compare-line print-tier-compare-best">${pick(tier.bestFor)}</p>
        </div>`;
  }).join('');
  // 등급별 섹션. 포토카드처럼 paperSpec 이 없는 등급은 용지 줄을 생략한다.
  const groups = groupPrintCatalogByGrade().map((group) => {
    const paperSpec = pick(PRINT_TIERS[group.grade]?.paperSpec);
    const rows = group.items.map((item) => `
            <div class="print-info-row">
              <span>${escapeHtml(printCatalogName(item, lang))} <span class="print-info-row-cm">· ${escapeHtml(item.cm)}</span></span>
              <strong>${priceText(item.additional)}</strong>
            </div>`).join('');
    return `
          <div class="print-info-group">
            <div class="print-info-group-head">
              <span class="print-info-group-name">${escapeHtml(printCatalogGradeLabel(group.grade, lang))}</span>
              ${paperSpec ? `<span class="print-info-group-paper">${paperSpec}</span>` : ''}
            </div>
            ${rows}
          </div>`;
  }).join('');
  const method = PRINT_METHOD_POINTS[lang] || PRINT_METHOD_POINTS.ko;
  const methodHtml = `
        <div class="print-method">
          <div class="print-method-title">${method.title}</div>
          ${method.points.map((point) => `
            <div class="print-method-point">
              <div class="print-method-head">${point.head}</div>
              <p class="print-method-body">${point.body}</p>
            </div>`).join('')}
        </div>`;
  return `
    <details class="print-info-box">
      <summary class="print-info-summary">${t('추가 인화 크기와 가격', 'Sizes and prices for extra prints', 'Weitere Abzüge: Größen und Preise')}</summary>
      <div class="print-info-body">
        <p class="print-info-lead">${t(
          '기본 포함 인화 외에 원하시면 아래 사이즈로 추가 인화하실 수 있어요. 사이즈·수량은 <b>촬영 후 사진 선택 단계</b>에서 정하시면 됩니다.',
          'Beyond the prints included in your package, you can order extra prints in the sizes below. You choose sizes and quantities <b>after the shoot, at the photo-selection step</b>.',
          'Zusätzlich zu den enthaltenen Abzügen können Sie weitere Abzüge in den Größen unten bestellen. Größe und Menge wählen Sie <b>nach dem Shooting im Auswahlschritt</b>.'
        )}</p>
        <div class="print-tier-compare">
          ${tierCompare}
        </div>
        <div class="print-info-table">
          ${groups}
        </div>
        <p class="print-info-foot">${t(
          '가격은 추가 인화 1장 기준이에요. 수령은 <b>스튜디오 픽업</b> 또는 <b>우편</b> 중 선택: 인화가 완료되면 안내 링크를 보내드려요.',
          'Prices are per extra print. Delivery: choose <b>studio pickup</b> or <b>post</b>: we email you a link once printing is done.',
          'Preise gelten pro zusätzlichem Abzug. Zustellung: <b>Abholung im Studio</b> oder <b>Post</b>: nach dem Druck senden wir Ihnen einen Link.'
        )}</p>
        ${methodHtml}
      </div>
    </details>`;
}

function renderProductDetail() {
  if (!state.selectedProduct) {
    els.productDetail.className = 'detail-box empty-state';
    els.productDetail.textContent = '';
    renderProductGuides();
    syncConsultationLinks();
    return;
  }
  const business = isGenericBusinessProduct(state.selectedProduct) ? getBusinessSelection() : null;
  const desc = business
    ? (state.lang === 'en'
      ? `${business.label}. Original files are included. Optional requests are reviewed after booking.`
      : state.lang === 'de'
        ? `${business.label}. Originaldateien sind inklusive. Zusatzwünsche werden nach der Buchung geprüft.`
        : `${business.label}. 원본 제공이 포함되며, 추가 요청은 예약 접수 후 검토됩니다.`)
    : getProductDescription(state.selectedProduct);
  const quoteOnly = !!state.quote?.isQuoteOnly || isQuoteOnlyProduct(state.selectedProduct);
  const quoteHeroLabel = state.lang === 'en'
    ? 'Consultation quote'
    : state.lang === 'de'
      ? 'Beratungsangebot'
      : '상담 견적';
  const quoteHeroCopy = state.lang === 'en'
    ? 'We review the event purpose, schedule, location and deliverables, then send a clear quote by email.'
    : state.lang === 'de'
      ? 'Wir prüfen Zweck, Ablauf, Ort und gewünschte Lieferung und senden danach ein klares Angebot per E-Mail.'
      : '행사 목적, 시간대, 장소, 필요한 결과물을 확인한 뒤 이메일로 맞춤 견적을 안내드립니다.';
  const discountLines = getAppliedDiscountLines();
  const discountHtml = discountLines.length
    ? `<div class="discount-note-list">${discountLines.map((line) => `<div class="discount-note-item">${escapeHtml(line)}</div>`).join('')}</div>`
    : '';
  const weddingBenefitHtml = getWeddingBenefitBoxHtml();
  const composition = getProductComposition(state.selectedProduct);
  const detailIntro = getProductDetailIntro(state.selectedProduct, desc, composition);
  const compositionHtml = renderProductCompositionPanel(state.selectedProduct);
  const eventBadge = state.quote?.eventDiscount > 0
    ? `<p class="product-badge">${state.lang === 'en'
      ? `Event price applied: -€${state.quote.eventDiscount}`
      : state.lang === 'de'
        ? `Aktionspreis berücksichtigt: -${state.quote.eventDiscount} €`
        : `이벤트 할인가가 적용되었습니다. -€${state.quote.eventDiscount}`}</p>`
    : '';
  const businessSummary = business ? `
    <section class="biz-summary-card">
      <div class="biz-summary-title">${state.lang === 'en' ? 'Current Selection' : state.lang === 'de' ? 'Aktuelle Auswahl' : '현재 선택'}</div>
      <div class="biz-summary-grid">
        <div class="biz-summary-item">
          <span>${escapeHtml(getCopy().bizModeLabel)}</span>
          <strong>${escapeHtml(BUSINESS_MODE_META.find((item) => item.key === state.businessMode)?.label[state.lang] || BUSINESS_MODE_META.find((item) => item.key === state.businessMode)?.label.ko || state.businessMode)}</strong>
        </div>
        <div class="biz-summary-item">
          <span>${escapeHtml(getCopy().bizHoursLabel)}</span>
          <strong>${escapeHtml(String(state.businessHours || 2))}${state.lang === 'en' ? 'h' : state.lang === 'de' ? ' Std.' : '시간'}</strong>
        </div>
        ${businessModeUsesVideo(state.businessMode) ? `<div class="biz-summary-item">
          <span>${escapeHtml(getCopy().bizEditLabel)}</span>
          <strong>${escapeHtml(BUSINESS_VIDEO_EDIT_META.find((item) => item.key === state.businessVideoEdit)?.label[state.lang] || BUSINESS_VIDEO_EDIT_META.find((item) => item.key === state.businessVideoEdit)?.label.ko || state.businessVideoEdit)}</strong>
        </div>` : ''}
        ${state.businessAddonKeys.length ? `<div class="biz-summary-item full">
          <span>${escapeHtml(getCopy().bizAddonLabel)}</span>
          <strong>${escapeHtml(state.businessAddonKeys.map((key) => BUSINESS_ADDON_META.find((item) => item.key === key)?.label[state.lang] || BUSINESS_ADDON_META.find((item) => item.key === key)?.label.ko || key).join(', '))}</strong>
        </div>` : ''}
      </div>
    </section>
  ` : '';
  const note = (text) => (text ? `<p class="fine">${escapeHtml(text)}</p>` : '');
  const days = isSnapCity() ? `${note(look().place.thumbs[state.selectedProduct.id])}<p class="fine">${escapeHtml(look().place.days[state.selectedProduct.id])} <a data-consultation-link href="${escapeHtml(getConsultationUrl())}">${escapeHtml(look().askGo)}</a></p>` : '';
  els.productDetail.className = 'detail-box';
  els.productDetail.innerHTML = `
    ${quoteOnly && detailIntro ? `<p class="product-detail-intro">${escapeHtml(detailIntro)}</p>` : ''}
    ${businessSummary}
    ${compositionHtml}
    ${days}
    ${getPartnerHintHtml(state.selectedProduct)}
    ${eventBadge}
    ${quoteOnly ? `
      <div class="quote-box">
        <h3>${quoteHeroLabel}</h3>
        <p>${quoteHeroCopy}</p>
        <p>${escapeHtml(getCopy().quoteConsultationCopy)} <a data-consultation-link href="${escapeHtml(getConsultationUrl())}">${escapeHtml(getCopy().quoteConsultationButton)}</a></p>
      </div>
    ` : `${discountHtml}${state.ageGroup === 'senior' ? note(getProductPolicyNote(state.selectedProduct)) : ''}${!state.selectedDate && /토요일|Saturday|Samstag/.test(compositionHtml) ? '' : note(getSecondaryPriceNote())}`}
    ${weddingBenefitHtml}
  `;
  renderProductGuides();
}

async function loadCalendar() {
  if (!state.selectedProduct) return;
  const token = ++state.calendarRequestToken;
  const duration = getCalendarDuration();
  const cacheKey = `${state.calendarYear}_${state.calendarMonth}_${slotGroupOf(state.selectedProduct)}_${duration}`;
  prefetchSlotsMonth(state.calendarYear, state.calendarMonth, state.selectedProduct, duration);   // 보이는 달의 슬롯을 달력과 병렬로
  let batch = state.calendarCache.get(cacheKey);
  if (!batch) {
    batch = readMonthStorage(state.calendarYear, state.calendarMonth, slotGroupOf(state.selectedProduct), duration);
    if (batch) state.calendarCache.set(cacheKey, batch);
  }
  showMonth(els.monthLabel, formatMonthLabel(state.calendarYear, state.calendarMonth, state.lang));
  setCalendarBusy(true);
  if (!batch) {
    els.calendarGrid.classList.remove('empty-state');
    els.calendarGrid.innerHTML = renderCalendarSkeleton();
    try {
      const monthBatch = await fetchAndStoreCalendarBatch(state.calendarYear, state.calendarMonth, duration, slotGroupOf(state.selectedProduct));
      if (token !== state.calendarRequestToken) return;
      batch = state.calendarCache.get(cacheKey) || monthBatch;
    } catch (error) {
      if (token !== state.calendarRequestToken) return;
      console.error(error);
      setBanner(`${getCopy().calendarFail}: ${errText(error)}`, 'error');
      els.calendarGrid.innerHTML = `<div class="empty-state">${escapeHtml(getCopy().calendarLoadError)} ${escapeHtml(errText(error))}</div>`;
      setCalendarBusy(false);
      return;
    }
  }
  if (token !== state.calendarRequestToken) return;
  renderCalendar(batch);
  setCalendarBusy(false);
  updateMonthNavAvailability();
  const nearestDate = getNearestAvailableDate(batch);
  if (!nearestDate && !state.selectedDate) {
    // 이 달엔 예약 가능한 날짜가 하나도 없음 — '가능 날짜를 고르라'는 기본 안내는 오히려
    // 없는 날짜를 찾아 헤매게 만든다. 명확히 '다른 달을 보라'고 안내한다.
    setBanner(getCopy().calendarMonthEmpty, 'info');
    els.calendarHint.textContent = getCopy().calendarMonthEmptyHint;
  } else {
    setBanner(getCopy().calendarLoaded, 'success');
    els.calendarHint.textContent = calendarHintText();
    if (!state.selectedDate) await selectDate(nearestDate, { auto: true });
    // 2단계에 다녀오면 고른 날짜는 남는데 '다음' 핸들러가 시간 목록을 비워 둔다 — 그 날짜의 시간을 다시 채운다(고른 시간은 그대로)
    else await loadSlotsForDate(state.selectedDate);
  }
  prefetchNextCalendarMonth();
}

/* calendar-batch 의 **단일 창구** — 같은 달·상품·소요시간 요청이 진행 중이면 그 약속을 같이 쓴다. 상품을 고르면 '가장 빠른 시간 찾기'와
   달력 프리워밍(warmSelectedProductCalendar)이 같은 당월을 동시에 불러, 한 흐름에 calendar-batch 가 5번 나갔다(2026-09-21 브라우저 실측). */
function fetchAndStoreCalendarBatch(year, month, duration, itemGroup) {
  const key = `${year}_${month}_${itemGroup}_${duration}`;
  const existing = state.calendarBatchInFlight.get(key);
  if (existing) return existing;
  const promise = fetchAndStoreCalendarBatchOnce(year, month, duration, itemGroup)
    .finally(() => { state.calendarBatchInFlight.delete(key); });
  state.calendarBatchInFlight.set(key, promise);
  return promise;
}

async function fetchAndStoreCalendarBatchOnce(year, month, duration, itemGroup) {
  const t0 = (window.performance && performance.now) ? performance.now() : Date.now();
  const batch = await fetchCalendarBatch({
    year,
    month,
    totalDur: duration,
    itemGroup
  });
  const ms = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
  recordCalendarTiming(year, month, ms);   // #10 계측: 월별 로드타임 수집 (TTL·프리페치 튜닝 근거)
  Object.entries(batch || {}).forEach(([monthKey, data]) => {
    const fullKey = `${monthKey}_${itemGroup}_${duration}`;
    state.calendarCache.set(fullKey, data);
    const [yearPart, monthPart] = monthKey.split('_');
    writeMonthStorage(Number(yearPart), Number(monthPart), itemGroup, duration, data);
  });
  return batch?.[`${year}_${month}`] || Object.values(batch || {})[0] || null;
}

// #10 캘린더 성능 계측 — 현재/다음/셋째 달 로드타임 갭을 실측 수집.
// 롤링 통계를 localStorage(booking:calperf)에 저장. 콘솔에서 __calPerf() 로 열람.
function recordCalendarTiming(year, month, ms) {
  try {
    const now = new Date();
    const offset = (year - now.getFullYear()) * 12 + (month - now.getMonth());  // 0=현재달
    const bucket = offset <= 0 ? 'cur' : (offset === 1 ? 'next' : (offset === 2 ? 'third' : 'far'));
    const raw = window.localStorage.getItem('booking:calperf');
    const s = raw ? JSON.parse(raw) : {};
    const b = s[bucket] || { n: 0, sum: 0, max: 0 };
    b.n += 1; b.sum += ms; b.max = Math.max(b.max, Math.round(ms));
    s[bucket] = b; s.updatedAt = Date.now();
    window.localStorage.setItem('booking:calperf', JSON.stringify(s));
    if (ms > 1500) console.warn(`[calperf] ${bucket} 달 로드 ${Math.round(ms)}ms (느림)`);
  } catch (e) { /* 계측 실패는 무시 */ }
}
if (typeof window !== 'undefined') {
  window.__calPerf = function () {   // 콘솔 열람용: 버킷별 평균/최대/샘플수
    try {
      const s = JSON.parse(window.localStorage.getItem('booking:calperf') || '{}');
      ['cur', 'next', 'third', 'far'].forEach((k) => {
        const b = s[k]; if (b) console.log(`${k}: 평균 ${Math.round(b.sum / b.n)}ms · 최대 ${b.max}ms · n=${b.n}`);
      });
      return s;
    } catch (e) { return null; }
  };
}

async function prefetchNextCalendarMonth() {
  // 보이는 달 기준 +1, +2달을 순차 프리페치 — 달을 연속으로 넘겨도 로딩 갭이 생기지 않게 함
  if (!state.selectedProduct) return;
  const duration = getCalendarDuration();
  const tasks = [];
  const maxMonth = getMaxBookingMonth();
  for (let offset = 1; offset <= 2; offset += 1) {
    const next = new Date(state.calendarYear, state.calendarMonth + offset, 1);
    if (next.getFullYear() > maxMonth.year || (next.getFullYear() === maxMonth.year && next.getMonth() > maxMonth.month)) break;
    const nextKey = `${next.getFullYear()}_${next.getMonth()}_${slotGroupOf(state.selectedProduct)}_${duration}`;
    if (state.calendarCache.has(nextKey)) continue;
    tasks.push({ year: next.getFullYear(), month: next.getMonth(), itemGroup: slotGroupOf(state.selectedProduct), totalDur: duration });
  }
  if (tasks.length) await warmCalendarRange(tasks);
}

/* 슬롯 프리페치 — 고객이 클릭하기 전에 그 날짜의 슬롯을 백그라운드로 당겨 slotCache 에 넣는다.
   서버 슬롯 계산이 느린 그룹(스튜디오 자동오픈 ~8초)에서 클릭 지연을 숨긴다. loadSlotsForDate 가
   캐시를 먼저 보므로, 프리페치된 날짜는 클릭 즉시 렌더된다. 이미 캐시/진행중이면 no-op(중복 방지).
   실패는 조용히 무시 — 실제 클릭 시 loadSlotsForDate 가 다시 시도한다. 렌더/토큰은 건드리지 않음. */
const SLOT_CACHE_TTL_MS = 4 * 60 * 1000; // 세션 무기한 캐시가 오래 머문 고객에게 stale '가능' 슬롯을 보여주던 문제(2026-08-31 전수 리뷰)
function getCachedSlots(slotKey) {
  const hit = state.slotCache.get(slotKey);
  if (!hit) return undefined;
  if (Array.isArray(hit)) return hit; // 구형 엔트리 호환
  if (Date.now() - (hit.savedAt || 0) > SLOT_CACHE_TTL_MS) { state.slotCache.delete(slotKey); return undefined; }
  return hit.slots;
}
function setCachedSlots(slotKey, slots) {
  state.slotCache.set(slotKey, { slots, savedAt: Date.now() });
}

/* 슬롯 조회의 **단일 창구** — 캐시 → 진행 중 프로미스 → 새 요청. '가장 빠른 시간 찾기'(findEarliestAvailableSlot)·호버 프리페치·날짜 클릭
   (loadSlotsForDate) 이 전부 여기를 탄다. 예전엔 찾기가 직접 fetchSlots 를 불러, 찾기가 조회 중인 날짜를 고객이 클릭하면 같은 날짜
   slots 가 300ms 간격으로 2번 나갔다(2026-09-20 브라우저 실측). */
function prefetchSlotsForDate(dateKey, product = state.selectedProduct, duration = getCalendarDuration()) {
  if (!product || !dateKey) return null;
  const slotKey = `${dateKey}_${slotGroupOf(product)}_${duration}`;
  const cachedPrefetch = getCachedSlots(slotKey);
  if (cachedPrefetch !== undefined) return Promise.resolve(cachedPrefetch);
  const existing = state.slotPrefetchInFlight.get(slotKey);
  if (existing) return existing;   // 이미 진행 중이면 그 프로미스를 재사용(중복 요청 방지)
  const fetchOne = () => fetchSlots({ date: dateKey, totalDur: duration, itemGroup: slotGroupOf(product) })
    .then((slots) => { setCachedSlots(slotKey, slots); return slots; });
  // 그 달의 월 단위 조회가 진행 중이면 먼저 그 결과를 기다린다(같은 날짜를 또 묻지 않는다). 3.5초 안에 안 오거나 그 날짜가 빠졌으면 날짜별 조회.
  const [yy, mm] = String(dateKey).split('-').map(Number);
  const monthFlight = state.slotMonthFlights.get(`${yy}_${mm - 1}_${slotGroupOf(product)}_${duration}`);
  const viaMonth = (monthFlight && !monthFlight.done)
    ? Promise.race([monthFlight.promise, new Promise((resolve) => setTimeout(resolve, 3500))]).then(() => {
        const seeded = getCachedSlots(slotKey);
        return seeded !== undefined ? seeded : fetchOne();
      })
    : fetchOne();
  const promise = viaMonth.finally(() => { state.slotPrefetchInFlight.delete(slotKey); });
  state.slotPrefetchInFlight.set(slotKey, promise);
  return promise;
}

/* 그 달의 날짜별 슬롯을 **한 번에** 받아 날짜별 캐시에 심는다 — 달력이 뜬 뒤 고객이 날짜를 고르는 동안 끝나므로 날짜 클릭이 요청 없이
   즉시 열린다(클릭당 셔틀 왕복 ~2초 제거). 서버는 날짜별 조회와 같은 계산(검증된 월 시더, 캐시 무기록)이라 결과가 같다. 실패·미지원·빈 응답이면
   아무것도 심지 않고, 날짜별 조회(prefetchSlotsForDate)가 그대로 동작한다. 같은 달·상품·소요시간은 슬롯 캐시 수명 동안 한 번만 묻는다. */
function prefetchSlotsMonth(year, month, product = state.selectedProduct, duration = getCalendarDuration()) {
  if (!product || product.g === 'promo') return null;
  const monthKey = `${year}_${month}_${slotGroupOf(product)}_${duration}`;
  const prior = state.slotMonthFlights.get(monthKey);
  if (prior && (!prior.done || Date.now() - prior.at < SLOT_CACHE_TTL_MS)) return prior.promise;
  const flight = { at: Date.now(), done: false, promise: null };
  flight.promise = fetchSlotsMonth({ year, month, totalDur: duration, itemGroup: slotGroupOf(product) })
    .then((res) => {
      const entries = res && res.entries && typeof res.entries === 'object' ? res.entries : {};
      Object.keys(entries).forEach((dateKey) => {
        const slotKey = `${dateKey}_${slotGroupOf(product)}_${duration}`;
        if (Array.isArray(entries[dateKey]) && getCachedSlots(slotKey) === undefined) setCachedSlots(slotKey, entries[dateKey]);
      });
      if (!Object.keys(entries).length) state.slotMonthFlights.delete(monthKey);   // 빈 응답(실패·캘린더 읽기 실패)은 기억하지 않는다 — 다음 기회에 다시
    })
    .catch(() => { state.slotMonthFlights.delete(monthKey); })
    .finally(() => { flight.done = true; });
  state.slotMonthFlights.set(monthKey, flight);
  return flight.promise;
}

async function loadSlotsForDate(dateKey) {
  const token = ++state.slotRequestToken;
  const duration = getCalendarDuration();
  const slotKey = `${dateKey}_${slotGroupOf(state.selectedProduct)}_${duration}`;
  const dateLabel = formatDateLabel(dateKey);
  els.slotHint.textContent = fillCopy(getCopy().slotLoadingForDate, { date: dateLabel });
  els.slotGrid.classList.add('empty-state');
  els.slotGrid.innerHTML = renderPanelLoading(getCopy().slotLoading);
  const cachedSlots = getCachedSlots(slotKey);
  if (Array.isArray(cachedSlots)) {
    if (token !== state.slotRequestToken) return;
    els.slotHint.textContent = fillCopy(getCopy().slotLoadedForDate, { date: dateLabel });
    renderSlots(cachedSlots);
    return;
  }
  let slots = [];
  try {
    // 프리페치(호버/터치)·'가장 빠른 시간 찾기'가 진행 중이면 그 요청에 올라탄다. 실패 시 한 번 신선 재시도.
    try { slots = await prefetchSlotsForDate(dateKey); }
    catch (e) { slots = await prefetchSlotsForDate(dateKey); }
    if (token !== state.slotRequestToken) return;
    setCachedSlots(slotKey, slots);
  } catch (error) {
    if (token !== state.slotRequestToken) return;
    console.error(error);
    els.slotHint.textContent = fillCopy(getCopy().slotFailForDate, { date: dateLabel });
    // 못 받은 것은 '없는 것'이 아니다 — '마감·대기 신청' 안내를 띄우지 않고, 2단계에 다녀온 고객이 고른 시간도 풀지 않는다
    els.slotGrid.innerHTML = `<div class="empty-state">${escapeHtml(getCopy().apiError.GATEWAY)}</div>`;
    updateSubmitState();
    return;
  }
  if (token !== state.slotRequestToken) return;
  els.slotHint.textContent = fillCopy(getCopy().slotLoadedForDate, { date: dateLabel });
  renderSlots(slots);
}

function renderCalendarSkeleton() {
  // 로딩 중에도 달력 구조(요일 오프셋 + 날짜 숫자)를 유지해 화면 흔들림과 혼란을 줄임
  const firstDay = (new Date(state.calendarYear, state.calendarMonth, 1).getDay() - weekStart() + 7) % 7;
  const daysInMonth = new Date(state.calendarYear, state.calendarMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push('<div class="calendar-cell muted"></div>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`<div class="calendar-cell skeleton" aria-hidden="true">${day}</div>`);
  }
  return cells.join('');
}

function renderCalendar(data) {
  const copy = getCopy();
  state.calendarDrawn = data;
  const safeData = data && typeof data === 'object' ? data : {};
  const unavailSource = Array.isArray(safeData.unavail) ? safeData.unavail : [];
  const closedSource = Array.isArray(safeData.closed) ? safeData.closed : [];
  els.calendarGrid.classList.remove('empty-state');
  const unavail = new Set(unavailSource);
  const closed = new Set(closedSource);
  const today = new Date();
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()); // 예약 기준 시간대 — 로컬 날짜로 재면 한국 방문자에게 베를린 당일이 잠긴다
  const firstDay = (new Date(state.calendarYear, state.calendarMonth, 1).getDay() - weekStart() + 7) % 7;
  const daysInMonth = new Date(state.calendarYear, state.calendarMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push('<div class="calendar-cell muted"></div>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${state.calendarYear}-${pad2(state.calendarMonth + 1)}-${pad2(day)}`;
    const isPast = dateKey < todayKey;
    const isClosed = (closed.has(dateKey) || isPrizeDateBlocked(dateKey)) && !isPast;   // 당첨 코드: 화~금·기한까지만
    const isFull = !isClosed && unavail.has(dateKey) && !isPast;
    const disabled = isPast || isClosed;
    const selected = state.selectedDate === dateKey;
    const classes = ['calendar-cell'];
    if (disabled) classes.push('muted');
    if (isClosed) classes.push('closed');
    if (isFull) classes.push('full');
    if (selected) classes.push('selected');
    const statusLabel = isClosed ? copy.calendarClosedShort : isFull ? copy.calendarFullShort : '';
    cells.push(`
      <button type="button" class="${classes.join(' ')}" data-date="${dateKey}" ${disabled ? 'disabled' : ''}${isFull ? ' data-full="1"' : ''}${isClosed ? ' data-closed="1"' : ''}${statusLabel ? ` data-status-label="${escapeHtml(statusLabel)}"` : ''}>
        <span>${day}</span>
      </button>
    `);
  }
  els.calendarGrid.innerHTML = cells.join('');
  els.calendarGrid.querySelectorAll('.calendar-cell[data-date]').forEach((button) => {
    button.addEventListener('click', () => selectDate(button.dataset.date));
    // 예약 가능 날짜(마감/휴무/과거 아님)만 호버·터치 시 슬롯 프리페치 — 클릭 지연 숨김
    if (!button.disabled && !button.dataset.full && !button.dataset.closed) {
      const pf = () => prefetchSlotsForDate(button.dataset.date);
      button.addEventListener('mouseenter', pf);
      button.addEventListener('touchstart', pf, { passive: true });
    }
  });
  const legendFull = document.getElementById('legendFullLabel');
  const legendClosed = document.getElementById('legendClosedLabel');
  if (legendFull && legendClosed) {
    legendFull.textContent = copy.legendFullLabel;
    legendClosed.textContent = copy.legendClosedLabel;
  }
}

function getNearestAvailableDate(data) {
  const safeData = data && typeof data === 'object' ? data : {};
  const unavail = new Set(Array.isArray(safeData.unavail) ? safeData.unavail : []);
  const closed = new Set(Array.isArray(safeData.closed) ? safeData.closed : []);
  const today = new Date();
  const todayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()); // 예약 기준 시간대 — 로컬 날짜로 재면 한국 방문자에게 베를린 당일이 잠긴다
  const daysInMonth = new Date(state.calendarYear, state.calendarMonth + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${state.calendarYear}-${pad2(state.calendarMonth + 1)}-${pad2(day)}`;
    if (dateKey < todayKey) continue;
    if (closed.has(dateKey)) continue;   // 휴무/예약범위 밖 — 예약 불가라 자동선택 대상 아님
    if (unavail.has(dateKey)) continue;  // 마감(full)
    return dateKey;
  }
  return '';   // 이 달엔 예약 가능한 날짜가 하나도 없음(과거·휴무·마감뿐)
}

async function selectDate(dateKey, options = {}) {
  state.slotRequestToken += 1;
  state.selectedDate = dateKey;
  state.activeStep = 3;
  const hadSlot = !!state.selectedSlot;
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  syncStepPanels();   // 시간 목록을 기다리는 동안에도 버튼과 안내 문구가 새 날짜 기준이어야 한다
  els.slotHint.textContent = fillCopy(getCopy().slotLoadingForDate, { date: formatDateLabel(dateKey) });
  // 시간을 골랐다가 날짜를 바꾸면 선택이 풀린다 — 위쪽 '날짜와 시간이 선택되었습니다' 를 남겨 두면 거짓이 된다
  if (hadSlot) setBanner(getCopy().calendarLoaded, 'success');
  els.slotGrid.classList.add('empty-state');
  els.slotGrid.innerHTML = renderPanelLoading(getCopy().slotLoading);
  renderSeniorWarning();
  const duration = getCalendarDuration();
  renderCalendar(state.calendarCache.get(`${state.calendarYear}_${state.calendarMonth}_${slotGroupOf(state.selectedProduct)}_${duration}`));
  await loadSlotsForDate(dateKey);
  if (!options.auto) scrollSlotPanelIntoView();
  refreshQuote().catch((error) => console.error(error));
  renderReview();
  syncStepPanels();
}

function normalizeSlotEntry(slot) {
  if (typeof slot === 'string') {
    return {
      time: slot,
      endTime: '',
      status: 'request_only',
      confirmationMode: 'manual_review_required',
      fastConfirm: false,
      manualReviewRequired: true,
      distanceMin: '',
      anchorWindow: '',
      recommendationSource: ''
    };
  }
  const entry = slot && typeof slot === 'object' ? slot : {};
  return {
    time: String(entry.time || ''),
    endTime: String(entry.endTime || ''),
    status: String(entry.status || 'request_only'),
    confirmationMode: String(entry.confirmationMode || 'manual_review_required'),
    fastConfirm: !!entry.fastConfirm,
    manualReviewRequired: entry.manualReviewRequired !== false,
    distanceMin: entry.distanceMin === 0 || entry.distanceMin ? String(entry.distanceMin) : '',
    anchorWindow: String(entry.anchorWindow || ''),
    recommendationSource: String(entry.recommendationSource || '')
  };
}

function renderSlotButton(entry) {
  const copy = getCopy();
  const selected = state.selectedSlot === entry.time;
  const isRecommended = entry.status === 'recommended';
  const badge = isRecommended ? `<span class="slot-badge">${escapeHtml(copy.slotFastConfirmLabel)}</span>` : '';
  return `
    <button type="button" class="slot-btn slot-btn-card${selected ? ' selected' : ''}${isRecommended ? ' recommended' : ' request-only'}" data-time="${escapeHtml(entry.time)}">
      <span class="slot-time-row">
        <span class="slot-time">${escapeHtml(entry.time)}</span>
        ${badge}
      </span>
    </button>
  `;
}

function bindSlotButtons(entries) {
  const entryMap = new Map(entries.map((entry) => [entry.time, entry]));
  els.slotGrid.querySelectorAll('.slot-btn[data-time]').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedSlot = button.dataset.time;
      state.selectedSlotMeta = entryMap.get(state.selectedSlot) || null;
      state.slotPickedDuration = getCalendarDuration(); // 스텝2로 돌아가 소요시간이 바뀌면 이 슬롯은 무효
      state.bookingRequestId = null; // 입력이 바뀌었으니 새 제출 시도로 취급
      els.slotGrid.querySelectorAll('.slot-btn[data-time]').forEach((item) => item.classList.toggle('selected', item.dataset.time === state.selectedSlot));
      els.slotHint.textContent = fillCopy(getCopy().slotLoadedForDate, { date: formatDateLabel(state.selectedDate) });
      updateSubmitState();
      renderReview();
      syncStepPanels();
      setBanner(
        state.lang === 'en'
          ? 'Date and time selected. Review once more, then continue.'
          : state.lang === 'de'
            ? 'Datum und Uhrzeit wurden gewählt. Bitte prüfen Sie alles und fahren Sie dann fort.'
            : '날짜와 시간이 선택되었습니다. 한 번 더 확인한 뒤 다음으로 진행해 주세요.',
        'success'
      );
    });
  });
}

function renderSlots(slots) {
  // 고른 시간이 방금 받은 목록에 없으면(그 사이 마감) 선택을 푼다 — 안 풀면 '다음'과 예약 내용에는 남고 제출 버튼만 이유 없이 꺼졌다
  if (state.selectedSlot && !(Array.isArray(slots) ? slots : []).some((slot) => normalizeSlotEntry(slot).time === state.selectedSlot)) {
    state.selectedSlot = '';
    state.selectedSlotMeta = null;
    state.bookingRequestId = null;
    renderReview();
    syncStepPanels();
  }
  if (!Array.isArray(slots) || slots.length === 0) {
    els.slotGrid.classList.add('empty-state');
    els.slotGrid.innerHTML = `<div class="empty-state">${getCopy().noSlots}</div>${renderWaitlistBlock()}`;
    bindWaitlistHandlers();
    els.submitBtn.disabled = true;
    return;
  }
  const entries = slots
    .map(normalizeSlotEntry)
    .filter((entry) => entry.time)
    .sort((a, b) => String(a.time).localeCompare(String(b.time)));
  els.slotGrid.classList.remove('empty-state');
  els.slotGrid.innerHTML = `<div class="slot-list slot-list-unified">${entries.map(renderSlotButton).join('')}</div>`;
  bindSlotButtons(entries);
  updateSubmitState();
}

function getWaitlistCopy() {
  const lang = state.lang;
  if (lang === 'en') {
    return {
      intro: 'Fully booked. Join the waitlist and we will email you the moment a slot opens.',
      nameLbl: 'Name', emailLbl: 'Email', phoneLbl: 'Phone (optional)',
      submit: 'Join waitlist', submitting: 'Submitting…',
      success: 'You are on the list. We will notify you as soon as a slot opens.',
      duplicate: 'You are already on the waitlist for this date.',
      fail: 'Could not register your waitlist entry. Please try again.',
      requireFields: 'Please enter name and a valid email address.'
    };
  }
  if (lang === 'de') {
    return {
      intro: 'Dieser Tag ist ausgebucht. Lassen Sie sich auf die Warteliste setzen. Wir schreiben Ihnen, sobald ein Termin frei wird.',
      nameLbl: 'Name', emailLbl: 'E-Mail', phoneLbl: 'Telefon (optional)',
      submit: 'Auf Warteliste setzen', submitting: 'Wird gesendet…',
      success: 'Sie stehen auf der Warteliste. Wir informieren Sie, sobald ein Termin frei wird.',
      duplicate: 'Sie stehen für diesen Tag bereits auf der Warteliste.',
      fail: 'Eintrag konnte nicht gespeichert werden. Bitte erneut versuchen.',
      requireFields: 'Bitte Name und eine gültige E-Mail-Adresse eingeben.'
    };
  }
  return {
    intro: '이 날짜는 예약이 마감되었습니다. 대기 등록을 남겨 두시면 취소 발생 시 즉시 메일로 안내드립니다.',
    nameLbl: '이름', emailLbl: '이메일', phoneLbl: '연락처 (선택)',
    submit: '대기 등록 신청', submitting: '등록 중…',
    success: '대기 등록이 완료되었습니다. 자리가 열리면 즉시 안내드리겠습니다.',
    duplicate: '이미 해당 날짜에 대기 등록이 되어 있습니다.',
    fail: '대기 등록 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    requireFields: '이름과 올바른 이메일을 입력해 주세요.'
  };
}

function renderWaitlistBlock() {
  if (!state.selectedProduct || !state.selectedDate) return '';
  const c = getWaitlistCopy();
  const field = (role, type, label, complete) => `<label><span>${escapeHtml(label)}</span><input type="${type}" data-role="${role}" autocomplete="${complete}"></label>`;
  return `
    <div class="waitlist-box" data-role="waitlist-box">
      <p>${escapeHtml(c.intro)}</p>
      ${field('wl-name', 'text', c.nameLbl, 'name')}${field('wl-email', 'email', c.emailLbl, 'email')}${field('wl-phone', 'tel', c.phoneLbl, 'tel')}
      <button type="button" class="btn" data-role="wl-submit">${escapeHtml(c.submit)}</button>
      <p data-role="wl-msg" role="status"></p>
    </div>`;
}

function bindWaitlistHandlers() {
  const box = els.slotGrid.querySelector('[data-role="waitlist-box"]');
  if (!box) return;
  const btn = box.querySelector('[data-role="wl-submit"]');
  const msg = box.querySelector('[data-role="wl-msg"]');
  const c = getWaitlistCopy();
  // Pre-fill from contact form if already typed
  try {
    const formName = String(els.form?.elements?.name?.value || '').trim();
    const formEmail = String(els.form?.elements?.email?.value || '').trim();
    const formPhone = String(els.form?.elements?.phone?.value || '').trim();
    if (formName) box.querySelector('[data-role="wl-name"]').value = formName;
    if (formEmail) box.querySelector('[data-role="wl-email"]').value = formEmail;
    if (formPhone) box.querySelector('[data-role="wl-phone"]').value = formPhone;
  } catch {}
  btn?.addEventListener('click', async () => {
    const name = String(box.querySelector('[data-role="wl-name"]').value || '').trim();
    const email = String(box.querySelector('[data-role="wl-email"]').value || '').trim();
    const phone = String(box.querySelector('[data-role="wl-phone"]').value || '').trim();
    if (!isPersonName(name) || !/\S+@\S+\.\S+/.test(email)) {
      msg.textContent = name && !isPersonName(name) ? (NAME_RULE_TEXT[state.lang] || NAME_RULE_TEXT.ko) : c.requireFields;
      msg.className = 'bad';
      return;
    }
    btn.disabled = true;
    const originalLabel = btn.textContent;
    btn.textContent = c.submitting;
    msg.textContent = '';
    try {
      const product = state.selectedProduct;
      const res = await joinWaitlist({
        name, email, phone,
        lang: state.lang || 'ko',
        date: state.selectedDate,
        itemGroup: slotGroupOf(product),
        product: getProductLabel(product) || '',
        totalDur: getSelectedDuration() || 0
      }, createRequestId());
      if (res?.duplicate) {
        msg.textContent = c.duplicate;
        msg.className = 'bad';
      } else if (res?.ok) {
        msg.textContent = c.success;
        msg.className = 'good';
        btn.disabled = true;
      } else {
        msg.textContent = res?.message || c.fail;
        msg.className = 'bad';
        btn.disabled = false;
      }
    } catch (err) {
      msg.textContent = err?.message || c.fail;
      msg.className = 'bad';
      btn.disabled = false;
    } finally {
      if (!btn.disabled) btn.textContent = originalLabel;
    }
  });
}

let _contactLookupTimer = null;
let _contactLookupLastKey = '';
let _contactLookupApplied = false;

function getContactLookupCopy() {
  const lang = state.lang;
  if (lang === 'en') {
    return {
      hi: (name, visits) => `Welcome back, ${name}. We found ${visits} previous session${visits === 1 ? '' : 's'} on file.`,
      apply: 'Autofill name, phone & address',
      applied: 'Contact details filled in from your last booking.',
      dismiss: 'Dismiss'
    };
  }
  if (lang === 'de') {
    return {
      hi: (name, visits) => `Willkommen zurück, ${name}. Wir finden ${visits} frühere${visits === 1 ? 's' : ''} Termin${visits === 1 ? '' : 'e'} auf Ihrem Namen.`,
      apply: 'Name, Telefon & Adresse übernehmen',
      applied: 'Kontaktdaten aus Ihrem letzten Termin wurden übernommen.',
      dismiss: 'Ausblenden'
    };
  }
  return {
    hi: (name, visits) => `${name}님, 다시 만나 반갑습니다. 지난 방문 기록 ${visits}건을 찾았습니다.`,
    apply: '이름·연락처·주소 자동 채우기',
    applied: '지난 예약 정보로 연락처가 자동 채워졌습니다.',
    dismiss: '닫기'
  };
}

function ensureContactSuggestionBox() {
  let box = document.getElementById('contactSuggestion');
  if (box) return box;
  const emailInput = els.form?.elements?.email;
  if (!emailInput) return null;
  box = document.createElement('div');
  box.id = 'contactSuggestion';
  box.setAttribute('role', 'status');
  box.className = 'found';
  box.style.display = 'none';
  const container = emailInput.closest('.form-row') || emailInput.parentElement;
  container?.parentElement?.insertBefore(box, container);
  return box;
}

function hideContactSuggestion() {
  const box = document.getElementById('contactSuggestion');
  if (box) box.style.display = 'none';
}

function applyContactSuggestion(contact) {
  if (!contact) return;
  try {
    const form = els.form?.elements;
    if (form) {
      if (contact.name && form.name && !form.name.value) form.name.value = contact.name;
      if (contact.phone && form.phone && !form.phone.value) form.phone.value = contact.phone;
      if (contact.address && form.address && !form.address.value) form.address.value = contact.address;
      ['name', 'phone', 'address'].forEach((k) => {
        try { form[k]?.dispatchEvent(new Event('input', { bubbles: true })); } catch {}
      });
      syncNameWarn(true);
    }
    _contactLookupApplied = true;
    const c = getContactLookupCopy();
    const box = document.getElementById('contactSuggestion');
    if (box) {
      box.textContent = c.applied;
      setTimeout(hideContactSuggestion, 4000);
    }
  } catch {}
}

function showContactSuggestion(contact) {
  const box = ensureContactSuggestionBox();
  if (!box) return;
  const c = getContactLookupCopy();
  const visits = Math.max(1, Number(contact.visitCount) || 1);
  const safeName = escapeHtml(contact.name || '');
  box.style.display = '';
  box.innerHTML = `
    <span>${escapeHtml(c.hi(safeName, visits))}</span>
    <button type="button" class="ghost-btn" data-role="cl-apply">${escapeHtml(c.apply)}</button>
    <button type="button" class="ghost-btn" data-role="cl-close">${escapeHtml(c.dismiss)}</button>`;
  box.querySelector('[data-role="cl-apply"]')?.addEventListener('click', () => applyContactSuggestion(contact));
  box.querySelector('[data-role="cl-close"]')?.addEventListener('click', hideContactSuggestion);
}

async function maybeLookupContact() {
  if (_contactLookupApplied) return;
  try {
    const emailRaw = String(els.form?.elements?.email?.value || '').trim();
    const phoneRaw = String(els.form?.elements?.phone?.value || '').trim();
    const email = emailRaw && /\S+@\S+\.\S+/.test(emailRaw) ? emailRaw.toLowerCase() : '';
    const phone = phoneRaw.replace(/[\s\-()]/g, '');
    if (!email && (!phone || phone.length < 6)) return;
    const key = email + '|' + phone;
    if (key === _contactLookupLastKey) return;
    _contactLookupLastKey = key;
    const res = await lookupContact({ email, phone });
    if (res?.found) {
      showContactSuggestion(res);
    } else {
      hideContactSuggestion();
    }
  } catch {
    // Silent fail - suggestion is purely optional
  }
}

function scheduleContactLookup() {
  if (_contactLookupTimer) clearTimeout(_contactLookupTimer);
  _contactLookupTimer = setTimeout(maybeLookupContact, 500);
}

function getSelectedDuration() {
  const p = state.selectedProduct;
  if (!p) return 0;
  // 상품엔 totalDur/duration 필드가 없다(대기자 총소요가 항상 0으로 저장되던 원인) — 견적 총소요, 없으면 상품 d
  return Number(state.quote?.totalDuration || 0) || Number(p.d || 0) || 0;
}

function renderReview() {
  syncConsentVisibility();
  renderContractPriceSummary();
  if (!state.selectedProduct) {
    els.reviewBox.textContent = '';
    syncLook();
    return;
  }
  const copy = getCopy();
  const L = look();
  const rows = [];
  if (state.selectedDate) rows.push([copy.reviewDate, formatDateTimeLabel(state.selectedDate, state.selectedSlot)]);
  if (state.selectedProduct.g !== 'pass' && !isQuoteOnlyProduct(state.selectedProduct)) rows.push([L.rows.kit, getKitLine(state.selectedProduct, state.optionKeys.includes('ext30') && getShootDuration())]);
  // 추가촬영은 할인이 아니라 추가 금액 — '적용 할인' 칸이 아닌 제 줄에, 그 금액이 이미 든 예상 금액 바로 위에 적는다
  const passAddonPrice = getPassAddonPrice();
  if (passAddonPrice) rows.push([state.lang === 'en' ? 'Passport photos' : state.lang === 'de' ? 'Passfotos' : '여권사진', `+${priceText(passAddonPrice)}`]);
  const discountLines = getAppliedDiscountLines({ addon: false });
  if (discountLines.length) {
    const label = state.selectedProduct.g === 'wed'
      ? getWeddingCopy().reviewDiscounts
      : (state.lang === 'en' ? 'Applied discounts' : state.lang === 'de' ? 'Angewendete Rabatte' : '적용 할인');
    rows.push([label, discountLines.join(' / ')]);
  }
  if (state.selectedProduct.g === 'pass') {
    rows.push([copy.reviewPeople, `${getPassportPeopleCount()}${state.lang === 'en' ? (getPassportPeopleCount() > 1 ? ' people' : ' person') : state.lang === 'de' ? (getPassportPeopleCount() > 1 ? ' Personen' : ' Person') : '명'}`]);
    if (hasPassportCountrySelections()) {
      rows.push([copy.reviewCountries, getPassportCountryReviewLabel()]);
    }
  } else if (!els.peopleField.classList.contains('hidden')) {
    rows.push([copy.reviewPeople, getPeopleOptionLabel(getSelectedPeopleValue(els.generalPeople, els.generalPeopleCustom, getDefaultPeopleForProduct(state.selectedProduct)), state.selectedProduct)]);
  }
  if (state.selectedProduct.g === 'prof') {
    const ageLabel = AGE_META.find((item) => item.key === state.ageGroup)?.label[state.lang] || AGE_META.find((item) => item.key === state.ageGroup)?.label.ko || state.ageGroup;
    rows.push([state.lang === 'en' ? 'Age Group' : state.lang === 'de' ? 'Altersgruppe' : '연령대', ageLabel]);
    const profileAge = getProfileAgeValue();
    if (profileAge) rows.push([copy.reviewProfileAge, profileAge]);
    if (state.ageGroup === 'baby') {
      const babyTypeLabel = getBabyTypeLabel(state.babyType);
      rows.push([state.lang === 'en' ? 'Session Type' : state.lang === 'de' ? 'Aufnahmetyp' : '촬영 종류', babyTypeLabel]);
    }
    const siblings = getActiveSiblingCount();
    if (siblings) rows.push([copy.siblingLabel, copy.siblingOption(siblings, formatEuroAmount(getSiblingAddonFee(siblings)))]);
  }
  const studioFamily = getStudioFamilyValue();
  if (studioFamily) rows.push([isKidsSession() ? copy.kidsAgesLabel : copy.reviewStudioFamily, studioFamily]);
  if (state.surveyKeys.includes('baby') && !(state.selectedProduct.g === 'prof' && state.ageGroup === 'baby')) {
    rows.push([
      state.lang === 'en' ? 'Session Type' : state.lang === 'de' ? 'Aufnahmetyp' : '촬영 종류',
      getBabyTypeLabel(state.babyType) || (state.lang === 'en' ? 'Please choose 100 Days or 1st Birthday' : state.lang === 'de' ? 'Bitte 100 Tage oder 1. Geburtstag wählen' : '백일/돌 중 선택 필요')
    ]);
  }
  const babyName = needsBabyNameForBooking(state.selectedProduct) ? String(els.form.elements.babyName?.value || '').trim() : '';
  if (babyName) rows.push([state.lang === 'en' ? 'Baby Name' : state.lang === 'de' ? 'Babyname' : '아기 이름', babyName]);
  if (state.optionKeys.length) {
    const optionLabels = state.optionKeys.map((key) => optionLabelFor(key, state.selectedProduct)).join(', ');
    rows.push([copy.reviewOptions, optionLabels]);
  }
  /* 사진 전달 예정(2026-09-29) — 날짜는 서버 견적(deliveryEstimate)이 휴무일까지 반영해 계산한다 */
  const est = state.quote?.deliveryEstimate, day = (ymd) => formatDateLabel(ymd, true);
  if (SNAP_VIDEO[state.selectedProduct.id] && state.videoFormat) rows.push([L.format.way, L.format[state.videoFormat][0]]);
  if (est?.originalBy) rows.push([state.lang === 'en' ? 'Photo delivery' : state.lang === 'de' ? 'Fotolieferung' : '사진 받는 날', `${L.all[0]} ${L.all[1](day(est.originalBy))}`, [`${L.fin[0]} ${est.express ? L.finBy(day(est.retouchBy)) : L.fin[1](day(est.retouchFrom), day(est.retouchTo))}`, L.fin[2], est.previewOn && L.film.pre.slice(0, 2).join(' '), est.reelBy && `${L.film.reel[0]} ${L.film.plan[1](day(est.reelBy))}`]]);
  if (est?.videoBy) rows.push([L.film.planH, L.film.plan[1](day(est.videoBy))]);
  if (state.surveyKeys.length) {
    const surveyLabels = state.surveyKeys
      .map((key) => SURVEY_META.find((item) => item.key === key))
      .filter(Boolean)
      .map((item) => item.label[state.lang] || item.label.ko)
      .join(', ');
    rows.push([copy.reviewSurvey, surveyLabels]);
  }
  const location = getBookingPlace();
  if (needsBookingLocation()) { if (location) rows.push([copy.reviewLocation, location, L.meet]); }
  else rows.push([L.rows.where, L.where, '', MAP_URL]);
  const businessDetails = String(els.businessInput?.value || '').trim();
  if (state.selectedProduct.g === 'biz' && getSelectedEventCategoryLabel()) {
    rows.push([state.lang === 'en' ? 'Event type' : state.lang === 'de' ? 'Event-Typ' : '행사 유형', getSelectedEventCategoryLabel()]);
  }
  if (isGenericBusinessProduct(state.selectedProduct)) {
    rows.push([copy.reviewBusinessPackage, state.quote?.businessLabel || getBusinessSelection().label]);
    rows.push([copy.bizModeLabel, BUSINESS_MODE_META.find((item) => item.key === state.businessMode)?.label[state.lang] || BUSINESS_MODE_META.find((item) => item.key === state.businessMode)?.label.ko || state.businessMode]);
    rows.push([copy.bizHoursLabel, `${state.businessHours || 2}${state.lang === 'en' ? 'h' : state.lang === 'de' ? ' Std.' : '시간'}`]);
    if (businessModeUsesVideo(state.businessMode)) {
      rows.push([copy.bizEditLabel, BUSINESS_VIDEO_EDIT_META.find((item) => item.key === state.businessVideoEdit)?.label[state.lang] || BUSINESS_VIDEO_EDIT_META.find((item) => item.key === state.businessVideoEdit)?.label.ko || state.businessVideoEdit]);
    }
    if (state.businessAddonKeys.length) {
      const addonLabels = state.businessAddonKeys
        .map((key) => BUSINESS_ADDON_META.find((item) => item.key === key))
        .filter(Boolean)
        .map((item) => item.label[state.lang] || item.label.ko)
        .join(', ');
      rows.push([copy.reviewOptions, addonLabels]);
    }
  }
  if (businessDetails) rows.push([copy.reviewBusiness, businessDetails]);
  if (state.bgColors.length) {
    const bgLabels = state.bgColors
      .map((key) => BG_META.find((item) => item.key === key))
      .filter(Boolean)
      .map((item) => item.label[state.lang] || item.label.ko)
      .join(', ');
    rows.push([state.lang === 'en' ? 'Background' : state.lang === 'de' ? 'Hintergrund' : '배경', bgLabels]);
  }
  const businessInvoice = getBusinessInvoiceFormData();
  if (businessInvoice.needed) {
    rows.push([copy.reviewBusinessInvoice, state.lang === 'en' ? 'Yes, for a company' : state.lang === 'de' ? 'Ja, an eine Firma' : '회사 이름으로 받음']);
    if (businessInvoice.companyName) rows.push([copy.reviewBusinessCompanyName, businessInvoice.companyName]);
    if (businessInvoice.invoiceEmail) rows.push([copy.reviewBusinessInvoiceEmail, businessInvoice.invoiceEmail]);
    if (businessInvoice.companyAddress) rows.push([copy.reviewBusinessCompanyAddress, businessInvoice.companyAddress]);
    if (businessInvoice.vatId) rows.push([copy.reviewBusinessVatId, businessInvoice.vatId]);
    if (businessInvoice.reference) rows.push([copy.reviewBusinessInvoiceRef, businessInvoice.reference]);
  }
  const memo = String(els.form.elements.memo?.value || '').trim();
  const payerName = String(els.form.elements.payerName?.value || '').trim();
  if (payerName) rows.push([copy.reviewPayerName, payerName]);
  if (memo) rows.push([copy.reviewMemo, memo]);
  if (state.selectedProduct?.g !== 'pass') {
    rows.push([copy.reviewMarketing, els.form.elements.marketing?.checked ? copy.yes : copy.no]);
  }
  const snap = getContractPriceSnapshot(), quoteOnly = snap.quoteOnly;
  const pay = quoteOnly ? L.pay.ask : !snap.total ? L.pay.free : snap.deposit > 0 ? L.pay.dep(formatEuroAmount(snap.deposit), formatEuroAmount(snap.balance)) : L.pay.day;
  rows.push([L.rows.pay, pay], [L.rows.cancel, state.selectedProduct.g === 'pass' ? L.cancel.pass : state.selectedProduct.g === 'wed' ? L.cancel.wed : snap.deposit > 0 ? L.cancel.std : L.cancel.free]);
  els.reviewBox.innerHTML = `
    <div class="order-top">${mainPicture()}<div><p class="order-main"><b>${escapeHtml(getDisplayProductTitle(state.selectedProduct))}</b><b>${escapeHtml(quoteOnly ? getQuotePriceLabel() : priceText(snap.total))}</b></p>
    <p class="fine">${escapeHtml(quoteOnly ? '' : L.vat)}</p></div></div>
    ${summaryHtml(rows)}`;
  syncLook();
}

function updateSubmitState() {
  syncConsentVisibility();
  const product = state.selectedProduct;
  if (!product || !state.selectedDate || !state.selectedSlot) {
    els.submitBtn.disabled = true;
    return;
  }
  const formData = new FormData(els.form);
  const name = String(formData.get('name') || '').trim();
  const phone = String(formData.get('phone') || '').trim();
  const email = String(formData.get('email') || '').trim();
  const emailOk = isEmailFieldValid(email);
  const isPass = product.g === 'pass';
  const contractOk = formData.get('contractTermsConsent') === 'on';
  const gdprOk = formData.get('gdprConsent') === 'on';
  const passCountriesOk = !isPass || hasPassportCountrySelections();
  const otherCountryOk = !isPass || !state.selectedCountries.includes('OTHER') || !!String(formData.get('otherCountry') || '').trim();
  const locationOk = !needsBookingLocation(product) || !!getBookingPlace(product);
  const businessOk = !needsBusinessDetails(product) || !!String(els.businessInput?.value || '').trim();
  const babyName = String(formData.get('babyName') || '').trim();
  const babyNameOk = !needsBabyNameForBooking(product) || !!babyName;
  const reshootingOk = !needsReshootingConsent(product) || !!els.reshootingConsent?.checked;
  const marketingOk = !getActivePrize() || formData.get('marketing') === 'on';   // 당첨 예약 = 사진 소개 동의 필수(미리 체크하지 않음)
  const prizeDateOk = !getActivePrize() || !isPrizeDateBlocked(state.selectedDate);
  const earlyStartOk = !needsEarlyStartConsent(product) || !!els.earlyStartConsent?.checked;
  const phoneDigitsOk = (String(formData.get('phone') || '').replace(/\D/g, '').length >= 6); // 숫자 없는 전화가 '+49'로 저장되던 문제
  const businessInvoice = getBusinessInvoiceFormData(formData);
  const businessInvoiceOk = !businessInvoice.needed
    || (businessInvoice.companyName
      && businessInvoice.companyAddress
      && (!businessInvoice.invoiceEmail || /\S+@\S+\.\S+/.test(businessInvoice.invoiceEmail)));
  els.submitBtn.disabled = !(isPersonName(name) && phone && phoneDigitsOk && emailOk && contractOk && gdprOk && passCountriesOk && otherCountryOk && locationOk && businessOk && babyNameOk && reshootingOk && earlyStartOk && businessInvoiceOk && marketingOk && prizeDateOk);
}

function clearCalendarSelection() {
  clearSubmitResult();
  state.slotRequestToken += 1;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  els.slotGrid.innerHTML = `<div class="empty-state">${getCopy().slotGridEmpty}</div>`;
  els.slotHint.textContent = getCopy().slotHintEmpty;
  updateSubmitState();
  syncStepPanels();
}

async function changeMonth(offset) {
  const next = new Date(state.calendarYear, state.calendarMonth + offset, 1);
  const now = new Date();
  const minTs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const nextTs = new Date(next.getFullYear(), next.getMonth(), 1).getTime();
  const maxMonth = getMaxBookingMonth();
  const maxTs = new Date(maxMonth.year, maxMonth.month, 1).getTime();
  if (nextTs < minTs || nextTs > maxTs) return;
  state.calendarYear = next.getFullYear();
  state.calendarMonth = next.getMonth();
  clearCalendarSelection();
  if (state.selectedProduct && state.activeStep >= 3) {
    els.calendarHint.textContent = calendarHintText();
    setBanner(getCopy().loadCalendar, 'loading');
    await loadCalendar();
  }
}

/* 상품권 코드를 적고 '적용'을 누르지 않은 채 보내면 할인 없이 접수됐다 — 한 번 멈춰 대신 적용해 보여 드린다. 같은 코드로 또 누르시면 그대로 보낸다(안 되는 코드가 예약을 막지 않게) */
let askedCode = '';
async function typedCodeStops() {
  const code = String(document.getElementById('gutscheinCodeInput')?.value || '').trim().toUpperCase();
  if (!code || code === askedCode || getActiveGutschein() || getActivePrize()) return false;
  askedCode = code;
  document.getElementById('extrasBox').open = true;
  els.submitBtn.disabled = true;
  await applyGutscheinCode();
  updateSubmitState();
  const t = gutscheinMsg();
  document.getElementById('gutscheinResult').insertAdjacentHTML('beforeend', `<div class="gs-line">${escapeHtml((state.gutschein || state.prize ? t.sendNow : t.sendWithout)(els.submitBtn.textContent.trim()))}</div>`);
  document.getElementById('gutscheinBox').scrollIntoView({ block: 'center' });
  return true;
}

async function onSubmit(event) {
  event.preventDefault();
  if (!state.selectedProduct || !state.selectedDate || !state.selectedSlot) return;
  if (await typedCodeStops()) return;
  normalizeBookingContactFields();
  const formData = new FormData(els.form);
  const isPass = state.selectedProduct.g === 'pass' || state.selectedProduct.t === 'passport';
  const businessInvoice = getBusinessInvoiceFormData(formData);
  const eventCategoryLabel = state.selectedProduct.g === 'biz' ? getSelectedEventCategoryLabel() : '';
  const businessDetailsText = state.selectedProduct.g === 'biz' ? String(els.businessInput?.value || '').trim() : '';
  /* requestId는 같은 시도의 재제출(타임아웃 재클릭)에 재사용해야 서버 중복 가드가 작동한다 —
     클릭마다 새로 만들면 가드가 영원히 안 걸려 이중 예약이 가능했다(2026-08-31 전수 리뷰).
     입력이 바뀌면(슬롯 재선택 등) 새 시도로 보고 재발급한다. */
  state.bookingRequestId = state.bookingRequestId || createRequestId('booking');
  const payload = {
    requestId: state.bookingRequestId,
    itemId: state.selectedProduct.id,
    date: state.selectedDate,
    time: state.selectedSlot,
    people: state.selectedProduct.g === 'pass' ? getPassportPeopleCount() : getSelectedPeopleValue(els.generalPeople, els.generalPeopleCustom, getDefaultPeopleForProduct(state.selectedProduct)),
    name: String(formData.get('name') || '').trim(),
    phone: String(formData.get('phone') || '').trim(),
    email: String(formData.get('email') || '').trim(),
    address: businessInvoice.needed ? businessInvoice.companyAddress : String(formData.get('address') || '').trim(),
    payerName: String(formData.get('payerName') || '').trim(),
    // 연령·분위기를 되돌린 뒤 잔존한 아기 이름이 성인 예약 메모에 실리지 않게 필수 조건으로 게이트
    babyName: needsBabyNameForBooking(state.selectedProduct) ? String(formData.get('babyName') || '').trim() : '',
    profileAge: getProfileAgeValue(),
    studioFamilyMembers: getStudioFamilyValue(),
    memo: '',
    website: String(formData.get('website') || ''),
    lang: state.lang,
    optionKeys: [...state.optionKeys],
    passCountries: state.selectedProduct.g === 'pass'
      ? [...new Set(state.passportPersonCountries.flatMap((codes) => (Array.isArray(codes) ? codes : []).filter((code) => code && code !== 'OTHER')))]
      : [],
    passPersonCountries: state.selectedProduct.g === 'pass' ? state.passportPersonCountries.map((codes) => [...codes]) : [],
    otherCountry: state.selectedProduct.g === 'pass' && state.selectedCountries.includes('OTHER') ? String(formData.get('otherCountry') || '').trim() : '',
    surveyKeys: [...state.surveyKeys],
    eventCategory: state.selectedProduct.g === 'biz' ? state.eventCategory : '',
    businessDetails: state.selectedProduct.g === 'biz'
      ? [eventCategoryLabel ? `[행사유형: ${eventCategoryLabel}]` : '', businessDetailsText].filter(Boolean).join('\n')
      : '',
    businessMode: isGenericBusinessProduct(state.selectedProduct) ? state.businessMode : '',
    businessHours: isGenericBusinessProduct(state.selectedProduct) ? Number(state.businessHours || 2) : '',
    businessVideoEdit: isGenericBusinessProduct(state.selectedProduct) ? state.businessVideoEdit : '',
    businessAddonKeys: isGenericBusinessProduct(state.selectedProduct) ? [...state.businessAddonKeys] : [],
    location: needsBookingLocation() ? getBookingPlace() : '',
    videoFormat: SNAP_VIDEO[state.selectedProduct.id] ? state.videoFormat : '',
    marketing: !isPass && formData.get('marketing') === 'on',
    gdprConsent: formData.get('gdprConsent') === 'on',
    aiConsent: false,
    ...getContractSubmissionData(formData),
    businessInvoiceNeeded: businessInvoice.needed,
    businessCompanyName: businessInvoice.companyName,
    businessCompanyAddress: businessInvoice.companyAddress,
    businessVatId: businessInvoice.vatId,
    businessInvoiceEmail: businessInvoice.invoiceEmail,
    businessInvoiceRef: businessInvoice.reference,
    isReturn: !isPass && !!state.returnEligible,
    ageGroup: state.selectedProduct.g === 'prof' ? state.ageGroup : 'adult',
    babyType: getActiveBabyType(state.selectedProduct),
    siblingCount: getActiveSiblingCount(state.selectedProduct),
    bgColors: [...state.bgColors],
    passAddon: (state.selectedProduct.g === 'prof' || state.selectedProduct.g === 'stud') && !!els.passAddonToggle?.checked,
    passAddonPeople: Number(els.passAddonPeople?.value || 1),
    slotRecommendationStatus: state.selectedSlotMeta?.status || '',
    slotConfirmationMode: state.selectedSlotMeta?.confirmationMode || '',
    slotFastConfirm: state.selectedSlotMeta?.fastConfirm ? 'Y' : 'N',
    slotDistanceMin: state.selectedSlotMeta?.distanceMin || '',
    slotAnchorWindow: state.selectedSlotMeta?.anchorWindow || '',
    gutschein: (() => {
      const gs = getActiveGutschein();
      return gs ? { code: gs.code, holdToken: gs.holdToken } : null;
    })(),
    prizeCode: getActivePrize()?.code || ''
  };
  if (!payload.name || !payload.phone || !payload.email) {
    setBanner(getCopy().invalidForm, 'error');
    return;
  }
  if (!isPersonName(payload.name)) {
    setBanner(NAME_RULE_TEXT[state.lang] || NAME_RULE_TEXT.ko, 'error');
    return;
  }
  if (state.selectedProduct.g === 'pass' && !hasPassportCountrySelections()) {
    setBanner(getCopy().countryRequired, 'error');
    return;
  }
  const userMemo = String(formData.get('memo') || '').trim();
  const passMemoPrefix = buildPassportMemoPrefix();
  payload.memo = [passMemoPrefix, userMemo].filter(Boolean).join('\n');
  if (requiresExplicitBabyBirthdayType(state.selectedProduct)) {
    setBanner(
      state.lang === 'en'
        ? 'Please choose whether this is a 100-day session or a 1st birthday session.'
        : state.lang === 'de'
          ? 'Bitte wählen Sie, ob es ein 100-Tage- oder 1. Geburtstags-Shooting ist.'
          : '백일 촬영인지 돌 촬영인지 선택해 주세요.',
      'error'
    );
    return;
  }
  if (state.selectedProduct.g === 'prof' && state.ageGroup === 'baby' && isBabyBirthdayType(state.babyType) && !payload.babyName) {
    setBanner(
      state.lang === 'en'
        ? 'Please enter the baby name for the 100-day / 1st birthday session.'
      : state.lang === 'de'
          ? 'Bitte geben Sie den Babynamen für das 100-Tage-/1. Geburtstags-Shooting ein.'
          : '백일/돌 촬영은 아기 이름을 입력해 주세요.',
      'error'
    );
    return;
  }
  if (state.surveyKeys.includes('baby') && !payload.babyName) {
    setBanner(
      state.lang === 'en'
        ? 'Please enter the baby name for the baby / birthday session.'
        : state.lang === 'de'
          ? 'Bitte geben Sie den Babynamen für das Baby-/Geburtstags-Shooting ein.'
          : '백일/돌 촬영은 아기 이름을 입력해 주세요.',
      'error'
    );
    return;
  }
  if (needsBookingLocation(state.selectedProduct) && !payload.location) {
    setBanner(getLocationRequiredText(), 'error');
    return;
  }
  if (state.selectedProduct.g === 'biz' && !businessDetailsText) {
    setBanner(
      state.lang === 'en'
        ? 'Please describe the event details before submitting.'
        : state.lang === 'de'
          ? 'Bitte beschreiben Sie das Event vor dem Absenden.'
          : '행사 상세 내용을 입력해 주세요.',
      'error'
    );
    return;
  }
  if (businessInvoice.needed && (!businessInvoice.companyName || !businessInvoice.companyAddress)) {
    setBanner(getCopy().businessInvoiceRequired, 'error');
    return;
  }
  if (businessInvoice.invoiceEmail && !/\S+@\S+\.\S+/.test(businessInvoice.invoiceEmail)) {
    setBanner(getCopy().businessInvoiceEmailInvalid, 'error');
    return;
  }
  if (!payload.contract_terms_accepted || !payload.privacy_terms_accepted) {
    setBanner(getCopy().consentRequired, 'error');
    return;
  }
  if (needsReshootingConsent(state.selectedProduct) && !els.reshootingConsent?.checked) {
    setBanner(
      state.lang === 'en'
        ? 'Please agree to the reshooting policy.'
        : state.lang === 'de'
          ? 'Bitte stimmen Sie der Nachshooting-Richtlinie zu.'
          : '재촬영 약관에 동의해 주세요.',
      'error'
    );
    // 체크박스가 세 단계 앞(스텝2)에 있어 배너만으로는 못 찾는다 — 데려가서 보여준다
    try {
      const field = document.getElementById('reshootingField');
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field?.animate(
        [{ boxShadow: '0 0 0 3px rgba(181,76,45,.55)' }, { boxShadow: '0 0 0 0 rgba(181,76,45,0)' }],
        { duration: 1600, iterations: 2 }
      );
    } catch (e) {}
    return;
  }
  if (needsEarlyStartConsent(state.selectedProduct) && !els.earlyStartConsent?.checked) {
    setBanner(getCopy().earlyStartMissing, 'error');
    try { document.getElementById('earlyStartGroup')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    return;
  }
  if (isHomeShoot()) payload.memo = `[홈스냅] ${payload.memo}`.trim();   // 장소 칸에는 주소만 — 집이라는 것은 요청사항 머리에
  if (payload.babyName) {
    payload.memo = `[아기 이름: ${payload.babyName}] ${payload.memo}`.trim();
  }
  // 재촬영 동의는 클라이언트 게이트뿐이라 서버에 흔적이 없었다 — 분쟁 대비 메모에 굳힌다
  if (needsReshootingConsent(state.selectedProduct) && els.reshootingConsent?.checked) {
    payload.memo = `[재촬영약관동의] ${payload.memo}`.trim();
  }
  // 손님이 고른 사진 링크는 요청사항 끝에 한 줄로 — 확인 메일에도 실리므로 이름표는 손님 언어로 적는다
  const refLinks = wantsReference() ? String(formData.get('refLinks') || '').trim().replace(/\s+/g, ' ') : '';
  if (refLinks) payload.memo = `${payload.memo}\n${getCopy().refTag}: ${refLinks}`.trim();
  els.submitBtn.disabled = true;
  els.submitBtn.textContent = getCopy().submitLoading;
  try {
    const result = await submitBooking(payload, payload.requestId);
    if (state.prize) {
      state.prize = null;
      const box = document.getElementById('gutscheinResult');
      if (box) { box.hidden = false; box.className = 'gutschein-result is-applied'; box.innerHTML = `<div class="gs-line">${escapeHtml(gutscheinMsg().prizeConsumed)}</div>`; }
    }
    if (state.gutschein) {
      // 제출 성공 → 서버에서 최종 확정됨. hold 해제 호출 없이 정리만.
      stopGutscheinCountdown();
      state.gutschein = null;
      renderGutscheinResult(result?.gutschein && result.gutschein.ok === false ? 'error' : 'consumed');
    }
    renderSubmitResult(payload, result);
    setBanner(getCopy().submitDone, 'success');
    state.bookingRequestId = null;
    els.form.elements.memo.defaultValue = document.getElementById('gutscheinCodeInput').defaultValue = '';   // 이어 온 것은 이 예약에 썼다
    els.form.reset();
    state.selectedSlot = '';
    state.selectedSlotMeta = null;
    syncConditionalFields();
    renderReview();
    renderContractPriceSummary();
    updateSubmitState();
  } catch (error) {
    console.error(error);
    if (/Duplicate submission/i.test(String(error?.message || ''))) {
      // 직전 제출이 실제로는 접수됐는데 응답만 유실된 경우 — 오류가 아니라 안내로
      setBanner(state.lang === 'en'
        ? 'This request was already received. Please check your email for the confirmation.'
        : state.lang === 'de'
          ? 'Diese Anfrage ist bereits eingegangen. Bitte prüfen Sie Ihre E-Mail.'
          : '이미 접수된 요청입니다. 확인 메일을 확인해 주세요. 메일이 없으면 잠시 후 다시 시도해 주세요.', 'notice');
      state.bookingRequestId = null;
    } else {
      /* 서버가 명시적으로 거절한 제출(마감된 시간·동시 처리 중·검증 실패)은 성립하지 않았다.
         같은 requestId 를 들고 다시 보내면 서버 중복가드에 걸려 "이미 접수됨" 이 떴다 — 예약은 없는데(2026-09-13).
         서버도 실패 시 키를 되돌려 주지만, 여기서도 새 시도로 취급해 두 겹으로 막는다.
         TIMEOUT·NETWORK 는 서버에 닿았을 수 있으니 requestId 를 유지한다(중복 예약 방지가 우선). */
      if (error?.code === 'SERVER') state.bookingRequestId = null;
      setBanner(`${getCopy().submitFail}: ${errText(error)}`, 'error');
    }
  } finally {
    els.submitBtn.textContent = getSubmitLabel();
    updateSubmitState();
    renderReturnNotice();
    syncSelectAllRequired();
  }
}

/* 버튼은 느슨한 정규식으로 켜졌는데 브라우저 자체 type=email 검사가 제출을 막으면
   onSubmit 이 아예 안 불려 배너·로그 없이 "눌러도 안 됨"이 된다 — 둘을 같은 기준으로 맞춘다(2026-12-14 오경준). */
function isEmailFieldValid(email) {
  return /\S+@\S+\.\S+/.test(email) && els.form?.elements?.email?.validity?.valid !== false;
}

/* 이름 칸 바로 아래 안내 — 칸을 떠날 때(left) 켜고, 고치면 바로 끈다. */
function syncNameWarn(left) {
  const input = els.form?.elements?.name;
  const warn = document.getElementById('nameWarn');
  if (!input || !warn) return;
  const bad = !!input.value.trim() && !isPersonName(input.value);
  if (!left && bad) return;
  warn.textContent = bad ? (NAME_RULE_TEXT[state.lang] || NAME_RULE_TEXT.ko) : '';
  warn.style.display = bad ? 'block' : 'none';
  input.setAttribute('aria-invalid', String(bad));
}

/* 평소 안내('날짜를 확인해 주세요' 등)는 제목과 아래 막대가 대신한다 — 화면에는 오류와 꼭 읽어야 하는 말(notice)만 띄운다. */
function setBanner(message, variant) {
  els.banner.textContent = message;
  els.banner.className = `banner ${variant}`;
  document.getElementById('note')?.classList.toggle('on', variant === 'error' || variant === 'notice');
}

function clearSubmitResult() {
  if (!els.resultBox) return;
  els.resultBox.hidden = true;
  els.resultBox.innerHTML = '';
  els.successPanel?.classList.add('hidden-step');
  els.hero?.classList.remove('hidden-step');
  Object.values(els.stepPanels).forEach((panel) => panel?.classList.remove('hidden-step'));
  syncHeroIntroPanels();
}

function resetBookingFlow() {
  clearSubmitResult();
  state.activeStep = 1;
  state.selectedGroup = '';
  state.bizTrack = '';
  state.tileKey = '';
  state.siblingCount = 0;
  state.snapPlace = '';
  state.videoFormat = '';
  state.selectedProduct = null;
  state.selectedDate = '';
  state.selectedSlot = '';
  state.selectedSlotMeta = null;
  state.showAllSlots = false;
  state.selectedCountries = [];
  state.passportPersonCountries = [];
  state.optionKeys = [];
  state.surveyKeys = [];
  state.ageGroup = 'adult';
  state.babyType = 'infant';
  state.bgColors = [];
  state.businessMode = 'photo';
  state.businessHours = '2';
  state.businessVideoEdit = 'raw';
  state.businessAddonKeys = [];
  state.eventCategory = '';
  state.quote = null;
  state.returnEligible = false;
  state.returnNoticeToken += 1;
  if (state.returnNoticeTimer) clearTimeout(state.returnNoticeTimer);
  els.form.reset();
  els.generalPeople.value = '1';
  els.generalPeopleCustom?.classList.add('hidden-field');
  els.generalPeopleCustom && (els.generalPeopleCustom.value = '');
  resetPassAddon();
  renderGroups();
  renderProducts([]);
  renderPassportPanel();
  renderPassportCountries();
  renderSurveyChips();
  renderAgeChips();
  renderBabyTypeChips();
  renderGeneralPanel();
  renderProductDetail();
  renderReview();
  clearCalendarSelection();
  syncConsentVisibility();
  syncStepPanels();
  setBanner(getCopy().initSuccess, 'success');
  window.scrollTo(0, 0);
}

// 독일어 성공 가이드 — 그룹별 핵심 안내 (한/영 상세 가이드의 컴팩트 독일어판)
/* 돌상·백일상 + 아기 한복 안내. ko/en/de 한 곳에서 만든다 — 예전엔 한국어만 상세하고
   영어는 한 줄, 독일어는 아예 없었다(독일어 성공화면이 별도 함수라 이 블록이 안 붙었다).
   무료 범위: 돌상은 프로필 프로페셔널부터, 스튜디오는 전 상품. 야외·홈 스냅은 상차림 없음(사장님 2026-12-10).
   한복은 아기 촬영 전부 무료 대여지만 **스튜디오 내 착용만** — 외부 반출이 안 되므로
   야외·홈 스냅은 고객이 직접 준비해야 한다. */
const SNAP_NO_TABLE_LEAD = (era27) => ({
  ko: '야외·홈 스냅에는 상차림(돌상/백일상)이 <b>포함되지 않습니다</b>. 상은 직접 준비해 주시거나 협력업체를 이용해 주세요. '
    + (era27 ? '무료 상차림·아기 한복은 <b>\'백일 · 돌\' 스튜디오 상품</b>에만 포함됩니다.' : '무료 상차림을 원하시면 <b>스튜디오 촬영</b>으로 예약해 주세요.'),
  en: 'The dol / 100-day table setup is <b>not included</b> in outdoor and home snap sessions. Please bring your own or use one of our partners. '
    + (era27 ? 'The free table setup and baby hanbok come only with the <b>100 Days & 1st Birthday studio packages</b>.' : 'For the free table setup, please book a <b>studio session</b>.'),
  de: 'Bei Outdoor- und Home-Shootings ist der Dol-/100-Tage-Tisch <b>nicht enthalten</b>. Bitte bringen Sie ihn selbst mit oder nutzen Sie einen unserer Partner. '
    + (era27 ? 'Kostenloser Tischaufbau und Baby-Hanbok gibt es nur in den <b>Studio-Paketen zum 100. Tag & 1. Geburtstag</b>.' : 'Für den kostenlosen Tischaufbau buchen Sie bitte ein <b>Studio-Shooting</b>.')
});
function buildDolTableGuideHtml(product, lang, hasBabyBirthday) {
  const g = String(product?.g || '');
  const line = isBabyLineProduct(product);
  if (!(hasBabyBirthday || line) || !(g === 'stud' || g === 'snap' || g === 'prof')) return '';
  /* 2027 예약부터 상차림·한복 무료 = 백일·돌 라인만(서버 _dolIncluded_ 와 같은 규칙). 2026 은 옛 규칙. */
  const era27 = hasBabyLineProducts();
  const dolFree = line || (!era27 && g !== 'snap' && (g !== 'prof' || product.id === 'pp'));
  const hanbokFree = line || (!era27 && (g === 'stud' || g === 'prof'));   // 스튜디오 촬영에서만 대여 가능
  const L = lang === 'de' ? 'de' : lang === 'en' ? 'en' : 'ko';
  const T = {
    ko: {
      title: dolFree ? '돌상/백일상 무료 셋팅 안내' : '돌상/백일상 셋팅 안내',
      lead: (dolFree ? '돌상/백일상은 기본 구성으로 무료 셋팅해 드립니다.' : (era27 ? '무료 상차림·아기 한복은 <b>\'백일 · 돌\' 상품</b>(아기 단독·베이직·플러스)에만 포함됩니다. 현재 선택하신 상품에는 포함되지 않으니, 원하시면 백일·돌 상품으로 예약해 주세요.' : '무료 돌상/백일상 셋팅은 <b>프로필 Professional 이상</b> 상품부터 제공됩니다. 현재 선택하신 상품에는 포함되지 않으니, 돌상/백일상을 원하시면 프로필 Professional 이상으로 예약해 주세요.')) + ' 기본 셋팅은 촬영용 연출 목적이며 음식 제공이나 식사 형태의 돌잔치는 포함되지 않습니다.',
      incT: '포함 항목',
      inc: ['돌상 테이블 기본 구성 및 소품 연출', '배경과 톤에 맞춘 기본 배치']
        .concat(hanbokFree ? ['<b>아기 한복 무료 대여</b>: 스튜디오 안에서 착용하며, 외부 반출은 어렵습니다'] : []),
      brgT: '준비해 오시면 좋은 항목',
      brg: (hanbokFree
        ? ['의상 1~2벌, 신발, 머리띠/헤어 소품', '한복 안에 입을 <b>흰색 이너</b>']
        : ['아기 한복: 야외·홈 촬영은 대여가 어려워 직접 준비해 주세요', '의상 1~2벌, 신발, 머리띠/헤어 소품'])
        .concat(['원하실 경우 떡, 케이크, 과일 같은 실제 음식', '돌잡이 소품이나 의미 있는 개인 소품']),
      noteT: '사전 요청 및 유의사항',
      note: ['원하시는 스타일이 있다면 참고 이미지 1~3장을 미리 보내주세요.', '특정 색감/테마가 있으면 예약 시 알려주시면 맞춰 준비합니다.', '특수 테마, 대형 장식, 풍선/꽃장식, 맞춤 제작 소품은 추가 비용이 발생할 수 있습니다.', '셋팅을 위해 촬영 당일 10분 일찍 도착해 주시면 좋습니다.']
    },
    en: {
      title: dolFree ? 'Dol / 100-Day Table, included' : 'Dol / 100-Day Table Setup',
      lead: (dolFree ? 'A dol / 100-day table setup is included at no extra cost.' : (era27 ? 'The free table setup and baby hanbok come only with the <b>100 Days & 1st Birthday packages</b>. They are not part of the package you selected. Please book one of those packages if you would like them.' : 'The free dol / 100-day table setup is included from <b>Profile Pro</b> upwards. It is not part of the package you selected. Please book Profile Pro or above if you would like it.')) + ' The setup is styled for photography; catering or a full birthday banquet is not included.',
      incT: 'Included',
      inc: ['Table setup with basic props and styling', 'Arrangement matched to the backdrop and tone']
        .concat(hanbokFree ? ['<b>Baby hanbok rental, free of charge</b>: worn at the studio; it cannot be taken off site'] : []),
      brgT: 'Good to bring',
      brg: (hanbokFree
        ? ['1-2 outfits, shoes, headband or hair accessories', 'A <b>white inner layer</b> to wear under the hanbok']
        : ['A baby hanbok. Rentals cannot leave the studio, so please bring your own for outdoor and home sessions', '1-2 outfits, shoes, headband or hair accessories'])
        .concat(['Real food such as rice cake, cake or fruit, if you would like it', 'Doljabi items or personal keepsakes']),
      noteT: 'Requests and notes',
      note: ['Send 1-3 reference images beforehand if you have a style in mind.', 'Tell us about a specific color or theme when you book and we will prepare accordingly.', 'Special themes, large decorations, balloon or floral styling and custom-made props may cost extra.', 'Please arrive about 10 minutes early so we can finish the setup.']
    },
    de: {
      title: dolFree ? 'Dol- / 100-Tage-Tisch, inklusive' : 'Dol- / 100-Tage-Tisch',
      lead: (dolFree ? 'Die Dekoration für den Dol- bzw. 100-Tage-Tisch ist ohne Aufpreis enthalten.' : (era27 ? 'Kostenloser Tischaufbau und Baby-Hanbok gehören nur zu den <b>Paketen zum 100. Tag & 1. Geburtstag</b>. In Ihrem gewählten Paket sind sie nicht dabei. Bitte buchen Sie eines dieser Pakete, wenn Sie sie möchten.' : 'Der kostenlose Dol- / 100-Tage-Tisch ist ab <b>Profil Pro</b> enthalten. In Ihrem gewählten Paket ist er nicht dabei. Bitte buchen Sie Profil Pro oder ein größeres Paket, wenn Sie ihn möchten.')) + ' Die Dekoration dient der Aufnahme; Catering oder ein vollständiges Festessen sind nicht enthalten.',
      incT: 'Enthalten',
      inc: ['Tischdekoration mit Grundausstattung und Requisiten', 'Abstimmung auf Hintergrund und Bildton']
        .concat(hanbokFree ? ['<b>Kostenloser Hanbok-Verleih für das Kind</b>: Tragen im Studio; eine Mitnahme nach außen ist nicht möglich'] : []),
      brgT: 'Bitte mitbringen',
      brg: (hanbokFree
        ? ['1-2 Outfits, Schuhe, Haarband oder Haarschmuck', 'Ein <b>weißes Innenteil</b> für unter den Hanbok']
        : ['Einen Hanbok für das Kind. Leihstücke dürfen das Studio nicht verlassen, bringen Sie für Outdoor- und Home-Shootings bitte einen eigenen mit', '1-2 Outfits, Schuhe, Haarband oder Haarschmuck'])
        .concat(['Auf Wunsch echte Speisen wie Reiskuchen, Kuchen oder Obst', 'Doljabi-Gegenstände oder persönliche Erinnerungsstücke']),
      noteT: 'Wünsche und Hinweise',
      note: ['Senden Sie uns vorab 1-3 Referenzbilder, wenn Sie eine bestimmte Vorstellung haben.', 'Nennen Sie uns bei der Buchung Ihre Wunschfarben oder Ihr Thema. Wir bereiten es entsprechend vor.', 'Besondere Themen, große Dekorationen, Ballon- oder Blumenschmuck und Sonderanfertigungen können Mehrkosten verursachen.', 'Bitte kommen Sie rund 10 Minuten früher, damit wir den Aufbau fertigstellen können.']
    }
  }[L];
  const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
  return `
    <section class="result-guide-box">
      <h4 class="result-guide-title">${T.title}</h4>
      <div class="result-guide-body">
        <p>${g === 'snap' && !dolFree ? SNAP_NO_TABLE_LEAD(era27)[L] : T.lead}</p>
        ${dolFree ? `<h5>${T.incT}</h5>${ul(T.inc)}` : ''}
        <h5>${T.brgT}</h5>${ul(T.brg)}
        <h5>${T.noteT}</h5>${ul(T.note)}
      </div>
    </section>
  `;
}

/* 출장 촬영(야외·홈스냅·웨딩·행사)의 완료 화면 — 스튜디오 주소·주차 대신 적어 준 장소를 보여 준다(사장님 2026-12-30). 스튜디오 촬영이면 빈 값. */
function buildMeetingPlaceHtml(product, location) {
  if (!needsBookingLocation(product)) return '';
  const [title, wish] = state.lang === 'de' ? ['Treffpunkt', 'Ihr Wunschort'] : state.lang === 'en' ? ['Meeting point', 'Your preferred location'] : ['만나는 장소', '희망 촬영 장소'];
  const label = isSnapCity(product) ? look().rows.where : isHomeShoot(product) ? look().place.homeLabel : wish;
  return `
    <section class="result-guide-box">
      <h4 class="result-guide-title">${title}</h4>
      <div class="result-guide-body">
        ${location ? `<p><b>${label}:</b> ${escapeHtml(location)}</p>` : ''}
        <p>${getVisitGuideList(product)[0]}</p>
      </div>
    </section>
  `;
}

function buildGermanSuccessGuideHtml(product) {
  const g = String(product?.g || '');
  const bullets = [];
  if (g === 'pass') {
    bullets.push('Ihre Passbilder werden direkt im Termin aufgenommen und in der Regel am selben Tag übergeben (E-Passbild-QR-Code für deutsche Dokumente, Ausdrucke je nach Land).');
    bullets.push('Bitte bringen Sie ggf. die Vorgaben Ihres Amts/Konsulats mit. Wir richten uns nach den aktuellen biometrischen Anforderungen.');
    bullets.push('Bezahlung bequem vor Ort (bar oder Karte).');
  } else if (g === 'wed') {
    bullets.push('Wir melden uns mit der Bestätigungs-E-Mail und stimmen Ablauf, Orte und Outfits mit Ihnen ab.');
    bullets.push('Die Buchung wird mit der Anzahlung verbindlich. Alle Details (Betrag, Bankverbindung) stehen in der Bestätigung.');
    bullets.push('Originale erhalten Sie innerhalb ca. 1 Woche, die finale Auswahl und Retusche 2–3 Wochen nach Ihrer Rückmeldung.');
  } else if (g === 'biz') {
    bullets.push('Ihre Anfrage ist eingegangen. Wir prüfen Termin und Umfang und melden uns kurzfristig mit der Bestätigung bzw. einem individuellen Angebot.');
    bullets.push('Ablauf, Ort und Ergebnisse (Fotos/Video) stimmen wir vor dem Termin gemeinsam ab.');
    bullets.push('Bei Fragen antworten Sie einfach auf die Bestätigungs-E-Mail.');
  } else {
    bullets.push('Sie erhalten in Kürze unsere Bestätigungs-E-Mail mit allen Details (' + (g === 'snap' ? 'Treffpunkt' : 'Adresse, Anfahrt') + ', ggf. Anzahlung).');
    bullets.push('Outfit-Tipps und Hinweise zur Vorbereitung finden Sie ebenfalls in der Bestätigung. Bei Kindern planen wir gern rund um Schlaf- und Essenszeiten.');
    if (!isVideoOnly(product)) bullets.push('Originale innerhalb ca. 1 Woche, finale retuschierte Bilder 2–3 Wochen nach Ihrer Auswahl.');
    if (SNAP_VIDEO[product?.id]) bullets.push('Das Highlight-Video und alle Originalclips bekommen Sie innerhalb von 3 Wochen nach dem Shooting als Download-Link.');
  }
  if (PRINT_INFO_GROUPS.has(g) && !isVideoOnly(product)) {
    bullets.push('Abzüge: Zusätzlich zu den enthaltenen Abzügen können Sie im Auswahlschritt weitere Größen bestellen (10×15cm, A4, A3, A3+ …). Preise pro Abzug sehen Sie auf der Buchungsseite unter „Weitere Abzüge: Größen und Preise“. Zustellung per Abholung im Studio oder per Post.');
  }
  bullets.push('Änderungen oder Fragen? Antworten Sie einfach auf unsere E-Mail oder schreiben Sie an studio.mean.de@gmail.com.');
  return `
    <section class="result-guide-box">
      <h4 class="result-guide-title">Nächste Schritte</h4>
      <div class="result-guide-body"><ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul></div>
    </section>
  `;
}

const PARTNER_CTA_COPY = {
  kakao: { ko: '카카오톡으로 바로 상담', en: 'Chat on KakaoTalk', de: 'Per KakaoTalk anfragen' },
  instagram: { ko: '인스타그램으로 문의', en: 'Message on Instagram', de: 'Per Instagram anfragen' },
  whatsapp: { ko: 'WhatsApp으로 문의', en: 'Message on WhatsApp', de: 'Per WhatsApp anfragen' },
  email: { ko: '메일로 문의', en: 'Send an email', de: 'Per E-Mail anfragen' },
  phone: { ko: '전화로 문의', en: 'Call', de: 'Anrufen' },
  web: { ko: '바로 상담하기', en: 'Get in touch', de: 'Kontakt aufnehmen' }
};
/* 아기 촬영에서만 붙는 한 줄. 무료 돌상·한복을 방금 안내해 놓고 바로 아래에 대여 업체를
   보여주면, 무료로 받을 수 있는 걸 돈 주고 빌리는 고객이 생긴다. 무료 범위는 위 안내가
   상품별로 이미 정확하므로 여기서 다시 쓰지 않고 그쪽을 가리킨다. */
const PARTNER_BABY_NOTE = {
  ko: '기본 돌상·백일상과 아기 한복은 위 안내대로 준비해 드립니다. 더 특별한 상차림이나 한복을 원하시는 분만 아래를 참고해 주세요.',
  en: 'The basic table setup and baby hanbok are covered as described above. The partners below are only for those who would like something more elaborate.',
  de: 'Die Grunddekoration und der Hanbok für das Kind sind wie oben beschrieben abgedeckt. Die folgenden Partner sind nur für alle gedacht, die sich etwas Aufwendigeres wünschen.'
};
const PARTNER_BLOCK_COPY = {
  title: { ko: '함께 준비하시면 좋은 곳', en: 'Recommended partners', de: 'Empfohlene Partner' },
  note: {
    ko: 'Studio mean은 소개만 드리며 각 업체의 예약·결제에는 관여하지 않습니다.',
    en: 'Studio mean only makes the introduction and is not involved in each partner’s booking or payment.',
    de: 'Studio mean vermittelt lediglich den Kontakt und ist an Buchung oder Zahlung der Partner nicht beteiligt.'
  }
};

/* 협력업체 노출 조건 — 서버 buildPartnerMailBlockHtml_ 과 같은 규칙을 쓴다.
   'baby' 토큰은 백일·돌, 나머지는 itemGroup 또는 상품 id 매칭. */
function getPartnersForSuccess(payload) {
  const partners = Array.isArray(state.init?.partners) ? state.init.partners : [];
  const product = state.selectedProduct;
  if (!partners.length || !product) return [];
  const group = String(product.g || '').toLowerCase();
  const productId = String(product.id || '').toLowerCase();
  /* 상품명 텍스트도 본다 — 서버(partnerContextFrom_)와 같은 규칙. 돌잔치/가족파티(dolp)처럼
     설문 없이 상품 자체가 돌·백일인 경우를 성공화면과 메일이 똑같이 잡게 하기 위함. */
  const productText = [product.nameKo, product.nameEn, product.nameDe, product.id].filter(Boolean).join(' ');
  const isBaby = !!(
    payload.surveyKeys?.includes('baby') ||
    payload.babyType === 'baekil' ||
    payload.babyType === 'dol' ||
    /돌\s*촬영|돌상|돌잔치|백일|1st\s*Birthday|1\.\s*Geburtstag|100.?day/i.test(productText)
  );
  return partners.filter((p) => {
    const placements = Array.isArray(p.placements) ? p.placements : [];
    if (placements.length && !placements.includes('success')) return false;
    const groups = Array.isArray(p.groups) ? p.groups : [];
    return groups.some((t) => (t === 'baby' ? isBaby : t === group || (!!productId && t === productId)));
  });
}

/* 상품 상세의 한 줄 안내 — "드레스·메이크업이 포함인가요?" 문의를 줄이는 목적.
   여기는 아직 **결정 단계**라 링크를 걸지 않는다(예약을 방해하지 않는다). 실제 소개는
   예약을 마친 뒤 성공 화면과 메일에서 한다. */
/* 프로필 Basic/Business 상세의 한 줄 — 돌상/백일상 셋팅은 프로페셔널부터라는 것을 **고르는 단계**에서 알린다.
   성공 화면·메일과 같은 규칙(사장님 확인 2026-09-05). 상품설정 시트 문구는 안 건드린다. */
function getDolHint(product) {
  if (product && hasBabyLineProducts() && !isBabyLineProduct(product) && ['prof', 'stud', 'snap'].includes(String(product.g || '')) && product.id !== 'sib') {
    const next = {
      ko: '상차림·아기 한복 무료는 \'백일 · 돌\' 상품에만 포함됩니다.',
      en: 'The free table setup and baby hanbok come only with the 100 Days & 1st Birthday packages.',
      de: 'Kostenloser Tischaufbau und Baby-Hanbok nur in den Paketen zum 100. Tag & 1. Geburtstag.'
    };
    return next[state.lang === 'en' || state.lang === 'de' ? state.lang : 'ko'];
  }
  if (!product || String(product.g || '') !== 'prof' || product.id === 'pp') return '';
  const copy = {
    ko: '돌상과 백일상은 프로필 Professional부터 무료로 차려 드립니다. 이 구성에는 포함되지 않습니다.',
    en: 'The table setup for 100 days or the first birthday is free from Profile Pro upward. It is not part of this package.',
    de: 'Die Tischdeko zum 100. Tag oder 1. Geburtstag ist ab Profil Pro kostenlos dabei. In diesem Paket ist sie nicht enthalten.'
  };
  const lang = state.lang === 'en' || state.lang === 'de' ? state.lang : 'ko';
  return copy[lang];
}

function getPartnerHintHtml(product) {
  if (!product) return '';
  const g = String(product.g || '').toLowerCase();
  if (!['wed', 'prof', 'stud', 'snap'].includes(g)) return '';
  const copy = {
    ko: '헤어·메이크업과 드레스, 꽃 장식은 촬영에 포함되지 않습니다. 예약을 마치시면 함께 준비하기 좋은 협력업체를 안내해 드립니다.',
    en: 'Hair styling, makeup, dresses, and flowers are not included. After booking, we can recommend partners.',
    de: 'Hairstyling, Make-up, Kleider und Blumen sind nicht im Preis enthalten. Nach der Buchung empfehlen wir Ihnen gern passende Partner.'
  };
  const lang = state.lang === 'en' || state.lang === 'de' ? state.lang : 'ko';
  return `<p class="fine">${escapeHtml(copy[lang])}</p>`;
}

function buildPartnerSectionHtml(payload) {
  const list = getPartnersForSuccess(payload);
  if (!list.length) return '';
  const lang = state.lang === 'en' || state.lang === 'de' ? state.lang : 'ko';
  const p = state.selectedProduct;
  const babyText = [p?.nameKo, p?.nameEn, p?.nameDe, p?.id].filter(Boolean).join(' ');
  const isBabyCtx = !!(payload.surveyKeys?.includes('baby') || payload.babyType === 'baekil' || payload.babyType === 'dol'
    || /돌\s*촬영|돌상|돌잔치|백일|1st\s*Birthday|1\.\s*Geburtstag|100.?day/i.test(babyText));
  /* 무료 제공이 있는 스튜디오 계열에서만 붙인다 — 돌잔치 출장(biz)은 고객이 직접 준비한다. */
  const babyNote = (isBabyCtx && ['stud', 'prof'].includes(String(p?.g || ''))   // 스냅 = 상차림 없음
     && (!hasBabyLineProducts() || isBabyLineProduct(p)))   // 2027 = 라인만 무료
    ? `<p class="partner-note" style="margin:0 0 10px;">${escapeHtml(PARTNER_BABY_NOTE[lang])}</p>` : '';
  const rows = list.map((p) => {
    const desc = (lang === 'en' ? p.descEn : lang === 'de' ? p.descDe : p.descKo) || p.descKo || '';
    const meta = [p.langs ? (lang === 'ko' ? `상담 ${p.langs}` : p.langs) : '', p.area].filter(Boolean).join(' · ');
    /* 메신저와 인스타를 모두 건다. 웹은 원본 URL 을 바로 열고(지연 0) 핑만 뒤따라 보낸다. */
    const links = Array.isArray(p.links) && p.links.length
      ? p.links
      : (p.url ? [{ slot: 'chat', kind: p.linkKind || 'web', url: p.url }] : []);
    const ctas = links.map((l) => {
      const label = (PARTNER_CTA_COPY[l.kind] || PARTNER_CTA_COPY.web)[lang];
      return `<a class="partner-cta" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" data-partner-id="${escapeHtml(p.id)}" data-partner-link="${escapeHtml(l.kind)}">${escapeHtml(label)}</a>`;
    }).join('<span class="partner-sep">|</span>');
    return `
      <div class="partner-item">
        <div class="partner-name">${escapeHtml(p.name)}${meta ? `<span class="partner-meta">${escapeHtml(meta)}</span>` : ''}</div>
        ${desc ? `<div class="partner-desc">${escapeHtml(desc)}</div>` : ''}
        <div class="partner-ctas">${ctas}</div>
      </div>
    `;
  }).join('');
  return `
    <section class="result-guide-box">
      <h4 class="result-guide-title">${PARTNER_BLOCK_COPY.title[lang]}</h4>
      <div class="result-guide-body">
        ${babyNote}
        ${rows}
        <p class="partner-note">${PARTNER_BLOCK_COPY.note[lang]}</p>
      </div>
    </section>
  `;
}

/* 예약 퍼널 집계(방문 → 상품선택 → 접수)와 협력업체 블록 노출 — 페이지 로드당 종류별 1회.
   기기에는 아무것도 저장하지 않는다(쿠키·스토리지 없음). 조회는 erp-agent site-funnel-stats. */
const funnelSent = new Set();
function pingFunnelOnce(kind, extra = {}) {
  const key = kind === 'lang_switch' ? `${kind}:${(extra.targets || []).join(',')}` : kind;
  if (funnelSent.has(key)) return;
  funnelSent.add(key);
  pingSiteEvent(kind, { lang: state.lang || '', itemGroup: state.selectedProduct?.g || state.selectedGroup || '', ...extra });
}

/* 클릭 집계는 위임으로 한 번만 건다. 링크는 target=_blank 로 바로 열리고, 핑은 뒤따라간다 —
   기다리지 않으므로 체감 지연이 없다. */
document.addEventListener('click', (event) => {
  const link = event.target?.closest?.('a.partner-cta[data-partner-id]');
  if (!link) return;
  pingPartnerClick({
    partnerId: link.getAttribute('data-partner-id'),
    linkKind: link.getAttribute('data-partner-link') || '',
    source: 'web',
    lang: state.lang || '',
    itemGroup: state.selectedProduct?.g || ''
  });
});

function getSuccessGuideHtml(payload) {
  const deBaby = payload.surveyKeys?.includes('baby') || payload.babyType === 'baekil' || payload.babyType === 'dol';
  if (state.lang === 'de') return buildGermanSuccessGuideHtml(state.selectedProduct)
    + buildMeetingPlaceHtml(state.selectedProduct, payload.location)
    + buildDolTableGuideHtml(state.selectedProduct, 'de', deBaby)
    + buildPartnerSectionHtml(payload);
  const product = state.selectedProduct;
  if (!product) return '';
  const isKo = state.lang === 'ko';
  const hasBabyBirthday = payload.surveyKeys?.includes('baby') || payload.babyType === 'baekil' || payload.babyType === 'dol';
  const sections = [];

  if (product.g === 'pass') {
    sections.push(`
      <section class="result-guide-box">
        <h4 class="result-guide-title">${isKo ? (hasBabyBirthday ? '영유아 여권 / 비자사진 촬영 조건 안내' : '[예약 안내] 한국 여권 & 독일 비자(E-passbild) 촬영') : 'Passport / Visa Shoot Guide'}</h4>
        <div class="result-guide-body">
          ${isKo ? (hasBabyBirthday ? `
            <p>아기는 눕힌 상태에서 밝은 단색 배경으로 촬영하며, 한국 여권과 독일 비자 규정을 함께 맞춰 진행합니다.</p>
            <ul>
              <li>얼굴은 정면으로, 눈은 떠 있어야 하며 손이나 그림자가 얼굴을 가리면 안 됩니다.</li>
              <li>보호자 손, 옷, 그림자는 사진에 보이면 안 되며 흰색 의상은 피해주세요.</li>
              <li>안경, 모자, 머리띠는 착용할 수 없습니다.</li>
              <li>영유아는 성인보다 규정이 일부 완화 적용되며, 자연스러운 표정도 허용 범위 안에서 촬영합니다.</li>
            </ul>
          ` : `
            <p>고객님, 예약을 환영합니다. 독일의 디지털 생체인식(E-passbild) 규정과 한국 여권 규정에 맞춰 안전하게 촬영해 드립니다.</p>
            <h5>[필독] 눈썹 노출 및 반려 주의</h5>
            <ul>
              <li>눈썹 전체가 보여야 합니다. 앞머리가 눈썹을 조금이라도 가리면 반려될 확률이 매우 높습니다.</li>
              <li>귀 노출은 필수는 아니지만 얼굴 윤곽 확인을 위해 가급적 권장드립니다.</li>
            </ul>
            <h5>촬영 전 체크리스트</h5>
            <ul>
              <li>흰색 상의나 연한 파스텔톤은 피하고, 진한 계열 상의를 추천드립니다.</li>
              <li>안경은 렌즈 반사나 테가 눈을 가릴 수 있어 벗고 촬영하는 것을 권장합니다. 렌즈는 투명 렌즈만 가능합니다.</li>
              <li>입을 다문 무표정으로 촬영하며, 유분기나 글리터는 매트하게 정리해 주세요.</li>
            </ul>
            <h5>유효기간 및 규격</h5>
            <ul>
              <li>촬영일로부터 6개월 사용 가능합니다.</li>
              <li>사진 규격은 35mm × 45mm, 얼굴 크기는 32~36mm 기준입니다.</li>
            </ul>
          `) : `
            <p>Please review the biometric passport / visa photo requirements before your visit.</p>
            <ul>
              ${hasBabyBirthday
                ? `<li>Infants are photographed lying down on a bright plain background.</li>
                   <li>No caregiver hands, clothes, or shadows may appear in the frame.</li>
                   <li>Eyes should stay open and white outfits or hair accessories are not recommended.</li>`
                : `<li>Keep eyebrows fully visible and avoid reflective glasses.</li>
                   <li>Neutral expression, closed mouth, and clear lenses only.</li>
                   <li>Infants are photographed lying down and no caregiver hands or shadows may appear.</li>`}
            </ul>
          `}
        </div>
      </section>
    `);
  }

  if (product.g === 'wed') {
    sections.push(`
      <section class="result-guide-box">
        <h4 class="result-guide-title">${isKo ? '프리웨딩 촬영 전 안내사항 (예약 확정 후)' : 'Pre-Wedding Preparation Guide'}</h4>
        <div class="result-guide-body">
          ${isKo ? `
            <h5>1) 촬영 목적/무드 사전 공유</h5>
            <p>원하시는 분위기와 사용 목적에 따라 촬영 구도와 보정 톤이 달라집니다. 레퍼런스 사진 1~5장이나 선호하는 색감이 있다면 미리 공유해 주세요.</p>
            <h5>2) 일정/로케이션(동선) 확인</h5>
            <ul>
              <li>촬영 날짜, 시작/종료 시간</li>
              <li>장소명과 이동 동선</li>
              <li>우천·강풍 시 대체 장소 여부</li>
            </ul>
            <p>야외 촬영은 보통 해 질 무렵 골든아워 시간대 결과가 가장 좋습니다.</p>
            <h5>3) 복장 가이드</h5>
            <ul>
              <li>크림/베이지/화이트 또는 네이비/블랙처럼 톤을 맞추면 훨씬 고급스럽게 보입니다.</li>
              <li>큰 로고, 강한 패턴, 잔줄무늬는 피해주세요.</li>
              <li>가능하다면 포멀 1벌 + 캐주얼 1벌처럼 2벌 구성을 추천드립니다.</li>
            </ul>
            <h5>4) 준비물 체크리스트</h5>
            <ul>
              <li>신부: 누브라/테이프, 누드톤 속옷, 여분 스타킹</li>
              <li>신랑: 검정/네이비 양말, 벨트, 가능 시 셔츠 여분</li>
              <li>이동용 편한 신발, 물, 간단 간식, 부케/반지/청첩장 같은 소품</li>
            </ul>
            <h5>5) 헤어·메이크업 안내</h5>
            <p>야외 촬영은 바람과 습기 영향이 있으니 헤어 스프레이, 핀, 수정 메이크업 용품을 함께 준비해 주세요. 원하시면 출장 헤어·메이크업 연결도 가능합니다.</p>
            <h5>6) 도착 권장 시간</h5>
            <p>촬영 시작 10~15분 전 도착을 권장드립니다. 지각 시 다음 일정에 따라 촬영 구성이 일부 조정될 수 있습니다.</p>
            <h5>7) 촬영 진행 방식</h5>
            <p>포즈, 표정, 시선은 모두 디렉션해 드리며, 핵심 컷부터 디테일 컷 순으로 자연스럽게 진행합니다.</p>
            <h5>8) 결과물/보정 안내</h5>
            <p>밝은 톤 또는 무드 톤으로 맞춤 보정해 드리며, 제공 장수와 원본 제공 여부는 예약하신 패키지 기준으로 진행됩니다.</p>
          ` : `
            <p>Please share references, outfit tones, and location flow before the shoot.</p>
            <ul>
              <li>1–5 reference images are helpful.</li>
              <li>Two outfits are recommended.</li>
              <li>Please arrive 10–15 minutes early.</li>
            </ul>
          `}
        </div>
      </section>
    `);
  }

  if (product.g === 'biz') {
    const business = isGenericBusinessProduct(product) ? (state.quote || getBusinessSelection()) : null;
    sections.push(`
      <section class="result-guide-box">
        <h4 class="result-guide-title">${isKo ? '행사/이벤트 촬영 안내' : 'Event Booking Guide'}</h4>
        <div class="result-guide-body">
          ${business ? (isKo ? `
            <p><b>${escapeHtml(business.businessLabel || business.label || '')}</b> 기준으로 예약이 접수되었습니다.</p>
            <h5>선택 내용</h5>
            <ul>
              <li>촬영 유형: ${escapeHtml(BUSINESS_MODE_META.find((item) => item.key === state.businessMode)?.label.ko || state.businessMode)}</li>
              <li>촬영 시간: ${escapeHtml(String(state.businessHours || 2))}시간</li>
              ${businessModeUsesVideo(state.businessMode) ? `<li>편집 옵션: ${escapeHtml((BUSINESS_VIDEO_EDIT_META.find((item) => item.key === state.businessVideoEdit)?.label.ko) || state.businessVideoEdit)}</li>` : ''}
              ${state.businessAddonKeys.length ? `<li>추가 요청: ${escapeHtml(state.businessAddonKeys.map((key) => BUSINESS_ADDON_META.find((item) => item.key === key)?.label.ko || key).join(', '))}</li>` : ''}
            </ul>
            <h5>제공 방식</h5>
            <ul>
              <li>최종 금액은 행사 목적, 진행 시간, 장소, 예상 인원, 납품 범위를 확인한 뒤 안내드립니다.</li>
              <li>사진은 원본/JPG 및 기본 색보정 범위를, 영상은 촬영/편집 범위를 확정 메일에서 정리합니다.</li>
              <li>SNS 숏폼, 긴급 납품, 자막/로고/BGM 요청은 일정과 사용 목적에 따라 개별 검토 후 안내드립니다.</li>
            </ul>
            <h5>예약 후 진행</h5>
            <ul>
              <li>행사 목적, 시작/종료 시간, 장소, 예상 인원, 필요한 결과물을 기준으로 최종 내용을 확인합니다.</li>
              <li>필요 시 이메일 또는 전화로 동선, 납품 일정, 추가 요청을 다시 조율합니다.</li>
              <li>긴급 납품이나 브랜드 삽입 요청은 확정 메일에서 최종 비용과 가능 여부를 안내드립니다.</li>
            </ul>
          ` : `
            <p><b>${escapeHtml(business.businessLabel || business.label || '')}</b> has been requested.</p>
            <ul>
              <li>${state.businessMode === 'video' ? 'Video production' : state.businessMode === 'hybrid' ? 'Photo + video coverage' : 'Event photography'} · ${escapeHtml(String(state.businessHours || 2))}${isKo ? '시간' : ' hours'}</li>
              <li>We will review the event purpose, timeline, location, guest count, deliverables, and any optional requests before sending the final quote.</li>
              <li>SNS short-form, rush delivery, and branding requests are confirmed after schedule and usage review.</li>
              <li>We may contact you again to coordinate timing, location flow, and delivery expectations.</li>
            </ul>
          `) : (isKo ? `
            <p><b>${escapeHtml(getProductLabel(product))}</b> 상품으로 예약이 접수되었습니다.</p>
            <ul>
              <li>사진과 영상은 택1 기준으로 진행됩니다.</li>
              <li>장소, 진행 시간, 피로연/파티 포함 여부를 확인한 뒤 최종 안내드립니다.</li>
              <li>상담 견적 상품은 세부 확인 후 이메일로 금액을 안내드립니다.</li>
            </ul>
          ` : `
            <p><b>${escapeHtml(getProductLabel(product))}</b> has been requested.</p>
            <ul>
              <li>Photo and video are offered as separate choices.</li>
              <li>We will confirm the location, schedule, and reception/party coverage after review.</li>
              <li>For custom quote packages, pricing will be sent by email after consultation.</li>
            </ul>
          `)}
        </div>
      </section>
    `);
  }

  const dolGuide = buildDolTableGuideHtml(product, isKo ? 'ko' : 'en', hasBabyBirthday);
  if (dolGuide) sections.push(dolGuide);

  if (PRINT_INFO_GROUPS.has(product.g) && !isVideoOnly(product)) {
    sections.push(`
      <section class="result-guide-box">
        <h4 class="result-guide-title">${isKo ? '사진 · 인화 진행 안내' : 'Photos and prints: what happens next'}</h4>
        <div class="result-guide-body">
          ${isKo ? `
            <p>촬영 이후는 이렇게 진행됩니다:</p>
            <ul>
              <li><b>사진 선택(셀렉)</b>: 촬영본 링크를 보내드리면 보정 받으실 사진을 고르세요.</li>
              <li><b>보정본 전달</b>: 선택하신 사진을 보정해 전달드립니다.</li>
              <li><b>인화</b>: 기본 포함분 외 추가 인화는 셀렉 때 사이즈(10×15cm · A4 · A3 · A3+ 등)와 수량을 정하시면 됩니다. 추가 단가는 예약 화면의 <b>인화 안내</b>에서 미리 확인하실 수 있어요.</li>
              <li><b>수령</b>: 스튜디오 픽업 또는 우편 중 선택. 인화가 완료되면 예약/발송 안내 링크를 보내드려요.</li>
            </ul>
          ` : `
            <p>After the shoot, the flow is:</p>
            <ul>
              <li><b>Photo selection</b>: we send your gallery link; pick the photos to retouch.</li>
              <li><b>Retouched finals</b>: we retouch your chosen photos and deliver them.</li>
              <li><b>Prints</b>: beyond the included prints, order extras at the selection step (10×15cm, A4, A3, A3+ …). Per-print prices are shown on the booking screen under <b>Print sizes &amp; prices</b>.</li>
              <li><b>Delivery</b>: studio pickup or post; we email a link once printing is finished.</li>
            </ul>
          `}
        </div>
      </section>
    `);
  }

  sections.push(buildMeetingPlaceHtml(product, payload.location) || `
    <section class="result-guide-box">
      <h4 class="result-guide-title">${isKo ? '오시는 길 / 주차 안내' : 'Arrival & Parking'}</h4>
      <div class="result-guide-body">
        ${isKo ? `
          <p><b>주소:</b> Holzweg-Passage 3, 61440 Oberursel<br><a href="https://maps.app.goo.gl/pVtCh1R4WWGUMfD67?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">Google Maps 열기</a></p>
          <p>도착하시면 2층에 스튜디오가 있습니다. <b>ALIN / Das Boots</b> 간판 밑 문으로 들어오셔서 계단을 올라오시면 됩니다. 찾기 어려우시면 연락 주세요.</p>
          <p><b>주차 안내</b><br>전용 주차장은 없으며 주변 길가 또는 파크하우스를 이용해 주세요.</p>
          <ul>
            <li><a href="https://maps.app.goo.gl/6JTrYv5p7cSSy5oY7?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">City Parkhaus</a></li>
            <li><a href="https://maps.app.goo.gl/AW4qzE7b9RmnnzZJ8?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">Parkhaus Altstadt</a></li>
            <li><a href="https://maps.app.goo.gl/S7zA3hEstWqhGhkUA" target="_blank" rel="noreferrer">Rathausparkplatz</a></li>
          </ul>
        ` : `
          <p>Holzweg-Passage 3, 61440 Oberursel<br><a href="https://maps.app.goo.gl/pVtCh1R4WWGUMfD67?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">Open in Google Maps</a></p>
          <p>The studio is on the 1st floor (one flight up) under the ALIN / Das Boots sign. If it is hard to find, please contact us and we can guide you.</p>
          <p><b>Parking</b><br>There is no dedicated parking lot. We recommend nearby street parking or one of the parking options below.</p>
          <ul>
            <li><a href="https://maps.app.goo.gl/6JTrYv5p7cSSy5oY7?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">City Parkhaus</a></li>
            <li><a href="https://maps.app.goo.gl/AW4qzE7b9RmnnzZJ8?g_st=com.google.maps.preview.copy" target="_blank" rel="noreferrer">Parkhaus Altstadt</a></li>
            <li><a href="https://maps.app.goo.gl/S7zA3hEstWqhGhkUA" target="_blank" rel="noreferrer">Rathausparkplatz</a></li>
          </ul>
        `}
      </div>
    </section>
  `);

  const partnerHtml = buildPartnerSectionHtml(payload);
  if (partnerHtml) sections.push(partnerHtml);

  return `<div class="result-guide-stack">${sections.join('')}</div>`;
}

function renderSubmitResult(payload, result) {
  const copy = getCopy();
  const totalPrice = result?.quote?.totalPrice ?? getEstimatedPrice();
  const quoteOnly = !!result?.quote?.isQuoteOnly || !!state.quote?.isQuoteOnly || isQuoteOnlyProduct(state.selectedProduct);
  const returnNote = result?.isReturn ? `<div class="result-note">${escapeHtml(copy.submitCardReturn)}</div>` : '';
  const successGuideHtml = getSuccessGuideHtml(payload);
  /* 접수 완료 화면 = 퍼널의 끝. 같은 화면에 실린 협력업체 블록도 노출 1회로 센다(재렌더는 다시 세지 않는다).
     GA4 이벤트는 동의한 방문자에게서만 나간다 — 채널별 전환을 GA 에서도 보기 위한 보조. */
  if (!funnelSent.has('submit')) window.gtag?.('event', 'booking_complete', { item_group: state.selectedProduct?.g || '' });
  pingFunnelOnce('submit', { targets: [els.form.elements.heardFrom?.value || ''] });   // 알게 된 경로는 집계에만 — 예약 내용에는 싣지 않는다
  const shownPartnerIds = getPartnersForSuccess(payload).map((p) => p.id);
  if (shownPartnerIds.length) pingFunnelOnce('partner_view', { targets: shownPartnerIds });
  els.hero?.classList.add('hidden-step');
  Object.values(els.stepPanels).forEach((panel) => panel?.classList.add('hidden-step'));
  els.successPanel?.classList.remove('hidden-step');
  syncHeroIntroPanels();
  els.resultBox.hidden = false;
  const travelNote = (needsBookingLocation() && !isSnapCity() && getBookingPlace())   // 도시 상품은 출장비가 들어 있다
    ? `<div class="result-note">${escapeHtml(state.lang==='en'
        ? 'On-location shoot: any travel fee (free within 30 km of the studio) is confirmed together with your booking confirmation.'
        : state.lang==='de'
          ? 'Vor-Ort-Termin: eine etwaige Anfahrtspauschale (bis 30 km ab Studio kostenlos) bestätigen wir mit der Buchungsbestätigung.'
          : '출장 촬영은 확정 메일에서 출장비(스튜디오 기준 30km 무료, 이후 존별)와 함께 최종 안내드립니다.')}</div>`
    : '';
  const L = look(), tile = photoKey(), deposit = Number(payload.deposit_price_brutto) || 0, date = formatDateLabel(payload.date), est = result?.quote?.deliveryEstimate || state.quote?.deliveryEstimate;
  const guides = successGuideHtml   // 긴 안내는 접어 둔다 — 꼭 알아야 하는 순서와 날짜는 바로 위에 있다
    .replace(/<section class="result-guide-box">\s*<h4 class="result-guide-title">([\s\S]*?)<\/h4>/g, '<details class="fold"><summary>$1</summary>').replace(/<\/section>/g, '</details>');
  els.resultBox.innerHTML = `
    <div class="done-top">
      <div class="done-print">${mainPicture()}</div>
      <div>
        <h2 tabindex="-1">${escapeHtml(copy.submitCardTitle)}</h2>
        <p class="done-date">${escapeHtml(`${date} ${payload.time}`)}${pen('oval')}</p>
        <p>${escapeHtml(copy.submitCardCopy)} ${escapeHtml(copy.submitCardNote)}</p>
      </div>
    </div>
    <div id="filmBox"></div>
    <section class="plan-box">${planHtml(L, { ...planFacts(payload.date, payload.time, est), title: L.nextH, before: [['mail', L.next.mail], ...(deposit > 0 ? [['bank', [L.next.dep[0], priceText(deposit), L.next.dep[1]]]] : [])], fee: '' })}</section>
    ${returnNote}
    ${travelNote}
    ${summaryHtml([
      [copy.submitCardProduct, getProductLabel(state.selectedProduct)],
      [copy.submitCardPrice, quoteOnly ? getQuotePriceLabel() : `${priceText(totalPrice)} (${L.vat})`],
      [copy.submitCardName, payload.name],
      [copy.submitCardEmail, payload.email]
    ])}
    <h3 class="done-info">${escapeHtml(L.info)}</h3>
    ${guides}
    <div class="result-actions">
      <button type="button" id="resultResetBtn" class="ghost-btn">${escapeHtml(copy.submitCardAction)}</button>
    </div>
  `;
  /* 촬영하는 모습 동의 — 예약이 끝난 뒤에 묻는다(예약의 조건이 아니다). 서버가 filmRef 를 준 촬영만, 여권·기업은 없음 */
  if (result?.filmRef) window.smFilm.mount(document.getElementById('filmBox'), { api: CONFIG.apiBaseUrl, ref: result.filmRef, where: 'done', lang: state.lang });
  syncLook();
  window.scrollTo(0, 0);
  els.resultBox.querySelector('h2')?.focus({ preventScroll: true });
  document.getElementById('resultResetBtn')?.addEventListener('click', resetBookingFlow);
}

/* ---------- 흰 벽 화면(사장님 2026-12-30) ----------
   그림과 움직임은 wall.js 가 맡는다. 여기서는 지금 무엇이 골라졌는지를 넘기고, 아래 막대와 접는 안내를 채운다. */
const MAP_URL = 'https://maps.app.goo.gl/pVtCh1R4WWGUMfD67?g_st=com.google.maps.preview.copy';
let nav = null;
function look() { return LOOK[state.lang] || LOOK.ko; }
function priceText(amount) { return state.lang === 'de' ? `${formatEuroAmount(amount)} €` : `€${formatEuroAmount(amount)}`; }
/* 도시에서 걷는 길. 마인츠는 거기서 찍은 공개 사진이 아직 없어 이 그림을 대표 그림으로 건다 — 다른 도시 사진을 걸면 마인츠 사진으로 보인다(2026-12-31).
   사진이 생기면 wall.js 에 snap_mz 를 만들고 photoKey 가 그것을 돌려주게 한다 */
const cityRoute = (id) => routeHtml(id, look().place.line[id].split(', '));
const mainPicture = () => (state.selectedProduct?.id === 'mz' ? `<span class="print">${cityRoute('mz')}</span>` : tilePicture(photoKey()));
function getTileKey() { return state.tileKey || state.bizTrack || (state.selectedGroup === 'biz' ? 'famevt' : state.selectedGroup) || ''; }
function photoKey() { return state.selectedProduct?.id === 'hd' ? 'snap_hd' : getTileKey(); }   // 하이델베르크는 거기서 찍은 사진부터 건다

/* 포함된 보정본 장수 — 날짜를 고른 뒤에는 그 촬영일 기준(2027년 촬영부터 프로필 +1장, product-delivery.js) */
function getRetouchCount(product) {
  if (!product || product.g === 'pass' || isQuoteOnlyProduct(product)) return 0;
  const spec = getProductDeliverySpec(state.selectedDate && product.id === state.selectedProduct?.id ? { ...product, shootDate: state.selectedDate } : product);
  return Number(spec?.retouchCount) || Number(String(product.descKo || '').match(/보정(?:본)?\s*(\d+)\s*장/)?.[1]) || 0;
}
function getTileFacts(key) {
  const L = look();
  if (L.facts[key]) return L.facts[key];
  const products = getGroupProducts(key).filter((product) => !isQuoteOnlyProduct(product));
  const range = (pick) => { const values = products.map(pick).filter(Boolean); return values.length ? [Math.min(...values), Math.max(...values)] : null; };
  const time = range((product) => Number(product.d)), photos = range(getRetouchCount);
  return [L.who[key], time && L.mins(...time), photos && L.ret(...photos)].filter(Boolean);
}
function getTilePrice(key) {
  const products = getGroupProducts(key).filter((product) => Number(product.p) > 0);
  const prices = [...new Set(products.map((product) => Number(product.p)))].sort((a, b) => a - b);
  return prices.length ? look().from(formatEuroAmount(prices[0]), prices.length > 1 || products.some(getSaturdaySurcharge)) : look().ask;
}
/* 구성 — 보정본·인화 장수는 product-delivery.js(서버와 같은 표), 배경·의상·장소·기준 인원은 상품설정 시트의 한국어 설명에서 읽어 세 언어로 쓴다 */
function getKit(product) {
  const L = look(), K = L.kit, desc = String(product.descKo || ''), find = (re) => desc.match(re)?.[1] || '';
  const dated = state.selectedDate ? { ...product, shootDate: state.selectedDate } : product, spec = getProductDeliverySpec(dated);
  const sheets = spec ? (spec.prints || []).map((item) => [item.qty, item.id.includes('a3') ? 'A3' : item.id.includes('a4') ? 'A4' : '10×15 cm'])
    : [['A3', /A3 (\d+)장/], ['A4', /A4 (\d+)장/], ['10×15 cm', /(?:6x4|10×15\s?cm) (\d+)장/]].map(([name, re]) => [Number(find(re)), name]).filter(([n]) => n);
  const video = SNAP_VIDEO[product.id] || '', place = find(/(\d+(?:~\d+)?)개 장소/), free = /무제한/.test(desc), bg = Number(find(/(\d+)\s*배경/)), fit = Number(find(/(\d+)\s*의상/)), sets = free ? [K.free] : [bg && K.bg(bg), fit && K.fit(fit)];
  return {
    minutes: Number(product.d || 0), n: free ? { bg: 6, fit: 3, place: 0 } : { bg, fit, place: Number(place.split('~').pop()) || 0 },
    time: L.min(Number(product.d || 0)), people: Number(find(/(\d+)인 기준/)), sets: [...sets, place && K.place(place, desc.includes(`최대 ${place}개 장소`)), isSnapCity(product) && L.place.line[product.id]].filter(Boolean),
    count: getRetouchCount(product), sheets, prints: sheets.reduce((sum, [n]) => sum + n, 0), tuned: /색보정/.test(desc),
    video, film: video ? L.film.kit : getProductDeliveryLines(dated, 'ko').some((line) => line.includes('영상')) ? K.film : null, next: spec?.group === 'prof' && !state.selectedDate && new Date().getFullYear() < 2027   // 2027년 촬영부터 프로필은 보정본·인화 +1
  };
}
function renderKit(product) {
  const L = look(), K = L.kit, kit = getKit(product);
  if (isColorProfile(product)) {   // 원본 묶음이 없는 상품 — 시간과 받는 것을 상품설정 시트의 그 언어 설명에서 그대로 옮긴다
    const text = String((state.lang === 'de' ? product.descDe : state.lang === 'en' ? product.descEn : product.descKo) || '').replace(/olour/g, 'olor');
    const time = (text.match(/\[(?:상세|Details)\]\s*([^\n]+)/)?.[1] || kit.time).split(' | '), gets = (text.split('\n').find((line) => line.includes(' + ')) || '').replace(/^[^\p{L}\d]+/u, '').split(' + ');
    return kitHtml('cp', [[{ hours: kit.minutes }, time[0], time.slice(1).join(', ')], ...gets.filter(Boolean).map((line, i) => [{ cp: i }, line, ''])]);
  }
  return kitHtml(photoKey(), [
    [{ hours: kit.minutes, n: kit.n, route: product.id === 'hd' && cityRoute('hd') }, K.cam(kit.time, isSnapCity(product) ? L.place.upTo : kit.people), product.id === 'hd' ? '' : kit.sets.join(', ')],   // 들르는 곳은 그림에 적혀 있다
    kit.video !== 'only' && ['all', K.all[0], K.all[kit.tuned ? 2 : 1]],
    kit.count && [{ ret: kit.count }, L.ret(kit.count), kit.next ? `${K.ret} ${K.next(kit.count + 1)}` : K.ret],
    kit.film && [{ film: kit.video && state.videoFormat }, ...kit.film],
    kit.video && [{ clips: 3 }, ...L.film.clips],
    kit.prints && [{ prints: kit.sheets }, L.prints(kit.prints), `${kit.sheets.map(([n, name]) => K.size(n, name)).join(', ')}${kit.next ? `. ${K.next(kit.prints + 1)}` : ''}`]
  ].filter(Boolean));
}
function getKitLine(product, minutes) {
  const L = look(), kit = getKit(product);
  return [minutes ? L.min(Number(minutes)) : kit.time, ...kit.sets, kit.count ? L.ret(kit.count) : '', kit.video ? L.film.short : kit.film ? kit.film[0] : '', kit.prints ? L.prints(kit.prints) : ''].filter(Boolean).join(', ');
}
function renderPackageRow(product, name, notes = []) {
  const on = snapBaseId(state.selectedProduct?.id) === product.id, kit = isQuoteOnlyProduct(product) || product.g === 'pass' ? null : getKit(product), L = look();
  return `
    <button type="button" class="product-card${on ? ' selected' : ''}" data-id="${escapeHtml(product.id)}" aria-pressed="${on}">
      <span class="pc-name">${escapeHtml(name)}</span><span class="pc-price">${escapeHtml(getProductPriceLabel(product))}</span>
      ${kit?.count ? `<span class="pc-ret">${thumbs(getTileKey(), kit.count)}<span>${escapeHtml(L.ret(kit.count))}</span></span>` : ''}
      ${kit ? `<span class="pc-facts">${escapeHtml([kit.time, ...kit.sets, kit.prints ? L.prints(kit.prints) : ''].filter(Boolean).join(', '))}</span>` : ''}
      ${notes.filter(Boolean).map((note) => `<span class="pc-note">${escapeHtml(note)}</span>`).join('')}
    </button>`;
}

function summaryHtml(rows) {   // [이름, 값, 덧붙이는 말(여러 줄이면 배열), 지도 주소]
  return `<dl class="rev">${rows.map(([key, value, more, map]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}${[more].flat().filter(Boolean).map((line) => `<br>${escapeHtml(line)}`).join('')}${map ? ` <a href="${escapeHtml(map)}" target="_blank" rel="noreferrer">${escapeHtml(look().map)}</a>` : ''}</dd></div>`).join('')}</dl>`;
}

let guidesHtml = '';
function renderProductGuides() {
  const box = document.getElementById('productGuides'), product = state.selectedProduct;
  if (!box) return;
  const L = look(), list = (lines) => `<ul>${lines.filter(Boolean).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
  const fold = (title, body) => `<details class="fold"><summary>${escapeHtml(title)}</summary>${body}</details>`;
  const html = !product ? '' : [
    fold(L.know, list([...getProductGuideList(product), getDolHint(product), getSameDayRebookNote(product)])),
    renderPrintInfoSection(product),
    fold(needsBookingLocation(product) ? L.meetH : L.way, `${list(getVisitGuideList(product))}${needsBookingLocation(product) ? '' : `<p><a href="${MAP_URL}" target="_blank" rel="noreferrer">${escapeHtml(L.map)}</a></p>`}`)
  ].join('');
  if (html === guidesHtml) return;   // 견적이 올 때마다 다시 그리면 펼쳐 둔 안내가 접힌다
  guidesHtml = html;
  box.innerHTML = html;
}

/* 사진 받는 날 — 날짜는 서버 견적(deliveryEstimate)이 휴무일까지 반영해 계산한다 */
function planFacts(date, time, est) {
  const product = state.selectedProduct, L = look(), away = needsBookingLocation(product), day = (ymd) => formatDateLabel(ymd, true), fee = getExpressFee(product);
  return {
    key: photoKey(), count: getRetouchCount(product), when: `${formatDateLabel(date)} ${time}`,
    place: away ? getBookingPlace(product) || L.meet : L.where, map: away ? '' : MAP_URL,
    same: product?.g === 'pass' || isColorProfile(product),
    title: planWords(product)[0],
    est: est?.originalBy || est?.videoBy ? {
      ...(est.originalBy ? { all: day(est.originalBy), from: day(est.retouchFrom), to: day(est.retouchTo), by: est.express ? day(est.retouchBy) : '' } : {}),
      video: est.videoBy ? day(est.videoBy) : '', way: state.videoFormat, pre: !!est.previewOn, reel: est.reelBy ? day(est.reelBy) : ''
    } : null,
    fee: fee ? priceText(fee) : '', on: state.optionKeys.includes('express')
  };
}
let shownPlan = '';
/* 받는 날 안내의 제목과 첫 문장 — 사진만, 영상만, 둘 다 */
function planWords(product = state.selectedProduct) {
  const L = look(), F = L.film;
  return isVideoOnly(product) ? [F.planH, F.planFirst] : SNAP_VIDEO[product?.id] || state.optionKeys.includes('reel') ? [F.bothH, F.bothFirst] : [L.planH, L.planFirst];
}
function renderPlan() {
  const box = document.getElementById('planBox'), L = look();
  if (!box) return;
  const ready = !!(state.selectedProduct && state.selectedDate && state.selectedSlot), est = state.quote?.deliveryEstimate;
  box.classList.toggle('waiting', ready && !!state.quotePending);
  if (ready && state.quotePending && shownPlan.includes(formatDateLabel(state.selectedDate))) return;   // 급행을 켜고 끄는 동안 앞의 날짜를 지우지 않는다
  const html = ready ? planHtml(L, planFacts(state.selectedDate, state.selectedSlot, est)) : `<h3>${escapeHtml(planWords()[0])}</h3><p class="fine">${escapeHtml(planWords()[1])}</p>`;
  if (html === shownPlan) return;
  const focused = document.activeElement?.id === 'planExpress';
  shownPlan = html;
  box.innerHTML = html;
  if (focused) document.getElementById('planExpress')?.focus({ preventScroll: true });
}

/* 다음으로 못 가는 까닭이 있는 자리 */
function firstGap() {
  const product = state.selectedProduct;
  if (state.activeStep === 3) return state.selectedDate ? els.slotGrid.closest('.slot-panel') : els.calendarGrid.closest('.calendar-main');
  if (!product) return els.productGrid;
  if (product.g === 'pass') return hasPassportCountrySelections() ? els.otherCountryField : els.passportPanel;
  const missing = getStep2MissingFields(product);
  return missing.includes('videoFormat') ? document.getElementById('wayField') : missing.includes('babyType') ? els.babyTypeField : missing.includes('location') ? els.locationField : missing.includes('business') ? els.businessField : els.productGrid;
}
let askedStep = 0;   // 막대를 눌렀는데 빠진 것이 있던 단계 — 채울 때까지 그 까닭을 막대에 적어 둔다
function pressBar() {
  const step = state.activeStep, button = els.wizardButtons[`step${step}Next`];
  if (button && !button.disabled) { askedStep = 0; button.click(); return; }
  askedStep = step;
  syncBar();
  const gap = firstGap();
  gap?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  gap?.querySelector('textarea, input:not([type="checkbox"])')?.focus({ preventScroll: true });
}
/* 주문 버튼이 막혀 있을 때: 까닭이나 버튼을 누르면 빠진 칸으로 간다 */
function goToMissingField() {
  const form = els.form.elements, shown = (field) => field?.offsetParent, value = (field) => String(field.value || '').trim();
  const field = [form.name, form.phone, form.email, form.babyName].filter(shown).find((item) => !value(item))
    || (!isPersonName(value(form.name)) && form.name) || (!isEmailFieldValid(value(form.email)) && form.email)
    || [form.contractTermsConsent, form.gdprConsent, els.reshootingConsent, els.earlyStartConsent, getActivePrize() && form.marketing].filter(shown).find((item) => !item.checked);
  if (!field) return;
  field.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  field.focus({ preventScroll: true });
}
function syncBar() {
  const bar = document.getElementById('bar'), L = look(), step = state.activeStep, product = state.selectedProduct;
  const show = document.body.dataset.step !== 'done' && state.bizTrack !== 'b2b' && ((step === 1 && !!state.selectedGroup) || ((step === 2 || step === 3) && !!product));
  bar.hidden = !show;
  if (!show) return;
  const snap = getContractPriceSnapshot(), why = els.stepWarnings[`step${step}`]?.textContent || '';
  if (!why) askedStep = 0;
  const picked = step === 3 && state.selectedDate && state.selectedSlot;
  const base = SNAP_VIDEO[product?.id] && getInitProducts().find((item) => item.id === snapBaseId(product.id));   // '사진+영상'까지 적으면 휴대폰에서 잘린다 — 영상은 바로 아래 줄에
  setText('barName', product ? (isSnapCity(product) ? L.place.name[product.id] : getDisplayProductTitle(base || product)) : L.names[getTileKey()] || '');
  setText('barPrice', !product ? '' : snap.quoteOnly ? getQuotePriceLabel() : priceText(snap.total));
  setText('barSub', askedStep === step && why ? why
    : picked ? [`${formatDateLabel(state.selectedDate, true)} ${state.selectedSlot}`, snap.deposit > 0 && !snap.quoteOnly ? L.dep(formatEuroAmount(snap.deposit)) : ''].filter(Boolean).join(', ')
      : step === 3 ? why : product ? getBarFacts(product) : '');
  setText('barGo', L.go[step]);
  bar.classList.toggle('asks', askedStep === step && !!why);
  document.getElementById('barGo').classList.toggle('wait', !!els.wizardButtons[`step${step}Next`]?.disabled);
}
function getBarFacts(product) {
  const L = look(), count = getRetouchCount(product), minutes = Number(getShootDuration() || product.d || 0);
  return [!isQuoteOnlyProduct(product) && minutes ? L.min(minutes) : '', count ? L.ret(count) : '', SNAP_VIDEO[product.id] ? L.film.short : ''].filter(Boolean).join(', ');
}

/* 모든 상태 변화가 지나는 자리(syncStepPanels·renderReview)에서 불린다 */
function syncLook() {
  const L = look(), product = state.selectedProduct, tile = getTileKey(), step = state.activeStep, done = !!els.resultBox && !els.resultBox.hidden;
  document.body.dataset.step = done ? 'done' : String(step);
  if (!done) nav?.step(step);
  document.getElementById('navBack').hidden = done || step < 2;
  const at = done ? 4 : { 1: 1, 2: 2, 3: 3, 5: 4 }[step] || 1, rail = document.getElementById('rail');
  rail.style.setProperty('--p', `${at * 25}%`);
  rail.setAttribute('aria-label', `${at} / 4`);
  const asksPlace = tile === 'snap' && hasSnapPlaces(), city = isSnapCity(product);
  setText('step2Title', asksPlace && !state.snapPlace ? L.place.h : city ? getProductLabel(product) : L.title[tile] || L.title[2]);
  els.productHelp.textContent = asksPlace && state.snapPlace ? L.place.sub[state.snapPlace] : (hasBabyLineProducts() && L.sub[`${tile}Next`]) || L.sub[tile] || '';
  if (step > 1 && !done) {
    const count = getRetouchCount(product), change = (to) => `<button type="button" class="text-btn" data-go="${to}">${escapeHtml(L.change)}</button>`;
    const tag = step === 2
      ? `${count && !city ? `<b>${escapeHtml(L.incl(count))}</b>` : ''}${tile === 'pass' ? `<b>${escapeHtml(L.passTag)}</b>` : tile === 'cp' ? `<b>${escapeHtml(L.cpTag)}</b>` : `<span>${escapeHtml((asksPlace && L.place.sample[state.snapPlace]) || L.sample)}</span>`}`
      : `<p><b>${escapeHtml(product ? getDisplayProductTitle(product) : '')}</b> ${change(2)}</p><p>${escapeHtml(product ? getBarFacts(product) : '')}</p>${step === 5 ? `<p>${escapeHtml(formatDateTimeLabel(state.selectedDate, state.selectedSlot))} ${change(3)}</p>` : ''}`;
    syncWall({ key: product?.id === 'mz' ? 'mz' : photoKey(), route: product?.id === 'mz' ? cityRoute('mz') : '', count: city ? 0 : count, mini: step > 2, lands: product?.g === 'pass' ? state.selectedCountries : [], tag });
    syncRetouch(document.getElementById('retBox'), step === 2 && count ? tile : '', L, state.lang, tile === 'snap' || tile === 'wed' ? L.notOut : '');
    renderPlan();
  }
  syncBar();
}

function applyLookCopy() {
  const L = look(), put = (ids, text) => ids.forEach((id) => setText(id, text));
  put(['heroTitle'], L.title[1]); put(['step3Title'], L.title[3]); put(['step5Title'], L.title[5]);
  els.heroLead.textContent = L.lead;
  els.formHelp.textContent = L.form;
  put(['consultationCtaBody'], L.askText); put(['consultationCtaLink'], L.askGo);
  put(['voucherPromoTitle'], L.giftH); put(['voucherPromoBody', 'voucherPromoBody2'], L.gift); put(['voucherPromoCta', 'voucherPromoCta2'], L.giftGo);
  put(['extrasSummary'], L.extras); put(['orderTitle'], L.orderH); put(['footCopy'], L.foot); put(['footWay'], L.way);
  document.getElementById('logoLink').href = `https://studio-mean.com/${state.lang === 'de' ? '' : `${state.lang}/`}`;
  document.getElementById('navBack').setAttribute('aria-label', L.back);
}

function wireLook() {
  const byId = (id) => document.getElementById(id);
  const goBack = () => els.wizardButtons[`step${state.activeStep}Back`]?.click();
  nav = trackSteps((to) => {   // 브라우저의 뒤로·앞으로
    if (els.resultBox && !els.resultBox.hidden) resetBookingFlow();
    else if (to > state.activeStep) els.wizardButtons[`step${state.activeStep}Next`]?.click();
    else goToStep(to);
  });
  byId('navBack').addEventListener('click', () => nav.back(goBack));
  byId('barGo').addEventListener('click', pressBar);
  byId('noteClose').addEventListener('click', () => byId('note').classList.remove('on'));
  byId('wallTag').addEventListener('click', (event) => { const go = event.target.closest('[data-go]'); if (go) goToStep(Number(go.dataset.go)); });
  byId('planBox').addEventListener('change', (event) => {
    if (event.target.id !== 'planExpress') return;
    state.optionKeys = state.optionKeys.filter((key) => key !== 'express').concat(event.target.checked ? 'express' : []);
    handleQuoteInputChange();
    refreshStepLocks();
  });
  els.submitBtn.closest('.form-nav').addEventListener('click', () => { if (els.submitBtn.disabled) goToMissingField(); });
  const extras = byId('extrasBox');
  extras.addEventListener('toggle', () => { if (!extras.open && (els.form.elements.businessInvoiceNeeded?.checked || state.gutschein || state.prize)) extras.open = true; });   // 쓰는 중인 칸은 접히지 않는다
  document.querySelectorAll('.panel-head h2').forEach((title) => { title.tabIndex = -1; });
  window.matchMedia('(max-width: 899px)').addEventListener('change', syncLook);
  watchChoices(document.querySelector('.col'));
  watchWall();
  turnTiles(els.groupGrid, els.tilesStop);
}

/* 모듈 최상위 const 가 전부 초기화된 뒤에 부팅한다 — 위쪽에서 부르면 캐시 분기의 동기 렌더가
   아래 선언 const 들의 TDZ 를 밟는다(위 boot() 주석 참조). 함수 선언은 호이스팅되므로 안전. */
boot();
