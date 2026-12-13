#!/usr/bin/env node
/* check-promo-mini.mjs — 연말 가족 미니세션(promo_xmas_mini_2026, 2026-12-19 1회)
 * 4인 기준 €99 · 5인부터 1인 +€15(최대 6인) · 계약금 0 · 15분+준비 15분 · 지난 시즌 슐튀테는 고객 목록에서 빠짐 · 시작 시각 설정 파싱 */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 19).replace('T', ' ') }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const settings = { promo_slot_times: '09:30, 10:00,10:30 11:00,bad,12:00' };
const M = new Function('settings', `${gs}
function getCachedProducts_(){ return []; }
function getSettingsMap_(){ return settings; }
return {calculateQuote_,getPromoProducts_,getPromoSlotTimes_};`)(settings);
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };

const q = (people, extra = {}) => M.calculateQuote_({ itemId: 'promo_xmas_mini_2026', people, ...extra });
for (const [p, want] of [[2, 99], [3, 99], [4, 99], [5, 114], [6, 129]]) {
  const r = q(p);
  ok(r.totalPrice === want, `${p}인 = €${want}`, r.totalPrice);
  ok(Number(r.depositAmount || 0) === 0, `${p}인 계약금 없음(현장 결제)`, r.depositAmount);
}
ok(q(2, { isReturn: true }).totalPrice === 99, '재방문이어도 €99 그대로', q(2, { isReturn: true }).totalPrice);
ok(q(2).totalDuration === 30, '캘린더 창 = 15분 촬영 + 준비 15분', q(2).totalDuration);
const promo = M.getPromoProducts_();
ok(promo.find((p) => p.id === 'promo_xmas_mini_2026').maxPeople === 6, '정원 6인(7인부터 제출 단계에서 막힘)');
ok(promo.filter((p) => !p.retired).map((p) => p.id).join() === 'promo_xmas_mini_2026', '고객에게 보이는 프로모 상품은 미니세션 하나', promo.map((p) => p.id + (p.retired ? '(retired)' : '')));
ok(M.getPromoSlotTimes_().join() === '09:30,10:00,10:30,11:00,12:00', '시작 시각 설정 파싱(형식 틀린 값은 버림)', M.getPromoSlotTimes_());

if (fail) { console.error(`\n✗ 미니세션 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 연말 가족 미니세션 — 2~4인 €99 · 5인 €114 · 6인 €129 · 계약금 0 · 30분 창 · 슐튀테 숨김 · 시작 시각 파싱');
