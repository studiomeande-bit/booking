#!/usr/bin/env node
/* check-inquiry-reply.mjs — 문의 답장 자동 판정 (사장님 2026-12-14 "문의 상태 자동 정리")
 * Gmail 에서 우리 마지막 답장 vs 손님 마지막 메일을 비교: 답장했으면 '손님 답 대기'(브리핑 목록에서 뺌),
 * 손님 쪽이 최근이고 48시간 지났으면 '답장 필요'. 자동 접수 메일·관리자 알림은 답장으로 치지 않는다. */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d, _tz, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
  .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds()));
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
const H = 3600e3, now = Date.now();
const ago = (h) => new Date(now - h * H);
const MAIL = {   // 손님 주소 → 메일 목록
  'a@x.de': [{ from: 'Studio mean <studio.mean.de@gmail.com>', subject: '[Studio mean] Ihre Anfrage ist angekommen', d: ago(99) },
             { from: 'Studio mean <studio.mean.de@gmail.com>', subject: 'Re: [홈페이지 문의] Hochzeit — A', d: ago(90) }],  // 답장함
  'b@x.de': [{ from: 'Studio mean <studio.mean.de@gmail.com>', subject: '[Studio mean] 문의가 접수되었습니다', d: ago(70) }],     // 자동 메일뿐
  'c@x.de': [{ from: 'Studio mean <studio.mean.de@gmail.com>', subject: 'Re: Angebot', d: ago(80) },
             { from: 'C <c@x.de>', subject: 'Re: Angebot', d: ago(60), body: 'Danke, wir melden uns bald!\n\nAm 01.12. schrieb studio_mean <x>:\n> alter Text' }],  // 답장 뒤 손님이 다시 씀
  'd@x.de': [],
  'e@x.de': [],                                                                                                                  // 같은 이메일로 예약 있음                                                                                                                  // 메일 없음, 접수 10시간
};
let searches = [];
globalThis.GmailApp = { search: (q) => { searches.push(q); const e = (q.match(/from:(\S+)/) || [])[1]; return [{ getMessages: () => (MAIL[e] || []).map((m) => ({ getFrom: () => m.from, getSubject: () => m.subject, getDate: () => m.d, getPlainBody: () => m.body || '' })) }]; } };
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: fmt }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const stamp = (d) => fmt(d, '', 'yyyy-MM-dd HH:mm:ss');
// 리드 시트: 접수일시·상태·이름·이메일 … (LEAD_HEADERS 순서)
const leadRow = (at, status, name, email) => { const r = new Array(18).fill(''); r[0] = stamp(at); r[1] = status; r[2] = name; r[3] = email; return r; };
const leads = [leadRow(ago(100), '신규', 'A', 'a@x.de'), leadRow(ago(72), '신규', 'B', 'b@x.de'), leadRow(ago(90), '상담중', 'C', 'c@x.de'), leadRow(ago(10), '신규', 'D', 'd@x.de'), leadRow(ago(30), '상담중', 'E', 'e@x.de')];
const writes = [];
const sheet = (rows) => ({ getLastRow: () => rows.length + 1, getRange: (r, c, nr, nc) => ({ getValues: () => rows.map((x) => x.slice(0, nc)), getValue: () => rows[r - 2][c - 1], setValue: (v) => writes.push([r, c, v]) }) });
const M = new Function(`${gs}
function ensureSheets_(){ return {leadSheet: __lead, consultationSheet: __empty}; }
function getDbSheet(){ return __booking; }
return {buildUnifiedInquiries_, inquiryMailState_, syncInquiryReplyStatus_, LEAD_COL, BOOKING_COL, CONFIG};`.replace(/__lead/g, 'globalThis.__lead').replace(/__empty/g, 'globalThis.__empty').replace(/__booking/g, 'globalThis.__booking'));
globalThis.__lead = sheet(leads); globalThis.__empty = sheet([]);
const { buildUnifiedInquiries_, syncInquiryReplyStatus_, LEAD_COL, BOOKING_COL, CONFIG } = M();
const bk = new Array(CONFIG.BOOKING_HEADERS.length).fill(''); bk[BOOKING_COL['이메일']] = 'e@x.de'; bk[BOOKING_COL['고객명']] = 'E'; bk[BOOKING_COL['상태']] = '확정됨'; bk[BOOKING_COL['예약일시']] = '2026-12-20 10:00';
globalThis.__booking = sheet([bk]);

let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const r = buildUnifiedInquiries_({});
const by = Object.fromEntries(r.items.map((i) => [i.name, i]));
ok(by.A.awaitingCustomer === true && !by.A.needsReply, 'A: 사장님 Re: 답장 → 손님 답 대기', by.A);
ok(by.B.awaitingCustomer === false && by.B.needsReply === true, 'B: 자동 접수 메일만 + 72시간 → 답장 필요', by.B);
ok(by.C.customerLast === true && by.C.needsReply === false, 'C: 답장 뒤 손님이 다시 씀 → 손님 마지막 메일 확인(붉게 아님)', by.C);
ok(by.C.customerSnippet === 'Danke, wir melden uns bald!', 'C: 손님 새 글 첫 줄만(인용 제외)', by.C.customerSnippet);
ok(by.D.needsReply === false && by.D.awaitingCustomer === false, 'D: 접수 10시간 → 아직 아님', by.D);
ok(r.stale === 1 && r.awaitingCustomer === 1 && r.customerLast === 1, '집계: 답장 필요 1 · 손님 답 대기 1 · 손님 마지막 1', { stale: r.stale, aw: r.awaitingCustomer, cl: r.customerLast });
ok(searches.every((q) => / after:\d{4}\/\d{2}\/\d{2}$/.test(q)), 'Gmail 검색은 접수일 이후로 좁힌다', searches);
// 메일 조회를 끄면 종전 규칙(접수 후 3일)
const r0 = buildUnifiedInquiries_({ mail: false });
ok(r0.items.find((i) => i.name === 'A').needsReply === true && r0.items.find((i) => i.name === 'B').needsReply === true, 'mail:false → 일수 규칙');
// I1: 답장 확인된 '신규'만 상담중으로 (A 하나), 상담중 C·답장 없는 B·D 는 그대로
writes.length = 0;
const s = syncInquiryReplyStatus_();
const statusWrites = writes.filter((w) => w[1] === LEAD_COL['상태'] + 1);
ok(s.count === 2 && statusWrites.length === 2 && statusWrites.some((w) => w[0] === 2 && w[2] === '상담중') && statusWrites.some((w) => w[0] === 6 && w[2] === '예약전환'), 'I1: A(2행) 신규→상담중 · E(6행) 예약 있음→예약전환, 나머지 그대로', writes);
// 행이 밀려 이메일이 다르면 안 쓴다
leads[0][3] = 'other@x.de'; writes.length = 0;
// 목록은 다시 만들 때 이메일도 바뀌므로, 목록은 원래 이메일·시트는 다른 값이 되는 상황을 흉내: getValue 만 바꿔 끼운다
const lead2 = sheet(leads.map((x, i) => (i === 0 ? [...x.slice(0, 3), 'a@x.de', ...x.slice(4)] : x)));
lead2.getRange = ((orig) => (r, c, nr, nc) => { const g = orig(r, c, nr, nc); return { ...g, getValue: () => (r === 2 && c === LEAD_COL['이메일'] + 1 ? 'other@x.de' : g.getValue()) }; })(lead2.getRange);
globalThis.__lead = lead2;
syncInquiryReplyStatus_();
ok(!writes.some((w) => w[0] === 2), 'I1: 시트 이메일 불일치(행 밀림) → 그 행은 안 씀', writes);
console.log(fail ? `FAIL ${fail}` : 'PASS check-inquiry-reply');
process.exit(fail ? 1 : 0);
