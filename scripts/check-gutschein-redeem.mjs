#!/usr/bin/env node
/* check-gutschein-redeem.mjs — 상품권 사용 가치(사장님 2026-12-13)
 * 2026년에 산 상품 상품권은 2027 가격 인상 뒤에도 추가금 없이 그 상품 · 금액권은 액면가 · 차감 상한 = 예약 잔액 */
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
const M = new Function(`${gs}
function getCachedProducts_(){ return [{id:'pbus',g:'prof',nameKo:'프로필 Business',nameDe:'Profil Business',p:115,d:30,prep:15}]; }
function getSettingsMap_(){ return {}; }
return {_gutscheinRedeemValue_,_validateGutscheinForPublicBooking_};`)();
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const prod = { voucherType: 'product', productId: 'pbus', people: 1, optionKeys: [], amount: 95, status: '판매완료', buyerRegistered: true, validUntil: '2029-12-31' };
const amt = { voucherType: 'amount', amount: 50, status: '판매완료', buyerRegistered: true, validUntil: '2029-12-31' };
ok(M._gutscheinRedeemValue_(prod) === 95, '2026년 안: 상품권 가치 = 발행가 €95', M._gutscheinRedeemValue_(prod));
today = '2027-01-05';
ok(M._gutscheinRedeemValue_(prod) === 115, '2027년: 2026년에 산 Business 상품권 = 지금 가격 €115 (추가금 없음)', M._gutscheinRedeemValue_(prod));
ok(M._gutscheinRedeemValue_(amt) === 50, '금액권은 액면가 그대로', M._gutscheinRedeemValue_(amt));
const v = M._validateGutscheinForPublicBooking_(prod, 'pbus', 115, '');
ok(v.ok && v.discountAmount === 115 && v.adjustedTotal === 0, '예약 화면: 2027 Business €115 예약에 상품권 → 0원', v);
const v2 = M._validateGutscheinForPublicBooking_(prod, 'pbus', 145, '');
ok(v2.discountAmount === 115 && v2.adjustedTotal === 30, '인원·옵션 추가분(€30)은 고객 부담', v2);
if (fail) { console.error(`\n✗ 상품권 사용 가치 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 상품권 사용 가치 — 2026 구매 상품권은 2027에도 추가금 없이 · 금액권 액면가 · 추가분은 고객 부담');
