#!/usr/bin/env node
/* check-profile-plus-one.mjs — 2027년 촬영부터 프로필 보정본·포함 인화 1장씩 더 (사장님 2026-12-13)
 * Basic 1→2 · Business 2→3 · Professional 3→4. 기준 = 촬영일(가격은 예약 받은 때). 다른 상품은 그대로. */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const M = new Function(`${gs}
function getCachedProducts_(){ return []; }
function getSettingsMap_(){ return {}; }
return {getRetouchInfo_,getSelectIncludedPrintQuota_};`)();
const { getProductDeliverySpec, getProductIncludedPrintQuota } = await import('../frontend/shared/product-delivery.js');
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };

const OLD = '2026-11-20 10:00';   // 2026년에 받은 예약(옛 가격)
for (const [name, id, before, after] of [['프로필 Basic', 'pb', 1, 2], ['프로필 Business', 'pbus', 2, 3], ['프로필 Professional', 'pp', 3, 4]]) {
  const r26 = M.getRetouchInfo_('prof', name, OLD, '2026-12-30 10:00');
  const r27 = M.getRetouchInfo_('prof', name, OLD, '2027-01-02 10:00');
  ok(r26.count === before, `${name} 2026 촬영 = ${before}장`, r26);
  ok(r27.count === after, `${name} 2027 촬영 = ${after}장 (2026 예약이어도)`, r27);
  ok(r27.price === 10, `${name} 2026 예약 → 추가 보정 €10 그대로`, r27.price);
  ok(M.getRetouchInfo_('prof', name, '2027-01-05', new Date('2027-02-01T09:00:00')).count === after, `${name} 촬영일이 Date 객체여도 판정`);
  ok(M.getRetouchInfo_('prof', name, OLD, 'Tue Mar 31').count === before, `${name} 연도 없는 오염 촬영일 → 2027 아님`);
  const q26 = M.getSelectIncludedPrintQuota_('prof', name, '2026-12-30');
  const q27 = M.getSelectIncludedPrintQuota_('prof', name, '2027-01-02');
  ok(q26[0].qty === before && q27[0].qty === after, `${name} 포함 6×4 인화 ${before}→${after}장`, [q26, q27]);
  // 프런트(예약·셀렉)도 같은 규칙
  ok(getProductDeliverySpec({ id, group: 'prof', shootDate: '2026-12-30' }).retouchCount === before, `프런트 ${id} 2026 촬영 ${before}장`);
  ok(getProductDeliverySpec({ id, group: 'prof', shootDate: '2027-01-02' }).retouchCount === after, `프런트 ${id} 2027 촬영 ${after}장`);
  ok(getProductIncludedPrintQuota({ id, group: 'prof', shootDate: '2027-01-02' })[0].qty === after, `프런트 ${id} 2027 포함 인화 ${after}장`);
}
ok(M.getRetouchInfo_('stud', '스튜디오 Basic', OLD, '2027-03-01').count === 3, '스튜디오 Basic 은 그대로 3장');
ok(M.getSelectIncludedPrintQuota_('stud', '스튜디오 Basic', '2027-03-01').map((q) => q.qty).join() === '1,2', '스튜디오 포함 인화 그대로');
ok(getProductDeliverySpec({ id: 'sb', group: 'stud', shootDate: '2027-03-01' }).retouchCount === 3, '프런트 스튜디오 Basic 그대로 3장');

if (fail) { console.error(`\n✗ 프로필 +1 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 프로필 보정본 +1 — 2027년 촬영부터 Basic 2 · Business 3 · Professional 4 (포함 인화 같이), 2026 촬영·다른 상품 그대로');
