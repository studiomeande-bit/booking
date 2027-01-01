#!/usr/bin/env node
/**
 * check-customer-pages.mjs — 예약·셀렉 바깥의 손님 화면(예약 확인 · 준비 설문 · 계약 철회 · 방문 접수 · 협업 신청 · 수령 시간)과 공통 오류 문장 검사기
 *
 * 왜 필요한가(2026-12-31): 독일어·영어 화면에 한국어 오류가 나오거나 문장이 아예 없는 곳이 여럿 있었고, 통계 도구에는
 *   상품권 코드·셀렉 세션 번호가 든 주소가 그대로 넘어갈 수 있었다. 문구는 파일마다 따로 있어 한 언어만 빠져도 조용히 지나간다.
 *   ① 모든 문구가 한·영·독에 다 있고 영·독 문구에 한글이 섞이지 않았는지 ② 통계로 나가는 주소에서 열쇠가 빠지는지 본다.
 *
 * 사용법:  node scripts/check-customer-pages.mjs       (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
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
  ['booking/widerruf/widerruf.js', '  var T = {'], ['booking/walkin/walkin.js', 'const COPY = {'], ['booking/portfolio/portfolio.js', 'const COPY = {'], ['select/pickup/pickup.js', 'const T = {'], ['shared/api-core.js', 'const ERROR_TEXT = {']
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

const stats = read('booking/site-analytics.js');
if (stats !== read('select/site-analytics.js')) fails.push('예약과 셀렉의 site-analytics.js 가 다릅니다');
const strip = runInNewContext(`${stats.match(/function withoutKeys\(address\) \{[\s\S]*?\n  \}/)?.[0] || ''}; withoutKeys`, { URL });
const got = strip('https://booking.studio-mean.com/gutschein/?code=A&id=B&ref=C&token=D&utm_source=instagram');
if (got !== 'https://booking.studio-mean.com/gutschein/?utm_source=instagram') fails.push(`통계 주소에서 열쇠가 빠지지 않거나 캠페인 표시가 사라졌습니다 — ${got}`);
if (/page_(location|referrer): (?!withoutKeys\()/.test(stats)) fails.push('site-analytics.js 가 걸러지지 않은 주소를 통계로 보냅니다');

/* 링크로 받는 페이지는 미리보기 그림을 직접 적는다 — 비워 두면 셀렉 사이트의 호스팅이 번호 없이 연 첫 화면("화면을 열지 못했습니다")을 찍어 넣는다(2027-01-01) */
for (const page of ['booking/status', 'booking/prep', 'booking/widerruf', 'booking/gutschein', 'select/v2', 'select/pickup']) {
  if (!/property="og:image"/.test(read(`${page}/index.html`))) fails.push(`${page}: 링크 미리보기 그림(og:image)이 없습니다`);
}

if (fails.length) { console.error('✗ 손님 화면 검사 실패\n' + fails.map((f) => '  - ' + f).join('\n')); process.exit(1); }
console.log(`✓ 손님 화면 — 문구 ${count}칸(한·영·독 모두 있음) · 통계 주소에 상품권 코드·세션 번호 없음`);
