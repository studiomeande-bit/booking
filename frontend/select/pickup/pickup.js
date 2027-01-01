/* 인화한 사진을 찾으러 올 시간 고르기(안내 메일의 단추, ?id=<셀렉 세션>) — 흰 벽 2027-01-01.
   세션 번호가 열쇠다. 인화 완료·수령 방식·빈 시간은 서버(select-pickup-schedule)가 다시 확인한다. */
import { calm, pen, stroke, swingOnScroll } from '../../shared/wall.js';
import { berlinToday, dayText, isYmd, momentText, timeText } from '../../shared/dates.js';
import { escapeHtml as esc } from '../../shared/utils.js';

const API = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
const MAP = 'https://maps.app.goo.gl/pVtCh1R4WWGUMfD67';
const query = new URLSearchParams(location.search), id = (query.get('id') || '').trim();
const TAG = { ko: 'ko-KR', en: 'en-US', de: 'de-DE' };
const known = (l) => (TAG[l] ? l : '');
const $ = (i) => document.getElementById(i);

/* info 로 시작하는 것은 [제목, 설명] — 시간을 고르는 화면 대신 나온다 */
const T = {
  title: { ko: '수령 시간 예약', en: 'Book your pickup time', de: 'Abholtermin buchen' },
  h: { ko: '사진을 찾으러 오실 시간을 골라 주세요.', en: 'When would you like to pick up your prints?', de: 'Wann möchten Sie Ihre Abzüge abholen?' },
  lede: { ko: '인화가 끝났습니다. 스튜디오가 열려 있는 시간만 보입니다.', en: 'They’re ready. You’ll only see times when the studio is open.', de: 'Sie sind fertig. Sie sehen nur Zeiten, zu denen das Studio geöffnet ist.' },
  loading: { ko: '불러오고 있습니다.', en: 'Loading.', de: 'Wird geladen.' },
  retry: { ko: '다시 시도', en: 'Try again', de: 'Noch einmal versuchen' },
  close: { ko: '닫기', en: 'Close', de: 'Schließen' },
  infoLink: { ko: ['이 링크를 열 수 없습니다.', '안내 메일의 버튼을 다시 눌러 주세요.'], en: ['We can’t open this link.', 'Please use the button in our email again.'], de: ['Dieser Link lässt sich nicht öffnen.', 'Bitte nutzen Sie den Button in unserer E-Mail noch einmal.'] },
  infoOffline: { ko: ['연결되지 않았습니다.', '인터넷 연결을 확인하고 다시 시도해 주세요.'], en: ['No connection.', 'Check your internet connection and try again.'], de: ['Keine Verbindung.', 'Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.'] },
  infoOther: { ko: ['스튜디오에서 찾아가시는 주문이 아닙니다.', '바꾸고 싶으시면 스튜디오로 연락해 주세요.'], en: ['This order isn’t set for pickup at the studio.', 'If you’d like to change that, please contact us.'], de: ['Für diesen Auftrag ist keine Abholung vorgesehen.', 'Wenn Sie das ändern möchten, melden Sie sich bitte bei uns.'] },
  infoMail: { ko: ['사진을 우편으로 보내 드립니다.', '보내면 메일로 알려 드립니다. 추가 비용이 있으면 입금을 확인한 뒤에 보냅니다. 스튜디오에서 찾고 싶으시면 연락해 주세요.'], en: ['We’ll mail your prints to you.', 'You’ll get an email once they’re on their way. If there’s an extra charge, we’ll send them after your payment arrives. If you’d rather pick them up, please contact us.'], de: ['Wir senden Ihre Abzüge per Post.', 'Sobald sie unterwegs sind, schreiben wir Ihnen eine E-Mail. Falls Zusatzkosten anfallen, verschicken wir sie nach Zahlungseingang. Möchten Sie sie lieber abholen, melden Sie sich bitte bei uns.'] },
  infoPrinting: { ko: ['아직 인화하고 있습니다.', '다 되면 메일로 알려 드립니다. 그때 찾으러 오실 시간을 고르시면 됩니다.'], en: ['We’re still making your prints.', 'We’ll email you when they’re ready so you can choose a pickup time.'], de: ['Ihre Abzüge sind noch in Arbeit.', 'Sobald sie fertig sind, schreiben wir Ihnen. Dann können Sie einen Abholtermin wählen.'] },
  /* 마감된 세션은 오류가 아니라 완료 안내다. 받으셨는지는 수령 기록이 있을 때만 말한다(수령 전에 먼저 마감하는 일이 있다) */
  infoDone: { ko: ['모든 작업이 끝났습니다.', '스튜디오민을 찾아 주셔서 감사합니다. 궁금하신 점은 이메일로 알려 주세요.'], en: ['Everything is complete.', 'Thank you for choosing us. If you have a question, please email us.'], de: ['Ihr Auftrag ist abgeschlossen.', 'Vielen Dank für Ihr Vertrauen. Bei Fragen schreiben Sie uns gern eine E-Mail.'] },
  infoGot: { ko: ['사진을 찾아가셨습니다.', '모든 작업이 끝났습니다. 스튜디오민을 찾아 주셔서 감사합니다.'], en: ['You’ve picked up your prints.', 'Everything is complete. Thank you for choosing us.'], de: ['Sie haben Ihre Abzüge abgeholt.', 'Ihr Auftrag ist abgeschlossen. Vielen Dank für Ihr Vertrauen.'] },
  infoShipped: { ko: ['사진을 우편으로 보내 드렸습니다.', '모든 작업이 끝났습니다. 스튜디오민을 찾아 주셔서 감사합니다.'], en: ['Your prints are on their way.', 'Everything is complete. Thank you for choosing us.'], de: ['Ihre Abzüge sind unterwegs.', 'Ihr Auftrag ist abgeschlossen. Vielen Dank für Ihr Vertrauen.'] },
  infoSwitched: { ko: ['사진을 우편으로 보내 드립니다.', '확인 메일을 보냈습니다. 보내면 다시 알려 드립니다.'], en: ['We’ll mail your prints to you.', 'We’ve sent you a confirmation email and will write again once they’re on their way.'], de: ['Wir senden Ihre Abzüge per Post.', 'Sie erhalten eine Bestätigung per E-Mail. Sobald die Abzüge unterwegs sind, melden wir uns noch einmal.'] },
  prev: { ko: '이전 달', en: 'Previous month', de: 'Vorheriger Monat' },
  next: { ko: '다음 달', en: 'Next month', de: 'Nächster Monat' },
  noDays: { ko: '이 달에는 가능한 날짜가 없습니다. 다음 달을 봐 주세요.', en: 'No dates are available this month. Please look at the next month.', de: 'In diesem Monat ist nichts frei. Bitte sehen Sie im nächsten Monat nach.' },
  calFail: { ko: '달력을 불러오지 못했습니다.', en: 'We couldn’t load the calendar.', de: 'Der Kalender konnte nicht geladen werden.' },
  pickDay: { ko: '날짜를 골라 주세요', en: 'Choose a date', de: 'Bitte wählen Sie ein Datum' },
  pickTime: { ko: '시간을 골라 주세요', en: 'Choose a time', de: 'Bitte wählen Sie eine Uhrzeit' },
  times: { ko: (d) => d, en: (d) => d, de: (d) => d },
  noTimes: { ko: '이 날에는 남은 시간이 없습니다. 다른 날짜를 골라 주세요.', en: 'Nothing is left on this day. Please choose another date.', de: 'An diesem Tag ist nichts mehr frei. Bitte wählen Sie einen anderen Tag.' },
  timesFail: { ko: '가능한 시간을 불러오지 못했습니다.', en: 'We couldn’t load the available times.', de: 'Die freien Zeiten konnten nicht geladen werden.' },
  book: { ko: '예약하기', en: 'Book this time', de: 'Termin buchen' },
  booking: { ko: '예약하는 중', en: 'Booking', de: 'Wird gebucht' },
  booked: { ko: '수령 시간을 예약했습니다.', en: 'Your pickup is booked.', de: 'Ihr Abholtermin ist gebucht.' },
  bookedNote: { ko: '확인 메일을 보내 드립니다. 시간은 이 페이지에서 바꾸실 수 있습니다.', en: 'You’ll receive a confirmation by email. You can change the time on this page.', de: 'Sie erhalten eine Bestätigung per E-Mail. Den Termin können Sie auf dieser Seite ändern.' },
  current: { ko: '수령 시간이 예약되어 있습니다.', en: 'Your pickup is booked.', de: 'Ihr Abholtermin steht fest.' },
  currentNote: { ko: '다른 시간이 편하시면 여기에서 바꾸시면 됩니다.', en: 'If another time suits you better, you can change it here.', de: 'Wenn Ihnen ein anderer Termin besser passt, können Sie ihn hier ändern.' },
  address: { ko: 'Holzweg-Passage 3\n61440 Oberursel, 2층\nALIN\u00a0/ Das Boots 간판 아래 문으로 들어와 계단을 올라오세요.', en: 'Holzweg-Passage 3\n61440 Oberursel, 1st floor (one flight up)\nUse the door under the ALIN\u00a0/ Das Boots sign and go up the stairs.', de: 'Holzweg-Passage 3\n61440 Oberursel, 1. Stock\nNehmen Sie die Tür unter dem Schild „ALIN\u00a0/ Das Boots“ und gehen Sie die Treppe hinauf.' },
  change: { ko: '다른 시간으로 바꾸기', en: 'Choose another time', de: 'Anderen Termin wählen' },
  map: { ko: '지도 보기', en: 'Open in Google Maps', de: 'In Google Maps öffnen' },
  mail: { ko: '우편으로 받고 싶으시면', en: 'Would you rather have them mailed?', de: 'Lieber per Post erhalten?' },
  mailCopy: { ko: '오시기 어려우시면 우편으로 보내 드립니다. 예약한 수령 시간은 자동으로 취소됩니다. 추가 비용이 있으면 입금을 확인한 뒤에 보냅니다.', en: 'If you can’t come to the studio, we can mail your prints. A booked pickup is canceled automatically. If there’s an extra charge, we’ll send them after your payment arrives.', de: 'Wenn Sie nicht ins Studio kommen können, senden wir Ihre Abzüge per Post. Ein gebuchter Abholtermin wird automatisch storniert. Falls Zusatzkosten anfallen, verschicken wir die Abzüge nach Zahlungseingang.' },
  mailName: { ko: '받으실 분 이름', en: 'Recipient’s name', de: 'Name des Empfängers' },
  mailAddr: { ko: '주소 (우편번호와 도시 포함)', en: 'Address with postal code and city', de: 'Adresse mit PLZ und Ort' },
  mailLatin: { ko: '이름과 주소는 영문으로 적어 주세요. 예: Hong Gildong, Musterstraße 12, 61440 Oberursel', en: '', de: '' },
  mailSend: { ko: '우편으로 받기', en: 'Mail my prints', de: 'Per Post senden lassen' },
  sending: { ko: '보내는 중', en: 'Sending', de: 'Wird gesendet' },
  mailNeed: { ko: '이름과 주소를 모두 적어 주세요.', en: 'Please enter both name and address.', de: 'Bitte geben Sie Name und Adresse ein.' },
  mailLatinOnly: { ko: '이름과 주소는 영문으로만 적어 주세요. 독일 우편은 한글을 읽지 못합니다.', en: 'Please use Latin letters only. The German postal service can’t process Korean characters.', de: 'Bitte verwenden Sie nur lateinische Buchstaben. Die Post kann koreanische Schrift nicht verarbeiten.' },
  errOffline: { ko: '연결되지 않았습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.', en: 'No connection. Check your internet connection and try again.', de: 'Keine Verbindung. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.' },
  errPostal: { ko: '주소에 우편번호와 도시를 함께 적어 주세요. 예: 61440 Oberursel', en: 'Please include the postal code and city, for example 61440 Oberursel.', de: 'Bitte geben Sie auch PLZ und Ort an, zum Beispiel 61440 Oberursel.' },
  errCooldown: { ko: '방금 하신 요청을 처리했습니다. 잠시 뒤에 다시 눌러 주세요.', en: 'Your last request was just processed. Please try again in a moment.', de: 'Ihre letzte Anfrage wurde gerade verarbeitet. Bitte versuchen Sie es in einem Moment noch einmal.' },
  errGone: { ko: '방금 다른 예약이 들어온 시간입니다. 다른 시간을 골라 주세요.', en: 'That time was just taken. Please choose another one.', de: 'Dieser Termin wurde gerade vergeben. Bitte wählen Sie einen anderen.' },
  errLimit: { ko: '주소를 여러 번 바꾸셨습니다. 더 바꾸시려면 스튜디오로 연락해 주세요.', en: 'The address has been changed several times. For another change, please contact the studio.', de: 'Die Adresse wurde bereits mehrfach geändert. Für weitere Änderungen melden Sie sich bitte bei uns.' },
  errGeneric: { ko: '처리하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.', en: 'That didn’t work. Please try again in a moment.', de: 'Das hat nicht geklappt. Bitte versuchen Sie es in einem Moment noch einmal.' },
  foot: { ko: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.', en: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.', de: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.' }
};

/* 메일 링크에는 언어가 없다 — 세션을 읽기 전에는 주소의 lang 이나 브라우저 언어, 읽은 뒤에는 세션 언어 */
let lang = known((query.get('lang') || '').toLowerCase()), chosen = !!lang;
lang = lang || known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en';
const t = (key) => T[key][lang];

let session = null, view = 'wait', about = '', extra = '', at = '', fresh = false;   // about = 안내 종류, at = 예약한 시각 'YYYY-MM-DD HH:MM', fresh = 방금 예약했다
let year = 0, month = 0, day = '', time = '', slots = null, slotsBad = false;        // month 는 0부터(서버와 같다)
let busy = false, calSeq = 0, slotSeq = 0;                                            // 늦게 온 답을 버리는 번호표 — 화살표를 두 번 누르면 두 달이 한 제목 아래 겹쳐 그려졌다
let months = {};

/* ---------- 서버 ---------- */
const url = (api, more = {}) => `${API}?${new URLSearchParams({ api, _ts: Date.now(), ...more })}`;
/* 서버가 거절하면 err.server = true, 연결·지연 문제면 없다 — 안내 문장과 '다시 시도' 여부가 갈린다 */
const answer = (r) => r.text().then((text) => {
  let res; try { res = JSON.parse(text); } catch { throw new Error('gateway'); }
  if (!res.ok) throw Object.assign(new Error((res.error && res.error.message) || ''), { server: !res.error || res.error.code !== 'API_ERROR' });   // API_ERROR = 서버 안쪽 오류 — 거절이 아니라 다시 해 볼 일
  return res.data;
});
const get = (api, more) => fetch(url(api, more), { cache: 'no-store' }).then(answer);
const post = (api, data) => fetch(url(api), { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ data }) }).then(answer);
/* 서버의 거절 문장은 한국어다 — 아는 문장은 화면 언어로, 모르는 문장은 한국어 화면에서만 그대로 */
function why(err) {
  if (!err || !err.server) return t('errOffline');
  const m = String(err.message || '');
  const key = /우편번호/.test(m) ? 'errPostal' : /방금 요청/.test(m) ? 'errCooldown' : /마감되었습니다/.test(m) ? 'errGone' : /여러 번 요청/.test(m) ? 'errLimit' : '';
  return key ? t(key) : lang === 'ko' && /[가-힣]/.test(m) ? m : t('errGeneric');
}

/* ---------- 달력 ---------- */
const monthKey = () => `${year}-${month}`, pad = (n) => String(n).padStart(2, '0');
const dates = () => Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`);
const isFree = (data, ymd) => { const s = (data.slotsByDate || {})[ymd]; return ymd >= berlinToday() && !(data.unavail || []).includes(ymd) && (!Array.isArray(s) || s.length > 0); };   // 오늘도 된다 — 서버가 남은 시간만 준다
const step = (n) => { const d = new Date(year, month + n, 1); year = d.getFullYear(); month = d.getMonth(); };
const loadMonth = () => { const key = monthKey(); return months[key] ? Promise.resolve(months[key]) : get('select-pickup-calendar', { year, month }).then((data) => (months[key] = data || {})); };
const again = (run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.textContent = t('retry'); b.addEventListener('click', run); return b; };
function renderCal() {
  const seq = ++calSeq;
  $('month').textContent = new Intl.DateTimeFormat(TAG[lang], { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 1, 12)));
  $('prev').disabled = `${year}-${pad(month + 1)}` <= berlinToday().slice(0, 7);
  /* 독일어 달력은 월요일부터, 한국어와 영어 달력은 일요일부터 (예약 화면과 같다) */
  const first = lang === 'de' ? 1 : 0, name = new Intl.DateTimeFormat(TAG[lang], { weekday: 'short', timeZone: 'UTC' });
  $('week').innerHTML = Array.from({ length: 7 }, (_, i) => `<span>${esc(name.format(new Date(Date.UTC(2027, 0, 3 + first + i))))}</span>`).join('');   // 2027-01-03 은 일요일
  const lead = (new Date(year, month, 1).getDay() - first + 7) % 7;
  const draw = (data) => { $('days').innerHTML = '<span></span>'.repeat(lead) + dates().map((ymd) => `<button type="button" class="day" data-day="${ymd}" aria-label="${esc(dayText(ymd, lang, true))}" aria-pressed="${ymd === day}"${data && isFree(data, ymd) ? '' : ' disabled'}>${Number(ymd.slice(8))}${ymd === day ? pen('oval') : ''}</button>`).join(''); };
  draw(months[monthKey()]); $('calNote').textContent = months[monthKey()] ? '' : t('loading');
  return loadMonth().then((data) => {
    if (seq !== calSeq) return;           // 그 사이 다른 달로 넘어갔다
    draw(data); $('calNote').textContent = dates().some((d) => isFree(data, d)) ? '' : t('noDays');
  }).catch(() => { if (seq === calSeq) { $('calNote').textContent = t('calFail'); $('calNote').append(again(renderCal)); } });
}
/* 이번 달에 빈 날이 없으면(월말·휴무) 다음 달을 연다 — 두 달까지만 넘어가 본다 */
function openFirstFree(hops) {
  const seq = ++calSeq;
  loadMonth().then((data) => {
    if (seq !== calSeq) return;
    if (hops > 0 && !dates().some((d) => isFree(data, d))) { step(1); renderCal(); openFirstFree(hops - 1); return; }
    renderCal();
  }).catch(renderCal);
}
function renderTimes() {
  $('timesTitle').textContent = day ? dayText(day, lang, true) : '';
  $('slots').innerHTML = (slots || []).map((s) => `<button type="button" class="slot${s === time ? ' on' : ''}" data-time="${esc(s)}" aria-pressed="${s === time}">${esc(timeText(s, lang).replace(/\sUhr$/, ''))}${s === time ? pen('loop') : ''}</button>`).join('');
  $('slotNote').textContent = !day || (slots && slots.length) ? '' : slotsBad ? t('timesFail') : slots ? t('noTimes') : t('loading');
  if (slotsBad && day) $('slotNote').append(again(() => pickDay(day)));
  renderBar();
}
/* 달력의 시간은 30분까지 지난 것일 수 있다 — 고른 날의 시간은 새로 묻는다 */
function pickDay(ymd) {
  const seq = ++slotSeq;
  day = ymd; time = ''; slots = null; slotsBad = false;
  renderCal(); renderTimes();
  return get('select-pickup-slots', { date: ymd, ignoreEventId: session.existingPickupEventId || '' }).then((data) => {
    if (seq !== slotSeq) return;
    const list = (data && (data.slots || data)) || [];
    slots = (Array.isArray(list) ? list : []).map((s) => (typeof s === 'string' ? s : (s && (s.time || s.value)) || '')).filter(Boolean);
    renderTimes();
  }).catch(() => { if (seq === slotSeq) { slotsBad = true; renderTimes(); } })
    .then(() => { if (seq === slotSeq) document.querySelector('.times').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); });
}
function renderBar() {
  $('bar').classList.toggle('hidden', view !== 'choose');
  $('barMain').textContent = day && time ? momentText(day, time, lang) : day ? t('pickTime') : t('pickDay');
  $('book').textContent = busy ? t('booking') : t('book'); $('book').disabled = busy || !time;
  $('rail').style.setProperty('--p', view === 'booked' ? '100%' : view !== 'choose' ? '0%' : time ? '80%' : day ? '50%' : '20%');
}
function book() {
  if (busy || !day || !time) return;
  busy = true; say(''); renderBar();
  post('select-pickup-schedule', { sessionId: id, pickupDate: day, pickupTime: time }).then((data) => {
    busy = false; at = (data && data.pickupAt) || `${day} ${time}`; fresh = !(data && data.unchanged);   // 같은 시간을 다시 고르면 메일이 나가지 않는다
    session.existingPickupAt = at;
    if (data && data.eventId) session.existingPickupEventId = data.eventId;
    show('booked', true);
  }).catch((err) => {
    busy = false; renderBar(); say(why(err));
    if (err && err.server) { months = {}; pickDay(day); }   // 거절(대개 방금 마감된 시간)이면 새로 그린다. 연결 문제면 고른 시간을 그대로 둔다
  });
}

/* ---------- 우편으로 바꾸기 ---------- */
const isLatin = (v) => /^[\x20-\x7E\r\n\u00A0-\u024F€]*$/.test(v);   // 독일 우편은 한글을 읽지 못한다 — 서버도 같은 것을 본다
function mail() {
  if (busy) return;
  const name = $('mailName').value.trim(), addr = $('mailAddr').value.trim();
  const bad = !name ? 'mailName' : !addr ? 'mailAddr' : !isLatin(name) ? 'mailName' : !isLatin(addr) ? 'mailAddr' : '';
  const tell = (text) => { $('mailBad').textContent = text; $('mailBad').hidden = !text; };
  ['mailName', 'mailAddr'].forEach((f) => $(f).setAttribute('aria-invalid', String(f === bad)));
  tell(bad ? t(name && addr ? 'mailLatinOnly' : 'mailNeed') : '');
  if (bad) { $(bad).focus(); return; }
  busy = true; $('mailSend').disabled = true; $('mailSend').textContent = t('sending');
  post('select-delivery-switch-mail', { sessionId: id, mailName: name, mailAddress: addr }).then((data) => {
    extra = (data && data.mailAddressText) ? String(data.mailAddressText) : `${name}\n${addr}`;
    tellInfo('infoSwitched', true);
  }).catch((err) => tell(why(err))).finally(() => { busy = false; $('mailSend').disabled = false; $('mailSend').textContent = t('mailSend'); });
}

/* ---------- 화면 ---------- */
function say(text) { $('note').querySelector('p').textContent = text; $('note').classList.toggle('on', !!text); }
function tellInfo(key, moved) { about = key; show('info', moved); }
function show(next, moved) {
  view = next; render();
  if (!moved) return;
  scrollTo(0, 0); const h = $(next).querySelector('h1'); if (h) h.focus({ preventScroll: true });
  if (next === 'booked') stroke($('booked').querySelector('.pen'), 700);
}
function renderBooked() {
  const ymd = at.slice(0, 10), part = (o) => (isYmd(ymd) ? new Intl.DateTimeFormat(TAG[lang], { ...o, timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`)) : '');
  const can = !!String(session.printDoneAt || '').trim();   // 옛 흐름(인화 전에 예약)은 여기에서 바꿀 수 없다
  const [street, city, door] = t('address').split('\n');
  $('booked').innerHTML = `<div class="side"><div class="hung sway"><div class="print leaf"><span>${esc(part({ month: 'long' }))}</span><b>${Number(ymd.slice(8)) || ''}</b><span>${esc(part({ weekday: 'long' }))}</span></div></div>`
    + `<div class="tag"><p class="tag-date">${esc(timeText(at.slice(11, 16), lang))}${pen('loop')}</p><p>${esc(street)}<br>${esc(city)}</p></div></div>`
    + `<h1 tabindex="-1">${esc(t(fresh ? 'booked' : 'current'))}</h1>${can ? `<p>${esc(t(fresh ? 'bookedNote' : 'currentNote'))}</p>` : ''}<p>${esc(door)}</p>`
    + `<div class="acts"><a class="ghost-btn" href="${MAP}" target="_blank" rel="noopener">${esc(t('map'))}</a>${can ? `<button type="button" class="ghost-btn" data-change>${esc(t('change'))}</button>` : ''}</div>`;
}
function render() {
  document.documentElement.lang = lang; document.title = `${t('title')} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const on = b.dataset.lang === lang; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  $('waiting').hidden = view !== 'wait'; $('waiting').textContent = t('loading'); $('foot').textContent = t('foot');
  ['info', 'booked', 'choose'].forEach((v) => { $(v).hidden = view !== v; });
  $('note').querySelector('button').setAttribute('aria-label', t('close')); say('');
  if (view === 'info') {
    const [h, p] = t(about);
    $('info').querySelector('h1').textContent = h; $('info').querySelector('p').textContent = extra ? `${extra}\n\n${p}` : p;
    $('retry').hidden = about !== 'infoOffline'; $('retry').textContent = t('retry');
  }
  if (view === 'booked') renderBooked();
  if (view === 'choose') {
    $('chooseTitle').textContent = t('h'); $('chooseLede').textContent = t('lede'); $('prev').setAttribute('aria-label', t('prev')); $('next').setAttribute('aria-label', t('next'));
    renderCal(); renderTimes();
  }
  renderBar();
  $('mail').hidden = !(['booked', 'choose'].includes(view) || (view === 'info' && about === 'infoPrinting'));   // 찾으러 오시는 주문이면 인화 중에도 우편으로 바꿀 수 있다
  $('mail').querySelector('summary').textContent = t('mail');
  ['Copy', 'Latin', 'Send'].forEach((k) => { $(`mail${k}`).textContent = t(`mail${k}`); }); $('mailNameLabel').textContent = t('mailName'); $('mailAddrLabel').textContent = t('mailAddr'); $('mailBad').hidden = true;
}
function choose(moved) {
  [year, month] = berlinToday().split('-').map(Number); month -= 1; day = time = ''; slots = null;
  show('choose', moved); openFirstFree(2);
}
function load() {
  if (!id) { tellInfo('infoLink'); return; }
  show('wait');
  get('select-session', { id }).then((data) => {
    /* 낸 세션은 { ok:false, submitted:true } 로 온다 — 안내를 받은 손님은 모두 낸 상태다 */
    if (!data || (data.ok === false && !data.submitted)) { tellInfo('infoLink'); return; }
    session = data;
    if (!chosen) lang = known(String(data.lang || '').toLowerCase()) || 'ko';
    const method = String(data.existingDeliveryMethod || '').trim();
    at = String(data.existingPickupAt || '').trim().replace('T', ' ');
    if (data.finalLocked) { tellInfo(!String(data.handoverAt || '').trim() ? 'infoDone' : method === 'mail' ? 'infoShipped' : 'infoGot'); return; }
    if (method !== 'pickup') { tellInfo(method === 'mail' ? 'infoMail' : 'infoOther'); return; }
    if (!$('mailName').value && isLatin(String(data.name || ''))) $('mailName').value = String(data.name || '');   // 한글 이름을 채워 두면 보낼 때 거절된다
    if (at) show('booked'); else if (!String(data.printDoneAt || '').trim()) tellInfo('infoPrinting'); else choose();
  }).catch((err) => tellInfo(err && err.server ? 'infoLink' : 'infoOffline'));
}

$('days').addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (!b || b.disabled) return; pickDay(b.dataset.day); const now = $('days').querySelector(`[data-day="${day}"]`); now.focus({ preventScroll: true }); stroke(now.querySelector('.pen')); });
$('slots').addEventListener('click', (e) => { const b = e.target.closest('[data-time]'); if (!b) return; time = b.dataset.time; renderTimes(); say(''); const now = $('slots').querySelector('.on'); now.focus({ preventScroll: true }); stroke(now.querySelector('.pen')); });
$('prev').addEventListener('click', () => { step(-1); renderCal(); });
$('next').addEventListener('click', () => { step(1); renderCal(); });
$('book').addEventListener('click', book);
$('booked').addEventListener('click', (e) => { if (e.target.closest('[data-change]')) choose(true); });
$('mailSend').addEventListener('click', mail);
$('retry').addEventListener('click', load);
$('note').querySelector('button').addEventListener('click', () => say(''));
document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; chosen = true; lang = b.dataset.lang; render(); });
swingOnScroll(); load();
