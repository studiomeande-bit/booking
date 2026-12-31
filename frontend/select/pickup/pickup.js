/* Studio mean — 출력 후 픽업 예약 페이지 (트라이링구얼, 자립형)
   세션ID(?id=)가 접근권한. 서버(select-pickup-schedule)가 인화완료·pickup 방식·슬롯을 재검증한다. */
(function () {
  'use strict';

  var API_BASE = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';
  var STUDIO_ADDR = 'Studio mean · Holzweg-Passage 3, 61440 Oberursel (Taunus)';

  var $ = function (id) { return document.getElementById(id); };
  var qs = new URLSearchParams(location.search);
  var sessionId = String(qs.get('id') || '').trim();

  /* 메일 링크에는 언어가 없다 — 세션을 읽기 전에는 주소의 lang 이나 브라우저 언어, 읽은 뒤에는 세션 언어 */
  var KNOWN = ['ko', 'en', 'de'];
  var LANG = (function () {
    var fromUrl = String(qs.get('lang') || '').toLowerCase();
    if (KNOWN.indexOf(fromUrl) > -1) return fromUrl;
    var nav = String(navigator.language || '').slice(0, 2).toLowerCase();
    return KNOWN.indexOf(nav) > -1 ? nav : 'en';
  })();
  var session = null;
  var calYear = 0, calMonth = 0; // calMonth: 0-based (백엔드 getSelectPickupCalendarBatch_와 동일)
  var calCache = {};             // 'y-m' → {unavail:[], slotsByDate:{}}
  var calSeq = 0, slotSeq = 0;   // 늦게 온 답을 버리는 번호표 — 화살표를 두 번 누르면 두 달이 한 제목 아래 겹쳐 그려졌다
  var selDate = '', selTime = '';
  var busy = false;

  var T = {
    title:      { ko: '픽업 시간 예약', en: 'Book your pickup time', de: 'Abholtermin buchen' },
    titleInfo:  { ko: '인화 사진 수령', en: 'Your prints', de: 'Ihre Abzüge' },
    lede:       { ko: '인화가 끝났습니다. 스튜디오에 방문하실 시간을 골라 주세요.', en: 'Your prints are ready. Choose a time to pick them up at the studio.', de: 'Ihre Abzüge sind fertig. Wählen Sie einen Termin, um sie im Studio abzuholen.' },
    loading:    { ko: '불러오는 중입니다.', en: 'Loading…', de: 'Wird geladen…' },
    noSession:  { ko: '링크를 확인할 수 없습니다. 안내 메일의 버튼을 다시 눌러 주세요.', en: 'We couldn’t open this link. Please use the button in our email again.', de: 'Dieser Link lässt sich nicht öffnen. Bitte nutzen Sie die Schaltfläche in unserer E-Mail noch einmal.' },
    offline:    { ko: '연결되지 않았습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.', en: 'No connection. Please check your internet connection and try again.', de: 'Keine Verbindung. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.' },
    retry:      { ko: '다시 시도', en: 'Try again', de: 'Noch einmal versuchen' },
    notPickup:  { ko: '이 주문은 스튜디오 수령이 아닙니다. 바꾸고 싶으시면 스튜디오로 연락해 주세요.', en: 'This order is not set for pickup at the studio. If you would like to change that, please contact us.', de: 'Für diesen Auftrag ist keine Abholung vorgesehen. Wenn Sie das ändern möchten, schreiben Sie uns bitte.' },
    /* 마감된 세션 — 오류가 아니라 완료 안내다. 수령 여부를 단정하지 않는 문구와, 실제로 수령 기록이
       있을 때만 쓰는 문구를 따로 둔다(어드민에서 수령 전에 먼저 마감하는 경우가 있다). */
    doneGeneric:{ ko: '이 촬영 건은 마무리되었습니다. 이용해 주셔서 감사합니다. 문의는 studio.mean.de@gmail.com 으로 보내 주세요.', en: 'Your order is complete. Thank you. If you have a question, email studio.mean.de@gmail.com.', de: 'Ihr Auftrag ist abgeschlossen. Vielen Dank. Bei Fragen schreiben Sie an studio.mean.de@gmail.com.' },
    handedOver: { ko: '사진을 받아 가셨고 이 촬영 건은 마무리되었습니다. 이용해 주셔서 감사합니다. 문의는 studio.mean.de@gmail.com 으로 보내 주세요.', en: 'You have picked up your prints and your order is complete. Thank you. If you have a question, email studio.mean.de@gmail.com.', de: 'Sie haben Ihre Abzüge abgeholt, Ihr Auftrag ist abgeschlossen. Vielen Dank. Bei Fragen schreiben Sie an studio.mean.de@gmail.com.' },
    shipped:    { ko: '사진을 우편으로 보냈고 이 촬영 건은 마무리되었습니다. 이용해 주셔서 감사합니다. 문의는 studio.mean.de@gmail.com 으로 보내 주세요.', en: 'Your prints have been shipped and your order is complete. Thank you. If you have a question, email studio.mean.de@gmail.com.', de: 'Ihre Abzüge wurden verschickt, Ihr Auftrag ist abgeschlossen. Vielen Dank. Bei Fragen schreiben Sie an studio.mean.de@gmail.com.' },
    isMail:     { ko: '이 주문은 우편으로 보내 드립니다. 발송하면 메일로 알려 드립니다. 추가 비용이 있으면 입금을 확인한 뒤에 보냅니다. 스튜디오 수령으로 바꾸고 싶으시면 연락해 주세요.', en: 'We are sending this order by mail and will email you once it has shipped. If there is an extra charge, we ship after the payment has arrived. If you would rather pick it up, please contact us.', de: 'Diesen Auftrag senden wir Ihnen per Post. Sobald er unterwegs ist, erhalten Sie eine E-Mail. Bei Zusatzkosten versenden wir nach Zahlungseingang. Wenn Sie lieber abholen möchten, schreiben Sie uns bitte.' },
    notPrinted: { ko: '아직 인화 중입니다. 인화가 끝나면 예약 안내 메일을 보내 드립니다.', en: 'Your prints are still being made. We will email you as soon as they are ready.', de: 'Ihre Abzüge sind noch in Arbeit. Sobald sie fertig sind, schreiben wir Ihnen eine E-Mail.' },
    calTitle:   { ko: '날짜 선택', en: 'Choose a date', de: 'Datum wählen' },
    calCopy:    { ko: '스튜디오가 문을 여는 날에만 수령할 수 있습니다.', en: 'Pickup is possible on days when the studio is open.', de: 'Abholung an Tagen, an denen das Studio geöffnet ist.' },
    prevMonth:  { ko: '이전 달', en: 'Previous month', de: 'Vorheriger Monat' },
    nextMonth:  { ko: '다음 달', en: 'Next month', de: 'Nächster Monat' },
    noDays:     { ko: '이 달에는 가능한 날짜가 없습니다. 다음 달을 봐 주세요.', en: 'No dates are available this month. Please look at the next month.', de: 'In diesem Monat ist kein Termin frei. Bitte sehen Sie im nächsten Monat nach.' },
    pickDay:    { ko: '날짜를 먼저 골라 주세요.', en: 'Please choose a date first.', de: 'Bitte wählen Sie zuerst ein Datum.' },
    slotsFor:   { ko: function (d) { return d + ' 가능 시간'; }, en: function (d) { return 'Available on ' + d; }, de: function (d) { return 'Freie Zeiten am ' + d; } },
    noSlots:    { ko: '이 날짜에는 가능한 시간이 없습니다. 다른 날짜를 골라 주세요.', en: 'No times are available on this date. Please choose another day.', de: 'An diesem Tag ist nichts frei. Bitte wählen Sie einen anderen Tag.' },
    confirm:    { ko: '픽업 예약하기', en: 'Book this time', de: 'Termin buchen' },
    confirming: { ko: '예약 중입니다.', en: 'Booking…', de: 'Wird gebucht…' },
    booked:     { ko: '픽업 예약이 완료되었습니다', en: 'Your pickup is booked', de: 'Ihr Abholtermin ist gebucht' },
    successNote:{ ko: '확인 메일을 보냈습니다. 시간은 이 페이지에서 바꾸실 수 있습니다.', en: 'We have sent you a confirmation email. You can change the time on this page.', de: 'Sie erhalten eine Bestätigung per E-Mail. Den Termin können Sie auf dieser Seite ändern.' },
    current:    { ko: '예약된 픽업', en: 'Your pickup', de: 'Ihr Abholtermin' },
    change:     { ko: '다른 시간으로 바꾸기', en: 'Choose a different time', de: 'Anderen Termin wählen' },
    map:        { ko: '지도에서 보기', en: 'Open in Google Maps', de: 'In Google Maps öffnen' },
    loadFail:   { ko: '달력을 불러오지 못했습니다.', en: 'We couldn’t load the calendar.', de: 'Der Kalender konnte nicht geladen werden.' },
    slotsFail:  { ko: '가능한 시간을 불러오지 못했습니다.', en: 'We couldn’t load the available times.', de: 'Die freien Zeiten konnten nicht geladen werden.' },
    msTitle:    { ko: '우편으로 받기', en: 'Delivery by mail', de: 'Lieferung per Post' },
    msCopy:     { ko: '방문이 어려우시면 우편으로 보내 드립니다. 예약된 픽업은 자동으로 취소됩니다. 추가 비용이 있으면 입금을 확인한 뒤에 보냅니다.', en: 'If you can’t come to the studio, we can mail your prints. A booked pickup is canceled automatically. If there is an extra charge, we ship after the payment has arrived.', de: 'Wenn Sie nicht ins Studio kommen können, senden wir Ihnen die Abzüge per Post. Ein gebuchter Abholtermin wird automatisch storniert. Bei Zusatzkosten versenden wir nach Zahlungseingang.' },
    msOpen:     { ko: '우편으로 받기', en: 'Switch to delivery by mail', de: 'Lieferung per Post wählen' },
    msName:     { ko: '받으실 분 이름', en: 'Recipient’s name', de: 'Name des Empfängers' },
    msAddr:     { ko: '주소 (우편번호와 도시 포함)', en: 'Address with postal code and city', de: 'Adresse mit PLZ und Ort' },
    msLatin:    { ko: '이름과 주소는 영문으로 적어 주세요. 예: Hong Gildong, Musterstraße 12, 61440 Oberursel', en: '', de: '' },
    msSubmit:   { ko: '우편으로 받기 확정', en: 'Confirm delivery by mail', de: 'Lieferung per Post bestätigen' },
    msSending:  { ko: '보내는 중입니다.', en: 'Sending…', de: 'Wird gesendet…' },
    msNeedBoth: { ko: '이름과 주소를 모두 적어 주세요.', en: 'Please enter both name and address.', de: 'Bitte geben Sie Name und Adresse ein.' },
    msLatinOnly:{ ko: '이름과 주소는 영문으로만 적어 주세요. 독일 우편은 한글을 읽지 못합니다.', en: 'Please use Latin letters only. The German postal service can’t process Korean characters.', de: 'Bitte verwenden Sie nur lateinische Buchstaben. Die Post kann koreanische Zeichen nicht verarbeiten.' },
    errPostal:  { ko: '주소에 우편번호와 도시를 함께 적어 주세요. 예: 61440 Oberursel', en: 'Please include the postal code and city, for example 61440 Oberursel.', de: 'Bitte geben Sie auch PLZ und Ort an, zum Beispiel 61440 Oberursel.' },
    errCooldown:{ ko: '방금 하신 요청을 처리했습니다. 잠시 뒤에 다시 눌러 주세요.', en: 'Your last request was just processed. Please try again in a moment.', de: 'Ihre letzte Anfrage wurde gerade verarbeitet. Bitte versuchen Sie es in einem Moment noch einmal.' },
    errSlotGone:{ ko: '방금 다른 예약이 들어온 시간입니다. 다른 시간을 골라 주세요.', en: 'That time was just taken. Please choose another one.', de: 'Dieser Termin wurde gerade vergeben. Bitte wählen Sie einen anderen.' },
    errLimit:   { ko: '주소를 여러 번 바꾸셨습니다. 더 바꾸시려면 스튜디오로 연락해 주세요.', en: 'The address has been changed several times. For another change, please contact the studio.', de: 'Die Adresse wurde bereits mehrfach geändert. Für weitere Änderungen schreiben Sie uns bitte.' },
    errGeneric: { ko: '처리하지 못했습니다. 잠시 뒤에 다시 눌러 주세요.', en: 'That didn’t work. Please try again in a moment.', de: 'Das hat nicht geklappt. Bitte versuchen Sie es in einem Moment noch einmal.' },
    msDone:     { ko: '우편으로 보내 드립니다', en: 'We will mail your prints', de: 'Wir senden Ihre Abzüge per Post' },
    msDoneNote: { ko: '확인 메일을 보냈습니다. 발송하면 다시 알려 드립니다.', en: 'We have sent you a confirmation email and will write again once your prints have shipped.', de: 'Sie erhalten eine Bestätigung per E-Mail. Sobald Ihre Abzüge unterwegs sind, melden wir uns wieder.' },
    weekdays:   { ko: ['일','월','화','수','목','금','토'], en: ['Su','Mo','Tu','We','Th','Fr','Sa'], de: ['Mo','Di','Mi','Do','Fr','Sa','So'] }
  };
  function t(key) { var e = T[key]; return e ? (e[LANG] == null ? e.ko : e[LANG]) : key; }

  /* 예약 화면(booking.js formatDateLabel)과 같은 표기 — '2027년 1월 5일(화) 10:30' · 'Di., 5. Jan. 2027, 10:30 Uhr' · 'Tue, Jan 5, 2027, 10:30' */
  function fmtDate(dateStr, timeStr) {
    var p = String(dateStr || '').split('-').map(Number);
    if (!p[0] || !p[1] || !p[2]) return String(dateStr || '');
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
    var day = LANG === 'ko'
      ? p[0] + '년 ' + p[1] + '월 ' + p[2] + '일(' + '일월화수목금토'[d.getUTCDay()] + ')'
      : new Intl.DateTimeFormat(LANG === 'de' ? 'de-DE' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(d);
    if (!timeStr) return day;
    return LANG === 'ko' ? day + ' ' + timeStr : day + ', ' + timeStr + (LANG === 'de' ? ' Uhr' : '');
  }
  function fmtAt(at) { var m = String(at || '').trim().split(/[ T]/); return fmtDate(m[0], (m[1] || '').slice(0, 5)); }
  function monthLabel(y, m) {
    return LANG === 'ko' ? y + '년 ' + (m + 1) + '월'
      : new Intl.DateTimeFormat(LANG === 'de' ? 'de-DE' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m, 1, 12)));
  }

  function buildUrl(route, params) {
    var u = API_BASE + '?api=' + encodeURIComponent(route) + '&_ts=' + Date.now();
    Object.keys(params || {}).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === '') return;
      u += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(v);
    });
    return u;
  }
  // 서버가 거절하면 err.server = true, 연결·지연 문제면 없다 — 안내 문장과 '다시 시도' 여부가 갈린다
  function readAnswer(r) {
    return r.text().then(function (text) {
      var payload; try { payload = JSON.parse(text); } catch (e) { throw new Error('gateway'); }
      if (!payload.ok) {
        var err = new Error((payload.error && payload.error.message) || '');
        err.server = !payload.error || payload.error.code !== 'API_ERROR';   // API_ERROR = 서버 안쪽 오류 — 거절이 아니라 다시 해 볼 일
        throw err;
      }
      return payload.data;
    });
  }
  function fetchJson(url) { return fetch(url, { cache: 'no-store' }).then(readAnswer); }
  function postData(route, data) {
    return fetch(buildUrl(route, {}), {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ data: data })
    }).then(readAnswer);
  }

  function setBanner(msg, cls, retry) {
    var el = $('statusBanner');
    el.textContent = msg;
    el.className = 'status-banner' + (cls ? ' ' + cls : '');
    $('retryBtn').classList.toggle('hidden', !retry);
    $('retryBtn').textContent = t('retry');
  }
  // 누른 버튼 바로 위에 적는다 — 맨 위 배너는 그 순간 화면 밖이다
  function setMsg(id, msg) { $(id).textContent = msg || ''; $(id).classList.toggle('hidden', !msg); }

  // 서버 거절 문장은 한국어다 — 아는 문장은 페이지 언어로, 모르는 문장은 한국어 화면에서만 그대로
  function trErr(err) {
    if (!err || !err.server) return t('offline');
    var m = String(err.message || '');
    if (/우편번호/.test(m)) return t('errPostal');
    if (/방금 요청/.test(m)) return t('errCooldown');
    if (/마감되었습니다/.test(m)) return t('errSlotGone');
    if (/여러 번 요청/.test(m)) return t('errLimit');
    return LANG === 'ko' && /[가-힣]/.test(m) ? m : t('errGeneric');
  }
  // 제목 — 시간을 고를 때와 안내만 할 때가 다르다
  function setHead(choosing) {
    $('pageTitle').textContent = t(choosing ? 'title' : 'titleInfo');
    $('pageLede').textContent = choosing ? t('lede') : '';
    document.title = t(choosing ? 'title' : 'titleInfo') + ' · Studio mean';
  }
  function applyStaticText() {
    document.documentElement.lang = LANG;
    $('prevMonthBtn').setAttribute('aria-label', t('prevMonth'));
    $('nextMonthBtn').setAttribute('aria-label', t('nextMonth'));
    $('calTitle').textContent = t('calTitle');
    $('calCopy').textContent = t('calCopy');
    $('confirmBtn').textContent = t('confirm');
    $('changeBtn').textContent = t('change');
    $('rebookBtn').textContent = t('change');
    $('msTitle').textContent = t('msTitle');
    $('msCopy').textContent = t('msCopy');
    $('msOpenBtn').textContent = t('msOpen');
    $('msNameLabel').textContent = t('msName');
    $('msAddrLabel').textContent = t('msAddr');
    $('msLatin').textContent = t('msLatin');
    $('mapLink').textContent = t('map');
    $('msSubmitBtn').textContent = t('msSubmit');
    var row = $('weekdayRow');
    row.innerHTML = '';
    t('weekdays').forEach(function (w) {
      var s = document.createElement('span'); s.textContent = w; row.appendChild(s);
    });
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  // '오늘'은 스튜디오 기준(Europe/Berlin) — 다른 시간대 고객의 하루 오차 방지
  function todayStr() {
    try {
      return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
  }

  function loadMonth(y, m) {
    var key = y + '-' + m;
    if (calCache[key]) return Promise.resolve(calCache[key]);
    return fetchJson(buildUrl('select-pickup-calendar', { year: y, month: m })).then(function (data) {
      calCache[key] = data || { unavail: [], slotsByDate: {} };
      return calCache[key];
    });
  }

  function isFree(data, dateStr) {
    var slots = (data.slotsByDate || {})[dateStr];
    // 당일 픽업 허용(백엔드가 리드타임 반영해 슬롯 제공) — 과거 날짜만 차단
    return dateStr >= todayStr() && (data.unavail || []).indexOf(dateStr) < 0 && (Array.isArray(slots) ? slots.length > 0 : true);
  }
  function monthDates(y, m) {
    var out = [];
    for (var d = 1, n = new Date(y, m + 1, 0).getDate(); d <= n; d++) out.push(y + '-' + pad2(m + 1) + '-' + pad2(d));
    return out;
  }

  function renderCalendar() {
    var seq = ++calSeq, y = calYear, m = calMonth;
    $('monthLabel').textContent = monthLabel(y, m);
    // 과거 달로는 이동 금지 (베를린 기준 오늘)
    $('prevMonthBtn').disabled = y + '-' + pad2(m + 1) <= todayStr().slice(0, 7);
    var grid = $('calGrid');
    if (!calCache[y + '-' + m]) { grid.innerHTML = ''; $('calNote').textContent = t('loading'); }
    loadMonth(y, m).then(function (data) {
      if (seq !== calSeq) return;           // 그 사이 다른 달로 넘어갔다
      grid.innerHTML = '';
      var dates = monthDates(y, m);
      var lead = new Date(y, m, 1).getDay();
      if (LANG === 'de') lead = (lead + 6) % 7;   // 독일 달력은 월요일부터
      for (var i = 0; i < lead; i++) grid.appendChild(document.createElement('span'));
      dates.forEach(function (dateStr, i) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'day-btn' + (dateStr === selDate ? ' selected' : '');
        btn.textContent = String(i + 1);
        btn.setAttribute('aria-label', fmtDate(dateStr));
        btn.setAttribute('aria-pressed', String(dateStr === selDate));
        btn.disabled = !isFree(data, dateStr);
        btn.addEventListener('click', function () { selectDate(dateStr); });
        grid.appendChild(btn);
      });
      $('calNote').textContent = dates.some(function (d) { return isFree(data, d); }) ? '' : t('noDays');
    }).catch(function () {
      if (seq !== calSeq) return;
      $('calNote').textContent = t('loadFail') + ' ';
      $('calNote').appendChild(retryButton(renderCalendar));
    });
  }

  function retryButton(run) {
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'nav-btn'; btn.textContent = t('retry');
    btn.addEventListener('click', run);
    return btn;
  }

  function slotNote(msg) {
    var p = document.createElement('p');
    p.className = 'empty-state'; p.textContent = msg;
    $('slotGrid').innerHTML = ''; $('slotGrid').appendChild(p);
    return p;
  }

  function selectDate(dateStr) {
    var seq = ++slotSeq;
    selDate = dateStr; selTime = '';
    $('confirmBtn').disabled = true;
    renderCalendar();
    $('slotHint').textContent = t('slotsFor')(fmtDate(dateStr));
    slotNote(t('loading'));
    var grid = $('slotGrid');
    // 신선도: 확정 직전 슬롯은 배치 캐시가 아닌 실시간 조회로 확인
    return fetchJson(buildUrl('select-pickup-slots', { date: dateStr, ignoreEventId: (session && session.existingPickupEventId) || '' }))
      .then(function (data) {
        if (seq !== slotSeq) return;
        var slots = (data && (data.slots || data)) || [];
        if (!Array.isArray(slots) || !slots.length) { slotNote(t('noSlots')); return; }
        grid.innerHTML = '';
        slots.forEach(function (slot) {
          var time = typeof slot === 'string' ? slot : (slot && (slot.time || slot.value)) || '';
          if (!time) return;
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'slot-btn'; btn.textContent = time;
          btn.setAttribute('aria-pressed', 'false');
          btn.addEventListener('click', function () {
            selTime = time;
            Array.prototype.forEach.call(grid.querySelectorAll('.slot-btn'), function (b) {
              b.classList.toggle('selected', b === btn);
              b.setAttribute('aria-pressed', String(b === btn));
            });
            $('confirmBtn').disabled = false;
            setMsg('confirmMsg', '');
          });
          grid.appendChild(btn);
        });
      })
      .catch(function () {
        if (seq !== slotSeq) return;
        slotNote(t('slotsFail') + ' ').appendChild(retryButton(function () { selectDate(dateStr); }));
      });
  }

  function showSuccess(title, when, address, note) {
    ['schedulerCard', 'currentBox', 'mailSwitchCard', 'statusBanner', 'retryBtn'].forEach(function (id) { $(id).classList.add('hidden'); });
    $('pageTitle').textContent = title;
    $('pageLede').textContent = '';
    document.title = title + ' · Studio mean';
    $('successWhen').textContent = when;
    $('successWhen').classList.toggle('hidden', !when);
    $('successAddr').textContent = address;
    $('successNote').textContent = note;
    $('successCard').classList.remove('hidden');
    window.scrollTo(0, 0);
  }

  function onConfirm() {
    if (busy || !selDate || !selTime) return;
    busy = true;
    setMsg('confirmMsg', '');
    var btn = $('confirmBtn');
    btn.disabled = true; btn.textContent = t('confirming');
    postData('select-pickup-schedule', { sessionId: sessionId, pickupDate: selDate, pickupTime: selTime })
      .then(function (data) {
        showSuccess(t('booked'), fmtAt((data && data.pickupAt) || (selDate + ' ' + selTime)), STUDIO_ADDR, t('successNote'));
      })
      .catch(function (err) {
        setMsg('confirmMsg', trErr(err));
        btn.textContent = t('confirm');
        // 서버가 거절했으면(대개 방금 마감된 시간) 최신 상태로 다시 그린다. 연결 문제면 고른 시간을 그대로 두고 다시 누를 수 있게 한다
        if (err && err.server) { calCache = {}; selectDate(selDate); } else btn.disabled = false;
      })
      .then(function () { busy = false; });
  }

  // 이번 달에 빈 날이 없으면(월말·휴무) 다음 달을 연다 — 두 달까지만 넘어가 본다
  function openFirstFreeMonth(hops) {
    var seq = ++calSeq;
    loadMonth(calYear, calMonth).then(function (data) {
      if (seq !== calSeq) return;          // 그 사이 손님이 화살표로 달을 바꿨다
      var free = monthDates(calYear, calMonth).some(function (d) { return isFree(data, d); });
      if (!free && hops > 0) { stepMonth(1); openFirstFreeMonth(hops - 1); return; }
      renderCalendar();
    }).catch(renderCalendar);
  }

  function showScheduler() {
    setHead(true);
    $('statusBanner').classList.add('hidden');
    $('schedulerCard').classList.remove('hidden');
    var today = todayStr().split('-').map(Number);
    calYear = today[0]; calMonth = today[1] - 1;
    $('monthLabel').textContent = monthLabel(calYear, calMonth);
    $('calNote').textContent = t('loading');
    $('slotHint').textContent = '';
    slotNote(t('pickDay'));
    openFirstFreeMonth(2);
  }

  function init() {
    applyStaticText();
    setHead(false);
    if (!sessionId) { setBanner(t('noSession'), 'error'); return; }
    setBanner(t('loading'));
    fetchJson(buildUrl('select-session', { id: sessionId }))
      .then(function (data) {
        // 제출된 세션은 {ok:false, submitted:true, ...} 형태로 온다 — 픽업 안내를 받는 고객은
        // 전원 제출 완료 상태이므로 submitted면 정상 세션으로 취급한다.
        if (!data || (data.ok === false && !data.submitted)) { setBanner(t('noSession'), 'error'); return; }
        session = data;
        var lang = String(session.lang || 'ko').toLowerCase();
        if (KNOWN.indexOf(String(qs.get('lang') || '').toLowerCase()) < 0) LANG = (lang === 'en' || lang === 'de') ? lang : 'ko';
        applyStaticText();
        setHead(false);

        var method = String(session.existingDeliveryMethod || '').trim();

        /* 최종작업완료로 마감된 세션: 더 이상 예약 UI 를 열지 않는다.
           LANG 을 세팅한 뒤에 분기해야 EN/DE 고객이 자국어 안내를 본다.
           수령/발송 여부를 단정하지 않는다 — 우편 건에 '수령하셨습니다'는 거짓이고,
           어드민이 수령 전에 먼저 마감하는 경우도 있다. */
        if (session.finalLocked) {
          var doneMsg = String(session.handoverAt || '').trim()
            ? (method === 'mail' ? t('shipped') : t('handedOver'))
            : t('doneGeneric');
          setBanner(doneMsg);
          return;
        }
        var pickupAt = String(session.existingPickupAt || '').trim();
        var printed = String(session.printDoneAt || '').trim();

        if (method === 'mail') { setBanner(t('isMail')); return; } // 우편 세션(방금 전환 포함): 에러 아님
        if (method !== 'pickup') { setBanner(t('notPickup'), 'error'); return; }

        // 픽업 세션은 어느 상태에서든 우편 수령으로 셀프 전환 가능
        $('mailSwitchCard').classList.remove('hidden');
        // 한글 이름을 채워 두면 확정할 때 거절된다 — 영문일 때만 채운다
        if (!$('msName').value && isLatin(String(session.name || ''))) $('msName').value = String(session.name || '');

        if (pickupAt) {
          $('currentBox').classList.remove('hidden');
          $('currentLine').textContent = t('current') + ': ' + fmtAt(pickupAt);
          if (printed) {
            // 변경 가능 (버튼으로 스케줄러 오픈)
            $('statusBanner').classList.add('hidden');
            $('changeBtn').classList.remove('hidden');
          } else {
            // 구흐름(출력 전 예약) 세션: 예약은 유지 — 이 페이지에선 변경 불가, 예약 정보만 표시
            $('changeBtn').classList.add('hidden');
            $('statusBanner').classList.add('hidden');
          }
          return;
        }

        if (!printed) { setBanner(t('notPrinted')); return; }

        showScheduler();
      })
      .catch(function (err) { setBanner(t(err && err.server ? 'noSession' : 'offline'), 'error', !(err && err.server)); });
  }

  // 독일 우편은 한글을 판독하지 못한다 — 라틴 문자만(서버도 동일 검증)
  function isLatin(v) { return /^[\x20-\x7E\r\n\u00A0-\u024F€]*$/.test(v); }
  function stepMonth(delta) {
    var d = new Date(calYear, calMonth + delta, 1);
    calYear = d.getFullYear(); calMonth = d.getMonth();
  }

  $('confirmBtn').addEventListener('click', onConfirm);
  $('changeBtn').addEventListener('click', function () {
    $('currentBox').classList.add('hidden');
    showScheduler();
  });
  $('retryBtn').addEventListener('click', init);
  $('prevMonthBtn').addEventListener('click', function () { stepMonth(-1); renderCalendar(); });
  $('nextMonthBtn').addEventListener('click', function () { stepMonth(1); renderCalendar(); });
  $('rebookBtn').addEventListener('click', function () { location.reload(); });
  $('msOpenBtn').addEventListener('click', function () {
    $('msForm').classList.toggle('hidden');
  });
  $('msSubmitBtn').addEventListener('click', function () {
    if (busy) return;
    var name = String($('msName').value || '').trim();
    var addr = String($('msAddr').value || '').trim();
    var badId = !name ? 'msName' : !addr ? 'msAddr' : !isLatin(name) ? 'msName' : !isLatin(addr) ? 'msAddr' : '';
    ['msName', 'msAddr'].forEach(function (id) { $(id).setAttribute('aria-invalid', String(id === badId)); });
    setMsg('msMsg', badId ? t(name && addr ? 'msLatinOnly' : 'msNeedBoth') : '');
    if (badId) {
      $(badId).focus({ preventScroll: true });
      $(badId).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    busy = true;
    var btn = $('msSubmitBtn');
    btn.disabled = true; btn.textContent = t('msSending');
    postData('select-delivery-switch-mail', { sessionId: sessionId, mailName: name, mailAddress: addr })
      .then(function (data) {
        $('rebookBtn').classList.add('hidden');
        $('mapLink').classList.add('hidden');
        showSuccess(t('msDone'), '', (data && data.mailAddressText) ? String(data.mailAddressText).replace(/\n/g, ', ') : (name + ', ' + addr.replace(/\s*\n\s*/g, ', ')), t('msDoneNote'));
      })
      .catch(function (err) {
        setMsg('msMsg', trErr(err));
        btn.textContent = t('msSubmit');
        btn.disabled = false;
      })
      .then(function () { busy = false; });
  });

  init();
})();
