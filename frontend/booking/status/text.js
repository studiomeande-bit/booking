/* 예약 확인 페이지의 말(ko·de·en). 독일어·영어는 2027-01-01 Muse 와 검토했다. 세 언어는 같은 사실을 담고, 직역하지 않는다.
   now = 지금 할 일: [제목, 설명, 단추]. 날짜·시간·금액은 화면(status.js)이 그 나라 말로 만들어 넘긴다. */
export const T = {
  ko: {
    title: '예약 확인', loading: '예약을 불러오고 있습니다.',
    errTitle: '이 링크를 열 수 없습니다', errText: '링크가 오래되었거나 주소가 잘렸습니다. 예약 확인 메일의 단추를 다시 눌러 주세요. 그래도 안 되면 메일로 알려 주세요.',
    offTitle: '연결되지 않았습니다', offText: '인터넷 연결을 확인하고 다시 시도해 주세요.', retry: '다시 시도',
    now: {
      checking: () => ['예약을 확인하고 있습니다.', '날짜를 확인하는 대로 메일로 확정해 드립니다.'],
      deposit: (v) => [`계약금 ${v.deposit} 입금이 남았습니다.`, `${v.by ? `${v.by}까지 보내 주세요. ` : ''}계좌 번호는 확정 메일에 있습니다. 입금이 확인되면 메일로 알려 드립니다.`, '확정 메일 다시 받기'],
      held: (v) => ['지금 하실 일은 없습니다.', `계약금 계좌는 ${v.held}에 메일로 보내 드립니다.`],
      prep: () => ['예약이 확정되었습니다.', '원하시는 분위기를 미리 알려 주시면 거기에 맞춰 준비합니다.', '준비 설문 쓰기, 약 5분'],
      ready: (v) => [v.survey ? '촬영 준비가 끝났습니다.' : '예약이 확정되었습니다.', `${v.moment}에 뵙겠습니다.`],
      today: (v) => [`오늘 ${v.time}에 뵙겠습니다.`, v.outside ? (v.place ? `만나는 곳: ${v.place}` : '만나는 곳은 메일로 알려 드렸습니다.') : 'Holzweg-Passage 3, 2층입니다. ALIN\u00a0/ Das Boots 간판 아래 문으로 들어오세요.', '길 찾기'],
      moving: (v) => ['일정 변경을 확인하고 있습니다.', `확정될 때까지 ${v.moment} 예약은 그대로 둡니다.`],
      postponed: (v) => ['촬영을 미뤄 두었습니다.', v.link ? '새 날짜는 편하실 때 정하시면 됩니다.' : '새 날짜가 정해지면 아래에 메시지로 남겨 주세요.', '새 날짜 신청하기'],
      cancelled: () => ['취소된 예약입니다.', '궁금한 점이 있으면 아래에 남겨 주세요.', '새로 예약하기'],
      lapsed: () => ['예약이 자동으로 취소되었습니다.', '기한 안에 계약금이 들어오지 않았습니다. 이미 보내셨다면 아래에 메시지를 남겨 주세요.', '새로 예약하기'],
      sorting: (v) => ['사진을 정리하고 있습니다.', v.by ? `원본 전체를 보실 수 있는 링크를 ${v.by}까지 메일로 보내 드립니다.` : '원본 전체를 보실 수 있는 링크를 메일로 보내 드립니다.'],
      video: (v) => ['영상을 편집하고 있습니다.', v.by ? `내려받으실 링크를 ${v.by}까지 메일로 보내 드립니다.` : '내려받으실 링크를 메일로 보내 드립니다.'],
      choose: (v) => ['보정할 사진을 골라 주세요.', v.by ? `${v.by}까지 고르시면 됩니다.` : '', '사진 고르기'],
      late: (v) => [`사진을 고르실 수 있는 기간이 ${v.by}에 끝났습니다.`, '아직 보정을 원하시면 아래에 메시지를 남겨 주세요.'],
      retouching: (v) => ['고르신 사진을 보정하고 있습니다.', v.span ? `${v.span}에 보내 드립니다.` : v.by ? `${v.by}까지 보내 드립니다.` : '다 되면 메일로 보내 드립니다.', '고르신 사진 보기'],
      revising: () => ['말씀하신 곳을 고치고 있습니다.', '다 되면 메일로 다시 보내 드립니다.'],
      finished: (v) => ['보정본을 보내 드렸습니다.', `${v.on ? `${v.on}에 보내 드린 ` : ''}메일의 링크에서 내려받으시면 됩니다.${v.link ? ' 고치고 싶은 곳이 있으면 두 번까지 무료로 고쳐 드립니다.' : ''}`, '수정 요청하기'],
      printing: (v) => ['인화를 준비하고 있습니다.', v.mail ? '다 되면 우편으로 보내 드립니다.' : '다 되면 메일로 알려 드립니다. 그때 찾으러 오실 시간을 고르시면 됩니다.'],
      pickup: () => ['인화한 사진이 준비되었습니다.', '찾으러 오실 시간을 골라 주세요.', '수령 시간 고르기'],
      booked: (v) => ['인화한 사진을 준비해 두었습니다.', `${v.moment}에 찾으러 오시면 됩니다.`, '수령 시간 바꾸기'],
      mailed: () => ['인화한 사진을 우편으로 보냈습니다.', '받으신 사진에 이상이 있으면 아래에 남겨 주세요.'],
      done: () => ['모든 작업이 끝났습니다.', '찾아 주셔서 감사합니다.'],
      sameday: () => ['촬영이 끝났습니다.', '찾아 주셔서 감사합니다. 못 받으신 파일이 있으면 아래에 남겨 주세요.'],
      agreed: () => ['촬영이 끝났습니다.', '결과물은 약속한 날짜에 보내 드립니다.']
    },
    steps: '진행 순서', plain: '사진은 촬영하신 자리에서 바로 드립니다.', agree: '결과물 받으시는 날은 함께 정합니다.',
    row: { shoot: '촬영', pre: '미리보기 3장', all: '원본 전체', pick: '사진 고르기', fin: '보정본', pickup: '인화한 사진 찾기', mail: '인화한 사진, 우편', video: '영상', reel: '세로 릴스' },
    when: {
      by: (d) => `${d}까지`, sent: '보내 드렸습니다', sentOn: (d) => `${d}에 보내 드렸습니다`, evening: '촬영한 날 저녁까지', mailLink: '메일로 보내 드립니다',
      pickLater: '링크를 받은 뒤 3개월 안에', picked: (d) => `${d}에 고르셨습니다`, fin: '고르신 뒤 2~3주', finFast: '고르신 뒤 3일', redo: '고치고 있습니다',
      hand: '다 되면 알려 드립니다', choose: '시간을 골라 주세요', got: '받으셨습니다', past: '마쳤습니다'
    },
    details: '예약 내용', name: '이름', product: '상품', extras: '추가', people: '인원', count: (n) => `${n}명`, place: '장소', studio: 'Studio mean, Oberursel', placeLater: '함께 정합니다', note: '요청하신 내용',
    total: '금액', deposit: '계약금', balance: '잔금', paid: '받았습니다', open: '아직 들어오지 않았습니다', onDay: '촬영하시는 날 현금이나 카드', rest: '아직 남아 있습니다',
    resend: '확정 메일 다시 받기', sending: '보내고 있습니다.', resent: '메일을 다시 보냈습니다. 스팸함도 확인해 주세요.', cooldown: '방금 보냈습니다. 잠시 뒤에 다시 눌러 주세요.', noMail: '등록된 메일 주소가 없습니다. 아래에 메시지를 남겨 주세요.', resendFail: '메일을 보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.',
    before: '촬영 전 확인', survey: '준비 설문 다시 보기',
    way: '오시는 길', meet: '만나는 곳', map: '지도에서 보기', meetLater: '만나는 곳은 촬영 전에 메일로 알려 드립니다.', meetEarly: '시작 10분 전에 만나겠습니다. 입구나 주차처럼 저희가 알아야 할 것이 있으면 아래에 남겨 주세요.',
    talk: '메시지', talkIntro: '예약에 대해 궁금한 점을 적어 주세요. 답은 이곳과 메일로 드립니다.', talkPlace: '적어 주세요', send: '보내기', talkSent: '보냈습니다. 보통 영업일 하루 안에 답해 드립니다.', talkFail: '보내지 못했습니다. 잠시 뒤에 다시 눌러 주세요.', me: '나',
    change: '변경과 취소', changeIntro: '신청하시면 저희가 확인하고 메일로 답해 드립니다.', noChange: '이 예약은 여기서 바꿀 수 없습니다. 도움이 필요하시면 메시지를 남겨 주세요.', move: '일정 변경 신청', cancel: '예약 취소 요청', withdraw: '계약 철회 · Vertrag widerrufen',
    foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.', footWay: '오시는 길'
  },
  de: {
    title: 'Ihre Buchung', loading: 'Ihre Buchung wird geladen.',
    errTitle: 'Dieser Link lässt sich nicht öffnen', errText: 'Der Link ist zu alt oder unvollständig. Bitte tippen Sie noch einmal auf die Schaltfläche in Ihrer Bestätigungs-E-Mail. Falls das nicht hilft, schreiben Sie uns.',
    offTitle: 'Keine Verbindung', offText: 'Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.', retry: 'Noch einmal versuchen',
    now: {
      checking: () => ['Wir prüfen Ihre Buchung.', 'Sobald der Termin feststeht, bestätigen wir ihn per E-Mail.'],
      deposit: (v) => [`Bitte überweisen Sie die Anzahlung von ${v.deposit}${v.by ? ` bis ${v.by}` : ''}.`, 'Die Bankverbindung steht in Ihrer Bestätigungs-E-Mail. Sobald Ihre Zahlung eingegangen ist, bestätigen wir den Eingang per E-Mail.', 'E-Mail erneut senden'],
      held: (v) => ['Im Moment ist nichts zu tun.', `Die Bankverbindung für die Anzahlung schicken wir Ihnen am ${v.held} per E-Mail.`],
      prep: () => ['Ihr Termin ist bestätigt.', 'Erzählen Sie uns vorab, was Sie sich vorstellen. Dann bereiten wir alles passend vor.', 'Fragebogen ausfüllen (ca. 5 Minuten)'],
      ready: (v) => [v.survey ? 'Alles ist vorbereitet.' : 'Ihr Termin ist bestätigt.', `Wir sehen uns am ${v.moment}.`],
      today: (v) => [`Wir sehen uns heute um ${v.time}.`, v.outside ? (v.place ? `Treffpunkt: ${v.place}` : 'Den Treffpunkt haben wir Ihnen per E-Mail geschickt.') : 'Holzweg-Passage 3, 1. Stock. Der Eingang ist die Tür unter dem Schild „ALIN\u00a0/ Das Boots“.', 'Route anzeigen'],
      moving: (v) => ['Wir prüfen Ihre Terminänderung.', `Bis zur Bestätigung bleibt Ihr Termin am ${v.moment} bestehen.`],
      postponed: (v) => ['Ihr Shooting ist verschoben.', v.link ? 'Wählen Sie einen neuen Termin, wenn es Ihnen passt.' : 'Schreiben Sie uns unten, sobald ein neuer Termin für Sie passt.', 'Neuen Termin anfragen'],
      cancelled: () => ['Diese Buchung ist storniert.', 'Wenn Sie noch Fragen haben, schreiben Sie uns unten.', 'Neu buchen'],
      lapsed: () => ['Diese Buchung wurde automatisch storniert.', 'Die Anzahlung ist nicht rechtzeitig eingegangen. Haben Sie schon überwiesen? Dann schreiben Sie uns bitte unten eine kurze Nachricht.', 'Neu buchen'],
      sorting: (v) => ['Wir bereiten Ihre Bilder vor.', v.by ? `Den Link zu allen Aufnahmen erhalten Sie spätestens am ${v.by} per E-Mail.` : 'Den Link zu allen Aufnahmen schicken wir Ihnen per E-Mail.'],
      video: (v) => ['Wir schneiden Ihr Video.', v.by ? `Den Download-Link erhalten Sie spätestens am ${v.by} per E-Mail.` : 'Den Download-Link schicken wir Ihnen per E-Mail.'],
      choose: (v) => ['Jetzt sind Sie dran: Suchen Sie Ihre Bilder aus.', v.by ? `Sie haben bis ${v.by} Zeit.` : '', 'Bilder auswählen'],
      late: (v) => [`Die Frist für Ihre Auswahl ist am ${v.by} abgelaufen.`, 'Möchten Sie trotzdem noch Bilder bearbeiten lassen? Dann schreiben Sie uns unten.'],
      retouching: (v) => ['Wir bearbeiten Ihre Auswahl.', v.span ? `Die fertigen Bilder bekommen Sie ${v.span}.` : v.by ? `Die fertigen Bilder bekommen Sie bis ${v.by}.` : 'Sobald die Bilder fertig sind, schicken wir sie Ihnen per E-Mail.', 'Auswahl ansehen'],
      revising: () => ['Wir setzen Ihre Änderungswünsche um.', 'Sobald alles fertig ist, schicken wir Ihnen die Bilder erneut per E-Mail.'],
      finished: (v) => ['Ihre fertigen Bilder sind da.', `Den Download-Link finden Sie in unserer E-Mail${v.on ? ` vom ${v.on}` : ''}.${v.link ? ' Möchten Sie etwas ändern lassen? Zwei Korrekturrunden sind inklusive.' : ''}`, 'Änderungen anfragen'],
      printing: (v) => ['Ihre Abzüge sind in Arbeit.', v.mail ? 'Sobald sie fertig sind, schicken wir sie Ihnen per Post.' : 'Sobald sie fertig sind, informieren wir Sie. Dann können Sie einen Abholtermin wählen.'],
      pickup: () => ['Ihre Abzüge sind fertig.', 'Wählen Sie einen Abholtermin.', 'Abholtermin wählen'],
      booked: (v) => ['Ihre Abzüge liegen bereit.', `Ihr Abholtermin: ${v.moment}.`, 'Abholtermin ändern'],
      mailed: () => ['Ihre Abzüge sind unterwegs.', 'Wir haben sie per Post verschickt. Falls etwas nicht stimmt, schreiben Sie uns unten.'],
      done: () => ['Ihr Auftrag ist abgeschlossen.', 'Vielen Dank für Ihr Vertrauen.'],
      sameday: () => ['Ihr Termin ist abgeschlossen.', 'Vielen Dank für Ihren Besuch. Fehlt Ihnen noch eine Datei? Dann schreiben Sie uns unten.'],
      agreed: () => ['Ihr Shooting ist abgeschlossen.', 'Die Ergebnisse bekommen Sie zum vereinbarten Termin.']
    },
    steps: 'Ablauf', plain: 'Ihre Fotos bekommen Sie gleich im Studio.', agree: 'Wann Sie die Ergebnisse bekommen, vereinbaren wir gemeinsam.',
    row: { shoot: 'Shooting', pre: '3 Vorschaufotos', all: 'Alle Aufnahmen', pick: 'Ihre Auswahl', fin: 'Fertige Bilder', pickup: 'Abzüge abholen', mail: 'Abzüge per Post', video: 'Video', reel: 'Hochkant-Reel' },
    when: {
      by: (d) => `bis ${d}`, sent: 'verschickt', sentOn: (d) => `am ${d} verschickt`, evening: 'am Abend des Shootings', mailLink: 'per E-Mail',
      pickLater: 'innerhalb von 3 Monaten nach Erhalt des Links', picked: (d) => `am ${d} ausgewählt`, fin: '2 bis 3 Wochen nach Ihrer Auswahl', finFast: '3 Tage nach Ihrer Auswahl', redo: 'wird überarbeitet',
      hand: 'Wir melden uns, sobald sie fertig sind', choose: 'Bitte Termin wählen', got: 'erhalten', past: 'abgeschlossen'
    },
    details: 'Ihre Buchung', name: 'Name', product: 'Paket', extras: 'Extras', people: 'Personen', count: (n) => String(n), place: 'Ort', studio: 'Studio mean, Oberursel', placeLater: 'legen wir gemeinsam fest', note: 'Ihre Wünsche',
    total: 'Preis', deposit: 'Anzahlung', balance: 'Restbetrag', paid: 'bezahlt', open: 'noch offen', onDay: 'am Tag des Shootings, bar oder mit Karte', rest: 'noch offen',
    resend: 'Bestätigung erneut senden', sending: 'Wird gesendet.', resent: 'Die E-Mail ist unterwegs. Bitte sehen Sie auch im Spam-Ordner nach.', cooldown: 'Die E-Mail wurde gerade erst gesendet. Bitte warten Sie einen Moment.', noMail: 'Uns liegt keine E-Mail-Adresse vor. Bitte schreiben Sie uns unten.', resendFail: 'Die E-Mail konnte nicht gesendet werden. Bitte versuchen Sie es gleich noch einmal.',
    before: 'Vor dem Shooting', survey: 'Fragebogen noch einmal ansehen',
    way: 'So finden Sie uns', meet: 'Treffpunkt', map: 'In Google Maps öffnen', meetLater: 'Den genauen Treffpunkt schicken wir Ihnen vor dem Shooting per E-Mail.', meetEarly: 'Wir treffen uns dort 10 Minuten vor Beginn. Gibt es zum Eingang oder zum Parken etwas, das wir wissen sollten? Dann schreiben Sie uns bitte unten.',
    talk: 'Nachrichten', talkIntro: 'Haben Sie Fragen zu Ihrer Buchung? Unsere Antwort finden Sie hier und in Ihrem Postfach.', talkPlace: 'Ihre Nachricht', send: 'Senden', talkSent: 'Ihre Nachricht ist angekommen. Wir antworten in der Regel innerhalb eines Werktags.', talkFail: 'Die Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es gleich noch einmal.', me: 'Sie',
    change: 'Ändern oder stornieren', changeIntro: 'Wir prüfen Ihre Anfrage und antworten Ihnen per E-Mail.', noChange: 'Diese Buchung lässt sich hier nicht mehr ändern. Wenn Sie Hilfe brauchen, schreiben Sie uns eine Nachricht.', move: 'Termin ändern', cancel: 'Stornierung anfragen', withdraw: 'Vertrag widerrufen',
    foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.', footWay: 'Anfahrt'
  },
  en: {
    title: 'Your booking', loading: 'Loading your booking.',
    errTitle: 'We can’t open this link', errText: 'The link is too old or incomplete. Please use the button in your confirmation email again. If that doesn’t help, email us.',
    offTitle: 'No connection', offText: 'Please check your internet connection and try again.', retry: 'Try again',
    now: {
      checking: () => ['We’re checking your booking.', 'We’ll confirm by email once we’ve reviewed your request.'],
      deposit: (v) => [`Please transfer your ${v.deposit} deposit${v.by ? ` by ${v.by}` : ''}.`, 'The bank details are in your confirmation email. We’ll email you once it arrives.', 'Resend the email'],
      held: (v) => ['There’s nothing to do right now.', `We’ll email you the bank details for the deposit on ${v.held}.`],
      prep: () => ['Your booking is confirmed.', 'Tell us what you have in mind so we can prepare.', 'Fill out the questionnaire (about 5 minutes)'],
      ready: (v) => [v.survey ? 'Everything is ready.' : 'Your booking is confirmed.', `See you on ${v.moment}.`],
      today: (v) => [`See you today at ${v.time}.`, v.outside ? (v.place ? `Meeting point: ${v.place}` : 'We’ve emailed you the meeting point.') : 'Holzweg-Passage 3, 1st floor (one flight up). Use the door under the ALIN\u00a0/ Das Boots sign.', 'Get directions'],
      moving: (v) => ['We’re reviewing your change request.', `Until we confirm, your booking on ${v.moment} stays as it is.`],
      postponed: (v) => ['Your session has been postponed.', v.link ? 'Choose a new date whenever you’re ready.' : 'Leave us a message below once you have a new date in mind.', 'Request a new date'],
      cancelled: () => ['This booking has been canceled.', 'If you have any questions, leave us a message below.', 'Book again'],
      lapsed: () => ['This booking was canceled automatically.', 'The deposit didn’t arrive in time. If you’ve already sent it, leave us a message below.', 'Book again'],
      sorting: (v) => ['We’re getting your photos ready.', v.by ? `We’ll email you the link to all your photos by ${v.by}.` : 'We’ll email you the link to all your photos.'],
      video: (v) => ['We’re editing your video.', v.by ? `We’ll email you the download link by ${v.by}.` : 'We’ll email you the download link.'],
      choose: (v) => ['It’s your turn: Choose your photos.', v.by ? `You have until ${v.by}.` : '', 'Choose photos'],
      late: (v) => [`The deadline to choose your photos was ${v.by}.`, 'If you’d still like photos retouched, leave us a message below.'],
      retouching: (v) => ['We’re retouching your photos.', v.span ? `You’ll get them ${v.span}.` : v.by ? `You’ll get them by ${v.by}.` : 'We’ll email them to you when they’re ready.', 'View your selection'],
      revising: () => ['We’re making your changes.', 'We’ll email you the new versions when they’re ready.'],
      finished: (v) => ['Your finished photos are here.', `The download link is in our email${v.on ? ` from ${v.on}` : ''}.${v.link ? ' Would you like anything changed? Two rounds of revisions are included.' : ''}`, 'Request changes'],
      printing: (v) => ['We’re making your prints.', v.mail ? 'We’ll mail them to you when they’re ready.' : 'We’ll email you when they’re ready so you can choose a pickup time.'],
      pickup: () => ['Your prints are ready.', 'Choose a time to pick them up.', 'Choose a pickup time'],
      booked: (v) => ['Your prints are waiting for you.', `Your pickup time: ${v.moment}.`, 'Change pickup time'],
      mailed: () => ['Your prints are on their way.', 'We’ve sent them by mail. If anything isn’t right, leave us a message below.'],
      done: () => ['Everything is complete.', 'Thank you for choosing us.'],
      sameday: () => ['Your session is complete.', 'Thank you for coming in. If you’re missing a file, leave us a message below.'],
      agreed: () => ['Your shoot is complete.', 'You’ll get the results on the date we agreed.']
    },
    steps: 'Timeline', plain: 'You get your photos right away at the studio.', agree: 'We’ll agree on the delivery date together.',
    row: { shoot: 'Your session', pre: '3 preview photos', all: 'All your photos', pick: 'Your choice', fin: 'Finished photos', pickup: 'Pick up your prints', mail: 'Prints by mail', video: 'Your video', reel: 'Vertical reel' },
    when: {
      by: (d) => `by ${d}`, sent: 'sent', sentOn: (d) => `sent on ${d}`, evening: 'the same evening', mailLink: 'by email',
      pickLater: 'within 3 months of getting the link', picked: (d) => `chosen on ${d}`, fin: '2–3 weeks after you choose', finFast: '3 days after you choose', redo: 'being revised',
      hand: 'We’ll let you know when they’re ready', choose: 'Please choose a time', got: 'received', past: 'done'
    },
    details: 'Your booking', name: 'Name', product: 'Package', extras: 'Extras', people: 'People', count: (n) => String(n), place: 'Location', studio: 'Studio mean, Oberursel', placeLater: 'we’ll decide together', note: 'Your requests',
    total: 'Price', deposit: 'Deposit', balance: 'Balance', paid: 'paid', open: 'not received yet', onDay: 'on the day, cash or card', rest: 'still open',
    resend: 'Resend confirmation email', sending: 'Sending.', resent: 'The email is on its way. Please check your spam folder too.', cooldown: 'We just sent it. Please wait a moment.', noMail: 'We don’t have an email address for you. Please leave us a message below.', resendFail: 'We couldn’t send the email. Please try again in a moment.',
    before: 'Before your session', survey: 'View the questionnaire again',
    way: 'How to find us', meet: 'Meeting point', map: 'Open in Google Maps', meetLater: 'We’ll email you the exact meeting point before the session.', meetEarly: 'We’ll meet you there 10 minutes before we start. Is there anything we should know about the entrance or parking? Leave us a message below.',
    talk: 'Messages', talkIntro: 'Questions about your booking? You’ll find our reply here and in your inbox.', talkPlace: 'Your message', send: 'Send', talkSent: 'Message received. We usually reply within one business day.', talkFail: 'We couldn’t send your message. Please try again in a moment.', me: 'You',
    change: 'Change or cancel', changeIntro: 'We’ll review your request and reply by email.', noChange: 'This booking can’t be changed here anymore. If you need help, leave us a message.', move: 'Change the date', cancel: 'Request cancellation', withdraw: 'Withdraw from contract · Vertrag widerrufen',
    foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.', footWay: 'Directions'
  }
};

/* 야외 촬영 비 예보 — 말은 2026-12-31 에 정했다. 서버 낱말과의 짝은 check-outdoor-rain.mjs 가 본다 */
export const RAIN = {
  ko: {
    title: '촬영 시간 날씨',
    dry: ['촬영 시간에 비 올 확률이 낮습니다.'],
    maybe: ['촬영 시간에 비가 올 수도 있습니다.', '촬영 시간에 눈이 올 수도 있습니다.'],
    rain: ['촬영 시간에 비 예보가 있습니다.', '촬영 시간에 눈 예보가 있습니다.'],
    later: '예보는 하루에도 몇 번 바뀝니다. 촬영 전날 다시 확인해 주세요.',
    move: '예보가 그대로면 다른 날짜를 제안해 드립니다.',
    now: '지금 바꾸고 싶으시면 아래에서 일정 변경을 신청해 주세요.',
    light: '비가 약하면 우산을 들고 그대로 촬영하실 수도 있습니다.',
    chance: '비 올 확률', key: '숫자는 비 올 확률이고, 밑줄 친 칸이 촬영 시간입니다.', near: '프랑크푸르트 예보입니다.',
    hour: function (h) { return h + '시'; },
    src: function (m, d, h) { return m + '월 ' + d + '일 ' + h + '시 기준. 자료: 독일 기상청(DWD)'; }
  },
  en: {
    title: 'Weather during your shoot',
    dry: ['The chance of rain during your shoot is low.'],
    maybe: ['It might rain during your shoot.', 'It might snow during your shoot.'],
    rain: ['Rain is expected during your shoot.', 'Snow is expected during your shoot.'],
    later: 'The forecast is updated several times a day. Please check again the day before.',
    move: 'If the forecast stays like this, we’ll suggest another date.',
    now: 'If you’d like to reschedule now, you can request a change below.',
    light: 'In light rain, we can also shoot with umbrellas if you prefer.',
    chance: 'Chance of rain', key: 'The numbers show the chance of rain. The hours of your shoot are underlined.', near: 'Forecast for Frankfurt.',
    hour: function (h) { return h + ':00'; },
    src: function (m, d, h) { return 'As of ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1] + ' ' + d + ', ' + h + ':00. Source: Deutscher Wetterdienst (DWD)'; }
  },
  de: {
    title: 'Wettervorhersage für Ihr Shooting',
    dry: ['Während Ihres Shootings ist die Regenwahrscheinlichkeit gering.'],
    maybe: ['Während Ihres Shootings könnte es regnen.', 'Während Ihres Shootings könnte es schneien.'],
    rain: ['Während Ihres Shootings ist Regen vorhergesagt.', 'Während Ihres Shootings ist Schnee vorhergesagt.'],
    later: 'Die Vorhersage wird mehrmals täglich aktualisiert. Schauen Sie am besten am Vortag noch einmal nach.',
    move: 'Bleibt es bei dieser Vorhersage, schlagen wir Ihnen einen anderen Termin vor.',
    now: 'Wenn Sie den Termin schon jetzt verschieben möchten, können Sie dies weiter unten anfragen.',
    light: 'Bei leichtem Regen können wir auf Wunsch auch mit Regenschirm fotografieren.',
    chance: 'Regenwahrscheinlichkeit', key: 'Die Zahlen zeigen die Regenwahrscheinlichkeit, unterstrichen ist die Zeit Ihres Shootings.', near: 'Vorhersage für Frankfurt.',
    hour: function (h) { return h + ' Uhr'; },
    src: function (m, d, h) { return 'Stand: ' + d + '.' + m + '., ' + h + ' Uhr. Quelle: Deutscher Wetterdienst'; }
  }
};

/* 촬영 전 확인: 종류마다 서너 줄. home 은 집에서 찍는 스냅, city 는 길이 정해진 마인츠·하이델베르크 */
export const BEFORE = {
  pass: {
    ko: ['눈썹이 보이게 앞머리를 정리해 주세요.', '흰색과 연한 파스텔 상의는 피하고 진한 색을 입어 주세요.', '안경은 벗는 것이 좋습니다. 색이 들어간 안경알과 컬러 렌즈는 쓸 수 없습니다.', '입을 다물고 표정 없이 찍습니다.'],
    de: ['Die Augenbrauen müssen zu sehen sein. Bitte stecken Sie einen Pony zur Seite.', 'Tragen Sie am besten ein dunkleres Oberteil, kein Weiß und keine hellen Pastelltöne.', 'Am besten ohne Brille. Getönte Gläser und farbige Kontaktlinsen sind nicht erlaubt.', 'Fotografiert wird mit geschlossenem Mund und neutralem Ausdruck.'],
    en: ['Your eyebrows need to be visible. Please pin back your bangs.', 'Wear a darker top, not white or pale pastels.', 'It’s best to take off your glasses. Tinted lenses and colored contacts aren’t allowed.', 'We photograph you with your mouth closed and a neutral expression.']
  },
  prof: {
    ko: ['사진을 어디에 쓰실지(링크드인, 이력서, SNS) 알려 주세요.', '단색 상의를 한두 벌 가져오세요. 큰 로고와 강한 무늬는 피해 주세요.', '10분 일찍 오시면 머리와 옷매무새를 정리할 시간이 있습니다.'],
    de: ['Sagen Sie uns, wofür Sie die Bilder brauchen: LinkedIn, Lebenslauf oder Social Media.', 'Bringen Sie ein oder zwei einfarbige Oberteile mit, ohne große Logos oder starke Muster.', 'Wenn Sie 10 Minuten früher kommen, bleibt Zeit für Haare und Kleidung.'],
    en: ['Tell us what the photos are for: LinkedIn, your résumé, or social media.', 'Bring one or two solid-color tops without large logos or bold patterns.', 'Come 10 minutes early so you have time to fix your hair and clothes.']
  },
  stud: {
    ko: ['옷은 색을 맞춰 주세요. 흰색, 크림, 베이지, 네이비가 잘 어울립니다.', '아이와 함께 오시면 기저귀, 간식, 좋아하는 장난감을 챙겨 주세요.', '10분 일찍 오시면 여유 있게 시작할 수 있습니다.'],
    de: ['Stimmen Sie die Farben Ihrer Kleidung ab. Weiß, Creme, Beige und Marineblau passen gut zusammen.', 'Kommen Kinder mit? Dann denken Sie an Windeln, Snacks und ein Lieblingsspielzeug.', 'Wenn Sie 10 Minuten früher kommen, können wir in Ruhe beginnen.'],
    en: ['Coordinate the colors of your outfits. White, cream, beige, and navy work well together.', 'Bringing children? Pack diapers, snacks, and a favorite toy.', 'Come 10 minutes early so we can start without rushing.']
  },
  snap: {
    ko: ['색을 맞춘 옷을 한두 벌 준비해 주세요.', '많이 걷습니다. 편한 신발을 따로 챙겨 주세요.', '헤어 스프레이와 수정 화장품이 있으면 도움이 됩니다.'],
    de: ['Ein oder zwei farblich abgestimmte Outfits sind ideal.', 'Wir gehen viel zu Fuß. Packen Sie bequeme Schuhe ein.', 'Haarspray und etwas Make-up zum Auffrischen sind hilfreich.'],
    en: ['One or two color-coordinated outfits are ideal.', 'We’ll walk a lot, so pack comfortable shoes.', 'Hairspray and makeup for touch-ups come in handy.']
  },
  home: {
    ko: ['색을 맞춘 옷을 한두 벌 준비해 주세요.', '창가를 조금 비워 두시면 자연광으로 찍을 수 있습니다.', '아이가 있으면 평소 쓰는 장난감과 간식을 가까이 두세요.'],
    de: ['Ein oder zwei farblich abgestimmte Outfits sind ideal.', 'Räumen Sie den Platz am Fenster etwas frei, dann nutzen wir das Tageslicht.', 'Mit Kindern: Legen Sie Lieblingsspielzeug und Snacks bereit.'],
    en: ['One or two color-coordinated outfits are ideal.', 'Clear some space by a window so we can use the daylight.', 'With children, keep favorite toys and snacks close by.']
  },
  wed: {
    ko: ['격식 있는 옷과 편한 옷, 두 벌을 준비하시면 다양하게 찍을 수 있습니다.', '부케, 반지, 청첩장 같은 소품과 편한 신발을 챙겨 주세요.', '헤어 스프레이와 수정 화장품이 있으면 도움이 됩니다.', '비가 올 때 옮길 장소는 미리 함께 정합니다.'],
    de: ['Mit zwei Outfits, einem festlichen und einem legeren, wird die Serie abwechslungsreicher.', 'Denken Sie an Brautstrauß, Ringe oder Einladung und an bequeme Schuhe.', 'Haarspray und etwas Make-up zum Auffrischen sind hilfreich.', 'Wohin wir bei Regen ausweichen, klären wir vorher gemeinsam.'],
    en: ['Two outfits, one formal and one casual, give you more variety.', 'Bring your bouquet, rings, or invitation, and comfortable shoes.', 'Hairspray and makeup for touch-ups come in handy.', 'We’ll agree on a rain backup together beforehand.']
  },
  biz: {
    ko: ['행사 순서와 꼭 찍어야 할 장면을 미리 보내 주세요.', '사진을 어디에 쓰실지(홈페이지, 홍보, 기록) 알려 주세요.', '현장 담당자의 이름과 전화번호를 알려 주세요.'],
    de: ['Schicken Sie uns vorab den Ablauf und die Motive, die nicht fehlen dürfen.', 'Sagen Sie uns, wofür Sie die Bilder brauchen: Website, Presse oder Dokumentation.', 'Nennen Sie uns Name und Telefonnummer der Ansprechperson vor Ort.'],
    en: ['Send us the schedule and the shots you can’t do without.', 'Tell us how you’ll use the photos: website, PR, or documentation.', 'Give us the name and phone number of the contact person on site.']
  },
  other: {
    ko: ['원하시는 분위기나 참고 사진이 있으면 미리 보내 주세요.', '10분 일찍 오시면 여유 있게 시작할 수 있습니다.'],
    de: ['Schicken Sie uns gern vorab Beispielbilder oder Ideen.', 'Wenn Sie 10 Minuten früher kommen, können wir in Ruhe beginnen.'],
    en: ['Feel free to send us example photos or ideas in advance.', 'Come 10 minutes early so we can start without rushing.']
  }
};
