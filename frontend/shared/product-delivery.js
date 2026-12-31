export const PRINT_NONE_ID = 'print_none';
export const BASIC_10X15_ID = 'basic_10x15';

const PRINT_SIZE_LABELS = {
  none: {
    ko: '출력 없음',
    en: 'No print',
    de: 'Kein Druck'
  },
  basic10x15: {
    ko: '6×4 inch / 10×15cm',
    en: '6×4 inch / 10×15cm',
    de: '6×4 inch / 10×15cm'
  },
  a4: {
    ko: 'A4',
    en: 'A4',
    de: 'A4'
  },
  a3: {
    ko: 'A3',
    en: 'A3',
    de: 'A3'
  }
};

const ORIGINALS_COPY = {
  allCloud: {
    ko: '원본 전체 클라우드 전송',
    en: 'All originals delivered via cloud',
    de: 'Alle Originale per Cloud'
  },
  colorCloud: {
    ko: '원본 색보정본 전체 클라우드 전송',
    en: 'All color-corrected originals delivered via cloud',
    de: 'Alle farbkorrigierten Originale per Cloud'
  },
  allDelivered: {
    ko: '원본 전체 전달',
    en: 'All originals delivered',
    de: 'Alle Originale inklusive'
  },
  digitalFile: {
    ko: '디지털 파일 포함',
    en: 'Digital file included',
    de: 'Digitale Datei inklusive'
  },
  clips: {
    ko: '원본 영상 클립 전체 전송',
    en: 'All original video clips',
    de: 'Alle Original-Videoclips'
  }
};

const VIDEO_COPY = {
  threeMinute: {
    ko: '3분 영상 1편',
    en: 'One 3-minute video',
    de: 'Ein 3-Minuten-Video'
  },
  highlight: {
    ko: '배경음악을 넣은 1분 하이라이트 영상 1편',
    en: 'One 1-minute highlight video with music',
    de: 'Ein 1-minütiges Highlight-Video mit Musik'
  }
};

export const PRODUCT_DELIVERY_SPECS = [
  {
    id: 'pass',
    group: 'pass',
    aliases: ['여권/비자', 'passport/visa', 'passfoto/visum'],
    originals: ORIGINALS_COPY.digitalFile,
    printSummary: {
      ko: '한국 8장 · 독일 QR 코드 또는 출력 8장 · 기타 국가는 국가마다 상이',
      en: 'Korea: 8 prints · Germany: E-passbild QR code or 8 prints · Other countries: varies by country',
      de: 'Korea: 8 Ausdrucke · Deutschland: E-Passbild-QR-Code oder 8 Ausdrucke · andere Länder: je nach Land unterschiedlich'
    },
    prints: [
      { id: 'passport_country', qty: 1, label: { ko: '국가별 규격 출력', en: 'Country-specific print set', de: 'Länderspezifisches Druckset' } }
    ]
  },
  {
    id: 'pb',
    group: 'prof',
    aliases: ['프로필 basic', 'profile basic', 'profil basic'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 1,
    prints: [{ id: BASIC_10X15_ID, qty: 1, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'pbus',
    group: 'prof',
    aliases: ['프로필 business', 'profile business', 'profil business'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 2,
    prints: [{ id: BASIC_10X15_ID, qty: 2, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'pp',
    group: 'prof',
    aliases: ['프로필 professional', 'profile professional', 'profil professional'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 3,
    prints: [{ id: BASIC_10X15_ID, qty: 3, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  /* 2027 백일·돌 라인(사장님 2026-12-09) — Code.gs SELECT_INCLUDED_PRINT_QUOTA_BY_PRODUCT_ bdb/bd/bdp 와 같아야 한다(게이트).
     인화 장수 = 보정 장수, A4 로 뽑을 컷은 고객이 셀렉에서 고른다. sb 보다 앞(별칭은 첫 일치). */
  {
    id: 'bdb',
    group: 'stud',
    aliases: ['백일·돌 아기 단독', '100 days & 1st birthday baby only', '100 tage & 1. geburtstag nur baby'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 3,
    prints: [{ id: BASIC_10X15_ID, qty: 3, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'bdp',
    group: 'stud',
    aliases: ['백일·돌 플러스', '100 days & 1st birthday plus', '100 tage & 1. geburtstag plus'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 8,
    prints: [
      { id: 'basic_a4', qty: 2, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 6, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'bd',
    group: 'stud',
    aliases: ['백일·돌 베이직', '100 days & 1st birthday basic', '100 tage & 1. geburtstag basic'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 5,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 4, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'sb',
    group: 'stud',
    aliases: ['스튜디오 basic', 'studio basic'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 3,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 2, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    // 백일·돌 스튜디오(사장님 2026-12-09) — 구성은 스튜디오 Basic 과 같다(Code.gs SELECT_INCLUDED_PRINT_QUOTA_BY_PRODUCT_.sbd)
    id: 'sbd',
    group: 'stud',
    aliases: ['백일·돌 스튜디오', '100 days & 1st birthday studio', 'studio 100. tag & 1. geburtstag'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 3,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 2, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'sp',
    group: 'stud',
    aliases: ['스튜디오 plus', 'studio plus'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 5,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 4, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'sprm',
    group: 'stud',
    aliases: ['스튜디오 premium', 'studio premium'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 7,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 6, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'sib',
    group: 'stud',
    aliases: ['형제·자매', 'siblings session', 'geschwister-shooting'],
    originals: ORIGINALS_COPY.allCloud,
    retouchCount: 4,
    prints: [
      { id: 'basic_a4', qty: 1, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 2, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  /* 야외 스냅 확장(사장님 2026-12-31) — Code.gs SNAP_CITY_·SNAP_VIDEO_ 와 같은 구성(scripts/check-outdoor-packages.mjs). op·oprm 보다 앞(별칭은 첫 일치) */
  {
    id: 'mz',
    group: 'snap',
    aliases: ['마인츠', 'mainz'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 10,
    prints: [{ id: BASIC_10X15_ID, qty: 7, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'hd',
    group: 'snap',
    aliases: ['하이델베르크', 'heidelberg'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 20,
    prints: [{ id: BASIC_10X15_ID, qty: 10, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'opb',
    group: 'snap',
    aliases: ['야외/홈스냅 plus 사진+영상', 'outdoor/home plus photo+video', 'outdoor/home plus foto+video'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 10,
    video: VIDEO_COPY.highlight,
    prints: [{ id: BASIC_10X15_ID, qty: 7, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'opv',
    group: 'snap',
    aliases: ['야외/홈스냅 plus 영상', 'outdoor/home plus video'],
    originals: ORIGINALS_COPY.clips,
    retouchCount: 0,
    video: VIDEO_COPY.highlight,
    prints: []
  },
  {
    id: 'oprmb',
    group: 'snap',
    aliases: ['야외/홈스냅 premium 사진+영상', 'outdoor/home premium photo+video', 'outdoor/home premium foto+video'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 20,
    video: VIDEO_COPY.highlight,
    prints: [{ id: BASIC_10X15_ID, qty: 10, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'oprmv',
    group: 'snap',
    aliases: ['야외/홈스냅 premium 영상', 'outdoor/home premium video'],
    originals: ORIGINALS_COPY.clips,
    retouchCount: 0,
    video: VIDEO_COPY.highlight,
    prints: []
  },
  {
    id: 'ob',
    group: 'snap',
    aliases: ['야외/홈스냅 basic', 'outdoor/home basic'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 7,
    prints: [{ id: BASIC_10X15_ID, qty: 5, label: { ko: '10×15cm', en: '10×15cm', de: '10×15cm' } }]
  },
  {
    id: 'op',
    group: 'snap',
    aliases: ['야외/홈스냅 plus', 'outdoor/home plus'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 10,
    prints: [{ id: BASIC_10X15_ID, qty: 7, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'oprm',
    group: 'snap',
    aliases: ['야외/홈스냅 premium', 'outdoor/home premium'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 20,
    prints: [{ id: BASIC_10X15_ID, qty: 10, label: PRINT_SIZE_LABELS.basic10x15 }]
  },
  {
    id: 'wp',
    group: 'wed',
    aliases: ['프리웨딩 plus', 'pre-wedding plus'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 30,
    prints: [
      { id: 'premium_a3', qty: 1, label: PRINT_SIZE_LABELS.a3 },
      { id: 'basic_a4', qty: 2, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 3, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'wprm',
    group: 'wed',
    aliases: ['프리웨딩 premium', 'pre-wedding premium'],
    originals: ORIGINALS_COPY.colorCloud,
    retouchCount: 40,
    video: VIDEO_COPY.threeMinute,
    prints: [
      { id: 'premium_a3', qty: 1, label: PRINT_SIZE_LABELS.a3 },
      { id: 'basic_a4', qty: 2, label: PRINT_SIZE_LABELS.a4 },
      { id: BASIC_10X15_ID, qty: 3, label: PRINT_SIZE_LABELS.basic10x15 }
    ]
  },
  {
    id: 'amtp',   // group 없음 — 수기 등록은 웨딩(wed)으로 들어와도 같은 구성(서버 getSelectProductKey_ 와 같은 규칙)
    aliases: ['암트 결혼식 사진촬영', 'civil wedding photo', 'standesamt foto'],
    originals: ORIGINALS_COPY.allDelivered,
    retouchCount: 15,
    prints: [{ id: BASIC_10X15_ID, qty: 15, label: { ko: '10×15cm', en: '10×15cm', de: '10×15cm' } }]
  },
  {
    id: 'dolp',
    group: 'biz',
    aliases: ['돌잔치/가족파티 사진촬영', 'family party photo', 'familienfeier foto'],
    originals: ORIGINALS_COPY.allDelivered,
    retouchCount: 15,
    prints: [{ id: BASIC_10X15_ID, qty: 15, label: { ko: '10×15cm', en: '10×15cm', de: '10×15cm' } }]
  }
];

function normalizeProductToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[._\-()［］\[\]{}+]/g, '');
}

function localize(value, lang = 'ko') {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[lang] || value.ko || value.en || value.de || '';
}

function getInputGroup(input) {
  if (!input || typeof input === 'string') return '';
  return String(input.group || input.g || input.itemGroup || input.category || '').trim().toLowerCase();
}

function getInputTokens(input) {
  if (!input) return [];
  if (typeof input === 'string') return [input];
  return [
    input.id,
    input.itemId,
    input.productId,
    input.product,
    input.productName,
    input.nameKo,
    input.nameEn,
    input.nameDe,
    input.label,
    input.title
  ].filter(Boolean);
}

/* 2027년 촬영부터 프로필은 보정본·포함 6×4 인화가 1장씩 더 — Basic 2 · Business 3 · Professional 4 (사장님 2026-12-13).
   기준은 촬영일(input.shootDate). 날짜를 모르면 오늘. ⚠ 서버 Code.gs PROFILE_PLUS_ONE_FROM_ 과 같은 날짜. */
const PROFILE_PLUS_ONE_FROM = '2027-01-01';
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function getShootDate(input) {
  const d = String((input && typeof input === 'object' && input.shootDate) || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}
function profilePlusOne(spec, input) {
  if (!spec || spec.group !== 'prof') return 0;
  return (getShootDate(input) || todayIso()) >= PROFILE_PLUS_ONE_FROM ? 1 : 0;
}
// 촬영일을 아직 모르는데(상품 고르는 단계) 2027 전이면 '2027년 촬영 N장'을 덧붙인다
function profileNextYearCount(spec, input) {
  if (!spec || spec.group !== 'prof' || getShootDate(input) || todayIso() >= PROFILE_PLUS_ONE_FROM) return 0;
  return spec.retouchCount + 1;
}

export function getProductDeliverySpec(input) {
  const spec = findProductDeliverySpec(input);
  const plus = profilePlusOne(spec, input);
  if (!plus) return spec;
  return { ...spec, retouchCount: spec.retouchCount + plus, prints: spec.prints.map((item) => ({ ...item, qty: item.qty + plus })) };
}

function findProductDeliverySpec(input) {
  const tokens = getInputTokens(input);
  const group = getInputGroup(input);
  const normalizedTokens = tokens.map(normalizeProductToken).filter(Boolean);
  const idMatch = normalizedTokens.find((token) => PRODUCT_DELIVERY_SPECS.some((spec) => normalizeProductToken(spec.id) === token));
  if (idMatch) {
    return PRODUCT_DELIVERY_SPECS.find((spec) => normalizeProductToken(spec.id) === idMatch) || null;
  }
  const haystack = normalizedTokens.join(' ');
  return PRODUCT_DELIVERY_SPECS.find((spec) => {
    if (group && spec.group && spec.group !== group) return false;
    const aliases = [spec.id, ...(spec.aliases || [])].map(normalizeProductToken).filter(Boolean);
    return aliases.some((alias) => haystack.includes(alias));
  }) || null;
}

export function productHasFixedDeliverySpec(input) {
  return !!getProductDeliverySpec(input);
}

export function getProductIncludedPrintQuota(input) {
  const spec = getProductDeliverySpec(input);
  if (!spec || !Array.isArray(spec.prints)) return [];
  return spec.prints
    .filter((item) => item.id && item.qty > 0)
    .map((item) => ({ id: item.id, qty: Number(item.qty) || 0 }));
}

export function productHasIncludedPrints(input) {
  return getProductIncludedPrintQuota(input).length > 0;
}

export function formatPrintQuantity(qty, lang = 'ko') {
  const count = Number(qty) || 0;
  if (lang === 'en') return `×${count}`;
  if (lang === 'de') return `×${count}`;
  return `${count}장`;
}

export function formatPrintItem(item, lang = 'ko') {
  const label = localize(item.label, lang) || item.id;
  return `${label} ${formatPrintQuantity(item.qty, lang)}`;
}

export function getProductIncludedPrintSummary(input, lang = 'ko') {
  const spec = getProductDeliverySpec(input);
  if (!spec) return '';
  if (spec.printSummary) return localize(spec.printSummary, lang);
  if (!Array.isArray(spec.prints) || !spec.prints.length) return '';
  return spec.prints.map((item) => formatPrintItem(item, lang)).join(lang === 'ko' ? ' + ' : ' + ');
}

export function getProductDeliveryLines(input, lang = 'ko', options = {}) {
  const spec = getProductDeliverySpec(input);
  if (!spec) return [];
  const lines = [];
  if (spec.originals) lines.push(localize(spec.originals, lang));
  const next = profileNextYearCount(spec, input);
  const nextNote = next ? (lang === 'en' ? ` (shoots from 2027: ${next})` : lang === 'de' ? ` (Shootings ab 2027: ${next})` : ` (2027년 촬영 ${next}장)`) : '';
  if (spec.retouchCount > 0) {
    lines.push((lang === 'en'
      ? `${spec.retouchCount} retouched photo${spec.retouchCount === 1 ? '' : 's'}`
      : lang === 'de'
        ? (spec.retouchCount === 1 ? '1 retuschiertes Foto' : `${spec.retouchCount} retuschierte Fotos`)
        : `보정본 ${spec.retouchCount}장`) + nextNote);
  }
  // 프리웨딩 Premium 의 영상은 2026년 가격(€1,100)에만 들어 있다 — 2027년 예약(€950)은 사진만, 영상은 옵션 €300. 가격을 모르는 호출(셀렉)은 그대로.
  if (spec.video && !(spec.id === 'wprm' && Number(input?.p) > 0 && Number(input.p) < 1100)) lines.push(localize(spec.video, lang));
  const printSummary = getProductIncludedPrintSummary(input, lang);
  if (printSummary) {
    lines.push((lang === 'en'
      ? `Prints included: ${printSummary}`
      : lang === 'de'
        ? `Drucke inklusive: ${printSummary}`
        : `출력물: ${printSummary}`) + nextNote);
  } else if (options.includeNoPrintLine) {
    lines.push(lang === 'en'
      ? 'No prints included'
      : lang === 'de'
        ? 'Keine Drucke inklusive'
        : '출력물: 포함 없음');
  }
  return lines.filter(Boolean);
}

export function getPrintNoneLabel(lang = 'ko') {
  return localize(PRINT_SIZE_LABELS.none, lang);
}
