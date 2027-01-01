#!/usr/bin/env node
/* 남은 보정 — "제출 뒤 14일까지 더 고를 수 있고, 그 뒤에는 추가도 환불도 없다"(사장님 2026-12-31).
   서버의 제출·조회·수정 함수를 가짜 시트로 처음부터 끝까지 돌리고, 무료 장수 세는 법이 화면(select.js)과 같은지 무작위로 대조한다.
   실행: node scripts/check-select-remaining.mjs */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gs = readFileSync(join(ROOT, 'appscript', 'Code.gs'), 'utf8');
const pub = readFileSync(join(ROOT, 'appscript-public', 'Public.gs'), 'utf8');
const js = readFileSync(join(ROOT, 'frontend', 'select', 'v2', 'select.js'), 'utf8');
const admin = readFileSync(join(ROOT, 'appscript', 'AdminV2.html'), 'utf8');
let fail = 0;
const ok = (cond, label, got) => { if (cond) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — 실제: ${JSON.stringify(got)}`}`); };

/* ── 시계: 며칠 뒤로 옮겨 본다 ── */
const RealDate = Date; let shift = 0;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift * 864e5); } static now() { return RealDate.now() + shift * 864e5; } };
const parts = (d, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new RealDate(d)).map((x) => [x.type, x.value]));
const fmt = (d, tz, p) => { const q = parts(d, tz); return p.replace('yyyy', q.year).replace('MM', q.month).replace('dd', q.day).replace('HH', q.hour).replace('mm', q.minute).replace('ss', q.second); };
const today = (n = 0) => fmt(new RealDate(Date.now() + n * 864e5), 'Europe/Berlin', 'yyyy-MM-dd');

const nope = (n) => new Proxy({}, { get: (_, k) => () => { throw new Error(`${n}.${String(k)} 스텁 — 닿으면 안 되는 경로`); } });
const cache = {};
Object.assign(globalThis, {
  Utilities: { formatDate: fmt, getUuid: () => 'uuid' }, SpreadsheetApp: { flush() {} }, DriveApp: nope('DriveApp'), CalendarApp: nope('CalendarApp'), MailApp: nope('MailApp'), GmailApp: nope('GmailApp'), UrlFetchApp: nope('UrlFetchApp'),
  LanguageApp: { translate: (s) => s },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Session: { getScriptTimeZone: () => 'Europe/Berlin' }, Logger: { log() {} }, ScriptApp: { getService: () => ({ getUrl: () => 'stub' }) }, HtmlService: {}, MimeType: {},
});
const sheet = (rows, width) => ({
  rows, getName: () => 'x', getLastRow: () => rows.length, getLastColumn: () => width, getMaxRows: () => rows.length, getMaxColumns: () => width, appendRow: (r) => { rows.push(r); },
  getDataRange() { return this.getRange(1, 1, rows.length, width); },
  getRange: (r, c, nr = 1, nc = 1) => ({
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, k) => (rows[r - 1 + i] || [])[c - 1 + k] ?? '')),
    getValue: () => (rows[r - 1] || [])[c - 1] ?? '', setValue: (v) => { rows[r - 1][c - 1] = v; }, setValues: (v) => v.forEach((line, i) => line.forEach((x, k) => { rows[r - 1 + i][c - 1 + k] = x; })), setNumberFormat() { return this; }
  })
});
const dir = mkdtempSync(join(tmpdir(), 'selrest-')), modPath = join(dir, 'code.cjs');
writeFileSync(modPath, `${gs}
var __S__={},__SENT__=[];
function getSettingsMap_(){return {};} function assertAdmin_(){} function getCachedProducts_(){return [];} function getPromoProducts_(){return [];}
function sendTrackedEmail_(m){__SENT__.push(m);return true;} function logMessage_(){} function bumpCalCacheVer_(){}
function ensureSheets_(){return {ss:{getSheetByName:function(){return __S__.sel;}},bookingSheet:__S__.bk,printSheet:__S__.pr};}
function getSheetsReadonly_(){return ensureSheets_();} function ensureSelectSheet_(){return __S__.sel;}
function syncSelectPickupEvent_(){return '';} function syncSelectPrintOrder_(){} function selectCompanionFeeForRow_(){return 0;} function listSelectZipBundle_(){return [];} function getSelectBookingPayMethodFromRow_(){return '';}
module.exports={getSelectDashboard,updateSelectSessionCountsAdmin,submitPhotoSelection,updatePhotoSelection,getSelectSession,selectMoreUntil_,selectFreeRetouch_,buildSelectRetouchCaps_,computeSelectExtraRetouch_,SELECT_HEADERS,SELECT_COL,BOOKING_COL,SELECT_MORE_DAYS_,SELECT_MORE_FROM_,__s:__S__,__sent:__SENT__};`);
const M = (await import(pathToFileURL(modPath).href)).default;
rmSync(dir, { recursive: true, force: true });
const C = M.SELECT_COL, plus = (ymd, n) => fmt(new RealDate(RealDate.parse(ymd + 'T12:00:00Z') + n * 864e5), 'UTC', 'yyyy-MM-dd');

const KUNDE = 'kunde@example.com';
const open = (over = {}) => {
  const row = new Array(M.SELECT_HEADERS.length).fill('');
  Object.entries({ 세션ID: 'S1', 고객명: '테스트', 이메일: KUNDE, 촬영일: '2026-12-20', 촬영종류: 'stud', 상품: '스튜디오 Basic', 기본보정수: 3, 리터칭단가: 10, 언어: 'ko', 상태: '대기중', 마케팅보너스수: 2, 페이지버전: 'v2', ...over }).forEach(([k, v]) => { row[C[k]] = v; });
  M.__s.sel = sheet([M.SELECT_HEADERS.slice(), row], M.SELECT_HEADERS.length); M.__s.bk = sheet([[]], 60); M.__s.pr = sheet([[]], 20); M.__sent.length = 0; shift = 0; for (const k of Object.keys(cache)) delete cache[k];
  return row;
};
const photos = (...n) => n.map((num) => ({ num, note: '기본 보정', persons: 1 }));
const send = (fn, list, more = {}) => M[fn]('S1', { photos: list, prints: [], decoupled: true, marketing: 'N', deliveryMethod: 'pickup', ...more });
const mail = (who) => (M.__sent.filter((m) => (m.to === KUNDE) === (who === KUNDE)).pop() || {}).htmlBody || '';
const text = (h) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

// ── 1) 처음 제출: 기한이 적히고 두 메일이 말한다 ──
{
  const row = open(), until = today(M.SELECT_MORE_DAYS_), r = send('submitPhotoSelection', photos('A1', 'A2'));
  ok(r.ok && r.moreUntil === until, '제출 응답에 기한(오늘+14일)', r);
  ok(row[C['추가선택기한']] === until, "시트 '추가선택기한'", row[C['추가선택기한']]);
  const k = mail(KUNDE), a = mail('studio');
  ok(/포함된 3장 중 2장을 고르셨습니다\. 남은 1장은 .*까지 사진 고르는 페이지에서 더 고르실 수 있습니다\. 그 뒤에는 추가하거나 환불할 수 없습니다\./.test(text(k)), '고객 메일: 남은 장수·날짜·그 뒤', text(k).slice(0, 500));
  ok(k.includes('href="https://select.studio-mean.com/v2/?id=S1"'), '고객 메일: 셀렉 링크');
  ok(new RegExp(`포함 3장 중 2장 사용 — 남은 1장은 ${until}까지`).test(text(a)), '스튜디오 메일: 남은 장수', text(a).slice(0, 400));
  const s = M.getSelectSession('S1'); ok(s.submitted && s.moreUntil === until, '다시 열면 세션이 기한을 싣는다', s && s.moreUntil);

  // ── 2) 며칠 뒤 남은 한 장: 받아들이고, 기한은 그대로 ──
  shift = 5; delete cache.selupd_cool_S1; M.__sent.length = 0;
  const u = send('updatePhotoSelection', photos('A1', 'A2', 'A3'));
  ok(u.ok && u.moreUntil === until && row[C['추가선택기한']] === until, '수정 제출은 기한을 늘리지 않는다', u);
  ok(!/남은/.test(text(mail(KUNDE)).replace(/남은 음/g, '')) && /새로 고름 ?A3/.test(text(mail('studio'))), '다 골랐으면 메일에 남은 말이 없고, 스튜디오 메일이 새 사진을 짚는다', text(mail('studio')).slice(0, 300));
}
// ── 3) 기한이 지난 뒤 ──
for (const [lang, re] of [['ko', /남은 보정을 고르실 수 있는 기간이 .*에 끝났습니다/], ['en', /time to choose your remaining photos ended on/], ['de', /Frist für Ihre übrigen Bilder ist am .* abgelaufen/]]) {
  const row = open({ 언어: lang }); send('submitPhotoSelection', photos('A1', 'A2')); shift = 15; delete cache.selupd_cool_S1; M.__sent.length = 0;
  const no = send('updatePhotoSelection', photos('A1', 'A2', 'A3'));
  ok(no.ok === false && re.test(no.message) && JSON.parse(row[C['선택사진']]).length === 2 && !M.__sent.length, `${lang}: 남은 장수를 쓰는 수정은 거절하고 아무것도 바꾸지 않는다`, no);
  const swap = send('updatePhotoSelection', photos('A1', 'B9')); ok(swap.ok, `${lang}: 사진을 바꾸는 것은 된다`, swap);
  ok(!/remaining|übrige|남은 \d/.test(text(mail(KUNDE))), `${lang}: 지난 뒤 메일은 더 고를 수 있다고 하지 않는다`);
}
{
  open(); send('submitPhotoSelection', photos('A1', 'A2', 'A3')); shift = 15; delete cache.selupd_cool_S1;
  const r = send('updatePhotoSelection', photos('A1', 'A2', 'A3', 'A4'), { earlyStartRetouch: true }); ok(r.ok && r.extraRetouch === 1 && r.totalExtra === 10, '포함분을 다 쓴 고객은 지난 뒤에도 유료로 더할 수 있다', r);
}
{
  open(); send('submitPhotoSelection', photos('A1', 'A2', 'A3')); shift = 15; delete cache.selupd_cool_S1;
  const r = send('updatePhotoSelection', photos('A1', 'A2', 'A3', 'A4', 'A5'), { marketing: 'Y' }); ok(r.ok === false, '지난 뒤 동의를 바꿔 보너스 두 장을 무료로 더하는 것도 막는다', r);
}
{
  open({ 촬영종류: 'reprint', 기본보정수: 0, 마케팅동의: 'Y' }); const r = send('submitPhotoSelection', [], { marketing: '', prints: [{ num: 'A1', printType: 'print_6x4', qty: 1 }] });
  ok(r.ok && !/남은 \d|더 고르실/.test(text(mail(KUNDE)) + text(mail('studio'))), '재인화 세션은 옛 동의가 있어도 남은 보정을 말하지 않는다', r);
}
// ── 4) 기한 계산 ──
{
  const row = open(), f = (v) => { row[C['제출일시']] = v; row[C['추가선택기한']] = ''; return M.selectMoreUntil_(row); };
  ok(f('2026-11-02 10:00') === plus(M.SELECT_MORE_FROM_, 14), '규칙 이전에 낸 세션은 시작한 날부터 14일', f('2026-11-02 10:00'));
  ok(f('2027-02-03 23:50') === '2027-02-17' && f(new RealDate('2027-02-03T09:00:00Z')) === '2027-02-17', '날짜 셀이 글자든 날짜든 같다', [f('2027-02-03 23:50'), f(new RealDate('2027-02-03T09:00:00Z'))]);
  row[C['추가선택기한']] = new RealDate('2027-03-30T10:00:00Z'); ok(M.selectMoreUntil_(row) === '2027-03-30', '사장님이 시트에서 고친 날짜가 이긴다', M.selectMoreUntil_(row));
  ok(f('') === '', '안 낸 세션에는 기한이 없다');
}
// ── 5) ERP 셀렉 표: 같은 장수와 기한을 보이고, 고치면 그 고객 줄에만 쓴다 ──
{
  const row = open(), other = row.slice(), W = M.SELECT_HEADERS.length, B = 90;
  Object.entries({ 세션ID: 'S2', 고객명: '다음 고객', 이메일: 'other@example.com', 예약장부행: 4 }).forEach(([k, v]) => { other[C[k]] = v; }); row[C['예약장부행']] = 3;
  M.__s.sel = sheet([M.SELECT_HEADERS.slice(), row, other], W);
  const bk = (name) => { const b = new Array(B).fill(''); Object.entries({ 예약일시: today(-9) + ' 10:00', 상태: '촬영완료', 고객명: name, 촬영종류: 'stud', 상품: '스튜디오 Basic', 인원: 1 }).forEach(([k, v]) => { b[M.BOOKING_COL[k]] = v; }); return b; };
  M.__s.bk = sheet([new Array(B).fill('x'), new Array(B).fill(''), bk('테스트'), bk('다음 고객')], B);
  send('submitPhotoSelection', photos('A1', 'A2')); const until = today(M.SELECT_MORE_DAYS_);
  const table = () => { const d = M.getSelectDashboard('T'), list = Array.isArray(d) ? d : Object.values(d).find(Array.isArray); return Object.fromEntries((list || []).map((x) => [x.name, x])); };
  let a = table(); ok(a['테스트'] && a['다음 고객'], '표에 두 고객이 나온다', Object.keys(a));
  ok(JSON.stringify(a['테스트'].sel.rest) === JSON.stringify({ total: 3, used: 2, left: 1, until }), '포함 3장 중 2장, 남은 1장과 기한', a['테스트'].sel.rest); ok(a['다음 고객'].sel.rest === null, '아직 안 낸 고객은 비어 있다');
  ok(a['테스트'].sel.rowIdx === 2 && a['다음 고객'].sel.rowIdx === 3, '셀렉 시트 줄 번호가 실제 줄이다(한 줄 어긋나 다음 고객 장수를 바꾸던 결함 2026-12-31)', [a['테스트'].sel.rowIdx, a['다음 고객'].sel.rowIdx]);
  const before = JSON.stringify(other), later = today(40); M.updateSelectSessionCountsAdmin('T', { bookingRowIndex: 3, baseRetouchCount: 5, moreUntil: later });
  ok(Number(row[C['기본보정수']]) === 5 && row[C['추가선택기한']] === later && JSON.stringify(other) === before, '장수와 기한은 그 고객 줄에만 쓰인다', [row[C['기본보정수']], row[C['추가선택기한']]]);
  ok(table()['테스트'].sel.rest.left === 3 && M.getSelectSession('S1').moreUntil === later, '표와 고객 화면이 바뀐 값을 읽는다', table()['테스트'].sel.rest);
  shift = 20; delete cache.selupd_cool_S1; ok(send('updatePhotoSelection', photos('A1', 'A2', 'A3')).ok, '늘려 준 기한 안에는 더 고를 수 있다'); shift = 0;
  for (const bad of ['2027-02-30', today(-1), today(400), '내일']) { let e = ''; try { M.updateSelectSessionCountsAdmin('T', { bookingRowIndex: 3, moreUntil: bad }); } catch (x) { e = x.message; } ok(/오늘부터 1년/.test(e) && row[C['추가선택기한']] === later, `잘못된 날짜는 거절: ${bad}`, e); }
  ok(!/updateSelectRetouchCounts/.test(gs + admin) && (admin.match(/\.updateSelectSessionCountsAdmin\(adminToken,\{\s*bookingRowIndex:/g) || []).length === 3, 'ERP 화면은 줄 번호가 아니라 예약 번호를 넘긴다(수량 저장·장수 수정·기한 저장)', (admin.match(/\.updateSelectSessionCountsAdmin\(/g) || []).length);
}
// ── 6) 화면과 서버가 같은 장수를 센다 ──
{
  const fn = (name) => { const i = js.search(new RegExp(`^(?:function ${name}\\(|const ${name} = )`, 'm')); if (i < 0) throw new Error(name + ' 을 화면에서 찾지 못했다'); const line = js.slice(i, js.indexOf('\n', i)); return js.startsWith('const', i) ? js.slice(i, js.indexOf(';\n', i) + 1) : /}$/.test(line) ? line : js.slice(i, js.indexOf('\n}\n', i) + 2); };
  const names = ['PERSONS_MAX', 'money2', 'isReprintSession', 'isPerPersonRetouchSession', 'companionFee', 'normalizePersons', 'photoRetouchSlots', 'getMarketingBonusCount', 'getServiceCutCount', 'photoHasRequest', 'isRetouchRowEmpty', 'retouchAllocation', 'getRetouchExtraCount', 'unusedFreeRetouch', 'countUnusedServiceSlots', 'chosenRows', 'pickState'];
  const page = new Function('state', 'moreClosed', `${names.map(fn).join('\n')}\nreturn pickState();`);
  let n = 0; const rnd = (k) => Math.floor(Math.random() * k);
  for (let t = 0; t < 4000; t++) {
    const base = rnd(6), service = rnd(3), bonus = rnd(3), marketing = rnd(2) ? 'Y' : 'N', group = ['stud', 'prof', 'snap'][rnd(3)];
    /* 화면의 목록과 같은 모양: 고른 사진들 + 서비스 칸(항상 그 수만큼) + 동의했으면 보너스 칸. 칸은 비어 있을 수 있다 */
    const pic = (i, kind, fill) => ({ num: fill ? kind + i : '', note: '', persons: 1 + rnd(3), marks: [], isBonus: kind !== 'P', isService: kind === 'S' });
    const list = [...Array.from({ length: rnd(8) }, (_, i) => pic(i, 'P', true)), ...Array.from({ length: service }, (_, i) => pic(i, 'S', rnd(2))), ...Array.from({ length: marketing === 'Y' ? bonus : 0 }, (_, i) => pic(i, 'B', rnd(2)))];
    const row = new Array(M.SELECT_HEADERS.length).fill(''); row[C['촬영종류']] = group; row[C['상품']] = 'x'; row[C['기본보정수']] = base; row[C['서비스컷수']] = service; row[C['마케팅보너스수']] = bonus;
    const caps = M.buildSelectRetouchCaps_({ marketing }, row, 0), extra = M.computeSelectExtraRetouch_(list, base, caps), sFree = M.selectFreeRetouch_(list, row, caps, extra);
    const p = page({ session: { itemGroup: group, baseRetouchCount: base, serviceCutCount: service, marketingBonusCount: caps.bonusCap, companionFee: 0, retouchPrice: 10 }, photos: list, marketing }, () => false);
    if (p.total !== sFree.total || p.used !== sFree.used || p.left !== sFree.left) { if (n++ < 3) console.error('   ', JSON.stringify({ base, service, bonus: caps.bonusCap, marketing, group, list, page: [p.total, p.used, p.left], server: sFree, extra })); }
  }
  ok(n === 0, `무작위 4000건: 화면과 서버의 '몇 장 중 몇 장'이 같다`, n);
  ok(new RegExp(`const MORE_DAYS = ${M.SELECT_MORE_DAYS_};`).test(js), '화면의 14일 = 서버의 14일');
  ok(/moreUntil:selectMoreUntil_\(row\)/.test(pub) && pub.includes(`SELECT_MORE_FROM_='${M.SELECT_MORE_FROM_}'`), '셔틀(Public.gs)도 기한을 싣는다 — build-public-api 재생성 필요');
}
if (fail) { console.error(`\n✗ 남은 보정 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 남은 보정 14일 — 제출·조회·수정·메일(3개국어)·기한 뒤 거절·기한 계산·ERP 표·화면=서버 전부 일치');
