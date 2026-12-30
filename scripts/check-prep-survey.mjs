#!/usr/bin/env node
/**
 * check-prep-survey.mjs — 촬영 준비 설문(/prep) 문항 목록 검사기
 *
 * 왜 필요한가: 야외(snap) 목록은 웨딩 목록에서 골라 만든다. 2026-08-26 에 웨딩 목록 맨 앞에 문항 하나를
 *   끼워 넣자, 자리 번호로 고르던 야외 목록이 한 칸씩 밀려 야외 고객에게 '청첩장·드레스·부케'를 넉 달 동안
 *   물었다(2026-12-29 수리 — 이제 id 로 고른다). id 를 바꾸거나 지우면 목록에 빈 칸이 생겨 야외 설문 페이지가
 *   통째로 멈추므로, 그 경우도 여기서 잡는다.
 *
 * 사용법:  node scripts/check-prep-survey.mjs       (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'frontend', 'booking', 'prep', 'prep.js'), 'utf8');
// 문항 정의 구간 = 'var Q = {' 부터 다음 선언 'var T = {' 앞까지. 저장소의 자기 파일만 읽어 빈 컨텍스트에서 실행한다.
const from = src.indexOf('  var Q = {');
const to = src.indexOf('\n  var T = {');
let Q;
try {
  if (from < 0 || to < from) throw new Error("'var Q = {' … 'var T = {' 구간이 없습니다");
  Q = runInNewContext(`${src.slice(from, to)}\n;Q`, {});
} catch (error) {
  console.error(`✗ prep.js 의 문항 정의를 읽지 못했습니다 — ${error.message}`);
  process.exit(1);
}

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
const arr = (list) => (Array.isArray(list) ? list : []);   // 목록이 통째로 없어도 아래 검사가 제 문구로 실패하게
const ids = (list) => arr(list).map((q) => q && q.id);
const options = (list, id) => (arr(list).find((q) => q && q.id === id)?.c || []).map((o) => o[0]);
const text = (v) => (typeof v === 'function' ? String(v) : JSON.stringify(v));   // JSON 은 함수(when)를 버린다
const same = (a, b) => text(a) === text(b);

for (const [group, list] of Object.entries(Q)) {
  ok(Array.isArray(list) && list.every((q) => q && q.id && q.t && Array.isArray(q.c)), `${group}: 빈 칸이나 모양이 틀린 문항이 있습니다 — ${JSON.stringify(ids(list))}`);
  ok(new Set(ids(list)).size === arr(list).length, `${group}: 문항 id 가 겹칩니다 — ${JSON.stringify(ids(list))}`);
}
ok(ids(Q.snap).join() === 'mood,colorTone,posed,concerns', `야외(snap) 문항이 무드·색감·연출 비율·신경 쓰이는 부분이 아닙니다 — ${JSON.stringify(ids(Q.snap))}`);
ok(!options(Q.snap, 'concerns').includes('guests'), '야외(snap) 설문에 웨딩 전용 보기(하객)가 있습니다.');
// 야외 문항은 웨딩 문항 그대로다 — 달라도 되는 것은 '신경 쓰이는 부분'에서 뺀 하객 보기 하나뿐(복수 선택·선택 문항 표시가 빠지거나 보기가 비면 여기서 잡힌다)
for (const q of arr(Q.snap).filter(Boolean)) {
  const orig = arr(Q.wed).find((w) => w && w.id === q.id) || {};
  const wantC = arr(orig.c).filter((o) => q.id !== 'concerns' || o[0] !== 'guests');
  ok(wantC.length > 0 && Object.keys({ ...orig, ...q }).every((k) => same(q[k], k === 'c' ? wantC : orig[k])), `야외(snap) '${q.id}' 문항이 웨딩 문항과 다릅니다 — 하객 보기 말고는 같아야 합니다.`);
}
ok(options(Q.wed, 'concerns').includes('guests'), '웨딩 설문에서 하객 보기가 빠졌습니다 — 야외용으로 걸러낼 때 웨딩 목록까지 바뀌었습니다.');
for (const id of ['usage', 'moments']) ok(ids(Q.wed).includes(id) && !ids(Q.snap).includes(id), `웨딩 전용 문항 '${id}' 는 웨딩에만 있어야 합니다.`);

if (fails.length) { console.error(`✗ 준비 설문 문항 검사 실패 ${fails.length}건`); fails.forEach((f) => console.error(`  - ${f}`)); process.exit(1); }
console.log(`✓ 준비 설문 문항: ${Object.entries(Q).map(([g, l]) => `${g} ${l.length}`).join(' · ')} — 야외 = ${ids(Q.snap).join(' · ')}`);
