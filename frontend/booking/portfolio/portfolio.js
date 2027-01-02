/* TFP 촬영 신청 — 흰 벽 2027-01-02.
 *
 * 판매 상품이 아니다. 샘플 사진을 만들기 위한 **상호 무페이** 촬영이라 가격·계약금이 없고,
 * 대신 **사용권 동의가 필수**다(양측 포트폴리오 사용). 상품은 서버의 tfp_portfolio 하나로 고정.
 *
 * 예약 흐름만 담는다 — 날짜/시간 선택 → 연락처 → 동의 → 제출. 상품 선택·견적·결제 단계가 없다.
 * 슬롯·달력·제출은 메인 예약과 같은 공개 API 를 쓴다(중복 예약 방지가 서버에서 동일하게 걸린다).
 */
import { fetchCalendarBatch, fetchInitData, fetchSlots, submitBooking } from '../../shared/api-booking.js';
import { createRequestId, escapeHtml as esc, isPersonName, NAME_RULE_TEXT } from '../../shared/utils.js';
import { calm, pen, stroke, swingOnScroll } from '../../shared/wall.js';
import { berlinToday, dayText, momentText, timeText } from '../../shared/dates.js';

const ITEM_ID = 'tfp_portfolio', ITEM_GROUP = 'tfp';
const LANG_KEY = 'studio-mean-lang';
const TAG = { ko: 'ko-KR', en: 'en-US', de: 'de-DE' };
const $ = (id) => document.getElementById(id);

const COPY = {
  ko: {
    title: 'TFP 촬영 신청', h: '함께 사진을 만들 분을 찾습니다.', lede: '스튜디오의 새 작업을 위한 TFP 촬영입니다. 촬영비와 모델료는 서로 받지 않고, 사진은 서로의 포트폴리오에 쓸 수 있습니다.',
    termsTitle: '촬영 조건',
    terms: ['촬영비와 모델료는 서로 받지 않습니다.', '오버우어젤 스튜디오에서 60분 동안 찍습니다.', '보정한 사진을 드립니다. 몇 장인지는 촬영하는 날 정합니다.', 'Studio mean은 사진을 웹사이트, 인스타그램, 포트폴리오에 씁니다.', '본인 포트폴리오와 SNS에 자유롭게 쓰실 수 있습니다. 판매는 하실 수 없습니다.', '원본(RAW) 파일은 드리지 않습니다.'],
    termsNote: '이 조건에 동의하실 때만 신청해 주세요.',
    whenTitle: '언제가 좋으세요?', whenNote: '일요일, 월요일, 공휴일은 쉽니다.', prev: '이전 달', next: '다음 달',
    formTitle: '연락처', name: '이름', email: '이메일', phone: '전화번호', link: '인스타그램이나 포트폴리오 링크 (선택)', memo: '해 보고 싶은 촬영이 있으면 적어 주세요 (선택)',
    usage: '결과물을 Studio mean이 포트폴리오·웹사이트·SNS에 사용하는 데 동의합니다. (필수)', gdpr: '개인정보 처리방침에 동의합니다. (필수)', ai: 'AI 보정 도구 사용에 동의합니다. (선택)', privacy: '개인정보 처리방침 보기',
    send: '신청하기', sending: '보내는 중', sendNote: '신청하시면 메일로 알려 드리고, 일정도 메일로 확정해 드립니다. 비용은 없습니다.',
    done: '신청을 받았습니다.', doneText: '메일을 보냈습니다. 일정이 확정되면 다시 알려 드립니다. 시간이 맞지 않으면 그 메일에 답장해 주세요.',
    needDay: '날짜를 먼저 골라 주세요.', needTime: '시간을 골라 주세요.', needName: '이름을 적어 주세요.', badEmail: '이메일 주소를 다시 확인해 주세요.', needPhone: '전화번호를 적어 주세요.', needUsage: '사진 사용 동의가 있어야 신청하실 수 있습니다.', needGdpr: '개인정보 처리방침 동의가 필요합니다.',
    loading: '불러오고 있습니다.', noDays: '이 달에는 가능한 날짜가 없습니다. 다음 달을 봐 주세요.', noTimes: '이 날에는 남은 시간이 없습니다. 다른 날짜를 골라 주세요.', calFail: '달력을 불러오지 못했습니다.', timesFail: '가능한 시간을 불러오지 못했습니다.', retry: '다시 시도',
    fail: '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요. 적으신 내용은 그대로 있습니다.', closed: '지금은 신청을 받지 않습니다. 궁금하신 점은 이메일로 알려 주세요.', foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.'
  },
  en: {
    title: 'TFP shoot', h: 'We’re looking for people to create photos with.', lede: 'A TFP shoot for new studio work. There are no fees either way, and we can both use the photos in our portfolios.',
    termsTitle: 'How it works',
    terms: ['No session fee and no model fee.', 'We shoot for 60 minutes at our studio in Oberursel.', 'You receive retouched photos. We decide how many on the day.', 'Studio mean uses the photos on its website, on Instagram and in its portfolio.', 'You’re free to use them in your own portfolio and on social media, but not to sell them.', 'We don’t hand out RAW files.'],
    termsNote: 'Please apply only if you agree to these terms.',
    whenTitle: 'When would suit you?', whenNote: 'We’re closed on Sundays, Mondays and public holidays.', prev: 'Previous month', next: 'Next month',
    formTitle: 'Your contact details', name: 'Name', email: 'Email', phone: 'Phone number', link: 'Instagram or portfolio link (optional)', memo: 'Is there something you’d love to shoot? (optional)',
    usage: 'I agree that Studio mean may use the resulting images on its website, Instagram and portfolio. (required)', gdpr: 'I agree to the privacy policy. (required)', ai: 'I agree to the use of AI retouching tools. (optional)', privacy: 'Read the privacy policy',
    send: 'Send my request', sending: 'Sending', sendNote: 'You’ll get an email right away, and we’ll confirm the time by email. There is no charge.',
    done: 'We have your request.', doneText: 'We’ve sent you an email and will write again once the time is confirmed. If the time doesn’t work after all, just reply to that email.',
    needDay: 'Please choose a date first.', needTime: 'Please choose a time.', needName: 'Please enter your name.', badEmail: 'Please check the email address.', needPhone: 'Please enter your phone number.', needUsage: 'We need your permission to use the photos.', needGdpr: 'Please agree to the privacy policy.',
    loading: 'Loading.', noDays: 'No dates are available this month. Please look at the next month.', noTimes: 'Nothing is left on this day. Please choose another date.', calFail: 'We couldn’t load the calendar.', timesFail: 'We couldn’t load the available times.', retry: 'Try again',
    fail: 'We couldn’t send your request. Please try again in a moment. Nothing you entered is lost.', closed: 'We’re not taking requests right now. If you have a question, please email us.', foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.'
  },
  de: {
    title: 'TFP-Shooting', h: 'Wir suchen Menschen für freie Fotoprojekte.', lede: 'Ein TFP-Shooting für neue Arbeiten des Studios: Es fließt kein Honorar, und beide Seiten dürfen die Bilder für ihr Portfolio verwenden.',
    termsTitle: 'Die Bedingungen',
    terms: ['Es fließt kein Honorar, weder für das Shooting noch für das Modeln.', 'Wir fotografieren 60 Minuten bei uns im Studio in Oberursel.', 'Sie erhalten bearbeitete Bilder. Wie viele, besprechen wir am Tag des Shootings.', 'Studio mean verwendet die Bilder auf der Website, auf Instagram und im Portfolio.', 'Sie dürfen die Bilder frei für Ihr Portfolio und Ihre Social-Media-Kanäle nutzen, aber nicht verkaufen.', 'RAW-Dateien geben wir nicht heraus.'],
    termsNote: 'Bitte melden Sie sich nur an, wenn Sie mit diesen Bedingungen einverstanden sind.',
    whenTitle: 'Wann passt es Ihnen?', whenNote: 'Sonntags, montags und an Feiertagen ist das Studio geschlossen.', prev: 'Vorheriger Monat', next: 'Nächster Monat',
    formTitle: 'Ihre Kontaktdaten', name: 'Name', email: 'E-Mail', phone: 'Telefonnummer', link: 'Instagram oder Portfolio-Link (optional)', memo: 'Haben Sie eine Idee für das Shooting? (optional)',
    usage: 'Ich bin damit einverstanden, dass Studio mean die entstandenen Bilder auf Website, Instagram und im Portfolio verwendet. (erforderlich)', gdpr: 'Ich stimme der Datenschutzerklärung zu. (erforderlich)', ai: 'Ich stimme dem Einsatz von KI-Bearbeitungswerkzeugen zu. (optional)', privacy: 'Datenschutzerklärung lesen',
    send: 'Anfrage senden', sending: 'Wird gesendet', sendNote: 'Sie erhalten sofort eine E-Mail. Den Termin bestätigen wir ebenfalls per E-Mail. Es entstehen keine Kosten.',
    done: 'Ihre Anfrage ist angekommen.', doneText: 'Wir haben Ihnen eine E-Mail geschickt und melden uns, sobald der Termin bestätigt ist. Passt er doch nicht, antworten Sie einfach auf diese E-Mail.',
    needDay: 'Bitte wählen Sie zuerst ein Datum.', needTime: 'Bitte wählen Sie eine Uhrzeit.', needName: 'Bitte geben Sie Ihren Namen ein.', badEmail: 'Bitte prüfen Sie die E-Mail-Adresse.', needPhone: 'Bitte geben Sie Ihre Telefonnummer ein.', needUsage: 'Ohne diese Einwilligung ist eine Anfrage leider nicht möglich.', needGdpr: 'Bitte stimmen Sie der Datenschutzerklärung zu.',
    loading: 'Wird geladen.', noDays: 'In diesem Monat ist nichts frei. Bitte sehen Sie im nächsten Monat nach.', noTimes: 'An diesem Tag ist nichts mehr frei. Bitte wählen Sie einen anderen Tag.', calFail: 'Der Kalender konnte nicht geladen werden.', timesFail: 'Die freien Zeiten konnten nicht geladen werden.', retry: 'Noch einmal versuchen',
    fail: 'Das Senden hat nicht geklappt. Bitte versuchen Sie es in einem Moment noch einmal. Ihre Angaben bleiben erhalten.', closed: 'Im Moment nehmen wir keine Anfragen an. Bei Fragen schreiben Sie uns bitte eine E-Mail.', foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.'
  }
};

const known = (l) => (TAG[l] ? l : '');
const store = (v) => { try { if (v) localStorage.setItem(LANG_KEY, v); return localStorage.getItem(LANG_KEY); } catch { return ''; } };   // 사생활 모드에서는 막힌다
let lang = known(new URLSearchParams(location.search).get('lang')) || known(store()) || known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en';
const t = (key) => COPY[lang][key];

let duration = 60;                     // 서버 상품값으로 덮어쓴다
let year = 0, month = 0, day = '', time = '', slots = null, slotsBad = false;   // month 는 0부터(서버와 같다)
let calSeq = 0, slotSeq = 0;           // 늦게 온 답을 버리는 번호표
let months = {}, closed = false, sending = false, sent = null;   // closed = 서버가 이 상품을 모른다, sent = 접수된 { day, time }
const form = $('form');

/* ---------- 달력 ---------- */
const pad = (n) => String(n).padStart(2, '0'), monthKey = () => `${year}_${month}`;
const dates = () => Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`);
const isFree = (off, ymd) => ymd >= berlinToday() && !off.has(ymd);
const step = (n) => { const d = new Date(year, month + n, 1); year = d.getFullYear(); month = d.getMonth(); };
const again = (run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.textContent = t('retry'); b.addEventListener('click', run); return b; };
async function loadMonth() {
  const key = monthKey();
  if (!months[key]) {
    /* 응답은 `${year}_${0부터 센 달}` 로 한 겹 더 감싸여 있고, 못 쓰는 날은 unavail·closed 다 */
    const res = await fetchCalendarBatch({ year, month, totalDur: duration, itemGroup: ITEM_GROUP }), data = (res && res[key]) || res || {};
    months[key] = new Set([...(data.closed || []), ...(data.unavail || [])].map(String));
  }
  return months[key];
}
async function drawMonth(hops = 0) {
  const seq = ++calSeq, off = months[monthKey()];
  $('month').textContent = new Intl.DateTimeFormat(TAG[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 1, 12)));
  $('prev').disabled = `${year}-${pad(month + 1)}` <= berlinToday().slice(0, 7);
  /* 독일어 달력은 월요일부터, 한국어와 영어 달력은 일요일부터 (예약 화면과 같다) */
  const first = lang === 'de' ? 1 : 0, name = new Intl.DateTimeFormat(TAG[lang], { weekday: 'short', timeZone: 'UTC' });
  $('week').innerHTML = Array.from({ length: 7 }, (_, i) => `<span>${esc(name.format(new Date(Date.UTC(2027, 0, 3 + first + i))))}</span>`).join('');   // 2027-01-03 은 일요일
  const lead = (new Date(year, month, 1).getDay() - first + 7) % 7;
  const draw = (set) => { $('days').innerHTML = '<span></span>'.repeat(lead) + dates().map((ymd) => `<button type="button" class="day" data-day="${ymd}" aria-label="${esc(dayText(ymd, lang, true))}" aria-pressed="${ymd === day}"${set && isFree(set, ymd) ? '' : ' disabled'}>${Number(ymd.slice(8))}${ymd === day ? pen('oval') : ''}</button>`).join(''); };
  draw(off); $('calNote').textContent = off ? '' : t('loading');
  try {
    const set = await loadMonth(), any = dates().some((d) => isFree(set, d));
    if (seq !== calSeq) return;                        // 그 사이 다른 달로 넘어갔다
    if (!any && hops > 0) { step(1); drawMonth(hops - 1); return; }   // 처음 열 때 — 이 달에 빈 날이 없으면 다음 달을 연다
    draw(set); $('calNote').textContent = any ? '' : t('noDays');
  } catch { if (seq === calSeq) { $('calNote').textContent = t('calFail'); $('calNote').append(again(() => drawMonth())); } }   // 쉬는 날을 모르는 채로 날짜를 열어 두지 않는다
}
function drawTimes() {
  $('times').hidden = !day;
  $('timesTitle').textContent = day ? dayText(day, lang, true) : '';
  $('slots').innerHTML = (slots || []).map((s) => `<button type="button" class="slot${s === time ? ' on' : ''}" data-time="${esc(s)}" aria-pressed="${s === time}">${esc(timeText(s, lang).replace(/\sUhr$/, ''))}${s === time ? pen('loop') : ''}</button>`).join('');
  $('slotNote').textContent = !day || (slots && slots.length) ? '' : slotsBad ? t('timesFail') : slots ? t('noTimes') : t('loading');
  if (slotsBad && day) $('slotNote').append(again(() => pickDay(day)));
  $('chosen').hidden = !(day && time); $('chosen').innerHTML = day && time ? `${esc(momentText(day, time, lang))}${pen('oval')}` : '';
  $('rail').style.setProperty('--p', sent ? '100%' : time ? '66%' : day ? '33%' : '0%');
}
/* keep = 방금 고른 시간을 새로 받은 목록에서도 그대로 둔다(아직 남아 있을 때만) */
async function pickDay(ymd, keep = '') {
  const seq = ++slotSeq;
  day = ymd; time = ''; slots = null; slotsBad = false; tell('');
  drawMonth(); drawTimes();
  try {
    const res = await fetchSlots({ date: ymd, totalDur: duration, itemGroup: ITEM_GROUP }), list = Array.isArray(res) ? res : res?.slots || [];
    if (seq !== slotSeq) return;
    slots = list.map((s) => (typeof s === 'string' ? s : s.time || s.start || '')).filter(Boolean);
    if (slots.includes(keep)) time = keep;
  } catch { if (seq !== slotSeq) return; slotsBad = true; }
  drawTimes();
}

/* ---------- 안내는 고칠 자리 바로 아래, 전송 실패는 보내기 단추 위 ---------- */
const go = (el, block) => el.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block });
function tell(text, at) {
  $('said').textContent = text; $('said').hidden = !text;
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  $('send').before($('said'));
  if (!text || !at) return;
  if (at.id) { (at.id === 'times' ? $('slots') : $('when').querySelector('.fine')).after($('said')); go(at, 'start'); return; }   // 날짜와 시간은 단추에서 한참 위에 있다
  at.closest('label').after($('said')); at.setAttribute('aria-invalid', 'true'); at.focus({ preventScroll: true }); go(at.closest('label'), 'center');
}
/* [안내 문장, 고칠 곳] — 없으면 null */
function problem() {
  const f = form.elements, v = (n) => f[n].value.trim();
  if (!day) return ['needDay', $('when')];
  if (!time) return ['needTime', $('times')];
  if (!v('name')) return ['needName', f.name];
  if (!isPersonName(v('name'))) return [NAME_RULE_TEXT[lang], f.name];
  if (!/^\S+@\S+\.\S+$/.test(v('email'))) return ['badEmail', f.email];
  if (!v('phone')) return ['needPhone', f.phone];
  if (!f.usageConsent.checked) return ['needUsage', f.usageConsent];
  if (!f.gdprConsent.checked) return ['needGdpr', f.gdprConsent];
  return null;
}

/* ---------- 보내기 ---------- */
function payload() {
  const f = form.elements, v = (n) => f[n].value.trim(), link = v('link'), wish = v('memo'), phone = v('phone');
  /* 메모에 TFP 토큰을 남긴다 — 장부·보드에서 이 건이 무페이 협업임을 한눈에 알 수 있어야 한다.
     사용권 동의도 같이 박아 둔다(나중에 게시 근거를 되짚을 때 필요). */
  const memo = ['[포트폴리오 협업 · TFP] 상호 무페이 · 사용권 동의함', link ? `링크: ${link}` : '', wish ? `요청: ${wish}` : ''].filter(Boolean).join('\n');
  return {
    itemId: ITEM_ID, people: 1, date: day, time, name: v('name'), phone, phoneCountry: /^\s*0?10[-\s.]?\d/.test(phone) ? '+82' : '+49', email: v('email'), address: '', memo,
    gdprConsent: f.gdprConsent.checked, privacy_terms_accepted: f.gdprConsent.checked, contract_terms_accepted: f.usageConsent.checked, aiConsent: f.aiConsent.checked,
    marketing: f.usageConsent.checked,   // TFP 는 결과물 게시가 전제다 — 사용권 동의가 곧 마케팅 사용 동의
    lang, optionKeys: [], surveyKeys: [], meta: { tfp: true, link }
  };
}
async function submit(event) {
  event.preventDefault();
  if (sending || closed) return;
  const bad = problem();
  if (bad) { tell(t(bad[0]) || bad[0], bad[1]); return; }
  tell(''); sending = true; drawSend();
  try {
    await submitBooking(payload(), createRequestId('tfp'));
    sent = { day, time }; sending = false;
    render(); scrollTo(0, 0); $('done').querySelector('h1').focus({ preventScroll: true }); stroke($('done').querySelector('.pen'), 700);
  } catch (error) {
    if (error?.code === 'SERVER') await pickDay(day, time);   // 서버가 거절했으면(대개 방금 마감된 시간) 시간을 새로 불러온다
    sending = false; drawSend(); tell(error?.message || t('fail'), error?.code === 'SERVER' && !time ? $('times') : null);   // 고른 시간이 사라졌으면 시간표 아래에, 아니면 단추 위에
  }
}

/* ---------- 화면 ---------- */
function drawSend() { $('send').textContent = t(sending ? 'sending' : 'send'); $('send').disabled = sending; }
function drawDone() {
  const part = (o) => new Intl.DateTimeFormat(TAG[lang], { ...o, timeZone: 'UTC' }).format(new Date(`${sent.day}T12:00:00Z`));
  $('done').innerHTML = `<div class="side"><div class="hung sway"><div class="print leaf"><span>${esc(part({ month: 'long' }))}</span><b>${Number(sent.day.slice(8))}</b><span>${esc(part({ weekday: 'long' }))}</span></div></div>`
    + `<div class="tag"><p class="tag-date">${esc(timeText(sent.time, lang))}${pen('loop')}</p><p>Studio mean<br>Holzweg-Passage 3<br>61440 Oberursel</p></div></div><h1 tabindex="-1">${esc(t('done'))}</h1><p>${esc(t('doneText'))}</p>`;
}
function render() {
  document.documentElement.lang = lang; document.title = `${t('title')} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const on = b.dataset.lang === lang; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  $('terms').innerHTML = t('terms').map((line) => `<li>${esc(line)}</li>`).join('');
  $('prev').setAttribute('aria-label', t('prev')); $('next').setAttribute('aria-label', t('next'));
  $('closed').hidden = !closed; $('closed').textContent = t('closed');
  $('wall').hidden = document.querySelector('.intro').hidden = !!sent; $('ask').hidden = closed || !!sent; $('done').hidden = !sent;
  drawSend(); tell('');
  if (sent) { drawDone(); drawTimes(); return; }
  if (year) { drawMonth(); drawTimes(); }
}

$('days').addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (!b || b.disabled) return; pickDay(b.dataset.day).then(() => go($('times'), 'nearest')); const now = $('days').querySelector(`[data-day="${day}"]`); now.focus({ preventScroll: true }); stroke(now.querySelector('.pen')); });
$('slots').addEventListener('click', (e) => { const b = e.target.closest('[data-time]'); if (!b) return; time = b.dataset.time; tell(''); drawTimes(); $('slots').querySelector('.on').focus({ preventScroll: true }); stroke($('slots').querySelector('.pen')); stroke($('chosen').querySelector('.pen'), 500); go(form, 'start'); });
$('prev').addEventListener('click', () => { step(-1); drawMonth(); });
$('next').addEventListener('click', () => { step(1); drawMonth(); });
form.addEventListener('submit', submit);
document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; lang = b.dataset.lang; store(lang); render(); });

async function start() {
  swingOnScroll(); render();
  /* 소요시간은 서버 상품값이 정본. 서버가 이 상품을 모르면 제출이 반드시 실패하므로 달력과 칸을 열지 않고 먼저 알린다. */
  try {
    const item = ((await fetchInitData())?.tfpProducts || []).find((p) => p.id === ITEM_ID);
    if (item) duration = (Number(item.d) || duration) + (Number(item.prep) || 0); else closed = true;
  } catch { /* 통신 실패는 일시적일 수 있다 — 닫지 않는다 */ }
  /* 달이 사흘 안에 끝나면 다음 달을 연다 — 12월 30일에 12월을 열면 고를 날이 거의 없다(이전 달 단추는 그대로 있다) */
  const [y, m, d] = berlinToday().split('-').map(Number);
  year = y; month = m - 1; if (new Date(y, m, 0).getDate() - d < 3) step(1);
  render(); if (!closed) drawMonth(2);
}
start();
