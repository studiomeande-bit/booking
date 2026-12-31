#!/usr/bin/env node
/* 촬영하는 모습(촬영 장면) 동의 — 사장님 2026-12-31: 세 가지 중 하나, 답이 없으면 찍지 않는다, 언제든 바꿀 수 있다.
   서버의 저장·조회·메일·캘린더 함수를 가짜 시트로 돌리고, 화면(film.js)의 문구가 서버 메일 문구와 같은지 대조한다.
   실행: node scripts/check-film-consent.mjs */
import { createHmac } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const gs = read('appscript', 'Code.gs');
let fail = 0;
const ok = (cond, label, got) => { if (cond) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — 실제: ${JSON.stringify(got)}`}`); };

const parts = (d, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map((p) => [p.type, p.value]));
const fmt = (d, tz, p) => { const q = parts(d, tz); return p.replace('yyyy', q.year).replace('MM', q.month).replace('dd', q.day).replace('HH', q.hour).replace('mm', q.minute).replace('ss', q.second); };
const day = (n) => fmt(new Date(Date.now() + n * 864e5), 'Europe/Berlin', 'yyyy-MM-dd');
const event = { text: '', getDescription() { return this.text; }, setDescription(v) { this.text = v; } };
Object.assign(globalThis, {
  Utilities: { formatDate: fmt, computeHmacSha256Signature: (s, k) => [...createHmac('sha256', k).update(s).digest()], base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_') },
  SpreadsheetApp: { flush() {} }, CalendarApp: { getCalendarById: () => ({ getEventById: () => event }), getDefaultCalendar: () => null },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, Logger: { log(m) { throw new Error(m); } }
});
const dir = mkdtempSync(join(tmpdir(), 'film-')), modPath = join(dir, 'code.cjs');
writeFileSync(modPath, `${gs}
var __R__=[],__SENT__=[];
function getDbSheet(){return {getDataRange:function(){return {getValues:function(){return __R__.map(function(r){return r.slice();});}};},getRange:function(r,c){return {setValue:function(v){__R__[r-1][c-1]=v;}};}};}
function sendTrackedEmail_(m){__SENT__.push(m);return true;} function getCachedProducts_(){return [];} function getPromoProducts_(){return [];} function getTfpProducts_(){return [];}
module.exports={saveFilmConsent_,filmConsentForCustomer_,filmConsentLabel_,filmConsentMailHtml_,buildCalendarDescriptionFromBookingRow_,createBookingRowActionRef_,FILM_CHOICES_,FILM_MAIL_,BOOKING_COL,H:CONFIG.BOOKING_HEADERS,rows:__R__,sent:__SENT__};`);
const M = (await import(pathToFileURL(modPath).href)).default;
rmSync(dir, { recursive: true, force: true });
const C = M.BOOKING_COL, F = C['촬영장면동의'];
ok(F === M.H.length - 1 || M.H.indexOf('캘린더동기화일시') === F - 1, "예약장부 '촬영장면동의' 는 '캘린더동기화일시' 바로 뒤(끝에만 덧붙인다)", F);

const open = (over = {}) => {
  const row = new Array(M.H.length).fill('');
  Object.entries({ 예약일시: `${day(10)} 11:00`, 상태: '확정됨', 고객명: '테스트', 연락처: '+491760000000', 이메일: 'kunde@example.com', 언어: 'ko', 촬영종류: 'stud', 상품: '스튜디오 Basic', 동의시각: '2026-12-31 10:00:00', 캘린더ID: 'EV1', ...over }).forEach(([k, v]) => { row[C[k]] = v; });
  M.rows.length = 0; M.rows.push(M.H.slice(), row); M.sent.length = 0; event.text = '이름=테스트\n전화=1'; return row;
};
const ref = () => M.createBookingRowActionRef_(2, M.rows[1]);
const save = (choice, more = {}) => M.saveFilmConsent_({ ref: ref(), choice, lang: 'de', version: '2026-12-31', where: 'done', ...more });
const cell = () => String(M.rows[1][F]);

// ── 답이 없으면 찍지 않는다. 완성된 사진 동의(마케팅동의)는 촬영 장면 동의가 아니다 ──
let row = open({ 마케팅동의: 'Y' });
ok(M.filmConsentLabel_(row) === '찍지 않기 (답 없음)', '답이 없으면 찍지 않기', M.filmConsentLabel_(row));
ok(JSON.stringify(M.filmConsentForCustomer_(row)) === '{"ask":true,"choice":"","at":""}', '고객 화면: 묻되 미리 고른 것은 없다', M.filmConsentForCustomer_(row));
ok(M.buildCalendarDescriptionFromBookingRow_(row).startsWith('촬영장면=찍지 않기 (답 없음)\n이름='), '다시 만든 캘린더 설명의 맨 윗줄');

// ── 고르고, 줄이고, 되돌리기: 기록은 위에 쌓이고 지난 줄은 남는다 ──
let r = save('face');
ok(r.ok && r.film.choice === 'face' && r.film.at === day(0), '저장 응답', r);
ok(/^얼굴 가능 \| \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \| 2026-12-31\/de \| 예약 완료 화면$/.test(cell()), '기록: 고른 것·시각·문구 날짜와 언어·고른 곳', cell());
ok(event.text === '촬영장면=얼굴 가능\n이름=테스트\n전화=1', '캘린더 맨 윗줄', event.text);
ok(M.sent.length === 0, '처음 고른 것은 메일로 알리지 않는다');
save('face'); ok(cell().split('\n').length === 1, '같은 것을 두 번 눌러도 한 줄', cell());
r = save('none', { where: 'status', lang: 'ko' });
ok(r.ok && cell().split('\n').length === 2 && cell().startsWith('찍지 않기 | ') && cell().includes('\n얼굴 가능 | '), '거둔 기록이 위, 동의했던 기록이 아래', cell());
ok(M.filmConsentLabel_(M.rows[1]) === '찍지 않기' && event.text.startsWith('촬영장면=찍지 않기\n이름='), '보드와 캘린더가 곧바로 바뀐다', event.text);
ok(M.sent.length === 1 && /얼굴 가능 → 찍지 않기/.test(M.sent[0].subject) && M.sent[0].htmlBody.includes('내리고 지워 주세요'), '동의를 거두면 스튜디오에 메일 한 통', M.sent.map((m) => m.subject));
save('blur'); ok(M.sent.length === 1, '다시 허락한 것은 메일로 알리지 않는다');
open(); save('face'); save('blur'); ok(M.sent.length === 1 && M.sent[0].htmlBody.includes('얼굴을 가려 주세요'), '얼굴 가능에서 모자이크로 줄여도 알린다', M.sent.map((m) => m.subject));

// ── 캘린더를 손으로 고쳐 <br> 로 이어진 설명도 그 한 곳만 바뀐다 ──
open(); event.text = '사장님 메모<br>촬영장면=찍지 않기 (답 없음)<br>이름=테스트'; save('blur');
ok(event.text === '사장님 메모<br>촬영장면=얼굴 모자이크<br>이름=테스트', '손으로 고친 캘린더 설명을 지우지 않는다', event.text);

// ── 받지 않는 것 ──
row = open();
ok(save('constructor').code === 'INVALID_ARGUMENT' && save('').code === 'INVALID_ARGUMENT', '모르는 선택');
ok(M.saveFilmConsent_({ ref: 'row:2:AAAAAAAAAAAAAAAAAA', choice: 'face' }).code === 'NOT_FOUND' && M.saveFilmConsent_({ choice: 'face' }).code === 'NOT_FOUND', '서명이 틀리거나 없는 링크');
ok(cell() === '', '거절한 요청은 아무것도 적지 않는다', cell());
save('face', { version: 'x | 찍지 않기\n', lang: 'xx', where: 'constructor' }); ok(/^얼굴 가능 \| [^|\n]+ \| \?\/\? \| \?$/.test(cell()), '이상한 값은 ? 로 남기고 줄을 늘리지 않는다', cell());
for (const [label, over] of [['여권', { 촬영종류: 'pass' }], ['기업', { 촬영종류: 'biz' }], ['취소', { 상태: '취소됨' }], ['끝난 촬영', { 예약일시: `${day(-1)} 11:00` }]]) {
  row = open(over); ok(M.filmConsentForCustomer_(row).ask === false && save('face').code === 'NOT_OPEN' && cell() === '', `${label}: 새로 묻지 않는다`);
}
ok(M.filmConsentLabel_(open({ 촬영종류: 'pass' })) === '' && M.filmConsentLabel_(open({ 촬영종류: '마이리얼트립' })) === '찍지 않기 (답 없음)', '여권에는 표시가 없고, 묻지 못한 마이리얼트립은 찍지 않기');
row = open(); save('face'); M.rows[1][C['상태']] = '취소됨'; M.rows[1][C['예약일시']] = `${day(-40)} 11:00`;
ok(M.filmConsentForCustomer_(M.rows[1]).ask && save('none').ok && cell().startsWith('찍지 않기 | '), '고른 적이 있으면 촬영 뒤에도, 취소 뒤에도 거둘 수 있다', cell());

// ── 확정 메일 한 줄 ──
for (const lang of ['ko', 'de', 'en']) {
  open(); const T = M.FILM_MAIL_[lang]; let h = M.filmConsentMailHtml_('stud', lang, 'EV1');
  ok(h.includes(T.open) && h.includes(`>${T.choose}</a>`) && h.includes(`href="https://booking.studio-mean.com/status/?ref=${encodeURIComponent(ref())}#film"`), `확정 메일 ${lang}: 아직 고르지 않은 분`, h);
  save('blur'); h = M.filmConsentMailHtml_('stud', lang, 'EV1');
  ok(h.includes(`${T.title}: <b>${T.pick.blur}</b>`) && h.includes(`>${T.change}</a>`), `확정 메일 ${lang}: 고른 내용`, h);
}
ok(M.filmConsentMailHtml_('pass', 'ko', 'EV1') === '', '여권 확정 메일에는 없다');

// ── 화면 문구 = 서버 문구, 세 언어가 같은 칸을 가진다 ──
const win = {}; runInNewContext(read('frontend', 'booking', 'film.js'), { window: win, Intl });
const T = win.smFilm.T, keys = (o) => Object.keys(o).sort().join();
ok(/^\d{4}-\d\d-\d\d$/.test(win.smFilm.VERSION), 'film.js VERSION 은 날짜', win.smFilm.VERSION);
for (const lang of ['ko', 'de', 'en']) {
  ok(keys(T[lang]) === keys(T.ko), `film.js ${lang}: 빠진 문구`);
  ok(JSON.stringify(T[lang].pick) === JSON.stringify(M.FILM_MAIL_[lang].pick), `film.js 와 서버 메일의 선택지가 다릅니다 (${lang})`, [T[lang].pick, M.FILM_MAIL_[lang].pick]);
}
ok(Object.keys(T.ko.pick).join() === Object.keys(M.FILM_CHOICES_).join(), '선택지 순서: 자유로운 것부터(줄였는지 판단하는 기준)');
ok(/id="film"/.test(read('frontend', 'booking', 'datenschutz', 'index.html')) && read('frontend', 'booking', 'datenschutz', 'index.html').includes('§ 22 KUG'), '개인정보 페이지에 이 동의의 문단');
for (const p of ['prep', 'status']) ok(/src="\/film\.js\?v=/.test(read('frontend', 'booking', p, 'index.html')), `/${p} 페이지가 film.js 를 불러온다`);
ok(/prep:\[filmConsentLabel_\(row\)\]/.test(gs) && /prep:\[filmConsentLabel_\(row\)\]/.test(read('appscript-board', 'Board.gs')), '오늘촬영 보드가 이 표시를 싣는다(Board.gs 재생성)');

if (fail) { console.error(`✗ 촬영 장면 동의 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 촬영 장면 동의: 저장·기록·철회·거절, 캘린더·보드·메일, 세 언어 문구 일치');
