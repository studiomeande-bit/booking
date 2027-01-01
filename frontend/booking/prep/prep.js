/* 촬영 준비 설문(확정 메일의 단추, ?id=<row:N:token>) — 흰 벽 2027-01-01. 문항과 요약은 questions.js.
   꼭 답할 질문만 답하면 언제든 보낼 수 있다. 보내기 전의 답은 이 탭에만 남긴다 — 핀터레스트 주소를 복사하러 다녀와도 사라지지 않게. */
import { calm, pen, stroke, swingOnScroll } from '../../shared/wall.js';
import { momentText } from '../../shared/dates.js';
import { escapeHtml as esc } from '../../shared/utils.js';
import { tilePicture } from '../wall.js';
import { picked, questionsFor, summaryOf } from './questions.js';

const API = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
const query = new URLSearchParams(location.search), id = (query.get('id') || '').trim();
const SENT_REFS = /(?:원하는 컷|Shots I’d like|Wunschbilder): \S/;   // 예약 화면의 '원하시는 컷' 칸이 요청사항 끝에 붙이는 줄(booking.js refTag)
const AT = { ko: 1, en: 2, de: 3 }, REFS = ['ref1', 'ref2', 'ref3'], DRAFT = `prep:${id}`;
const known = (l) => (AT[l] ? l : '');
const $ = (i) => document.getElementById(i);

const T = {
  ko: {
    title: '촬영 준비 설문', h: '원하시는 사진을 알려 주세요.', lede: (n) => `고르기만 하시면 됩니다. 꼭 답하실 것은 ${n}개이고, 나머지는 건너뛰셔도 됩니다.`,
    again: '지난번에 보내신 답입니다. 고쳐서 다시 보내시면 됩니다.', rest: '여기부터는 건너뛰셔도 됩니다.', upTo: (n) => `${n}개까지`, many: '여러 개 가능', own: '직접 적기',
    refs: '원하시는 컷이 있나요?', refsHint: '인스타그램이나 핀터레스트에서 마음에 드는 사진을 찾아 링크를 붙여 넣어 주세요. 참고해서 장소와 빛에 맞게 찍겠습니다.', refsHad: '예약하실 때 보내신 링크는 받았습니다. 더 보여 주실 사진이 있으면 여기에 넣어 주세요.',
    refsBrowse: '@studio_mean 사진 보기', refsHow: '인스타그램에서는 게시물 아래 종이비행기를 누르면 ‘링크\u00a0복사’가 있습니다.', ref: (n) => `원하시는 컷 링크 ${n}`, note: '더 알려 주실 것이 있나요?',
    bar: (a, n) => `${n}개 중 ${a}개 답하셨습니다`, left: (n) => `꼭 답하실 것 ${n}개 남음`, ready: '지금 보내셔도 됩니다', send: '보내기', sending: '보내는 중',
    need: '하나 이상 골라 주세요.', badRef: '링크를 다시 확인해 주세요. 예: https://www.instagram.com/p/abc',
    done: '답변 잘 받았습니다.', doneText: '알려 주신 내용에 맞춰 준비하겠습니다. 바꾸고 싶으시면 같은 링크로 다시 들어와 고치시면 됩니다.', toBooking: '예약 확인 페이지 보기', edit: '답 고치기',
    fail: '보내지 못했습니다. 연결을 확인하고 다시 눌러 주세요. 적으신 내용은 그대로 있습니다.', close: '닫기', people: (n) => `${n}명`,
    loading: '설문을 불러오고 있습니다.', errTitle: '설문을 열 수 없습니다.', errText: '주소가 맞지 않거나 바뀌었습니다. 예약 확인 메일의 버튼을 다시 눌러 주세요.',
    unsupported: '이 촬영에는 준비 설문이 없습니다. 궁금하신 점은 이메일로 알려 주세요.', cancelled: '취소된 예약입니다. 궁금하신 점은 이메일로 알려 주세요.',
    offTitle: '연결되지 않았습니다.', offText: '인터넷 연결을 확인하고 다시 시도해 주세요.', retry: '다시 시도', foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.'
  },
  en: {
    title: 'Session questionnaire', h: 'Tell us what you have in mind.', lede: (n) => `Just tap your answers. Only ${n === 1 ? 'one question is' : 'two questions are'} required, so skip whatever you like.`,
    again: 'These are the answers you sent us. Change what you like and send them again.', rest: 'Everything from here on is optional.', upTo: (n) => `up to ${n}`, many: 'choose any', own: 'Add your own words',
    refs: 'Are there shots you’d like?', refsHint: 'Seen a photo you love on Instagram or Pinterest? Paste the link here. We’ll use it as inspiration and adapt it to the location and light.', refsHad: 'We have the links you sent when you booked. You can add more here.',
    refsBrowse: 'Browse @studio_mean', refsHow: 'On Instagram, tap the paper plane below the post, then “Copy link”.', ref: (n) => `Link to a shot you’d like ${n}`, note: 'Is there anything else we should know?',
    bar: (a, n) => `${a} of ${n} answered`, left: (n) => (n === 1 ? '1 required answer left' : `${n} required answers left`), ready: 'You can send it now', send: 'Send', sending: 'Sending',
    need: 'Please choose at least one.', badRef: 'Please check this link. Example: https://www.instagram.com/p/abc',
    done: 'Thank you. We have your answers.', doneText: 'We’ll prepare with them in mind. To change something, just open the same link again.', toBooking: 'View my booking', edit: 'Change my answers',
    fail: 'We couldn’t send your answers. Check your connection and tap Send again. Nothing you entered is lost.', close: 'Close', people: (n) => (Number(n) === 1 ? '1 person' : `${n} people`),
    loading: 'Loading the questionnaire.', errTitle: 'We can’t open this questionnaire.', errText: 'The link isn’t valid or has changed. Please use the button in your confirmation email again.',
    unsupported: 'There is no questionnaire for this session. If you have a question, please email us.', cancelled: 'This booking has been canceled. If you have a question, please email us.',
    offTitle: 'No connection.', offText: 'Check your internet connection and try again.', retry: 'Try again', foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.'
  },
  de: {
    title: 'Fragebogen zum Shooting', h: 'Erzählen Sie uns, was Sie sich vorstellen.', lede: (n) => `Antippen genügt. Nur ${n === 1 ? 'eine Frage ist' : 'zwei Fragen sind'} Pflicht, alles andere können Sie überspringen.`,
    again: 'Das sind Ihre bisherigen Antworten. Ändern Sie, was Sie möchten, und senden Sie sie noch einmal ab.', rest: 'Ab hier ist alles freiwillig.', upTo: (n) => `bis zu ${n}`, many: 'mehrere möglich', own: 'Selbst beschreiben',
    refs: 'Haben Sie Wunschbilder?', refsHint: 'Gefällt Ihnen ein Foto auf Instagram oder Pinterest? Fügen Sie hier den Link ein. Wir nehmen es als Inspiration und setzen es passend zu Ort und Licht um.', refsHad: 'Die Links aus Ihrer Buchung haben wir. Hier können Sie weitere ergänzen.',
    refsBrowse: '@studio_mean ansehen', refsHow: 'Auf Instagram: Tippen Sie unter dem Beitrag auf den Papierflieger, dann auf „Link kopieren“.', ref: (n) => `Link zum Wunschbild ${n}`, note: 'Möchten Sie uns noch etwas sagen?',
    bar: (a, n) => `${a} von ${n} beantwortet`, left: (n) => (n === 1 ? 'Noch 1 Pflichtfrage offen' : `Noch ${n} Pflichtfragen offen`), ready: 'Sie können jetzt absenden', send: 'Absenden', sending: 'Wird gesendet',
    need: 'Bitte wählen Sie mindestens eine Antwort.', badRef: 'Bitte prüfen Sie diesen Link. Beispiel: https://www.instagram.com/p/abc',
    done: 'Vielen Dank, Ihre Antworten sind da.', doneText: 'Wir bereiten uns damit auf Ihr Shooting vor. Wenn Sie etwas ändern möchten, öffnen Sie einfach denselben Link noch einmal.', toBooking: 'Meine Buchung ansehen', edit: 'Antworten ändern',
    fail: 'Das Senden hat nicht geklappt. Bitte prüfen Sie Ihre Verbindung und tippen Sie noch einmal auf „Absenden“. Ihre Angaben bleiben erhalten.', close: 'Schließen', people: (n) => (Number(n) === 1 ? '1 Person' : `${n} Personen`),
    loading: 'Der Fragebogen wird geladen.', errTitle: 'Der Fragebogen lässt sich nicht öffnen.', errText: 'Der Link ist ungültig oder wurde geändert. Bitte nutzen Sie den Button in Ihrer Bestätigungs-E-Mail noch einmal.',
    unsupported: 'Für dieses Shooting gibt es keinen Fragebogen. Bei Fragen schreiben Sie uns bitte eine E-Mail.', cancelled: 'Diese Buchung wurde storniert. Bei Fragen schreiben Sie uns bitte eine E-Mail.',
    offTitle: 'Keine Verbindung.', offText: 'Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.', retry: 'Noch einmal versuchen', foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.'
  }
};

/* 예약을 읽기 전에는 예약 언어를 모른다 — 주소의 lang, 없으면 브라우저 언어로 먼저 보여 준다 */
let lang = known((query.get('lang') || '').toLowerCase()), chosen = !!lang;
lang = lang || known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en';
let ctx = null, questions = [], answers = {}, free = {}, opened = new Set(), failed = '', sent = false, sending = false;

const has = (q) => (answers[q.id] || []).length > 0, filled = (q) => has(q) || !!String(free[q.id] || '').trim();
const openFree = (q) => q.free && (q.free.open === true || opened.has(q.id) || !!free[q.id] || (answers[q.id] || []).includes(q.free.open));
const keep = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ answers, free, note: $('noteInput').value, links: REFS.map((r) => $(r).value) })); } catch { /* 저장 공간이 막힌 브라우저 — 답은 화면에 그대로 있다 */ } };

/* ---------- 문항 ---------- */
function choiceHtml(q, c) {
  const on = (answers[q.id] || []).includes(c[0]), [name, more] = c[AT[lang]].split(' — '), kind = q.id === 'feel' ? 'word' : c[4] ? 'roll' : 'chip';
  const mark = on ? pen(kind === 'chip' ? 'loop' : 'oval') : '', attrs = `type="button" class="${kind}${on ? ' on' : ''}" data-v="${c[0]}" aria-pressed="${on}"`;
  const text = `${esc(name)}${more ? `<small>${esc(more)}</small>` : ''}`;
  return kind === 'roll' ? `<button ${attrs} style="--c:${c[4]}"><i aria-hidden="true"></i><span>${text}${mark}</span></button>` : `<button ${attrs}>${text}${mark}</button>`;
}
function questionHtml(q) {
  const t = T[lang], rows = q.c.some((c) => c[1].includes(' — ')), count = q.max ? t.upTo(q.max) : q.one || !q.c.length ? '' : t.many, h = `q-${q.id}`;
  return `<h2 id="${h}" tabindex="-1">${esc(q.t[lang])}${count ? `<small>${esc(count)}</small>` : ''}</h2>${q.hint ? `<p class="fine">${esc(q.hint[lang])}</p>` : ''}`
    + (q.c.length ? `<div class="${q.id === 'feel' ? 'words' : q.c[0][4] ? 'rolls' : rows ? 'chips rows' : 'chips'}" role="group" aria-labelledby="${h}">${q.c.map((c) => choiceHtml(q, c)).join('')}</div>` : '')
    + (!q.free ? '' : openFree(q) ? `<div class="own"><p class="fine" id="${h}-own">${esc(q.free[lang])}</p><textarea rows="1" maxlength="1000" aria-labelledby="${h} ${h}-own">${esc(free[q.id] || '')}</textarea></div>`
      : q.free.open ? '' : `<button type="button" class="text-btn" data-own>${esc(t.own)}</button>`);
}
const box = (q) => $('questions').querySelector(`[data-q="${q.id}"]`);
function renderQuestions() {
  let rest = false;
  $('questions').innerHTML = questions.map((q) => {
    const line = !q.need && !rest ? `<p class="rest">${esc(T[lang].rest)}</p>` : ''; rest = rest || !q.need;
    return `${line}<section class="q" data-q="${q.id}">${questionHtml(q)}</section>`;
  }).join('');
}
function choose(q, key) {
  const before = answers[q.id] || [];
  answers[q.id] = picked(q, before, key);
  const el = box(q), typed = el.querySelector('textarea'); if (typed) free[q.id] = typed.value;
  el.innerHTML = questionHtml(q);
  const now = el.querySelector(`[data-v="${key}"]`); now.focus({ preventScroll: true });
  if (!before.includes(key)) stroke(now.querySelector('.pen'));
  progress(); keep();
}

/* ---------- 얼마나 답했는지: 레일의 연필과 아래 막대 ---------- */
function progress() {
  const t = T[lang], a = questions.filter(filled).length, left = questions.filter((q) => q.need && !has(q)).length;
  $('rail').style.setProperty('--p', `${sent ? 100 : Math.round(a / questions.length * 100)}%`);
  $('barMain').textContent = t.bar(a, questions.length); $('barSub').textContent = left ? t.left(left) : t.ready;
  $('send').textContent = sending ? t.sending : t.send; $('send').disabled = sending;
}
function say(text) { $('note').querySelector('p').textContent = text; $('note').classList.toggle('on', !!text); }
/* 채운 칸 다음에 빈 칸 하나만 더 보인다 */
function showRefs() { let last = -1; REFS.forEach((r, i) => { if ($(r).value.trim()) last = i; }); REFS.forEach((r, i) => { $(r).hidden = i > last + 1; }); }

/* ---------- 화면 ---------- */
function render() {
  const t = T[lang];
  document.documentElement.lang = lang; document.title = `${t.title} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const on = b.dataset.lang === lang; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  $('waiting').textContent = t.loading; $('waiting').hidden = !!(ctx || failed);
  $('failed').hidden = !failed; $('retry').hidden = failed !== 'off'; $('retry').textContent = t.retry;
  $('failTitle').textContent = failed === 'off' ? t.offTitle : t.errTitle; $('failText').textContent = { off: t.offText, cancelled: t.cancelled, unsupported: t.unsupported }[failed] || t.errText;
  $('foot').textContent = t.foot; $('note').querySelector('button').setAttribute('aria-label', t.close);
  const on = !!ctx && !failed;
  $('page').hidden = !on; $('bar').classList.toggle('hidden', !on || sent); say('');
  if (!on) return;
  const n = parseInt(ctx.people, 10), when = momentText(ctx.date, ctx.time, lang);
  $('tag').innerHTML = `${when ? `<p class="tag-date">${esc(when)}</p>` : ''}<p>${esc(ctx.product)}</p>${n ? `<p class="soft">${esc(t.people(n))}</p>` : ''}${ctx.location ? `<p class="soft">${esc(ctx.location)}</p>` : ''}`;
  $('form').hidden = sent; $('done').hidden = !sent;
  if (sent) { renderDone(); progress(); return; }
  $('title').textContent = t.h; $('lede').textContent = t.lede(questions.filter((q) => q.need).length);
  $('again').hidden = !ctx.submittedAt; $('again').textContent = t.again;
  renderQuestions();
  $('refsTitle').textContent = t.refs; $('refsHint').textContent = SENT_REFS.test(ctx.memo || '') ? t.refsHad : t.refsHint; $('refsBrowse').textContent = t.refsBrowse; $('refsHow').textContent = t.refsHow; REFS.forEach((r, i) => $(r).setAttribute('aria-label', t.ref(i + 1))); $('refsBad').textContent = t.badRef;
  $('noteTitle').textContent = t.note;
  showRefs(); renderFilm(); progress();
}
/* 보낸 뒤: 고르신 느낌 말에 차례로 연필이 그려진다 */
function renderDone() {
  const t = T[lang], q = questions.find((x) => x.id === 'feel'), words = q ? q.c.filter((c) => (answers.feel || []).includes(c[0])) : [];
  $('done').innerHTML = `<h1 tabindex="-1">${esc(t.done)}</h1>${words.length ? `<p class="words" aria-hidden="true">${words.map((c) => `<span class="word">${esc(c[AT[lang]])}${pen('oval')}</span>`).join('')}</p>` : ''}<p>${esc(t.doneText)}</p>`
    + `<div class="acts"><a class="btn" href="/status/?ref=${encodeURIComponent(id)}&amp;lang=${lang}">${esc(t.toBooking)}</a><button type="button" class="ghost-btn" data-edit>${esc(t.edit)}</button></div>`;
}
/* 촬영하는 모습 동의(film.js) — 아직 답하지 않은 분께만 여기서 한 번 더 묻는다. 누르는 즉시 따로 저장된다 */
function renderFilm() {
  const film = ctx.film;
  $('filmBox').hidden = !(film && film.ask && !film.choice && window.smFilm);
  if (!$('filmBox').hidden) window.smFilm.mount($('filmBox'), { api: API, ref: id, where: 'prep', lang, choice: film.now, tag: 'h2', onSaved: (choice) => { film.now = choice; } });
}

/* ---------- 보내기 ---------- */
/* 앱에서 공유한 글은 '이 사진 봐 https://…' 처럼 온다 — 링크만 꺼낸다. 'pinterest.com/pin/1' 처럼 앞을 뺀 주소는 https:// 를 붙인다(서버는 http(s) 만 저장한다) */
function link(field) {
  let v = field.value.trim(); v = (/\s/.test(v) && v.match(/https?:\/\/\S+/i) || [v])[0];
  if (v && !/^https?:\/\//i.test(v) && /^[^\s/:@]+\.[a-z]{2,}([/?#]\S*)?$/i.test(v)) v = `https://${v}`;
  field.value = v; return v;
}
const go = (el, block = 'start') => el.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block });
function submit() {
  if (sending) return;
  say('');
  const miss = questions.find((q) => q.need && !has(q));
  if (miss) {
    const el = box(miss), h = el.querySelector('h2');
    if (!el.querySelector('.q-msg')) h.insertAdjacentHTML('afterend', `<p class="q-msg" role="alert">${esc(T[lang].need)}</p>`);   // 하나라도 고르면 문항을 다시 그리면서 사라진다
    h.focus({ preventScroll: true }); go(el); return;
  }
  const links = REFS.map((r) => link($(r))), bad = links.findIndex((u) => u && !/^https?:\/\//i.test(u));
  REFS.forEach((r, i) => $(r).setAttribute('aria-invalid', String(i === bad))); $('refsBad').hidden = bad < 0;
  if (bad >= 0) { $(REFS[bad]).after($('refsBad')); $(REFS[bad]).focus({ preventScroll: true }); go($(REFS[bad]), 'center'); return; }
  const note = $('noteInput').value.trim(), clean = links.filter(Boolean);
  sending = true; progress();
  fetch(`${API}?api=prep-submit&_ts=${Date.now()}`, {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    // 서버는 answers 만 저장한다 — 직접 적은 글·메모·주소를 그 안에 넣어야 다시 열 때 돌아온다
    body: JSON.stringify({ requestId: `prep-${id.slice(-12)}-${Date.now()}`, data: { id, lang, answers: { choices: answers, free, note, links: clean }, summary: summaryOf(questions, answers, free, note), links: clean, note } })
  }).then((r) => r.json()).then((res) => {
    if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || 'failed');
    sent = true; sending = false; ctx.submittedAt = ctx.submittedAt || 'now';
    try { sessionStorage.removeItem(DRAFT); } catch { /* 없어도 된다 */ }
    render(); scrollTo(0, 0); $('done').querySelector('h1').focus({ preventScroll: true });
    $('done').querySelectorAll('.pen').forEach((p, i) => stroke(p, 250 + i * 260));
  }).catch((e) => {
    sending = false;
    if (/취소된 예약/.test(String(e && e.message))) { failed = 'cancelled'; render(); return; }   // 서버의 말은 한국어다
    progress(); say(T[lang].fail);
  });
}

/* ---------- 시작 ---------- */
function start(c) {
  if (!chosen && known(c.lang)) lang = c.lang;
  questions = questionsFor(c);
  if (!c.supported || !questions.length) { failed = 'unsupported'; render(); return; }
  ctx = c;
  let was = c.answers && typeof c.answers === 'object' ? { ...c.answers, answers: c.answers.choices || c.answers } : {};
  try { was = JSON.parse(sessionStorage.getItem(DRAFT)) || was; } catch { /* 이 탭에 남은 답이 없다 */ }
  answers = was.answers || {}; free = was.free && typeof was.free === 'object' ? was.free : {};
  $('noteInput').value = was.note || ''; (was.links || []).slice(0, 3).forEach((u, i) => { $(REFS[i]).value = u; });
  /* 예약할 때 고른 배경이 요청사항에 [배경1:white] 로 남아 있다 — 같은 것을 두 번 묻지 않게 채워 둔다 */
  const rolls = [...String(c.memo || '').matchAll(/\[배경\d*:([a-z]+)\]/g)].map((m) => m[1]);
  if (!(answers.background || []).length && rolls.length) answers.background = rolls;
  $('hung').innerHTML = tilePicture(c.itemGroup === 'stud' && c.ageGroup === 'baby' ? 'baby' : c.itemGroup);
  render();
}
function load() {
  if (!id) { failed = 'link'; render(); return; }
  failed = ''; render();
  fetch(`${API}?api=prep-get&id=${encodeURIComponent(id)}&_ts=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()).then((res) => {
    if (res && res.ok) { start(res.data || res); return; }
    const code = (res && res.error && res.error.code) || '';
    failed = code === 'CANCELLED' ? 'cancelled' : ['NOT_FOUND', 'INVALID_ARGUMENT'].includes(code) ? 'link' : 'off';
    render();
  }).catch(() => { failed = 'off'; render(); });   // 읽을 수 없는 답은 서버가 바쁜 것이지 링크 문제가 아니다
}

const askOf = (el) => questions.find((q) => q.id === el.closest('[data-q]')?.dataset.q);
$('questions').addEventListener('click', (e) => {
  const b = e.target.closest('button'), q = b && askOf(b);
  if (!q) return;
  if (b.dataset.v) choose(q, b.dataset.v);
  else { opened.add(q.id); box(q).innerHTML = questionHtml(q); box(q).querySelector('textarea').focus(); }
});
$('questions').addEventListener('input', (e) => { const q = askOf(e.target); if (q) { free[q.id] = e.target.value; progress(); keep(); } });
REFS.forEach((r) => $(r).addEventListener('input', () => { showRefs(); keep(); }));
$('noteInput').addEventListener('input', keep);
$('send').addEventListener('click', submit);
$('note').querySelector('button').addEventListener('click', () => say(''));
$('done').addEventListener('click', (e) => { if (e.target.closest('[data-edit]')) { sent = false; render(); scrollTo(0, 0); $('title').focus?.(); } });
$('retry').addEventListener('click', load);
document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; chosen = true; lang = b.dataset.lang; render(); });
swingOnScroll(); load();
