#!/usr/bin/env node
/**
 * check-studio-baby-duration.mjs — 백일·돌 스튜디오 Basic = 촬영 45분, 두 길이 경로가 같은 값
 *
 * 왜(사장님 2026-12-08): 가족사진은 프로필 옵션으로 끼우지 않고 스튜디오로 올려 보낸다. 대신 "아기를 30분에?"
 *   걱정을 없애려고 백일·돌일 때만 스튜디오 Basic 촬영을 45분으로 늘렸다(가격 불변).
 *   캘린더 블록 길이는 견적(calculateQuote_)과 예약행 재동기화(getBookingDurationMinFromRow_) 두 경로가 따로 계산한다 —
 *   한쪽만 45분이면 비는 15분이 온라인 슬롯으로 열려 겹침 예약이 난다(2026-10-06 여권 사고와 같은 모양).
 * 어떻게: Code.gs 를 통째로 올려 진짜 함수를 돌린다.
 */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gs = readFileSync(join(ROOT, 'appscript', 'Code.gs'), 'utf8');
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  // '지금'(new Date()) 은 globalThis.__today 로 고정 — 2027 가격표는 예약 받는 때로 갈린다. 다른 날짜는 실제 값으로 포맷.
  Utilities: { formatDate: (d, tz, f) => {
    const t = Math.abs(d.getTime() - Date.now()) < 60000 ? new Date(`${globalThis.__today || '2026-12-08'}T12:00:00`) : d;
    const z = (n) => String(n).padStart(2, '0');
    return String(f || 'yyyy-MM-dd').replace('yyyy', t.getFullYear()).replace('MM', z(t.getMonth() + 1)).replace('dd', z(t.getDate()))
      .replace('HH', z(t.getHours())).replace('mm', z(t.getMinutes())).replace('ss', z(t.getSeconds()));
  } }, Session: { getScriptTimeZone: () => 'Europe/Berlin' },
  ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const PRODUCTS = [
  { id: 'pass', g: 'pass', t: 'passport', p: 30, d: 15, prep: 0, nameKo: '여권/비자' },
  { id: 'sb', g: 'stud', t: 'group', p: 170, d: 30, prep: 15, nameKo: '스튜디오 Basic' },
  { id: 'sp', g: 'stud', t: 'group', p: 240, d: 60, prep: 15, nameKo: '스튜디오 Plus' },
  { id: 'sbd', g: 'stud', t: 'group', p: 200, d: 45, prep: 15, nameKo: '백일·돌 스튜디오', nameEn: '100 Days & 1st Birthday Studio', nameDe: 'Studio 100. Tag & 1. Geburtstag' },
  { id: 'bdb', g: 'stud', t: 'group', p: 150, d: 45, prep: 30, nameKo: '백일·돌 아기 단독', nameEn: '100 Days & 1st Birthday Baby Only', nameDe: '100 Tage & 1. Geburtstag Nur Baby' },
  { id: 'bd', g: 'stud', t: 'group', p: 270, d: 45, prep: 30, nameKo: '백일·돌 베이직', nameEn: '100 Days & 1st Birthday Basic', nameDe: '100 Tage & 1. Geburtstag Basic' },
  { id: 'bdp', g: 'stud', t: 'group', p: 370, d: 60, prep: 30, nameKo: '백일·돌 플러스', nameEn: '100 Days & 1st Birthday Plus', nameDe: '100 Tage & 1. Geburtstag Plus' },
  { id: 'ob', g: 'snap', t: 'snap', p: 150, d: 60, prep: 15, nameKo: '야외/홈스냅 Basic' },
  { id: 'pb', g: 'prof', t: 'single', p: 65, d: 15, prep: 15, nameKo: '프로필 Basic' },
  { id: 'pp', g: 'prof', t: 'single', p: 155, d: 60, prep: 15, nameKo: '프로필 Professional' },
  { id: 'wp', g: 'wed', t: 'single', p: 650, d: 240, prep: 60, nameKo: '프리웨딩 Plus' },
  { id: 'wprm', g: 'wed', t: 'single', p: 950, d: 360, prep: 60, nameKo: '프리웨딩 Premium' },
];   // 시트 = 2027 새 가격(pp 155·pb 65·wprm 950). 2026 예약은 LEGACY_PRICE_BEFORE_2027
const M = new Function(`${gs}
function getCachedProducts_(){return ${JSON.stringify(PRODUCTS)};}
function getPromoProducts_(){return [];} function getTfpProducts_(){return [];}
function getSettingsMap_(){return {return_discount:'10'};}
function getProductById_(id){return getCachedProducts_().find(function(p){return p.id===id;});}
return {_dolIncluded_,isPublicBookingProduct_,getStudioBabyShootMin_,calculateQuote_,getRetouchInfo_,getBookingPricedAt_,getCustomerProducts_,getBookingDurationMinFromRow_,getBookingFootprintMinFromRow_,_bookingQuoteContextFromRow_,getSelectProductKey_,getSelectIncludedPrintQuota_,BOOKING_COL,CONFIG};`)();
let fail = 0;
const ok = (c, label, got) => { if (c) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — 실제: ${JSON.stringify(got)}`}`); };
const row = (group, product, memo, people = 3, extra = '') => {
  const r = new Array(M.CONFIG.BOOKING_HEADERS.length).fill('');
  r[M.BOOKING_COL['촬영종류']] = group; r[M.BOOKING_COL['상품']] = product;
  r[M.BOOKING_COL['요청사항']] = memo; r[M.BOOKING_COL['인원']] = people;
  r[M.BOOKING_COL['추가항목']] = extra;
  return r;
};
// [상품, babyType, 요청사항 표기, 기대 촬영분]
for (const [id, name, group, baby, memo, shoot] of [
  ['sb', '스튜디오 Basic', 'stud', 'dol', '[돌촬영] [배경:white]', 45],
  ['sb', '스튜디오 Basic', 'stud', 'baekil', '[백일촬영] [배경:beige]', 45],
  ['sb', '스튜디오 Basic', 'stud', '', '[배경:white]', 30],
  ['sb', '스튜디오 Basic', 'stud', 'infant', '[일반 영유아]', 30],
  ['sp', '스튜디오 Plus', 'stud', 'dol', '[돌촬영]', 60],
  ['pp', '프로필 Professional', 'prof', 'dol', '[돌촬영]', 60],
]) {
  const q = M.calculateQuote_({ itemId: id, people: 3, date: '2027-02-10', babyType: baby });
  ok(q.shootDuration === shoot && q.totalDuration === shoot + 15, `견적 ${id}/${baby || '-'}: 촬영 ${shoot} · 슬롯 ${shoot + 15}`, [q.shootDuration, q.totalDuration]);
  const rowMin = M.getBookingDurationMinFromRow_(row(group, name, memo), 60);
  ok(rowMin === shoot, `행 재동기화 ${id}/${memo}: ${shoot}분 (견적과 같아야 함)`, rowMin);
}
// 수동 추가 행: 라벨이 추가항목('아기촬영: 돌촬영')에만 있다 → 45, 일정변경 충돌 창 60
const manual = row('stud', '스튜디오 Basic', '', 3, '아기촬영: 돌촬영');
ok(M.getBookingDurationMinFromRow_(manual, 60) === 45, '수동 추가 행(추가항목 라벨) 45분', M.getBookingDurationMinFromRow_(manual, 60));
ok(M.getBookingFootprintMinFromRow_(manual) === 60, '일정변경·시간지정 충돌 창 = 45 + 준비 15', M.getBookingFootprintMinFromRow_(manual));
ok(M._bookingQuoteContextFromRow_(manual).babyType === 'dol', '재견적 맥락도 같은 판정(dol)', M._bookingQuoteContextFromRow_(manual).babyType);
// 자유 문구는 길이를 바꾸지 않는다(견적 화면은 칩만 본다) — 두 경로 모두 30
const loose = row('stud', '스튜디오 Basic', '돌잔치 끝나고 가족사진, 백일 기념');
ok(M.getBookingDurationMinFromRow_(loose, 60) === 30, '자유 문구 돌잔치/백일 → 30분(견적과 같게)', M.getBookingDurationMinFromRow_(loose, 60));
ok(M.getBookingFootprintMinFromRow_(row('stud', '스튜디오 Basic', '')) === 45, '일반 Basic 충돌 창 45 그대로');
// 같은 이름 함수가 두 번 선언되면 뒤 것이 조용히 이긴다(12/08 리뷰 적발)
for (const fn of ['parseBookingBabyTypeFromRow_', 'parseBookingBabyTagFromRow_', 'parseBookingBabyTypeFromText_', 'getStudioBabyShootMin_']) {
  const n = (gs.match(new RegExp(`^function ${fn}\\(`, 'gm')) || []).length;
  ok(n === 1, `function ${fn} 선언 1회`, n);
}
// 생성 셔틀(Public.gs 견적·슬롯, Board.gs)도 같은 규칙을 실어야 한다 — 빌드 안 하면 예약 화면은 30분으로 남는다
for (const f of ['appscript-public/Public.gs', 'appscript-board/Board.gs']) {
  const src = readFileSync(join(ROOT, f), 'utf8');
  ok(/function getStudioBabyShootMin_\(/.test(src), `${f} 에 getStudioBabyShootMin_ 포함(재생성 필요: build-public-api / build-board-api)`);
}
// 형제 옵션(프로필 + 백일·돌만): 첫째 +35, 그 뒤 +30, 시간 추가 없음(12/08 정정) — 견적·행·재견적 맥락이 같은 값
const s2 = M.calculateQuote_({ itemId: 'pp', people: 1, date: '2027-02-10', babyType: 'dol', siblingCount: 2 });
ok(s2.totalPrice === 130 + 35 + 30 && s2.shootDuration === 60, 'Pro 돌 + 형제 2명 = €195 · 촬영 60분 그대로', [s2.totalPrice, s2.shootDuration]);
const s4 = M.calculateQuote_({ itemId: 'pp', people: 1, date: '2027-02-10', babyType: 'baekil', siblingCount: 9 });
ok(s4.siblingCount === 3 && s4.totalPrice === 130 + 35 + 60, '형제 최대 3명으로 자름', [s4.siblingCount, s4.totalPrice]);
for (const [id, baby] of [['pp', 'infant'], ['pp', ''], ['sb', 'dol']]) {
  const q = M.calculateQuote_({ itemId: id, people: 3, date: '2027-02-10', babyType: baby, siblingCount: 2 });
  ok(q.siblingCount === 0 && !q.siblingFee, `형제 옵션 대상 아님: ${id}/${baby || '-'}`, [q.siblingCount, q.siblingFee]);
}
const sibRow = row('prof', '프로필 Professional', '[돌촬영]', 1, '아기촬영: 돌촬영 | 형제추가: 2명 / +65€');
ok(M.getBookingDurationMinFromRow_(sibRow, 60) === 60, '행 재동기화: 형제 2명이어도 60분(견적과 같게)', M.getBookingDurationMinFromRow_(sibRow, 60));
ok(M._bookingQuoteContextFromRow_(sibRow).siblingCount === 2, '재견적 맥락 siblingCount 2', M._bookingQuoteContextFromRow_(sibRow).siblingCount);
// 가격은 그대로
const a = M.calculateQuote_({ itemId: 'sb', people: 3, date: '2027-02-10', babyType: 'dol' });
const b = M.calculateQuote_({ itemId: 'sb', people: 3, date: '2027-02-10' });
ok(a.totalPrice === b.totalPrice && a.totalPrice === 200, '백일·돌이어도 스튜디오 Basic 3인 €200 그대로', [a.totalPrice, b.totalPrice]);
// 여권 콤보 가산은 45분 위에 얹힌다(두 경로 동일)
const c = M.calculateQuote_({ itemId: 'sb', people: 3, date: '2027-02-10', babyType: 'dol', passAddon: true, passAddonPeople: 1 });
ok(c.shootDuration === 60, '백일·돌 Basic + 여권 1인 = 45 + 15', c.shootDuration);

// 2027 가격표(사장님 2026-12-09): 2026-12-31까지 **받은 예약**은 촬영일과 무관하게 옛 가격, 2027-01-01부터 받는 예약은 시트 새 가격.
const at = (today, req) => { globalThis.__today = today; try { return M.calculateQuote_(req); } finally { globalThis.__today = ''; } };
for (const [today, date, people, want] of [['2026-12-09', '2027-03-06', 2, 170], ['2026-12-09', '2026-12-19', 3, 200], ['2027-01-01', '2027-01-09', 2, 200], ['2027-01-05', '2027-03-06', 3, 230], ['2027-01-05', '2027-03-06', 4, 260], ['2026-12-31', '', 2, 170]]) {
  const q = at(today, { itemId: 'sbd', people, date, babyType: 'dol' });
  ok(q.totalPrice === want && q.shootDuration === 45 && q.totalDuration === 60, `sbd 예약 ${today} → 촬영 ${date || '-'} ${people}인 = €${want} · 촬영 45`, [q.totalPrice, q.shootDuration, q.totalDuration]);
}
for (const [id, p26, p27] of [['pb', 55, 65], ['pp', 130, 155]]) {
  ok(at('2026-12-20', { itemId: id, people: 1, date: '2027-02-10' }).totalPrice === p26, `${id} 2026 예약(2027 촬영) = €${p26}`, at('2026-12-20', { itemId: id, people: 1, date: '2027-02-10' }).totalPrice);
  ok(at('2027-01-02', { itemId: id, people: 1, date: '2027-02-10' }).totalPrice === p27, `${id} 2027 예약 = €${p27}`, at('2027-01-02', { itemId: id, people: 1, date: '2027-02-10' }).totalPrice);
}
// 기존 예약 재견적(상품변경·인보이스)은 예약 받은 때 — 2027 에 다시 계산해도 12월 예약은 옛 가격
ok(at('2027-02-01', { itemId: 'pp', people: 1, date: '2027-02-10', priceAsOf: '2026-12-15 10:00' }).totalPrice === 130, '2027 재견적 + priceAsOf 2026-12 = €130');
ok(at('2027-02-01', { itemId: 'sbd', people: 2, date: '2027-02-10', asOf: new Date('2026-12-15T10:00:00') }).totalPrice === 170, 'asOf(Date) 만 있어도 옛 가격');
// 프리웨딩 영상 옵션 €300 — 2026 예약 Premium 은 영상 포함이라 안 판다
const v1 = at('2027-01-03', { itemId: 'wprm', people: 2, date: '2027-05-01', optionKeys: ['video'] });
ok(v1.totalPrice === 1250 && v1.optionKeys.includes('video'), '2027 Premium €950 + 영상 €300', [v1.totalPrice, v1.optionKeys]);
const v2 = at('2026-12-20', { itemId: 'wprm', people: 2, date: '2027-05-01', optionKeys: ['video'] });
ok(v2.totalPrice === 1100 && !v2.optionKeys.includes('video'), '2026 예약 Premium = €1,100 영상 포함, 옵션 키 지움', [v2.totalPrice, v2.optionKeys]);
ok(at('2026-12-20', { itemId: 'wp', people: 2, date: '2027-05-01', optionKeys: ['video'] }).totalPrice === 950, 'Plus + 영상 = €950(2026 예약도 판매)');
ok(!at('2027-01-03', { itemId: 'pp', people: 1, date: '2027-05-01', optionKeys: ['video'] }).optionKeys.includes('video'), '웨딩 외 상품엔 영상 옵션 없음');
// 추가 보정 단가 — 2026 예약 €10, 2027 예약 €15, 웨딩 €20
ok(M.getRetouchInfo_('stud', '스튜디오 Basic', '2026-12-10 10:00').price === 10, '추가 보정 2026 예약 €10');
ok(M.getRetouchInfo_('snap', '야외/홈스냅 Plus', '2027-01-02 09:00').price === 15, '추가 보정 2027 예약 €15');
ok(M.getRetouchInfo_('wed', '프리웨딩 Plus', '2026-12-10').price === 20, '웨딩 추가 보정 €20 그대로');
// 예약 받은 때 = 동의시각·accepted_at·확정일시 중 가장 이른 값(마케팅 동의 변경이 동의시각을 덮어씀), 없으면 촬영일
const pr = row('prof', '프로필 Professional', '', 1);
pr[M.BOOKING_COL['동의시각']] = '2027-02-01 10:00:00'; pr[M.BOOKING_COL['확정일시']] = '2026-12-20 11:00'; pr[M.BOOKING_COL['예약일시']] = '2027-03-01 10:00';
ok(at('2027-02-02', { itemId: 'pp', people: 1, date: '2027-03-01', priceAsOf: M.getBookingPricedAt_(pr) }).totalPrice === 130, 'pricedAt = 가장 이른 열(12-20) → 옛 가격');
const pr2 = row('prof', '프로필 Professional', '', 1); pr2[M.BOOKING_COL['예약일시']] = '2025-06-01 10:00';
ok(String(M.getBookingPricedAt_(pr2)).startsWith('2025-06-01'), '열 없는 옛 행 = 촬영일', M.getBookingPricedAt_(pr2));
// 공개 카탈로그 = 지금 예약 가격 + 새 가격 pNext(12월만)
globalThis.__today = '2026-12-09';
const cat26 = M.getCustomerProducts_().find((x) => x.id === 'pp');
globalThis.__today = '2027-01-01';
const cat27 = M.getCustomerProducts_().find((x) => x.id === 'pp');
globalThis.__today = '';
ok(cat26.p === 130 && cat26.pNext === 155 && cat27.p === 155 && cat27.pNext === undefined, '공개 카탈로그 12월 €130(+pNext 155), 1월 €155', [cat26, cat27].map((x) => [x.p, x.pNext]));
ok(M.calculateQuote_({ itemId: 'sb', people: 2, date: '2027-02-10' }).totalPrice === 170, '스튜디오 Basic 자체 가격은 그대로 €170');
ok(at('2026-12-09', { itemId: 'sbd', people: 2, date: '2027-02-10' }).depositAmount === 50, 'sbd 계약금 €50');
const sbdRow = row('stud', '백일·돌 스튜디오', '[돌촬영]', 3);
ok(M.getBookingDurationMinFromRow_(sbdRow, 60) === 45, '행 재동기화 sbd 45분(견적과 같게)', M.getBookingDurationMinFromRow_(sbdRow, 60));
ok(M.getBookingFootprintMinFromRow_(sbdRow) === 60, 'sbd 충돌 창 45 + 준비 15', M.getBookingFootprintMinFromRow_(sbdRow));
ok(M.getSelectProductKey_('stud', '백일·돌 스튜디오') === 'sbd', '셀렉 상품 키 = sbd', M.getSelectProductKey_('stud', '백일·돌 스튜디오'));
ok(JSON.stringify(M.getSelectIncludedPrintQuota_('stud', '백일·돌 스튜디오')) === JSON.stringify(M.getSelectIncludedPrintQuota_('stud', '스튜디오 Basic')), '셀렉 포함 인화 = Basic 과 같음(A4 1 + 6x4 2)');
// 급행 기준가도 같은 규칙: 2026 예약 sbd 급행 = Basic €170 의 비율, 2027 예약 = €200 의 비율
const e26 = at('2026-12-19', { itemId: 'sbd', people: 2, date: '2027-02-10', babyType: 'dol', optionKeys: ['express'] });
const e27 = at('2027-01-04', { itemId: 'sbd', people: 2, date: '2027-02-10', babyType: 'dol', optionKeys: ['express'] });
const eSb = at('2026-12-19', { itemId: 'sb', people: 2, date: '2027-02-10', optionKeys: ['express'] });
ok(e26.expressFee > 0 && e26.expressFee === eSb.expressFee && e26.totalPrice === eSb.totalPrice, '2026 예약 sbd 급행 = Basic 급행과 같음', [e26.expressFee, eSb.expressFee, e26.totalPrice, eSb.totalPrice]);
ok(e27.expressFee > e26.expressFee && e27.totalPrice === 200 + e27.expressFee, '2027 예약 sbd 급행 = €200 기준', [e27.expressFee, e27.totalPrice]);
ok(/const base=getScheduledBasePrice_\(item,getBookingPricedAt_\(row\)\);/.test(gs), '인보이스 기본가 줄(_appendEngineInvoiceLines_)도 예약 받은 때 기준');
ok(/priceAsOf:getBookingPricedAt_\(row\)\}\);/.test(gs), '인보이스 엔진 견적도 priceAsOf 를 넘김');
const pub = readFileSync(join(ROOT, 'appscript-public/Public.gs'), 'utf8');
ok(/function getScheduledBasePrice_\(/.test(pub) && /function getCustomerProducts_\(\)\{\n  return getCachedProducts_\(\)\.filter\(isPublicBookingProduct_\)\.map/.test(pub), 'Public.gs 에 2027 가격표 포함(재생성 필요: build-public-api) — 예약 화면 카탈로그·견적은 셔틀이 계산');

// ── 2027 백일·돌 라인(사장님 2026-12-09): bdb 아기 단독 €150(1인) · bd 베이직 €270(3인) · bdp 플러스 €370(3인), 추가 1인 €30 ──
const inCat = (today, id) => { globalThis.__today = today; try { return M.getCustomerProducts_().some((x) => x.id === id); } finally { globalThis.__today = ''; } };
for (const id of ['bdb', 'bd', 'bdp']) {
  ok(!inCat('2026-12-31', id) && inCat('2027-01-01', id), `${id}: 2026-12-31 카탈로그에 없음 → 2027-01-01 있음`);
}
for (const [id, people, want] of [['bdb', 1, 150], ['bdb', 3, 210], ['bd', 3, 270], ['bd', 4, 300], ['bdp', 3, 370], ['bdp', 4, 400]]) {
  const q = at('2027-01-05', { itemId: id, people, date: '2027-02-10', babyType: 'dol' });
  ok(q.totalPrice === want, `${id} ${people}인 = €${want}`, q.totalPrice);
}
for (const [id, shoot] of [['bdb', 45], ['bd', 45], ['bdp', 60]]) {
  const q = at('2027-01-05', { itemId: id, people: 3, date: '2027-02-10' });
  ok(q.shootDuration === shoot && q.totalDuration === shoot + 30, `${id} 촬영 ${shoot} · 슬롯 ${shoot + 30}(준비 15 + 상차림 15)`, [q.shootDuration, q.totalDuration]);
}
// 5인 이상 = 추가비 전체 10% 할인(2027 예약부터)
for (const [today, id, people, want] of [['2027-01-05', 'sb', 5, 170 + 81], ['2027-01-05', 'sb', 4, 170 + 60], ['2026-12-20', 'sb', 5, 170 + 90], ['2027-01-05', 'bd', 5, 270 + 54], ['2027-01-05', 'bdb', 5, 150 + 108], ['2027-01-05', 'ob', 6, 150 + 108]]) {
  const q = at(today, { itemId: id, people, date: '2027-02-10' });
  ok(q.totalPrice === want, `${id} ${people}인 예약 ${today} = €${want}`, [q.totalPrice, q.largeGroupDiscount]);
}
// sb 45분 규칙은 2026 에 받은 예약만 — 2027 예약 sb+돌 = 30, 12월 예약 행은 2027 에 재동기화해도 45
ok(at('2027-01-05', { itemId: 'sb', people: 3, date: '2027-02-10', babyType: 'dol' }).shootDuration === 30, '2027 예약 sb+돌 = 30분');
const decRow = row('stud', '스튜디오 Basic', '[돌촬영]', 3); decRow[M.BOOKING_COL['동의시각']] = '2026-12-20 10:00:00';
globalThis.__today = '2027-02-01';
ok(M.getBookingDurationMinFromRow_(decRow, 60) === 45, '12월 예약 sb 돌 행 = 2027 재동기화에도 45', M.getBookingDurationMinFromRow_(decRow, 60));
globalThis.__today = '';
// 상차림·한복 무료 = 2027 예약부터 라인만
for (const [g, id, pricedAt, want] of [['stud', 'sb', '2026-12-15', true], ['stud', 'sb', '2027-01-02', false], ['prof', 'pp', '2026-12-15', true], ['prof', 'pp', '2027-01-02', false], ['snap', 'ob', '2027-01-02', false], ['snap', 'ob', '2026-12-15', false], ['snap', 'op', '2026-12-15', false], ['stud', 'bd', '2027-01-02', true], ['stud', 'bdb', '2027-01-02', true]]) {
  ok(M._dolIncluded_(g, { id }, '', pricedAt) === want, `상차림 무료 ${id} 예약 ${pricedAt} = ${want}`, M._dolIncluded_(g, { id }, '', pricedAt));
}
// 셀렉: 포함 보정 3/5/8 · 인화 = 보정 장수
for (const [name, n, quota] of [['백일·돌 아기 단독', 3, 'basic_10x15×3'], ['백일·돌 베이직', 5, 'basic_a4×1,basic_10x15×4'], ['백일·돌 플러스', 8, 'basic_a4×2,basic_10x15×6']]) {
  ok(M.getRetouchInfo_('stud', name, '2027-01-05').count === n && M.getRetouchInfo_('stud', name, '2027-01-05').price === 15, `${name} 보정 ${n}장 · 추가 €15`, M.getRetouchInfo_('stud', name, '2027-01-05'));
  const q = M.getSelectIncludedPrintQuota_('stud', name).map((x) => `${x.id}×${x.qty}`).join(',');
  ok(q === quota, `${name} 인화 ${quota}`, q);
}
ok(M.getSelectProductKey_('stud', '백일·돌 플러스 (옛 이름)') === 'bdp' && M.getSelectProductKey_('stud', '100 Tage & 1. Geburtstag Nur Baby x') === 'bdb', '이름 폴백 → bdp/bdb');
ok(/inkl\. '\+bp\+/.test(gs), '인보이스 기본 인원 줄 = 상품 기본 인원(라인 1/3)');

if (fail) { console.error(`check-studio-baby-duration: ${fail}건 실패`); process.exit(1); }
console.log('check-studio-baby-duration: OK (견적·행 재동기화 두 경로 45분 일치, 2027 가격표 = 예약 받은 때 기준)');
