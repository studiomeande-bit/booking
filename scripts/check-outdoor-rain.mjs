#!/usr/bin/env node
/* 야외 촬영 비 예보(사장님 2026-12-31) — 지어낸 예보와 예약으로 서버 함수를 그대로 돌린다.
   어떤 촬영이 걸리는지, 시각이 한 칸 어긋나지 않는지, 판정 경계, 밖으로 나가는 요청에 도시 좌표만 있는지,
   손님에게 3일 전부터만 보이는지, 손님 화면(status/text.js)의 세 언어가 짝이 맞는지 본다. 바깥으로 나가는 것은 없다.
   실행: node scripts/check-outdoor-rain.mjs */
process.env.TZ = 'Europe/Berlin';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
let fail = 0, n = 0;
const ok = (cond, label, got) => { n++; if (cond) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — 실제: ${JSON.stringify(got)}`}`); };
const same = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, a);

const fmt = (d, tz, p) => {
  const q = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return p.replace('yyyy', q.year).replace('MM', q.month).replace('dd', q.day).replace('HH', q.hour).replace('mm', q.minute).replace('ss', q.second);
};
const day = (k) => fmt(Date.now() + k * 864e5, '', 'yyyy-MM-dd');
const nope = (name) => new Proxy({}, { get: (_, k) => () => { throw new Error(`${name}.${String(k)} 스텁 — 닿으면 안 되는 경로`); } });
let store = {}, asked = [], geo = [], code = 200, prob = () => 0;   // prob(날짜, 시작 시각) = 그 한 시간의 확률
const weather = () => JSON.stringify({ weather: Array.from({ length: 12 * 24 }, (_, i) => { const d = day(Math.floor(i / 24)), h = i % 24; return { timestamp: `${d}T${String(h).padStart(2, '0')}:00:00+01:00`, precipitation: 0.4, precipitation_probability: h ? prob(d, h - 1) : 0, condition: 'rain' }; }) });
Object.assign(globalThis, {
  Utilities: { formatDate: fmt }, SpreadsheetApp: nope('SpreadsheetApp'), DriveApp: nope('DriveApp'), CalendarApp: nope('CalendarApp'), MailApp: nope('MailApp'), GmailApp: nope('GmailApp'),
  UrlFetchApp: { fetchAll: (list) => { asked.push(...list.map((x) => x.url)); return list.map(() => ({ getResponseCode: () => code, getContentText: weather })); } },
  CacheService: { getScriptCache: () => ({ get: (k) => store[k] ?? null, put: (k, v) => { store[k] = v; }, remove() {}, getAll: (ks) => Object.fromEntries(ks.filter((k) => store[k]).map((k) => [k, store[k]])) }) },
  Maps: { newGeocoder: () => ({ setRegion() { return this; }, geocode: (q) => { geo.push(q); return { results: /Hamburg/.test(q) ? [{ geometry: { location: { lat: 53.41234, lng: 10.17891 } } }] : [] }; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, Logger: { log() {} }, ScriptApp: { getService: () => ({ getUrl: () => 'stub' }) }, HtmlService: {}, MimeType: {},
});
const dir = mkdtempSync(join(tmpdir(), 'rain-')), file = join(dir, 'code.cjs');
writeFileSync(file, `${read('appscript', 'Code.gs')}
var __P__=getDefaultProducts_().map(function(r){return{id:r[0],g:r[1],nameKo:r[2],nameEn:r[3],nameDe:r[4],p:r[5],d:r[6],prep:r[7],t:r[8]};}), __ROW__=null;
function getCachedProducts_(){return __P__;} function getPromoProducts_(){return [];} function getSettingsMap_(){return {};}
function findBookingRowByActionRef_(ref){return ref==='row:2:geheim123'?{row:__ROW__,rowIndex:2}:null;}
module.exports={getOutdoorRain_,getBookingRainForCustomer_,rainLineHtml_,RAIN_AT_,TRAVEL_KM_TABLE_,FFM_BLOCKERS_,_scanLocationBlockerConflicts_,BOOKING_COL,CONFIG,customer:function(row,ref){__ROW__=row;return getBookingRainForCustomer_(ref||'row:2:geheim123');}};`);
const M = (await import(pathToFileURL(file).href)).default; rmSync(dir, { recursive: true, force: true });
const C = M.BOOKING_COL, row = (o) => { const r = new Array(M.CONFIG.BOOKING_HEADERS.length).fill(''); Object.entries({ 예약일시: `${day(2)} 09:00`, 상태: '확정됨', 고객명: '지어낸 이름', 촬영종류: 'snap', 상품: '하이델베르크 스냅', 인원: 2, shooting_location: 'Heidelberg, Musterweg 7', ...o }).forEach(([k, v]) => { r[C[k]] = v; }); return r; };
const scan = (...rows) => { store = {}; asked = []; return M.getOutdoorRain_([[], ...rows]); }, one = (o) => scan(row(o))[0];

// ── 1) 좌표 — 도시표에 있는 곳은 모두, 독일 안에
M.TRAVEL_KM_TABLE_.forEach((x) => { const at = M.RAIN_AT_[x.city]; ok(at && at[0] > 49 && at[0] < 51.5 && at[1] > 6.5 && at[1] < 10, `좌표: ${x.city}`, at); });

// ── 2) 어떤 촬영이 걸리나
for (const [o, want, label] of [
  [{}, 1, '하이델베르크 스냅'], [{ 상품: '야외/홈스냅 Plus', shooting_location: 'Römer' }, 1, '프랑크푸르트 야외 스냅'], [{ 상품: '야외/홈스냅 Plus', 요청사항: '[홈스냅]', shooting_location: 'Musterstraße 1' }, 0, '집에서 찍는 스냅'],
  [{ 촬영종류: '마이리얼트립', 상품: '2인스냅 90분', shooting_location: '' }, 1, '마이리얼트립'], [{ 촬영종류: 'wed', 상품: '프리웨딩 Plus' }, 1, '프리웨딩'], [{ 촬영종류: 'biz', 상품: '암트 결혼식 사진촬영', shooting_location: 'Rathaus Bad Homburg' }, 1, '암트 결혼식'],
  [{ 촬영종류: 'biz', 상품: '행사/이벤트 사진촬영 (상담 견적)' }, 0, '실내 행사'], [{ 촬영종류: 'stud', 상품: '스튜디오 Basic', shooting_location: '' }, 0, '스튜디오'], [{ 촬영종류: 'prof', 상품: '프로필 Basic', shooting_location: '' }, 0, '프로필'],
  [{ 상태: '취소됨' }, 0, '취소된 예약'], [{ 상태: '촬영연기' }, 0, '연기된 예약'], [{ 상태: '대기중' }, 1, '확정 전 예약도 사장님은 본다'], [{ 예약일시: `${day(11)} 09:00` }, 0, '11일 뒤'], [{ 예약일시: `${day(10)} 09:00` }, 1, '10일 뒤'], [{ 예약일시: `${day(-1)} 09:00` }, 0, '지난 촬영'],
]) same(scan(row(o)).length, want, `${label} → ${want ? '보인다' : '빠진다'}`);

// ── 3) 시각 — 10:00 기록은 9~10시. 촬영 9:00~12:00 은 9·10·11 칸
prob = (d, h) => h;
const hd = one({}); same(hd.rain.hours.filter((x) => x.on).map((x) => [x.h, x.p]), [[9, 9], [10, 10], [11, 11]], '3시간 촬영은 세 칸, 확률은 그 시간의 것');
same([hd.rain.hours[0].h, hd.rain.hours.at(-1).h], [8, 19], '하루는 8~20시로 보여 준다');
same(one({ 상품: '마인츠 스냅', 예약일시: `${day(2)} 15:30`, shooting_location: 'Mainz' }).rain.hours.filter((x) => x.on).map((x) => x.h), [15, 16], '15:30 시작 1시간은 두 칸에 걸친다');
same(one({ 촬영종류: '마이리얼트립', 상품: '하이델베르크 스냅 180분', 예약일시: `${day(2)} 00:00`, shooting_location: '' }).rain.hours.filter((x) => x.on).map((x) => x.h), [9, 10, 11, 12, 13, 14, 15, 16, 17], '시간 미정은 9~18시');

// ── 4) 판정 — 촬영 시간의 가장 높은 확률로만
for (const [p, level] of [[0, 'dry'], [29, 'dry'], [30, 'maybe'], [59, 'maybe'], [60, 'rain'], [100, 'rain']]) { prob = (d, h) => (h === 10 ? p : 0); same(one({}).rain.level, level, `10시에 ${p}% → ${level}`); }
prob = (d, h) => (h === 14 ? 95 : 5); same(one({}).rain.level, 'dry', '촬영이 끝난 뒤의 비는 판정에 넣지 않는다');
prob = (d, h) => ({ 9: 65, 11: 80 }[h] ?? 10); same(one({}).rain.wet, { from: 9, to: 12, mm: 0.4, snow: false }, '비 오는 시간 9~12시');
prob = (d, h) => (h < 12 ? null : 70); same(scan(row({ 예약일시: `${day(0)} 09:00` })).length, 0, '촬영 시간이 지났으면 보이지 않는다');

// ── 5) 밖으로 나가는 요청 — 도시 좌표와 날짜뿐, 같은 도시는 한 번, 한 시간 안에는 다시 묻지 않는다
prob = () => 40; scan(row({}), row({ 고객명: '다른 이름' }), row({ 상품: '야외/홈스냅 Plus', shooting_location: 'Grüneburgpark' }));
same(asked.length, 2, '도시마다 한 번만 묻는다'); ok(asked.every((u) => /^https:\/\/api\.brightsky\.dev\/weather\?lat=[\d.]+&lon=[\d.]+&date=\d{4}-\d\d-\d\d&last_date=\d{4}-\d\d-\d\d&tz=Europe\/Berlin$/.test(u)), '요청에는 좌표와 날짜만 있다', asked);
asked = []; M.getOutdoorRain_([[], row({})]); same(asked.length, 0, '캐시가 있으면 묻지 않는다');
const park = one({ 상품: '야외/홈스냅 Plus', shooting_location: 'Grüneburgpark' }); same([park.near, park.city], [true, '프랑크푸르트'], '모르는 장소는 프랑크푸르트 예보로 보고 그렇게 알린다');
ok(/프랑크푸르트 예보/.test(M.rainLineHtml_(park)) && !/프랑크푸르트 예보/.test(M.rainLineHtml_(one({}))), '그림에도 적는다'); ok(!/지어낸|Musterweg/.test(M.rainLineHtml_(one({}))), '그림에 이름과 주소가 없다');
const far = one({ 촬영종류: 'wed', 상품: '웨딩 리포타주', shooting_location: 'Fährhaus Beispiel, Beispieldeich 141, 21037 Hamburg' });
same([far.near, geo], [false, ['21037 Hamburg, Germany']], '표에 없는 도시는 우편번호와 도시 이름만으로 찾는다(거리·번지는 나가지 않는다)'); ok(asked.length === 1 && /lat=53\.41&lon=10\.18&/.test(asked[0]), '그 도시의 예보를 묻는다', asked);
same(one({ 상품: '야외/홈스냅 Plus', shooting_location: 'Mainzer Landstraße 5, 99999 Nirgendwo' }).near, true, '찾지 못한 도시는 프랑크푸르트로 보고 그렇게 적는다'); same(one({ 상품: '야외/홈스냅 Plus', shooting_location: 'Beispielstr. 1, 60311 Frankfurt am Main' }).near, false, '우편번호가 있어도 표의 도시는 표로'); same(geo.length, 2, '표에 있는 도시는 지오코더에 묻지 않는다');
code = 503; let err = ''; try { scan(row({})); } catch (e) { err = e.message; } ok(/503/.test(err), '날씨 서버가 답하지 않으면 조용히 넘어가지 않는다', err); code = 200;

// ── 6) 손님 — 확정된 야외 촬영만, 3일 전부터, 이름과 장소 없이
prob = (d, h) => (h === 10 ? 75 : 20); store = {};
const cust = M.customer(row({}));
same([cust.ok, cust.rain.level, cust.rain.hours.map((x) => x.h)], [true, 'rain', [8, 9, 10, 11, 12]], '촬영 시간과 앞뒤 한 시간');
ok(!/지어낸|Heidelberg|하이델베르크|Musterweg/.test(JSON.stringify(cust)), '답에 이름과 장소가 없다', cust);
for (const [o, want, label] of [[{ 예약일시: `${day(3)} 09:00` }, true, '3일 전'], [{ 예약일시: `${day(4)} 09:00` }, false, '4일 전'], [{ 상태: '대기중' }, false, '확정 전'], [{ 상태: '취소됨' }, false, '취소'], [{ 요청사항: '[홈스냅]' }, false, '집'], [{ 예약일시: `${day(2)} 00:00` }, false, '시간 미정']]) same(!!M.customer(row(o)).rain, want, `손님: ${label}`);
same(M.customer(row({}), 'row:2:falsch999').ok, false, '틀린 링크에는 답하지 않는다'); same(M.customer(row({}), ' ').ok, false, '빈 링크도');

// ── 7) 아침 메일의 시내 행사 경고 — 다른 도시 상품에는 붙지 않는다
const fair = M.FFM_BLOCKERS_[0], eve = new Date(Date.parse(`${fair.from}T12:00:00Z`) - 864e5), warned = (o) => M._scanLocationBlockerConflicts_([[], row({ 예약일시: `${fair.from} 10:00`, ...o })], eve).count;
for (const [o, want, label] of [[{ shooting_location: 'Heidelberg' }, 0, '하이델베르크 스냅'], [{ 상품: '마인츠 스냅', shooting_location: 'Mainz' }, 0, '마인츠 스냅'], [{ 상품: '야외/홈스냅 Plus', shooting_location: 'Bad Homburg → Römer' }, 1, '장소 글로는 거르지 않는다'], [{ 상품: '야외/홈스냅 Plus', shooting_location: '' }, 1, '장소를 안 적은 야외 스냅']]) same(warned(o), want, `시내 행사 경고: ${label}`);

// ── 8) 손님 화면 — 세 언어가 같은 열쇠를 갖고, 판정 이름이 서버와 같다
const page = read('frontend', 'booking', 'status', 'text.js'), block = page.match(/export const RAIN = (\{[\s\S]*?\n\});/);
ok(block, 'text.js 에 RAIN 문구'); if (block) { const R = new Function(`return ${block[1]}`)(); const shape = (o) => JSON.stringify(Object.keys(o).sort()); ok(['de', 'en'].every((l) => shape(R[l]) === shape(R.ko)) && ['dry', 'maybe', 'rain'].every((k) => R.ko[k]), '세 언어의 열쇠', R && Object.keys(R.ko)); ok(!/[가-힣]/.test(JSON.stringify([R.de, R.en], (k, v) => (typeof v === 'function' ? String(v) : v))), '독일어·영어에 한글이 없다'); ok(['ko', 'de', 'en'].every((l) => /Deutscher Wetterdienst|DWD/.test(String(R[l].src))), '출처(독일 기상청)를 적는다'); }

if (fail) { console.error(`✗ ${fail}건 실패 (${n}건 중)`); process.exit(1); }
console.log(`✓ 야외 촬영 비 예보 ${n}건 통과`);
