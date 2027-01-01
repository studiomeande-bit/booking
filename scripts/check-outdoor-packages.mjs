#!/usr/bin/env node
/* 야외 스냅 — 마인츠·하이델베르크, 영상, 추가 옵션(사장님 2026-12-31).
   가격·시간·쉬는 날·인보이스 합계·셀렉 장수를 서버 함수로 직접 계산해 보고, 같은 값을 따로 적어 둔 곳
   (어드민 AdminV2.html · 예약 화면 booking.js · shared/product-delivery.js)이 서버와 어긋나면 실패한다.
   실행: node scripts/check-outdoor-packages.mjs */
process.env.TZ = 'Europe/Berlin';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getProductDeliverySpec, getProductIncludedPrintQuota, getProductDeliveryLines } from '../frontend/shared/product-delivery.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const gs = read('appscript', 'Code.gs'), admin = read('appscript', 'AdminV2.html'), page = read('frontend', 'booking', 'booking.js');
let fail = 0, n = 0;
const ok = (cond, label, got) => { n++; if (cond) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — 실제: ${JSON.stringify(got)}`}`); };
const same = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, a);

const nope = (name) => new Proxy({}, { get: (_, k) => () => { throw new Error(`${name}.${String(k)} 스텁 — 닿으면 안 되는 경로`); } });
const fmt = (d, tz, p) => {
  const q = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return p.replace('yyyy', q.year).replace('MM', q.month).replace('dd', q.day).replace('HH', q.hour).replace('mm', q.minute).replace('ss', q.second);
};
Object.assign(globalThis, {
  Utilities: { formatDate: fmt }, SpreadsheetApp: nope('SpreadsheetApp'), DriveApp: nope('DriveApp'), CalendarApp: nope('CalendarApp'), MailApp: nope('MailApp'), GmailApp: nope('GmailApp'), UrlFetchApp: nope('UrlFetchApp'),
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, Logger: { log() {} }, ScriptApp: { getService: () => ({ getUrl: () => 'stub' }) }, HtmlService: {}, MimeType: {},
});
// 아래 날짜는 2027년으로 적혀 있다. 지난 날에는 시작 시각이 나오지 않으므로 시계를 2026-12-31 정오에 세워 둔다
const NOW = new Date('2026-12-31T12:00:00+01:00').getTime(); globalThis.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const dir = mkdtempSync(join(tmpdir(), 'outdoor-')), modPath = join(dir, 'code.cjs');
writeFileSync(modPath, `${gs}
var __P__=getDefaultProducts_().map(function(r){return{id:r[0],g:r[1],nameKo:r[2],nameEn:r[3],nameDe:r[4],p:r[5],d:r[6],prep:r[7],t:r[8],descKo:r[9],descEn:r[10],descDe:r[11],discountRate:0};});
function getCachedProducts_(){return __P__;} function getPromoProducts_(){return [];} function getSettingsMap_(){return {};}
function getProductById_(id){return __P__.filter(function(p){return p.id===id;})[0];}
module.exports={P:__P__,calculateQuote_,getBookingDurationMinFromRow_,_appendEngineInvoiceLines_,isWeekendOrHolidayBlocked_,checkConflict_,computeSlots_,sunsetMin_,slotGroupForItem_,classifyBookingType_,getProductIdsToSync_,
  getRetouchInfo_,getSelectIncludedPrintQuota_,isSelectExcludedBookingRow_,parseBookingOptionKeysFromText_,_bookingOptionText_,buildInvoicePricingOptionText_,buildDeliveryEstimateHtml_,
  SNAP_CITY_,SNAP_VIDEO_,SNAP_EXTRAS_,WEEKEND_SURCHARGE_BY_ITEM,BOOKING_COL,CONFIG};`);
const M = (await import(pathToFileURL(modPath).href)).default;
rmSync(dir, { recursive: true, force: true });
const C = M.BOOKING_COL, item = (id) => M.P.find((p) => p.id === id);
const WED = '2027-02-03', SAT = '2027-02-06';
const quote = (itemId, people = 2, optionKeys = [], date = WED) => M.calculateQuote_({ itemId, people, optionKeys, date });
const rowOf = (itemId, people = 2, options = '', date = WED) => {
  const r = new Array(M.CONFIG.BOOKING_HEADERS.length).fill('');
  Object.entries({ 예약일시: `${date} 10:00`, 고객명: '테스트', 촬영종류: 'snap', 상품: item(itemId).nameKo, 인원: people, 옵션: options, 확정일시: '2027-01-15 10:00:00' }).forEach(([k, v]) => { r[C[k]] = v; });
  return r;
};

// ── 1) 가격과 촬영 시간 — 사장님이 고른 값 ──
for (const [id, people, date, options, price, minutes] of [
  ['mz', 1, WED, [], 250, 60], ['mz', 2, WED, [], 250, 60], ['mz', 4, WED, [], 310, 60], ['hd', 1, WED, [], 490, 180], ['hd', 2, WED, [], 490, 180], ['hd', 3, WED, [], 520, 180],
  ['opv', 2, WED, [], 220, 60], ['oprmv', 2, WED, [], 350, 120], ['opb', 2, WED, [], 340, 90], ['oprmb', 2, WED, [], 470, 150],   // 사진 대신 = 그대로, 사진 + 영상 = +€120 · 30분
  ['opv', 1, WED, [], 190, 60], ['opb', 2, SAT, [], 370, 90], ['oprmb', 2, SAT, [], 510, 150], ['op', 1, WED, [], 190, 60], ['op', 2, SAT, [], 250, 60],
  ['op', 2, WED, ['ext30', 'pre3', 'reel'], 365, 90], ['mz', 2, WED, ['ext30', 'reel'], 370, 90], ['ob', 2, WED, ['ext30', 'reel'], 210, 60],   // 30분 상품에는 릴스를 안 판다
  ['hd', 2, WED, ['ext30', 'pre3'], 515, 180], ['opv', 2, WED, ['pre3', 'reel', 'ext30'], 280, 90], ['sb', 2, WED, ['ext30', 'pre3', 'reel'], 170, 30],
]) {
  const q = quote(id, people, options, date), label = `${id} ${people}명 ${date === SAT ? '토' : '평일'} ${options.join('+') || '옵션 없음'}`;
  same([q.totalPrice, q.shootDuration], [price, minutes], `${label} → €${price} · ${minutes}분`);
  const row = rowOf(id, people, options.join('|'), date);
  if (item(id).g === 'snap') {
    same(M.getBookingDurationMinFromRow_(row), minutes, `${label}: 예약행 길이 = 견적 길이`);
    const lines = []; M._appendEngineInvoiceLines_(row, item(id), (t, qty, each) => { if (qty * each) lines.push([t, qty * each]); });
    same(lines.reduce((s, l) => s + l[1], 0), price, `${label}: 인보이스 줄 합계 = 견적`);
    ok(lines.every(([t]) => !/undefined|[가-힣]/.test(t)), `${label}: 인보이스 줄은 독일어`, lines);
  }
}
same(quote('opb', 2, ['express']).expressFee, 0, '영상이 든 상품은 급행을 팔지 않는다');
ok(quote('mz', 2, ['express']).expressFee > 0, '마인츠는 급행을 판다');

// ── 2) 쉬는 날과 이동 시간 ──
for (const id of Object.keys(M.SNAP_CITY_)) {
  const g = M.slotGroupForItem_(item(id));
  ok(!M.isWeekendOrHolidayBlocked_(SAT, g) && !M.isWeekendOrHolidayBlocked_(WED, g) && M.isWeekendOrHolidayBlocked_('2027-02-01', g), `${id}: 화~토 열린다`);
  same(M.classifyBookingType_(g), 'C', `${id}: 야외로 분류`);
}
same([M.slotGroupForItem_(item('op')), M.slotGroupForItem_(item('op'), '', '[홈스냅] 강아지가 있어요'), M.slotGroupForItem_(item('sb'))], ['snap_out', 'snap', 'stud'], '야외는 빛을 따지고 집은 영업시간 그대로');
same([M.classifyBookingType_('snap_out'), M.classifyBookingType_('snap')], ['C', 'C'], '야외로 분류');
ok(!M.isWeekendOrHolidayBlocked_(SAT, 'snap'), '다른 야외 상품은 토요일에 열린다');
{
  const at = (h) => new Date(`${WED}T${h}:00`).getTime(), studio = [{ start: at('15:30'), end: at('16:30'), type: M.classifyBookingType_('stud'), location: '' }];
  ok(!M.checkConflict_(studio, at('09:00'), at('12:15'), 'snap_hd', ''), '하이델베르크 9:00~12:15 뒤 15:30 스튜디오는 된다');
  ok(M.checkConflict_([{ ...studio[0], start: at('13:30'), end: at('14:30') }], at('09:00'), at('12:15'), 'snap_hd', ''), '하이델베르크 뒤 75분은 이동시간이 모자라 막힌다');
  // 해 진 뒤 30분, 늦어도 20:00 — 일몰은 실제 값(프랑크푸르트)과 견준다
  const min = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; }, starts = (day, g, dur) => M.computeSlots_(day, [], dur, g, '');
  for (const [day, real] of [['2027-01-12', '16:46'], ['2027-03-20', '18:37'], ['2027-06-21', '21:38'], ['2027-09-23', '19:22'], ['2027-12-21', '16:25']]) ok(Math.abs(M.sunsetMin_(day) - min(real)) <= 4, `${day} 일몰 ${real}`, M.sunsetMin_(day));
  same(['2027-03-10', '2027-04-01', '2027-09-30', '2027-10-07', '2027-04-03'].map((d) => starts(d, 'snap_hd', 195)), [['09:00'], ['09:00', '16:30', '16:45', '17:00'], ['09:00', '16:30'], ['09:00'], ['09:00']], '하이델베르크 시작: 9:00, 4~9월 평일은 16:30부터도, 토요일은 9:00만');
  same([starts('2027-01-12', 'snap_out', 75).at(-1), starts('2027-06-15', 'snap_out', 75).at(-1), starts('2027-06-19', 'snap_out', 75).at(-1), starts('2027-01-12', 'snap', 75).at(-1), starts('2027-06-15', 'snap', 75).at(-1)], ['16:15', '19:00', '19:00', '16:45', '16:45'], '마지막 시작: 1월은 어둡기 전, 6월은 저녁까지, 집은 영업시간 그대로');
  let late = 0, gap = 0, days = 0;
  for (let t = new Date('2027-01-01T12:00:00'); t < new Date('2028-01-01T00:00:00'); t.setDate(t.getDate() + 1)) {
    const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; days++;
    for (const [g, d] of [['snap_out', 30], ['snap_out', 60], ['snap_out', 150], ['snap_mz', 60], ['snap_hd', 180]]) for (const x of starts(day, g, d + 15)) {
      if (min(x) + d > Math.min(1200, M.sunsetMin_(day) + 30)) late++;
      if (t.getDay() !== 6 && min(x) < 930 && min(x) + d > 765) gap++;
    }
  }
  same([days, late, gap], [365, 0, 0], '한 해 내내: 어두운 자리 없음, 평일 13:30~15:30 비움');
}

// 조회용 서버의 손으로 쓴 라우트(Shim)도 야외 묶음을 받는다 — 거절하면 화면이 날짜마다 따로 물어 느려진다(2026-12-31)
{
  const d2 = mkdtempSync(join(tmpdir(), 'outdoor-pub-')), f2 = join(d2, 'pub.cjs');
  writeFileSync(f2, `${read('appscript-public', 'Public.gs')}
${read('appscript-public', 'Shim.gs')}
function jsonOk_(d){return{ok:true,data:d};} function jsonError_(c,m){return{ok:false,error:m};} function getCachedMonthEvents_(){return [];} function getCalCacheVer_(){return '1';} function getSettingsMap_(){return {};}
function getCustomerProducts_(){return [{g:'snap'},{g:'stud'}];} function getTfpProducts_(){return [];}
module.exports=_pub_;`);
  const pub = (await import(pathToFileURL(f2).href)).default; rmSync(d2, { recursive: true, force: true });
  const month = (g, dur, m) => pub({ parameter: { api: 'slots-month', year: '2027', month: String(m), totalDur: String(dur), itemGroup: g } }), times = (r, day) => (r.data?.entries?.[day] || []).map((x) => x.time);
  same(times(month('snap_hd', 195, 3), '2027-04-01'), ['09:00', '16:30', '16:45', '17:00'], '조회용 서버: 하이델베르크 한 달치');
  same([times(month('snap_out', 75, 5), '2027-06-15').at(-1), times(month('snap_mz', 75, 5), '2027-06-15').at(-1), times(month('snap', 75, 5), '2027-06-15').at(-1)], ['19:00', '19:00', '16:45'], '조회용 서버: 야외는 저녁까지, 집은 영업시간');
  ok(!month('nope', 75, 5).ok, '없는 묶음은 거절');
}

// ── 3) 셀렉 장수·포함 인화 — 서버 = 화면 ──
for (const [id, count, prints] of [['mz', 10, 7], ['hd', 20, 10], ['opb', 10, 7], ['oprmb', 20, 10], ['opv', 0, 0], ['oprmv', 0, 0], ['op', 10, 7], ['oprm', 20, 10], ['ob', 7, 5]]) {
  const p = item(id), qty = (list) => (list || []).reduce((s, x) => s + x.qty, 0);
  for (const name of [p.nameKo, p.nameEn, p.nameDe]) {
    const spec = getProductDeliverySpec({ group: 'snap', product: name });
    same([M.getRetouchInfo_('snap', name).count, spec?.retouchCount || 0], [count, count], `${name}: 보정 ${count}장`);
    same([qty(M.getSelectIncludedPrintQuota_('snap', name)), qty(getProductIncludedPrintQuota({ group: 'snap', product: name }))], [prints, prints], `${name}: 인화 ${prints}장`);
  }
  same(M.isSelectExcludedBookingRow_(rowOf(id)), M.SNAP_VIDEO_[id] === 'only', `${id}: 영상만 찍는 상품만 셀렉에서 뺀다`);
  const film = getProductDeliveryLines({ id, g: 'snap', p: p.p }, 'ko').some((l) => l.includes('영상'));
  same(film, !!M.SNAP_VIDEO_[id], `${id}: 포함 목록의 영상 표시`);
  // 설명 글도 같은 숫자
  ok(count ? p.descKo.includes(`보정본 ${count}장`) : !/보정본/.test(p.descKo), `${id}: 설명의 보정 장수`, p.descKo.split('\n')[0]);
  ok([[p.descKo, `출력 ${prints}장`], [p.descEn, `${prints} prints`], [p.descDe, `${prints} Drucke`]].every(([d, t]) => (prints ? d.includes(t) : !/출력|prints|Drucke/.test(d))), `${id}: 설명의 인화 장수`);
  ok(p.descKo.includes(`€${p.p}`) && p.descEn.includes(`€${p.p}`) && p.descDe.includes(`${p.p}€`), `${id}: 설명의 가격`);
  ok(M.getProductIdsToSync_().has(id), `${id}: 시트로 자동 반영`);
}
for (const [name, count] of [['마인츠 스냅 1~2인 60분', 10], ['하이델베르크 스냅 1~2인 180분', 20], ['하이델베르크 스냅+영상 1~2인 180분', 20], ['2인 스냅 90분', 20]]) same(M.getRetouchInfo_('마이리얼트립', name).count, count, `마이리얼트립 ${name}: 기본 보정 ${count}장`);
for (const p of M.P.filter((x) => x.g === '마이리얼트립' && /마인츠|하이델베르크/.test(x.nameKo))) ok(M.getRetouchInfo_('마이리얼트립', p.nameKo).count > 0, `마이리얼트립 ${p.nameKo}: 장수 있음`);

// ── 4) 옵션은 저장·발행을 거쳐도 남는다 ──
{
  const keys = Object.keys(M.SNAP_EXTRAS_), q = quote('op', 2, keys), text = M.buildInvoicePricingOptionText_(q, { people: 2 });
  same(M.parseBookingOptionKeysFromText_(text).filter((k) => keys.includes(k)), keys, '인보이스 발행이 되쓴 옵션 문구를 다시 읽는다');
  for (const lang of ['ko', 'en', 'de']) ok(!/ext30|pre3|reel(?!s| |,)|undefined/.test(M._bookingOptionText_(keys, lang)), `옵션 이름(${lang})`, M._bookingOptionText_(keys, lang));
  same(M.parseBookingOptionKeysFromText_('메모: 30분 연장 문의하심').filter((k) => keys.includes(k)), [], '메모 낱말은 옵션이 아니다');
}
for (const lang of ['ko', 'en', 'de']) {
  const only = M.buildDeliveryEstimateHtml_(quote('opv').deliveryEstimate, lang, 0), both = M.buildDeliveryEstimateHtml_(quote('opb').deliveryEstimate, lang, 0);
  ok((only.match(/<tr/g) || []).length === 1 && (both.match(/<tr/g) || []).length === 4 && !/undefined|NaN/.test(only + both), `전달 예정일(${lang}): 영상만 = 영상 한 줄, 사진+영상 = 네 줄(원본·고르기·보정본·영상)`);
}

// ── 5) 따로 적어 둔 값 ──
const constOf = (src, name) => { const m = src.match(new RegExp(`const ${name}\\s*=\\s*([\\s\\S]*?);\\n`)); return m ? new Function(`return (${m[1]})`)() : null; };
const plain = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, { fee: o[k].fee, min: o[k].min, items: o[k].items.slice().sort() }]));
const city = Object.fromEntries(Object.keys(M.SNAP_CITY_).map((k) => [k, M.SNAP_CITY_[k].loc]));
same(constOf(admin, 'ADMIN_SATURDAY_SURCHARGE'), M.WEEKEND_SURCHARGE_BY_ITEM, '어드민 토요일 할증 = 서버');
same(constOf(admin, 'ADMIN_SNAP_CITY'), city, '어드민 도시 상품 = 서버');
same(constOf(admin, 'ADMIN_SNAP_VIDEO').sort(), Object.keys(M.SNAP_VIDEO_).sort(), '어드민 영상 상품 = 서버');
same(plain(constOf(admin, 'ADMIN_SNAP_EXTRAS')), plain(M.SNAP_EXTRAS_), '어드민 추가 옵션 = 서버');
same(plain(constOf(page, 'SNAP_EXTRAS') || {}), plain(M.SNAP_EXTRAS_), '예약 화면 추가 옵션 = 서버');
same(constOf(page, 'SNAP_CITY_SLOT'), Object.fromEntries(Object.keys(M.SNAP_CITY_).map((k) => [k, M.SNAP_CITY_[k].slot])), '예약 화면 도시 상품 = 서버');
same(constOf(page, 'SNAP_VIDEO'), M.SNAP_VIDEO_, '예약 화면 영상 상품 = 서버');

console.log(fail ? `✗ ${fail}건 실패 (${n}건 중)` : `✓ 야외 스냅 상품 ${n}건 통과`);
process.exit(fail ? 1 : 0);
