/* Studio mean — 온라인 철회 (§ 356a BGB). docs/widerruf-function-plan.md
 * 입구 「Vertrag widerrufen」(예약 사이트 하단·고객 포털) → 이 페이지: 이름·계약·이메일 → 「Widerruf bestätigen」
 * → 서버 booking-withdraw 가 접수 시각을 찍고 수신확인 메일을 보낸다. 로그인 없음(법문 "ohne Weiteres").
 * ?ref=<포털 서명 ref> 로 오면 예약을 불러와 미리 채운다(고객이 확인·수정). 순수 JS, 빌드 없음. */
(function () {
  'use strict';

  var API_BASE = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
  var LANG_KEY = 'studio-mean-lang'; // 예약 페이지와 같은 키 — 고르던 언어로 열린다
  var W = window.SM_WIDERRUF_TEXT;
  var params = new URLSearchParams(location.search);
  var ref = (params.get('ref') || '').trim();
  // 셀렉 사이트 하단 링크(what=select) — 촬영 예약이 아니라 셀렉 유료 추가 주문의 철회다
  var what = params.get('what') === 'select' ? 'select' : '';
  var lang = normalizeLang(params.get('lang') || storedLang() || 'ko');
  var sending = false;

  var T = {
    ko: {
      intro: '여기에서 예약 계약을 철회하실 수 있습니다. 내용을 확인하고 「철회 확정」을 누르시면 접수한 내용과 시각을 바로 메일로 보내 드립니다.',
      name: '이름', contract: '철회할 계약', email: '접수 확인을 받을 이메일', mail: '이메일',
      contractHint: '예약한 상품과 촬영 날짜, 또는 계약 번호를 적어 주세요. 예: 스튜디오 Basic, 2027년 3월 10일 11:00',
      emailHint: '접수 확인을 이 주소로 보내 드립니다.',
      statement: '보내실 내용', statementDone: '보내신 내용', sending: '보내는 중',
      errName: '이름을 적어 주세요.', errContract: '철회할 계약을 적어 주세요.', errEmail: '이메일 주소를 다시 확인해 주세요.',
      errGeneric: '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요. studio.mean.de@gmail.com 으로 철회하신다고 메일을 보내셔도 됩니다. 기간 안에 보내신 메일은 똑같이 효력이 있습니다.',
      doneTitle: '철회를 접수했습니다.',
      doneText: '같은 내용을 {email} 으로 보내 드렸습니다.',
      doneNoMail: '확인 메일을 보내지 못했습니다. 저희가 따로 연락드리겠습니다. 이 화면을 저장해 두세요.',
      received: '접수 시각', clock: '독일 시간',
      pass: '여권·비자 사진 예약은 구속력이 없어 철회하지 않으셔도 됩니다. 예약 메일의 「예약 취소 요청」을 눌러 주세요.',
      foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.'
    },
    en: {
      intro: 'You can withdraw from your booking contract here. Check the details and press “Confirm withdrawal”. We’ll email you right away with what we received and when.',
      name: 'Name', contract: 'Contract to withdraw from', email: 'Email for the confirmation of receipt', mail: 'Email',
      contractHint: 'Your package and the date of the shoot, or the contract number. Example: Studio Basic, March 10, 2027, 11:00',
      emailHint: 'We’ll send the confirmation of receipt to this address.',
      statement: 'Your statement', statementDone: 'Your statement', sending: 'Sending',
      errName: 'Please enter your name.', errContract: 'Please describe the contract.', errEmail: 'Please check the email address.',
      errGeneric: 'That didn’t go through. Please try again in a moment, or email your withdrawal to studio.mean.de@gmail.com. An email sent within the withdrawal period is just as valid.',
      doneTitle: 'We’ve received your withdrawal.',
      doneText: 'We’ve sent the same details to {email}.',
      doneNoMail: 'We couldn’t send the confirmation email, so we’ll contact you separately. Please save this page.',
      received: 'Received', clock: 'German time',
      pass: 'Passport and visa photo appointments aren’t binding, so you don’t need to withdraw. Just use “Request cancellation” in your booking email.',
      foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.'
    },
    de: {
      intro: 'Hier können Sie Ihren Vertrag widerrufen. Prüfen Sie die Angaben und klicken Sie auf „Widerruf bestätigen“. Sie erhalten sofort eine E-Mail mit dem Inhalt und dem Zeitpunkt des Eingangs.',
      name: 'Name', contract: 'Vertrag, den Sie widerrufen', email: 'E-Mail für die Eingangsbestätigung', mail: 'E-Mail',
      contractHint: 'Gebuchtes Paket und Termin oder Vertragsnummer. Beispiel: Studio Basic, 10. März 2027, 11:00 Uhr',
      emailHint: 'An diese Adresse schicken wir die Eingangsbestätigung.',
      statement: 'Ihre Erklärung', statementDone: 'Ihre Erklärung', sending: 'Wird gesendet',
      errName: 'Bitte geben Sie Ihren Namen ein.', errContract: 'Bitte geben Sie den Vertrag an.', errEmail: 'Bitte prüfen Sie die E-Mail-Adresse.',
      errGeneric: 'Das hat nicht geklappt. Bitte versuchen Sie es gleich noch einmal oder senden Sie Ihren Widerruf per E-Mail an studio.mean.de@gmail.com. Eine E-Mail innerhalb der Frist ist genauso wirksam.',
      doneTitle: 'Ihr Widerruf ist eingegangen.',
      doneText: 'Dieselben Angaben haben wir an {email} geschickt.',
      doneNoMail: 'Die Bestätigung per E-Mail konnten wir nicht senden. Wir melden uns deshalb bei Ihnen. Bitte speichern Sie diese Seite.',
      received: 'Eingegangen am', clock: 'deutsche Zeit',
      pass: 'Termine für Pass- und Visafotos sind unverbindlich, ein Widerruf ist nicht nötig. Sagen Sie den Termin einfach über „Stornierung anfragen“ in Ihrer Buchungs-E-Mail ab.',
      foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.'
    }
  };

  function normalizeLang(l) {
    l = String(l || '').toLowerCase().slice(0, 2);
    return (l === 'en' || l === 'de') ? l : 'ko';
  }
  function storedLang() { try { return localStorage.getItem(LANG_KEY) || ''; } catch (e) { return ''; } }
  function $(id) { return document.getElementById(id); }
  function el(tag, text, cls) { var n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; }
  function form() { return $('wrForm'); }
  /* '2027-01-15 14:30' → 그 나라 말로. 계약을 가리키는 글이라 해를 늘 적는다 */
  function when(ymd, hm) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '')), t = String(hm || '').trim();
    var day = m ? new Intl.DateTimeFormat({ ko: 'ko-KR', en: 'en-US', de: 'de-DE' }[lang], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(ymd + 'T12:00:00Z')) : String(ymd || '');
    return day + (t ? (lang === 'ko' ? ' ' : ', ') + t + (lang === 'de' ? ' Uhr' : '') : '');
  }

  function renderLegal() {
    var box = $('legal');
    if (!W || !box) return;
    var block = function (t, langAttr, cls) {
      var wrap = document.createElement('div');
      wrap.lang = langAttr;
      if (cls) wrap.className = cls;
      wrap.appendChild(el('h2', t.title));
      t.sections.forEach(function (s) {
        wrap.appendChild(el('h3', s.h));
        s.ps.forEach(function (p) { wrap.appendChild(el('p', p)); });
      });
      wrap.appendChild(el('h3', t.noteTitle));
      wrap.appendChild(el('p', t.note));
      return wrap;
    };
    box.replaceChildren(el('p', W[lang].intro));
    if (lang !== 'de') box.appendChild(el('p', W[lang].bindingNote, 'wr-binding'));
    if (lang !== 'de') box.appendChild(block(W[lang], lang));
    var original = block(W.de, 'de', lang !== 'de' ? 'wr-original' : '');
    original.appendChild(el('h3', W.de.formTitle));
    if (lang !== 'de') original.appendChild(el('p', W[lang].formNote, 'wr-binding'));
    original.appendChild(el('p', W.de.formNote));
    W.de.form.forEach(function (line) { original.appendChild(el('p', line, 'wr-form-line')); });
    box.appendChild(original);
  }

  function render() {
    var t = T[lang];
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function (b) {
      b.classList.toggle('active', b.dataset.lang === lang);
      b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    });
    if (W) {
      $('pageTitle').textContent = W[lang].withdrawLabel;
      $('confirmBtn').textContent = sending ? t.sending : W[lang].confirmLabel;
      $('statementText').textContent = W[lang].statement;
      $('statementDe').textContent = lang !== 'de' ? W.de.statement : '';
    }
    $('pageIntro').textContent = t.intro;
    $('lblName').textContent = t.name;
    $('lblContract').textContent = t.contract;
    $('hintContract').textContent = t.contractHint;
    $('lblEmail').textContent = t.email;
    $('hintEmail').textContent = t.emailHint;
    $('lblStatement').textContent = t.statement;
    $('passHint').textContent = t.pass;
    $('foot').textContent = t.foot;
    renderLegal();
  }

  function showError(msg) {
    var e = $('formError');
    e.textContent = msg;
    e.classList.toggle('hidden', !msg);
  }

  function requestId() { return 'wdr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10); }

  /* 포털에서 온 경우 — 예약을 불러와 이름·계약·이메일을 미리 채운다. 이미 입력한 칸은 덮지 않는다. */
  function prefill() {
    if (!ref) return;
    fetch(API_BASE + '?api=booking-status&ref=' + encodeURIComponent(ref) + '&_ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        var d = res && (res.data || res);
        if (!res || res.ok === false || !d || d.ok === false) return;
        var f = form();
        if (!f.elements.name.value) f.elements.name.value = d.name || '';
        if (!f.elements.email.value) f.elements.email.value = d.email || '';
        if (!f.elements.contract.value) {
          f.elements.contract.value = what === 'select' && W
            ? W[lang].selectContract + ': ' + [d.product, when(d.date)].filter(Boolean).join(', ')
            : [d.product, when(d.date, d.time)].filter(Boolean).join(', ');
        }
        if (!params.get('lang') && !storedLang() && d.lang) { lang = normalizeLang(d.lang); render(); }
      })
      .catch(function () {});
  }

  function submit(ev) {
    ev.preventDefault();
    if (sending) return;
    var t = T[lang];
    var f = form();
    var name = f.elements.name.value.trim();
    var contract = f.elements.contract.value.trim();
    var email = f.elements.email.value.trim();
    var bad = name.length < 2 ? 'name' : !contract ? 'contract' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'email' : '';
    ['name', 'contract', 'email'].forEach(function (k) { f.elements[k].setAttribute('aria-invalid', String(k === bad)); });
    showError(bad ? { name: t.errName, contract: t.errContract, email: t.errEmail }[bad] : '');
    if (bad) { f.elements[bad].focus(); return; }
    sending = true;
    $('confirmBtn').disabled = true;
    $('confirmBtn').textContent = t.sending;
    // requestId 는 누를 때마다 새로 — 같은 내용의 재전송은 서버가 내용 기준으로 첫 접수를 돌려준다
    fetch(API_BASE + '?api=booking-withdraw', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ requestId: requestId(), data: { ref: ref, what: what, name: name, contract: contract, email: email, lang: lang, website: f.elements.website.value } })
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        var d = res && res.data;
        if (res && res.ok && d && d.ok) { done(name, contract, email, d); return; }
        var code = res && res.error && res.error.message;
        fail(code === 'NAME_REQUIRED' ? t.errName : code === 'CONTRACT_REQUIRED' ? t.errContract : code === 'EMAIL_INVALID' ? t.errEmail : t.errGeneric);
      })
      .catch(function () { fail(t.errGeneric); });
  }

  function fail(msg) {
    sending = false;
    $('confirmBtn').disabled = false;
    render();
    showError(msg);
  }

  function done(name, contract, email, d) {
    var t = T[lang];
    $('formCard').classList.add('hidden');
    $('doneTitle').textContent = t.doneTitle;
    $('doneText').textContent = d.receiptSent ? t.doneText.replace('{email}', email) : t.doneNoMail;
    var rows = [[t.statementDone, W ? W[lang].statement : ''], [t.name, name], [t.contract, contract], [t.mail, email], [t.received, when(String(d.receivedAt || '').slice(0, 10), String(d.receivedAt || '').slice(11)) + ' (' + t.clock + ')']];
    var list = $('doneList');
    list.replaceChildren();
    rows.forEach(function (row) {
      var wrap = document.createElement('div');
      wrap.append(el('dt', row[0]), el('dd', row[1]));
      list.appendChild(wrap);
    });
    $('doneCard').classList.remove('hidden');
    window.scrollTo(0, 0);
    $('doneTitle').focus({ preventScroll: true });
  }

  Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function (btn) {
    btn.addEventListener('click', function () {
      lang = normalizeLang(btn.dataset.lang);
      try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
      render();
    });
  });
  form().addEventListener('submit', submit);
  render();
  if (what === 'select' && !ref && W) form().elements.contract.value = W[lang].selectContract + ': ';
  prefill();
  // 웹앱 콜드 스타트(최대 30초대) 완화 — 폼을 채우는 동안 컨테이너를 데운다
  try { fetch(API_BASE + '?api=warmup', { cache: 'no-store' }).catch(function () {}); } catch (e) {}
})();
