#!/usr/bin/env node
/**
 * bank-csv-watch.mjs — 다운로드 폴더에 Deutsche Bank 거래내역 CSV 가 생기면 은행 폴더로 옮기고 ERP 에 가져온다 (사장님 2026-12-14).
 * 사장님은 은행 포털에서 CSV 만 내려받으면 된다(로그인·다운로드는 사장님 몫 — API 없음). 나머지:
 *   ① Kontoumsaetze_100_6591176_00_*.csv 이고 머리줄이 DB 형식인지 확인
 *   ② 가져올 기간 = 지난번 끝 다음 날 ~ (내려받은 날 − 1일)  ← 당일 거래는 아직 덜 찍혀 있어 다음 번에
 *      지난 기간을 다시 넣지 않는다(재임포트하면 수기 정정·비매출 표시가 다시 매칭되며 덮인다 — 인덱스 12-01 결정)
 *   ③ 파일을 01_은행_Bank/<연도>/ 로 옮기고 payment-csv-import(deutschebank, startDate·endDate)
 *   ④ 결과를 01_은행_Bank/<연도>/_자동임포트_로그.md 에 적고 맥 알림. 세액 정정·검토 건은 다음 회계 세션 몫.
 * launchd com.studiomean.bank-csv-watch 가 ~/Downloads 가 바뀔 때마다 부른다(빠르게 끝남).
 *
 *   node scripts/bank-csv-watch.mjs            # 새 CSV 처리
 *   node scripts/bank-csv-watch.mjs --dry-run  # 무엇을 할지만
 *   node scripts/bank-csv-watch.mjs --status   # 마지막 처리
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, renameSync, statSync, appendFileSync, rmdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOADS = join(homedir(), 'Downloads');
const BANK = join(homedir(), 'Desktop/Studio_mean/스튜디오자료/2026년 kontoauszug/01_은행_Bank');
const STATE = join(BANK, '.auto-import-state.json');
const FILE_RE = /^Kontoumsaetze_100_6591176_00_(\d{8})_\d{6}\.csv$/;
const HEADER = 'Buchungstag;Wert;Umsatzart';

const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => ymd(new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5));

/** CSV 글 → 거래일(YYYY-MM-DD) 목록. DB 형식이 아니면 null */
export function bankCsvDates(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const h = lines.findIndex((l) => l.startsWith(HEADER));
  if (h < 0) return null;
  return lines.slice(h + 1).map((l) => (l.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4});/) || [])).filter((m) => m.length)
    .map(([, d, m, y]) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
}

/** 가져올 기간. 내려받은 날(downloaded)은 빼고, 지난번 끝(lastEnd) 다음 날부터 */
export function importWindow({ dates, lastEnd, downloaded }) {
  if (!dates.length) return { skip: 'CSV 에 거래가 없습니다.' };
  const start = lastEnd ? addDays(lastEnd, 1) : dates.reduce((a, b) => (a < b ? a : b));
  const end = addDays(downloaded, -1);
  if (start > end) return { skip: `새 기간 없음 (지난번 끝 ${lastEnd}, 내려받은 날 ${downloaded} — 당일분은 다음 번에)` };
  const n = dates.filter((d) => d >= start && d <= end).length;
  return { start, end, count: n };
}

const notify = (msg) => spawnSync('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(msg)} with title "은행 CSV"`]);

async function main() {
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { lastEnd: '', processed: [] };
  if (process.argv.includes('--status')) { console.log(JSON.stringify(state, null, 2)); return; }
  const dry = process.argv.includes('--dry-run');
  let names = [];
  try { names = readdirSync(DOWNLOADS); } catch (e) {
    // macOS 가 launchd 의 node 에 다운로드 폴더 접근을 아직 허용 안 함 — 한 번만 알리고 조용히 끝낸다
    if (e.code === 'EPERM' && !state.permissionWarnedAt) {
      notify('다운로드 폴더 접근 허용이 필요합니다 (시스템 설정 › 개인정보 보호 및 보안 › 파일 및 폴더 › node)');
      state.permissionWarnedAt = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
    }
    return;
  }
  const files = names.filter((f) => FILE_RE.test(f) && !state.processed.includes(f)).sort();
  if (!files.length) return;
  const lock = join(BANK, '.auto-import.lock');
  try { mkdirSync(lock); } catch { return; }          // 다른 실행이 처리 중
  try {
    for (const f of files) {
      const src = join(DOWNLOADS, f);
      if (Date.now() - statSync(src).mtimeMs < 5000) continue;    // 아직 내려받는 중
      const text = readFileSync(src, 'utf8');
      const dates = bankCsvDates(text);
      if (!dates) { state.processed.push(f); console.log(`${f}: DB 거래내역 형식이 아니라 건너뜀`); continue; }
      const downloaded = `${f.match(FILE_RE)[1].slice(0, 4)}-${f.match(FILE_RE)[1].slice(4, 6)}-${f.match(FILE_RE)[1].slice(6, 8)}`;
      const w = importWindow({ dates, lastEnd: state.lastEnd, downloaded });
      const year = downloaded.slice(0, 4);
      const dest = join(BANK, year, f);
      if (dry) { console.log(`🧪 ${f} → ${dest}\n   ${w.skip || `가져올 기간 ${w.start} ~ ${w.end} (거래 ${w.count}건)`}`); continue; }
      mkdirSync(join(BANK, year), { recursive: true });
      if (!existsSync(dest)) renameSync(src, dest);
      let line;
      if (w.skip) {
        line = `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} \`${f}\` 보관만 — ${w.skip}`;
      } else {
        let out = null, err = '';
        for (let i = 0; i < 3 && !out; i++) {                // GAS 302 간헐 실패 — 같은 기간 재시도는 안전(방금 넣은 행만 다시 매칭)
          const r = spawnSync(process.execPath, ['scripts/erp-agent.mjs', 'payment-csv-import', '--upload', dest, '--json',
            JSON.stringify({ source: 'deutschebank', filename: f, startDate: w.start, endDate: w.end, charset: 'UTF-8' })], { cwd: ROOT, encoding: 'utf8', timeout: 300000 });
          try { const j = JSON.parse(r.stdout); out = j.data || j; } catch { err = (r.stderr || r.stdout || '').trim().slice(0, 200); }
          if (!out && i < 2) await new Promise((ok) => setTimeout(ok, 60000));
        }
        if (!out) {
          line = `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} \`${f}\` ❌ 가져오기 실패 (${w.start}~${w.end}) — ${err}. 파일은 보관됨, Claude 에게 "은행 CSV 가져와줘"`;
          notify(`가져오기 실패 — ${w.start}~${w.end}. 파일은 은행 폴더에 있습니다.`);
          appendFileSync(join(BANK, year, '_자동임포트_로그.md'), line + '\n');
          state.processed.push(f); writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
          continue;
        }
        state.lastEnd = w.end;
        const rev = (out.review || 0) + (out.bankExpensesReview || 0);
        line = `- ${new Date().toISOString().slice(0, 16).replace('T', ' ')} \`${f}\` ✅ ${w.start} ~ ${w.end} · 거래 ${out.importedRows} (새 ${out.created}) · 자동매칭 ${out.matched} · 검토 ${rev} · 지출행 새 ${out.bankExpensesCreated || 0}`
          + (out.errors && out.errors.length ? ` · 오류 ${out.errors.length}` : '') + ' — 세액·증빙 정리는 다음 회계 세션';
        notify(`${w.start}~${w.end} 가져옴 · 거래 ${out.importedRows} · 자동매칭 ${out.matched} · 검토 ${rev}`);
      }
      appendFileSync(join(BANK, year, '_자동임포트_로그.md'), line + '\n');
      state.processed.push(f);
      writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
      console.log(line);
    }
  } finally { rmdirSync(lock); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { notify(`오류 — ${String(e.message).slice(0, 100)}`); console.error(e.message); process.exit(1); });
}
