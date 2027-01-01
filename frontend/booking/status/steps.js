/* 예약 확인 페이지의 판단: 지금 어느 단계인지(stateOf), 진행 순서의 줄(rowsOf). 화면과 scripts/check-status-page.mjs 가 같이 쓴다.
   d = 서버의 booking-status 응답, today = 베를린 날짜. 새 서버가 보태는 칸(est·retouch·depositDue·prep·…)이 없어도 돌아가야 한다. */
const DONE = ['촬영완료', '셀렉완료', '작업완료'];
const SAME_DAY = ['pass'];   // 찍은 자리에서 받는 것 — 원본·고르기·보정본 순서가 없다
const sameDay = (d) => SAME_DAY.includes(d.itemGroup) || d.productId === 'cp';

export const isPast = (d, today) => DONE.includes(d.status) || (!!d.date && d.date < today);
export function depositDue(d) {
  if (d.depositDue !== undefined) return d.depositDue;   // { by, held } 또는 null — 자동취소와 같은 기준을 서버가 낸다
  return Number(d.deposit) > 0 && Number(d.total) > 100 && !d.depositPaid && !d.balancePaid ? { by: '', held: '' } : null;
}

export function stateOf(d, today) {
  const s = d.status, p = d.selectProgress;
  if (s === '자동취소') return 'lapsed';
  if (/취소/.test(s)) return 'cancelled';
  if (s === '촬영연기') return 'postponed';
  if (!isPast(d, today)) {
    if (s === '변경대기') return 'moving';
    if (s !== '확정됨') return 'checking';
    const due = depositDue(d);
    if (due) return due.held ? 'held' : 'deposit';
    if (d.date === today) return 'today';
    return d.prep && !d.prep.done ? 'prep' : 'ready';
  }
  if (s === '작업완료') return 'done';
  if (!p) return sameDay(d) ? 'sameday' : d.itemGroup === 'biz' ? 'agreed' : d.est && d.est.videoBy && !d.est.originalBy ? 'video' : 'sorting';
  if (p.handoverAt || p.status === '최종작업완료') return 'done';
  if (p.mailed) return 'mailed';
  if (!p.submittedAt) return p.deadline && p.deadline < today ? 'late' : 'choose';
  if (p.revisionRequested) return 'revising';
  if (p.printDoneAt && p.deliveryMethod === 'pickup') return p.pickupAt && p.pickupAt.slice(0, 10) >= today ? 'booked' : 'pickup';
  if (p.status === '보정본발송') return 'finished';
  if (!p.retouchSentAt && !['보정본확인완료', '출력'].includes(p.status)) return 'retouching';
  return p.deliveryMethod ? 'printing' : 'done';
}

/* 진행 순서: [{ key, done, now }]. 손님이 기다리는 것만 적는다 — 취소·연기·기업 행사·현장 수령에는 없다 */
export function rowsOf(d, state, today) {
  if (['cancelled', 'lapsed', 'postponed', 'agreed'].includes(state) || sameDay(d) || ['biz', 'tfp'].includes(d.itemGroup) && !d.selectProgress) return [];
  const e = d.est || {}, p = d.selectProgress || {}, past = isPast(d, today), all = state === 'done';
  const printsOnly = !!p.submittedAt && !p.retouchSentAt && ['보정본확인완료', '출력'].includes(p.status);
  const photos = !(e.videoBy && !e.originalBy) || !!d.selectProgress;
  const rows = [['shoot', past]];
  if (e.previewOn) rows.push(['pre', all || (past && d.date < today)]);
  if (photos) rows.push(['all', all || !!d.selectProgress], ['pick', all || !!p.submittedAt]);
  if (photos && !printsOnly) rows.push(['fin', all || (!!p.retouchSentAt && !p.revisionRequested)]);
  if (p.deliveryMethod) rows.push(['hand', all || !!p.mailed]);
  if (e.videoBy) rows.push(['video', all]);
  if (e.reelBy) rows.push(['reel', all]);
  const at = rows.findIndex(([, done]) => !done);
  return rows.map(([key, done], i) => ({ key, done, now: i === at }));
}
