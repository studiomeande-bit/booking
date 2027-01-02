/* 흰 벽 — 예약 화면의 그림과 움직임(사장님 2026-12-30 "디자인 및 그래픽이 너무 밋밋해보여").
   머리글 아래쪽이 레일이고 사진이 거기 걸린다. 고른 구성의 보정본 장수만큼 사진이 걸리고, 고른 것에는 파란 연필이 동그라미를 친다.
   예약 규칙·가격은 여기 없다: booking.js 가 무엇이 골라졌는지 넘겨 주면 그대로 그리기만 한다.
   사진은 홈페이지 갤러리에 이미 공개된 것만(photos/). 이름: <id>-<가로픽셀>.webp */
import { escapeHtml as esc } from '../shared/utils.js';

const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const narrow = window.matchMedia('(max-width: 899px)');

const list = (s) => s.split(' ');
const PHOTOS = {
  prof: list('250108_35304f_01 261014_b2f07f_01 240827_014a80_01 250108_35304f_02'),
  baby: list('260625_8e2d87_04 260714_7c1861_02 260711_eca744_03 260711_eca744_02 260724_1a5419_01 260714_7c1861_01 260625_8e2d87_03 260711_eca744_04'),
  stud: list('240316_2fec6b_02 260905_da32cf_02 260724_1a5419_02 250130_7d5d56_01 261127_b1efaa_04 240827_c6263a_01 250607_d9bd88_01'),
  sib: list('250830_804229_01 250830_804229_02 250830_804229_03 250830_804229_04'),
  snap: list('260706_6d7a3d_04 260815_5141d3_03 000000_5884aa_01 260617_f3f0d0_04 260706_6d7a3d_03 202408_ef916e_01 260815_5141d3_01 260706_6d7a3d_01 000000_db4d80_02 202408_62eca3_01 260617_f3f0d0_01 260815_5141d3_02 000000_4d28f4_02 260706_6d7a3d_02 000000_91549c_02 260617_f3f0d0_03 000000_5884aa_02 000000_91549c_01 260617_f3f0d0_02 000000_db4d80_01'),
  /* 하이델베르크에서 찍은 사진부터. 앞 여덟 장은 큰 파일(640·960)이 있는 것만(LARGE) — 260830_288406_03 은 작은 파일뿐이라 뒤에 둔다 */
  snap_hd: list('260830_288406_04 260830_288406_02 260830_288406_01 260706_6d7a3d_04 260815_5141d3_03 000000_5884aa_01 260617_f3f0d0_04 260706_6d7a3d_03 260830_288406_03 202408_ef916e_01 260815_5141d3_01 260706_6d7a3d_01 000000_db4d80_02 202408_62eca3_01 260617_f3f0d0_01 260815_5141d3_02 260706_6d7a3d_02 260617_f3f0d0_03 000000_5884aa_02 260617_f3f0d0_02'),
  wed: list('260923_45f98c_01 260830_288406_04 260923_45f98c_02 000000_c17800_01 260830_288406_02 260923_45f98c_04 000000_162586_01 260830_288406_01 260923_45f98c_03 260830_288406_03 000000_6cc04c_01 000000_4d28f4_02 000000_91549c_02 000000_91549c_01 000000_4d28f4_01 250425_b72092_01 250502_a22cee_01 250502_a22cee_02 d00 d01 d02 d03 d04 d05 d06 d07 d08 d09 d10 d11 d12 d13 d14 d15 d16 d17 d18 d19 d20 d21'),
  famevt: list('250502_a22cee_02 250502_a22cee_01 260923_45f98c_01 260711_eca744_02 250425_b72092_01 260830_288406_02 260714_7c1861_02 260625_8e2d87_03 260714_7c1861_04 260830_288406_01 260724_1a5419_02 240316_2fec6b_02 260711_eca744_04 000000_c17800_01 250130_7d5d56_01'),
  b2b: list('261014_b2f07f_01 250521_71ca44_01 261014_b2f07f_03')
};
const LARGE = new Set(Object.values(PHOTOS).flatMap((l) => l.slice(0, 8)));   // 이 사진들만 640·960 이 있다
const NO_960 = new Set(['260714_7c1861_01']);
const BY_BG = { white: '240316_2fec6b_02', grey: '261014_b2f07f_01', beige: '261127_b1efaa_04', pink: '260905_da32cf_02' };   // 그 배경지로 찍은 사진

/* ---------- 문구(ko·de·en) — Muse 와 검토한 말 ---------- */
const span = (a, b, f) => (a === b ? f(a) : null);
export const LOOK = {
  ko: {
    lead: '회원 가입 없이 예약하실 수 있습니다. 모든 가격에 부가세가 포함되어 있습니다.',
    names: { pass: '여권·비자 사진', cp: '컬러프로필', prof: '프로필 사진', baby: '백일·돌 사진', stud: '가족·커플 사진', sib: '키즈 형제·자매 사진', snap: '야외·홈스냅', wed: '프리웨딩', famevt: '암트 결혼식·가족 행사', b2b: '기업·단체' },
    stop: '사진 자동 전환 멈추기',
    who: { sib: '만 2~13세 아이 2~3명' },   // 타일 이름 바로 아래 — 누가 찍을 수 있는지(사장님 2026-12-31)
    facts: { pass: ['15분', '그 자리에서 드립니다'], cp: ['30분', '그 자리에서 드립니다'], b2b: ['사진과 영상', '1~2영업일 안에 견적'] },
    sub: {
      pass: '한국 여권, 독일 E-Passbild, 그 밖의 나라 비자 사진을 찍습니다.', cp: '이력서, 자격증, 학교 제출용 컬러 증명사진입니다. 찍은 날 바로 가져가시면 됩니다.',
      prof: '한 분을 찍는 프로필 사진입니다. 아이와 어르신도 예약하실 수 있습니다.',
      baby: '아기 혼자 찍습니다. 형제를 추가하실 수 있습니다.', babyNext: '아기 혼자, 또는 가족과 함께 찍습니다.',
      stud: '두 분 이상이 함께 찍습니다. 백일과 돌 가족사진은 상차림이 무료입니다.', studNext: '두 분 이상이 함께 찍습니다. 백일과 돌은 ‘백일·돌 사진’에서 예약해 주세요.',
      sib: '만 2세부터 만 13세까지, 아이들끼리만 찍습니다.', snap: '야외나 집에서 찍습니다. 커플, 가족, 백일과 돌 모두 예약하실 수 있습니다.',
      wed: '결혼 전에 찍는 커플 화보입니다. 결혼식 당일은 ‘암트 결혼식·가족 행사’에서 예약해 주세요.', famevt: '암트 결혼식, 피로연과 파티, 돌잔치를 찍습니다.'
    },
    kit: {
      cam: (t, people) => `촬영 ${t}${people ? `, ${people}인 기준` : ''}`, bg: (n) => `배경 ${n}가지`, fit: (n) => `의상 ${n}벌`, free: '배경과 의상 제한 없음', place: (n, max) => `장소 ${max ? '최대 ' : ''}${n}곳`,
      all: ['원본 사진 전체', '이메일로 다운로드 링크를 보내 드립니다.', '밝기와 색감을 맞춘 뒤 다운로드 링크로 보내 드립니다.'], ret: '보정할 사진은 직접 고르시면 됩니다.', next: (n) => `2027년에 촬영하시면 ${n}장입니다.`,
      film: ['영상 1편', '3분 하이라이트 영상입니다.'], size: (n, name) => `${name} ${n}장`
    },
    place: {
      h: '어디에서 찍을까요?', change: '장소 변경', incl: '출장비 포함', upTo: '1~2',
      name: { ffm: '프랑크푸르트와 근교', mz: '마인츠', hd: '하이델베르크', home: '집에서' },
      line: { ffm: '뢰머, 마인 강변, 공원처럼 원하시는 곳', mz: '대성당, 키르슈가르텐, 라인 강변', hd: '구시가지, 하이델베르크 성, 옛 다리, 철학자의 길', home: '댁으로 찾아가 찍습니다' },
      sub: { ffm: '원하시는 곳에서 찍습니다. 스튜디오에서 30km까지는 출장비가 없습니다.', home: '댁으로 찾아가 찍습니다. 스튜디오에서 30km까지는 출장비가 없습니다.', mz: '대성당에서 시작해 키르슈가르텐 골목을 지나 라인 강변까지 걸으며 찍습니다.', hd: '구시가지에서 시작해 하이델베르크 성과 옛 다리를 지나 철학자의 길까지 걸으며 찍습니다.' },
      days: { ffm: '어두워지기 전에 끝나는 시간만 보입니다. 여름에는 저녁 8시까지 찍습니다.', mz: '화요일부터 토요일까지 찍습니다. 어두워지기 전에 끝나는 시간만 보이고, 여름에는 저녁 8시까지 찍습니다. 다른 시간을 원하시면 문의해 주세요.', hd: '화요일부터 토요일까지 오전 9시에 시작합니다. 4월부터 9월까지는 평일 오후 4시 30분에도 시작할 수 있습니다. 다른 시간을 원하시면 문의해 주세요.' }, people: '두 분까지 같은 금액입니다. 세 분부터 한 분에 €30가 추가됩니다.',
      at: { mz: '마인츠 구시가지', hd: '하이델베르크 구시가지' },
      thumbs: { mz: '위의 작은 사진들은 다른 장소에서 찍은 예시입니다.', hd: '위의 작은 사진들에는 다른 장소에서 찍은 예시도 있습니다.' },
      know: { mz: ['약 1시간 동안 걸으며 찍습니다. 걷기 편한 신발을 따로 챙겨 오시면 좋습니다.', '날씨가 좋지 않으면 다른 날짜를 제안해 드립니다.'], hd: ['3시간 동안 약 3km를 걷습니다. 걷기 편한 신발을 따로 챙겨 오시면 좋습니다.', '날씨가 좋지 않으면 다른 날짜를 제안해 드립니다.'] },
      sample: { mz: '대성당에서 라인 강변까지 걷는 길', hd: '하이델베르크에서 찍은 사진', home: '다른 장소에서 찍은 예시 사진' },
      homeLabel: '촬영할 집 주소', homeEx: '예: Musterstraße 1, 61440 Oberursel', homeMiss: '촬영할 집 주소를 적어 주세요.'
    },
    format: {
      h: '사진과 영상', photo: '사진', only: ['사진 대신 영상', '배경음악을 넣은 1분 하이라이트와 원본 클립을 드립니다. 가격과 촬영 시간은 사진과 같습니다.'], both: ['사진과 영상 함께', '촬영이 30분 늘어납니다. 사진 구성에 1분 하이라이트 영상과 원본 클립을 더해 드립니다.'],
      way: '영상 방향', portrait: ['세로', '인스타그램용'], landscape: ['가로', 'TV, 컴퓨터용'], miss: '영상을 세로로 만들지 가로로 만들지 골라 주세요.'
    },
    film: {
      short: '영상 1편', kit: ['영상 1편', '배경음악을 넣은 1분 하이라이트입니다.'], clips: ['원본 클립', '찍은 영상을 모두 드립니다. 다운로드 링크를 이메일로 보내 드립니다.'],
      planH: '영상 받는 날', planFirst: '날짜와 시간을 고르시면 영상 받는 날짜를 바로 알려 드립니다.',
      bothH: '사진과 영상 받는 날', bothFirst: '날짜와 시간을 고르시면 사진과 영상 받는 날짜를 바로 알려 드립니다.', plan: ['영상', (d) => `${d}까지`, '하이라이트와 원본 클립의 다운로드 링크를 이메일로 보내 드립니다.'],
      pre: ['미리보기 3장', '촬영한 날 저녁까지', '저희가 고른 3장을 보정해 이메일로 보내 드립니다.'], reel: ['세로 릴스', '다운로드 링크를 이메일로 보내 드립니다.']
    },
    min: (m) => (m < 60 ? `${m}분` : m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`),
    mins: (a, b) => span(a, b, LOOK.ko.min) || (b < 60 || (a < 60 && b === 60) ? `${a}~${b}분` : a >= 60 && a % 60 === 0 && b % 60 === 0 ? `${a / 60}~${b / 60}시간` : `${LOOK.ko.min(a)}~${LOOK.ko.min(b)}`),
    ret: (a, b = a) => (a === b ? `보정본 ${a}장` : `보정본 ${a}~${b}장`),
    prints: (n) => `인화 ${n}장`,
    from: (p, more) => (more ? `€${p}부터` : `€${p}`), ask: '견적 문의',
    title: { 1: '어떤 촬영을 예약하시겠습니까?', 2: '구성을 골라 주세요', pass: '어느 나라에 제출하시나요?', famevt: '어떤 행사인가요?', b2b: '어떤 촬영이 필요하신가요?', 3: '날짜와 시간을 골라 주세요', 5: '예약자 정보를 입력해 주세요' },
    form: '예약 확정 메일과 사진 링크를 이메일로 보내 드립니다.',
    go: { 1: '계속', 2: '날짜 고르기', 3: '예약자 정보 입력' }, back: '이전 단계', change: '변경',
    sample: '예시 사진', incl: (n) => `이 구성에 포함된 보정본 ${n}장`, dep: (d) => `계약금 €${d}`, vat: '부가세 포함',
    passTag: '규격과 받으시는 것', cpTag: '포토카드 1장과 증명사진 4매',
    land: { KR: '한국, 흰 배경으로 찍어 인화 8장과 파일을 드립니다.', DE: '독일, QR 코드가 인쇄된 종이를 드립니다. 관청에서 이 코드로 사진을 불러옵니다.', US: '미국, 2 × 2인치 규격입니다. 인화와 파일을 드립니다.', any: '그 나라 규격에 맞춰 찍고, 인화와 파일을 드립니다.' },
    retH: '보정은 이렇게 진행합니다',
    retItems: [['피부', '잡티를 정리하고 피부 톤을 고르게 맞춥니다.'], ['머리카락', '삐져나온 잔머리를 정리합니다.'], ['옷', '옷매무새를 단정하게 정리합니다.'], ['밝기와 색감', '사진 전체의 밝기와 색감을 맞춥니다.']],
    wish: '보정 정도는 사진을 고르실 때 1부터 5까지 정하시면 됩니다. 원하시는 부분은 사진 위에 직접 표시하실 수 있고, 수정은 두 번까지 요청하실 수 있습니다.',
    notIn: '다른 사진의 얼굴로 바꾸기, 체형 바꾸기, 사람 지우기는 기본 보정에 포함되지 않습니다.',
    notOut: '체형 바꾸기, 사람 지우기, 하늘이나 배경 바꾸기, 옷 주름 지우기는 기본 보정에 포함되지 않습니다. 필요하시면 가능 여부와 비용을 따로 안내해 드립니다.',
    bgPhoto: '이 배경으로 찍은 사진',
    planH: '사진 받는 날', planFirst: '날짜와 시간을 고르시면 사진 받는 날짜를 바로 알려 드립니다.',
    shoot: '촬영', all: ['원본 전체', (d) => `${d}까지`, '이메일로 다운로드 링크를 보내 드립니다.'], pick: ['사진 고르기', '링크를 받은 뒤 3개월 안에', '보정할 사진과 보정 정도를 직접 고르시면 됩니다.'],
    fin: ['보정본', (a, b) => `${a} ~ ${b}`, '원본을 받은 날 바로 고르신 경우입니다.'], finBy: (d) => `${d}까지`,
    express: ['급행', '원본은 촬영 후 3일 안에, 보정본은 사진을 고르신 뒤 3일 안에 드립니다.'],
    passPlan: '사진은 촬영 후 그 자리에서 드립니다.', agreePlan: '원본과 보정본을 드리는 날짜는 예약 확인 후 함께 정합니다.',
    where: 'Holzweg-Passage 3, 61440 Oberursel, 2층', map: '지도 보기', meet: '만나는 장소는 촬영 전에 함께 정합니다.',
    rows: { kit: '구성', where: '장소', pay: '결제', cancel: '취소' },
    pay: { dep: (d, r) => `계약금 €${d}는 계좌이체로, 잔금 €${r}는 촬영 당일 카드나 현금으로 결제합니다.`, day: '촬영 당일 카드나 현금으로 결제합니다.', free: '무료입니다.', ask: '견적을 확인하신 뒤 결제 방법을 안내드립니다.' },
    cancel: { std: '촬영 30일 전까지 취소하시면 계약금 전액, 8일 전까지는 절반, 2일 전까지는 25%를 돌려드립니다.', wed: '계약금은 촬영 60일 전까지 전액, 30일 전까지 70%, 14일 전까지 50%, 7일 전까지 30%를 돌려드립니다.', pass: '무료 예약입니다. 취소하셔도 비용이 없습니다.', free: '못 오시게 되면 미리 알려 주세요.' },
    extras: '인보이스가 필요하시거나 상품권이 있으신가요?', orderH: '예약 내용',
    nextH: '이렇게 진행됩니다',
    next: { mail: ['예약 확인', '예약 가능 여부를 확인하고 이메일로 알려 드립니다.'], dep: ['계약금', '확인 메일을 받으신 뒤 10일 안에 이체해 주세요. 입금이 확인되면 예약이 확정됩니다.'] },
    info: '준비와 오시는 길', foot: '오버우어젤 스튜디오와 프랑크푸르트 야외에서 사진과 영상을 찍습니다.', way: '오시는 길', know: '알아 두실 점', meetH: '만나는 장소',
    askText: '영상 촬영이나 목록에 없는 촬영은 먼저 문의해 주세요.', askGo: '문의하기', giftH: '상품권', gift: '촬영을 선물하고 싶으시면 상품권을 이메일로 문의해 주세요.', giftGo: '상품권 문의'
  },
  de: {
    lead: 'Sie buchen ohne Benutzerkonto. Alle Preise inklusive MwSt.',
    names: { pass: 'Pass- und Visumfotos', cp: 'Farbporträt', prof: 'Bewerbung und Porträt', baby: '100. Tag und 1. Geburtstag', stud: 'Familien und Paare', sib: 'Geschwister', snap: 'Draußen oder zu Hause', wed: 'Paarshooting vor der Hochzeit', famevt: 'Standesamt und Familienfeiern', b2b: 'Firmen und Teams' },
    stop: 'Bildwechsel anhalten',
    who: { sib: '2–3 Kinder, 2–13 Jahre' },
    facts: { pass: ['15 Min.', 'Foto gleich fertig'], cp: ['30 Min.', 'gleich zum Mitnehmen'], b2b: ['Fotos und Videos', 'Angebot in 1 bis 2 Werktagen'] },
    sub: {
      pass: 'Koreanischer Pass, deutsches E-Passbild und Visumfotos für andere Länder.', cp: 'Für Lebenslauf, Zertifikate und Schule. Sie nehmen das Foto gleich mit.',
      prof: 'Porträts für eine Person, auch für Kinder und Senioren.',
      baby: 'Ihr Baby allein. Geschwister können Sie dazubuchen.', babyNext: 'Ihr Baby allein oder zusammen mit der Familie.',
      stud: 'Ab zwei Personen. Zum 100. Tag und 1. Geburtstag ist die Tischdeko kostenlos.', studNext: 'Ab zwei Personen. Den 100. Tag und 1. Geburtstag buchen Sie bitte dort.',
      sib: 'Nur die Kinder, alle zwischen 2 und 13 Jahren.', snap: 'Paare, Familien, 100. Tag und 1. Geburtstag, draußen oder bei Ihnen zu Hause.',
      wed: 'Ein Paarshooting vor der Hochzeit. Für den Hochzeitstag selbst wählen Sie „Standesamt und Familienfeiern“.', famevt: 'Standesamtliche Trauung, Empfang, Party und Familienfeiern.'
    },
    kit: {
      cam: (t, people) => `Shooting, ${t}${people ? `, für ${people} ${people === 1 ? 'Person' : 'Personen'}` : ''}`, bg: (n) => (n > 1 ? `${n} Hintergründe` : '1 Hintergrund'), fit: (n) => (n > 1 ? `${n} Outfits` : '1 Outfit'), free: 'Hintergründe und Outfits nach Wunsch', place: (n, max) => (max ? `bis zu ${n} Orte` : n === '1' ? '1 Ort' : `${n.replace('~', ' bis ')} Orte`),
      all: ['Alle Aufnahmen', 'Den Download-Link bekommen Sie per E-Mail.', 'Helligkeit und Farben sind abgestimmt. Den Download-Link bekommen Sie per E-Mail.'], ret: 'Welche Bilder wir bearbeiten, bestimmen Sie.', next: (n) => `Bei Shootings ab 2027 sind es ${n}.`,
      film: ['Ein Video', 'Ein Highlight-Film von 3 Minuten.'], size: (n, name) => `${n} in ${name}`
    },
    place: {
      h: 'Wo soll das Shooting stattfinden?', change: 'Ort ändern', incl: 'inkl. Anfahrt', upTo: '1 bis 2',
      name: { ffm: 'Frankfurt und Umgebung', mz: 'Mainz', hd: 'Heidelberg', home: 'Zu Hause' },
      line: { ffm: 'Römer, Mainufer, Parks oder Ihr Lieblingsort', mz: 'Dom, Kirschgarten, Rheinufer', hd: 'Altstadt, Schloss, Alte Brücke, Philosophenweg', home: 'Wir kommen zu Ihnen' },
      sub: { ffm: 'Sie wählen den Ort. Bis 30 km ab Studio ist die Anfahrt kostenlos.', home: 'Wir kommen zu Ihnen. Bis 30 km ab Studio ist die Anfahrt kostenlos.', mz: 'Wir starten am Dom und gehen zu Fuß durch den Kirschgarten bis ans Rheinufer.', hd: 'Wir starten in der Altstadt und gehen über das Schloss und die Alte Brücke bis zum Philosophenweg.' },
      days: { ffm: 'Sie sehen nur Zeiten, bei denen wir vor Einbruch der Dunkelheit fertig sind. Im Sommer geht das bis 20 Uhr.', mz: 'Termine sind Dienstag bis Samstag möglich. Sie sehen nur Zeiten, bei denen wir vor Einbruch der Dunkelheit fertig sind, im Sommer bis 20 Uhr. Brauchen Sie eine andere Zeit? Dann schreiben Sie uns.', hd: 'Wir starten Dienstag bis Samstag um 9 Uhr. Von April bis September können Sie dienstags bis freitags auch ab 16:30 Uhr starten. Brauchen Sie eine andere Zeit? Dann schreiben Sie uns.' }, people: 'Der Preis gilt für bis zu 2 Personen. Für jede weitere Person kommen 30 € dazu.',
      at: { mz: 'Mainzer Altstadt', hd: 'Heidelberger Altstadt' },
      thumbs: { mz: 'Die kleinen Fotos oben sind Beispiele von anderen Orten.', hd: 'Unter den kleinen Fotos oben sind auch Beispiele von anderen Orten.' },
      know: { mz: ['Wir sind etwa eine Stunde zu Fuß unterwegs. Nehmen Sie am besten bequeme Schuhe zum Wechseln mit.', 'Bei schlechtem Wetter schlagen wir Ihnen einen anderen Tag vor.'], hd: ['Wir gehen in 3 Stunden etwa 3 km. Nehmen Sie am besten bequeme Schuhe zum Wechseln mit.', 'Bei schlechtem Wetter schlagen wir Ihnen einen anderen Tag vor.'] },
      sample: { mz: 'Unser Weg vom Dom bis ans Rheinufer', hd: 'Aufnahmen aus Heidelberg', home: 'Beispielbilder von anderen Orten' },
      homeLabel: 'Adresse für das Shooting', homeEx: 'z. B. Musterstraße 1, 61440 Oberursel', homeMiss: 'Bitte geben Sie die Adresse für das Shooting an.'
    },
    format: {
      h: 'Fotos oder Video', photo: 'Fotos', only: ['Video statt Fotos', 'Sie bekommen ein 1-minütiges Highlight-Video mit Musik und alle Originalclips. Preis und Dauer bleiben gleich.'], both: ['Fotos und Video', 'Das Shooting dauert 30 Minuten länger. Zum Fotopaket kommen ein 1-minütiges Highlight-Video und alle Originalclips dazu.'],
      way: 'Format des Videos', portrait: ['Hochformat', 'für Instagram'], landscape: ['Querformat', 'für den Fernseher'], miss: 'Bitte wählen Sie Hoch- oder Querformat für Ihr Video.'
    },
    film: {
      short: '1 Video', kit: ['Ein Video', 'Ein 1-minütiges Highlight-Video mit Musik.'], clips: ['Alle Originalclips', 'Den Download-Link bekommen Sie per E-Mail.'],
      planH: 'Wann Sie Ihr Video bekommen', planFirst: 'Wählen Sie einen Tag und eine Uhrzeit. Dann sehen Sie hier, wann Ihr Video fertig ist.',
      bothH: 'Wann Sie Ihre Bilder und Ihr Video bekommen', bothFirst: 'Wählen Sie einen Tag und eine Uhrzeit. Dann sehen Sie hier, wann Bilder und Video fertig sind.', plan: ['Ihr Video', (d) => `bis ${d}`, 'Sie bekommen den Download-Link für das Video und alle Originalclips per E-Mail.'],
      pre: ['3 Vorschaufotos', 'noch am selben Abend', 'Wir suchen sie aus, bearbeiten sie und schicken sie Ihnen per E-Mail.'], reel: ['Hochkant-Reel', 'Sie bekommen den Download-Link per E-Mail.']
    },
    min: (m) => (m < 120 ? `${m} Min.` : `${String(m / 60).replace('.', ',')} Std.`),
    mins: (a, b) => span(a, b, LOOK.de.min) || (b < 120 ? `${a} bis ${b} Min.` : a >= 120 ? `${a / 60} bis ${b / 60} Std.` : `${LOOK.de.min(a)} bis ${LOOK.de.min(b)}`),
    ret: (a, b = a) => (a === b ? (a === 1 ? '1 bearbeitetes Bild' : `${a} bearbeitete Bilder`) : `${a} bis ${b} bearbeitete Bilder`),
    prints: (n) => (n === 1 ? '1 Abzug' : `${n} Abzüge`),
    from: (p, more) => (more ? `ab ${p} €` : `${p} €`), ask: 'Auf Anfrage',
    title: { 1: 'Was möchten Sie buchen?', 2: 'Welches Paket passt zu Ihnen?', pass: 'Für welches Land?', famevt: 'Was feiern Sie?', b2b: 'Was brauchen Sie?', 3: 'Wann passt es Ihnen?', 5: 'Ihre Kontaktdaten' },
    form: 'Bestätigung und Download-Link schicken wir Ihnen per E-Mail.',
    go: { 1: 'Weiter', 2: 'Termin wählen', 3: 'Daten eingeben' }, back: 'Zurück', change: 'Ändern',
    sample: 'Beispielbilder', incl: (n) => (n === 1 ? '1 bearbeitetes Bild inklusive' : `${n} bearbeitete Bilder inklusive`), dep: (d) => `Anzahlung ${d} €`, vat: 'inkl. MwSt.',
    passTag: 'Das Format und was Sie mitnehmen', cpTag: '1 Fotokarte und 4 Bewerbungsfotos',
    land: { KR: 'Südkorea: 8 Abzüge auf weißem Hintergrund, dazu die Bilddatei.', DE: 'Deutschland: Sie bekommen einen Ausdruck mit QR-Code. Damit kann die Behörde Ihr Bild abrufen.', US: 'USA: 2 × 2 Zoll, als Abzug und als Bilddatei.', any: 'Wir fotografieren nach den Vorgaben des Landes. Sie bekommen Abzüge und die Bilddatei.' },
    retH: 'So bearbeiten wir Ihre Bilder',
    retItems: [['Haut', 'Wir entfernen Unreinheiten und gleichen den Hautton aus.'], ['Haare', 'Wir entfernen abstehende Härchen.'], ['Kleidung', 'Wir korrigieren Sitz und Linien.'], ['Licht und Farbe', 'Wir stimmen Helligkeit und Farben aufeinander ab.']],
    wish: 'Wie stark wir bearbeiten, bestimmen Sie bei der Bildauswahl auf einer Skala von 1 bis 5. Ihre Wünsche können Sie direkt im Bild markieren. Bis zu zwei Korrekturrunden sind enthalten.',
    notIn: 'Nicht enthalten: Gesichter aus anderen Fotos einsetzen, die Figur verändern, Personen entfernen.',
    notOut: 'Nicht enthalten: die Figur verändern, Personen entfernen, Himmel oder Hintergrund austauschen, Stofffalten entfernen. Auf Wunsch sagen wir Ihnen, ob es möglich ist und was es kostet.',
    bgPhoto: 'Mit diesem Hintergrund fotografiert',
    planH: 'Wann Sie Ihre Bilder bekommen', planFirst: 'Wählen Sie einen Tag und eine Uhrzeit. Dann sehen Sie hier, wann Ihre Bilder fertig sind.',
    shoot: 'Shooting', all: ['Alle Aufnahmen', (d) => `bis ${d}`, 'Sie bekommen den Download-Link per E-Mail.'], pick: ['Ihre Auswahl', 'spätestens 3 Monate nach Erhalt des Links', 'Sie suchen die Bilder aus und sagen uns, wie stark wir bearbeiten sollen.'],
    fin: ['Fertige Bilder', (a, b) => `${a} bis ${b}`, 'Wenn Sie Ihre Bilder am Tag des Links auswählen.'], finBy: (d) => `bis ${d}`,
    express: ['Express', 'Alle Aufnahmen innerhalb von 3 Tagen, fertige Bilder innerhalb von 3 Tagen nach Ihrer Auswahl.'],
    passPlan: 'Ihr Foto ist gleich nach der Aufnahme fertig.', agreePlan: 'Wann Sie alle Aufnahmen und die fertigen Bilder bekommen, stimmen wir nach der Bestätigung mit Ihnen ab.',
    where: 'Holzweg-Passage 3, 61440 Oberursel, 1. Stock', map: 'Karte öffnen', meet: 'Den Treffpunkt stimmen wir vorher mit Ihnen ab.',
    rows: { kit: 'Umfang', where: 'Ort', pay: 'Zahlung', cancel: 'Stornierung' },
    pay: { dep: (d, r) => `${d} € Anzahlung per Überweisung, ${r} € am Tag des Shootings, bar oder mit Karte.`, day: 'Am Tag des Shootings, bar oder mit Karte.', free: 'Für Sie kostenlos.', ask: 'Die Zahlung klären wir mit dem Angebot.' },
    cancel: { std: 'Bei Stornierung bis 30 Tage vor dem Termin erstatten wir die Anzahlung vollständig, bis 8 Tage vorher zur Hälfte, bis 2 Tage vorher zu einem Viertel.', wed: 'Von der Anzahlung erstatten wir bis 60 Tage vorher alles, bis 30 Tage 70 %, bis 14 Tage 50 %, bis 7 Tage 30 %.', pass: 'Die Reservierung ist kostenlos und unverbindlich.', free: 'Bitte sagen Sie uns kurz Bescheid, wenn Sie nicht kommen können.' },
    extras: 'Rechnung oder Gutschein?', orderH: 'Ihre Buchung im Überblick',
    nextH: 'So geht es weiter',
    next: { mail: ['Bestätigung', 'Wir prüfen, ob der Termin frei ist, und bestätigen ihn per E-Mail.'], dep: ['Anzahlung', 'Bitte überweisen Sie den Betrag innerhalb von 10 Tagen nach der Bestätigung. Mit Ihrer Anzahlung ist der Termin fest reserviert.'] },
    info: 'Vorbereitung und Anfahrt', foot: 'Fotos und Videos im Studio in Oberursel und draußen in Frankfurt am Main.', way: 'Anfahrt', know: 'Gut zu wissen', meetH: 'Treffpunkt',
    askText: 'Sie brauchen ein Video oder etwas, das hier nicht steht? Schreiben Sie uns.', askGo: 'Anfrage schreiben', giftH: 'Gutschein', gift: 'Sie möchten ein Shooting verschenken? Gutscheine bekommen Sie per E-Mail.', giftGo: 'Gutschein anfragen'
  },
  en: {
    lead: 'No account needed. All prices include VAT.',
    names: { pass: 'Passport and visa photos', cp: 'Color portrait', prof: 'Headshots and portraits', baby: '100 days and 1st birthday', stud: 'Families and couples', sib: 'Siblings', snap: 'Outdoors or at home', wed: 'Pre-wedding shoot', famevt: 'Civil weddings and family parties', b2b: 'Companies and teams' },
    stop: 'Pause the changing photos',
    who: { sib: '2–3 kids, ages 2–13' },
    facts: { pass: ['15 min', 'ready before you leave'], cp: ['30 min', 'ready before you leave'], b2b: ['Photos and video', 'quote in 1 to 2 business days'] },
    sub: {
      pass: 'Korean passports, German E-Passbild and visa photos for other countries.', cp: 'For résumés, certificates and school. You take the photo home the same day.',
      prof: 'Portraits of one person. Children and seniors are welcome too.',
      baby: 'Your baby alone. You can add brothers and sisters.', babyNext: 'Your baby alone or together with the family.',
      stud: 'Two people or more. For 100 days and first birthdays the table setup is free.', studNext: 'Two people or more. Please book 100 days and first birthdays there.',
      sib: 'Just the kids, all aged 2 to 13.', snap: 'Couples, families, 100 days and first birthdays, outdoors or at your home.',
      wed: 'A couple shoot before the wedding. For the wedding day itself, choose “Civil weddings and family parties”.', famevt: 'Civil ceremonies, receptions, parties and family celebrations.'
    },
    kit: {
      cam: (t, people) => `Session, ${t}${people ? `, for ${people} ${people === 1 ? 'person' : 'people'}` : ''}`, bg: (n) => (n > 1 ? `${n} backdrops` : '1 backdrop'), fit: (n) => (n > 1 ? `${n} outfits` : '1 outfit'), free: 'as many backdrops and outfits as you like', place: (n, max) => (max ? `up to ${n} locations` : n === '1' ? '1 location' : `${n.replace('~', ' or ')} locations`),
      all: ['All your photos', 'You get the download link by email.', 'Brightness and color are balanced. You get the download link by email.'], ret: 'You choose which photos we retouch.', next: (n) => `${n} for shoots from 2027.`,
      film: ['A video', 'A 3-minute highlight film.'], size: (n, name) => `${name} (${n})`
    },
    place: {
      h: 'Where would you like your shoot?', change: 'Change place', incl: 'travel included', upTo: '1 or 2',
      name: { ffm: 'Frankfurt and nearby areas', mz: 'Mainz', hd: 'Heidelberg', home: 'At home' },
      line: { ffm: 'Römer, the Main riverside, a park or a favorite spot of yours', mz: 'Cathedral, Kirschgarten, Rhine riverside', hd: 'Old town, castle, Old Bridge, Philosophers’ Walk', home: 'We come to you' },
      sub: { ffm: 'You choose the place. There is no travel fee within 30 km of our studio.', home: 'We come to you. There is no travel fee within 30 km of our studio.', mz: 'We start at the cathedral and walk through Kirschgarten to the banks of the Rhine.', hd: 'We start in the old town and walk via the castle and the Old Bridge to Philosophers’ Walk.' },
      days: { ffm: 'You only see times that finish before it gets dark. In summer, that means until 8 pm.', mz: 'Available Tuesday to Saturday. You only see times that finish before it gets dark, in summer until 8 pm. Need a different time? Just ask us.', hd: 'We start at 9:00 am, Tuesday to Saturday. From April to September, you can also start from 4:30 pm, Tuesday to Friday. Need a different time? Just ask us.' }, people: 'The price covers up to 2 people. From the third person on, it is €30 more per person.',
      at: { mz: 'Mainz old town', hd: 'Heidelberg old town' },
      thumbs: { mz: 'The small photos above are examples from other places.', hd: 'Some of the small photos above are examples from other places.' },
      know: { mz: ['We walk for about an hour while we shoot. Bring comfortable shoes to change into.', 'If the weather is bad, we will suggest another day.'], hd: ['We walk about 3 km in 3 hours. Bring comfortable shoes to change into.', 'If the weather is bad, we will suggest another day.'] },
      sample: { mz: 'Our route from the cathedral to the Rhine', hd: 'Photos taken in Heidelberg', home: 'Sample photos from other places' },
      homeLabel: 'Address for the shoot', homeEx: 'e.g. Musterstraße 1, 61440 Oberursel', homeMiss: 'Please enter the address for the shoot.'
    },
    format: {
      h: 'Photos or video', photo: 'Photos', only: ['Video instead of photos', 'You get a 1-minute highlight video with music and all original clips. Same price and session length.'], both: ['Photos and video', 'The session is 30 minutes longer. You get the photo package plus a 1-minute highlight video and all original clips.'],
      way: 'Video format', portrait: ['Vertical', 'for Instagram'], landscape: ['Landscape', 'for TV'], miss: 'Please choose vertical or landscape for your video.'
    },
    film: {
      short: '1 video', kit: ['A video', 'A 1-minute highlight video with music.'], clips: ['All original clips', 'You get the download link by email.'],
      planH: 'When you get your video', planFirst: 'Choose a day and a time to see when your video will be ready.',
      bothH: 'When you get your photos and video', bothFirst: 'Choose a day and a time to see when your photos and video will be ready.', plan: ['Your video', (d) => `by ${d}`, 'You get the download link for the video and all original clips by email.'],
      pre: ['3 preview photos', 'by the evening of your shoot', 'We pick them, retouch them and send them by email.'], reel: ['Vertical reel', 'You get the download link by email.']
    },
    min: (m) => (m < 60 || m === 90 ? `${m} min` : m === 60 ? '1 hour' : `${m / 60} hours`),
    mins: (a, b) => span(a, b, LOOK.en.min) || (b <= 90 ? `${a} to ${b} min` : a >= 120 ? `${a / 60} to ${b / 60} hours` : `${LOOK.en.min(a)} to ${LOOK.en.min(b)}`),
    ret: (a, b = a) => (a === b ? (a === 1 ? '1 retouched photo' : `${a} retouched photos`) : `${a} to ${b} retouched photos`),
    prints: (n) => (n === 1 ? '1 print' : `${n} prints`),
    from: (p, more) => (more ? `from €${p}` : `€${p}`), ask: 'Ask for a quote',
    title: { 1: 'What would you like to book?', 2: 'Which package suits you?', pass: 'For which country?', famevt: 'What are you celebrating?', b2b: 'What do you need?', 3: 'Pick a date and time', 5: 'Your contact details' },
    form: 'We send the confirmation and your photo link by email.',
    go: { 1: 'Continue', 2: 'Pick a date', 3: 'Add your details' }, back: 'Back', change: 'Change',
    sample: 'Sample photos', incl: (n) => (n === 1 ? '1 retouched photo included' : `${n} retouched photos included`), dep: (d) => `€${d} deposit`, vat: 'incl. VAT',
    passTag: 'The format and what you take home', cpTag: '1 photo card and 4 ID photos',
    land: { KR: 'South Korea: 8 prints on a white background, plus the image file.', DE: 'Germany: you get a printout with a QR code. The authority uses it to retrieve your photo.', US: 'USA: 2 × 2 inches, as a print and as an image file.', any: 'We follow the requirements of that country. You get prints and the image file.' },
    retH: 'How we retouch your photos',
    retItems: [['Skin', 'We remove blemishes and even out the skin tone.'], ['Hair', 'We tidy flyaways.'], ['Clothes', 'We neaten how your outfit sits.'], ['Light and color', 'We balance brightness and color.']],
    wish: 'You decide how much we retouch when you choose your photos, on a scale from 1 to 5. You can mark the spot right on the photo. Two rounds of revisions are included.',
    notIn: 'Not included: swapping in a face from another photo, reshaping the body, removing people.',
    notOut: 'Not included: reshaping the body, removing people, replacing the sky or background, removing creases in fabric. If you need this, we’ll tell you whether it’s possible and what it costs.',
    bgPhoto: 'Taken with this backdrop',
    planH: 'When you get your photos', planFirst: 'Choose a day and a time to see when your photos will be ready.',
    shoot: 'Session', all: ['All your photos', (d) => `by ${d}`, 'You get the download link by email.'], pick: ['Your choice', 'within 3 months of receiving the link', 'You choose the photos and tell us how much to retouch.'],
    fin: ['Finished photos', (a, b) => `${a} to ${b}`, 'If you choose your photos on the day the link arrives.'], finBy: (d) => `by ${d}`,
    express: ['Express', 'All photos within 3 days, finished photos within 3 days of your choice.'],
    passPlan: 'Your photo is ready right after it is taken.', agreePlan: 'We’ll agree with you when you get all the photos and the finished ones once your booking is confirmed.',
    where: 'Holzweg-Passage 3, 61440 Oberursel, 1st floor', map: 'Open map', meet: 'We’ll agree on the meeting point with you beforehand.',
    rows: { kit: 'Package', where: 'Place', pay: 'Payment', cancel: 'Cancellation' },
    pay: { dep: (d, r) => `€${d} deposit by bank transfer, €${r} on the day, cash or card.`, day: 'On the day of the session, cash or card.', free: 'Free for you.', ask: 'We’ll sort out payment together with the quote.' },
    cancel: { std: 'Full deposit refund if you cancel at least 30 days before your session, half up to 8 days before, a quarter up to 2 days before.', wed: 'We refund the full deposit up to 60 days before, 70% up to 30 days, 50% up to 14 days, 30% up to 7 days.', pass: 'The reservation is free and without obligation.', free: 'Please let us know if you can’t make it.' },
    extras: 'Need an invoice or have a gift voucher?', orderH: 'Your booking',
    nextH: 'What happens next',
    next: { mail: ['Confirmation', 'We will check availability and confirm by email.'], dep: ['Deposit', 'Please transfer it within 10 days of the confirmation. Your date is reserved once your deposit arrives.'] },
    info: 'Getting ready and finding us', foot: 'Photos and video in our Oberursel studio and outdoors in Frankfurt.', way: 'Find us', know: 'Good to know', meetH: 'Meeting point',
    askText: 'Need video, or something that isn’t listed here? Write to us.', askGo: 'Send a message', giftH: 'Gift voucher', gift: 'Want to give a shoot as a gift? Ask us about vouchers by email.', giftGo: 'Ask about vouchers'
  }
};

/* ---------- 사진 ---------- */
const file = (id, w) => `/photos/${id}-${w}.webp`;   // 절대 경로 — /status/ 같은 하위 페이지도 같은 사진을 건다
function img(id, sizes, eager) {
  const set = [160, 320, ...(LARGE.has(id) ? [640] : []), ...(LARGE.has(id) && !NO_960.has(id) ? [960] : [])];
  return `<img src="${file(id, 320)}" srcset="${set.map((w) => `${file(id, w)} ${w}w`).join(', ')}" sizes="${sizes}" width="320" height="480" alt=""${eager ? '' : ' loading="lazy"'} decoding="async">`;
}

/* 여권 규격 그림: 테두리는 나라별 실제 비율, 얼굴 선은 가운데 */
const LANDS = { KR: [35, 45], DE: [35, 45], JP: [35, 45], CN: [33, 48], US: [51, 51] };
function mm(code) {
  const [w, h] = LANDS[code] || [35, 45], x = (w - 35) / 2, y = h - 45;
  const face = `<g transform="translate(${x} ${y})"><path class="h" pathLength="1" d="M17.500 5C10.800 5 7.900 10 8.100 17.200 8.300 25 12 38.500 17.500 38.500S26.700 25 26.900 17.200C27.100 10 24.200 5 17.500 5Z"/><path class="b" pathLength="1" d="M13 36.200V39C13 41.500 6 41.800 2.200 45M22 36.200V39C22 41.500 29 41.800 32.800 45"/></g>`;
  return `<svg class="mm" viewBox="-1 -9 ${w + 9} ${h + 10}" aria-hidden="true"><rect class="sh" width="${w}" height="${h}"/>${face}<path class="d" d="M0-3.500H${w}M0-4.700v2.400M${w}-4.700v2.400M${w + 3.5} 0V${h}M${w + 2.3} 0h2.400M${w + 2.3} ${h}h2.400"/><text x="${w / 2}" y="-5" text-anchor="middle">${LANDS[code] ? `${w} mm` : ''}</text><text transform="translate(${w + 7.2} ${h / 2}) rotate(-90)" text-anchor="middle">${LANDS[code] ? `${h} mm` : ''}</text></svg>`;
}

/* 컬러 프로필: 배경색을 골라 찍는 증명사진 — 공개된 사진이 생기기 전까지는 그림 */
const TINTS = ['#e6b9ca', '#a9bed2', '#e3c36a', '#8f9f86', '#cf8b6c', '#c4b29c'];
const tint = (c, x, y) => `<g transform="translate(${x} ${y})"><rect width="35" height="45" fill="${c}"/><path fill="#fff" d="M17.500 5C10.800 5 7.900 10 8.100 17.200 8.200 23.500 10.600 32.400 14 36.300V39C14 41.500 6 41.800 2.200 45H32.800C29 41.800 21 41.500 21 39V36.300C24.400 32.400 26.800 23.500 26.900 17.200 27.100 10 24.200 5 17.500 5Z"/></g>`;
const cardOrSheet = (i) => (i ? `<svg class="tints" viewBox="0 0 75 95" aria-hidden="true">${[0, 1, 2, 3].map((k) => tint(TINTS[1], (k % 2) * 40, Math.floor(k / 2) * 50)).join('')}</svg>` : `<svg class="tints" viewBox="0 0 35 45" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${tint(TINTS[1], 0, 0)}</svg>`);

const TILE = '(max-width: 599px) 40vw, (max-width: 1079px) 27vw, 190px';
export function tilePicture(key) {
  if (key === 'pass') return `<span class="print paper">${mm('DE')}</span>`;
  if (key === 'cp') return `<span class="print paper"><svg class="tints" viewBox="0 0 75 145" aria-hidden="true">${TINTS.map((c, i) => tint(c, (i % 2) * 40, Math.floor(i / 2) * 50)).join('')}</svg></span>`;
  return `<span class="print">${img(PHOTOS[key][0], TILE, true)}</span>`;
}

/* 구성 줄의 작은 사진: 포함된 보정본 한 장마다 하나 */
export const thumbs = (key, n) => `<span class="pc-prints${n > 10 ? ' many' : n > 5 ? ' some' : ''}" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i>${PHOTOS[key] ? img(PHOTOS[key][i % PHOTOS[key].length], '40px') : ''}</i>`).join('')}</span>`;

const setOf = (key) => PHOTOS[key] || PHOTOS.prof;
/* 밀착 인화지 아홉 칸(원본 전체), 겹쳐 놓은 사진(보정본) */
export const sheet = (key, ring) => `<i class="sheet">${Array.from({ length: 9 }, (_, i) => `<i>${img(setOf(key)[i % setOf(key).length], '40px')}${ring && [1, 3, 8].includes(i) ? pen('ring') : ''}</i>`).join('')}</i>`;
export const stack = (key, n) => `<i class="stack">${Array.from({ length: Math.min(4, Math.max(1, n || 1)) }, (_, i) => `<i style="--i:${i}">${img(setOf(key)[i % setOf(key).length], '60px')}</i>`).join('')}</i>`;

/* 여권사진으로 받는 것: 한국은 여덟 장, 독일은 QR 코드가 인쇄된 종이, 그 밖의 나라는 인화 */
const face = (x, y) => `<g transform="translate(${x} ${y})"><rect class="sh" width="35" height="45"/><path class="h" d="M17.500 5C10.800 5 7.900 10 8.100 17.200 8.300 25 12 38.500 17.500 38.500S26.700 25 26.900 17.200C27.100 10 24.200 5 17.500 5ZM13 36.200V39C13 41.500 6 41.800 2.200 45M22 36.200V39C22 41.500 29 41.800 32.800 45"/></g>`;
function takeHome(code) {
  if (code === 'DE') {   // 읽히지 않는 그림일 뿐인 코드
    const eye = (x, y) => `<path d="M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z"/>`;
    const dots = '9 1 11 0 12 2 9 3 11 4 10 6 12 7 0 9 2 9 4 10 6 9 1 11 3 12 5 11 8 9 10 9 12 9 14 9 16 10 18 9 20 9 9 11 13 11 15 12 17 11 19 12 8 13 11 13 14 14 16 14 18 14 20 14 9 15 12 16 15 16 19 16 10 18 13 18 16 18 18 18 20 18 9 20 11 20 14 20 17 20 19 20'.split(' ');
    const bits = dots.reduce((d, v, i) => (i % 2 ? d : `${d}M${v} ${dots[i + 1]}h1v1h-1z`), '');
    return `<svg class="mm take" viewBox="0 0 70 100" aria-hidden="true"><g transform="translate(14 14) scale(2)" fill-rule="evenodd" class="qr">${eye(0, 0)}${eye(14, 0)}${eye(0, 14)}<path d="${bits}"/></g><path class="d" d="M14 70h42M14 76h42M14 82h26"/></svg>`;
  }
  if (code === 'KR') return `<svg class="mm take" viewBox="-2 -2 80 194" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => face((i % 2) * 41, Math.floor(i / 2) * 48)).join('')}</svg>`;
  return `<svg class="mm take" viewBox="-6 -6 66 78" aria-hidden="true"><g transform="rotate(9 30 40)">${face(14, 6)}</g><g transform="rotate(2 26 40)">${face(9, 9)}</g><g transform="rotate(-6 22 40)">${face(4, 12)}</g></svg>`;
}

/* ---------- 도시에서 걷는 길 — 지도가 아니라 들르는 순서를 보여 주는 그림 ---------- */
const ROUTE = {   // 강, 걷는 길, 들르는 곳 [점 x, y, 글자 x, y, 정렬]
  mz: ['M214-4C226 40 240 90 262 130c14 26 22 50 26 78h42V-4Z', 'M78 56C62 82 74 116 104 132c38 18 88 4 134-28', [[78, 56, 93, 61, 'start'], [104, 132, 104, 162, 'middle'], [238, 104, 226, 86, 'end']]],
  hd: ['M-4 86C60 74 140 94 200 86c50-6 90 2 128-2v28c-34 4-78-6-128 0-60 8-140-12-204 0Z', 'M84 150c34 28 104 38 160 18 26-10 18-30-12-34-28-4-52-10-56-36-4-32-26-54-56-62', [[84, 150, 84, 137, 'middle'], [244, 168, 244, 192, 'middle'], [176, 98, 191, 104, 'start'], [120, 36, 120, 21, 'middle']]]
};
export function routeHtml(city, names) {
  const [water, walk, stops] = ROUTE[city];
  return `<svg class="route" viewBox="0 0 320 200" role="img" aria-label="${esc(names.join(', '))}"><path class="water" d="${water}"/><path class="walk" pathLength="1" d="${walk}"/>${stops.map(([x, y, tx, ty, at], i) => `<circle cx="${x}" cy="${y}" r="4.500"/><text x="${tx}" y="${ty}" text-anchor="${at}">${esc(names[i][0].toUpperCase() + names[i].slice(1))}</text>`).join('')}</svg>`;
}

/* ---------- 구성 내용: 받는 것을 그림으로 ---------- */
const THING = {
  fit: 'M20.500 12.500c-2-4.500 5.500-6.500 6-1.800.3 3.300-4 3-4 6.800L4.500 30c-2.200 1.700-1.200 4.500 1.500 4.500h34c2.700 0 3.700-2.800 1.500-4.500L23.500 17.500',
  place: 'M23 38C16 28.500 12 23 12 17a11 11 0 0 1 22 0c0 6-4 11.500-11 21ZM23 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8'
};
const ROLLS = ['#efede7', '#d9d9d6', '#2d2a26', '#d9c3a3', '#efc9d1', '#c9dff2'];
const thing = (name) => `<svg viewBox="0 0 46 40"><path d="${THING[name]}"/></svg>`;
/* 촬영 시간 — 동그라미 하나가 한 시간, 연필로 칠한 만큼 찍는다. 아래에 배경지·옷걸이·장소를 개수만큼 놓는다 */
const hours = (minutes) => `<span class="pic hours" data-n="${Math.ceil(minutes / 60)}">${Array.from({ length: Math.ceil(minutes / 60) }, (_, i) => `<i style="--f:${Math.min(1, minutes / 60 - i)}"></i>`).join('')}</span>`;
const things = (n) => [...ROLLS.slice(0, n.bg).map((c) => `<i style="--c:${c}"></i>`), ...Array.from({ length: n.fit }, () => thing('fit')), ...Array.from({ length: n.place }, () => thing('place'))].join('');
/* 인화 — 실제 크기 비율대로 선반에 세운다 */
const CM = { A3: [29.7, 42], A4: [21, 29.7] };
function ledge(key, sheets) {
  const size = (name) => CM[name] || [10, 15], total = sheets.reduce((sum, [n]) => sum + n, 0), tall = Math.max(...sheets.map(([, name]) => size(name)[1]));
  let at = 0;
  const sum = sheets.reduce((all, [n, name]) => all + n * size(name)[0], 0);
  const one = (name, first) => { const [w, h] = size(name), id = setOf(key)[at % setOf(key).length]; at += 1; return `<i style="--w:${w};--h:${h}"${first ? ` data-size="${esc(name)}"` : ''}><span class="print">${img(id, '120px')}</span></i>`; };
  return `<div class="ledge" style="--tall:${tall};--sum:${sum.toFixed(1)};--n:${total}" aria-hidden="true">${sheets.map(([n, name]) => Array.from({ length: n }, (_, i) => one(name, !i)).join('')).join('')}</div>`;
}
/* rows: [그림, 제목, 설명] — 그림은 { hours, n } | 'all' | { ret } | { film: 방향 } | { clips } | { prints } */
const reel = (way) => `<span class="pic film${way === 'portrait' ? ' tall' : ''}"><i></i></span>`;
export function kitHtml(key, rows) {
  const draw = (pic) => (pic.hours ? hours(pic.hours) : pic === 'all' ? `<span class="pic">${sheet(key)}</span>` : pic.ret ? `<span class="pic">${stack(key, pic.ret)}</span>` : 'film' in pic ? reel(pic.film) : pic.clips ? '<span class="pic clips"><i></i><i></i><i></i></span>' : pic.cp >= 0 ? `<span class="pic"><i class="card${pic.cp === 1 ? ' four' : ''}">${cardOrSheet(pic.cp === 1 ? 1 : 0)}</i></span>` : '');
  return `<ul class="kit">${rows.map(([pic, title, text]) => `<li${pic.prints ? ' class="wide"' : ''}>${draw(pic)}<div><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}${pic.n ? `<span class="things" aria-hidden="true">${things(pic.n)}</span>` : ''}</div>${pic.route ? `<div class="walk-map">${pic.route}</div>` : ''}${pic.prints ? ledge(key, pic.prints) : ''}</li>`).join('')}</ul>`;
}

/* ---------- 파란 연필 ---------- */
const PEN = {
  wide: 'M2.400 13C1.300 5.500 2 3 5.300 2.500 30 .9 70 1 94 2.200c3.600.4 4.600 3.800 4.700 13.800.3 24 .2 46-.4 68-.4 10-1.700 13.200-5.800 13.600C68 99 30 98.800 6 97.400c-3.400-.6-4.300-5.400-4.500-15.400C.9 58 1 36 1.600 15 2 6 3.200 3.600 8 1.900',
  oval: 'M57 5.500C31 1.500 3.500 13 2.600 48 1.800 83 27 97 54 96.500 83 96 98.200 80 97.500 48.500 96.800 18 72 1.500 38 7',
  ring: 'M13 64C3 32 34 5 61 7c31 2 40 29 32 54-8 26-47 37-71 25C2 77 1 46 17 27 24 18 35 12 49 10',
  loop: 'M7 24C5 9 12 3.500 30 2.800c22-1 44-.8 57 .9 9 1.300 11 8 11.600 22 .7 18 .5 37-.7 52C96.800 92 92 96.800 77 97.300c-20 .8-42 .7-59-.6C6.500 95.600 3.500 90 2.800 75 2 55 2.300 34 4.600 16.500 5.800 8 11 4 22 1.800'
};
export const pen = (shape, attr = '') => `<svg class="pen ${shape}" ${attr} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${PEN[shape]}"/></svg>`;
function stroke(svg, delay = 0) {
  if (!svg || calm.matches || !svg.animate) return;
  const r = svg.getBoundingClientRect(), n = `${Math.ceil(2.2 * (r.width + r.height))}px`;
  if (r.width) svg.firstElementChild.animate([{ strokeDasharray: n, strokeDashoffset: n }, { strokeDasharray: n, strokeDashoffset: '0px' }], { duration: 480, delay, easing: 'ease-out', fill: 'backwards' });
}
/* 고른 것(.selected)마다 동그라미 하나. 목록은 booking.js 가 통째로 다시 그리므로, 무엇이 골라졌는지 기억해 두고 새로 고른 것만 그어 보인다. */
const MARKED = '.group-card.selected, .product-card.selected, .calendar-cell.selected, .slot-btn.selected, .survey-chip.selected, .survey-chip.subtle-selected, .chip-btn.selected:not(.toggle-chip)';
const drawn = new Map();
function markChosen(root) {
  for (const old of $$('.pen.chosen', root)) if (!old.parentElement.closest('.selected, .subtle-selected')) old.remove();
  const now = new Map();
  for (const el of $$(MARKED, root)) {
    const id = Object.entries(el.dataset).map((d) => d.join('=')).join('&'), box = el.parentElement.id || el.parentElement.className;
    now.set(`${box}|${id}`, 1);
    if ($('.pen.chosen', el)) continue;
    const tile = el.matches('.group-card');
    (tile ? $('.print', el) : el).insertAdjacentHTML('beforeend', pen(tile ? 'loop' : el.matches('.product-card, .event-type, .film-pick *') ? 'wide' : el.matches('.calendar-cell') ? 'ring' : 'oval').replace('class="pen', 'class="pen chosen'));
    if (!drawn.has(`${box}|${id}`)) stroke($('.pen.chosen', el));
  }
  drawn.clear(); for (const k of now.keys()) drawn.set(k, 1);
}
export function watchChoices(root) {
  let due = 0;
  const run = () => { due = 0; markChosen(root); };
  new MutationObserver(() => { if (!due) due = requestAnimationFrame(run); }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  run();
}

/* ---------- 벽: 고른 구성의 보정본 장수만큼 사진이 걸린다 ---------- */
const wall = { items: [], sig: '', drop: true, ratio: 1.5 };   // ratio 거는 종이의 세로 / 가로
function fit(W, H, n, gap, mini) {   // 가장 크게 걸리는 줄 수
  let best = null;
  for (let r = 1; r <= Math.min(n, 6); r += 1) {
    const c = Math.ceil(n / r), room = H - (mini ? 14 : r > 1 ? 30 : 72), w = Math.min((W - (c - 1) * gap) / c, (room - (r - 1) * gap) / r / wall.ratio), score = w * 0.93 ** (r - 1);
    if (!best || score > best.score) best = { c, w, score };
  }
  return best;
}
const HANG = [30, 54, 24, 44, 28];   // 한 줄일 때 끈 길이(px) — 사람이 건 것처럼 조금씩 다르게
function layout(animate = true) {
  const box = $('#wall .prints'); if (!box || !box.clientWidth) return;
  const n = wall.items.length, mini = wall.mini, W = box.clientWidth, H = box.clientHeight, top = mini ? 10 : 14;
  const gap = n > 12 ? 5 : n > 5 ? 9 : 14, one = fit(W, H, n, gap, mini), rows = Math.ceil(n / one.c), w = Math.floor(one.w), h = Math.round(w * wall.ratio);
  const spare = mini ? 0 : Math.max(0, H - (rows === 1 ? 72 : 30) - rows * h - (rows - 1) * gap) / 2;
  const left = mini ? 0 : Math.max(0, (W - (Math.min(n, one.c) * (w + gap) - gap)) / 2);
  box.classList.toggle('still', !animate || calm.matches);
  box.classList.toggle('one', rows === 1);
  wall.items.forEach((el, i) => {
    const r = Math.floor(i / one.c), c = i % one.c + (r && r === rows - 1 ? (rows * one.c - n) / 2 : 0), y = Math.round(mini ? top : (rows === 1 ? HANG[i % HANG.length] : top + r * (h + gap)) + spare);
    el.style.cssText = `--x:${(left + c * (w + gap)).toFixed(1)}px;--y:${y}px;--w:${w}px;--h:${h}px;--rope:${r ? gap : y}px;--d:${(animate ? Math.min(i, 14) * 28 : 0)}ms;${el.style.viewTransitionName ? `view-transition-name:${el.style.viewTransitionName}` : ''}`;
    const im = $('img', el); if (im) im.sizes = `${w}px`;
  });
}
/* info: { key 타일, count 보정본 장수(0=아직), mini 작은 벽, lands 여권 국가, route 사진 대신 걸 그림, tag 이름표 html } */
export function syncWall(info) {
  const box = $('#wall .prints'); if (!box) return;
  $('#wallTag').innerHTML = info.tag || '';
  const mini = !!info.mini && narrow.matches, pass = info.key === 'pass', set = PHOTOS[info.key] || [];
  const lands = info.lands?.length ? info.lands : ['KR'];
  const want = mini || info.route ? 1 : pass ? 2 * lands.length : info.key === 'cp' ? 2 : info.count || Math.min(3, set.length);
  const make = (i) => (info.route ? info.route : pass ? (i % 2 ? takeHome : mm)(lands[i >> 1]) : info.key === 'cp' ? cardOrSheet(i) : img(set[i % set.length], '120px', true));
  const sig = `${info.key}|${want}|${mini}|${pass ? lands.join() : info.route || ''}`;
  if (sig === wall.sig) return;
  const fresh = !wall.sig || !wall.sig.startsWith(`${info.key}|`) || pass || !!info.route;
  wall.ratio = info.route ? 0.625 : 1.5; wall.sig = sig; wall.mini = mini;
  $('#wall').classList.toggle('mini', mini); $('#wall').dataset.kind = pass ? 'pass' : info.key;
  if (fresh) { box.innerHTML = ''; wall.items = []; }
  while (wall.items.length > want) {   // 남는 사진은 레일 위로 올라간다
    const el = wall.items.pop(); el.classList.add('off');
    setTimeout(() => el.remove(), calm.matches ? 0 : 460);
  }
  const born = [];
  while (wall.items.length < want) {
    const el = document.createElement('div'); el.className = 'p'; el.innerHTML = `<div class="print">${make(wall.items.length)}</div>`;
    box.append(el); wall.items.push(el); born.push(el);
  }
  const kept = wall.items.length - born.length, falling = wall.drop ? born : born.slice(1);   // 방금 누른 타일의 사진은 화면 전환이 데려온다
  layout(kept > 0);
  for (const el of falling) el.classList.add('new');
  if (falling.length) { box.getBoundingClientRect(); requestAnimationFrame(() => { layout(true); for (const el of falling) el.classList.remove('new'); setTimeout(swing, 330, 0.3); }); }
}
export function watchWall() {
  const box = $('#wall .prints'); let w = 0, y = window.scrollY;
  new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 1) { w = box.clientWidth; layout(false); } }).observe(box);
  window.addEventListener('scroll', () => { const by = window.scrollY - y; y = window.scrollY; if (Math.abs(by) < 400) swing(by * 0.005); }, { passive: true });
}

/* 화면을 넘기거나 사진이 새로 걸리면 줄에 매달린 만큼 흔들리다 멎는다 */
let angle = 0, speed = 0, last = 0;
function swing(push) {
  if (calm.matches) return;
  speed = Math.max(-0.28, Math.min(0.28, speed + push));
  if (last) return;
  const step = (now) => {
    const t = Math.min(2.5, (now - last) / 16.7); last = now;
    speed = (speed - angle * 0.04 * t) * 0.955 ** t; angle += speed * t;
    const still = Math.abs(angle) < 0.02 && Math.abs(speed) < 0.02;
    if (still) angle = speed = 0;
    for (const el of $$('#groupGrid, #wall .prints, .done-print')) el.style.setProperty('--sway', `${angle.toFixed(3)}deg`);
    if (still) last = 0; else requestAnimationFrame(step);
  };
  last = performance.now(); requestAnimationFrame(step);
}

/* 달력: 큰 달 이름과 작은 해. 달이 바뀌면 종이가 한 장 넘어간다 */
export function showMonth(label, text) {
  if (label.dataset.month === text) return;
  const turned = !!label.dataset.month, paper = label.closest('.calendar-main'); label.dataset.month = text;
  const year = text.match(/\d{4}/)?.[0] || '';
  label.innerHTML = `<b>${esc(text.replace(/\d{4}년?/, '').trim())}</b> <span>${year}</span>`;
  if (turned && !calm.matches && paper?.animate && paper.offsetParent) paper.animate([{ transform: 'perspective(900px) rotateX(-58deg)', opacity: 0.2 }, { transform: 'perspective(900px) rotateX(5deg)', opacity: 1, offset: 0.7 }, { transform: 'perspective(900px) rotateX(0)' }], { duration: 460, easing: 'cubic-bezier(.25,.7,.3,1)' });
}

/* 첫 화면 사진은 저절로 바뀐다(사장님 2026-12-31 "예약 메인 이미지도 바꿀 수 있어? 시간에 따라서"): 몇 초마다 보이는 타일 하나에
   다음 사진이 레일에서 내려와 앞에 걸린다. PHOTOS 의 맨 앞을 바꾸므로 누른 사진이 그대로 다음 화면으로 옮겨 간다. 큰 파일이 있는 앞 여덟 장만 돈다. */
export function turnTiles(grid, button) {
  const since = new Map(); let still = false, moved = 0;
  const quiet = () => still || calm.matches || document.hidden || !grid.offsetParent || Date.now() - moved < 1500;
  const show = () => { button.hidden = calm.matches || !!navigator.connection?.saveData; };
  const next = () => {
    if (button.hidden || quiet()) return;
    const seen = (r) => Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) > r.height * 0.6;
    const card = $$('.group-card', grid).filter((c) => PHOTOS[c.dataset.group]?.length > 1 && Date.now() - (since.get(c.dataset.group) || 0) > 8000 && !c.matches(':hover, :focus-visible') && seen($('.print', c).getBoundingClientRect()))
      .sort((a, b) => (since.get(a.dataset.group) || 0) - (since.get(b.dataset.group) || 0))[0];
    if (!card) return;
    const key = card.dataset.group, set = PHOTOS[key], print = $('.print', card), old = $('img', print), drop = document.createElement('span');
    since.set(key, Date.now()); drop.className = 'drop'; drop.innerHTML = img(set[1], TILE, true); const im = drop.firstChild;
    im.decode().then(() => {
      if (!print.isConnected || quiet()) return;
      set.splice(Math.min(set.length, 8) - 1, 0, set.shift()); print.append(drop);
      print.animate([{ transform: 'none', easing: 'ease-out' }, { transform: 'rotate(.6deg)', easing: 'ease-in-out' }, { transform: 'rotate(-.3deg)', easing: 'ease-in-out' }, { transform: 'none' }], { duration: 1200, delay: 850 });
      im.animate([{ transform: 'translateY(-101%)', easing: 'cubic-bezier(.3,.05,.2,1)' }, { transform: 'none' }], 1150).finished.catch(() => {}).then(() => { old.replaceWith(im); drop.remove(); });
    }, () => {});
  };
  button.addEventListener('click', () => { still = !still; button.setAttribute('aria-pressed', still); if (!still) { moved = 0; next(); } });
  window.addEventListener('scroll', () => { moved = Date.now(); }, { passive: true });
  calm.addEventListener('change', show); show(); setInterval(next, 4200);
}

/* 누른 타일의 사진이 다음 화면의 벽으로 옮겨 간다. 지원하지 않는 브라우저나 '동작 줄이기'에서는 바로 바뀐다. */
export function travel(card, change) {
  const from = card && $('.print', card);
  if (calm.matches || !from || !document.startViewTransition) { change(); return; }
  from.style.viewTransitionName = 'pick';
  const done = document.startViewTransition(() => {
    from.style.viewTransitionName = ''; wall.sig = ''; wall.drop = false;
    try { change(); } finally { wall.drop = true; }
    const to = wall.items[0]; if (to) to.style.viewTransitionName = 'pick';
  });
  done.ready.catch(() => {});   // 화면 크기가 바뀌면 브라우저가 움직임만 건너뛴다 — 단계는 이미 넘어가 있다
  done.finished.catch(() => {}).then(() => { for (const el of $$('#wall .p')) el.style.viewTransitionName = ''; });
}

/* ---------- 배경지, 보정, 사진 받는 날 ---------- */
export const bgPhoto = (key, L) => (BY_BG[key] ? `<figure class="bg-photo"><div class="print">${img(BY_BG[key], '96px')}</div><figcaption>${esc(L.bgPhoto)}</figcaption></figure>` : '');

const SPOTS = {   // 사진 위 표시 자리(%): 피부, 머리카락, 옷 — [가운데x, 가운데y, 반지름x, 반지름y]
  prof: ['250108_35304f_01', [47, 37, 9, 6], [57, 18, 18, 6], [67, 72, 17, 11]],
  baby: ['260714_7c1861_02', [29, 47, 7, 4], [29, 40, 11, 4], [37, 62, 14, 9]],
  stud: ['240316_2fec6b_02', [46, 58, 10, 5], [63, 21, 16, 6], [82, 55, 14, 11]],
  sib: ['250830_804229_01', [39, 43, 8, 4], [72, 36, 11, 4], [24, 62, 15, 9]],
  snap: ['260706_6d7a3d_04', [38, 49, 6, 4], [72, 51, 9, 5], [72, 72, 14, 10]],
  wed: ['260923_45f98c_02', [41, 44, 6, 4], [78, 52, 7, 5], [44, 60, 14, 9]],
  famevt: ['260923_45f98c_02', [41, 44, 6, 4], [78, 52, 7, 5], [44, 60, 14, 9]]
};
let retKey = '';
export function syncRetouch(box, key, L, lang, note) {
  const spot = SPOTS[key], sig = spot ? `${key}|${lang}|${note}` : '';
  if (!box || sig === retKey) return;
  retKey = sig; box.hidden = !spot; if (!spot) { box.innerHTML = ''; return; }
  const at = ([x, y, rx, ry], i) => pen('ring', `data-m="${i}" style="left:${x - rx}%;top:${y - ry}%;width:${2 * rx}%;height:${2 * ry}%"`);
  box.innerHTML = `<h3>${esc(L.retH)}</h3><div class="ret"><div class="print">${img(spot[0], '(max-width: 599px) 42vw, 260px')}${spot.slice(1).map(at).join('')}${pen('loop', 'data-m="3"')}</div>
    <ul>${L.retItems.map(([a, b], i) => `<li><button type="button" data-m="${i}"><b>${esc(a)}</b><span>${esc(b)}</span></button></li>`).join('')}</ul></div>
    <p class="fine">${esc(L.wish)}</p><p class="fine">${esc(note || L.notIn)}</p>`;
  const pens = $$('.pen', box);
  const show = (i) => { box.dataset.on = i; stroke(pens[i]); };
  for (const b of $$('button', box)) { b.addEventListener('click', () => show(b.dataset.m)); b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && box.dataset.on !== b.dataset.m) show(b.dataset.m); }); }
  delete box.dataset.on;
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); pens.forEach((p, i) => stroke(p, 250 + i * 340)); } }, { threshold: 0.45 });
  io.observe($('.ret', box));
}

/* plan: { key, when, place, map, est{all,from,to,by}|null, same 당일수령, count, fee 급행요금 글자|'', on 급행선택, title·before 완료 화면에서 앞에 붙는 줄 } */
const ICON = {
  cam: 'M4 11h9l4-6h14l4 6h9v25H4ZM24 14.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17',
  mail: 'M4 8h40v26H4ZM4 9l20 15L44 9',
  bank: 'M4 15 24 5l20 10ZM9 19v12M19 19v12M29 19v12M39 19v12M4 35h40'
};
export const icon = (name) => `<svg viewBox="0 0 48 40" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;

export function planHtml(L, plan) {
  const row = (pic, [name, big, small], cls = '') => `<li class="${cls}"><span class="pic">${pic}</span><div><b>${esc(name)}</b>${big ? `<strong>${esc(big)}</strong>` : ''}${small ? `<span>${small}</span>` : ''}</div></li>`;
  const rows = [...(plan.before || []).map(([name, line]) => row(icon(name), line.length === 2 ? [line[0], '', esc(line[1])] : [line[0], line[1], esc(line[2])])), row(icon('cam'), [L.shoot, plan.when, `${esc(plan.place)}${plan.map ? ` <a href="${esc(plan.map)}" target="_blank" rel="noreferrer">${esc(L.map)}</a>` : ''}`], 'go')];
  if (plan.est) {
    const e = plan.est;
    if (e.all) rows.push(row(sheet(plan.key), [L.all[0], L.all[1](e.all), esc(L.all[2])]), row(sheet(plan.key, true), [L.pick[0], L.pick[1], esc(L.pick[2])]), row(stack(plan.key, plan.count), [L.fin[0], e.by ? L.finBy(e.by) : L.fin[1](e.from, e.to), esc(L.fin[2])], 'end'));
    if (e.pre) rows.splice(rows.length - (e.all ? 3 : 0), 0, row(stack(plan.key, 3), L.film.pre.map((t, i) => (i === 2 ? esc(t) : t))));   // 미리보기는 촬영한 날 저녁 — 원본보다 먼저다
    if (e.video) rows.push(row(`<i class="reel${e.way === 'portrait' ? ' tall' : ''}"></i>`, [L.film.plan[0], L.film.plan[1](e.video), esc(L.film.plan[2])], 'end'));
    if (e.reel) rows.push(row('<i class="reel tall"></i>', [L.film.reel[0], L.film.plan[1](e.reel), esc(L.film.reel[1])], 'end'));
  }
  const more = plan.est ? '' : `<p class="fine">${esc(plan.same ? L.passPlan : L.agreePlan)}</p>`;
  const express = plan.est && plan.fee ? `<label class="express"><input type="checkbox" id="planExpress"${plan.on ? ' checked' : ''}><span><b>${esc(L.express[0])}</b>${esc(L.express[1])}</span><b>+${esc(plan.fee)}</b></label>` : '';
  return `<h3>${esc(plan.title || L.planH)}</h3><ol class="plan">${rows.join('')}</ol>${more}${express}`;
}

/* ---------- 휴대폰의 '뒤로'는 앞 단계로 간다 ----------
   예전엔 뒤로 밀면 예약 화면 전체를 떠나 고른 것이 다 사라졌다. 앞으로 갈 때마다 기록을 하나씩 남긴다. */
export function trackSteps(goTo) {
  let shown = 1, popping = false;
  const mark = (how, step, root) => { try { window.history[how]({ bk: step, root }, ''); } catch { /* 기록을 못 남겨도 예약은 된다 */ } };
  window.addEventListener('popstate', (event) => {
    const to = event.state?.bk || 1;
    if (to === shown) { window.history.back(); return; }   // 화면 안의 '변경'으로 이미 와 있는 단계 — 헛걸음을 한 번 건너뛴다
    popping = true;
    try { goTo(to); } finally { popping = false; }
    mark('replaceState', shown, event.state?.root);
  });
  return {
    step(now) {
      if (now === shown) return;
      const first = !window.history.state?.bk && !navigator.userActivation?.hasBeenActive;   // 홈페이지에서 촬영을 정하고 온 첫 화면(?g=) — 뒤로 가면 홈페이지다
      if (!popping) mark(now > shown && !first ? 'pushState' : 'replaceState', now, first || (now < shown && window.history.state?.root));
      shown = now;
    },
    back(fallback) { const now = window.history.state; if (now?.bk === shown && shown > 1 && !now.root) window.history.back(); else fallback(); }
  };
}
