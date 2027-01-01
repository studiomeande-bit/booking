#!/usr/bin/env node
/* check-audit-1210.mjs — 2026-12-10 전체 로직 검수에서 고친 4건
 * ① 촬영 끝났거나(상태·예약일시 경과) 잔금까지 받은 예약은 계약금 독촉·자동취소 안 함(촬영 전 미입금은 그대로)
 * ② 셀렉 메일 사진 줄: 고객 입력(번호·메모·동그라미 글) escape
 * ③ 공개 quote·booking: 클라이언트 priceAsOf/asOf 무시
 * ④ 충돌 검사 조기 종료 창이 원거리 출장 버퍼(>60분)를 덮는다 */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
const sheetRows = []; const reminded = []; const cancelled = [];
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: (d, tz, f) => d.toISOString().slice(0, f === 'yyyy-MM-dd' ? 10 : 19).replace('T', ' ') }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const M = new Function('sheetRows', 'reminded', 'cancelled', `${gs}
function ensureSheets_(){ return { bookingSheet: { getDataRange:()=>({getValues:()=>sheetRows}), getRange:()=>({setValue(){}}) } }; }
function getDepositHold_(){ return {releaseDue:false}; }
function depositClockAgeDays_(){ return 12; }
function sendDepositReminderEmail_(ri){ reminded.push(ri); }
function autoCancelBookingForMissingDeposit_(ri){ cancelled.push(ri); }
function getPrintInfo_(){ return {label:''}; }
return {flagAndCancelOverdueDepositBookings_,buildSelectPhotoLineHtml_,checkConflict_,BOOKING_COL};`)(sheetRows, reminded, cancelled);
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };

// ① deposit
const C = M.BOOKING_COL; const width = Math.max(...Object.values(C)) + 1;
const mk = (status, when, balancePaid) => { const r = new Array(width).fill(''); r[C['상태']] = status; r[C['예약일시']] = when; r[C['총결제액']] = 170; r[C['계약금']] = 50; r[C['확정일시']] = '2026-11-24 09:00:00'; r[C['입금경고일시']] = '2026-12-01 09:00:00'; r[C['잔금결제여부']] = balancePaid ? 'Y' : ''; return r; };
sheetRows.push(new Array(width).fill('header'));
sheetRows.push(mk('확정됨', '2099-01-10 10:00', false));   // 2: 촬영 전 미입금 → 자동취소(설계대로)
sheetRows.push(mk('촬영완료', '2026-12-04 10:00', false));  // 3: 촬영완료 → 안 함
sheetRows.push(mk('확정됨', '2026-12-04 10:00', false));    // 4: 상태 안 바꿨지만 예약일시 지남 → 안 함
sheetRows.push(mk('확정됨', '2099-01-10 10:00', true));     // 5: 잔금 Y → 안 함
sheetRows.push(mk('작업완료', '2026-11-20 10:00', false));  // 6
M.flagAndCancelOverdueDepositBookings_();
ok(cancelled.join() === '2', '계약금 자동취소: 촬영 전 미입금만(촬영완료·일시 경과·잔금 완납은 제외)', cancelled);

// ② escape
const line = M.buildSelectPhotoLineHtml_({ num: '<img src=x>', note: '<a href="https://evil">ERP에서 보기</a>\n두번째' }, false);
ok(!/<a href="https:\/\/evil">/.test(line) && !/<img src=x>/.test(line) && /&lt;a href=/.test(line) && /<br>두번째/.test(line), '셀렉 메일 사진 줄 escape(줄바꿈은 유지)', line.slice(0, 200));

// ③ price date
ok(/delete payload\.priceAsOf; delete payload\.asOf;[^\n]*\n\s*return jsonOk_\(calculateQuote_\(payload\)\);/.test(gs), '공개 quote: priceAsOf/asOf 제거 후 견적');
ok(/throw new Error\('필수 정보 누락'\);\n\s*delete data\.priceAsOf; delete data\.asOf;/.test(gs), '공개 booking(processForm_): priceAsOf/asOf 제거');
const shim = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript-public', 'Shim.gs'), 'utf8');
ok(/delete payload\.priceAsOf; delete payload\.asOf;[^\n]*\n\s*return jsonOk_\(calculateQuote_\(payload\)\);/.test(shim), '셔틀 quote 도 priceAsOf/asOf 제거');

// ④ conflict window
const H = 3600000, base = Date.parse('2026-12-15T00:00:00Z');
const ev = [{ start: base + 14 * H, end: base + 17 * H, type: 'C', location: 'Heidelberg' }];
const far = M.checkConflict_(ev, base + 12 * H, base + 12.75 * H, 'prof', '');
const farAfter = M.checkConflict_([{ start: base + 9 * H, end: base + 12 * H, type: 'C', location: 'Heidelberg' }], base + 13.25 * H, base + 14 * H, 'prof', '');
ok(far === true && farAfter === true, '하이델베르크 출장 앞뒤 75분 간격은 충돌(버퍼 105분)', { far, farAfter });
ok(M.checkConflict_(ev, base + 9 * H, base + 9.75 * H, 'prof', '') === false, '충분히 먼 슬롯은 여전히 열림');

if (fail) { console.error(`\n✗ 12/10 검수 수리 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 12/10 검수 수리 — 계약금 자동취소 범위·셀렉 메일 escape·공개 가격일 무시·원거리 출장 버퍼');
