#!/usr/bin/env node
/**
 * refresh-threads-token.mjs — Threads 장기 토큰(60일)을 만료 전에 자동 갱신하고 세 곳에 똑같이 넣는다 (사장님 2026-12-14).
 *   ① 로컬 ~/Desktop/Studio_mean/automation/.env  ② GitHub 시크릿 THREADS_ACCESS_TOKEN(gh, 표준입력)
 *   ③ ERP 스크립트 속성(threads-set-secrets — 인스타 게시 직후 Threads 미러용)
 * 토큰 값은 화면·로그·명령줄 인자 어디에도 남기지 않는다. 결과(날짜·성공 여부)만 automation/.threads-token-state.json.
 * launchd com.studiomean.threads-token-refresh 가 매달 1일·15일 10:41 에 돌린다. 실패하면 맥 알림.
 *
 *   node scripts/refresh-threads-token.mjs           # 갱신
 *   node scripts/refresh-threads-token.mjs --check   # 마지막 갱신·남은 날만
 *   (10일 안에 갱신했으면 건너뛴다. --force 로 강제 — 단 Threads 는 24시간 안 된 토큰은 거절한다)
 */
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { threadsClient } from './lib/threads-core.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV = join(homedir(), 'Desktop/Studio_mean/automation/.env');
const STATE = join(homedir(), 'Desktop/Studio_mean/automation/.threads-token-state.json');
const REPO = 'studiomeande-bit/booking';
const API = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
const GH = ['/opt/homebrew/bin/gh', '/usr/local/bin/gh'].find(existsSync) || 'gh';

const notify = (msg) => spawnSync('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(msg)} with title "Threads 토큰"`]);
const readEnv = () => readFileSync(ENV, 'utf8');
const envValue = (text, k) => (text.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '';
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const saveState = (patch) => writeFileSync(STATE, JSON.stringify({ ...state, ...patch }, null, 2) + '\n');

async function main() {
  if (process.argv.includes('--check')) {
    const left = state.expiresAt ? Math.floor((Date.parse(state.expiresAt) - Date.now()) / 864e5) : null;
    console.log(state.refreshedAt ? `마지막 갱신 ${state.refreshedAt} · 만료 ${state.expiresAt} (${left}일 남음) · ${state.result}` : '아직 자동 갱신 기록 없음');
    return;
  }
  // 갱신은 토큰이 24시간 넘어야 되고, 60일짜리라 자주 할 필요도 없다 — 10일 안에 했으면 건너뛴다
  const last = state.refreshedAt ? Date.parse(/Z$/.test(state.refreshedAt) ? state.refreshedAt : state.refreshedAt.replace(' ', 'T') + 'Z') : 0;
  if (last && Date.now() - last < 10 * 864e5 && !process.argv.includes('--force')) {
    console.log(`건너뜀 — ${state.refreshedAt} 에 갱신함(만료 ${state.expiresAt})`); return;
  }
  const envText = readEnv();
  const old = envValue(envText, 'THREADS_ACCESS_TOKEN');
  const userId = envValue(envText, 'THREADS_USER_ID');
  if (!old) throw new Error('.env 에 THREADS_ACCESS_TOKEN 이 없습니다.');
  const r = await threadsClient({ token: old }).refreshToken();
  const fresh = String(r.access_token || '');
  if (fresh.length < 50) throw new Error('갱신 응답에 토큰이 없습니다.');
  const me = await threadsClient({ token: fresh }).me();           // 새 토큰이 실제로 되는지 먼저
  const expiresAt = new Date(Date.now() + (r.expires_in || 0) * 1000).toISOString().slice(0, 10);
  const done = [];
  // ① .env
  writeFileSync(ENV, envText.replace(/^THREADS_ACCESS_TOKEN=.*$/m, `THREADS_ACCESS_TOKEN=${fresh}`));
  chmodSync(ENV, 0o600); done.push('.env');
  // ② GitHub 시크릿 (값은 표준입력으로만)
  const gh = spawnSync(GH, ['secret', 'set', 'THREADS_ACCESS_TOKEN', '-R', REPO], { input: fresh, encoding: 'utf8' });
  if (gh.status !== 0) throw new Error(`GitHub 시크릿 저장 실패: ${(gh.stderr || '').trim().slice(0, 200)} (저장된 곳: ${done.join(', ')})`);
  done.push('GitHub');
  // ③ ERP 스크립트 속성
  const key = readFileSync(join(ROOT, '.secrets', 'erp-automation-key'), 'utf8').trim();
  let j = {};
  for (let i = 0; i < 3 && !j.ok; i++) {                 // GAS /exec 302 때문에 간헐적으로 실패 — 3번까지
    if (i) await new Promise((ok) => setTimeout(ok, 30000));
    const res = await fetch(`${API}?api=erp-agent&_ts=${Date.now()}`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ data: { apiKey: key, agentAction: 'threads-set-secrets', THREADS_ACCESS_TOKEN: fresh, THREADS_USER_ID: userId } }), redirect: 'follow' }).catch(() => null);
    j = (res && await res.json().catch(() => ({}))) || {};
  }
  if (!j.ok || !/^saved/.test(j.data?.saved?.THREADS_ACCESS_TOKEN || '')) throw new Error(`ERP 저장 실패 (저장된 곳: ${done.join(', ')})`);
  done.push('ERP');
  saveState({ refreshedAt: new Date().toISOString(), expiresAt, account: me.username, result: `성공 — ${done.join(' · ')}` });
  console.log(`✅ Threads 토큰 갱신 — ${me.username}, 만료 ${expiresAt}, 저장: ${done.join(' · ')}`);
}

main().catch((e) => {
  const msg = String(e.message || e).replace(/(THAA|EAA)[A-Za-z0-9]+/g, '[토큰]');
  saveState({ lastErrorAt: new Date().toISOString().slice(0, 16).replace('T', ' '), lastError: msg });
  notify(`갱신 실패 — ${msg.slice(0, 120)}`);
  console.error(`❌ ${msg}`);
  process.exit(1);
});
