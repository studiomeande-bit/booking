/* 흰 벽 화면들이 같이 쓰는 도구: 파란 연필 선, 사진이 줄에 매달려 흔들리는 움직임, 휴대폰의 '뒤로'. 모양은 shared/wall.css.
   ponytail: 예약 화면은 아직 booking/wall.js 안의 같은 함수를 쓴다 — 예약 화면을 다음에 손댈 때 이 파일로 합친다. */
export const calm = globalThis.matchMedia('(prefers-reduced-motion: reduce)');

const PEN = {
  oval: 'M57 5.500C31 1.500 3.500 13 2.600 48 1.800 83 27 97 54 96.500 83 96 98.200 80 97.500 48.500 96.800 18 72 1.500 38 7',
  loop: 'M7 24C5 9 12 3.500 30 2.800c22-1 44-.8 57 .9 9 1.300 11 8 11.600 22 .7 18 .5 37-.7 52C96.800 92 92 96.800 77 97.300c-20 .8-42 .7-59-.6C6.500 95.600 3.500 90 2.800 75 2 55 2.300 34 4.600 16.500 5.800 8 11 4 22 1.800'
};
export const pen = (shape) => `<svg class="pen ${shape}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${PEN[shape]}"/></svg>`;

/* 연필 선을 손으로 긋듯 그린다 */
export function stroke(svg, delay = 0) {
  if (!svg || calm.matches || !svg.animate) return;
  const r = svg.getBoundingClientRect(), n = `${Math.ceil(2.2 * (r.width + r.height))}px`;
  if (r.width) svg.firstElementChild.animate([{ strokeDasharray: n, strokeDashoffset: n }, { strokeDasharray: n, strokeDashoffset: '0px' }], { duration: 480, delay, easing: 'ease-out', fill: 'backwards' });
}

/* 화면을 넘기거나 사진이 새로 걸리면 줄에 매달린 만큼 흔들리다 멎는다 — .sway 가 붙은 칸 안의 사진이 --sway 로 돈다 */
let angle = 0, speed = 0, last = 0;
export function swing(push) {
  if (calm.matches) return;
  speed = Math.max(-0.28, Math.min(0.28, speed + push));
  if (last) return;
  const step = (now) => {
    const t = Math.min(2.5, (now - last) / 16.7); last = now;
    speed = (speed - angle * 0.04 * t) * 0.955 ** t; angle += speed * t;
    const still = Math.abs(angle) < 0.02 && Math.abs(speed) < 0.02;
    if (still) angle = speed = 0;
    document.querySelectorAll('.sway').forEach((el) => el.style.setProperty('--sway', `${angle.toFixed(3)}deg`));
    if (still) last = 0; else requestAnimationFrame(step);
  };
  last = performance.now(); requestAnimationFrame(step);
}
export function swingOnScroll() {
  let y = globalThis.scrollY;
  globalThis.addEventListener('scroll', () => { const by = globalThis.scrollY - y; y = globalThis.scrollY; if (Math.abs(by) < 400) swing(by * 0.005); }, { passive: true });
}

/* ---------- 휴대폰의 '뒤로'는 앞 단계로 간다 ----------
   그대로 두면 뒤로 밀 때 화면 전체를 떠나 고른 것이 다 사라진다. 앞으로 갈 때마다 기록을 하나씩 남긴다. 단계는 1부터 센다. */
export function trackSteps(goTo) {
  let shown = 1, popping = false;
  const mark = (how, step, root) => { try { window.history[how]({ bk: step, root }, ''); } catch { /* 기록을 못 남겨도 화면은 넘어간다 */ } };
  window.addEventListener('popstate', (event) => {
    const to = event.state?.bk || 1;
    if (to === shown) { window.history.back(); return; }   // 화면 안의 '변경'으로 이미 와 있는 단계 — 헛걸음을 한 번 건너뛴다
    popping = true;
    let stay = false;
    try { stay = goTo(to) === true; } finally { popping = false; }
    mark(stay ? 'pushState' : 'replaceState', shown, event.state?.root);   // true = 단계는 그대로다(떠 있던 창만 닫았다)
  });
  return {
    step(now) {
      if (now === shown) return;
      const first = !window.history.state?.bk && !navigator.userActivation?.hasBeenActive;   // 다른 페이지에서 바로 이 단계로 왔다 — 뒤로 가면 그 페이지다
      if (!popping) mark(now > shown && !first ? 'pushState' : 'replaceState', now, first || (now < shown && window.history.state?.root));
      shown = now;
    },
    back(fallback) { const now = window.history.state; if (now?.bk === shown && shown > 1 && !now.root) window.history.back(); else fallback(); }
  };
}
