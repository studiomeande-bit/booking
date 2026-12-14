#!/usr/bin/env node
/* check-threads-queue.mjs — 이벤트 글 Threads 대기열(threads-queue.mjs): 시각·재시도·포기·중복·한도 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runQueue, MAX_ATTEMPTS } from './threads-queue.mjs';
const dir = mkdtempSync(join(tmpdir(), 'tq-'));
const now = Date.parse('2026-12-16T10:05:00+01:00');
const put = (id, post, imgs = ['01.jpg', '02.jpg']) => { mkdirSync(join(dir, id)); writeFileSync(join(dir, id, 'post.json'), JSON.stringify(post)); imgs.forEach((f) => writeFileSync(join(dir, id, f), 'x')); };
const read = (id) => JSON.parse(readFileSync(join(dir, id, 'post.json'), 'utf8'));
put('a-due', { at: '2026-12-16T10:00:00+01:00', text: '미니세션 안내' });
put('b-future', { at: '2026-12-17T10:00:00+01:00', text: '내일 글' });
put('c-flaky', { at: '2026-12-16T09:00:00+01:00', text: '실패하는 글' });
put('d-dup', { at: '2026-12-16T08:00:00+01:00', text: '이미 올린 글' });
put('e-long', { at: '2026-12-16T08:00:00+01:00', text: 'ㄱ'.repeat(501) });
put('f-expired', { at: '2026-12-15T08:00:00+01:00', until: '2026-12-16T09:00:00+01:00', text: '기한 지난 글' });
put('g-last', { at: '2026-12-16T07:00:00+01:00', text: '마지막 시도', attempts: MAX_ATTEMPTS - 1 });
put('h-noimg', { at: '2026-12-16T07:00:00+01:00', text: '사진 없음' }, []);
const published = [];
const client = {
  findRecentDuplicate: async (text) => (text === '이미 올린 글' ? { id: 'T0', permalink: 'p0' } : null),
  publish: async ({ text, images }) => { if (text !== '미니세션 안내') throw new Error('Threads API POST 실패 (HTTP 500, code 1)'); published.push({ text, images }); return { id: 'T1', permalink: 'p1' }; },
};
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const r = await runQueue({ dir, now, client, checkImages: async () => [], rawBase: 'https://raw.example/q' });
ok(published.length === 1 && published[0].images.join() === 'https://raw.example/q/a-due/01.jpg,https://raw.example/q/a-due/02.jpg', '때 된 글 게시 — 사진 이름순 raw URL', published);
ok(read('a-due').postedAt && read('a-due').permalink === 'p1', '게시 기록', read('a-due'));
ok(!read('b-future').postedAt && !read('b-future').attempts, '아직 때 안 된 글은 그대로');
ok(read('c-flaky').attempts === 1 && read('c-flaky').lastError.includes('500') && !read('c-flaky').failedAt, '실패 → attempts 1, 다음 시간 재시도', read('c-flaky'));
ok(read('d-dup').postedAt && read('d-dup').threadId === 'T0', '최근 같은 글 있으면 기록만', read('d-dup'));
ok(read('e-long').failedAt && read('e-long').lastError.includes('500자'), '500자 초과 → 바로 포기', read('e-long'));
ok(read('f-expired').expiredAt && !read('f-expired').postedAt, '기한(until) 지나면 안 올림');
ok(read('g-last').failedAt && read('g-last').attempts === MAX_ATTEMPTS, `${MAX_ATTEMPTS}번째 실패 → 포기`, read('g-last'));
ok(read('h-noimg').failedAt, '사진 없으면 포기');
ok(r.failed === true, '포기한 글이 있으면 실패로 끝낸다(알림)');
// 두 번째 실행: 이미 처리한 글은 건드리지 않고, flaky 만 재시도
published.length = 0;
await runQueue({ dir, now: now + 3600e3, client, checkImages: async () => [], rawBase: 'x' });
ok(published.length === 0 && read('c-flaky').attempts === 2, '재실행 — 올린 글 다시 안 올림, 실패 글만 재시도', read('c-flaky'));
// 사진이 아직 안 보이면 재시도로 미룬다
put('i-propagating', { at: '2026-12-16T10:00:00+01:00', text: '푸시 직후' });
await runQueue({ dir, now, client, checkImages: async (u) => [u[0] + ' (HTTP 404)'], rawBase: 'x' });
ok(read('i-propagating').attempts === 1 && !read('i-propagating').failedAt, '사진 404 → 재시도', read('i-propagating'));
console.log(fail ? `FAIL ${fail}` : 'PASS check-threads-queue');
process.exit(fail ? 1 : 0);
