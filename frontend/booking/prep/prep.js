/* 촬영 준비 설문 (2026-08-26)
 *
 * 확정메일이 "레퍼런스 보내주세요"라고 부탁만 하던 것을 구조화된 한 페이지로 대체한다.
 * 답변은 예약행에 묶여 저장되고, 요약 한 줄이 캘린더 설명에 실려 촬영 당일 폰에서 바로 보인다.
 *
 * 문항 정의는 **여기에만** 둔다. 프런트가 id·라벨·요약문을 함께 서버로 보내므로 3개국어 문구가
 * 서버와 갈라질 일이 없다. 서버는 저장만 한다.
 *
 * ⭐ 이미지 문항: choice 에 `img` 가 없으면 그냥 텍스트 칩으로 렌더된다. 나중에 자체 포트폴리오
 * 사진을 골라 `img` 만 채우면 카드로 바뀐다 — 사진 선별을 기다리지 않고 먼저 열 수 있다.
 */
(function () {
  'use strict';

  var API_BASE = 'https://script.google.com/macros/s/AKfycbxnHuB2u4-pDD23JDdFDpHB0ZIzGxLWm15Xgc7_-qkyOTctNpGlYDMIcQyq4KB7QC6X8w/exec';

  /* ===== 문항 정의 ===== */
  // kind: 'single' | 'multi' | 'urls' | 'text'
  /* 공통 문항 — 상품군과 무관하게 앞(head)·뒤(tail)에 붙는다.
     `free`: 칩 아래 자유입력 한 칸을 더 연다. 선택지로 못 담는 맥락을 받되 강요하지는 않는다. */
  var COMMON = {
    head: [
      { id: 'occasion', opt: true, kind: 'multi',
        t: { ko: '이번 촬영을 하게 된 계기가 있으신가요?', en: 'What brings you to this shoot?', de: 'Was ist der Anlass für dieses Shooting?' },
        free: { ko: '괜찮으시면 한 줄로 들려주세요 — 어떤 이야기인지 알면 컷 구성과 디렉션이 달라집니다.',
                en: 'A sentence is enough. Knowing the story changes how we frame and direct.',
                de: 'Ein Satz genügt. Die Geschichte verändert Bildaufbau und Regie.' },
        c: [
          ['anniversary', '기념일 — 생일 · 결혼기념일 · 백일 · 돌', 'An anniversary — birthday, wedding, 100 days', 'Ein Jubiläum — Geburtstag, Hochzeitstag, 100 Tage'],
          ['milestone', '인생의 전환점 — 졸업 · 이직 · 이사 · 새 출발', 'A turning point — graduation, new job, moving', 'Ein Wendepunkt — Abschluss, neuer Job, Umzug'],
          ['record', '지금 이 모습을 기록해 두고 싶어서', 'To record how we are right now', 'Um festzuhalten, wie wir jetzt sind'],
          ['need', '필요해서 — 서류 · 지원 · 업무용', 'Because I need it — documents, application, work', 'Weil ich sie brauche — Dokumente, Bewerbung, Beruf'],
          ['gift', '선물하려고', 'As a gift', 'Als Geschenk'],
          ['family', '가족이 모이는 드문 기회라서', 'A rare chance with family together', 'Eine seltene Gelegenheit mit der Familie'],
          ['nospecial', '특별한 이유는 없어요', 'No particular reason', 'Kein besonderer Anlass']
        ] }
    ],
    tail: [
      { id: 'printplan', opt: true, kind: 'multi',
        t: { ko: '인화나 액자 계획이 있으신가요?', en: 'Are you planning prints or a frame?', de: 'Planen Sie Abzüge oder einen Rahmen?' },
        free: { ko: '미리 알면 촬영할 때 여백을 그에 맞춰 둡니다 — 나중에 잘라내지 않아도 되도록.',
                en: 'Knowing in advance lets us leave the right margins so nothing has to be cropped later.',
                de: 'Vorab bekannt, lassen wir passende Ränder — so muss später nichts beschnitten werden.' },
        c: [
        ['none', '아직 계획 없어요', 'No plans yet', 'Noch keine Pläne'],
        ['smallprint', '작은 인화 몇 장', 'A few small prints', 'Ein paar kleine Abzüge'],
        ['frameV', '세로 액자', 'Portrait frame', 'Hochformat-Rahmen'],
        ['frameH', '가로 액자', 'Landscape frame', 'Querformat-Rahmen'],
        ['album', '앨범 · 포토북', 'Album / photobook', 'Album / Fotobuch'],
        ['ask', '어떤 게 좋을지 추천해 주세요', 'Please recommend something', 'Bitte empfehlen Sie etwas']
      ] },
      { id: 'deadline', opt: true, kind: 'single',
        t: { ko: '결과물이 언제까지 필요하신가요?', en: 'When do you need the photos by?', de: 'Bis wann brauchen Sie die Fotos?' },
        free: { ko: '마감이 정해져 있으면 날짜를 적어 주세요 — 보정 순서를 그에 맞춰 잡습니다.',
                en: 'If there is a fixed date, write it here — we schedule retouching around it.',
                de: 'Bei festem Termin bitte Datum angeben — wir planen die Retusche danach.' },
        c: [
          ['relaxed', '급하지 않아요', 'No rush', 'Keine Eile'],
          ['twoweeks', '2주 안에 받고 싶어요', 'Within two weeks', 'Innerhalb von zwei Wochen'],
          ['month', '한 달 안에 받으면 충분해요', 'Within a month is fine', 'Innerhalb eines Monats reicht'],
          ['fixed', '정해진 마감일이 있어요', 'There is a fixed deadline', 'Es gibt einen festen Termin']
        ] }
    ]
  };

  var Q = {
    prof: [
      { id: 'feel', kind: 'multi', max: 3,
        t: { ko: '사진 속에서 어떤 사람으로 보이고 싶으신가요?', en: 'How would you like to come across?', de: 'Wie möchten Sie wirken?' },
        free: { ko: '고르신 인상에 맞춰 표정·자세·프레이밍을 잡습니다. 딱 맞는 말이 없으면 직접 적어 주세요.', en: 'We direct expression, posture and framing to match. If none fit, write your own.', de: 'Wir richten Ausdruck, Haltung und Bildausschnitt danach. Falls nichts passt, schreiben Sie gern selbst.' },
        c: [
        ['trust', '신뢰감 있는', 'Trustworthy', 'Vertrauenswürdig'],
        ['professional', '전문적인', 'Professional', 'Professionell'],
        ['approachable', '다가가기 쉬운', 'Approachable', 'Zugänglich'],
        ['warm', '따뜻한', 'Warm', 'Warmherzig'],
        ['calm', '차분한', 'Calm', 'Ruhig'],
        ['confident', '자신감 있는', 'Confident', 'Selbstbewusst'],
        ['friendly', '친근한', 'Friendly', 'Freundlich'],
        ['neat', '단정한', 'Neat', 'Gepflegt'],
        ['refined', '세련된', 'Refined', 'Elegant'],
        ['intellectual', '지적인', 'Intellectual', 'Intellektuell'],
        ['relaxed', '편안한', 'Relaxed', 'Entspannt'],
        ['energetic', '활기찬', 'Energetic', 'Energiegeladen'],
        ['gentle', '부드러운', 'Gentle', 'Sanft'],
        ['capable', '유능한', 'Capable', 'Kompetent'],
        ['distinctive', '개성 있는', 'Distinctive', 'Eigenständig'],
        ['fresh', '젊고 산뜻한', 'Fresh and youthful', 'Frisch und jung']
      ] },
      { id: 'usage', opt: true, kind: 'multi', t: { ko: '사진을 어디에 쓰시나요?', en: 'What will the photos be used for?', de: 'Wofür werden die Fotos verwendet?' }, c: [
        ['linkedin', '이력서 · Bewerbung', 'CV / job application', 'Bewerbung / Lebenslauf'],
        ['company', '회사 프로필 · 홈페이지', 'Company profile / website', 'Firmenprofil / Website'],
        ['sns', 'SNS · 프로필 사진', 'Social / profile picture', 'Social Media / Profilbild'],
        ['acting', '배우 · 모델 포트폴리오', 'Acting / model portfolio', 'Schauspiel / Model-Portfolio'],
        ['academic', '학술 · 연구 프로필', 'Academic profile', 'Akademisches Profil'],
        ['personal', '개인 소장 · 기념', 'Personal keepsake', 'Persönliche Erinnerung'],
        ['other', '기타', 'Other', 'Sonstiges']
      ] },
      { id: 'mood', kind: 'single', opt: true, t: { ko: '원하는 분위기', en: 'Preferred mood', de: 'Gewünschte Stimmung' }, c: [
        ['classic', '클래식 포멀 — 정장, 정면, 단정한 조명', 'Classic formal — suit, front-facing, clean lighting', 'Klassisch formell — Anzug, frontal, klares Licht'],
        ['bizcasual', '비즈니스 캐주얼 — 셔츠·니트, 밝은 조명, 가벼운 미소', 'Business casual — shirt/knit, bright light, light smile', 'Business casual — Hemd/Strick, helles Licht, leichtes Lächeln'],
        ['natural', '내추럴 — 자연광 느낌, 부드러운 그림자', 'Natural — daylight feel, soft shadows', 'Natürlich — Tageslicht, weiche Schatten'],
        ['modern', '모던 시크 — 낮은 채도, 정돈된 실루엣', 'Modern chic — low saturation, clean silhouette', 'Modern schick — geringe Sättigung, klare Silhouette'],
        ['creative', '크리에이티브 — 강한 명암, 각도 있는 구도', 'Creative — strong contrast, angled framing', 'Kreativ — starker Kontrast, schräge Bildführung'],
        ['warm', '웜 & 프렌들리 — 따뜻한 색감, 눈웃음', 'Warm & friendly — warm tones, smiling eyes', 'Warm & freundlich — warme Töne, lachende Augen'],
        ['minimal', '미니멀 — 넓은 여백, 군더더기 없는 구도', 'Minimal — generous space, nothing extra', 'Minimal — viel Raum, ohne Beiwerk']
      ] },
      { id: 'background', kind: 'multi', t: { ko: '배경 색', en: 'Background colour', de: 'Hintergrundfarbe' }, c: [
        ['white', '화이트 — 밝고 깨끗한 인상', 'White — bright and clean', 'Weiß — hell und klar'],
        ['grey', '그레이 — 서류·이력서에 무난', 'Grey — safe for documents / CV', 'Grau — sicher für Dokumente / Lebenslauf'],
        ['black', '블랙 — 얼굴에 집중, 묵직함', 'Black — focus on the face, weighty', 'Schwarz — Fokus aufs Gesicht, gewichtig'],
        ['beige', '베이지 — 따뜻하고 부드러운 인상', 'Beige — warm and soft', 'Beige — warm und weich'],
        ['sky', '하늘색 — 산뜻하고 밝은 인상', 'Sky blue — fresh and light', 'Himmelblau — frisch und leicht'],
        ['pink', '핑크 — 화사하고 부드러운 인상', 'Pink — bright and gentle', 'Rosa — hell und sanft']
      ] },
      { id: 'expression', opt: true, kind: 'single', t: { ko: '표정 방향', en: 'Expression', de: 'Gesichtsausdruck' }, c: [
        ['smile', '미소 — 치아가 보이게', 'Smile — showing teeth', 'Lächeln — mit Zähnen'],
        ['soft', '옅은 미소 — 입은 다문 채', 'Soft smile — closed lips', 'Leichtes Lächeln — geschlossene Lippen'],
        ['neutral', '진지 · 뉴트럴', 'Serious / neutral', 'Ernst / neutral'],
        ['mixed', '촬영하며 다양하게', 'A mix during the session', 'Gemischt während des Shootings']
      ] },
      { id: 'framing', opt: true, kind: 'multi', t: { ko: '프레이밍', en: 'Framing', de: 'Bildausschnitt' }, c: [
        ['headshot', '헤드샷 — 어깨 위', 'Headshot — above shoulders', 'Headshot — ab Schulter'],
        ['upper', '상반신', 'Upper body', 'Oberkörper'],
        ['hands', '반신 — 손 포즈 포함', 'Half body — with hand poses', 'Halbkörper — mit Handposen'],
        ['full', '전신', 'Full body', 'Ganzkörper'],
        ['mixed', '다양하게', 'A mix', 'Gemischt']
      ] },
      { id: 'retouch', opt: true, kind: 'multi', t: { ko: '보정에서 지켜줬으면 하는 것', en: 'Retouching preferences', de: 'Wünsche zur Retusche' }, c: [
        ['skin', '피부결은 자연스럽게 유지', 'Keep skin texture natural', 'Hauttextur natürlich lassen'],
        ['keepmarks', '점 · 흉터는 살려주세요', 'Keep moles / scars', 'Muttermale / Narben behalten'],
        ['glasses', '안경 착용 — 반사 주의', 'Wearing glasses — watch reflections', 'Brille — Reflexe beachten'],
        ['slim', '얼굴·체형은 과하지 않게만', 'Only subtle shaping', 'Nur dezente Formkorrektur'],
        ['none', '해당 없음', 'None', 'Keine']
      ] }
    ],

    stud: [
      { id: 'feel', kind: 'multi', max: 3,
        t: { ko: '사진이 어떤 느낌이었으면 하시나요?', en: 'What feeling should the photos have?', de: 'Welches Gefühl sollen die Fotos haben?' },
        free: { ko: '고르신 느낌에 맞춰 빛과 연출을 잡습니다. 딱 맞는 말이 없으면 직접 적어 주세요.', en: 'We shape light and direction to match. If none fit, write your own.', de: 'Wir richten Licht und Regie danach aus. Falls nichts passt, schreiben Sie gern selbst.' },
        c: [
        ['warm', '따뜻한', 'Warm', 'Warmherzig'],
        ['cosy', '포근한', 'Cosy', 'Behaglich'],
        ['bright', '밝은', 'Bright', 'Hell'],
        ['lovely', '사랑스러운', 'Lovely', 'Liebenswert'],
        ['natural', '자연스러운', 'Natural', 'Natürlich'],
        ['relaxed', '편안한', 'Relaxed', 'Entspannt'],
        ['lively', '활기찬', 'Lively', 'Lebendig'],
        ['playful', '장난스러운', 'Playful', 'Verspielt'],
        ['gentle', '잔잔한', 'Gentle', 'Sanft'],
        ['calm', '차분한', 'Calm', 'Ruhig'],
        ['affectionate', '다정한', 'Affectionate', 'Liebevoll'],
        ['crisp', '산뜻한', 'Fresh', 'Frisch'],
        ['classic', '클래식한', 'Classic', 'Klassisch'],
        ['understated', '담백한', 'Understated', 'Schlicht'],
        ['charming', '아기자기한', 'Charming', 'Niedlich'],
        ['touching', '뭉클한', 'Touching', 'Berührend']
      ] },
      { id: 'mood', kind: 'single', opt: true, t: { ko: '원하는 분위기', en: 'Preferred mood', de: 'Gewünschte Stimmung' }, c: [
        ['bright', '밝고 화사 — 그림자 옅게', 'Bright and airy — light shadows', 'Hell und luftig — weiche Schatten'],
        ['warm', '따뜻한 톤 — 베이지 · 크림, 포근한 색', 'Warm tones — beige/cream, cosy', 'Warme Töne — Beige/Creme, gemütlich'],
        ['calm', '차분한 무드 — 딥톤, 부드러운 음영', 'Calm — deep tones, soft shading', 'Ruhig — dunkle Töne, weiche Schattierung'],
        ['minimal', '심플 미니멀 — 배경 비우고 인물 중심', 'Simple minimal — empty background, people first', 'Schlicht minimal — leerer Hintergrund, Menschen im Fokus'],
        ['daylight', '자연광 느낌 — 창가 빛, 부드러운 방향광', 'Daylight feel — window light', 'Tageslicht — Fensterlicht'],
        ['classic', '클래식 — 정돈된 포즈, 안정적인 구도', 'Classic — arranged poses, steady framing', 'Klassisch — geordnete Posen, ruhige Bildführung'],
        ['lively', '활기찬 — 움직임과 웃음, 아이 중심', 'Lively — movement and laughter', 'Lebendig — Bewegung und Lachen']
      ] },
      { id: 'background', kind: 'multi', t: { ko: '배경 색', en: 'Background colour', de: 'Hintergrundfarbe' }, c: [
        ['white', '화이트 — 밝고 깨끗한 인상', 'White — bright and clean', 'Weiß — hell und klar'],
        ['grey', '그레이 — 차분하고 무난', 'Grey — calm and safe', 'Grau — ruhig und sicher'],
        ['black', '블랙 — 묵직하고 집중되는', 'Black — weighty and focused', 'Schwarz — gewichtig und fokussiert'],
        ['beige', '베이지 — 따뜻하고 부드러운', 'Beige — warm and soft', 'Beige — warm und weich'],
        ['sky', '하늘색 — 산뜻하고 밝은', 'Sky blue — fresh and light', 'Himmelblau — frisch und leicht'],
        ['pink', '핑크 — 화사하고 부드러운', 'Pink — bright and gentle', 'Rosa — hell und sanft']
      ] },
      { id: 'combos', opt: true, kind: 'multi', t: { ko: '꼭 남기고 싶은 조합', en: 'Combinations you want for sure', de: 'Wichtige Konstellationen' }, c: [
        ['childSolo', '아이 단독', 'Child alone', 'Kind allein'],
        ['whole', '가족 전체', 'Whole family', 'Ganze Familie'],
        ['parentsChild', '부모 + 아이', 'Parents + child', 'Eltern + Kind'],
        ['siblings', '형제 · 자매', 'Siblings', 'Geschwister'],
        ['grandparents', '조부모 포함', 'With grandparents', 'Mit Großeltern'],
        ['couple', '부부 단독', 'Couple alone', 'Paar allein'],
        ['detail', '손 · 발 같은 디테일 컷', 'Detail shots — hands, feet', 'Detailaufnahmen — Hände, Füße']
      ] },
      { id: 'kids', opt: true, kind: 'multi', t: { ko: '아이 컨디션 참고 사항', en: 'About the children', de: 'Hinweise zu den Kindern' }, c: [
        ['nap', '낮잠 시간대는 피했습니다', 'Avoided nap time', 'Schlafenszeit vermieden'],
        ['snack', '간식을 챙겨 갑니다', 'Bringing snacks', 'Snacks werden mitgebracht'],
        ['shy', '낯가림이 있습니다', 'Shy with strangers', 'Fremdelt'],
        ['active', '가만히 있기 어려워합니다', 'Finds it hard to sit still', 'Kann schwer stillsitzen'],
        ['none', '해당 없음', 'None', 'Keine']
      ] },
      { id: 'kidname', opt: true, kind: 'multi',
        when: function (ctx) { return ctx.itemGroup === 'stud' || ['kids', 'baby'].indexOf(ctx.ageGroup) > -1; },
        t: { ko: '아이를 뭐라고 불러드리면 될까요?', en: 'What should we call your child?', de: 'Wie sollen wir Ihr Kind ansprechen?' },
        free: { ko: '평소 부르는 이름이나 애칭을 적어 주세요 — 그 이름으로 부르면 아이 반응이 확실히 달라집니다.',
                en: 'Write the name or nickname you use at home — children respond very differently to it.',
                de: 'Bitte den Namen oder Kosenamen aus dem Alltag — Kinder reagieren darauf ganz anders.' },
        c: [
        ['korean', '한국어 이름으로', 'Korean name', 'Koreanischer Name'],
        ['german', '독일어 이름으로', 'German name', 'Deutscher Name'],
        ['nickname', '애칭으로', 'A nickname', 'Ein Kosename']
      ] },
      { id: 'pet', opt: true, kind: 'multi',
        when: function (ctx) { return (ctx.optionKeys || []).indexOf('dog') > -1; },
        t: { ko: '함께 오는 반려동물에 대해 알려주세요', en: 'Tell us about the pet joining you', de: 'Erzählen Sie uns von Ihrem Haustier' },
        free: { ko: '이름과 성격을 적어 주시면 촬영 순서를 그에 맞춰 잡습니다 — 대체로 초반에 먼저 찍습니다.',
                en: 'Name and temperament help us plan the order — pets usually go first.',
                de: 'Name und Wesen helfen bei der Reihenfolge — Tiere kommen meist zuerst dran.' },
        c: [
        ['calm', '낯선 곳에서도 차분한 편', 'Calm in new places', 'Ruhig an fremden Orten'],
        ['excited', '흥분을 잘 합니다', 'Gets excited easily', 'Wird schnell aufgeregt'],
        ['shy', '낯을 가립니다', 'Shy with strangers', 'Scheu gegenüber Fremden'],
        ['treats', '간식으로 시선을 끌 수 있어요', 'Treats get their attention', 'Leckerlis lenken die Aufmerksamkeit']
      ] },
      { id: 'access', opt: true, kind: 'multi', t: { ko: '오시는 길에 참고할 것이 있나요?', en: 'Anything we should know about your arrival?', de: 'Gibt es etwas zu Ihrer Anreise zu beachten?' }, c: [
        ['firstvisit', '스튜디오는 처음 방문합니다', 'First time visiting the studio', 'Erster Besuch im Studio'],
        ['stroller', '유모차를 가져갑니다', 'Bringing a stroller', 'Wir bringen einen Kinderwagen'],
        ['stairs', '계단 이용이 어려운 분이 있습니다', 'Someone has difficulty with stairs', 'Jemand hat Schwierigkeiten mit Treppen'],
        ['split', '인원이 나눠서 도착할 예정입니다', 'We will arrive at different times', 'Wir kommen zu unterschiedlichen Zeiten'],
        ['none', '해당 없음', 'None', 'Keine']
      ] },
      { id: 'props', opt: true, kind: 'multi', t: { ko: '소품 · 의상 (백일 · 돌 촬영이면)', en: 'Props / outfits (100-day or 1st birthday)', de: 'Requisiten / Outfits (100 Tage / 1. Geburtstag)' }, c: [
        ['studioHanbok', '스튜디오 한복 사용', 'Use studio hanbok', 'Studio-Hanbok nutzen'],
        ['ownHanbok', '한복을 직접 가져갑니다', 'Bringing our own hanbok', 'Eigenen Hanbok mitbringen'],
        ['cake', '케이크 지참', 'Bringing a cake', 'Torte mitbringen'],
        ['balloon', '풍선 · 가랜드 지참', 'Bringing balloons / garland', 'Ballons / Girlande mitbringen'],
        ['ask', '상담이 필요합니다', 'Need to discuss', 'Beratung nötig'],
        ['none', '해당 없음', 'Not applicable', 'Nicht zutreffend']
      ] }
    ],

    wed: [
      { id: 'feel', kind: 'multi', max: 3,
        t: { ko: '그날이 어떤 느낌으로 남았으면 하시나요?', en: 'How should the day feel in the photos?', de: 'Wie soll sich der Tag in den Fotos anfühlen?' },
        free: { ko: '고르신 느낌에 맞춰 빛과 색, 어떤 순간을 좇을지가 달라집니다. 딱 맞는 말이 없으면 직접 적어 주세요.', en: 'It shapes the light, the colour and which moments we chase. If none fit, write your own.', de: 'Das prägt Licht, Farbe und die Auswahl der Momente. Falls nichts passt, schreiben Sie gern selbst.' },
        c: [
        ['romantic', '로맨틱한', 'Romantic', 'Romantisch'],
        ['anticipation', '설레는', 'Full of anticipation', 'Voller Vorfreude'],
        ['elegant', '우아한', 'Elegant', 'Elegant'],
        ['radiant', '화사한', 'Radiant', 'Strahlend'],
        ['lyrical', '서정적인', 'Lyrical', 'Poetisch'],
        ['gentle', '잔잔한', 'Gentle', 'Sanft'],
        ['understated', '담백한', 'Understated', 'Schlicht'],
        ['dramatic', '드라마틱한', 'Dramatic', 'Dramatisch'],
        ['classic', '클래식한', 'Classic', 'Klassisch'],
        ['modern', '모던한', 'Modern', 'Modern'],
        ['natural', '자연스러운', 'Natural', 'Natürlich'],
        ['warm', '따뜻한', 'Warm', 'Warmherzig'],
        ['crisp', '청량한', 'Crisp', 'Frisch'],
        ['dreamy', '몽환적인', 'Dreamy', 'Verträumt'],
        ['touching', '뭉클한', 'Touching', 'Berührend'],
        ['joyful', '유쾌한', 'Joyful', 'Fröhlich']
      ] },
      { id: 'usage', opt: true, kind: 'multi', t: { ko: '사진 사용 목적', en: 'How the photos will be used', de: 'Verwendung der Fotos' }, c: [
        ['invitation', '청첩장 · 모바일 청첩장', 'Invitation card', 'Einladungskarte'],
        ['album', '웨딩 앨범', 'Wedding album', 'Hochzeitsalbum'],
        ['sns', 'SNS', 'Social media', 'Social Media'],
        ['screen', '본식 스크린 상영', 'Screen at the ceremony', 'Leinwand bei der Feier'],
        ['parents', '부모님 액자', 'Framed print for parents', 'Bilderrahmen für die Eltern'],
        ['thanks', '감사 카드 · 답례품', 'Thank-you cards', 'Dankeskarten']
      ] },
      { id: 'mood', kind: 'single', opt: true, t: { ko: '전체 무드', en: 'Overall mood', de: 'Gesamtstimmung' }, c: [
        ['romantic', '클래식 로맨틱 — 부드러운 빛, 정돈된 포즈', 'Classic romantic — soft light, arranged poses', 'Klassisch romantisch — weiches Licht, geordnete Posen'],
        ['film', '필름 감성 — 그레인, 웜톤, 자연스러운 색빠짐', 'Film look — grain, warm, faded colour', 'Filmlook — Korn, warm, sanft entsättigt'],
        ['cinematic', '시네마틱 — 강한 대비, 딥톤, 와이드 구도', 'Cinematic — contrast, deep tones, wide framing', 'Cinematic — Kontrast, dunkle Töne, weite Bildführung'],
        ['candid', '밝고 캔디드 — 순간 포착, 자연스러운 표정', 'Bright and candid — caught moments', 'Hell und ungestellt — eingefangene Momente'],
        ['documentary', '다큐멘터리 — 연출 최소, 흐름 중심', 'Documentary — minimal direction, follows the day', 'Dokumentarisch — wenig Regie, dem Tag folgend'],
        ['editorial', '모던 에디토리얼 — 화보풍, 과감한 구도', 'Modern editorial — magazine style, bold framing', 'Modern editorial — Magazinstil, mutige Bildführung'],
        ['serene', '잔잔한 내추럴 — 은은한 빛, 차분한 색', 'Serene natural — gentle light, calm colour', 'Ruhig natürlich — sanftes Licht, ruhige Farben'],
        ['vintage', '빈티지 — 낮은 채도, 따뜻한 노란기', 'Vintage — low saturation, warm yellow cast', 'Vintage — geringe Sättigung, warmer Gelbstich']
      ] },
      { id: 'colorTone', kind: 'single', opt: true, t: { ko: '색감 방향', en: 'Colour direction', de: 'Farbrichtung' }, c: [
        ['warm', '웜톤 — 따뜻하고 포근하게', 'Warm — cosy and golden', 'Warm — gemütlich und golden'],
        ['neutral', '뉴트럴 — 실제 색에 충실하게', 'Neutral — true to life', 'Neutral — naturgetreu'],
        ['muted', '무디 · 저채도 — 차분하게', 'Muted — calm, desaturated', 'Gedämpft — ruhig, entsättigt'],
        ['cool', '쿨톤 — 청량하고 맑게', 'Cool — crisp and clear', 'Kühl — frisch und klar'],
        ['bw', '흑백 컷도 함께 원해요', 'Include black & white', 'Auch Schwarz-Weiß gewünscht']
      ] },
      { id: 'posed', opt: true, kind: 'single', t: { ko: '연출 비율', en: 'Posed vs candid', de: 'Gestellt oder ungestellt' }, c: [
        ['posed', '포즈 연출 위주 — 디렉션을 많이 주세요', 'Mostly posed — please direct us', 'Überwiegend gestellt — bitte anleiten'],
        ['balanced', '반반', 'A balance of both', 'Ausgewogen'],
        ['candid', '자연스러운 스냅 위주 — 지켜봐 주세요', 'Mostly candid — just observe us', 'Überwiegend ungestellt — einfach begleiten']
      ] },
      { id: 'moments', opt: true, kind: 'multi', t: { ko: '꼭 담을 순간', en: 'Moments to capture for sure', de: 'Momente, die nicht fehlen dürfen' }, c: [
        ['details', '드레스 · 부케 디테일', 'Dress / bouquet details', 'Kleid / Blumendetails'],
        ['prep', '준비 과정 · 메이크업', 'Getting ready', 'Vorbereitung / Make-up'],
        ['entrance', '입장', 'Entrance', 'Einzug'],
        ['vows', '서약 · 반지', 'Vows / rings', 'Trauversprechen / Ringe'],
        ['familyList', '가족사진 목록이 있습니다', 'We have a family photo list', 'Wir haben eine Familienfotoliste'],
        ['reception', '피로연', 'Reception', 'Empfang'],
        ['group', '단체사진', 'Group photo', 'Gruppenfoto'],
        ['night', '해질녘 · 야간 컷', 'Sunset / night shots', 'Sonnenuntergang / Nachtaufnahmen']
      ] },
      { id: 'concerns', opt: true, kind: 'multi', t: { ko: '신경 쓰이는 부분', en: 'Anything you are concerned about', de: 'Worauf sollen wir achten' }, c: [
        ['angle', '피하고 싶은 각도가 있습니다', 'There is an angle to avoid', 'Es gibt einen Winkel zu vermeiden'],
        ['camerashy', '카메라를 어색해하는 사람이 있습니다', 'One of us is camera-shy', 'Eine·r von uns ist kamerascheu'],
        ['height', '키 차이 보정 팁을 원합니다', 'Tips for height difference', 'Tipps zum Größenunterschied'],
        ['guests', '꼭 챙겨야 할 하객이 있습니다', 'There are guests we must not miss', 'Bestimmte Gäste dürfen nicht fehlen'],
        ['none', '해당 없음', 'None', 'Keine']
      ] }
    ]
  };
  // 야외 = 웨딩 목록의 무드·색감·연출 비율·신경 쓰이는 부분. 자리 번호로 고르면 웨딩 목록에 질문을 끼워 넣을 때 어긋난다(8/26 'feel' 추가 때 그랬다) — id 로 고른다.
  Q.snap = ['mood', 'colorTone', 'posed', 'concerns'].map(function (id) {
    var q = Q.wed.filter(function (x) { return x.id === id; })[0];
    // 야외 촬영엔 하객이 없다 — '신경 쓰이는 부분'에서 웨딩 전용 보기 하나만 뺀다
    return id === 'concerns' ? Object.assign({}, q, { c: q.c.filter(function (o) { return o[0] !== 'guests'; }) }) : q;
  });

  var T = {
    ko: {
      title: '촬영 준비 설문', lede: '촬영 전에 원하시는 방향을 알려주세요. 선택만 하시면 되고 5분이면 끝납니다.',
      loading: '예약 정보를 불러오는 중입니다.',
      errTitle: '설문을 열 수 없습니다',
      errText: '링크가 만료되었거나 올바르지 않습니다. 예약 확인 메일의 버튼을 다시 눌러 주세요.',
      unsupported: '이 상품은 준비 설문 대상이 아닙니다. 문의사항은 아래 이메일로 알려 주세요.',
      refs: '참고 이미지 링크 (선택)', refsHint: '핀터레스트·인스타 링크를 붙여넣으셔도 됩니다. 없으면 비워 두세요 — 위 선택만으로 충분합니다.',
      note: '그 밖에 알려주실 것 (선택)', notePh: '자유롭게 적어 주세요.',
      submit: '설문 보내기', submitting: '보내는 중입니다...', edited: '이미 작성하신 내용을 불러왔습니다. 수정 후 다시 보내시면 됩니다.',
      doneTitle: '잘 받았습니다', doneText: '촬영 당일 이 내용을 참고해 준비하겠습니다. 바꾸실 내용이 생기면 같은 링크로 다시 들어와 수정하시면 됩니다.',
      required: '한 가지 이상 선택해 주세요.', badUrl: '링크 주소를 다시 확인해 주세요. 예: https://www.pinterest.com/…',
      cancelled: '취소된 예약입니다. 궁금하신 점은 아래 이메일로 알려 주세요.',
      offTitle: '연결되지 않았습니다', offText: '인터넷 연결을 확인하고 다시 시도해 주세요.', retry: '다시 시도',
      sendFail: '보내지 못했습니다. 연결을 확인하고 다시 눌러 주세요. 적으신 내용은 그대로 있습니다.',
      shoot: '촬영', product: '상품', people: '인원', place: '장소', optional: '선택'
    },
    en: {
      title: 'Shoot preparation', lede: 'Tell us the direction you have in mind. It is mostly tapping — about five minutes.',
      loading: 'Loading your booking...',
      errTitle: 'We could not open this form',
      errText: 'The link may have expired or is invalid. Please use the button in your confirmation email again.',
      unsupported: 'This session does not use the preparation form. Please write to us instead.',
      refs: 'Reference image links (optional)', refsHint: 'Pinterest or Instagram links are fine. Leave blank if you have none — your choices above are enough.',
      note: 'Anything else (optional)', notePh: 'Feel free to write anything.',
      submit: 'Send', submitting: 'Sending...', edited: 'We loaded what you sent before. Edit and send again.',
      doneTitle: 'Got it, thank you', doneText: 'We will prepare with this in mind. If anything changes, open the same link and edit.',
      required: 'Please choose at least one.', badUrl: 'Please check this link. It should look like https://www.pinterest.com/…',
      cancelled: 'This booking has been canceled. If you have a question, please write to us at the address below.',
      offTitle: 'No connection', offText: 'We couldn’t load your booking. Check your connection and try again.', retry: 'Try again',
      sendFail: 'We couldn’t send your answers. Check your connection and tap Send again. Nothing you entered is lost.',
      shoot: 'Shoot', product: 'Session', people: 'Guests', place: 'Location', optional: 'optional'
    },
    de: {
      title: 'Vorbereitung zum Shooting', lede: 'Sagen Sie uns, welche Richtung Ihnen vorschwebt. Meist nur Antippen — etwa fünf Minuten.',
      loading: 'Buchung wird geladen...',
      errTitle: 'Das Formular lässt sich nicht öffnen',
      errText: 'Der Link ist möglicherweise abgelaufen oder ungültig. Bitte nutzen Sie erneut die Schaltfläche in Ihrer Bestätigungs-E-Mail.',
      unsupported: 'Für dieses Shooting gibt es kein Vorbereitungsformular. Schreiben Sie uns gerne direkt.',
      refs: 'Links zu Referenzbildern (optional)', refsHint: 'Pinterest- oder Instagram-Links sind willkommen. Ohne Angabe reichen Ihre Auswahlen oben.',
      note: 'Sonstiges (optional)', notePh: 'Schreiben Sie gerne frei.',
      submit: 'Absenden', submitting: 'Wird gesendet...', edited: 'Ihre bisherigen Angaben wurden geladen. Bearbeiten und erneut senden.',
      doneTitle: 'Vielen Dank', doneText: 'Wir bereiten das Shooting mit diesen Angaben vor. Bei Änderungen einfach denselben Link erneut öffnen.',
      required: 'Bitte wählen Sie mindestens eine Option.', badUrl: 'Bitte prüfen Sie diesen Link. Er sollte so aussehen: https://www.pinterest.com/…',
      cancelled: 'Diese Buchung wurde storniert. Bei Fragen schreiben Sie uns bitte an die Adresse unten.',
      offTitle: 'Keine Verbindung', offText: 'Ihre Buchung konnte nicht geladen werden. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.', retry: 'Noch einmal versuchen',
      sendFail: 'Das Senden hat nicht geklappt. Bitte prüfen Sie Ihre Verbindung und tippen Sie noch einmal auf „Absenden“. Ihre Angaben bleiben erhalten.',
      shoot: 'Termin', product: 'Leistung', people: 'Personen', place: 'Ort', optional: 'optional'
    }
  };

  var state = { id: '', lang: 'ko', urlLang: '', errorKind: '', ctx: null, questions: [], answers: {}, free: {}, sending: false };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var t = function (k) { return (T[state.lang] || T.ko)[k]; };
  var langIdx = function () { return state.lang === 'en' ? 2 : (state.lang === 'de' ? 3 : 1); };
  var choiceLabel = function (c) { return c[langIdx()] || c[1]; };

  /* ===== 렌더 ===== */
  function renderContext() {
    var c = state.ctx;
    var bits = [
      ['shoot', (c.date || '') + (c.time ? ' ' + c.time : '')],
      ['product', c.product],
      ['people', c.people ? c.people + (state.lang === 'ko' ? '명' : '') : ''],
      ['place', c.location]
    ].filter(function (b) { return b[1]; });
    $('ctxName').textContent = c.name || '';
    $('ctxGrid').innerHTML = bits.map(function (b) {
      return '<div class="ctx-item"><span>' + esc(t(b[0])) + '</span><b>' + esc(b[1]) + '</b></div>';
    }).join('');
  }

  function renderQuestions() {
    $('questions').innerHTML = state.questions.map(function (q, i) {
      var sel = state.answers[q.id] || [];
      var cards = q.c.map(function (c) {
        var on = sel.indexOf(c[0]) > -1;
        // img 가 있으면 이미지 카드, 없으면 텍스트 칩 — 사진은 나중에 채워도 된다
        if (c[4]) {
          return '<button type="button" class="q-card' + (on ? ' on' : '') + '" data-q="' + esc(q.id) + '" data-v="' + esc(c[0]) + '">'
            + '<img src="' + esc(c[4]) + '" alt="" loading="lazy"><span>' + esc(choiceLabel(c)) + '</span></button>';
        }
        return '<button type="button" class="q-chip' + (on ? ' on' : '') + '" data-q="' + esc(q.id) + '" data-v="' + esc(c[0]) + '">'
          + esc(choiceLabel(c)) + '</button>';
      }).join('');
      var hasImg = q.c.some(function (c) { return !!c[4]; });
      var freeHtml = '';
      if (q.free) {
        freeHtml = '<p class="hint free-hint">' + esc(q.free[state.lang] || q.free.ko) + '</p>'
          + '<textarea class="q-free" data-free="' + esc(q.id) + '" rows="2">' + esc(state.free[q.id] || '') + '</textarea>';
      }
      return '<section class="q" data-qid="' + esc(q.id) + '">'
        + '<h2><span class="q-num">' + (i + 1) + '</span>' + esc(q.t[state.lang] || q.t.ko)
        + (q.opt ? '<small class="q-opt">' + esc(t('optional')) + '</small>' : '')
        + (q.kind === 'multi' ? '<small>' + (q.max
            ? (state.lang === 'ko' ? q.max + '개까지' : state.lang === 'de' ? 'bis zu ' + q.max : 'up to ' + q.max)
            : (state.lang === 'ko' ? '복수 선택 가능' : state.lang === 'de' ? 'Mehrfachauswahl' : 'multiple choice')) + '</small>' : '')
        + '</h2>'
        + '<div class="' + (hasImg ? 'q-cards' : 'q-chips') + '">' + cards + '</div>'
        + freeHtml
        + '</section>';
    }).join('');

    $('questions').querySelectorAll('[data-free]').forEach(function (ta) {
      ta.addEventListener('input', function () { state.free[ta.dataset.free] = ta.value; });
    });
    $('questions').querySelectorAll('[data-q]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var qid = btn.dataset.q, val = btn.dataset.v;
        var q = state.questions.filter(function (x) { return x.id === qid; })[0];
        var cur = state.answers[qid] || [];
        if (q.kind === 'single') {
          state.answers[qid] = cur.indexOf(val) > -1 ? [] : [val];
        } else if (cur.indexOf(val) > -1) {
          state.answers[qid] = cur.filter(function (v) { return v !== val; });
        } else {
          // max 가 있으면 가장 먼저 고른 것을 밀어낸다 — 상한에서 버튼이 죽으면 고장으로 읽힌다
          var next = cur.concat([val]);
          if (q.max && next.length > q.max) next = next.slice(next.length - q.max);
          state.answers[qid] = next;
        }
        renderQuestions();
      });
    });
  }

  /* ===== 요약 — 캘린더에 실릴 한 줄 ===== */
  function buildSummary() {
    var parts = state.questions.map(function (q) {
      var sel = state.answers[q.id] || [];
      if (!sel.length) return '';
      var labels = q.c.filter(function (c) { return sel.indexOf(c[0]) > -1; }).map(function (c) { return c[1].split(' — ')[0]; }); // 요약은 항상 한국어(사장님이 본다) · 단서는 빼고 이름만
      var extra = String(state.free[q.id] || '').trim();
      return (q.t.ko || q.id) + ' ' + labels.join('·') + (extra ? '(' + extra.replace(/\s+/g, ' ').slice(0, 80) + ')' : '');
    }).filter(Boolean);
    // 서버가 900자에서 자른다 — 고객이 직접 쓴 메모가 잘려 나가지 않게 맨 앞에 둔다(전문은 answers.note 에 저장)
    var note = String($('noteInput').value || '').trim();
    if (note) parts.unshift('메모 ' + note.replace(/\s+/g, ' ').slice(0, 200));
    return parts.join(' / ');
  }

  var REF_IDS = ['ref1', 'ref2', 'ref3'];
  // 'pinterest.com/pin/1' 처럼 앞을 빼고 붙여넣은 주소는 https:// 를 붙여 받는다(서버는 http(s) 만 저장한다)
  function normalizeLink(id) {
    var v = String($(id).value || '').trim();
    if (v && !/^https?:\/\//i.test(v) && /^[^\s\/:@]+\.[a-z]{2,}([\/?#]\S*)?$/i.test(v)) v = 'https://' + v;
    $(id).value = v;
    return v;
  }

  /* 누른 자리에서 보이는 안내 — 맨 위 배너는 보내기 버튼에서 화면 몇 개만큼 떨어져 있다 */
  function setSubmitMsg(msg) {
    $('submitBtn').insertAdjacentElement('beforebegin', $('submitMsg'));
    $('submitMsg').textContent = msg || '';
    $('submitMsg').classList.toggle('hidden', !msg);
  }

  /* ===== 제출 ===== */
  function submit() {
    if (state.sending) return;
    // 선택 문항(opt)은 진행을 막지 않는다 — 전부 필수면 5분 안에 못 끝낸다
    var missing = state.questions.filter(function (q) { return !q.opt && !(state.answers[q.id] || []).length; });
    if (missing.length) {
      var el = document.querySelector('.q[data-qid="' + missing[0].id + '"]');
      if (el) {
        if (!el.querySelector('.q-msg')) {
          var msg = document.createElement('p');
          msg.className = 'q-msg'; msg.setAttribute('role', 'alert'); msg.textContent = t('required');
          el.querySelector('h2').insertAdjacentElement('afterend', msg);   // 하나라도 고르면 문항을 다시 그리면서 사라진다
        }
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('q-problem');
        setTimeout(function () { el.classList.remove('q-problem'); }, 2600);
      }
      return;
    }
    var links = REF_IDS.map(normalizeLink);
    var badAt = -1;
    links.forEach(function (u, i) {
      var bad = !!u && !/^https?:\/\//i.test(u);
      $(REF_IDS[i]).setAttribute('aria-invalid', String(bad));
      if (bad && badAt < 0) badAt = i;
    });
    if (badAt > -1) {
      setSubmitMsg(t('badUrl'));
      $(REF_IDS[badAt]).insertAdjacentElement('afterend', $('submitMsg'));   // 고칠 칸 바로 아래
      $(REF_IDS[badAt]).focus({ preventScroll: true });
      $(REF_IDS[badAt]).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    links = links.filter(Boolean);
    var note = String($('noteInput').value || '').trim();

    setSubmitMsg('');
    state.sending = true;
    $('submitBtn').disabled = true;
    $('submitBtn').textContent = t('submitting');

    var body = {
      requestId: 'prep-' + state.id.slice(-12) + '-' + Date.now(),
      data: {
        id: state.id, lang: state.lang,
        // 서버는 answers 만 저장한다 — 자유입력을 그 안에 넣어야 재방문 때 복원된다
        answers: { choices: state.answers, free: state.free, note: note, links: links }, summary: buildSummary(),
        links: links, note: note
      }
    };
    fetch(API_BASE + '?api=prep-submit&_ts=' + Date.now(), {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var res; try { res = JSON.parse(txt); } catch (e) { res = null; }
        if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || 'failed');
        showDone();
      })
      .catch(function (e) {
        state.sending = false;
        $('submitBtn').disabled = false;
        $('submitBtn').textContent = t('submit');
        setSubmitMsg(t(/취소된 예약/.test(String(e && e.message || '')) ? 'cancelled' : 'sendFail'));
      });
  }

  /* 촬영하는 모습 동의(film.js) — 아직 답하지 않은 분께만 여기서 한 번 더 묻는다. 누르는 즉시 따로 저장된다 */
  function renderFilm() {
    var film = state.ctx && state.ctx.film, box = $('filmBox');
    if (!film || !film.ask || film.choice || !window.smFilm) { box.classList.add('hidden'); return; }
    window.smFilm.mount(box, { api: API_BASE, ref: state.id, where: 'prep', lang: state.lang, choice: film.now, tag: 'h2', onSaved: function (choice) { film.now = choice; } });
    box.classList.remove('hidden');
  }

  function showDone() {
    $('app').classList.add('hidden');
    $('doneCard').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setBanner(msg, kind) {
    var b = $('banner');
    b.textContent = msg || '';
    b.className = 'banner' + (msg ? ' ' + (kind || 'info') : ' hidden');
  }

  // kind: 'link'(잘못되었거나 만료된 링크) · 'cancelled' · 'unsupported' · 'offline'(연결 문제 — 다시 시도 가능)
  function showError(kind) {
    state.errorKind = kind || 'link';
    $('loadingCard').classList.add('hidden');
    $('app').classList.add('hidden');
    $('errorCard').classList.remove('hidden');
    renderError();
  }
  function renderError() {
    var kind = state.errorKind;
    if (!kind) return;
    $('errorTitle').textContent = t(kind === 'offline' ? 'offTitle' : 'errTitle');
    $('errorText').textContent = t({ offline: 'offText', cancelled: 'cancelled', unsupported: 'unsupported' }[kind] || 'errText');
    $('retryBtn').textContent = t('retry');
    $('retryBtn').classList.toggle('hidden', kind !== 'offline');
  }

  function applyStaticCopy() {
    document.documentElement.lang = state.lang;
    document.title = t('title') + ' · Studio mean';
    $('loadingText').textContent = t('loading');
    $('doneTitle').textContent = t('doneTitle');
    $('doneText').textContent = t('doneText');
    renderError();
    setSubmitMsg('');
    $('pageTitle').textContent = t('title');
    $('pageLede').textContent = t('lede');
    $('refsLabel').textContent = t('refs');
    $('refsHint').textContent = t('refsHint');
    $('noteLabel').textContent = t('note');
    $('noteInput').placeholder = t('notePh');
    $('submitBtn').textContent = t('submit');
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.lang === state.lang);
    });
  }

  function boot(ctx) {
    state.ctx = ctx;
    state.lang = state.urlLang || ((['ko', 'en', 'de'].indexOf(ctx.lang) > -1) ? ctx.lang : 'ko');
    var group = ctx.itemGroup;
    state.questions = COMMON.head.concat(Q[group] || []).concat(COMMON.tail)
      .filter(function (q) { return typeof q.when !== 'function' || q.when(ctx); });   // 조건부 문항
    if (!ctx.supported || !state.questions.length) { applyStaticCopy(); showError('unsupported'); return; }
    if (ctx.answers && typeof ctx.answers === 'object') {
      state.answers = ctx.answers.choices || ctx.answers;
      if (ctx.answers.free && typeof ctx.answers.free === 'object') state.free = ctx.answers.free;
      if (ctx.answers.note) $('noteInput').value = ctx.answers.note;
      (ctx.answers.links || []).forEach(function (u, i) { if (i < 3) $('ref' + (i + 1)).value = u; });
    }
    /* 예약할 때 이미 고른 배경이 요청사항에 `[배경1:white]` 형태로 남아 있다 — 같은 걸 두 번 묻지
       않도록 미리 채워 둔다. 고객은 그대로 두거나 바꾸면 된다. */
    if (!(state.answers.background || []).length) {
      var picked = (String(ctx.memo || '').match(/\[배경[0-9]*:([a-z]+)\]/g) || [])
        .map(function (m) { return m.replace(/^.*:([a-z]+)\]$/, '$1'); });
      if (picked.length) state.answers.background = picked;
    }
    applyStaticCopy();
    renderContext();
    renderQuestions();
    renderFilm();
    $('loadingCard').classList.add('hidden');
    $('app').classList.remove('hidden');
    if (ctx.submittedAt) setBanner(t('edited'), 'info');
  }

  // 예약을 읽기 전에는 예약 언어를 모른다 — 주소의 lang, 없으면 브라우저 언어로 먼저 보여 준다
  function firstLang() {
    var known = ['ko', 'en', 'de'];
    var fromUrl = String(new URLSearchParams(location.search).get('lang') || '').toLowerCase();
    if (known.indexOf(fromUrl) > -1) { state.urlLang = fromUrl; return fromUrl; }
    var nav = String(navigator.language || '').slice(0, 2).toLowerCase();
    return known.indexOf(nav) > -1 ? nav : 'en';
  }

  function load() {
    state.id = String(new URLSearchParams(location.search).get('id') || '').trim();
    if (!state.id) { showError(); return; }
    state.errorKind = '';
    $('errorCard').classList.add('hidden');
    $('loadingCard').classList.remove('hidden');
    fetch(API_BASE + '?api=prep-get&id=' + encodeURIComponent(state.id) + '&_ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var res; try { res = JSON.parse(txt); } catch (e) { res = null; }
        if (!res) { showError('offline'); return; }          // JSON 이 아니면 서버가 바쁜 것이지 링크 문제가 아니다
        if (!res.ok) {
          var code = (res.error && res.error.code) || '';
          showError(code === 'CANCELLED' ? 'cancelled' : (code === 'NOT_FOUND' || code === 'INVALID_ARGUMENT') ? 'link' : 'offline');
          return;
        }
        boot(res.data || res);
      })
      .catch(function () { showError('offline'); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.lang = state.urlLang = b.dataset.lang;
        applyStaticCopy();
        if (state.ctx) { renderContext(); renderQuestions(); renderFilm(); }
      });
    });
    $('submitBtn').addEventListener('click', submit);
    $('retryBtn').addEventListener('click', load);
    state.lang = firstLang();
    applyStaticCopy();
    load();
  });
})();
