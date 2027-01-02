#!/usr/bin/env node
/**
 * check-customer-pages.mjs — 예약·셀렉 바깥의 손님 화면(예약 확인 · 준비 설문 · 계약 철회 · 방문 접수 · 협업 신청 · 드레스 · 상품권 · 수령 시간)과 공통 오류 문장 검사기
 *
 * 왜 필요한가(2026-12-31): 독일어·영어 화면에 한국어 오류가 나오거나 문장이 아예 없는 곳이 여럿 있었고, 통계 도구에는
 *   상품권 코드·셀렉 세션 번호가 든 주소가 그대로 넘어갈 수 있었다. 문구는 파일마다 따로 있어 한 언어만 빠져도 조용히 지나간다.
 *   ① 모든 문구가 한·영·독에 다 있고 영·독 문구에 한글이 섞이지 않았는지 ② 통계로 나가는 주소에서 열쇠가 빠지는지 본다.
 *
 * 사용법:  node scripts/check-customer-pages.mjs       (불일치 시 exit 1)
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'frontend');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const LANGS = ['ko', 'en', 'de'];
const fails = [];
let count = 0;

/* 문구 표 = 선언 줄부터 같은 들여쓰기의 '};' 까지. 저장소의 자기 파일만 읽어 빈 컨텍스트에서 값으로 만든다. */
const TABLES = [
  ['booking/status/text.js', 'export const T = {'], ['booking/status/text.js', 'export const RAIN = {'], ['booking/status/text.js', 'export const BEFORE = {'], ['booking/prep/prep.js', 'const T = {'],
  ['booking/widerruf/widerruf.js', '  var T = {'], ['booking/walkin/walkin.js', 'const COPY = {'], ['booking/portfolio/portfolio.js', 'const COPY = {'], ['booking/dress/copy.js', 'export const COPY = {'], ['select/pickup/pickup.js', 'const T = {'], ['shared/api-core.js', 'const ERROR_TEXT = {']
];
/* 일부러 비우거나 한글로 둔 것 — 영문 표기 안내는 한국어 화면에만, 언어 단추는 제 이름으로 */
const ALLOWED = new Set(['pickup.js mailLatin']);

for (const [path, head] of TABLES) {
  const src = read(path), name = path.split('/').pop();
  const from = src.indexOf('\n' + head) + 1, to = src.indexOf('\n' + head.match(/^ */)[0] + '};', from);
  let table;
  try { table = runInNewContext(`(${src.slice(from + head.length - 1, to)}\n})`, { NAME_RULE_TEXT: {} }); }
  catch (error) { fails.push(`${path}: 문구 표를 읽지 못했습니다 — ${error.message}`); continue; }
  const byLang = LANGS.every((l) => table[l]) ? table : Object.fromEntries(LANGS.map((l) => [l, Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v[l]]))]));
  const keys = new Set(LANGS.flatMap((l) => Object.keys(byLang[l])));
  for (const key of keys) for (const lang of LANGS) {
    const v = byLang[lang][key], text = typeof v === 'function' ? String(v) : JSON.stringify(v, (k, x) => (typeof x === 'function' ? String(x) : x));
    count += 1;
    if ((v === undefined || v === '') && !ALLOWED.has(`${name} ${key}`)) fails.push(`${path}: '${key}' 의 ${lang} 문구가 없습니다`);
    else if (lang !== 'ko' && /[가-힣]/.test(text || '')) fails.push(`${path}: '${key}' 의 ${lang} 문구에 한글이 있습니다 — ${text.slice(0, 80)}`);
  }
}

/* 방문 접수의 보기는 [값, 한, 영, 독] 네 칸짜리 줄이다 — 한 칸이 빠지면 그 언어에서 'undefined' 단추가 된다 */
const walkin = read('booking/walkin/walkin.js');
const rows = [...walkin.matchAll(/\['([a-z_A-Z0-9]+)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'/g)];
if (rows.length < 40) fails.push(`booking/walkin/walkin.js: 보기 줄을 ${rows.length}개밖에 읽지 못했습니다 — 형식이 바뀌었습니다`);
rows.forEach(([, value, ko, en, de]) => { count += 3; if (!ko || !en || !de || /[가-힣]/.test(en + de)) fails.push(`booking/walkin/walkin.js: 보기 '${value}' 의 글이 비었거나 섞였습니다`); });

/* 드레스: 사진이 다 있는지, 드레스 페이지가 보내는 번호를 예약 화면이 받는지 */
const dress = runInNewContext(`(${read('booking/dress/copy.js').split('export const COPY = ')[1].replace(/;\s*$/, '')})`), oneDetail = runInNewContext(read('booking/dress/dress.js').match(/const ONE_DETAIL = (\[[^\]]*\])/)[1]);
const sizeOf = (no) => LANGS.map((l) => dress[l].dresses.find(([n]) => n === no)?.[3].length);
for (const [no] of dress.ko.dresses) {
  for (const kind of ['thumb', 'main-1', 'main-2', 'detail-1', ...(oneDetail.includes(no) ? [] : ['detail-2'])]) if (!existsSync(join(ROOT, `booking/dress/photos/${no}-${kind}.jpg`))) fails.push(`드레스 ${no}: 사진 ${kind} 가 없습니다`);
  if (new Set(sizeOf(no)).size !== 1) fails.push(`드레스 ${no}: 언어마다 표의 줄 수가 다릅니다 ${sizeOf(no)}`);
}
const booking = read('booking/booking.js'), takes = booking.match(/if \((\/\^0\[1-6\]\$\/)\.test\(no\)\)/);
if (!takes || !dress.ko.dresses.every(([no]) => /^0[1-6]$/.test(no)) || (booking.match(/dressNote: \(no\) =>/g) || []).length !== 3) fails.push('예약 화면이 드레스 번호를 받는 규칙(0[1-6])이 드레스 페이지와 다릅니다');

const stats = read('booking/site-analytics.js');
if (stats !== read('select/site-analytics.js')) fails.push('예약과 셀렉의 site-analytics.js 가 다릅니다');
const strip = runInNewContext(`${stats.match(/function withoutKeys\(address\) \{[\s\S]*?\n  \}/)?.[0] || ''}; withoutKeys`, { URL });
const got = strip('https://booking.studio-mean.com/gutschein/?code=A&id=B&ref=C&token=D&utm_source=instagram');
if (got !== 'https://booking.studio-mean.com/gutschein/?utm_source=instagram') fails.push(`통계 주소에서 열쇠가 빠지지 않거나 캠페인 표시가 사라졌습니다 — ${got}`);
if (/page_(location|referrer): (?!withoutKeys\()/.test(stats)) fails.push('site-analytics.js 가 걸러지지 않은 주소를 통계로 보냅니다');

/* 링크로 받는 페이지는 미리보기 그림을 직접 적는다 — 비워 두면 셀렉 사이트의 호스팅이 번호 없이 연 첫 화면("화면을 열지 못했습니다")을 찍어 넣는다(2027-01-01) */
for (const page of ['booking/status', 'booking/prep', 'booking/widerruf', 'booking/gutschein', 'booking/walkin', 'booking/portfolio', 'booking/dress', 'booking/impressum', 'booking/datenschutz', 'select/v2', 'select/pickup', 'select/impressum', 'select/datenschutz']) {
  if (!/property="og:image"/.test(read(`${page}/index.html`))) fails.push(`${page}: 링크 미리보기 그림(og:image)이 없습니다`);
}

/* 통계를 묻는 창이 다음 단추를 숨기면, 답하지 않은 손님은 예약도 셀렉도 더 나아가지 못한다(2026-12-31~2027-01-02 에 실제로 그랬다) */
for (const sheet of ['booking/booking.css', 'shared/wall.css']) {
  const css = read(sheet);
  if (/:has\(\.studio-consent-banner\)[^{}]*\.bar\b/.test(css) || !/:has\(\.bar:not\([^{}]*\.studio-consent-banner \{ display: none/.test(css)) fails.push(`${sheet}: 통계 창이 떠 있는 동안 아래 다음 단추가 숨거나 가려집니다`);
}

/* 촬영이나 구성을 바꿔도 적은 이름과 연락처는 남고, 동의는 새로 받는다 */
const js = read('booking/booking.js'), keep = js.match(/const KEPT_FIELDS = [\s\S]*?\nfunction clearChoices\(\) \{[\s\S]*?\n\}/)?.[0] || 'function clearChoices() {}';
const box = (value, checked) => ({ type: checked === undefined ? 'text' : 'checkbox', value, checked }), elements = { name: box('김하늘'), phone: box('+49 176'), email: box('a@b.de'), memo: box('메모'), heardFrom: box('insta'), businessInvoiceNeeded: box('on', true), gdprConsent: box('on', true), babyName: box('하늘') };
runInNewContext(`${keep}; clearChoices()`, { getPhoneCountrySelect: () => null, els: { form: { elements, reset() { Object.values(elements).forEach((f) => { if (f.type === 'checkbox') f.checked = false; else f.value = ''; }); } } } });
const left = Object.entries(elements).filter(([, f]) => (f.type === 'checkbox' ? f.checked : f.value)).map(([k]) => k).join();
if (left !== 'name,phone,email,memo,heardFrom,businessInvoiceNeeded' || (js.match(/\n  clearChoices\(\);/g) || []).length !== 2) fails.push(`촬영이나 구성을 바꿀 때 남는 칸이 다릅니다 — ${left}`);

if (fails.length) { console.error('✗ 손님 화면 검사 실패\n' + fails.map((f) => '  - ' + f).join('\n')); process.exit(1); }
console.log(`✓ 손님 화면 — 문구 ${count}칸(한·영·독 모두 있음) · 통계 주소에 상품권 코드·세션 번호 없음`);
