#!/usr/bin/env node
/* check-color-profile.mjs — 컬러프로필(cp, 사장님 2026-12-13)
 * 2027-01-01 예약부터 공개 · €49 고정(아이·재방문 할인·급행 없음) · 토요일 +€10 · 프로필 타일과 분리(프런트 별도 검사 없음) */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
let today = '2026-12-13';
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: () => today }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const PRODUCTS = [
  { id: 'cp', g: 'prof', t: 'single', p: 49, d: 30, prep: 0, nameKo: '컬러프로필', descKo: '배경색 1개 선택' },
  { id: 'pb', g: 'prof', t: 'single', p: 65, d: 15, prep: 15, nameKo: '프로필 Basic' },
];
const M = new Function(`${gs}
function getCachedProducts_(){ return ${JSON.stringify(PRODUCTS)}; }
function getPromoProducts_(){return [];} function getTfpProducts_(){return [];}
function getSettingsMap_(){ return {return_discount:'10',express_rate:'20'}; }
function getProductById_(id){ return getCachedProducts_().find(function(p){return p.id===id;}); }
return {calculateQuote_,getCustomerProducts_,isReturnDiscountEligibleItem_,isReturnDiscountEligibleBookingRow_,getExpressFeeForItem_,BOOKING_COL};`)();
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const ids = () => M.getCustomerProducts_().map((p) => p.id);
ok(!ids().includes('cp') && ids().includes('pb'), '2026년: 예약 화면 카탈로그에 컬러프로필 없음', ids());
today = '2027-01-01';
ok(ids().includes('cp'), '2027-01-01부터 공개', ids());
const q = (o) => M.calculateQuote_(Object.assign({ itemId: 'cp', people: 1 }, o));
ok(q({ date: '2027-01-12' }).totalPrice === 49, '평일 €49', q({ date: '2027-01-12' }).totalPrice);
ok(q({ date: '2027-01-16' }).totalPrice === 59, '토요일 €59(+€10)', q({ date: '2027-01-16' }).totalPrice);
ok(q({ date: '2027-01-12', ageGroup: 'kids' }).totalPrice === 49, '아이 할인 없음', q({ date: '2027-01-12', ageGroup: 'kids' }).totalPrice);
ok(q({ date: '2027-01-12', ageGroup: 'kids', itemId: 'pb' }).totalPrice === 55, '(대조) 프로필 Basic 아이 할인은 그대로 -€10');
ok(!M.isReturnDiscountEligibleItem_(PRODUCTS[0]) && M.isReturnDiscountEligibleItem_(PRODUCTS[1]), '재방문 할인 대상 아님(Basic 은 대상)');
const row = []; row[M.BOOKING_COL['촬영종류']] = 'prof'; row[M.BOOKING_COL['상품']] = '컬러프로필';
ok(!M.isReturnDiscountEligibleBookingRow_(row), '예약 행 기준으로도 재방문 할인 대상 아님');
ok(M.getExpressFeeForItem_(PRODUCTS[0]) === 0, '급행 없음(현장 수령)');
const sat = q({ date: '2027-01-16' });
ok(sat.weekendSurcharge === 10 && !sat.deliveryEstimate, '토요일 할증 표기 · 전달 예정일 없음', [sat.weekendSurcharge, sat.deliveryEstimate]);
if (fail) { console.error(`\n✗ 컬러프로필 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 컬러프로필 — 2027-01-01부터 공개 · €49 · 토 €59 · 아이/재방문 할인·급행 없음');
