/* 촬영 준비 설문의 문항(한·영·독)과 요약 한 줄. 문항은 여기에만 둔다 — 서버는 답과 요약을 받아 저장만 한다.
   손님은 '강한 대비, 딥톤' 같은 사진 용어보다 '따뜻한, 잔잔한' 같은 말로 훨씬 정확히 답한다(사장님 2026-08-26) → 느낌 말 16개 가운데 3개까지가 꼭 답할 질문이고,
   need 가 없는 문항은 모두 건너뛸 수 있다.
   문항 = { id, s: 요약에 쓸 짧은 이름, need, one: 하나만, max, when(ctx), t: 질문, hint, free: 직접 적는 칸(open: true = 늘 열림, 보기 이름 = 그 보기를 고르면 열림), c: 보기 }
   보기 = [저장 이름, 한국어, 영어, 독일어, 배경지 색]. ' — ' 뒤는 작은 글씨 설명이고 요약에는 앞부분만 들어간다.
   ⚠️ 저장 이름(첫 칸)을 바꾸면 이미 보낸 답이 다시 열 때 사라진다. */
const NONE = ['none', '해당 없음', 'Doesn’t apply', 'Trifft nicht zu'];
const NOTHING = ['none', '없습니다', 'Nothing in particular', 'Nichts Bestimmtes'];
const ALONE = ['none', 'nospecial'];   // 다른 보기와 함께 고를 수 없는 것

const occasion = { id: 'occasion', s: '계기', t: { ko: '이번 촬영의 계기가 있나요?', en: 'What’s the occasion?', de: 'Was ist der Anlass?' },
  free: { ko: '어떤 이야기인지 한 줄만 적어 주셔도 됩니다.', en: 'One sentence about the story is enough.', de: 'Ein Satz dazu genügt.' },
  c: [
    ['anniversary', '기념일 — 생일, 결혼기념일, 백일, 돌', 'An anniversary — birthday, wedding anniversary, 100 days', 'Ein besonderer Tag — Geburtstag, Hochzeitstag, 100. Tag'],
    ['milestone', '새로운 시작 — 졸업, 이직, 이사', 'A new chapter — graduation, new job, moving', 'Ein neuer Abschnitt — Abschluss, neuer Job, Umzug'],
    ['record', '지금 모습을 남기고 싶어서', 'To remember how we are right now', 'Wir möchten festhalten, wie wir jetzt sind'],
    ['need', '필요해서 — 서류, 지원, 업무', 'I need photos — application, documents, work', 'Ich brauche Bilder — Bewerbung, Unterlagen, Beruf'],
    ['gift', '선물하려고', 'As a gift', 'Als Geschenk'],
    ['family', '가족이 모두 모여서', 'The whole family is together', 'Die ganze Familie ist zusammen'],
    ['nospecial', '특별한 계기는 없습니다', 'No special occasion', 'Kein besonderer Anlass']
  ] };
const printplan = { id: 'printplan', s: '인화', t: { ko: '인화하거나 액자로 만드실 계획이 있나요?', en: 'Are you planning prints or a frame?', de: 'Möchten Sie Abzüge oder einen Rahmen?' },
  hint: { ko: '미리 알려 주시면 그 비율에 맞춰 여백을 두고 찍습니다.', en: 'If we know in advance, we can leave the right amount of space around you.', de: 'Wenn wir es vorher wissen, lassen wir beim Fotografieren den passenden Rand.' },
  free: { ko: '원하시는 크기가 있으면 적어 주세요.', en: 'If you have a size in mind, write it here.', de: 'Wenn Sie schon eine Größe im Kopf haben, schreiben Sie sie dazu.' },
  c: [
    ['none', '아직 없습니다', 'Not yet', 'Noch nicht'],
    ['smallprint', '작은 인화 몇 장', 'A few small prints', 'Ein paar kleine Abzüge'],
    ['frameV', '세로 액자', 'A vertical frame', 'Rahmen im Hochformat'],
    ['frameH', '가로 액자', 'A horizontal frame', 'Rahmen im Querformat'],
    ['album', '앨범이나 포토북', 'An album or photo book', 'Album oder Fotobuch'],
    ['ask', '추천해 주세요', 'Please recommend something', 'Bitte beraten Sie uns']
  ] };
const deadline = { id: 'deadline', s: '기한', one: true, t: { ko: '사진이 언제까지 필요하신가요?', en: 'When do you need your photos?', de: 'Bis wann brauchen Sie die Bilder?' },
  free: { open: 'fixed', ko: '필요한 날짜를 적어 주세요.', en: 'Which date?', de: 'Bis zu welchem Datum?' },
  c: [
    ['relaxed', '급하지 않습니다', 'No rush', 'Es eilt nicht'],
    ['month', '한 달 안에', 'Within a month', 'Innerhalb eines Monats'],
    ['twoweeks', '2주 안에 — 급행 요금이 추가될 수 있습니다', 'Within two weeks — may need express delivery at an extra charge', 'Innerhalb von zwei Wochen — eventuell mit Express-Zuschlag'],
    ['fixed', '정해진 날짜가 있습니다', 'By a specific date', 'Bis zu einem festen Datum']
  ] };
const own = { ko: '여기 없는 말이면 직접 적어 주세요.', en: 'If none of these fit, use your own words.', de: 'Wenn nichts davon passt, beschreiben Sie es mit eigenen Worten.' };
const feel = (t, c) => ({ id: 'feel', s: '느낌', need: true, max: 3, t, free: own, c });
const FEEL_T = { ko: '어떤 느낌의 사진이면 좋을까요?', en: 'What should your photos feel like?', de: 'Wie sollen sich Ihre Bilder anfühlen?' };
const STYLE_T = { ko: '마음에 둔 스타일이 있나요?', en: 'Do you have a style in mind?', de: 'Haben Sie schon einen Stil im Kopf?' };
const style = (c) => ({ id: 'mood', s: '스타일', one: true, t: STYLE_T, c });

/* 색은 예약 화면의 배경지 색과 같다(booking.js BG_META) */
const background = { id: 'background', s: '배경', need: true, t: { ko: '배경색을 골라 주세요.', en: 'Choose your background color.', de: 'Welche Hintergrundfarbe hätten Sie gern?' },
  hint: { ko: '구성에 포함된 수보다 많이 고르시면 한 가지에 €20이 추가됩니다.', en: 'If you choose more than your package includes, each extra background is €20.', de: 'Mehr Hintergründe, als Ihr Paket enthält, kosten je 20 €.' },
  c: [
    ['white', '화이트 — 밝고 깨끗한', 'White — bright and clean', 'Weiß — hell und klar', '#f6f4ef'],
    ['grey', '그레이 — 차분한', 'Gray — calm', 'Grau — ruhig', '#d9d9d6'],
    ['black', '블랙 — 묵직한', 'Black — bold', 'Schwarz — kraftvoll', '#2d2a26'],
    ['beige', '베이지 — 따뜻한', 'Beige — warm', 'Beige — warm', '#d9c3a3'],
    ['sky', '하늘색 — 산뜻한', 'Sky blue — fresh', 'Himmelblau — frisch', '#c9dff2'],
    ['pink', '핑크 — 화사한', 'Pink — soft', 'Rosa — zart', '#efc9d1']
  ] };
const colorTone = { id: 'colorTone', s: '색감', one: true, t: { ko: '어떤 색감이 좋으신가요?', en: 'Which colors do you like?', de: 'Welche Farben gefallen Ihnen?' },
  c: [
    ['warm', '따뜻하게 — 포근한 색', 'Warm — cozy and golden', 'Warm — golden und behaglich'],
    ['neutral', '실제와 가깝게', 'True to life', 'Naturgetreu'],
    ['muted', '차분하게 — 색을 조금 뺀 느낌', 'Muted — calm, softer colors', 'Gedämpft — ruhige, zurückhaltende Farben'],
    ['cool', '맑고 시원하게', 'Cool and clear', 'Kühl und klar'],
    ['bw', '흑백도 함께', 'Some in black and white', 'Auch in Schwarz-Weiß']
  ] };
const posed = { id: 'posed', s: '포즈', one: true, t: { ko: '포즈를 얼마나 안내해 드릴까요?', en: 'How much direction would you like?', de: 'Wie viel Anleitung wünschen Sie sich?' },
  c: [
    ['posed', '자세하게 안내해 주세요', 'Please guide us through the poses', 'Bitte leiten Sie uns an'],
    ['balanced', '반반이면 좋겠습니다', 'A bit of both', 'Von beidem etwas'],
    ['candid', '자연스럽게 지켜봐 주세요', 'Just observe us', 'Bitte einfach begleiten']
  ] };
const concerns = { id: 'concerns', s: '신경 쓰이는 점', t: { ko: '신경 쓰이는 점이 있나요?', en: 'Is there anything on your mind?', de: 'Gibt es etwas, worauf wir achten sollen?' },
  free: { ko: '어떤 점인지 적어 주시면 그 점에 맞춰 찍습니다.', en: 'Tell us more and we’ll work around it.', de: 'Schreiben Sie uns kurz, was genau. Dann achten wir darauf.' },
  c: [
    ['angle', '피하고 싶은 각도가 있습니다', 'There’s an angle I’d like to avoid', 'Einen Winkel möchte ich vermeiden'],
    ['camerashy', '카메라가 어색합니다', 'One of us is camera-shy', 'Jemand von uns ist kamerascheu'],
    ['height', '키 차이가 신경 쓰입니다', 'Our height difference', 'Unser Größenunterschied'],
    ['guests', '꼭 챙겨야 할 하객이 있습니다', 'There are guests you mustn’t miss', 'Bestimmte Gäste dürfen nicht fehlen'],
    NOTHING
  ] };
/* 아이를 부를 이름 — 가족·아이 촬영과, 세 분 이상 오시는 야외 촬영(아이가 함께 오는 일이 많다)에 */
const kidname = { id: 'kidname', s: '아이 이름', when: (x) => x.itemGroup === 'stud' || ['kids', 'baby'].includes(x.ageGroup) || (x.itemGroup === 'snap' && parseInt(x.people, 10) > 2),
  t: { ko: '아이를 뭐라고 부르면 될까요?', en: 'What should we call your child?', de: 'Wie sollen wir Ihr Kind ansprechen?' },
  free: { open: true, ko: '집에서 부르는 이름이나 애칭을 적어 주세요. 그 이름으로 부르면 아이가 훨씬 잘 돌아봅니다.', en: 'Write the name or nickname you use at home. Children respond to it much faster.', de: 'Schreiben Sie den Namen oder Kosenamen von zu Hause auf. Darauf reagieren Kinder viel schneller.' },
  c: [] };
const pet = { id: 'pet', s: '반려동물', when: (x) => (x.optionKeys || []).includes('dog'),
  t: { ko: '반려동물에 대해 알려 주세요.', en: 'Tell us about your pet.', de: 'Erzählen Sie uns von Ihrem Tier.' },
  free: { open: true, ko: '이름과 성격을 적어 주세요. 대체로 먼저 찍고 쉬게 합니다.', en: 'Name and temperament. Pets usually go first, then they can rest.', de: 'Name und Charakter. Meistens fotografieren wir Tiere zuerst, danach haben sie Pause.' },
  c: [
    ['calm', '낯선 곳에서도 차분합니다', 'Calm in new places', 'Ruhig an fremden Orten'],
    ['excited', '쉽게 들뜹니다', 'Gets excited easily', 'Schnell aufgeregt'],
    ['shy', '낯을 가립니다', 'Shy with strangers', 'Scheu bei Fremden'],
    ['treats', '간식에 잘 반응합니다', 'Loves treats', 'Reagiert gut auf Leckerlis']
  ] };
const atHome = (x) => /\[홈스냅\]/.test(x.memo || '');

export const Q = {
  prof: [
    feel({ ko: '사진에서 어떤 사람으로 보이면 좋을까요?', en: 'How would you like to come across?', de: 'Wie möchten Sie wirken?' }, [
      ['trust', '신뢰감 있는', 'trustworthy', 'vertrauenswürdig'], ['professional', '전문적인', 'professional', 'professionell'],
      ['approachable', '다가가기 쉬운', 'approachable', 'nahbar'], ['warm', '따뜻한', 'warm', 'warmherzig'],
      ['calm', '차분한', 'calm', 'ruhig'], ['confident', '자신감 있는', 'confident', 'selbstbewusst'],
      ['friendly', '친근한', 'friendly', 'sympathisch'], ['neat', '단정한', 'polished', 'gepflegt'],
      ['refined', '세련된', 'elegant', 'stilvoll'], ['intellectual', '지적인', 'intelligent', 'klug'],
      ['relaxed', '편안한', 'relaxed', 'entspannt'], ['energetic', '활기찬', 'energetic', 'dynamisch'],
      ['gentle', '부드러운', 'gentle', 'sanft'], ['capable', '유능한', 'capable', 'kompetent'],
      ['distinctive', '개성 있는', 'distinctive', 'unverwechselbar'], ['fresh', '젊고 산뜻한', 'fresh and youthful', 'jung und frisch']
    ]),
    background,
    { id: 'usage', s: '용도', t: { ko: '사진을 어디에 쓰시나요?', en: 'Where will you use the photos?', de: 'Wofür brauchen Sie die Bilder?' }, c: [
      ['linkedin', '이력서와 지원서', 'Job applications', 'Bewerbung und Lebenslauf'],
      ['company', '회사 소개와 홈페이지', 'Company website', 'Firmenwebsite'],
      ['sns', 'SNS 프로필', 'Social media', 'Social Media'],
      ['acting', '배우나 모델 포트폴리오', 'Acting or modeling portfolio', 'Schauspiel- oder Modelmappe'],
      ['academic', '학교나 연구소 프로필', 'Academic profile', 'Universität und Forschung'],
      ['personal', '개인 기념', 'For myself', 'Für mich persönlich'],
      ['other', '그 밖의 용도', 'Something else', 'Etwas anderes']
    ] },
    style([
      ['classic', '클래식 — 정장, 정면, 단정한 조명', 'Classic — suit, facing the camera, even light', 'Klassisch — Anzug, frontal, klares Licht'],
      ['bizcasual', '비즈니스 캐주얼 — 셔츠나 니트, 밝은 조명, 가벼운 미소', 'Business casual — shirt or knitwear, bright light, a slight smile', 'Business Casual — Hemd oder Strick, helles Licht, leichtes Lächeln'],
      ['natural', '내추럴 — 창가 같은 빛, 부드러운 그림자', 'Natural — like window light, soft shadows', 'Natürlich — wie Fensterlicht, weiche Schatten'],
      ['modern', '모던 — 차분한 색, 깔끔한 윤곽', 'Modern — muted colors, clean lines', 'Modern — gedeckte Farben, klare Linien'],
      ['creative', '크리에이티브 — 강한 명암, 과감한 구도', 'Creative — strong contrast, bold framing', 'Kreativ — starker Kontrast, mutiger Bildaufbau'],
      ['warm', '따뜻하고 친근하게 — 따뜻한 색, 눈웃음', 'Warm and friendly — warm tones, smiling eyes', 'Warm und freundlich — warme Töne, lachende Augen'],
      ['minimal', '미니멀 — 넓은 여백, 단순한 구도', 'Minimal — lots of space, simple framing', 'Minimalistisch — viel Raum, schlichter Bildaufbau']
    ]),
    { id: 'expression', s: '표정', one: true, t: { ko: '어떤 표정이 좋을까요?', en: 'Which expression do you prefer?', de: 'Welcher Gesichtsausdruck gefällt Ihnen?' }, c: [
      ['smile', '치아가 보이는 미소', 'A smile showing teeth', 'Lächeln mit Zähnen'],
      ['soft', '입을 다문 옅은 미소', 'A soft smile, lips closed', 'Leichtes Lächeln, Mund geschlossen'],
      ['neutral', '웃지 않는 차분한 표정', 'Calm, no smile', 'Ruhig, ohne Lächeln'],
      ['mixed', '여러 가지로 찍어 보고 싶습니다', 'A mix of expressions', 'Am liebsten verschiedene']
    ] },
    { id: 'framing', s: '범위', t: { ko: '어디까지 나오면 좋을까요?', en: 'How much of you should be in the photo?', de: 'Wie viel soll von Ihnen zu sehen sein?' }, c: [
      ['headshot', '얼굴과 어깨', 'Head and shoulders', 'Kopf und Schultern'],
      ['upper', '상반신', 'Upper body', 'Oberkörper'],
      ['hands', '손까지 보이는 반신', 'Half body with hands', 'Halbfigur mit Händen'],
      ['full', '전신', 'Full body', 'Ganzer Körper'],
      ['mixed', '여러 가지로', 'A mix', 'Verschiedenes']
    ] },
    { id: 'retouch', s: '보정', t: { ko: '보정할 때 지켜 드릴 것이 있나요?', en: 'What should we keep as it is when retouching?', de: 'Was sollen wir bei der Bearbeitung beachten?' }, c: [
      ['skin', '피부결은 자연스럽게', 'Natural skin texture', 'Hautstruktur natürlich lassen'],
      ['keepmarks', '점과 흉터는 그대로', 'Moles and scars', 'Muttermale und Narben lassen'],
      ['glasses', '안경을 씁니다', 'I wear glasses', 'Ich trage eine Brille'],
      NOTHING
    ] },
    kidname
  ],

  stud: [
    feel(FEEL_T, [
      ['warm', '따뜻한', 'warm', 'warm'], ['cosy', '포근한', 'cozy', 'geborgen'], ['bright', '밝은', 'bright', 'hell'], ['lovely', '사랑스러운', 'lovely', 'liebevoll'],
      ['natural', '자연스러운', 'natural', 'natürlich'], ['relaxed', '편안한', 'relaxed', 'entspannt'], ['lively', '활기찬', 'lively', 'lebendig'], ['playful', '장난스러운', 'playful', 'verspielt'],
      ['gentle', '잔잔한', 'gentle', 'sanft'], ['calm', '차분한', 'calm', 'ruhig'], ['affectionate', '다정한', 'affectionate', 'innig'], ['crisp', '산뜻한', 'fresh', 'frisch'],
      ['classic', '클래식한', 'classic', 'klassisch'], ['understated', '담백한', 'simple', 'schlicht'], ['charming', '아기자기한', 'charming', 'charmant'], ['touching', '뭉클한', 'touching', 'berührend']
    ]),
    background,
    { id: 'combos', s: '조합', t: { ko: '꼭 남기고 싶은 조합이 있나요?', en: 'Who should be photographed together?', de: 'Wer soll zusammen auf ein Bild?' }, c: [
      ['childSolo', '아이 혼자', 'The child alone', 'Das Kind allein'],
      ['whole', '가족 모두', 'The whole family', 'Die ganze Familie'],
      ['parentsChild', '부모와 아이', 'Parents with the child', 'Eltern mit Kind'],
      ['siblings', '형제자매', 'Siblings', 'Geschwister'],
      ['grandparents', '조부모와 함께', 'With grandparents', 'Mit den Großeltern'],
      ['couple', '부부만', 'Just the couple', 'Nur das Paar'],
      ['detail', '손과 발 같은 작은 부분', 'Details like hands and feet', 'Details wie Hände und Füße']
    ] },
    style([
      ['bright', '밝고 화사하게 — 그림자가 옅은 빛', 'Bright and airy — very soft shadows', 'Hell und luftig — kaum Schatten'],
      ['warm', '따뜻하게 — 베이지와 크림색', 'Warm — beige and cream', 'Warm — Beige und Creme'],
      ['calm', '차분하게 — 짙은 색, 부드러운 음영', 'Calm — deeper colors, soft shading', 'Ruhig — dunklere Farben, weiche Schatten'],
      ['minimal', '단순하게 — 빈 배경, 사람이 중심', 'Simple — plain background, all about you', 'Schlicht — leerer Hintergrund, nur Sie'],
      ['daylight', '창가에서 찍은 듯이 — 한쪽에서 드는 부드러운 빛', 'Like daylight — soft light from one side', 'Wie am Fenster — weiches Licht von der Seite'],
      ['classic', '클래식하게 — 정돈된 자세, 안정적인 구도', 'Classic — composed poses, steady framing', 'Klassisch — ruhige Posen, klarer Bildaufbau'],
      ['lively', '활기차게 — 움직임과 웃음', 'Lively — movement and laughter', 'Lebendig — Bewegung und Lachen']
    ]),
    { id: 'kids', s: '아이', t: { ko: '아이가 함께 오면 알려 주세요.', en: 'If children are coming, tell us about them.', de: 'Kommen Kinder mit? Was sollten wir wissen?' }, c: [
      ['nap', '낮잠 시간은 피했습니다', 'We planned around nap time', 'Der Termin liegt nicht in der Schlafenszeit'],
      ['snack', '간식을 가져갑니다', 'We’re bringing snacks', 'Wir bringen Snacks mit'],
      ['shy', '낯을 가립니다', 'Shy with new people', 'Fremdelt ein wenig'],
      ['active', '가만히 있기 어려워합니다', 'Finds it hard to sit still', 'Sitzt ungern still'],
      NONE
    ] },
    kidname,
    pet,
    { id: 'props', s: '소품', t: { ko: '백일이나 돌 촬영이면 골라 주세요.', en: 'Is this a 100-day or first birthday session?', de: 'Feiern Sie den 100. Tag oder 1. Geburtstag?' }, c: [
      ['studioHanbok', '스튜디오 한복을 입습니다', 'We’ll use the studio’s hanbok', 'Wir nutzen den Hanbok aus dem Studio'],
      ['ownHanbok', '한복을 가져갑니다', 'We’re bringing our own hanbok', 'Wir bringen einen eigenen Hanbok mit'],
      ['cake', '케이크를 가져갑니다', 'We’re bringing a cake', 'Wir bringen eine Torte mit'],
      ['balloon', '풍선이나 가랜드를 가져갑니다', 'We’re bringing balloons or a garland', 'Wir bringen Ballons oder eine Girlande mit'],
      ['ask', '상담하고 싶습니다', 'We’d like to talk it over', 'Wir möchten das besprechen'],
      NONE
    ] },
    { id: 'access', s: '도착', t: { ko: '오시는 길에 알아 둘 것이 있나요?', en: 'Anything we should know about your arrival?', de: 'Gibt es etwas zu Ihrer Ankunft?' }, c: [
      ['firstvisit', '처음 오는 길입니다', 'It’s our first visit', 'Wir kommen zum ersten Mal'],
      ['stroller', '유모차를 가져갑니다', 'We’re bringing a stroller', 'Wir bringen einen Kinderwagen mit'],
      ['stairs', '계단을 오르기 어려운 분이 있습니다', 'Stairs are difficult for one of us', 'Treppen fallen jemandem schwer'],
      ['split', '따로 도착합니다', 'We’re arriving separately', 'Wir kommen getrennt an'],
      NONE
    ] }
  ],

  wed: [
    feel({ ko: '어떤 느낌으로 남으면 좋을까요?', en: 'What should your photos feel like?', de: 'Welche Stimmung sollen Ihre Bilder haben?' }, [
      ['romantic', '로맨틱한', 'romantic', 'romantisch'], ['anticipation', '설레는', 'full of anticipation', 'voller Vorfreude'], ['elegant', '우아한', 'elegant', 'elegant'], ['radiant', '화사한', 'radiant', 'strahlend'],
      ['lyrical', '서정적인', 'poetic', 'poetisch'], ['gentle', '잔잔한', 'gentle', 'sanft'], ['understated', '담백한', 'understated', 'schlicht'], ['dramatic', '드라마틱한', 'dramatic', 'dramatisch'],
      ['classic', '클래식한', 'classic', 'klassisch'], ['modern', '모던한', 'modern', 'modern'], ['natural', '자연스러운', 'natural', 'natürlich'], ['warm', '따뜻한', 'warm', 'warm'],
      ['crisp', '청량한', 'fresh', 'frisch'], ['dreamy', '몽환적인', 'dreamy', 'verträumt'], ['touching', '뭉클한', 'touching', 'berührend'], ['joyful', '유쾌한', 'joyful', 'fröhlich']
    ]),
    { id: 'moments', s: '순간', t: { ko: '꼭 담을 순간이 있나요?', en: 'Which moments must we not miss?', de: 'Welche Momente dürfen nicht fehlen?' }, c: [
      ['details', '드레스와 부케', 'The dress and bouquet', 'Kleid und Brautstrauß'],
      ['prep', '준비하는 모습', 'Getting ready', 'Die Vorbereitung'],
      ['entrance', '입장', 'The entrance', 'Der Einzug'],
      ['vows', '서약과 반지', 'The vows and rings', 'Trauversprechen und Ringe'],
      ['familyList', '가족사진 목록이 있습니다', 'We have a list of family photos', 'Wir haben eine Liste für Familienfotos'],
      ['reception', '피로연', 'The reception', 'Die Feier'],
      ['group', '단체사진', 'A group photo', 'Gruppenfoto'],
      ['night', '해 질 무렵과 밤', 'Sunset and night', 'Sonnenuntergang und Nacht']
    ] },
    posed,
    { id: 'usage', s: '용도', t: { ko: '사진을 어디에 쓰시나요?', en: 'Where will you use the photos?', de: 'Wofür möchten Sie die Bilder verwenden?' }, c: [
      ['invitation', '청첩장', 'Invitations', 'Einladungen'],
      ['album', '웨딩 앨범', 'Wedding album', 'Hochzeitsalbum'],
      ['sns', 'SNS', 'Social media', 'Social Media'],
      ['screen', '식장 화면', 'On a screen at the celebration', 'Auf der Leinwand bei der Feier'],
      ['parents', '부모님께 드릴 액자', 'Framed for our parents', 'Gerahmt für die Eltern'],
      ['thanks', '감사 카드와 답례품', 'Thank-you cards', 'Danksagungskarten']
    ] },
    style([
      ['romantic', '클래식 로맨틱 — 부드러운 빛, 정돈된 포즈', 'Classic romantic — soft light, composed poses', 'Klassisch romantisch — weiches Licht, ruhige Posen'],
      ['film', '필름 느낌 — 거친 입자, 따뜻하고 바랜 색', 'Film look — grain, warm and faded colors', 'Wie auf Film — Korn, warme, leicht verblasste Farben'],
      ['cinematic', '영화처럼 — 강한 대비, 짙은 색, 넓은 화면', 'Cinematic — strong contrast, deep colors, wide views', 'Wie im Kino — starker Kontrast, tiefe Farben, weite Bilder'],
      ['candid', '밝고 자연스럽게 — 저절로 나온 표정', 'Bright and candid — unposed moments', 'Hell und ungestellt — echte Momente'],
      ['documentary', '기록처럼 — 안내를 줄이고 흐름을 따라', 'Documentary — little direction, just following along', 'Dokumentarisch — wenig Anleitung, immer nah dabei'],
      ['editorial', '화보처럼 — 과감한 구도', 'Editorial — bold, magazine-style framing', 'Wie im Magazin — mutiger Bildaufbau'],
      ['serene', '잔잔하게 — 은은한 빛, 차분한 색', 'Serene — gentle light, calm colors', 'Still — sanftes Licht, ruhige Farben'],
      ['vintage', '빈티지 — 낮은 채도, 노란 기운', 'Vintage — faded colors with a yellow tint', 'Vintage — blasse Farben mit warmem Gelbton']
    ]),
    colorTone,
    concerns
  ]
};
/* 야외·홈스냅. 함께 쓰는 문항은 웨딩과 같은 것이고, 하객 보기만 뺀다 */
Q.snap = [
  feel(FEEL_T, [
    ['natural', '자연스러운', 'natural', 'natürlich'], ['warm', '따뜻한', 'warm', 'warm'], ['romantic', '로맨틱한', 'romantic', 'romantisch'], ['crisp', '청량한', 'fresh', 'frisch'],
    ['lively', '활기찬', 'lively', 'lebendig'], ['gentle', '잔잔한', 'gentle', 'sanft'], ['anticipation', '설레는', 'full of anticipation', 'voller Vorfreude'], ['relaxed', '편안한', 'relaxed', 'entspannt'],
    ['affectionate', '다정한', 'affectionate', 'innig'], ['lyrical', '서정적인', 'poetic', 'poetisch'], ['carefree', '자유로운', 'carefree', 'unbeschwert'], ['playful', '장난스러운', 'playful', 'verspielt'],
    ['elegant', '우아한', 'elegant', 'elegant'], ['understated', '담백한', 'simple', 'schlicht'], ['travel', '여행 온 듯한', 'like a vacation', 'wie im Urlaub'], ['touching', '뭉클한', 'touching', 'berührend']
  ]),
  { id: 'scenes', s: '장면', when: (x) => !atHome(x), t: { ko: '꼭 담고 싶은 장면이 있나요?', en: 'Which scenes matter most to you?', de: 'Welche Motive sind Ihnen wichtig?' },
    free: { open: true, ko: '가 보고 싶은 곳이 있으면 이름을 적어 주세요. 시간 안에 갈 수 있으면 걷는 길에 넣습니다.', en: 'If there’s a place you’d love, write its name. We’ll add it to the route if time allows.', de: 'Wünschen Sie sich einen bestimmten Ort? Wenn die Zeit reicht, nehmen wir ihn in die Route auf.' },
    c: [
      ['view', '도시 풍경이 크게 보이는 사진', 'A wide view of the city', 'Weiter Blick auf die Stadt'],
      ['oldtown', '구시가지 골목과 광장', 'Old town streets and squares', 'Gassen und Plätze der Altstadt'],
      ['river', '강가와 다리', 'The river and bridges', 'Am Fluss und auf der Brücke'],
      ['green', '나무와 공원', 'Trees and parks', 'Bäume und Parks'],
      ['walk', '걷는 모습', 'Walking', 'Im Gehen'],
      ['close', '얼굴이 가까이 나온 사진', 'Close-up portraits', 'Porträts aus der Nähe'],
      ['whole', '모두 함께 나온 사진', 'Everyone together', 'Alle zusammen']
    ] },
  { id: 'homeScenes', s: '장면', when: atHome, t: { ko: '집에서 꼭 담고 싶은 장면이 있나요?', en: 'Which moments at home matter most to you?', de: 'Welche Momente zu Hause sind Ihnen wichtig?' },
    free: { ko: '좋아하는 자리나 물건이 있으면 적어 주세요.', en: 'Tell us about a favorite spot or object.', de: 'Gibt es einen Lieblingsplatz oder einen Gegenstand, der dabei sein soll?' },
    c: [
      ['play', '평소처럼 노는 모습', 'Playing as usual', 'Beim Spielen wie immer'],
      ['cook', '함께 요리하거나 먹는 모습', 'Cooking or eating together', 'Beim Kochen oder Essen'],
      ['rest', '소파나 침대에서 쉬는 모습', 'Resting on the sofa or bed', 'Auf dem Sofa oder im Bett'],
      ['room', '아이 방', 'The children’s room', 'Im Kinderzimmer'],
      ['whole', '모두 함께 나온 사진', 'Everyone together', 'Alle zusammen'],
      ['detail', '손과 발, 장난감 같은 작은 것들', 'Small things like hands, feet and toys', 'Kleine Dinge wie Hände, Füße und Spielzeug']
    ] },
  posed, kidname, pet,
  style(Q.wed.find((q) => q.id === 'mood').c), colorTone,
  { ...concerns, c: concerns.c.filter((o) => o[0] !== 'guests') }
];

/* 이 예약에 물을 문항: 꼭 답할 것이 먼저, 그다음 촬영 계기 → 상품별 → 인화·기한 */
export function questionsFor(ctx) {
  const own = Q[ctx.itemGroup];
  if (!own) return [];
  const all = [...own.filter((q) => q.need), occasion, ...own.filter((q) => !q.need), printplan, deadline];
  return all.filter((q) => !q.when || q.when(ctx));
}

/* 보기 하나를 눌렀을 때의 새 답. 세 개가 찼으면 가장 먼저 고른 것을 밀어낸다 — 단추가 죽으면 고장으로 읽힌다 */
export function picked(q, now, key) {
  if (now.includes(key)) return now.filter((k) => k !== key);
  if (q.one || ALONE.includes(key)) return [key];
  const next = [...now.filter((k) => !ALONE.includes(k)), key];
  return q.max ? next.slice(-q.max) : next;
}

/* 사장님이 캘린더·ERP·아침 메일에서 읽는 한 줄(늘 한국어). 서버가 900자에서 자르므로 손님이 직접 쓴 메모를 맨 앞에 둔다 */
export function summaryOf(questions, answers, free, note) {
  const one = (s, n) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, n), memo = one(note, 200);
  return [memo && `메모 ${memo}`, ...questions.map((q) => {
    const names = q.c.filter((c) => (answers[q.id] || []).includes(c[0])).map((c) => c[1].split(' — ')[0]).join('·'), text = one(free[q.id], 80);
    return names || text ? `${q.s} ${names}${text ? (names ? `(${text})` : text) : ''}` : '';
  })].filter(Boolean).join(' / ');
}
