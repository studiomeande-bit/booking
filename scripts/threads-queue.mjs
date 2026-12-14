#!/usr/bin/env node
/**
 * threads-queue.mjs — 이벤트·공지 글을 정해진 시각에 Threads 에 올리고, 실패하면 다음 시간에 다시 올린다 (사장님 2026-12-14).
 * 포트폴리오 세션 자동 글(threads-post.mjs)과 별개 — 이건 사람이 정한 문구·사진을 그대로 올린다.
 *
 * 대기열: threads-queue/<id>/post.json + 같은 폴더의 사진(jpg/png, 1~20장, 이름순)
 *   { "at": "2026-12-16T10:00:00+01:00", "text": "…(500자 이내)", "until": "2026-12-19T09:00:00+01:00"(선택) }
 *   게시 결과·재시도 기록은 post.json 에 다시 쓴다(postedAt·permalink / attempts·lastError / failedAt).
 * 사진 URL = GitHub raw (이 저장소는 public). .github/workflows/threads-queue.yml 이 매시간 돌린다.
 *
 *   node scripts/threads-queue.mjs             # 때가 된 글 게시 (THREADS_ACCESS_TOKEN 필요)
 *   node scripts/threads-queue.mjs --dry-run   # 무엇을 올릴지만
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { threadsClient, unreachableImages } from './lib/threads-core.mjs';

export const MAX_ATTEMPTS = 12;          // 매시간 → 반나절 동안 재시도
export const MAX_CHARS = 500;            // Threads 글자 수 한도
const RAW_BASE = 'https://raw.githubusercontent.com/studiomeande-bit/booking/main/threads-queue';

export function listEntries(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'post.json')))
    .map((d) => {
      const folder = join(dir, d.name);
      const post = JSON.parse(readFileSync(join(folder, 'post.json'), 'utf8'));
      const images = readdirSync(folder).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
      return { id: d.name, folder, post, images };
    }).sort((a, b) => Date.parse(a.post.at) - Date.parse(b.post.at));
}

/** 때가 된 글을 하나씩 처리한다. 반환: 사람이 읽을 줄 목록 + 실패로 끝낼지 */
export async function runQueue({ dir, now = Date.now(), client, dryRun = false, checkImages = unreachableImages, rawBase = RAW_BASE }) {
  const lines = []; let failed = false;
  for (const e of listEntries(dir)) {
    const p = e.post;
    if (p.postedAt || p.failedAt || p.expiredAt) continue;
    const at = Date.parse(p.at);
    if (!(at <= now)) continue;
    const save = () => { if (!dryRun) writeFileSync(join(e.folder, 'post.json'), JSON.stringify(p, null, 2) + '\n'); };
    const stamp = new Date(now).toISOString();
    const giveUp = (why) => { p.failedAt = stamp; p.lastError = why; save(); failed = true; lines.push(`❌ ${e.id}: ${why}`); };
    if (p.until && now > Date.parse(p.until)) { p.expiredAt = stamp; save(); lines.push(`⌛ ${e.id}: 게시 기한(${p.until})이 지나 올리지 않았습니다.`); continue; }
    const text = String(p.text || '').trim();
    if (!text) { giveUp('text 가 비었습니다.'); continue; }
    if ([...text].length > MAX_CHARS) { giveUp(`글이 ${[...text].length}자 — Threads 한도 ${MAX_CHARS}자를 넘습니다.`); continue; }
    if (!e.images.length || e.images.length > 20) { giveUp(`사진이 ${e.images.length}장 — 1~20장이어야 합니다.`); continue; }
    const urls = e.images.map((f) => `${rawBase}/${encodeURIComponent(e.id)}/${encodeURIComponent(f)}`);
    if (dryRun) { lines.push(`🧪 ${e.id} — 사진 ${urls.length}장, ${[...text].length}자\n${urls.map((u) => `- ${u}`).join('\n')}\n\`\`\`\n${text}\n\`\`\``); continue; }
    try {
      const bad = await checkImages(urls);
      if (bad.length) throw new Error(`사진을 아직 못 가져옵니다(푸시 직후일 수 있음): ${bad[0]}`);
      const dup = await client.findRecentDuplicate(text, now, 72);
      const r = dup ? { id: dup.id, permalink: dup.permalink } : await client.publish({ text, images: urls });
      Object.assign(p, { postedAt: stamp, threadId: r.id, permalink: r.permalink || '', attempts: (p.attempts || 0) + 1 });
      delete p.lastError;
      save();
      lines.push(`${dup ? '♻️ 이미 올라가 있던 글 — 기록만' : '✅ 게시'} ${e.id} ${r.permalink || r.id}`);
    } catch (err) {
      p.attempts = (p.attempts || 0) + 1; p.lastAttemptAt = stamp; p.lastError = String(err.message || err).slice(0, 300);
      if (p.attempts >= MAX_ATTEMPTS) { giveUp(`${MAX_ATTEMPTS}번 시도 모두 실패 — 마지막 오류: ${p.lastError}`); continue; }
      save();
      lines.push(`⏳ ${e.id}: ${p.attempts}/${MAX_ATTEMPTS}번째 실패 — 다음 시간에 다시. (${p.lastError})`);
    }
  }
  return { lines, failed };
}

async function main() {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'threads-queue');
  const dryRun = process.argv.includes('--dry-run');
  const due = listEntries(dir).filter((e) => !e.post.postedAt && !e.post.failedAt && !e.post.expiredAt && Date.parse(e.post.at) <= Date.now());
  if (!due.length) { console.log('때가 된 글 없음'); return; }
  if (!dryRun && !process.env.THREADS_ACCESS_TOKEN) throw new Error('THREADS_ACCESS_TOKEN 시크릿이 없습니다 (docs/threads-autopost.md).');
  const client = dryRun ? null : threadsClient({ token: process.env.THREADS_ACCESS_TOKEN, userId: process.env.THREADS_USER_ID || '' });
  const { lines, failed } = await runQueue({ dir, client, dryRun });
  const md = lines.join('\n\n');
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  if (failed) process.exitCode = 1;          // 포기한 글이 있으면 Actions 실패 → GitHub 알림 메일
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
}
