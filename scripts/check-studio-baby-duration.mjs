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
  Utilities: { formatDate: () => '2026-12-08' }, Session: { getScriptTimeZone: () => 'Europe/Berlin' },
  ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const PRODUCTS = [
  { id: 'pass', g: 'pass', t: 'passport', p: 30, d: 15, prep: 0, nameKo: '여권/비자' },
  { id: 'sb', g: 'stud', t: 'group', p: 170, d: 30, prep: 15, nameKo: '스튜디오 Basic' },
  { id: 'sp', g: 'stud', t: 'group', p: 240, d: 60, prep: 15, nameKo: '스튜디오 Plus' },
  { id: 'sbd', g: 'stud', t: 'group', p: 200, d: 45, prep: 15, nameKo: '백일·돌 스튜디오', nameEn: '100 Days & 1st Birthday Studio', nameDe: 'Studio 100. Tag & 1. Geburtstag' },
  { id: 'pp', g: 'prof', t: 'single', p: 130, d: 60, prep: 15, nameKo: '프로필 Professional' },
];
const M = new Function(`${gs}
function getCachedProducts_(){return ${JSON.stringify(PRODUCTS)};}
function getPromoProducts_(){return [];} function getTfpProducts_(){return [];}
function getSettingsMap_(){return {return_discount:'10'};}
function getProductById_(id){return getCachedProducts_().find(function(p){return p.id===id;});}
return {calculateQuote_,getBookingDurationMinFromRow_,getBookingFootprintMinFromRow_,_bookingQuoteContextFromRow_,getSelectProductKey_,getSelectIncludedPrintQuota_,BOOKING_COL,CONFIG};`)();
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

// 백일·돌 스튜디오(sbd, 사장님 2026-12-09) — Basic + €30, 새 가격은 촬영일 2027-01-01부터. 2026 촬영 = Basic 가격.
for (const [date, people, want] of [['2027-01-01', 2, 200], ['2027-03-06', 3, 230], ['2027-03-06', 4, 260], ['2026-12-31', 2, 170], ['2026-12-19', 3, 200], ['', 2, 200]]) {
  const q = M.calculateQuote_({ itemId: 'sbd', people, date, babyType: 'dol' });
  ok(q.totalPrice === want && q.shootDuration === 45 && q.totalDuration === 60, `sbd ${date || '(날짜 없음)'} ${people}인 = €${want} · 촬영 45`, [q.totalPrice, q.shootDuration, q.totalDuration]);
}
ok(M.calculateQuote_({ itemId: 'sbd', people: 2, date: '2027-02-10', babyType: 'baekil', siblingCount: 2 }).siblingFee === 0, 'sbd 엔 형제 옵션 없음(인원으로 센다)');
ok(M.calculateQuote_({ itemId: 'sbd', people: 2, date: '2027-02-10' }).depositAmount === 50, 'sbd 계약금 €50');
ok(M.calculateQuote_({ itemId: 'sb', people: 2, date: '2027-02-10' }).totalPrice === 170, '스튜디오 Basic 자체 가격은 그대로 €170');
const sbdRow = row('stud', '백일·돌 스튜디오', '[돌촬영]', 3);
ok(M.getBookingDurationMinFromRow_(sbdRow, 60) === 45, '행 재동기화 sbd 45분(견적과 같게)', M.getBookingDurationMinFromRow_(sbdRow, 60));
ok(M.getBookingFootprintMinFromRow_(sbdRow) === 60, 'sbd 충돌 창 45 + 준비 15', M.getBookingFootprintMinFromRow_(sbdRow));
ok(M.getSelectProductKey_('stud', '백일·돌 스튜디오') === 'sbd', '셀렉 상품 키 = sbd', M.getSelectProductKey_('stud', '백일·돌 스튜디오'));
ok(JSON.stringify(M.getSelectIncludedPrintQuota_('stud', '백일·돌 스튜디오')) === JSON.stringify(M.getSelectIncludedPrintQuota_('stud', '스튜디오 Basic')), '셀렉 포함 인화 = Basic 과 같음(A4 1 + 6x4 2)');
// 급행·인보이스 기준가도 같은 날짜 규칙(리뷰 2026-12-09): 2026 sbd 급행 = Basic €170 의 비율, 2027 = €200 의 비율
const e26 = M.calculateQuote_({ itemId: 'sbd', people: 2, date: '2026-12-19', babyType: 'dol', optionKeys: ['express'] });
const e27 = M.calculateQuote_({ itemId: 'sbd', people: 2, date: '2027-02-10', babyType: 'dol', optionKeys: ['express'] });
const eSb = M.calculateQuote_({ itemId: 'sb', people: 2, date: '2026-12-19', optionKeys: ['express'] });
ok(e26.expressFee > 0 && e26.expressFee === eSb.expressFee && e26.totalPrice === eSb.totalPrice, '2026 sbd 급행 = Basic 급행과 같음', [e26.expressFee, eSb.expressFee, e26.totalPrice, eSb.totalPrice]);
ok(e27.expressFee > e26.expressFee && e27.totalPrice === 200 + e27.expressFee, '2027 sbd 급행 = €200 기준', [e27.expressFee, e27.totalPrice]);
ok(/const base=getBabyStudioBasePrice_\(item,date\);/.test(gs), '인보이스 기본가 줄(_appendEngineInvoiceLines_)도 날짜 규칙');
const pub = readFileSync(join(ROOT, 'appscript-public/Public.gs'), 'utf8');
ok(/function getBabyStudioBasePrice_\(/.test(pub), 'Public.gs 에 getBabyStudioBasePrice_ 포함(재생성 필요: build-public-api) — 예약 화면 견적은 셔틀이 계산');

if (fail) { console.error(`check-studio-baby-duration: ${fail}건 실패`); process.exit(1); }
console.log('check-studio-baby-duration: OK (견적·행 재동기화 두 경로 45분 일치, 백일·돌 스튜디오 2027 가격)');
