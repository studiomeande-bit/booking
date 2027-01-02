#!/usr/bin/env node
/**
 * 프랑크푸르트 시내 행사 표(Code.gs FFM_BLOCKERS_): 표가 성한지 보고, Code.gs 안의 자체 시험(runLocationBlockerTests_)을 그대로 돌린다.
 *   node scripts/check-ffm-blockers.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'appscript', 'Code.gs'), 'utf8');
const cut = (head, tail = '\n}\n') => { const i = SRC.indexOf(`\n${head}`); assert(i >= 0, `못 찾음: ${head}`); return SRC.slice(i + 1, SRC.indexOf(tail, i) + tail.length); };
const HEADERS = ['예약일시', '상태', '촬영종류', '상품', '고객명', 'shooting_location'];
const box = vm.createContext({
  CONFIG: { TIMEZONE: 'Europe/Berlin', BOOKING_HEADERS: HEADERS, OUTDOOR_TITLE_KEYWORDS: ['야외', '스냅', '마이리얼트립'] },
  BOOKING_COL: Object.fromEntries(HEADERS.map((h, i) => [h, i])),
  Utilities: { formatDate: (d, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(d) },
  parseDateSafe_: (v) => ({ str: String(v) }), travelKmLookup_: () => null, Logger: { log() {} },
});
vm.runInContext([cut('const FFM_BLOCKER_COVERED_UNTIL_', ';\n'), cut('const FFM_BLOCKERS_=', '\n];\n'), cut('function _ffmAddDays_('), cut('function _scanLocationBlockerConflicts_('), cut('function runLocationBlockerTests_('),
  'this.T = FFM_BLOCKERS_; this.until = FFM_BLOCKER_COVERED_UNTIL_; this.run = runLocationBlockerTests_;'].join('\n'), box);

const day = (s) => { assert.equal(new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10), s, `없는 날짜: ${s}`); return s; };
box.T.forEach((b, i) => {
  assert(day(b.from) <= day(b.to), `${b.name}: 끝나는 날이 앞섭니다`);
  assert(!i || box.T[i - 1].from <= b.from, `${b.name}: 날짜 순서가 아닙니다`);
  assert(['high', 'mid'].includes(b.level) && b.name && b.area, `${b.name}: 빈 칸`);
});
assert(box.T.at(-1).to === day(box.until), '표의 끝과 COVERED_UNTIL 이 다릅니다');
const r = box.run();
assert.equal(r.failed, 0, r.results.filter((x) => x.startsWith('❌')).join('\n'));
console.log(`✅ 시내 행사 표: ${box.T.length}건, ${box.until} 까지, 자체 시험 ${r.passed}개 통과`);
