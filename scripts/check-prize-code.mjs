#!/usr/bin/env node
/**
 * check-prize-code.mjs — 2027 새해 이벤트 당첨 코드(굿샤인 아님) 판정 검사기 (2026-12-17)
 *
 * 왜 필요한가: 무료 경품 코드는 1회용·상품 고정·화~금·2027-06-30 까지·마케팅 동의 필수다.
 *   판정이 틀리면 토요일 무료 촬영이 잡히거나, 동의 없이 €0 예약이 들어간다. 라이브로 보려면
 *   실제 예약을 넣어야 하므로 Code.gs 의 순수 판정 함수(judgePrizeCode_)를 꺼내 돌리고,
 *   제출 경로(processForm_)·프론트(booking.js)가 같은 규칙을 거는지 소스로 확인한다.
 *
 * 사용법:  node scripts/check-prize-code.mjs   (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gs = readFileSync(join(ROOT, 'appscript', 'Code.gs'), 'utf8');
const fe = readFileSync(join(ROOT, 'frontend', 'booking', 'booking.js'), 'utf8');

function extract(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} 없음`);
  let i = src.indexOf('{', start), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  return src.slice(start, i + 1);
}
const constLine = (src, name) => (src.match(new RegExp(`const ${name}=[^;]+;`)) || [''])[0];

const judgePrizeCode_ = new Function(
  constLine(gs, 'PRIZE_CODE_DEFAULT_VALID_UNTIL_') + extract(gs, 'judgePrizeCode_') + 'return judgePrizeCode_;')();

let fail = 0, pass = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log(`  ✅ ${label}`); } else { fail++; console.log(`  ❌ ${label}`); } };
const rec = { status: '발급', productId: 'sb', validUntil: '2027-06-30' };
const reason = (r, p, d, t) => { const v = judgePrizeCode_(r, p, d, t); return v.ok ? 'OK' : v.reason; };

// 2027-01-05 화 · 01-08 금 · 01-09 토 · 01-10 일 · 01-11 월
ok(reason(rec, 'sb', '2027-01-05', '2027-01-02') === 'OK', '화요일 OK');
ok(reason(rec, 'sb', '2027-01-08', '2027-01-02') === 'OK', '금요일 OK');
ok(reason(rec, 'sb', '2027-01-09', '2027-01-02') === 'WEEKDAY', '토요일 거절');
ok(reason(rec, 'sb', '2027-01-10', '2027-01-02') === 'WEEKDAY', '일요일 거절');
ok(reason(rec, 'sb', '2027-01-11', '2027-01-02') === 'WEEKDAY', '월요일 거절');
ok(reason(rec, 'sb', '2027-06-30', '2027-01-02') === 'OK', '2027-06-30(수) 마지막 날 OK');
ok(reason(rec, 'sb', '2027-07-01', '2027-01-02') === 'DATE_RANGE', '2027-07-01 촬영 거절');
ok(reason(rec, 'sb', '', '2027-07-01') === 'EXPIRED', '기한 지난 뒤 확인 거절');
ok(reason(rec, 'pb', '2027-01-05', '2027-01-02') === 'PRODUCT_MISMATCH', '상품 불일치 거절');
ok(reason({ ...rec, status: '사용' }, 'sb', '2027-01-05', '2027-01-02') === 'USED', '이미 쓴 코드 거절');
ok(reason({ ...rec, status: '취소' }, 'sb', '2027-01-05', '2027-01-02') === 'CANCELLED', '취소 코드 거절');
ok(reason({ ...rec, validUntil: '' }, 'sb', '2027-07-01', '2027-01-02') === 'DATE_RANGE', '유효기한 빈칸 = 2027-06-30 기본값');
ok(reason(rec, 'sb', '', '2027-01-02') === 'OK', '날짜 없이 확인(달력 고르기 전) OK');

// 예약 취소·삭제 → 코드가 다시 풀린다 / 복구·행 어긋남 → 안 풀린다
const isReleased = new Function(
  constLine(gs, 'BOOKING_STATUS_CANCELLED').replace(/^$/, "const BOOKING_STATUS_CANCELLED='취소됨';") +
  extract(gs, 'normalizeBookingStatus_') + extract(gs, 'isBookingCancelledStatus_') +
  extract(gs, 'isPrizeBookingReleased_') + 'return isPrizeBookingReleased_;')();
const C = 'NY27-ABC234', memo = `[이벤트당첨:${C}] 메모`;
ok(isReleased(C, { status: '취소됨', memo }) === true, '예약 취소 → 코드 다시 사용 가능');
ok(isReleased(C, { status: '자동취소', memo }) === true, '자동취소 → 코드 다시 사용 가능');
ok(isReleased(C, null) === true, '예약행 삭제(연결 끊김) → 코드 다시 사용 가능');
ok(isReleased(C, { status: '확정됨', memo }) === false, '확정(취소 뒤 복구 포함) → 계속 사용됨');
ok(isReleased(C, { status: '대기중', memo }) === false, '대기중 → 계속 사용됨');
ok(isReleased(C, { status: '취소됨', memo: '다른 고객' }) === false, '남의 취소 예약을 가리키면 풀지 않음');
ok(isReleased(C, { status: '', memo: '' }) === false, '알 수 없는 행 → 풀지 않음');
ok(/isPrizeBookingReleased_\(code,_prizeLinkedBooking_\(/.test(extract(gs, '_findPrizeCode_')), '_findPrizeCode_: 조회할 때 풀림 판정');
ok(/safeFix\('prize'[^\n]*PRIZE_CODE_COL_\['연결예약행'\]/.test(extract(gs, 'repairRefsAfterBookingRowDelete_')), '예약행 삭제 때 이벤트코드 연결 보정');

// 제출 경로 — 판정이 락 안에서 돌고, 동의 없으면 거절, 쓰면 '사용'으로 굳힌다
const pf = extract(gs, 'processForm_');
ok(/prizeCode[\s\S]*isPublicTruthy_\(data\.marketing\)[\s\S]*CONSENT/.test(pf), 'processForm_: 동의 없으면 거절');
ok(/checkPrizeCode_\(prizeCode,requestedProduct\.id,data\.date\)/.test(pf), 'processForm_: 상품·날짜로 판정');
ok(pf.indexOf('checkPrizeCode_') < pf.indexOf('calendar.createEvent'), 'processForm_: 캘린더 만들기 전에 판정');
ok(/setValue\('사용'\)/.test(pf), 'processForm_: 쓴 코드를 사용으로 표시');
ok(!/GUTSCHEIN_COL[^\n]*prize|prize[^\n]*getGutscheinSheet_/i.test(gs), '굿샤인 시트와 섞지 않음');
ok(/route==='prize-code-check'/.test(gs), '공개 라우트 prize-code-check');
for (const a of ['prize-code-issue', 'prize-code-list', 'prize-code-cancel']) ok(gs.includes(`action==='${a}'`), `erp-agent ${a}`);

// 프론트 — 같은 접두어, 동의 필수, 화~금·기한 달력 잠금, 미리 체크 금지
const gsPrefix = (gs.match(/PRIZE_CODE_PREFIX_='([^']+)'/) || [])[1];
const fePattern = (fe.match(/const PRIZE_CODE_PATTERN = \/\^([A-Z0-9]+-)/) || [])[1];
ok(gsPrefix && gsPrefix === fePattern, `코드 접두어 서버=프론트 (${gsPrefix} / ${fePattern})`);
ok(/marketingOk/.test(extract(fe, 'updateSubmitState')), 'updateSubmitState: 당첨 코드면 마케팅 동의가 있어야 제출');
ok(/isPrizeDateBlocked\(dateKey\)/.test(extract(fe, 'renderCalendar')), 'renderCalendar: 당첨 코드면 화~금·기한 밖 날짜 잠금');
ok(!/name="marketing"[^>]*checked/.test(readFileSync(join(ROOT, 'frontend', 'booking', 'index.html'), 'utf8')), 'index.html: 마케팅 동의 미리 체크 없음(Planet49)');
ok(!/marketing[^\n]*\.checked\s*=\s*true/.test(fe), 'booking.js: 마케팅 동의를 코드로 체크하지 않음');

console.log(`\n${fail ? `${fail}건 실패` : '전부 통과'} / ${pass}건 통과`);
process.exit(fail ? 1 : 0);
