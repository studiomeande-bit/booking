/* 예약 확인 페이지(메일 링크 ?ref=<row:N:token>) — 흰 벽 2027-01-01.
   맨 위에 '지금 할 일' 하나, 그 아래 진행 순서. 단계 판단은 steps.js, 말은 text.js, 날짜는 shared/dates.js.
   변경·취소는 서버가 준 서명 링크로 간다. 서버 응답은 booking-status(getBookingStatusForCustomer_). */
import { calm, pen, stroke, swingOnScroll } from '../../shared/wall.js';
import { berlinToday, dayText, isYmd, momentText, spanText, timeText } from '../../shared/dates.js';
import { escapeHtml as esc } from '../../shared/utils.js';
import { icon, sheet, stack, tilePicture } from '../wall.js';
import { depositDue, isPast, rowsOf, stateOf } from './steps.js';
import { BEFORE, RAIN, T } from './text.js';

const API = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
const query = new URLSearchParams(location.search), ref = (query.get('ref') || '').trim();
const KNOWN = ['ko', 'en', 'de'];
const known = (l) => (KNOWN.includes(l) ? l : '');
const $ = (id) => document.getElementById(id);

/* 메일 링크에는 언어가 없다 — 예약을 읽기 전에는 브라우저 언어, 읽은 뒤에는 예약 언어. 주소의 lang 과 손님이 누른 것이 이긴다 */
let chosen = !!known((query.get('lang') || '').toLowerCase());
let lang = chosen ? query.get('lang').toLowerCase() : known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en';
let d = null, state = '', today = berlinToday(), failed = '', rain = null, messages = null, drawn = false, filmJump = location.hash === '#film';

const say = (s) => esc(s).replace(/E-Mail|\d\d:\d\d/g, '<span class="nb">$&</span>');   // 줄 끝에서 'E-', 사파리에서 '14:' 로 갈라지지 않게
const euro = (v) => { const n = (Math.round((Number(v) || 0) * 100) / 100).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: Number(v) % 1 ? 2 : 0 }); return lang === 'de' ? `${n} €` : `€${n}`; };
const outside = () => ['snap', 'wed', 'biz', '마이리얼트립'].includes(d.itemGroup);   // 출장 촬영 — 스튜디오 길 안내가 아니라 그 장소
const mapOf = () => (outside() ? (d.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.location)}` : '') : d.mapUrl || '');
const show = (id, html) => { $(id).hidden = !html; if (html !== undefined) $(id).innerHTML = html; };
const get = (api) => fetch(`${API}?api=${api}&ref=${encodeURIComponent(ref)}&_ts=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json());
const post = (api, data) => fetch(`${API}?api=${api}`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ requestId: `thr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`, data: { ref, ...data } }) }).then((r) => r.json());

/* ---------- 지금 할 일 ---------- */
function nowHtml() {
  const t = T[lang], p = d.selectProgress || {}, e = d.est || {}, r = d.retouch || {}, due = depositDue(d) || {};
  const later = (ymd) => (isYmd(ymd) && ymd >= today ? dayText(ymd, lang) : '');   // 지난 날짜를 약속처럼 적지 않는다
  const link = { deposit: d.canResend && '#resend', prep: d.prep && d.prep.url, today: mapOf(), postponed: d.rescheduleUrl, cancelled: `/?lang=${lang}`, lapsed: `/?lang=${lang}`, choose: d.selectUrl, retouching: d.selectUrl, finished: d.reviseUrl, pickup: d.pickupUrl, booked: d.pickupUrl }[state] || '';
  const [title, text, button] = t.now[state]({
    deposit: euro(d.deposit), by: { deposit: later(due.by), sorting: later(e.originalBy), video: later(e.videoBy), retouching: later(r.retouchBy), choose: later(p.deadline), late: dayText(p.deadline, lang) }[state] || '',
    held: dayText(due.held, lang), survey: !!d.prep, outside: outside(), place: d.location, link: !!link, mail: p.deliveryMethod === 'mail', on: dayText((p.retouchSentAt || '').slice(0, 10), lang),
    span: later(r.retouchTo) ? spanText(r.retouchFrom, r.retouchTo, lang) : '', time: timeText(d.time, lang),
    moment: state === 'booked' ? momentText(p.pickupAt.slice(0, 10), p.pickupAt.slice(11, 16), lang) : momentText(d.date, d.time, lang)
  });
  const quiet = ['retouching', 'booked', 'cancelled', 'lapsed', 'finished'].includes(state) ? 'ghost-btn' : 'btn';   // 꼭 해야 하는 일만 검은 단추
  const act = !button || !link ? '' : link === '#resend' ? `<button type="button" class="${quiet}" data-resend>${esc(button)}</button>` : `<a class="${quiet}" href="${esc(link)}"${state === 'today' ? ' target="_blank" rel="noopener"' : ''}>${esc(button)}</a>`;
  return `<h1 tabindex="-1">${esc(title)}</h1>${text ? `<p>${say(text)}</p>` : ''}${act}<p class="said" role="status"></p>`;
}

/* ---------- 레일에 건 사진, 이름표 ---------- */
function photoKey() {
  const id = d.productId || '', g = d.itemGroup;
  if (g === 'pass' || id === 'cp') return g === 'pass' ? 'pass' : 'cp';
  if (id === 'hd') return 'snap_hd';
  if (id === 'sib' || /^bd/.test(id)) return id === 'sib' ? 'sib' : 'baby';
  return { prof: 'prof', stud: 'stud', snap: 'snap', 마이리얼트립: 'snap', wed: 'wed', biz: 'b2b' }[g] || 'prof';
}
function tagHtml() {
  const t = T[lang], n = parseInt(d.people, 10), time = timeText(d.time, lang);
  const date = d.date ? `<p class="tag-date">${esc(dayText(d.date, lang, true))}${time ? `<br>${esc(time)}` : ''}${isPast(d, today) || ['cancelled', 'lapsed', 'postponed'].includes(state) ? '' : pen('loop')}</p>` : '';
  return `${date}<p>${esc(d.product)}</p>${n ? `<p class="soft">${esc(t.count(n) === String(n) ? `${n} ${n === 1 ? { de: 'Person', en: 'person' }[lang] : { de: 'Personen', en: 'people' }[lang]}` : t.count(n))}</p>` : ''}`;
}

/* ---------- 진행 순서 ---------- */
const TICK = '<svg class="pen tick" viewBox="0 0 34 30" aria-hidden="true"><path d="M3 17C7 20 10 24 13 28 17 18 23 9 32 2"/></svg>';
function stepsHtml(rows) {
  const t = T[lang], w = t.when, p = d.selectProgress || {}, e = d.est || {}, r = d.retouch || {}, key = photoKey(), set = ['pass', 'cp'].includes(key) ? 'prof' : key;
  const day = (s) => dayText(String(s || '').slice(0, 10), lang), by = (ymd) => (isYmd(ymd) ? w.by(day(ymd)) : '');
  const fast = !!(r.express || e.express), hand = p.deliveryMethod === 'mail' ? 'mail' : 'pickup';
  const view = {
    shoot: () => [icon('cam'), t.row.shoot, momentText(d.date, d.time, lang)],
    pre: (done) => [stack(set, 3), t.row.pre, done ? w.sent : w.evening],
    all: (done) => [sheet(set), t.row.all, done ? w.sent : by(e.originalBy) || w.mailLink],
    pick: (done) => [sheet(set, true), t.row.pick, done && p.submittedAt ? w.picked(day(p.submittedAt)) : done ? w.past : by(p.deadline) || w.pickLater],
    fin: (done) => [stack(set, 3), t.row.fin, p.revisionRequested ? w.redo : done ? (p.retouchSentAt ? w.sentOn(day(p.retouchSentAt)) : w.sent) : r.retouchTo >= today ? spanText(r.retouchFrom, r.retouchTo, lang) : r.retouchBy >= today ? by(r.retouchBy) : p.submittedAt ? w.mailLink : fast ? w.finFast : w.fin],
    hand: (done) => [hand === 'mail' ? icon('mail') : stack(set, 2), t.row[hand], done ? (hand === 'mail' ? w.sent : w.got) : hand === 'mail' ? w.hand : state === 'booked' ? momentText(p.pickupAt.slice(0, 10), p.pickupAt.slice(11, 16), lang) : state === 'pickup' ? w.choose : w.hand],
    video: (done) => [`<i class="reel${d.est.way === 'portrait' ? ' tall' : ''}"></i>`, t.row.video, done ? w.sent : by(e.videoBy)],
    reel: (done) => ['<i class="reel tall"></i>', t.row.reel, done ? w.sent : by(e.reelBy)]
  };
  return rows.map(({ key: k, done, now }) => {
    const [pic, name, when] = view[k](done);
    return `<li class="${done ? 'done' : now ? 'next' : ''}"${now ? ' aria-current="step"' : ''}><span class="pic">${pic}${done ? TICK : ''}</span><div><b>${esc(name)}</b><strong>${esc(when)}</strong></div></li>`;
  }).join('');
}

/* ---------- 예약 내용과 금액 ---------- */
function detailsHtml() {
  const t = T[lang], n = parseInt(d.people, 10), due = depositDue(d), gone = ['cancelled', 'lapsed'].includes(state);
  const row = (k, v, more) => (v ? `<div><dt>${esc(k)}</dt><dd>${esc(v)}${more ? `<br><span class="soft">${esc(more)}</span>` : ''}</dd></div>` : '');
  const place = d.location || (outside() ? (gone || isPast(d, today) ? '' : t.placeLater) : t.studio);
  const money = Number(d.total) > 0 ? row(t.total, euro(d.total))
    + (Number(d.deposit) > 0 && (d.depositPaid || due) && !gone ? row(t.deposit, euro(d.deposit), d.depositPaid ? t.paid : t.open) : '')
    + (Number(d.balance) > 0 && !gone ? row(t.balance, euro(d.balance), d.balancePaid ? t.paid : isPast(d, today) ? t.rest : t.onDay) : '') : '';
  return `<h2>${esc(t.details)}</h2><dl class="rev">${row(t.name, d.name)}${row(t.product, d.product)}${row(t.extras, (d.options || []).join('\n'))}${n ? row(t.people, t.count(n)) : ''}${row(t.place, place)}${row(t.note, d.requestMemo)}${money}</dl>`
    + (d.canResend && state !== 'deposit' ? `<button type="button" class="text-btn" data-resend>${esc(t.resend)}</button><p class="said" role="status"></p>` : '');
}

/* ---------- 촬영 전 확인, 오시는 길, 변경 ---------- */
const upcoming = () => ['checking', 'deposit', 'held', 'prep', 'ready', 'today', 'moving'].includes(state);
function beforeHtml() {
  const t = T[lang], list = (BEFORE[d.home ? 'home' : d.itemGroup === '마이리얼트립' ? 'snap' : d.itemGroup] || BEFORE.other)[lang];
  return `<h2>${esc(t.before)}</h2><ul class="list">${list.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>${d.prep && d.prep.done ? `<a class="ghost-btn" href="${esc(d.prep.url)}">${esc(t.survey)}</a>` : ''}`;
}
function wayHtml() {
  const t = T[lang], map = mapOf();
  /* 길 안내는 서버가 메일과 같은 글로 준다(우리 서버의 HTML). 메일용 첫 줄 제목과 지도 줄은 이 화면에 따로 있어 뺀다 */
  const text = outside() ? `<p>${esc(d.home ? d.location : d.location || t.meetLater)}</p>${d.home ? '' : `<p>${esc(d.location ? t.meetEarly : '')}</p>`}`
    : String((d.directions && (d.directions[lang] || d.directions.ko)) || '').replace(/^\s*<b>[^<]*<\/b>\s*<br>/, '').replace(/<a [^>]*>[^<]*Google Maps<\/a>\s*(<br>)?/, '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]\s?/gu, '');
  return `<h2>${esc(outside() ? t.meet : t.way)}</h2><div class="way">${text}</div>${map ? `<a class="ghost-btn" href="${esc(map)}" target="_blank" rel="noopener">${esc(t.map)}</a>` : ''}`;
}
function changeHtml() {
  const t = T[lang], can = d.canManage && (d.rescheduleUrl || d.cancelUrl), a = (href, text) => (href ? `<a class="ghost-btn" href="${esc(href)}">${esc(text)}</a>` : '');
  const withdraw = d.canWithdraw ? a(`/widerruf/?ref=${encodeURIComponent(ref)}&lang=${lang}`, t.withdraw) : '';   // § 356a BGB — 촬영 뒤에도 늘 보인다
  if (!can && !withdraw) return '';
  const head = can || upcoming() ? `<h2>${esc(t.change)}</h2><p class="fine">${say(can ? t.changeIntro : t.noChange)}</p>` : '';
  return `${head}<div class="acts">${can ? a(d.rescheduleUrl, t.move) + a(d.cancelUrl, t.cancel) : ''}${withdraw}</div>`;
}

/* ---------- 야외 촬영 비 예보: 예약을 다 보여 준 뒤에 묻는다 — 날씨 서버가 느려도 예약 확인에는 지장이 없다 ---------- */
const daysTo = () => (new Date(`${d.date}T12:00:00`) - Date.now()) / 864e5;
function loadRain() {
  if (!(daysTo() > -1 && daysTo() < 4) || !['확정됨', '변경대기'].includes(d.status)) return;
  get('booking-rain').then((res) => { rain = (res && res.ok && res.data && res.data.rain) || null; if (rain) show('rain', rainHtml()); }).catch(() => {});
}
function rainHtml() {
  if (!rain || !rain.hours || !rain.hours.length) return '';
  const L = RAIN[lang], at = String(rain.at).match(/\d+/g).map(Number);
  const more = rain.level === 'rain' ? [L.move + (d.rescheduleUrl && d.status === '확정됨' ? ` ${L.now}` : ''), rain.snow ? '' : L.light] : [daysTo() > 1.5 ? L.later : ''];
  const cells = (tag, text) => rain.hours.map((x) => `<${tag} class="${x.p >= 60 ? 'wet' : x.p >= 30 ? 'damp' : ''}${x.on ? ' on' : ''}">${text(x)}</${tag}>`).join('');
  return `<h2>${esc(L.title)}</h2><p class="rain-say">${esc(L[rain.level][rain.snow ? 1 : 0] || L[rain.level][0])}</p>`
    + `<table class="rain-hours"><caption>${esc(L.chance)}</caption><tr>${cells('th', (x) => esc(L.hour(x.h)))}</tr><tr>${cells('td', (x) => `${Number(x.p)}%`)}</tr></table>`
    + more.filter(Boolean).map((s) => `<p class="rain-more">${esc(s)}</p>`).join('')
    + `<p class="fine rain-more">${esc(`${L.key} ${rain.near ? `${L.near} ` : ''}${L.src(at[1], at[2], at[3])}`)}</p>`;
}

/* ---------- 그리기 ---------- */
function labels() {
  const t = T[lang];
  document.documentElement.lang = lang; document.title = `${t.title} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const on = b.dataset.lang === lang; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  $('waiting').textContent = t.loading; $('retry').textContent = t.retry; $('retry').hidden = failed !== 'off';
  $('failTitle').textContent = failed === 'off' ? t.offTitle : t.errTitle; $('failText').textContent = failed === 'off' ? t.offText : t.errText;
  $('foot').textContent = t.foot; $('footWay').textContent = t.footWay;
  $('talkTitle').textContent = t.talk; $('talkIntro').textContent = t.talkIntro; $('talkText').placeholder = t.talkPlace; $('talkText').setAttribute('aria-label', t.talkPlace); $('talkSend').textContent = t.send; $('talkSaid').textContent = '';
}
function render() {
  const t = T[lang];
  labels();
  $('waiting').hidden = true; $('failed').hidden = !failed; $('page').hidden = !!failed || !d;
  if (failed || !d) return;
  today = berlinToday(); state = stateOf(d, today); document.body.dataset.state = state;
  const rows = rowsOf(d, state, today), up = upcoming();
  if (!drawn) $('hung').innerHTML = tilePicture(photoKey());
  $('tag').innerHTML = tagHtml(); $('now').innerHTML = nowHtml();
  show('rain', rainHtml());
  const plain = d.itemGroup === 'pass' || d.productId === 'cp' ? t.plain : d.itemGroup === 'biz' ? t.agree : '';
  show('steps', rows.length ? `<h2>${esc(t.steps)}</h2><ol class="plan">${stepsHtml(rows)}</ol>` : up && plain ? `<h2>${esc(t.steps)}</h2><p class="fine">${esc(plain)}</p>` : '');
  show('details', detailsHtml());
  show('before', up ? beforeHtml() : ''); show('way', up ? wayHtml() : ''); show('change', changeHtml());
  renderFilm(); renderTalk();
  const part = rows.length ? (rows.filter((r) => r.done).length + .5) / rows.length : up ? .5 : ['cancelled', 'lapsed', 'postponed'].includes(state) ? 0 : 1;
  requestAnimationFrame(() => $('rail').style.setProperty('--p', `${Math.min(100, Math.round(part * 100))}%`));
  if (!drawn) { drawn = true; draw(); }
}
/* 연필: 고른 날짜의 동그라미는 사진이 걸린 뒤에, 끝난 단계의 체크는 그 자리가 보일 때 차례로 긋는다 */
function draw() {
  stroke(document.querySelector('.tag-date .pen'), 900);
  const ticks = [...document.querySelectorAll('.pen.tick')];
  if (!ticks.length || calm.matches || !window.IntersectionObserver) return;
  new IntersectionObserver((seen, io) => { if (seen.some((x) => x.isIntersecting)) { io.disconnect(); ticks.forEach((k, i) => stroke(k, 150 + i * 220)); } }, { threshold: .25 }).observe($('steps'));
}
function renderFilm() {
  const film = d.film;
  $('filmBox').hidden = !(film && film.ask && window.smFilm && (upcoming() || film.choice));   // 끝난 촬영에는 새로 묻지 않는다 — 고른 것을 거두는 길만 남긴다
  if ($('filmBox').hidden) return;
  window.smFilm.mount($('filmBox'), { api: API, ref, where: 'status', lang, choice: film.choice, at: film.at, past: String(d.date || '') < today, tag: 'h2', onSaved: (choice) => { film.choice = choice; film.at = ''; } });
  if (filmJump) { filmJump = false; $('filmBox').scrollIntoView(); }   // 메일의 '바꾸기' 링크는 #film 으로 온다
}

/* ---------- 메시지 ---------- */
function renderTalk() {
  $('talk').innerHTML = (messages || []).map((m) => {
    const mine = m.direction !== 'studio', at = String(m.at || '');
    return `<div class="msg${mine ? ' mine' : ''}">${esc(m.message)}<small>${esc(`${mine ? T[lang].me : 'Studio mean'}, ${isYmd(at.slice(0, 10)) ? `${dayText(at.slice(0, 10), lang)} ${timeText(at.slice(11, 16), lang)}`.trim() : at}`)}</small></div>`;
  }).join('');
}
function loadTalk() {
  get('booking-messages').then((res) => { const r = res && (res.data || res); if (res && res.ok !== false && r && r.ok !== false) { messages = r.messages || []; renderTalk(); } }).catch(() => {});
}
function sendTalk() {
  const text = $('talkText').value.trim(), said = $('talkSaid');
  if (!text) { $('talkText').focus(); return; }
  $('talkSend').disabled = true; said.textContent = T[lang].sending;
  post('booking-message-send', { message: text }).then((res) => {
    const r = res && (res.data || res);
    if (!res || res.ok === false || !r || r.ok === false) { said.textContent = (lang === 'ko' && ((r && r.message) || (res && res.error && res.error.message))) || T[lang].talkFail; return; }   // 서버의 말은 한국어다
    $('talkText').value = ''; messages = r.messages || messages; renderTalk(); said.textContent = T[lang].talkSent;
  }).catch(() => { said.textContent = T[lang].talkFail; }).finally(() => { $('talkSend').disabled = false; });
}
function resend(button) {
  const said = button.nextElementSibling, t = T[lang];
  button.disabled = true; said.textContent = t.sending;
  post('booking-status-resend', {}).then((res) => {
    const r = (res && (res.data || res)) || {};
    said.textContent = r.ok ? t.resent : { cooldown: t.cooldown, no_email: t.noMail }[r.reason] || t.resendFail;
  }).catch(() => { said.textContent = t.resendFail; }).finally(() => { button.disabled = false; });
}

function load() {
  if (!ref) { failed = 'link'; render(); return; }
  get('booking-status').then((res) => {
    const r = res && (res.data || res);
    if (!res || res.ok === false || !r || r.ok === false) { failed = res && res.error && res.error.code === 'API_ERROR' ? 'off' : 'link'; render(); return; }
    d = r; failed = '';
    if (!chosen && known(d.lang)) lang = d.lang;
    render(); loadRain(); loadTalk();
    setInterval(() => { if (document.visibilityState === 'visible') loadTalk(); }, 45000);
  }).catch(() => { failed = 'off'; render(); });
}

document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; chosen = true; lang = b.dataset.lang; if (d || failed) render(); else labels(); });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-resend]'); if (b) resend(b); });
$('retry').addEventListener('click', () => { failed = ''; $('failed').hidden = true; $('waiting').hidden = false; labels(); load(); });
$('talkSend').addEventListener('click', sendTalk);
$('talkText').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') sendTalk(); });
labels(); swingOnScroll(); load();
