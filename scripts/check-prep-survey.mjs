#!/usr/bin/env node
/**
 * check-prep-survey.mjs — 촬영 준비 설문(/prep) 문항 검사기. 문항은 frontend/booking/prep/questions.js 한 곳에만 있다.
 *
 * 왜 필요한가: 2026-08-26 에 웨딩 목록 맨 앞에 문항 하나를 끼워 넣자, 자리 번호로 골라 만들던 야외 목록이 밀려 야외 고객에게
 *   '청첩장·드레스·부케'를 넉 달 동안 물었다. 보기에서 낱말 하나가 빠지거나 한 언어만 비어도 화면은 조용히 이상해진다.
 *   ① 문항의 모양과 세 언어 ② 꼭 답할 질문(느낌 말 16개 중 3개까지) ③ 야외에 웨딩 질문이 섞이지 않는지 ④ 고르기와 요약의 규칙.
 *
 * 사용법:  node scripts/check-prep-survey.mjs       (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (path) => import('data:text/javascript,' + encodeURIComponent(readFileSync(join(ROOT, 'frontend', 'booking', path), 'utf8')));
const fails = [], ok = (cond, msg) => { if (!cond) fails.push(msg); };
const HANGUL = /[가-힣]/, GROUPS = ['prof', 'stud', 'wed', 'snap'], LANGS = ['ko', 'en', 'de'];
const { Q, questionsFor, picked, summaryOf } = await load('prep/questions.js');

ok(JSON.stringify(Object.keys(Q).sort()) === JSON.stringify([...GROUPS].sort()), `촬영 종류가 다릅니다 — ${Object.keys(Q)}`);
ok(questionsFor({ itemGroup: 'pass' }).length === 0, '여권에는 설문이 없어야 합니다');
const three = (o, where) => LANGS.forEach((l) => ok(o && o[l] && (l === 'ko' || !HANGUL.test(o[l])), `${where}: ${l} 문구가 없거나 한글이 섞였습니다 — ${o && o[l]}`));
const counts = [];
for (const g of GROUPS) {
  const all = questionsFor({ itemGroup: g, people: 4, memo: '', optionKeys: ['dog'] }), home = questionsFor({ itemGroup: g, people: 4, memo: '[홈스냅]', optionKeys: ['dog'] });
  const ids = all.map((q) => q.id), list = [...new Set([...all, ...home])];
  counts.push(`${g} ${questionsFor({ itemGroup: g, people: 2, memo: '', optionKeys: [] }).length}`);
  ok(new Set(ids).size === ids.length, `${g}: 문항 이름이 겹칩니다 — ${ids}`);
  for (const q of list) {
    const at = `${g} ${q.id}`;
    ok(q.s && HANGUL.test(q.s), `${at}: 요약에 쓸 짧은 이름이 없습니다`); three(q.t, `${at} 질문`); if (q.hint) three(q.hint, `${at} 설명`); if (q.free) three(q.free, `${at} 직접 적는 칸`);
    ok(Array.isArray(q.c) && (q.c.length > 1 || (q.free && q.free.open === true)), `${at}: 보기가 없습니다`);
    ok(new Set(q.c.map((c) => c[0])).size === q.c.length, `${at}: 보기의 저장 이름이 겹칩니다`);
    for (const c of q.c) ok(/^[A-Za-z0-9]+$/.test(c[0]) && c[1] && c[2] && c[3] && !HANGUL.test(c[2] + c[3]), `${at}: 보기 '${c[0]}' 의 세 언어가 갖춰지지 않았습니다`);
    if (q.free && typeof q.free.open === 'string') ok(q.c.some((c) => c[0] === q.free.open), `${at}: 적는 칸을 여는 보기 '${q.free.open}' 가 없습니다`);
  }
  const first = all[0];
  ok(first && first.id === 'feel' && first.need && first.max === 3 && first.c.length === 16, `${g}: 느낌 말 16개(3개까지)가 꼭 답할 첫 질문이 아닙니다`);
  ok(all.filter((q) => q.need).map((q) => q.id).join() === (g === 'prof' || g === 'stud' ? 'feel,background' : 'feel'), `${g}: 꼭 답할 질문이 달라졌습니다 — ${all.filter((q) => q.need).map((q) => q.id)}`);
  ok(ids.slice(-2).join() === 'printplan,deadline' && ids.includes('occasion'), `${g}: 계기·인화·기한이 빠졌습니다`);
  ok(!/slim|날씬|통통/.test(JSON.stringify(list)), `${g}: 체형 보기가 다시 들어왔습니다(사장님 2026-12-30 에 뺐다)`);
}
const snap = questionsFor({ itemGroup: 'snap', people: 2, memo: '', optionKeys: [] }), wed = questionsFor({ itemGroup: 'wed', people: 2, memo: '', optionKeys: [] });
ok(!/하객|청첩장|드레스|부케/.test(JSON.stringify(snap)), '야외 설문에 웨딩 전용 말이 있습니다');
ok(wed.some((q) => q.id === 'usage') && wed.some((q) => q.id === 'moments') && !snap.some((q) => ['usage', 'moments'].includes(q.id)), '웨딩 전용 문항은 웨딩에만 있어야 합니다');
const where = (memo) => questionsFor({ itemGroup: 'snap', people: 2, memo, optionKeys: [] }).map((q) => q.id);
ok(where('').includes('scenes') && !where('').includes('homeScenes') && where('[홈스냅] 안녕').includes('homeScenes') && !where('[홈스냅] 안녕').includes('scenes'), '야외와 홈스냅의 장면 질문이 갈리지 않습니다');

const max = { c: [], max: 3 }, one = { c: [], one: true }, any = { c: [] };
ok(picked(max, ['a', 'b', 'c'], 'd').join() === 'b,c,d' && picked(max, ['a', 'b'], 'a').join() === 'b', '세 개까지: 넘치면 가장 먼저 고른 것이 빠지고, 다시 누르면 취소된다');
ok(picked(one, ['a'], 'b').join() === 'b' && picked(any, ['a', 'b'], 'none').join() === 'none' && picked(any, ['none'], 'a').join() === 'a', "하나만 고르는 문항과 '없습니다'는 다른 답과 같이 남지 않는다");
const long = summaryOf(wed, Object.fromEntries(wed.map((q) => [q.id, q.c.slice(0, q.one ? 1 : q.max || 9).map((c) => c[0])])), Object.fromEntries(wed.map((q) => [q.id, '가'.repeat(300)])), '휠체어를 씁니다 ' + '나'.repeat(400));
ok(long.startsWith('메모 휠체어를 씁니다') && long.indexOf(' / ') < 210, '손님이 직접 쓴 메모가 요약 맨 앞에 200자까지 있어야 한다(서버가 900자에서 자른다)');
ok(summaryOf(snap, { feel: [snap[0].c[0][0]] }, { scenes: '강가' }, '') === `느낌 ${snap[0].c[0][1].split(' — ')[0]} / ${snap.find((q) => q.id === 'scenes').s} 강가`, `보기를 고르지 않고 적기만 한 답도 요약에 나온다 — ${summaryOf(snap, { feel: [snap[0].c[0][0]] }, { scenes: '강가' }, '')}`);

if (fails.length) { console.error(`✗ 준비 설문 검사 실패 ${fails.length}건\n${fails.map((f) => `  - ${f}`).join('\n')}`); process.exit(1); }
console.log(`✓ 준비 설문 문항: ${counts.join(' · ')} — 세 언어, 꼭 답할 질문, 야외와 웨딩의 구분, 요약`);
