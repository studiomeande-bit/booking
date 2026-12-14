#!/usr/bin/env node
/* check-ready-mails.mjs — '보낼 메일' 목록 (사장님 2026-12-14 "촬영 후 메일 버튼 하나")
 * 셀렉 링크: 촬영완료·셀렉 없음·여권/기업/수기/45일 밖 제외, 드라이브 폴더가 하나+사진 있어야 준비됨.
 * 보정 완료: 작업대기 + 보정본 사진 ≥ 요청 장수. 두 번 눌림 가드(onlyIfWaiting). */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs');
const gs = readFileSync(file, 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d, _tz, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds()));
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, GmailApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: fmt }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
const ymd = (daysAgo) => fmt(new Date(Date.now() - daysAgo * 864e5), '', 'yyyy-MM-dd');
const M = new Function(`${gs}
function ensureSheets_(){ return {ss:{}, bookingSheet: globalThis.__bk}; }
function ensureSelectSheet_(){ return globalThis.__sel; }
function resolveRetouchSubfolder_(link){ const n=globalThis.__retouch[link]; return n==null?{ok:false}:{ok:true,url:link+'/보정본',photos:n}; }
function findDriveFoldersForCustomerDate_(name){ return globalThis.__folders[name]||[]; }
function inspectSelectDeliveryFolder_(id){ return {ok:true,photos:globalThis.__photos[id]||0}; }
function assertAdmin_(){}
function getActiveSelectRowForBooking_(sh,bri){ const i=globalThis.__selRows.findIndex(r=>String(r[SELECT_COL['예약장부행']])===String(bri)); return i<0?null:{rowIndex:i+2,row:globalThis.__selRows[i]}; }
return {buildReadyMails_, sendRetouchCompleteAdmin, SELECT_COL, BOOKING_COL, CONFIG, SELECT_HEADERS};`)();
const { buildReadyMails_, sendRetouchCompleteAdmin, SELECT_COL, BOOKING_COL, CONFIG, SELECT_HEADERS } = M;
const sheet = (rows, width) => ({ getLastRow: () => rows.length + 1, getDataRange: () => ({ getValues: () => [new Array(width).fill('h'), ...rows] }), getRange: (r, c, nr, nc) => ({ getValues: () => rows.map((x) => x.slice(0, nc)) }) });
const selRow = (bri, status, name, photos, link) => { const r = new Array(SELECT_HEADERS.length).fill(''); r[SELECT_COL['예약장부행']] = bri; r[SELECT_COL['상태']] = status; r[SELECT_COL['고객명']] = name; r[SELECT_COL['선택사진']] = JSON.stringify(photos); r[SELECT_COL['드라이브링크']] = link; r[SELECT_COL['촬영일']] = ymd(20); return r; };
const bkRow = (daysAgo, status, name, email, group, product, type) => { const r = new Array(CONFIG.BOOKING_HEADERS.length).fill(''); r[BOOKING_COL['예약일시']] = ymd(daysAgo) + ' 10:00'; r[BOOKING_COL['상태']] = status; r[BOOKING_COL['고객명']] = name; r[BOOKING_COL['이메일']] = email; r[BOOKING_COL['촬영종류']] = group; r[BOOKING_COL['상품']] = product; r[BOOKING_COL['언어']] = 'ko'; if (type) r[BOOKING_COL['예약유형']] = type; return r; };
const three = [{ num: '0012' }, { num: '0040' }, { num: '0101' }];
globalThis.__selRows = [selRow(2, '작업대기', 'Ret', three, 'L1'), selRow(3, '작업대기', 'Half', three, 'L2'), selRow(4, '보정본발송', 'Done', three, 'L3'), selRow(5, '작업대기', 'PrintOnly', [{ num: '' }], 'L4')];
globalThis.__sel = sheet(globalThis.__selRows, SELECT_HEADERS.length);
globalThis.__retouch = { L1: 3, L2: 1, L3: 3, L4: 0 };
const bks = [
  bkRow(20, '촬영완료', 'Ret', 'r@x.de', 'stud', '스튜디오 Basic'),        // 2 — 셀렉 있음
  bkRow(20, '촬영완료', 'Half', 'h@x.de', 'stud', '스튜디오 Basic'),       // 3
  bkRow(20, '촬영완료', 'Done', 'd@x.de', 'stud', '스튜디오 Basic'),       // 4
  bkRow(20, '촬영완료', 'PrintOnly', 'p@x.de', 'stud', '스튜디오 Basic'),  // 5
  bkRow(3, '촬영완료', 'Neu', 'n@x.de', 'snap', '야외 스냅 Basic'),        // 6 → 셀렉 준비됨
  bkRow(2, '촬영완료', 'Pass', 'p2@x.de', 'pass', '여권사진'),             // 7 여권 제외
  bkRow(2, '촬영완료', 'Amb', 'a@x.de', 'prof', '프로필 Basic'),           // 8 폴더 애매 → 아직
  bkRow(60, '촬영완료', 'Old', 'o@x.de', 'prof', '프로필 Basic'),          // 9 45일 밖
  bkRow(2, '촬영완료', 'Hand', '수기등록', 'prof', '프로필 Basic'),         // 10 이메일 없음
  bkRow(1, '확정됨', 'Soon', 's@x.de', 'prof', '프로필 Basic'),            // 11 촬영 전
  bkRow(2, '촬영완료', 'Firma', 'f@x.de', 'biz', '행사', '기업'),           // 12 기업 제외
  bkRow(2, '촬영완료', 'Empty', 'e@x.de', 'prof', '프로필 Basic'),         // 13 폴더 사진 0
];
globalThis.__bk = sheet(bks, CONFIG.BOOKING_HEADERS.length);
globalThis.__folders = { Neu: [{ id: 'F1', name: `${ymd(3).slice(2).replace(/-/g, '')}_Neu`, url: 'u1', score: 100 }], Amb: [{ id: 'A1', score: 90, name: 'x' }, { id: 'A2', score: 90, name: 'y' }], Empty: [{ id: 'E1', score: 100, name: 'z', url: 'u3' }] };
globalThis.__photos = { F1: 120, E1: 0 };

let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const r = buildReadyMails_({});
const k = (arr) => arr.map((x) => x.kind + ':' + x.name).sort().join(',');
ok(k(r.items) === 'retouch:Ret,select:Neu', '준비됨 = 보정 완료 Ret(3/3) + 셀렉 링크 Neu', k(r.items));
ok(k(r.waiting) === 'retouch:Half,select:Amb,select:Empty', '아직 = Half(1/3) · Amb(폴더 애매) · Empty(사진 0)', k(r.waiting));
const neu = r.items.find((x) => x.name === 'Neu');
ok(neu.send.action === 'select-create' && neu.send.payload.data.bookingRowIndex === 6 && neu.send.payload.data.email === 'n@x.de' && !neu.send.payload.data.driveFolderId, '셀렉 발송 payload — 폴더는 발송 함수가 다시 찾는다', neu.send);
const ret = r.items.find((x) => x.name === 'Ret');
ok(ret.send.action === 'select-retouch-send' && ret.send.payload.bookingRowIndex === 2 && ret.send.payload.onlyIfWaiting === true, '보정 완료 payload — onlyIfWaiting', ret.send);
ok(r.waiting.find((x) => x.name === 'Amb').reason.includes('여러 개'), '애매한 폴더 사유 표시');
// 두 번 눌림 가드: 이미 보정본발송인 세션은 안 보냄
const g = sendRetouchCompleteAdmin('t', 4, { onlyIfWaiting: true });
ok(g.ok === false && g.code === 'NOT_WAITING', 'onlyIfWaiting + 보정본발송 → 발송 거부', g);
console.log(fail ? `FAIL ${fail}` : 'PASS check-ready-mails');
process.exit(fail ? 1 : 0);
