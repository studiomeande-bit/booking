/* 크게 보기 — 옆으로 밀어 넘기고, 두 번 두드리거나 두 손가락으로 벌려 확대하고, 아래로 밀어 닫는다.
   사진 목록·별·담기는 select.js 가 정하고, 여기는 보이는 것과 손가락만 다룬다. */
import { calm } from '../../shared/wall.js';

const MOST = 4, TAP = 2.5;

export function createViewer(root, { ratio, onShow, onClose }) {
  const stage = root.querySelector('#lb-stage'), track = root.querySelector('#lb-track'), strip = root.querySelector('#lb-strip');
  const prev = root.querySelector('#lb-prev'), next = root.querySelector('#lb-next');
  const ready = new Map(), thumbs = new Map(), fingers = new Map();
  track.querySelectorAll('img').forEach((im) => im.addEventListener('load', () => im.style.setProperty('--r', im.naturalWidth / im.naturalHeight)));
  let list = [], at = 0, run = null, touch = null, tapped = null, z = 1, x = 0, y = 0;
  const big = () => track.children[1].firstElementChild;

  /* 큰 사진은 다 받은 뒤에 바꿔 끼운다 — 그동안은 작은 사진이 보인다 */
  const fetchBig = (p) => {
    const urls = [p.full, p.fallback, p.thumb].filter(Boolean);
    if (!ready.has(p)) ready.set(p, urls.reduce((before, url) => before.catch(() => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = url; return im.decode().then(() => url); }), Promise.reject(new Error('none'))));
    return ready.get(p);
  };
  function fill(slide, p) {
    const im = slide.firstElementChild;
    if (im.photo === p && p) return;
    im.photo = p; im.style.transform = '';
    if (!p) { im.removeAttribute('src'); return; }
    im.alt = p.name || ''; im.style.setProperty('--r', ratio(p)); im.src = p.thumb || p.full;
    fetchBig(p).then((url) => { if (im.photo === p && im.src !== url) im.src = url; }, () => {});
  }
  function paint() {
    [...track.children].forEach((slide, i) => { fill(slide, list[at + i - 1]); if (i === 1) slide.firstElementChild.id = 'lb-img'; else slide.firstElementChild.removeAttribute('id'); });
    [at - 2, at + 2].forEach((i) => { if (list[i]) fetchBig(list[i]).catch(() => {}); });
    zoom(1); prev.disabled = at === 0; next.disabled = at >= list.length - 1;
    if (getComputedStyle(strip).display !== 'none') {
      const from = Math.max(0, Math.min(at - 6, list.length - 13));
      strip.replaceChildren(...list.slice(from, from + 13).map((p, i) => thumb(p, from + i)));
    }
    onShow(list[at], at, list.length);
  }
  function thumb(p, i) {
    if (!thumbs.has(p)) {
      const b = document.createElement('button'), im = new Image();
      b.type = 'button'; b.tabIndex = -1; im.alt = p.name || ''; im.referrerPolicy = 'no-referrer'; im.src = p.thumb || p.full; b.append(im);
      b.addEventListener('click', () => jump(list.indexOf(p))); thumbs.set(p, b);
    }
    const b = thumbs.get(p); b.classList.toggle('on', i === at); return b;
  }
  function jump(i) { settle(); if (i !== at && list[i]) { at = i; paint(); } }

  /* ---- 넘기기: 움직이는 도중에 또 누르면 앞의 것을 바로 끝내고 이어 간다 ---- */
  const settle = () => run && run();
  function step(by, from = 0) {
    settle();
    if (!list[at + by]) return back(from);
    const w = stage.clientWidth, done = () => {
      run = null; at += by;
      if (by > 0) track.append(track.firstElementChild); else track.prepend(track.lastElementChild);
      track.style.transform = ''; paint();
    };
    if (calm.matches || !w) return done();
    const a = track.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${-by * w}px)` }], { duration: Math.max(150, 320 * (1 - Math.abs(from) / w)), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
    run = () => { done(); a.cancel(); };
    a.onfinish = () => run && run();
  }
  function back(from) {
    track.style.transform = '';
    if (from && !calm.matches) track.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  }

  /* ---- 확대 ---- */
  function place() {
    const im = big(), mx = Math.max(0, (im.offsetWidth * z - stage.clientWidth) / 2), my = Math.max(0, (im.offsetHeight * z - stage.clientHeight) / 2);
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    im.style.transform = z > 1 ? `translate(${x}px, ${y}px) scale(${z})` : '';
    stage.classList.toggle('zoomed', z > 1);
  }
  function zoom(to, px = 0, py = 0, smooth) {
    const was = z; z = Math.max(1, Math.min(MOST, to));
    x = px - (px - x) * z / was; y = py - (py - y) * z / was;
    big().style.transition = smooth && !calm.matches ? 'transform .25s' : '';
    place();
  }
  const spot = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  const span = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; };
  const middle = () => { const [a, b] = [...fingers.values()]; return spot({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); };

  /* ---- 손가락과 마우스 ---- */
  const start = (e) => { touch = { x: e.clientX, y: e.clientY, t: e.timeStamp, px: x, py: y, dx: 0, dy: 0, way: '' }; };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button') || fingers.size > 1) return;
    settle(); big().style.transition = '';
    try { stage.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ }
    fingers.set(e.pointerId, e);
    if (fingers.size === 1) start(e); else { track.style.transform = ''; touch = { pinch: span(), mid: middle(), z, px: x, py: y }; }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!touch || !fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e);
    if (touch.pinch) {
      const [mx, my] = middle(), to = Math.max(1, Math.min(MOST, touch.z * span() / touch.pinch));
      x = mx - (touch.mid[0] - touch.px) * to / touch.z; y = my - (touch.mid[1] - touch.py) * to / touch.z; z = to; place(); return;
    }
    touch.dx = e.clientX - touch.x; touch.dy = e.clientY - touch.y;
    if (!touch.way) { if (Math.hypot(touch.dx, touch.dy) < 7) return; touch.way = Math.abs(touch.dx) > Math.abs(touch.dy) ? 'x' : 'y'; }
    if (z > 1) { x = touch.px + touch.dx; y = touch.py + touch.dy; place(); }
    else if (touch.way === 'x') { touch.by = list[at - Math.sign(touch.dx)] ? touch.dx : touch.dx * 0.25; track.style.transform = `translateX(${touch.by}px)`; }
    else if (e.pointerType !== 'mouse' && touch.dy > 0) track.style.transform = `translateY(${touch.dy}px)`;
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || !touch) return;
    const t = touch; touch = null;
    if (t.pinch) { if (fingers.size) start([...fingers.values()][0]); else if (z < 1.08) zoom(1); return; }
    if (!t.way) { if (e.type === 'pointerup') tap(e); return; }
    if (z > 1) return;
    if (t.way === 'x') { const fast = Math.abs(t.dx) > 24 && Math.abs(t.dx) / Math.max(1, e.timeStamp - t.t) > 0.45; if (Math.abs(t.dx) > stage.clientWidth * 0.22 || fast) step(-Math.sign(t.dx), t.by); else back(t.by); return; }
    track.style.transform = '';
    if (e.pointerType !== 'mouse' && t.dy > 110) root.close();
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  /* 마우스는 한 번 눌러 그 자리를 확대, 손가락은 두 번 두드려 확대 */
  function tap(e) {
    const twice = tapped && e.timeStamp - tapped.t < 320 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 34;
    tapped = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'mouse' && !twice) return;
    tapped = null; zoom(z > 1 ? 1 : TAP, ...spot(e), true);
  }
  stage.addEventListener('wheel', (e) => {
    if (e.ctrlKey) { e.preventDefault(); zoom(z * Math.exp(-e.deltaY / 120), ...spot(e)); }
    else if (z > 1) { e.preventDefault(); x -= e.deltaX; y -= e.deltaY; place(); }
  }, { passive: false });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  root.querySelector('#lb-close').addEventListener('click', () => root.close());
  root.addEventListener('close', () => { settle(); fingers.clear(); touch = null; thumbs.clear(); strip.replaceChildren(); onClose(); });
  globalThis.addEventListener('resize', () => { if (root.open) place(); });

  return {
    open(photos, index) { list = photos; at = index; track.style.transform = ''; if (!root.open) root.showModal(); paint(); },
    step,
    photo: () => list[at]
  };
}
