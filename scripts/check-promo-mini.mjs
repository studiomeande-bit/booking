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
return {calculateQuote_,getPromoProducts_,getPromoSlotTimes_,classifyEventType_,checkConflict_};`)(settings);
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

// 미니세션끼리는 연속 타임(여유 0), 다른 예약과는 15분 — 예약 1건이 앞 타임까지 닫던 문제(2026-12-13)
ok(M.classifyEventType_('연말 가족 미니세션 | Mila Park | 4인 | 99€') === 'M', '미니세션 캘린더 제목 = M');
ok(M.classifyEventType_('[대기] 연말 가족 미니세션 | A | 2인 | 99€') === 'M', '대기 표식이 붙어도 M');
const T = (hm) => new Date(`2026-12-19T${hm}:00`).getTime();
const ev = (a, b, type) => ({ start: T(a), end: T(b), type, location: '' });
const slots = ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'];
const open = (events, g = 'promo') => slots.filter((s) => !M.checkConflict_(events, T(s), T(s) + 30 * 60000, g, '')).join();
ok(open([ev('12:00', '12:30', 'M')]) === '09:30,10:00,10:30,11:00,11:30', '12:00 예약 1건 → 나머지 5타임 열림', open([ev('12:00', '12:30', 'M')]));
ok(open([ev('10:00', '10:30', 'M'), ev('11:30', '12:00', 'M')]) === '09:30,10:30,11:00,12:00', '10:00·11:30 예약 → 4타임 남음(전엔 0)', open([ev('10:00', '10:30', 'M'), ev('11:30', '12:00', 'M')]));
ok(open([ev('12:00', '12:30', 'M')], 'stud') === '09:30,10:00,10:30,11:00', '일반 스튜디오 예약은 미니세션과 15분 간격 유지', open([ev('12:00', '12:30', 'M')], 'stud'));
ok(open([ev('12:40', '13:40', 'B')]) === '09:30,10:00,10:30,11:00,11:30', '미니세션 ↔ 일반 스튜디오 예약 15분 간격', open([ev('12:40', '13:40', 'B')]));

if (fail) { console.error(`\n✗ 미니세션 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 연말 가족 미니세션 — 2~4인 €99 · 5인 €114 · 6인 €129 · 계약금 0 · 30분 창 · 슐튀테 숨김 · 시작 시각 파싱 · 미니세션끼리 연속 타임');
