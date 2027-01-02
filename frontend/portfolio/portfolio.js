/* Studio mean homepage: the white wall.
   The words stand in the three index.html files. This file hangs the photos, moves them, and works out the dates.
   New shoots arrive by themselves: automation/homepage_share.py puts them at the top of portfolio-data.json and
   their files into assets/gallery/1440 and assets/gallery/640 (long edge). A shoot that is not listed in SHOOTS below
   is named after its category. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LANG = document.documentElement.lang.slice(0, 2), BASE = LANG === 'de' ? './' : '../';
const calm = matchMedia('(prefers-reduced-motion: reduce)'), phone = matchMedia('(max-width: 899px)');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* ---------- words ---------- */
const T = {
  de: {
    what: { couple: 'Paarshooting', biz: 'Businessporträt', face: 'Porträt', dog: 'Paar mit Hund', hundred: 'Babyfoto zum 100. Tag', out: 'Outdoor-Shooting', first: 'Erster Geburtstag', belly: 'Babybauch', family: 'Familienfoto', hanbok: 'Kinderfoto im Hanbok', kid: 'Kinderporträt', solo: 'Porträt im Freien', sib: 'Geschwister', pair: 'Paarporträt', wed: 'Hochzeitsporträt' },
    where: { studio: 'Studio', roemer: 'Römer, Frankfurt', berg: 'Römerberg, Frankfurt', steg: 'Eiserner Steg, Frankfurt', main: 'Mainufer, Frankfurt', alt: 'Altstadt, Frankfurt', hd: 'Heidelberg' },
    by: (d) => `bis ${d}`, exp: (r) => `voraussichtlich ${r}`,
    wait: (n) => (n ? `Ich wähle ${n} ${n === 1 ? 'Tag' : 'Tage'} später aus.` : 'Ich wähle noch am selben Tag aus.')
  },
  en: {
    what: { couple: 'Couple session', biz: 'Business portrait', face: 'Portrait', dog: 'Couple with dog', hundred: '100-day baby photo', out: 'Outdoor session', first: 'First birthday', belly: 'Maternity', family: 'Family photo', hanbok: 'Child in a hanbok', kid: 'Child portrait', solo: 'Outdoor portrait', sib: 'Siblings', pair: 'Couple portrait', wed: 'Wedding portrait' },
    where: { studio: 'Studio', roemer: 'Römer, Frankfurt', berg: 'Römerberg, Frankfurt', steg: 'Eiserner Steg, Frankfurt', main: 'By the Main, Frankfurt', alt: 'Old Town, Frankfurt', hd: 'Heidelberg' },
    by: (d) => `by ${d}`, exp: (r) => `expected ${r}`,
    wait: (n) => (n ? `I’ll choose ${n} ${n === 1 ? 'day' : 'days'} later.` : 'I’ll choose on the same day.')
  },
  ko: {
    what: { couple: '커플 스냅', biz: '비즈니스 프로필', face: '프로필', dog: '반려견과 함께', hundred: '백일', out: '야외 스냅', first: '첫돌', belly: '만삭', family: '가족사진', hanbok: '아이 한복', kid: '아이 프로필', solo: '야외 프로필', sib: '형제자매', pair: '커플 사진', wed: '웨딩 사진' },
    where: { studio: '스튜디오', roemer: '프랑크푸르트 뢰머', berg: '프랑크푸르트 뢰머광장', steg: '프랑크푸르트 아이젤너 다리', main: '프랑크푸르트 마인강변', alt: '프랑크푸르트 구시가지', hd: '하이델베르크' },
    by: (d) => `${d}까지`, exp: (r) => `${r} 예정`,
    wait: (n) => (n ? `원본을 받고 ${n}일 뒤` : '원본을 받은 날 바로')
  }
}[LANG];

/* ---------- which photo hangs for a shoot ---------- */
// shoot: number of the photo, what it shows, where, filters, row of the price list, other places by photo number
const SHOOTS = {
  '261127_b1efaa': [4, 'belly', 'studio', 'fam', 'fam'],
  '261014_b2f07f': [1, 'biz', 'studio', 'face', 'prof'],
  '261017_73b99d': [1, 'hanbok', 'studio', 'baby', 'prof'],
  '260923_45f98c': [1, 'couple', 'roemer', 'pair out', 'snap', { 2: 'steg', 3: 'alt', 4: 'main' }],
  '260905_da32cf': [2, 'dog', 'studio', 'fam pair', 'fam'],
  '260830_288406': [4, 'couple', 'hd', 'pair out', 'snap'],
  '260815_5141d3': [4, 'out', 'berg', 'out', 'snap', { 1: 'roemer', 2: 'steg', 3: 'steg' }],
  '260724_1a5419': [2, 'family', 'studio', 'fam', 'fam'],
  '260714_7c1861': [2, 'first', 'studio', 'baby', 'baby'],
  '260711_eca744': [3, 'first', 'studio', 'baby', 'baby'],
  '260706_6d7a3d': [1, 'out', 'main', 'out', 'snap', { 2: 'steg', 3: 'berg', 4: 'alt' }],
  '260625_8e2d87': [4, 'hundred', 'studio', 'baby', 'baby'],
  '260617_f3f0d0': [1, 'solo', 'steg', 'out face', 'snap', { 2: 'main', 3: 'main', 4: 'berg' }],
  '260530_0b9a01': [2, 'sib', 'studio', 'fam baby', 'sib'],
  '260331_41c673': [3, 'kid', 'studio', 'baby', 'prof'],
  '250830_804229': [1, 'sib', 'studio', 'fam baby', 'sib'],
  '250823_c66b51': [1, 'kid', 'studio', 'baby', 'prof'],
  '250607_aed345': [1, 'belly', 'studio', 'fam', 'fam'],
  '250521_71ca44': [1, 'face', 'studio', 'face', 'prof'],
  '250517_a0b5d1': [1, 'family', 'studio', 'fam', 'fam'],
  '250502_77d7aa': [2, 'face', 'studio', 'face', 'prof'],
  '250502_a22cee': [2, 'wed', 'studio', 'pair', 'fam'],
  '250425_b72092': [1, 'wed', 'studio', 'pair', 'fam'],
  '250324_1aaba1': [1, 'kid', 'studio', 'baby', 'prof'],
  '250130_7d5d56': [1, 'pair', 'studio', 'fam', 'fam'],
  '250108_35304f': [1, 'biz', 'studio', 'face', 'prof'],
  '240827_014a80': [2, 'face', 'studio', 'face', 'prof'],
  '240827_c6263a': [1, 'family', 'studio', 'fam baby', 'fam'],
  '240427_d90364': [2, 'belly', 'studio', 'fam', 'fam'],
  '240408_3ff26b': [1, 'face', 'studio', 'face', 'prof'],
  '240316_2fec6b': [2, 'family', 'studio', 'fam', 'fam'],
  '240316_7c9161': [1, 'pair', 'studio', 'pair', 'fam'],
  '240316_ca156c': [1, 'belly', 'studio', 'fam', 'fam'],
  '000000_162586': [1, 'couple', 'roemer', 'pair out', 'snap'],
  '000000_4d28f4': [2, 'couple', 'alt', 'pair out', 'snap'],
  '000000_5884aa': [1, 'solo', 'berg', 'out face', 'snap'],
  '000000_6cc04c': [1, 'couple', 'steg', 'pair out', 'snap'],
  '000000_91549c': [2, 'couple', '', 'pair out', 'snap'],
  '000000_b608b4': [1, 'face', 'studio', 'face', 'prof'],
  '000000_c17800': [1, 'couple', 'steg', 'pair out', 'snap'],
  '000000_db4d80': [2, 'solo', '', 'out face', 'snap']
};
const CATEGORY = { portrait: ['face', '', 'face', 'prof'], family: ['family', '', 'fam', 'fam'], kids: ['kid', '', 'baby', ''], maternity: ['belly', '', 'fam', 'fam'], wedding: ['couple', '', 'pair', ''], snap: ['out', '', 'out', 'snap'] };
const NEVER = new Set(['261126_6b4223', '250823_481b78', '250823_5a4e70', '250607_d9bd88', '250510_46b264', '202408_62eca3', '202408_ef916e']); // stay in the data, do not hang here
const ALONE = new Set(['000000_4d28f4', '000000_db4d80', '250823_c66b51']); // the other photo under this number shows somebody else, or the same frame again
const MAX = 18; // so many hang before a filter is chosen
const TALL = [[52, 23, 6], [70, 8, 7], [50, 25, 6], [58, 15, 7], [48, 8, 7], [60, 16, 8], [50, 21, 6], [64, 7, 8]], WIDE = [[47, 11, 8], [44, 24, 7]]; // height, wire, gap in % of the wall
const TILE = { fam: 'stud', pre: 'wed', civil: 'famevt' }; // row of the price list → tile of the booking page (?g=)

/* ---------- dates ---------- */
const LOCALE = { de: 'de-DE', en: 'en-US', ko: 'ko-KR' }[LANG], fmt = (o) => new Intl.DateTimeFormat(LOCALE, o);
const DAY = fmt({ weekday: 'short', day: 'numeric', month: 'long' }), SPANF = fmt({ day: 'numeric', month: 'long' }), WEEKDAY = fmt({ weekday: 'short' }), MONTH = fmt({ month: 'short' }), MONTHL = fmt({ month: 'long' }), TAKEN = fmt({ month: 'long', year: 'numeric' });
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const add = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return ymd(d); };
const diff = (a, b) => Math.round((at(b) - at(a)) / 864e5);
const full = (s) => DAY.format(at(s));
const easter = (y) => { const a = y % 19, b = (y / 100) | 0, c = y % 100, h = (19 * a + b - ((b / 4) | 0) - (((b - (((b + 8) / 25) | 0) + 1) / 3) | 0) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * ((c / 4) | 0) - h - (c % 4)) % 7, m = ((a + 11 * h + 22 * l) / 451) | 0, x = h + l - 7 * m + 114; return `${y}-${pad((x / 31) | 0)}-${pad((x % 31) + 1)}`; };
const HOL = {}; // public holidays in Hessen; one that falls on a Saturday does not close the studio
const holidays = (y) => HOL[y] || (HOL[y] = ((e) => [`${y}-01-01`, add(e, -2), add(e, 1), `${y}-05-01`, add(e, 39), add(e, 50), add(e, 60), `${y}-10-03`, `${y}-12-25`, `${y}-12-26`].filter((d) => at(d).getDay() !== 6))(easter(y)));
const closed = (s) => at(s).getDay() < 2 || holidays(+s.slice(0, 4)).includes(s);
const due = (s, n) => { let d = add(s, n); while (closed(d)) d = add(d, 1); return d; };
// the same rule as buildDeliveryEstimate_ in Code.gs: 7 days, then 14 to 21 after the choice; express 3 and 3
const plan = (day, wait, fast) => { const all = due(day, fast ? 3 : 7), pick = add(all, wait); return { all, from: due(pick, fast ? 3 : 14), to: due(pick, fast ? 3 : 21) }; };
const TODAY = ymd(new Date());

/* ---------- photos ---------- */
const shoots = new Map(), info = new Map(); // shoot → its photos, shoot → what the label says
const url = (p, edge) => `${BASE}assets/gallery/${edge}/${encodeURIComponent(p.name)}`;
const setOf = (p) => `${url(p, 640)} ${Math.round((640 * p.w) / Math.max(p.w, p.h))}w, ${url(p, 1440)} ${p.w}w`;
const imgTag = (p, sizes, alt = '') => `<img loading="lazy" src="${url(p, 640)}" srcset="${setOf(p)}" sizes="${sizes}" width="${p.w}" height="${p.h}" alt="${esc(alt)}" draggable="false">`;
function spot(p, where) { // place and month of one photo
  const k = p.id.slice(3, 16), s = SHOOTS[k], month = +k.slice(2, 4);
  return [T.where[s?.[5]?.[+p.id.slice(-2)] ?? s?.[2] ?? where], month > 0 && month < 13 && TAKEN.format(new Date(2000 + +k.slice(0, 2), month - 1, 1))].filter(Boolean).join(', ');
}
function describe(k, photos) {
  const [n, what, where, f, kind] = SHOOTS[k] || [1, ...(CATEGORY[photos[0].category] || CATEGORY.portrait)];
  const p = photos.find((p) => p.id.endsWith(`_0${n}`)) || photos[0];
  return { k, p, what: T.what[what], sub: spot(p, where), f, kind };
}

/* ---------- the pencil ---------- */
const RING = '<svg class="ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M13 64C3 32 34 5 61 7c31 2 40 29 32 54-8 26-47 37-71 25C2 77 1 46 17 27 24 18 35 12 49 10"/></svg>';
function choose(b) { // the circle moves to the chosen button and is drawn once more
  const g = b.closest('[role=radiogroup]'); $('.ring', g)?.remove();
  for (const x of $$('[role=radio]', g)) { x.setAttribute('aria-checked', x === b); x.tabIndex = x === b ? 0 : -1; }
  b.insertAdjacentHTML('beforeend', RING); if (calm.matches) return;
  const r = b.lastElementChild.getBoundingClientRect(), n = `${2 * (r.width + r.height)}px`;
  b.lastElementChild.firstElementChild.animate([{ strokeDasharray: n, strokeDashoffset: n }, { strokeDasharray: n, strokeDashoffset: '0px' }], { duration: 460, easing: 'ease-out' });
}
document.addEventListener('keydown', (e) => { // arrow keys move inside a group of choices
  const x = e.target.closest?.('[role=radio]'), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!x || !d) return;
  const g = $$('[role=radio]', x.closest('[role=radiogroup]')), n = g[(g.indexOf(x) + d + g.length) % g.length];
  e.preventDefault(); n.click(); n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

/* ---------- the wall ---------- */
const track = $('#track'), hangs = $('#hangs'), wallEl = $('.wall'), shot = $('#shot'), big = $('#shotImg');
const LIFT = [[{ translate: '0 0' }, { translate: '0 -112%' }], { duration: 300, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }];
const scroller = () => (phone.matches ? hangs : track);
const hung = () => $$('.hang', hangs).filter((e) => !e.hidden);
let filter = 'all';
function fill() { // the first three prints stand in the page itself, the others are hung here: newest shoot first, two of a kind never side by side
  for (const [k, photos] of shoots) info.set(k, describe(k, photos));
  const here = $$('.hang', hangs), rest = [...info.values()].filter((s) => !NEVER.has(s.k) && !here.some((e) => e.dataset.s === s.k)), html = []; let last = info.get(here[here.length - 1].dataset.s)?.f, tall = 0, wide = 0;
  while (rest.length) {
    const [s] = rest.splice(Math.max(0, rest.findIndex((x) => x.f !== last)), 1), r = s.p.w / s.p.h, i = here.length + html.length, [h, y, g] = r > 1 ? WIDE[wide++ % WIDE.length] : TALL[tall++ % TALL.length]; last = s.f;
    html.push(`<li class="hang" data-s="${esc(s.k)}" data-f="${s.f}${i < MAX ? ' all' : ''}"${i < MAX ? '' : ' hidden'} style="--r:${r.toFixed(4)};--h:${h};--y:${y};--g:${g};--m:${(0.75 + ((i * 37) % 10) / 16).toFixed(2)};--n:${Math.min(i, 7)}"><button type="button" class="print">${imgTag(s.p, `(max-width: 899px) 60vw, ${Math.round(h * 7.4 * r)}px`, [s.what, s.sub].filter(Boolean).join(', '))}</button><p class="label" aria-hidden="true"><b>${esc(s.what)}</b><span>${esc(s.sub)}</span></p></li>`);
  }
  hangs.insertAdjacentHTML('beforeend', html.join('')); measure();
}
const wall = { it: [], a: 0, va: 0, v: 0, x: 0, lx: 0.46, ly: 0.14, tx: 0.46, ty: 0.14, raf: 0, last: 0 };
function measure() {
  const box = wallEl.getBoundingClientRect(), sc = scroller().scrollLeft;
  wall.it = hung().map((e) => { const r = $('.print', e).getBoundingClientRect(); return { e, x: r.left - box.left + sc + r.width / 2, y: r.top - box.top + r.height / 2 }; });
  wall.w = box.width; wall.h = box.height; wall.x = sc; light();
}
function light() { // soft shadows fall away from the lamp
  const lx = wall.lx * wall.w, ly = wall.ly * wall.h, sc = scroller().scrollLeft;
  wallEl.style.setProperty('--lx', `${lx.toFixed(0)}px`); wallEl.style.setProperty('--ly', `${ly.toFixed(0)}px`);
  for (const i of wall.it) { const x = i.x - sc; if (x < -400 || x > wall.w + 400) continue; i.e.style.setProperty('--dx', Math.max(-30, Math.min(30, (x - lx) * 0.045)).toFixed(1)); i.e.style.setProperty('--dy', Math.max(6, Math.min(36, (i.y - ly) * 0.06 + 6)).toFixed(1)); }
}
function tick(now) { // the prints are pendulums: pushing the wall makes them sway and settle
  const dt = Math.min(0.034, (now - wall.last) / 1000 || 0.016), x = scroller().scrollLeft, v = (x - wall.x) / dt; wall.last = now; wall.x = x;
  wall.va += (v - wall.v) * -0.0032 - (wall.a * 27 + wall.va * 2.2) * dt; wall.v = v; wall.a = Math.max(-2.2, Math.min(2.2, wall.a + wall.va * dt));
  wall.lx += (wall.tx - wall.lx) * 0.09; wall.ly += (wall.ty - wall.ly) * 0.09;
  hangs.style.setProperty('--a', wall.a.toFixed(3)); light();
  if (Math.abs(v) > 1 || Math.abs(wall.a) > 0.012 || Math.abs(wall.va) > 0.05 || Math.abs(wall.tx - wall.lx) + Math.abs(wall.ty - wall.ly) > 0.002) wall.raf = requestAnimationFrame(tick);
  else { wall.raf = wall.a = wall.va = wall.v = 0; hangs.style.setProperty('--a', 0); }
}
const wake = () => { if (calm.matches) return light(); if (!wall.raf) { wall.last = performance.now(); wall.raf = requestAnimationFrame(tick); } };
let moved = 0;
for (const s of [track, hangs]) s.addEventListener('scroll', () => { moved = Date.now(); wake(); }, { passive: true });
wallEl.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const b = wallEl.getBoundingClientRect(); wall.tx = (e.clientX - b.left) / b.width; wall.ty = Math.min(0.8, (e.clientY - b.top) / b.height); wake(); });
{ // pull the wall sideways with the mouse
  let down = null, pulled = false;
  track.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { down = { x: e.clientX, s: track.scrollLeft }; pulled = false; } });
  addEventListener('pointermove', (e) => { if (!down) return; const d = e.clientX - down.x; if (Math.abs(d) > 6) { pulled = true; track.classList.add('drag'); } if (pulled) track.scrollLeft = down.s - d; });
  addEventListener('pointerup', () => { down = null; if (pulled) setTimeout(() => { pulled = false; track.classList.remove('drag'); }); });
  track.addEventListener('click', (e) => { if (pulled) { e.stopPropagation(); e.preventDefault(); } }, true);
}
const pan = (d) => scroller().scrollBy({ left: d * scroller().clientWidth * 0.72, behavior: calm.matches ? 'auto' : 'smooth' });
$('#wPrev').onclick = () => pan(-1); $('#wNext').onclick = () => pan(1);

/* the photos change by themselves: one that hangs out of sight is let down in front of one in view, and the two change places */
const since = new Map(), stopBtn = $('#wStop'); let still = false, beat = 0;
const quiet = () => still || calm.matches || document.hidden || navigator.connection?.saveData || shot.open || Date.now() - moved < 1800 || track.classList.contains('drag') || wallEl.getBoundingClientRect().top < -hangs.clientHeight * 0.5;
function change() {
  const all = hung().map((e) => { const r = $('.print', e).getBoundingClientRect(); return { e, r: +e.style.getPropertyValue('--r'), on: (Math.min(r.right, innerWidth) - Math.max(r.left, 0)) / r.width }; });
  const last = (k) => since.get(k) || 0, what = (x) => info.get(x.e.dataset.s)?.what, seen = all.filter((x) => x.on > 0.45);
  const a = seen.filter((x) => !x.e.matches(':hover, :focus-within')).sort((x, y) => last(x.e) - last(y.e))[0]; if (!a) return; // never the one somebody is looking at
  const names = seen.filter((x) => x !== a).map(what), same = (x) => names.includes(what(x));
  const b = all.filter((x) => x.on <= 0 && Math.abs(x.r - a.r) < 0.03).sort((x, y) => same(x) - same(y) || last(x.e.dataset.s) - last(y.e.dataset.s))[0]; if (!b) return;
  const im = $('img', b.e), k = b.e.dataset.s; im.loading = 'eager';
  im.decode().then(() => { if (!quiet() && b.e.dataset.s === k && !b.e.hidden && !a.e.hidden) hangOver(a.e, b.e); }, () => {});
}
function hangOver(a, b) { // place, size and wires stay, the photo and its label move
  $('.under', a)?.remove(); $('.under', b)?.remove();
  const old = $('.print', a).cloneNode(true), was = [...a.children], next = [...b.children], now = Date.now(); old.classList.add('under'); old.inert = true;
  since.set(a, now).set(a.dataset.s, now).set(b.dataset.s, now); for (const x of ['s', 'f']) [a.dataset[x], b.dataset[x]] = [b.dataset[x], a.dataset[x]];
  a.replaceChildren(old, ...next); b.replaceChildren(...was); const n = next[0];
  n.animate([{ translate: `0 ${-n.offsetTop - n.offsetHeight - 40}px`, easing: 'cubic-bezier(.3,.05,.2,1)' }, { translate: '0 0' }], 1250).finished.catch(() => {}).then(() => old.remove());
  old.animate([{}, { boxShadow: '0 0 0 0 rgb(26 26 46 / 0), 0 0 0 0 rgb(26 26 46 / 0)' }], { duration: 450, delay: 650, fill: 'forwards' });
  a.animate([{ rotate: '0deg', easing: 'ease-out' }, { rotate: '.5deg', easing: 'ease-in-out' }, { rotate: '-.28deg', easing: 'ease-in-out' }, { rotate: '0deg' }], { duration: 1200, delay: 900 });
  $('.label', a).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, delay: 600, fill: 'backwards' });
}
const turnOn = (ms) => { clearTimeout(beat); beat = setTimeout(() => { if (!quiet()) change(); turnOn(4200); }, ms); };
stopBtn.onclick = () => { still = !still; stopBtn.classList.toggle('still', still); stopBtn.setAttribute('aria-label', (stopBtn.title = still ? stopBtn.dataset.play : stopBtn.dataset.stop)); if (!still) { moved = 0; turnOn(500); } };

async function rehang(f) { // take away what does not belong, slide the rest together, let new prints down
  if (f === filter) return; filter = f; const fits = (e) => e.dataset.f.split(' ').includes(f), all = $$('.hang', hangs), smooth = !calm.matches;
  if (smooth) await Promise.all(all.filter((e) => !e.hidden && !fits(e)).map((e) => e.animate(...LIFT).finished));
  if (filter !== f) return; // a second filter was tapped meanwhile
  const was = new Map(hung().map((e) => [e, e.getBoundingClientRect().left]));
  all.filter(fits).forEach((e, n) => e.style.setProperty('--n', Math.min(n, 7)));
  all.forEach((e) => { e.getAnimations().forEach((a) => a.cancel()); e.hidden = !fits(e); });
  scroller().scrollTo({ left: 0, behavior: 'instant' }); measure();
  if (smooth) for (const { e } of wall.it) if (was.has(e)) e.animate([{ translate: `${was.get(e) - e.getBoundingClientRect().left}px 0` }, { translate: '0 0' }], { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
$('#filters').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { choose(b); data.then(() => rehang(b.dataset.f)); } });

/* ---------- a print taken off the wall ---------- */
let open = null;
function setBig(p) { $('#shotWhere').textContent = spot(p, ''); big.style.backgroundImage = `url("${url(p, 640)}")`; big.src = url(p, 1440); big.alt = `${$('#shotName').textContent}, ${$('#shotWhere').textContent}`; big.style.setProperty('--r', p.w / p.h); $$('#thumbs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === p.id)); }
function fly(from, back) { const to = big.getBoundingClientRect(), f = [{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width})` }, { transform: 'none' }]; return big.animate(back ? f.reverse() : f, { duration: back ? 380 : 560, easing: 'cubic-bezier(.2,.8,.2,1)', fill: back ? 'forwards' : 'none' }).finished; }
function takeOff(li) {
  const s = info.get(li.dataset.s); if (!s) return; open = li; const ids = [s.p, ...shoots.get(s.k).filter((p) => p !== s.p && !ALONE.has(s.k))], row = s.kind && $(`#prices [data-kind=${s.kind}]`);
  $('#shotName').textContent = s.what;
  $('#thumbs').innerHTML = ids.map((p, n) => `<button type="button" data-id="${esc(p.id)}" style="--r:${(p.w / p.h).toFixed(4)}">${imgTag(p, '120px', `${s.what} ${n + 1}`)}</button>`).join('');
  $('#shotMore').hidden = ids.length < 2; $('#shotCost').hidden = !row; if (row) $('#shotCost').innerHTML = `<b>${esc($('.n', row).textContent)}</b><span>${$('.f', row).innerHTML}</span><span>${$('.p', row).innerHTML}</span>`; // the row's own markup: it may hold the two prices of the turn of the year
  $('#shotBook').href = `https://booking.studio-mean.com/?lang=${LANG}${s.kind ? `&g=${TILE[s.kind] || s.kind}` : ''}`; setBig(s.p);
  const r = $('.print:not(.under)', li).getBoundingClientRect(); shot.classList.remove('out'); shot.showModal(); shot.scrollTop = 0; li.classList.add('off');
  if (!calm.matches) fly(r);
}
async function putBack() {
  if (!open) return; const li = open, el = $('.print:not(.under)', li); open = null;
  if (!calm.matches) { shot.classList.add('out'); shot.scrollTop = 0; setBig(info.get(li.dataset.s).p); await fly(el.getBoundingClientRect(), true); }
  shot.close(); el.focus({ preventScroll: true });
}
shot.addEventListener('close', () => { open = null; big.getAnimations().forEach((a) => a.cancel()); $$('.off').forEach((x) => x.classList.remove('off')); });
shot.addEventListener('cancel', (e) => { e.preventDefault(); putBack(); });
hangs.addEventListener('click', (e) => { const p = e.target.closest('.print'); if (p) data.then(() => takeOff(p.parentElement)); });
$('#thumbs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; setBig(shoots.get(open.dataset.s).find((p) => p.id === b.dataset.id)); shot.scrollTop = 0; if (!calm.matches) big.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], 260); });
$('#shotClose').onclick = putBack;

/* ---------- prices: the photo beside the list changes, and travels along to the next page ---------- */
const side = $('#side');
function hangSide(a) {
  if (phone.matches || side.dataset.k === a.dataset.kind) return; side.dataset.k = a.dataset.kind; const old = $$('.hang', side), im = $('.tn img', a);
  side.insertAdjacentHTML('beforeend', `<div class="hang fix">${im ? '<div class="print"></div>' : a.dataset.kind === 'cp' ? '<div class="print chips"></div>' : '<div class="mm"><i>35 mm</i><i>45 mm</i></div>'}<p class="label"><b>${esc($('.n', a).textContent)}</b></p></div>`);
  if (im) { const c = im.cloneNode(); c.sizes = '440px'; c.loading = 'eager'; $('.print', side.lastElementChild).append(c); }
  old.forEach((o) => (calm.matches ? o.remove() : o.animate(...LIFT).finished.then(() => o.remove())));
}
for (const ev of ['pointerover', 'focusin']) $('.kinds').addEventListener(ev, (e) => { const a = e.target.closest('[data-kind]'); if (a) hangSide(a); });
$('.kinds').addEventListener('click', (e) => { const a = e.target.closest('[data-kind]'), im = a && (phone.matches ? $('.tn img', a) : $('.hang:last-child .print', side)); if (im) { im.style.viewTransitionName = 'print'; setTimeout(() => { im.style.viewTransitionName = ''; }, 3000); } });

/* ---------- when will I get my photos ---------- */
const SPAN = 54, X = (n) => `${((n / SPAN) * 100).toFixed(3)}%`; // the line shows 54 days to scale
const days = []; for (let d = add(TODAY, 1); days.length < 12; d = add(d, 1)) if (!closed(d)) days.push(d);
let day = days[3];
$('#days').innerHTML = days.map((d) => `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-d="${d}" aria-label="${full(d)}"><span>${WEEKDAY.format(at(d))}</span><b>${at(d).getDate()}</b><span>${MONTH.format(at(d))}</span></button>`).join('');
function drawPlan() {
  const wait = +$('#wait').value, p = plan(day, wait, $('#fast').checked), a = diff(day, p.all), f1 = diff(day, p.from), f2 = Math.max(diff(day, p.to), f1 + 0.9);
  $('#d0').textContent = full(day); $('#d1').textContent = T.by(full(p.all)); $('#d2').textContent = T.wait(wait); $('#d3').textContent = T.exp(p.from === p.to ? full(p.from) : SPANF.formatRange(at(p.from), at(p.to)));
  $('#wait').setAttribute('aria-valuetext', T.wait(wait)); $('#axis').style.setProperty('--from', X(a)); $('#axis').style.setProperty('--len', X(21));
  $('#leads').innerHTML = [0, a, a + wait, (f1 + f2) / 2].map((n, i) => `<line x1="${i * 25 + 0.05}%" y1="0" x2="${X(n)}" y2="100%"${i === 2 ? ' class="you"' : ''}></line>`).join('');
  $('#marks').innerHTML = `<i class="node" style="left:0"></i><i class="node" style="left:${X(a)}"></i><i class="band" style="left:${X(f1)};width:${X(f2 - f1)}"></i>${Array.from({ length: SPAN - 2 }, (_, n) => add(day, n + 1)).filter((d) => at(d).getDate() === 1).map((d) => `<span style="left:${X(diff(day, d))}">${MONTHL.format(at(d))}</span>`).join('')}`;
}
$('#days').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) { day = b.dataset.d; choose(b); drawPlan(); } });
$('#when').addEventListener('input', drawPlan);
choose($(`#days [data-d="${day}"]`)); drawPlan(); $('#when').classList.add('live');

/* ---------- backdrop rolls ---------- */
$('#rolls').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]'), st = $('#stage'), old = $$('.paper', st); if (!b || b.getAttribute('aria-checked') === 'true') return; choose(b);
  const c = $('i', b).style.getPropertyValue('--c'), im = $('img', old[old.length - 1]).cloneNode(), now = document.createElement('div'); now.className = 'paper'; now.style.background = c; st.style.setProperty('--c', c);
  im.srcset = im.srcset.replace(/sm_\w+(?=\.jpg)/g, b.dataset.p); im.src = im.src.replace(/sm_\w+(?=\.jpg)/, b.dataset.p); im.loading = 'eager'; now.append(im); st.append(now);
  if (calm.matches) return old.forEach((o) => o.remove());
  now.animate([{ transform: 'translateY(-101%)' }, { transform: 'none' }], { duration: 950, easing: 'cubic-bezier(.22,.9,.24,1)' }).finished.then(() => old.forEach((o) => o.remove()));
  im.animate([{ opacity: 0 }, { opacity: 0, offset: 0.62 }, { opacity: 1 }], { duration: 1500, easing: 'ease-out' });
});

/* ---------- the way to the studio ---------- */
let run = null;
function walk() { const p = $('#wayPath'), c = $('#way .me'); if (calm.matches) return; const n = p.getTotalLength(), t0 = performance.now(), me = (run = {}); p.style.strokeDasharray = n; (function go(now) { if (run !== me) return; const k = Math.min(1, Math.max(0, now - t0) / 3600), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, q = p.getPointAtLength(n * e); p.style.strokeDashoffset = n * (1 - e); c.setAttribute('cx', q.x); c.setAttribute('cy', q.y - 2); if (k < 1) requestAnimationFrame(go); else p.style.strokeDasharray = ''; })(t0); }
$('#again').onclick = walk;
const wayIn = new IntersectionObserver(([e]) => { if (e.isIntersecting) { wayIn.disconnect(); walk(); } }, { threshold: 0.6 }); wayIn.observe($('#way'));

/* ---------- start ---------- */
new IntersectionObserver(([e]) => document.body.classList.toggle('scrolled', !e.isIntersecting), { rootMargin: '-120px 0px 0px' }).observe(wallEl);
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(measure, 150); });
$('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) $('#nav').hidePopover?.(); });
measure(); addEventListener('load', measure);
const data = fetch(`${BASE}portfolio-data.json`).then((r) => r.json()).then((d) => { for (const p of d.photos) if (p.w && p.h && p.name) { const k = p.id.slice(3, 16); shoots.has(k) ? shoots.get(k).push(p) : shoots.set(k, [p]); } fill(); turnOn(3600); });
data.catch((e) => console.error(e)); // without the list the three prints in the page stay
primeBookingApi();

/* 예약 페이지로 갈 낌새가 보이면 Apps Script 를 미리 깨운다.
   실측(2026-08-27): booking API 는 콜드 34.6초 / 웜 6초다. 2MB 스크립트라 요청당 4초는 고정 비용이고,
   콜드만은 미리 두드려 없앨 수 있다. 홈페이지에서 예약 링크에 손이 가는 순간 예열해 두면
   실제로 도착했을 땐 이미 웜이다.

   ⚠️ 페이지 로드마다 보내지 않는다 — Apps Script 는 동시 실행 한도가 있어(30) 구경만 하는 방문자까지
   호출하면 진짜 예약자를 밀어낼 수 있다. '갈 것 같은 사람'에게만, 페이지당 한 번만 보낸다.
   실패는 조용히 무시한다: 예열 때문에 링크 이동이 막히면 본말전도다. */
function primeBookingApi() {
  const links = document.querySelectorAll('a[href*="booking.studio-mean.com"]');
  if (!links.length || typeof fetch !== 'function') return;
  const API = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
  let sent = false;
  const prime = () => {
    if (sent) return;
    sent = true;
    try {
      fetch(`${API}?api=warmup&_ts=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', keepalive: true })
        .catch(() => {});
    } catch { /* ignore */ }
  };
  links.forEach((a) => {
    a.addEventListener('mouseenter', prime, { once: true, passive: true });
    a.addEventListener('touchstart', prime, { once: true, passive: true });
    a.addEventListener('focus', prime, { once: true, passive: true });
  });
}
