/* 촬영하는 모습을 영상으로 담아도 되는지 묻는 칸 (사장님 2026-12-31).
   예약 완료 화면·준비 설문·예약 확인 페이지가 이 파일 하나를 함께 쓴다. 미리 고른 것은 없고, 답이 없으면 찍지 않는다.
   ⚠️ 문구를 바꾸면 VERSION 도 바꾼다 — 서버가 '어떤 문구에 답했는지'를 이 날짜로 남긴다(지난 문구는 git 기록에 있다).
   세 선택지의 말은 서버 FILM_MAIL_ 과 같아야 한다 → node scripts/check-film-consent.mjs */
(function (w) {
  'use strict';
  var VERSION = '2026-12-31';
  var KEYS = ['face', 'blur', 'none'];
  var T = {
    ko: {
      q: '촬영하는 모습을 짧은 영상으로 담아도 될까요?',
      p: '조명을 맞추고 포즈를 안내하는 장면을 인스타그램과 홈페이지에 소개합니다. 대화 소리는 녹음하지 않습니다. 고르지 않으시면 찍지 않습니다.',
      pick: { face: '얼굴이 나와도 괜찮습니다', blur: '얼굴은 모자이크로 가려 주세요', none: '찍지 말아 주세요' },
      apart: '완성된 사진의 사용 동의와는 별개이고, 가격이나 사진 장수는 달라지지 않습니다.',
      fine: '함께 오시는 분 모두에게 해당합니다. 아이는 부모님 두 분이 모두 동의하셔야 합니다. 마음이 바뀌시면 예약 확인 페이지나 메일로 언제든 바꾸실 수 있고, 이미 올린 영상도 내려 드립니다.',
      privacy: '개인정보 안내(독일어)', busy: '저장하는 중입니다.', saved: '저장했습니다.', again: '촬영하는 날에도 한 번 더 여쭙겠습니다.', off: '촬영하는 모습은 찍지 않습니다.', gone: '이미 올린 영상이 있으면 내려 드립니다.',
      fail: '저장하지 못했습니다. 다시 한 번 눌러 주세요.',
      at: function (d) { return d + '에 고르셨습니다. 언제든 여기서 바꾸실 수 있습니다.'; }
    },
    de: {
      q: 'Dürfen wir während des Shootings kurze Videos aufnehmen?',
      p: 'Wir zeigen Szenen vom Lichtaufbau und der Anleitung auf Instagram und unserer Website. Gespräche zeichnen wir nicht auf. Wenn Sie nichts auswählen, filmen wir nicht.',
      pick: { face: 'Ja, Gesichter dürfen zu sehen sein', blur: 'Ja, aber bitte Gesichter unkenntlich machen', none: 'Nein, bitte nicht filmen' },
      apart: 'Diese Auswahl ist unabhängig von der Einwilligung für Ihre fertigen Bilder. Preis und Leistungsumfang ändern sich dadurch nicht.',
      fine: 'Gilt für alle, die mitkommen. Bei Kindern müssen beide Elternteile zustimmen. Sie können Ihre Einwilligung jederzeit auf Ihrer Buchungsseite oder per E-Mail widerrufen. Bereits veröffentlichte Videos entfernen wir dann.',
      privacy: 'Datenschutz', busy: 'Wird gespeichert.', saved: 'Gespeichert.', again: 'Am Tag des Shootings fragen wir Sie noch einmal.', off: 'Wir filmen während Ihres Shootings nicht.', gone: 'Bereits veröffentlichte Videos entfernen wir.',
      fail: 'Ihre Auswahl konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.',
      at: function (d) { return 'Am ' + d + ' ausgewählt. Sie können Ihre Auswahl hier jederzeit ändern.'; }
    },
    en: {
      q: 'May we record short behind-the-scenes videos during your session?',
      p: 'We share scenes of the lighting setup and posing guidance on Instagram and our website. We do not record conversations. If you do not choose, we will not film.',
      pick: { face: 'Yes, faces may be shown', blur: 'Yes, but please blur faces', none: 'No, please do not film' },
      apart: 'This is separate from the consent to use your finished photos. It does not change your price or what is included.',
      fine: 'This applies to everyone attending. For children, both parents must agree. You can change your mind at any time on your booking page or by email, and we will remove any videos already posted.',
      privacy: 'Privacy notice (German)', busy: 'Saving.', saved: 'Saved.', again: 'We will ask you once more on the day of your session.', off: 'We will not film during your session.', gone: 'We will remove any videos already posted.',
      fail: 'Your choice could not be saved. Please try again.',
      at: function (d) { return 'You made this choice on ' + d + '. You can change it here at any time.'; }
    }
  };
  var TAG = { ko: 'ko-KR', de: 'de-DE', en: 'en-US' };

  function day(ymd, lang) {
    var d = new Date(ymd + 'T12:00:00Z'), o = { month: 'long', day: 'numeric', timeZone: 'UTC' };
    if (d.getUTCFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return new Intl.DateTimeFormat(TAG[lang], o).format(d);
  }
  function send(api, data) {
    var stop = w.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined;   // 서버가 답하지 않으면 '저장하는 중'에 머물지 않게
    return fetch(api + '?api=film-consent&_ts=' + Date.now(), {
      method: 'POST', cache: 'no-store', signal: stop, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ requestId: 'film-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10), data: data })
    }).then(function (r) { return r.json(); }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || 'failed');
      return res;
    });
  }

  /* box 안에 그린다. o = { api, ref, where:'done'|'prep'|'status', lang, choice, at, past:촬영이 끝났는지, tag:제목 태그, onSaved(choice) } */
  function mount(box, o) {
    var t = T[o.lang] || T.ko, lang = T[o.lang] ? o.lang : 'ko', choice = o.choice || '', busy = false, h = o.tag || 'h3';
    box.innerHTML = '<section class="film" id="film"><' + h + ' id="filmQ">' + t.q + '</' + h + '><p>' + t.p + '</p>'
      + '<div class="film-pick" role="group" aria-labelledby="filmQ">' + KEYS.map(function (k) { return '<button type="button" class="survey-chip" data-film="' + k + '">' + t.pick[k] + '</button>'; }).join('') + '</div>'
      + '<p class="film-note" role="status"></p><p class="film-fine">' + t.apart + ' ' + t.fine + ' <a href="/datenschutz/#film" target="_blank" rel="noopener">' + t.privacy + '</a></p></section>';
    var note = box.querySelector('.film-note');
    function show(text, bad) {
      box.querySelectorAll('[data-film]').forEach(function (b) {
        var on = b.dataset.film === choice;
        b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on));
      });
      box.firstChild.classList.toggle('is-busy', busy);
      note.classList.toggle('is-bad', !!bad); note.textContent = text;
    }
    show(choice && o.at ? t.at(day(o.at, lang)) : '');
    box.onclick = function (e) {
      var b = e.target.closest('[data-film]');
      if (!b || busy || b.dataset.film === choice) return;
      var before = choice;
      choice = b.dataset.film; busy = true; show(t.busy);
      send(o.api, { ref: o.ref, choice: choice, lang: lang, version: VERSION, where: o.where }).then(function () {
        busy = false;
        show(t.saved + ' ' + (choice === 'none' ? (o.past ? t.gone : t.off) : (o.past ? '' : t.again)));
        if (o.onSaved) o.onSaved(choice);
      }, function () { busy = false; choice = before; show(t.fail, true); });   // 저장되지 않은 것을 고른 것처럼 남기지 않는다
    };
  }
  w.smFilm = { VERSION: VERSION, T: T, mount: mount };
})(window);
