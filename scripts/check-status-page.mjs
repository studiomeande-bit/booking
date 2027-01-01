#!/usr/bin/env node
/**
 * check-status-page.mjs — 예약 확인 페이지(/status/)가 '지금 할 일'과 진행 순서를 바로 고르는지 본다.
 *
 * 왜 필요한가(2027-01-01): 이 페이지는 예약 상태, 계약금, 준비 설문, 셀렉 단계를 모아 한 문장과 단추 하나로 말한다.
 *   순서가 하나만 어긋나도 손님은 이미 한 일을 다시 하라는 말을 듣는다. 판단은 frontend/booking/status/steps.js, 문구는 text.js.
 *
 * 사용법:  node scripts/check-status-page.mjs       (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (name) => import('data:text/javascript,' + encodeURIComponent(readFileSync(join(ROOT, 'frontend', 'booking', 'status', name), 'utf8')));
const { stateOf, rowsOf } = await load('steps.js'), { T } = await load('text.js');
const fails = []; let n = 0;
const TODAY = '2027-01-10', LATER = '2027-01-20', PAST = '2027-01-02';
const before = { status: '확정됨', itemGroup: 'stud', date: LATER, total: 240, deposit: 50, depositPaid: true, depositDue: null, prep: { url: 'u', done: true }, est: { originalBy: '2027-01-27' } };
const after = { ...before, status: '촬영완료', date: PAST, prep: null }, sel = (o) => ({ selectProgress: { status: '발송', submittedAt: '', deadline: '2027-04-01', ...o } });
const sent = { submittedAt: '2027-01-03 20:00', status: '작업대기' }, done = { ...sent, retouchSentAt: '2027-01-08 18:00', status: '보정본발송' };
/* [이름, 응답, 지금 할 일, 진행 순서(끝난 줄에는 +, 지금 줄에는 *)] */
const CASES = [
  ['확인 중', { ...before, status: '대기중' }, 'checking', '*shoot all pick fin'],
  ['계약금이 남았다', { ...before, depositPaid: false, depositDue: { by: '2027-01-15', held: '' } }, 'deposit', '*shoot all pick fin'],
  ['계약금을 미뤄 둔 기간', { ...before, depositPaid: false, depositDue: { by: '', held: '2027-01-12' } }, 'held', '*shoot all pick fin'],
  ['옛 서버의 응답(기한 칸 없음)', { ...before, depositPaid: false, depositDue: undefined }, 'deposit', '*shoot all pick fin'],
  ['옛 서버, €100 이하는 계약금이 없다', { ...before, total: 95, deposit: 30, depositPaid: false, depositDue: undefined, prep: undefined }, 'ready', '*shoot all pick fin'],
  ['설문을 아직 안 썼다', { ...before, prep: { url: 'u', done: false } }, 'prep', '*shoot all pick fin'],
  ['준비가 끝났다', before, 'ready', '*shoot all pick fin'],
  ['오늘 촬영', { ...before, date: TODAY }, 'today', '*shoot all pick fin'],
  ['오늘이어도 계약금이 먼저다', { ...before, date: TODAY, depositPaid: false, depositDue: { by: '2027-01-15', held: '' } }, 'deposit', '*shoot all pick fin'],
  ['일정 변경 신청', { ...before, status: '변경대기' }, 'moving', '*shoot all pick fin'],
  ['미룬 촬영', { ...before, status: '촬영연기' }, 'postponed', ''],
  ['취소', { ...before, status: '취소됨' }, 'cancelled', ''],
  ['자동취소', { ...before, status: '자동취소' }, 'lapsed', ''],
  ['여권은 그 자리에서 받는다', { ...after, itemGroup: 'pass', est: null }, 'sameday', ''],
  ['컬러 프로필도 그 자리에서', { ...after, itemGroup: 'prof', productId: 'cp' }, 'sameday', ''],
  ['기업 행사', { ...after, itemGroup: 'biz', est: null }, 'agreed', ''],
  ['찍었고 원본을 기다린다', after, 'sorting', '+shoot *all pick fin'],
  ['날짜가 지났는데 상태가 그대로', { ...after, status: '확정됨' }, 'sorting', '+shoot *all pick fin'],
  ['영상만 예약', { ...after, itemGroup: 'snap', est: { videoBy: '2027-01-23' } }, 'video', '+shoot *video'],
  ['사진과 영상, 릴스, 미리보기', { ...before, itemGroup: 'snap', est: { originalBy: '2027-01-27', previewOn: '2027-01-20', videoBy: '2027-02-10', reelBy: '2027-02-10' } }, 'ready', '*shoot pre all pick fin video reel'],
  ['고를 차례', { ...after, ...sel({}) }, 'choose', '+shoot +all *pick fin'],
  ['고르는 기한이 지났다', { ...after, ...sel({ deadline: '2027-01-05' }) }, 'late', '+shoot +all *pick fin'],
  ['보정하고 있다', { ...after, ...sel({ ...sent, deliveryMethod: 'pickup' }) }, 'retouching', '+shoot +all +pick *fin hand'],
  ['다시 고치고 있다', { ...after, ...sel({ ...done, status: '재수정요청', revisionRequested: true }) }, 'revising', '+shoot +all +pick *fin'],
  ['보정본이 왔다', { ...after, ...sel({ ...done, deliveryMethod: 'pickup' }) }, 'finished', '+shoot +all +pick +fin *hand'],
  ['인화하고 있다', { ...after, ...sel({ ...done, status: '보정본확인완료', deliveryMethod: 'pickup' }) }, 'printing', '+shoot +all +pick +fin *hand'],
  ['인화만 골랐다(보정 없음)', { ...after, ...sel({ ...sent, status: '출력', deliveryMethod: 'mail' }) }, 'printing', '+shoot +all +pick *hand'],
  ['찾으러 올 시간을 고른다', { ...after, ...sel({ ...done, status: '출력', deliveryMethod: 'pickup', printDoneAt: '2027-01-09 12:00' }) }, 'pickup', '+shoot +all +pick +fin *hand'],
  ['찾으러 올 시간을 잡았다', { ...after, ...sel({ ...done, status: '출력', deliveryMethod: 'pickup', printDoneAt: '2027-01-09 12:00', pickupAt: '2027-01-12 16:00' }) }, 'booked', '+shoot +all +pick +fin *hand'],
  ['잡은 시간이 지났다', { ...after, ...sel({ ...done, status: '출력', deliveryMethod: 'pickup', printDoneAt: '2027-01-05 12:00', pickupAt: '2027-01-08 16:00' }) }, 'pickup', '+shoot +all +pick +fin *hand'],
  ['우편으로 보냈다', { ...after, ...sel({ ...done, status: '우편발송', deliveryMethod: 'mail', mailed: true }) }, 'mailed', '+shoot +all +pick +fin +hand'],
  ['받아 갔다', { ...after, ...sel({ ...done, deliveryMethod: 'pickup', handoverAt: '2027-01-09 17:00' }) }, 'done', '+shoot +all +pick +fin +hand'],
  ['모두 끝났다', { ...after, status: '작업완료', ...sel({ ...done, status: '최종작업완료' }) }, 'done', '+shoot +all +pick +fin']
];
const seen = new Set();
for (const [name, d, state, rows] of CASES) {
  n += 1; const s = stateOf(d, TODAY), r = rowsOf(d, s, TODAY).map((x) => (x.done ? '+' : x.now ? '*' : '') + x.key).join(' '); seen.add(s);
  if (s !== state) fails.push(`${name}: '${state}' 이어야 하는데 '${s}'`); else if (r !== rows) fails.push(`${name}: 진행 순서가 '${rows}' 이어야 하는데 '${r}'`);
}
/* 세 언어의 칸이 같고, 모든 단계에 문구가 있다 */
const leaves = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? leaves(v, `${at}${k}.`) : [`${at}${k}`]));
for (const l of ['de', 'en']) { const a = new Set(leaves(T.ko)), b = new Set(leaves(T[l])); for (const k of [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)))) fails.push(`문구 '${k}' 가 한국어와 ${l} 가운데 한쪽에만 있습니다`); }
for (const s of Object.keys(T.ko.now || {})) if (!seen.has(s)) fails.push(`단계 '${s}' 를 시험하지 않습니다`);
for (const s of seen) if (!T.ko.now || !T.ko.now[s]) fails.push(`단계 '${s}' 의 문구가 없습니다`);

if (fails.length) { console.error(`✗ 예약 확인 페이지 검사 실패 ${fails.length}건\n${fails.map((f) => `  - ${f}`).join('\n')}`); process.exit(1); }
console.log(`✓ 예약 확인 페이지 — 경우 ${n}가지의 '지금 할 일'과 진행 순서, 단계 ${seen.size}개의 문구가 세 언어로 있음`);
