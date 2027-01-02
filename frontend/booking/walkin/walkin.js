/* 방문 접수(스튜디오에서 손님께 여는 링크, ?service=pass|prof|stud|snap|wed|biz|other) — 흰 벽 2027-01-02.
   예약이 아니라 연락처와 인보이스 정보만 받는다. 서버는 고른 것을 손님이 본 말 그대로 저장한다(Code.gs submitWalkinIntake_). */
import { fetchWalkinToken, submitWalkinIntake } from '../../shared/api-booking.js';
import { createRequestId, escapeHtml as esc, isPersonName, NAME_RULE_TEXT } from '../../shared/utils.js';
import { calm, pen, stroke, swing, swingOnScroll } from '../../shared/wall.js';
import { momentText } from '../../shared/dates.js';
import { tilePicture } from '../wall.js';

const LANG_KEY = 'studio-mean-walkin-lang';
const $ = (id) => document.getElementById(id);

const COPY = {
  ko: {
    title: '방문 고객 정보', lede: '연락처와 인보이스에 필요한 정보를 적어 주세요. 이 페이지는 예약이 아닙니다. 일정은 스튜디오에서 안내해 드립니다.',
    service: '어떤 촬영인가요?', many: '여러 개 가능', optional: '선택',
    you: '연락처', name: '이름', phone: '전화번호', email: '이메일 (선택)', emailHint: '적어 주시면 이 내용을 메일로도 보내 드립니다.', address: '주소 (선택)', addressHint: '인보이스에 들어갑니다.',
    payer: '다른 이름으로 입금하시면 그 이름 (선택)', baby: '아기 이름 (선택)', memo: '더 알려 주실 것 (선택)',
    firmToggle: '사업자용 인보이스가 필요합니다', firmName: '사업자명', firmAddress: '사업자 주소 (선택)', firmVat: '부가세 번호, USt-IdNr. (선택)', firmEmail: '인보이스 받을 이메일 (선택)', firmRef: '참조 번호나 메모 (선택)',
    consent: '동의', gdpr: '[필수] 개인정보 수집 및 이용에 동의합니다.', gdprSub: '연락 및 인보이스 발행, 촬영 결과 안내를 위한 최소한의 정보를 처리합니다.',
    ai: '[필수] AI 리터칭/보정 보조 사용 안내에 동의합니다.', aiSub: '리터칭 및 전달 과정에서 AI 보조 도구가 함께 사용될 수 있습니다.',
    marketing: '[선택] 포트폴리오/SNS 활용에 동의합니다.', marketingSub: '완성본 일부가 웹사이트나 SNS 예시 이미지로 사용될 수 있습니다.',
    send: '정보 보내기', sending: '보내는 중', done: '정보를 받았습니다.', doneText: '이제 스튜디오에서 이어서 안내해 드립니다.', again: '다른 분 정보 적기',
    sum: { at: '보내신 시각', service: '촬영', phone: '전화번호', email: '이메일', firm: '인보이스' }, firmYes: '사업자용으로 필요',
    needService: '촬영 종류를 골라 주세요.', needOne: '하나를 골라 주세요.', needCountry: '나라를 하나 이상 골라 주세요.', needName: '이름을 적어 주세요.', needPhone: '전화번호를 적어 주세요.',
    badEmail: '이메일 주소를 다시 확인해 주세요.', needFirm: '사업자명을 적어 주세요.', needConsent: '필수 동의입니다. 확인하고 체크해 주세요.',
    failToken: '연결을 확인하지 못했습니다. 잠시 뒤에 다시 눌러 주세요. 적으신 내용은 그대로 있습니다.', fail: '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요. 적으신 내용은 그대로 있습니다.',
    foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.'
  },
  en: {
    title: 'Your details', lede: 'Please enter your contact details and anything we need for your invoice. This isn’t a booking. We’ll arrange the time in the studio.',
    service: 'What kind of shoot is it?', many: 'select all that apply', optional: 'optional',
    you: 'Your contact details', name: 'Name', phone: 'Phone number', email: 'Email (optional)', emailHint: 'If you enter it, we’ll also email you a copy of these details.', address: 'Address (optional)', addressHint: 'This goes on your invoice.',
    payer: 'Account holder, if it’s someone else (optional)', baby: 'Baby’s name (optional)', memo: 'Anything else we should know (optional)',
    firmToggle: 'I need a business invoice', firmName: 'Company name', firmAddress: 'Company address (optional)', firmVat: 'VAT ID (optional)', firmEmail: 'Email for the invoice (optional)', firmRef: 'Reference number or note (optional)',
    consent: 'Consent', gdpr: '[Required] I agree to the collection and use of personal data.', gdprSub: 'We process only the minimum information needed for contact, invoice handling, and delivery guidance.',
    ai: '[Required] I understand that AI-assisted retouching tools may be used.', aiSub: 'AI tools may be used as supporting tools during retouching and delivery.',
    marketing: '[Optional] I agree to portfolio / social media usage.', marketingSub: 'Some final images may be used as examples on the website or social media.',
    send: 'Send my details', sending: 'Sending', done: 'Thank you. We have your details.', doneText: 'We’ll take it from here in the studio.', again: 'Enter another person',
    sum: { at: 'Sent', service: 'Shoot', phone: 'Phone', email: 'Email', firm: 'Invoice' }, firmYes: 'Business invoice',
    needService: 'Please choose the kind of shoot.', needOne: 'Please choose one.', needCountry: 'Please choose at least one country.', needName: 'Please enter your name.', needPhone: 'Please enter your phone number.',
    badEmail: 'Please check the email address.', needFirm: 'Please enter the company name.', needConsent: 'This one is required. Please read it and check the box.',
    failToken: 'We couldn’t confirm the connection. Please try again in a moment. Nothing you entered is lost.', fail: 'We couldn’t send your details. Please try again in a moment. Nothing you entered is lost.',
    foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.'
  },
  de: {
    title: 'Ihre Angaben', lede: 'Bitte tragen Sie Ihre Kontaktdaten und, falls gewünscht, Ihre Rechnungsangaben ein. Das ist noch keine Buchung. Den Termin besprechen wir im Studio.',
    service: 'Um welches Shooting geht es?', many: 'mehrere möglich', optional: 'optional',
    you: 'Ihre Kontaktdaten', name: 'Name', phone: 'Telefonnummer', email: 'E-Mail (optional)', emailHint: 'Wenn Sie sie angeben, senden wir Ihnen diese Angaben auch per E-Mail.', address: 'Adresse (optional)', addressHint: 'Sie steht dann auf Ihrer Rechnung.',
    payer: 'Kontoinhaber, falls abweichend (optional)', baby: 'Name des Babys (optional)', memo: 'Was wir sonst noch wissen sollten (optional)',
    firmToggle: 'Ich brauche eine Firmenrechnung', firmName: 'Firmenname', firmAddress: 'Firmenadresse (optional)', firmVat: 'USt-IdNr. (optional)', firmEmail: 'E-Mail für die Rechnung (optional)', firmRef: 'Referenznummer oder Notiz (optional)',
    consent: 'Einwilligung', gdpr: '[Pflicht] Ich stimme der Erhebung und Nutzung personenbezogener Daten zu.', gdprSub: 'Es werden nur die notwendigen Daten für Kontakt, Rechnung und weitere Hinweise verarbeitet.',
    ai: '[Pflicht] Ich stimme dem Hinweis zur KI-gestützten Retusche zu.', aiSub: 'KI-Tools können unterstützend bei Retusche und Übergabe eingesetzt werden.',
    marketing: '[Optional] Ich stimme der Nutzung für Portfolio / soziale Medien zu.', marketingSub: 'Einzelne Ergebnisse können als Referenz auf Website oder Social Media genutzt werden.',
    send: 'Angaben senden', sending: 'Wird gesendet', done: 'Vielen Dank, Ihre Angaben sind angekommen.', doneText: 'Wir kümmern uns jetzt im Studio um alles Weitere.', again: 'Angaben für eine weitere Person',
    sum: { at: 'Gesendet', service: 'Shooting', phone: 'Telefon', email: 'E-Mail', firm: 'Rechnung' }, firmYes: 'Firmenrechnung gewünscht',
    needService: 'Bitte wählen Sie aus, um welches Shooting es geht.', needOne: 'Bitte wählen Sie eine Antwort.', needCountry: 'Bitte wählen Sie mindestens ein Land.', needName: 'Bitte geben Sie Ihren Namen ein.', needPhone: 'Bitte geben Sie Ihre Telefonnummer ein.',
    badEmail: 'Bitte prüfen Sie die E-Mail-Adresse.', needFirm: 'Bitte geben Sie den Firmennamen ein.', needConsent: 'Diese Einwilligung ist erforderlich. Bitte lesen und ankreuzen.',
    failToken: 'Die Verbindung konnte nicht geprüft werden. Bitte versuchen Sie es in einem Moment noch einmal. Ihre Angaben bleiben erhalten.', fail: 'Das Senden hat nicht geklappt. Bitte versuchen Sie es in einem Moment noch einmal. Ihre Angaben bleiben erhalten.',
    foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.'
  }
};

/* 고르는 것: [값, 한국어, 영어, 독일어]. 물음(t)과 접수 뒤 요약에 쓰는 짧은 이름(s)은 [한국어, 영어, 독일어] */
const AT = { ko: 1, en: 2, de: 3 };
const ADVISE = ['상담하고 정하기', 'Please advise me', 'Bitte beraten Sie mich'];
const SERVICES = [
  ['pass', '여권·비자 사진', 'Passport or visa photo', 'Pass- oder Visumfoto'], ['prof', '프로필 사진', 'Portrait', 'Porträt'], ['stud', '스튜디오 촬영', 'Studio session', 'Studio-Shooting'],
  ['snap', '야외·홈스냅', 'Outdoors or at home', 'Draußen oder zu Hause'], ['wed', '웨딩', 'Wedding', 'Hochzeit'], ['biz', '기업·행사', 'Business or event', 'Firma oder Veranstaltung'], ['other', '그 밖의 촬영', 'Something else', 'Etwas anderes']
];
const DETAIL = {
  prof: [['profile_basic', '기본 프로필', 'Basic portrait', 'Basic-Porträt'], ['profile_business', '비즈니스·링크드인', 'Business or LinkedIn', 'Business oder LinkedIn'], ['profile_actor', '배우·아티스트', 'Actor or artist', 'Schauspiel oder Kunst'], ['profile_consult', ...ADVISE]],
  stud: [['studio_family', '가족', 'Family', 'Familie'], ['studio_baby_100', '백일', '100 days', '100-Tage-Fotos'], ['studio_baby_first', '돌', 'First birthday', 'Erster Geburtstag'], ['studio_couple', '커플·개인', 'Couple or individual', 'Paar oder einzeln'], ['studio_consult', ...ADVISE]],
  snap: [['snap_1h', '야외 1시간', 'Outdoors, 1 hour', 'Draußen, 1 Stunde'], ['snap_2h', '야외 2시간', 'Outdoors, 2 hours', 'Draußen, 2 Stunden'], ['snap_home', '홈스냅', 'At home', 'Zu Hause'], ['snap_consult', ...ADVISE]],
  wed: [['wed_standesamt', '암트 결혼식', 'Civil ceremony (Standesamt)', 'Standesamt'], ['wed_pre', '프리웨딩', 'Pre-wedding shoot', 'Pre-Wedding-Shooting'], ['wed_day', '결혼식 당일', 'Wedding day', 'Hochzeitsreportage'], ['wed_consult', ...ADVISE]],
  biz: [['biz_photo', '행사 사진', 'Event photos', 'Eventfotos'], ['biz_video', '행사 영상', 'Event video', 'Eventvideo'], ['biz_photo_video', '사진과 영상', 'Photos and video', 'Fotos und Video'], ['biz_team_profile', '팀 프로필', 'Team portraits', 'Teamporträts'], ['biz_consult', ...ADVISE]],
  other: [['other_consult', ...ADVISE], ['other_undecided', '아직 못 정했습니다', 'Not decided yet', 'Noch offen'], ['other_custom', '따로 적겠습니다', 'I’ll describe it below', 'Ich beschreibe es unten']]
};
const QUESTIONS = {
  serviceDetail: { t: ['무엇을 찍으시나요?', 'What would you like?', 'Was wünschen Sie sich?'], s: ['내용', 'Details', 'Inhalt'] },
  passCountries: { t: ['어느 나라에 내는 사진인가요?', 'Which country is it for?', 'Für welches Land ist das Foto?'], s: ['나라', 'Country', 'Land'], many: true, need: 'needCountry', c: [['de', '독일', 'Germany', 'Deutschland'], ['kr', '한국', 'Korea', 'Korea'], ['us', '미국', 'USA', 'USA'], ['eu', 'EU·쉥겐', 'EU or Schengen', 'EU oder Schengen'], ['other_multi', '그 밖의 나라', 'Another country', 'Ein anderes Land']] },
  passPurpose: { t: ['어디에 쓰시나요?', 'What is it for?', 'Wofür brauchen Sie es?'], s: ['용도', 'Purpose', 'Zweck'], need: 'needOne', c: [['passport', '여권·신분증', 'Passport or ID card', 'Reisepass oder Ausweis'], ['visa', '비자', 'Visa', 'Visum'], ['resident', '체류증', 'Residence permit', 'Aufenthaltstitel'], ['application', '이력서', 'Job application', 'Bewerbung'], ['document', '그 밖의 증명사진', 'Another ID photo', 'Anderes Passbild']] },
  passPeople: { t: ['몇 분이 찍으시나요?', 'How many people?', 'Für wie viele Personen?'], s: ['인원', 'People', 'Personen'], c: [['1', '1명', '1', '1'], ['2', '2명', '2', '2'], ['3', '3명', '3', '3'], ['4', '4명', '4', '4'], ['5plus', '5명 이상', '5 or more', '5 oder mehr']] },
  shootingLocation: { t: ['어디에서 찍을까요?', 'Where should we shoot?', 'Wo soll das Shooting stattfinden?'], s: ['장소', 'Location', 'Ort'], need: 'needOne', c: [['studio_mean', '스튜디오', 'At the studio', 'Im Studio'], ['frankfurt', '프랑크푸르트', 'Frankfurt', 'Frankfurt'], ['oberursel_bad_homburg', '오버우어젤·바트홈부르크', 'Oberursel or Bad Homburg', 'Oberursel oder Bad Homburg'], ['mainz_heidelberg', '마인츠·하이델베르크', 'Mainz or Heidelberg', 'Mainz oder Heidelberg'], ['customer_location', '제가 정한 곳', 'A place of my choice', 'Ort meiner Wahl'], ['undecided', '아직 모릅니다', 'Not decided yet', 'Noch offen']] },
  eventCompany: { t: ['누가 여는 행사인가요?', 'Who is hosting?', 'Wer veranstaltet?'], s: ['주최', 'Host', 'Veranstalter'], c: [['company', '회사', 'A company', 'Firma'], ['agency', '기관·에이전시', 'An organization or agency', 'Organisation oder Agentur'], ['private_event', '개인', 'A private host', 'Privat'], ['brand_project', '브랜드·프로젝트', 'A brand or project', 'Marke oder Projekt'], ['undecided', '아직 모릅니다', 'Not decided yet', 'Noch offen']] },
  eventDetails: { t: ['얼마나 걸리나요?', 'How long will it take?', 'Wie lange dauert es?'], s: ['길이', 'Length', 'Dauer'], c: [['short_event', '2시간 안팎', 'About 2 hours', 'Etwa 2 Stunden'], ['full_event', '반나절 이상', 'Half a day or longer', 'Einen halben Tag oder länger'], ['quote_needed', ...ADVISE]] },
  preferredSchedule: { t: ['언제가 좋으세요?', 'When would suit you?', 'Wann passt es Ihnen?'], s: ['희망 일정', 'Preferred time', 'Wunschtermin'], c: [['today_asap', '지금 바로', 'Right now, if possible', 'Am liebsten sofort'], ['today_morning', '오늘 오전', 'This morning', 'Heute Vormittag'], ['today_afternoon', '오늘 오후', 'This afternoon', 'Heute Nachmittag'], ['this_week', '이번 주', 'This week', 'Diese Woche'], ['next_week', '다음 주', 'Next week', 'Nächste Woche'], ['studio_guidance', ...ADVISE]] }
};
const ASK = {
  pass: ['passCountries', 'passPurpose', 'passPeople'], prof: ['serviceDetail', 'preferredSchedule'], stud: ['serviceDetail', 'preferredSchedule'], snap: ['serviceDetail', 'shootingLocation', 'preferredSchedule'],
  wed: ['serviceDetail', 'shootingLocation', 'preferredSchedule'], biz: ['serviceDetail', 'shootingLocation', 'eventCompany', 'eventDetails', 'preferredSchedule'], other: ['serviceDetail', 'preferredSchedule']
};
const ALIAS = { passport: 'pass', visa: 'pass', profile: 'prof', studio: 'stud', outdoor: 'snap', wedding: 'wed', prewedding: 'wed', event: 'biz', corporate: 'biz' };
const PHOTO = { stud: 'stud', snap: 'snap', wed: 'wed', biz: 'b2b', pass: 'pass' };   // 고른 촬영에 맞는 사진이 걸린다

const query = new URLSearchParams(location.search);
const known = (l) => (AT[l] ? l : '');
const store = (v) => { try { if (v) localStorage.setItem(LANG_KEY, v); return localStorage.getItem(LANG_KEY); } catch { return ''; } };
const asked = () => { const s = String(query.get('service') || '').trim().toLowerCase(); return SERVICES.some((o) => o[0] === s) ? s : ALIAS[s] || ''; };
let lang = known(String(query.get('lang') || '').trim().toLowerCase()) || known(store()) || known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en';
let service = asked(), picked = {}, token = '', tokenAt = 0, sending = false, sent = null, hung = '';
const t = (key) => COPY[lang][key], form = $('form');

/* ---------- 고르기 ---------- */
const optionsOf = (q) => (q === 'serviceGroup' ? SERVICES : q === 'serviceDetail' ? DETAIL[service] || [] : QUESTIONS[q].c);
const chosen = (q) => (q === 'serviceGroup' ? (service ? [service] : []) : picked[q] || []);
const say = (q) => optionsOf(q).filter((o) => chosen(q).includes(o[0])).map((o) => o[AT[lang]]).join(', ');
const chips = (q) => optionsOf(q).map((o) => { const on = chosen(q).includes(o[0]); return `<button type="button" class="chip${on ? ' on' : ''}" data-v="${o[0]}" aria-pressed="${on}">${esc(o[AT[lang]])}${on ? pen('loop') : ''}</button>`; }).join('');
const box = (q) => form.querySelector(`[data-q="${q}"]`);
function drawDetails() {
  $('details').innerHTML = (ASK[service] || []).map((q) => { const s = QUESTIONS[q]; return `<section class="q"><h2 id="h-${q}">${esc(s.t[AT[lang] - 1])}${s.many || !s.need ? `<small>${esc(t(s.many ? 'many' : 'optional'))}</small>` : ''}</h2><div class="chips" role="group" aria-labelledby="h-${q}" data-q="${q}">${chips(q)}</div></section>`; }).join('');
  $('baby').hidden = service !== 'stud';
  const photo = PHOTO[service] || 'prof';
  if (photo !== hung) { hung = photo; $('hung').innerHTML = tilePicture(photo); swing(0.2); }
}
function pick(q, v) {
  tell('');
  if (q === 'serviceGroup') { if (service !== v) { service = v; picked = {}; form.elements.babyName.value = ''; drawDetails(); } }
  else if (QUESTIONS[q].many) { const now = chosen(q); picked[q] = now.includes(v) ? now.filter((x) => x !== v) : [...now, v]; }
  else picked[q] = chosen(q)[0] === v && !QUESTIONS[q].need ? [] : [v];   // 안 골라도 되는 것은 다시 누르면 풀린다
  box(q).innerHTML = chips(q);
  const now = box(q).querySelector(`[data-v="${v}"]`); now.focus({ preventScroll: true }); stroke(now.querySelector('.pen'));
}

/* ---------- 안내는 고칠 자리 바로 아래, 전송 실패는 보내기 단추 위 ---------- */
function tell(text, field) {
  $('said').textContent = text; $('said').hidden = !text;
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  $('send').before($('said'));
  if (!text || !field) return;
  const chipBox = box(field), el = chipBox ? chipBox.querySelector('button') : form.elements[field];
  (chipBox || el.closest('label')).after($('said'));
  if (!chipBox) el.setAttribute('aria-invalid', 'true');
  el.focus({ preventScroll: true });
  (chipBox ? chipBox.closest('.q') : el.closest('label')).scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
}
/* [안내 문장, 고칠 곳] — 없으면 null. 서버(assertPublicWalkinPayload_)와 같은 것을 본다 */
function problem() {
  const v = (name) => form.elements[name].value.trim(), on = (name) => form.elements[name].checked;
  if (!service) return ['needService', 'serviceGroup'];
  const miss = ASK[service].find((q) => (QUESTIONS[q].need || (service === 'other' && q === 'serviceDetail')) && !chosen(q).length);
  if (miss) return [QUESTIONS[miss].need || 'needOne', miss];
  if (!v('name')) return ['needName', 'name'];
  if (!isPersonName(v('name'))) return [NAME_RULE_TEXT[lang], 'name'];
  if (!v('phone')) return ['needPhone', 'phone'];
  if (v('email') && !/^\S+@\S+\.\S+$/.test(v('email'))) return ['badEmail', 'email'];
  if (on('businessInvoiceNeeded') && !v('businessCompanyName')) return ['needFirm', 'businessCompanyName'];
  if (!on('gdprConsent')) return ['needConsent', 'gdprConsent'];
  if (!on('aiConsent')) return ['needConsent', 'aiConsent'];
  return null;
}

/* ---------- 보내기 ---------- */
async function newToken() {
  token = ''; tokenAt = Date.now();
  try { token = String((await fetchWalkinToken())?.token || ''); } catch { /* 보낼 때 다시 받아 보고, 그래도 없으면 단추 위에 알린다 */ }
}
function payload() {
  const v = (name) => form.elements[name].value.trim(), on = (name) => form.elements[name].checked, all = Object.keys(QUESTIONS), firm = on('businessInvoiceNeeded');
  const words = Object.fromEntries(all.map((q) => [q, ASK[service].includes(q) ? say(q) : '']));
  return {
    name: v('name'), phone: v('phone'), email: v('email'), address: v('address'), payerName: v('payerName'), babyName: v('babyName'), ...words,
    detailCodes: Object.fromEntries(all.map((q) => [q, chosen(q).join(',')])), memo: v('memo'), lang, serviceGroup: service, serviceLabel: say('serviceGroup'), formToken: token, formStartedAt: String(tokenAt),
    businessInvoiceNeeded: firm, businessCompanyName: firm ? v('businessCompanyName') : '', businessCompanyAddress: firm ? v('businessCompanyAddress') : '', businessVatId: firm ? v('businessVatId') : '', businessInvoiceEmail: firm ? v('businessInvoiceEmail') : '', businessInvoiceRef: firm ? v('businessInvoiceRef') : '',
    gdprConsent: on('gdprConsent'), aiConsent: on('aiConsent'), marketing: on('marketing'), website: form.elements.website.value
  };
}
async function submit(event) {
  event.preventDefault();
  if (sending) return;
  const bad = problem();
  if (bad) { tell(t(bad[0]) || bad[0], bad[1]); return; }
  tell(''); sending = true; drawSend();
  let failure = '';
  try {
    /* 서버의 보안 확인은 30분이면 끝난다. 현장에서 오래 열어 둔 화면이 첫 번째 누름에서 실패하지 않게 25분이 지났으면 새로 받는다.
       서버는 받은 지 2.5초 안에 온 제출을 거르므로(자동 입력 차단) 새로 받은 직후에는 그만큼 기다린다. */
    if (!token || Date.now() - tokenAt > 25 * 60 * 1000) { await newToken(); if (token) await new Promise((ok) => { setTimeout(ok, 3200); }); }
    if (!token) throw Object.assign(new Error(t('failToken')), { code: 'TOKEN' });
    const data = payload(), result = await submitWalkinIntake(data, createRequestId('walkin'));
    sent = { at: String(result?.submittedAt || ''), phone: data.phone, email: data.email, firm: data.businessInvoiceNeeded };
  } catch (err) {
    /* 서버 거절 문장은 한국어뿐이다 — 다른 언어에서는 같은 뜻의 안내를 쓴다. 연결 문제는 api-core 가 언어에 맞는 문장을 준다 */
    failure = err?.code === 'SERVER' && lang !== 'ko' ? t('fail') : err?.message || t('fail');
    newToken();
  }
  sending = false;
  if (failure) { drawSend(); tell(failure); return; }
  render(); scrollTo(0, 0); $('title').focus({ preventScroll: true });
}

/* ---------- 화면 ---------- */
function drawSend() { $('send').textContent = t(sending ? 'sending' : 'send'); $('send').disabled = sending; }
function drawDone() {
  const s = t('sum'), rows = [[s.service, say('serviceGroup')], ...(ASK[service] || []).map((q) => [QUESTIONS[q].s[AT[lang] - 1], say(q)]), [s.phone, sent.phone], [s.email, sent.email], [s.firm, sent.firm ? t('firmYes') : ''], [s.at, momentText(sent.at.slice(0, 10), sent.at.slice(11, 16), lang)]];
  $('sum').innerHTML = rows.filter((r) => r[1]).map((r) => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('');
}
function render() {
  document.documentElement.lang = lang; document.title = `${t('title')} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const on = b.dataset.lang === lang; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  $('title').textContent = t(sent ? 'done' : 'title'); $('lede').textContent = t(sent ? 'doneText' : 'lede');
  form.hidden = !!sent; $('done').hidden = !sent;
  box('serviceGroup').innerHTML = chips('serviceGroup'); drawDetails(); drawSend(); tell('');
  if (sent) drawDone();
}

form.addEventListener('submit', submit);
form.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) pick(b.closest('[data-q]').dataset.q, b.dataset.v); });
form.elements.businessInvoiceNeeded.addEventListener('change', (e) => { $('firm').hidden = !e.target.checked; });
document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; lang = b.dataset.lang; store(lang); render(); });
$('again').addEventListener('click', () => { form.reset(); $('firm').hidden = true; sent = null; service = asked(); picked = {}; newToken(); render(); scrollTo(0, 0); $('title').focus({ preventScroll: true }); });
swingOnScroll(); newToken(); render();
