#!/usr/bin/env node
/* ERP 첫 화면 '오늘과 내일 · 할 일'(사장님 2026-12-31, ERP 2단계) — 지어낸 장부로 서버 함수와 화면 함수를 그대로 돌린다.
   안 받은 잔금·자동취소까지 남은 날·손님에게 알린 기한이 맞는지, 해가 바뀌어도 월별 매출이 섞이지 않는지,
   할 일이 빠지거나 끝난 일이 남지 않는지, 목록을 못 불러왔을 때 '할 일 없음'으로 보이지 않는지 본다.
   실행: node scripts/check-dashboard-home.mjs */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
let fail = 0, n = 0;
const same = (got, want, label) => { n++; if (JSON.stringify(got) === JSON.stringify(want)) return; fail++; console.error(`  ✗ ${label}\n      실제: ${JSON.stringify(got)}\n      기대: ${JSON.stringify(want)}`); };
const code = read('appscript', 'Code.gs'), html = read('appscript', 'AdminV2.html');
const fmt = (d, tz, p) => { const q = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(d)).map((x) => [x.type, x.value])); return p.replace('yyyy', q.year).replace('MM', q.month).replace('dd', q.day).replace('HH', q.hour).replace('mm', q.minute).replace('ss', q.second); };

// ── 서버: 시각을 고정하고(해가 바뀐 뒤도 보려고) 장부 셋을 끼운다
function server(now, make) {
  const at = new Date(now).getTime(), Fixed = class extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };
  const sheet = (rows) => ({ getDataRange: () => ({ getValues: () => rows }), getLastRow: () => rows.length, getLastColumn: () => rows[0].length, getParent: () => ({}), getRange: (r, c, h = 1, w = 1) => ({ getValues: () => rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)) }) });
  const ctx = { console, Date: Fixed, Logger: { log() {} }, Utilities: { formatDate: fmt }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => 'stub' }) }, HtmlService: {}, MimeType: {}, SpreadsheetApp: {}, LanguageApp: {} };
  vm.createContext(ctx);
  vm.runInContext(`${code}
var __P__=getDefaultProducts_().map(function(r){return{id:r[0],g:r[1],nameKo:r[2],nameEn:r[3],nameDe:r[4],p:r[5],d:r[6],prep:r[7],t:r[8]};}), __S__={}, __SET__={};
function getCachedProducts_(){return __P__;} function getPromoProducts_(){return [];} function getSettingsMap_(){return __SET__;} function assertAdmin_(){}
function ensureSheets_(){return __S__;} function getDbSheet(){return __S__.bookingSheet;} function ensureSelectSheet_(){return __S__.selectSheet;} function getRecentWalkinIntakeRows_(){return [];} function getLatestSelectStatusMapForDashboard_(){return {};}
var __X__={B:BOOKING_COL,S:SELECT_COL,I:INVOICE_COL,BH:CONFIG.BOOKING_HEADERS,SH:SELECT_HEADERS,IH:INVOICE_HEADERS};`, ctx, { filename: 'Code.gs' });
  const X = ctx.__X__, line = (len, col, o) => { const r = new Array(len).fill(''); Object.entries(o).forEach(([k, v]) => { if (col[k] == null) throw new Error('없는 열 ' + k); r[col[k]] = v; }); return r; };
  const day = (k) => fmt(at + k * 864e5, '', 'yyyy-MM-dd');
  const book = (o) => line(X.BH.length, X.B, { 예약일시: `${day(-5)} 10:00`, 상태: '촬영완료', 고객명: '지어낸 이름', 촬영종류: 'prof', 상품: '프로필 Basic', 인원: 1, 총결제액: 55, 잔금: 55, 결제수단: '카드', 확정일시: `${day(-9)} 10:00:00`, ...o });
  const pick = (o) => line(X.SH.length, X.S, { 세션ID: 'S', 생성일시: `${day(-4)} 09:00`, 상태: '대기중', 촬영종류: 'prof', 상품: '프로필 Basic', ...o });
  const { bookings = [], selects = [] } = make ? make({ day, book, pick }) : {};
  ctx.__S__ = Object.assign(ctx.__S__, { ss: {}, bookingSheet: sheet([X.BH, ...bookings]), selectSheet: sheet([X.SH, ...selects]), invoiceSheet: sheet([X.IH]), quoteSheet: sheet([['x']]) });
  return { ctx, day, book, pick };
}

// ── 1) 월별 매출 — 해가 바뀌어도 지난해 1월과 올해 1월이 한 칸에 더해지지 않는다
{
  const { ctx } = server('2027-01-15T12:00:00+01:00', ({ book }) => ({ bookings: [['2026-01-10', 100], ['2026-02-10', 200], ['2026-12-10', 300], ['2027-01-10', 400]].map(([d, p]) => book({ 예약일시: `${d} 10:00`, 상태: '작업완료', 총결제액: p })) }));
  const d = ctx.getDashboardData_(), keys = Object.keys(d.monthlyStats).sort();
  same([keys.length, keys[0], keys[11]], [12, '2026-02', '2027-01'], '최근 열두 달');
  same([d.monthlyStats['2026-02'].revenue, d.monthlyStats['2026-12'].revenue, d.monthlyStats['2027-01'].revenue, d.monthlyStats['2027-01'].count], [200, 300, 400, 1], '달마다 그해 그달 것만');
  same([d.totalRealizedRevenue, d.payStats.card], [400, 900], '올해 매출은 올해만, 구성은 최근 열두 달');
}
// ── 2) 안 받은 잔금 — 아침 메일과 같은 규칙(결제수단이 비었거나 미결제일 때만)
{
  const { ctx, day, book } = server('2026-12-31T12:00:00+01:00'), due = (o, t) => ctx.unpaidBalanceOfRow_(book({ 결제수단: '미결제 (offen)', ...o }), t), T = day(0);
  same([due({}, T), due({ 결제수단: '카드' }, T), due({ 결제수단: '' }, T), due({ 결제수단: '마이리얼트립' }, T)], [55, 0, 55, 0], '촬영이 끝난 예약');
  same([due({ 예약일시: `${T} 10:00` }, T), due({ 예약일시: `${T} 10:00`, 상태: '확정됨' }), due({ 상태: '취소됨' }, T)], [0, 55, 0], '오늘 촬영은 미수가 아니라 받을 돈, 취소는 제외');
  same([due({ 잔금: 170, 잔금결제금액: 100 }, T), due({ 잔금: 170, 잔금결제금액: 170 }, T)], [70, 0], '부분수납은 나머지만');
}
// ── 3) 자동취소까지 남은 날 — 확정 10일째까지 기다리고 그다음 날 취소한다. 경고한 뒤로는 최소 이틀. 메일과 화면이 같은 함수를 쓴다
{
  const { ctx, day, book } = server('2026-12-31T12:00:00+01:00'), left = (o, hold) => ctx.depositDaysToAutoCancel_(book({ 예약일시: `${day(12)} 10:00`, 상태: '확정됨', ...o }), new ctx.Date(), hold || ctx.getDepositHold_());
  same([left({ 확정일시: `${day(-1)} 10:00:00` }), left({ 확정일시: `${day(-8)} 10:00:00` }), left({ 확정일시: `${day(-12)} 10:00:00` })], [10, 3, 0], '확정 1·8·12일째');
  same(left({ 확정일시: `${day(-12)} 10:00:00`, 입금경고일시: `${day(0)} 08:00:00` }), 3, '방금 경고했으면 이틀 더');
  same(left({}, { armed: true, today: day(0), from: day(-1), until: day(5), cutoff: day(-9), releaseFrom: '' }), null, '보류 중이면 날짜를 말하지 않는다');
  same([...code.matchAll(/daysToAutoCancel:depositDaysToAutoCancel_\(/g)].length, 1, '아침 메일도 같은 함수');
}
// ── 4) 기한 = 손님에게 알린 날짜. 일·월·공휴일이면 다음 영업일
{
  const photos = JSON.stringify([{ num: '1' }]), { ctx } = server('2026-12-31T12:00:00+01:00', ({ book, pick }) => ({
    bookings: [book({ 예약일시: '2026-12-29 10:00' }), book({ 예약일시: '2026-12-29 10:00', 옵션: 'express' }), book({ 예약일시: '2026-12-08 10:00' }), book({ 예약일시: '2026-12-08 10:00' }), book({ 예약일시: '2026-12-08 10:00' }), book({ 예약일시: '2026-12-29 10:00', 촬영종류: '마이리얼트립', 상품: '2인스냅 90분', 결제수단: '마이리얼트립' }), book({ 예약일시: '2026-12-08 10:00' }), book({ 예약일시: '2026-12-29 10:00', 촬영종류: 'snap', 상품: '야외/홈스냅 Plus', 결제수단: '마이리얼트립' })],
    selects: [pick({ 예약장부행: 4, 상태: '작업대기', 제출일시: '2026-12-26 12:00', 선택사진: photos }), pick({ 예약장부행: 5, 상태: '보정본발송', 제출일시: '2026-12-26 12:00', 보정본발송일시: '2026-12-30 09:00', 선택사진: photos }), pick({ 예약장부행: 6 }), pick({ 예약장부행: 8, 상태: '작업대기', 제출일시: '2026-12-29 12:00', 급행: '{"amt":11}', 선택사진: photos, 추가인화: JSON.stringify([{ photoNum: '1', qty: 2, printType: 'basic_10x15' }]) })],
  })), by = Object.fromEntries(ctx.getSelectDashboard('T').map((r) => [r.rowIndex, r]));
  same([by[2].dueBy, by[3].dueBy], ['2027-01-05', '2027-01-02'], '원본: 7일, 급행 3일(공휴일 1월 1일은 다음 날)');
  same([by[4].dueBy, by[5].dueBy, by[6].dueBy, by[7].dueBy, by[9].dueBy], ['2027-01-16', '', '', '', ''], '보정본: 제출 뒤 21일 / 이미 보냄 / 손님이 고르는 중 / 마이리얼트립(종류로, 결제수단으로)');
  same([by[8].dueBy, by[8].express.atBooking, by[8].sel.printCount], ['2027-01-02', false, 2], '셀렉 때 신청한 급행, 실제로 뽑을 장수');
}
// ── 5) 인보이스 이유 — 사람이 볼 것만 싣는다
{
  const { ctx } = server('2027-01-10T12:00:00+01:00', ({ book }) => ({ bookings: [book({ 예약일시: '2027-01-02 10:00', 사업자송장필요: 'Y', 총결제액: 460 }), book({ 예약일시: '2027-01-02 11:00', 고객명: '다른 이름', 추가일정JSON: JSON.stringify([{ date: '2027-01-03', time: '09:00' }, { date: '2027-01-04', time: '08:00', kind: 'travel' }]) })] })), c = ctx.getDashboardData_().customers;
  same([!!c.find((x) => x.rowIndex === 2).invoiceBlock, c.find((x) => x.rowIndex === 3).invoiceBlock], [true, ''], '회사 예약만');
  same(c.find((x) => x.rowIndex === 3).extraDays, [{ at: '2027-01-03 09:00', travel: false }, { at: '2027-01-04 08:00', travel: true }], '여러 날 촬영의 날짜');
}

// ── 6) 화면: 할 일 묶음
const fn = (name) => { const m = html.match(new RegExp(`^function ${name}\\([\\s\\S]*?\\n\\}`, 'm')) || html.match(new RegExp(`^function ${name}\\(.*\\}.*$`, 'm')); if (!m) throw new Error('화면에 없는 함수 ' + name); return m[0]; };
const start = html.indexOf('/* ===== 첫 화면: 오늘과 내일, 할 일'), home = html.slice(start, html.indexOf('function renderOpsLogPanel(res){', start));
const day = (k) => fmt(Date.now() + k * 864e5, '', 'yyyy-MM-dd'), node = () => ({ innerHTML: '', textContent: '', querySelectorAll: () => [] }), els = {};
const page = { console, Intl, Date, document: { getElementById: (id) => (els[id] ||= node()) }, renderOpsMarketingPanel() {}, rainTag: () => '', G_LABELS: {} }; vm.createContext(page);
vm.runInContext(`var allCustomers=[],allSelectDashboard=[],allWalkins=[],allBookingThreads=[];
${['adminDateKey', 'adminDateKeyOffset', 'adminMoneyValue', 'formatAdminCurrency', 'getAdminEffectiveDeposit', 'isAdminDepositOnsiteException', 'isAdminBookingActive', 'isAdminDepositPending', 'getAdminSelectDashboardRow', 'getAdminSelectStatus', 'isAdminPrintDeliverNeeded', 'isAdminSelectSendNeeded', 'escapeAdminHtml'].map(fn).join('\n')}
${html.match(/const ADMIN_RETOUCH_PENDING_SELECT_STATUSES=.*;/)[0]}\n${html.match(/const ADMIN_PRINT_DELIVER_SELECT_STATUSES=.*;/)[0]}
${home}
globalThis.set=function(o){allCustomers=o.c||[];allSelectDashboard=o.s||[];allWalkins=o.w||[];allBookingThreads=o.t||[];homeInquiries=o.i||[];homeFailures=o.f||[];Object.keys(homeLoad).forEach(function(k){homeLoad[k]=(o.load||{})[k]||'ok';});};
globalThis.names=function(){return Object.fromEntries(homeTodoGroups().filter(function(g){return g.rows.length;}).map(function(g){return [g.title,g.rows.map(function(r){return r.name+(r.due?' / '+r.due:'');})];}));};`, page);
let id = 1; const cust = (name, o) => ({ rowIndex: ++id, name, status: '촬영완료', dateStr: `${day(-5)} 10:00`, dateObj: Date.now() - 5 * 864e5, depositDue: 0, depositRequired: 'N', depositPaid: '', balanceDue: 0, balanceOpen: 0, invoiceBlock: '', extraDays: [], depositCancelIn: null, product: '프로필 Basic', location: 'Holzweg-Passage 3', price: 55, ...o });
const sel = (c, st, o, more) => ({ rowIndex: c.rowIndex, name: c.name, product: c.product, dateStr: c.dateStr.slice(0, 10), bookingStatus: c.status, selectStatus: st, express: null, dueBy: '', sel: o ? { submittedAt: '', deadline: '', photoCount: 0, printCount: 0, ...o } : null, ...more });
{
  const A = cust('늦게 제출', { status: '셀렉완료', dateObj: 1 }), B = cust('먼저 제출', { status: '셀렉완료' }), C = cust('급행', { status: '셀렉완료' }), D = cust('이미 보냄', { status: '셀렉완료' }), E = cust('셀렉 없이 고름', { status: '셀렉완료', dateStr: `${day(-60)} 10:00` });
  const F = cust('마감 오늘'), G = cust('마감 8일 뒤'), H = cust('마감 지남'), I = cust('보낼 것'), J = cust('우편', { status: '셀렉완료' }), K = cust('인화 없음', { status: '셀렉완료' }), L = cust('끝난 예약', { status: '작업완료' });
  page.set({ c: [A, B, C, D, E, F, G, H, I, J, K, L], s: [sel(A, '작업대기', { submittedAt: `${day(-1)} 10:00`, photoCount: 3 }), sel(B, '재수정요청', { submittedAt: `${day(-9)} 10:00`, lastRevisionRequestedAt: `${day(-1)} 10:00` }), sel(C, '작업대기', { submittedAt: `${day(-2)} 10:00`, photoCount: 5 }, { express: {}, dueBy: day(1) }), sel(D, '보정본발송', { submittedAt: `${day(-9)} 10:00` }), sel(E, '미발송', null), sel(F, '발송', { deadline: day(0) }), sel(G, '발송', { deadline: day(8) }), sel(H, '재발송', { deadline: day(-2) }), sel(I, '미발송', null, { dueBy: day(-1) }), sel(J, '보정본확인완료', { submittedAt: 'x', printCount: 5, deliveryMethod: 'mail' }), sel(K, '보정본확인완료', { submittedAt: 'x' }), sel(L, '보정본확인완료', { submittedAt: 'x' })] });
  const g = page.names();
  same(g['보정'].map((x) => x.split(' / ')[0]), ['셀렉 없이 고름', '먼저 제출', '급행', '늦게 제출'], '보정은 제출한 순서 — 급행이라고 앞으로 오지 않고, 이미 보낸 것은 빠진다');
  same(/^급행 \/ 급행 /.test(g['보정'][2]), true, '급행 표시와 기한');
  same(g['셀렉 마감'], ['마감 지남 / 2일 지남', '마감 오늘 / 오늘까지'], '셀렉 마감은 이레 안과 지난 것만');
  same(g['셀렉 보내기'], ['보낼 것 / 1일 지남'], '원본을 알린 날짜가 지남');
  same(g['인화, 전달'], ['우편', '인화 없음 / 작업완료로 바꾸면 끝'], '작업완료 예약은 빠진다');
}
{
  const P = cust('곧 취소', { status: '확정됨', depositDue: 50, depositRequired: 'Y', depositCancelIn: 0 }), Q = cust('입금함', { status: '확정됨', depositDue: 50, depositRequired: 'Y', depositPaid: 'Y' }), R = cust('확정 전', { status: '대기중' }), S = cust('바꾸고 싶음', { status: '변경대기', rescheduleReq: `[x] 기존: ${day(3)} 10:00 / 희망: ${day(9)} 11:00 / 사유: - / 상태: 확정됨` }), T = cust('미수', { balanceDue: 120 }), U = cust('인보이스', { invoiceBlock: '회사 이름 없음' }), V = cust('연기', { status: '촬영연기' });
  page.set({ c: [P, Q, R, S, T, U, V], f: [{ name: '메일', text: 'x' }], w: [{ name: '새 손님', status: '신규' }, { name: '등록됨', status: '신규', linkedBookingRow: '7' }], t: [{ name: '메시지', needsReply: true, lastAt: day(0), bookingRowIndex: 3 }, { name: '답함', needsReply: false }],
    i: [{ name: '답 안 함', open: true, ageDays: 3, needsReply: true }, { name: '다시 씀', open: true, customerLast: true }, { name: '손님 차례', open: true, awaitingCustomer: true }, { name: '예약함', open: true, booking: { rowIndex: 4 } }, { name: '끝난 문의', open: false }] });
  const g = page.names();
  same(Object.keys(g), ['오류', '워크인 접수', '답장', '확정, 변경 요청', '계약금', '안 받은 잔금', '인보이스 확인', '날짜 다시 잡기'], '묶음 순서');
  same([g['워크인 접수'].length, g['답장'].map((x) => x.split(' / ')[0]), g['확정, 변경 요청'].length], [1, ['메시지', '답 안 함', '다시 씀'], 2], '답을 기다리는 손님만');
  same([g['계약금'], g['안 받은 잔금']], [['곧 취소 / 오늘 자동취소'], ['미수 / 120€']], '계약금과 잔금');
}
{
  const now = cust('오늘', { status: '확정됨', dateStr: `${day(0)} 15:30`, balanceOpen: 95 }), two = cust('이틀 촬영', { status: '확정됨', dateStr: `${day(-1)} 09:00`, balanceOpen: 600, extraDays: [{ at: `${day(0)} 09:00`, travel: false }] }), evil = cust('<img src=x onerror=1>', { status: '확정됨', dateStr: `${day(1)} 10:00` });
  page.set({ c: [now, two, evil] }); page.renderAdminOpsCenter(); const list = els.homeShoots.innerHTML;
  same([list.indexOf('이틀 촬영') > 0 && list.indexOf('이틀 촬영') < list.indexOf('15:30'), /받을 돈 95€/.test(list), /600/.test(list), list.includes('<img')], [true, true, false, false], '오늘은 시각 순, 둘째 날 포함, 이름은 글자로');
  same([/지금은 할 일이 없습니다/.test(els.homeTodo.innerHTML), /불러오/.test(els.homeTodo.innerHTML)], [true, false], '할 일이 없는 날');
  page.set({ c: [now], load: { 셀렉: 'fail' } }); page.renderAdminOpsCenter(); same([/셀렉 목록을 불러오지 못했습니다/.test(els.homeTodo.innerHTML), /할 일이 없습니다|없음:/.test(els.homeTodo.innerHTML)], [true, false], '못 불러왔으면 없다고 하지 않는다');
}
{
  const rows = page.homeFailuresOf({ messages: [{ 상태: '실패', 일시: `${day(0)} 08:00:00`, 유형: '예약확정' }, { 상태: '실패', 일시: `${day(-9)} 08:00:00` }, { 상태: '성공', 일시: day(0) }], automations: [{ 작업명: 'A', 상태: '성공', 종료일시: day(0) }, { 작업명: 'A', 상태: '실패', 종료일시: day(0) }, { 작업명: 'B', 상태: '실패', 종료일시: day(-1) }] });
  same(rows.map((r) => r.name), ['메일', '자동화'], '사흘 안의 메일 실패, 마지막 실행이 실패한 자동화만');
}
// ── 7) 휴대폰 화면 — 표의 칸 이름표(카드 자리)와 걸 수 있는 번호
{
  const names = (from) => { const i = html.indexOf(from); return [...html.slice(i, html.indexOf('</tr>`', i)).matchAll(/<td data-c="(?:\$\{[^}]*?\?')?([a-z]+)/g)].map((m) => m[1]).join(' '); };
  same(names('<td data-c="chk"><input type="checkbox" class="row-chk"'), 'chk when state who what price dep pay bal memo act', '예약 장부 카드의 칸');
  same(names('<td data-c="chk" style="text-align:center;"><input type="checkbox" class="sel-row-chk"'), 'chk when who what state sent count rev extra hand act', '사진셀렉 카드의 칸');
  same(names('<td data-c="state">${kindTag}'), 'state when price who what memo act', '문의 카드의 칸');
  same([(html.match(/class="[^"]*phone-cards"/g) || []).length, (html.match(/<(?:tr|td)[^>]*data-c=/g) || []).length > 0], [3, true], '카드로 바꾸는 표 셋');
  const nav = [...html.slice(html.indexOf('id="mainNav"'), html.indexOf('class="phone-bar"')).matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]), bar = [...html.slice(html.indexOf('class="phone-bar"'), html.indexOf('id="phoneMenuBtn"')).matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
  same([nav.length, bar, bar.every((t) => nav.includes(t))], [19, ['dashboard', 'booking', 'select', 'consultation'], true], '아래 다섯 칸과 전체 메뉴');
  const dial = new Function(`${fn('dialNumber')};return dialNumber;`)();
  same(['+49 176 1234567', '0049 176 1234567', '0176 1234567', '1761234567', '15123456789', '491761234567', '+49 0176 1234567', '010-1234-5678', '1012345678', '821012345678', '+82 10 1234 5678', '+41 79 123 45 67'].map(dial), ['+491761234567', '+491761234567', '+491761234567', '+491761234567', '+4915123456789', '+491761234567', '+491761234567', '+821012345678', '+821012345678', '+821012345678', '+821012345678', '+41791234567'], '시트가 떨어뜨린 + 와 0 을 되살린다');
  same(['', '-', '+49', '1234', '(미기재)', '999999999'].map(dial), ['', '', '', '', '', ''], '모르는 모양이면 전화 단추를 만들지 않는다');
}
console.log(fail ? `✗ ${fail}/${n} 실패` : `✓ ERP 첫 화면 점검 ${n}개 통과`); process.exit(fail ? 1 : 0);
