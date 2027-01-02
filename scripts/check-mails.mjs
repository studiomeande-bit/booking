#!/usr/bin/env node
/**
 * check-mails.mjs — 손님께 나가는 메일 71가지(한·독·영 213통)의 글과 배선 (2027-01, 사장님 "안내메일 디자인 및 발송내용도 수정할것")
 *
 * 왜: 메일은 보내 봐야 보이는데, 시험 삼아 손님께 보낼 수는 없다. 그래서 진짜 Code.gs 를 가짜 구글 서비스 위에서 돌려
 *   전부 뽑아 낸다(scripts/lib/mail-preview.cjs). 눈으로 보려면 `node scripts/lib/mail-preview.cjs <폴더>` 뒤 index.html.
 *
 * 보는 것: ① 경우마다 꼭 한 통 ② 글 규칙(이모지·느낌표·긴 줄표·날것 날짜·섞인 한국어·독일어 첫 글자) ③ 틀·링크
 *   ④ 사이트 안내문과 같은 글 ⑤ 내부 메모·수신 거부 표식이 새지 않음 ⑥ 수신 거부 ⑦ 홈스냅 주소
 *   ⑦-2 여권 나라 구성·행사 장소 안내 ⑧ 옛 견적 문구 갱신·손으로 고친 글 보존 ⑨ ERP 인보이스 글 = 서버 글 ⑩ 자동화가 읽는 제목
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), CODE = join(ROOT, 'appscript', 'Code.gs');
const V = createRequire(import.meta.url)('./lib/mail-preview.cjs'), read = (p) => readFileSync(join(ROOT, p), 'utf8');
let fail = 0, count = 0;
const ok = (c, label, got) => { count++; if (c) return; fail++; console.error(`  ✗ ${label}${got === undefined ? '' : ` — ${String(typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 300)}`}`); };
const LANGS = ['ko', 'de', 'en'], { mails, problems } = V.run(CODE);

// ── ① 경우마다 세 언어로 꼭 한 통 ──
ok(!problems.length, '메일이 안 나가거나 두 통 나가는 경우', problems.slice(0, 3));
ok(mails.length === V.cases.length * 3, '경우 × 세 언어', mails.length);

// ── ② 글 규칙. 법이 정한 수신 확인은 접수 시각을 초까지, 철회 안내의 인용은 동의 시각을 그대로 싣는다 ──
const PARTNER = /가온테이블|라온 블루멘/g;   // 업체가 스스로 쓰는 이름
const find = (re, s) => { const m = s.match(re); return m && s.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\n/g, '⏎'); };
for (const m of mails) {
  const at = `${m.key} ${m.lang}`, t = `${m.subject}\n${V.text(m.html)}`, own = t.replace(/(예약하실 때|주문하실 때|bei der (?:Buchung|Bestellung) am|When (?:booking|ordering)) ?\(?\d{4}-\d\d-\d\d \d\d:\d\d/g, '$1');
  const no = (re, label, s = t) => { const hit = find(re, s); ok(!hit, `${at}: ${label}`, hit || ''); };
  no(/\p{Extended_Pictographic}/u, '이모지'); no(/[!！]/, '느낌표'); no(/[—―]/, '긴 줄표'); no(/undefined|NaN|\bnull\b|\[object/, '빈 값');
  if (m.key !== 'withdrawal') no(/\b20\d\d-\d\d-\d\d\b/, '날것 날짜', own);
  if (m.lang === 'ko') { no(/선생님|고객님/, '호칭'); no(/€[\d.,]+(?:을|를|은|는|이|가)(?![가-힣])/, '금액 바로 뒤 조사'); }
  else no(/[가-힣]/, '한국어가 섞임', t.replace(PARTNER, ''));
  if (m.lang === 'de') { no(/€\s?\d/, '독일어 금액은 15 €'); const l = V.text(m.html).split('\n'), i = l.findIndex((s) => /^Guten Tag\b.*,$/.test(s)); ok(i > -1 && (m.key === 'reply' || !/^[A-ZÄÖÜ]/.test(l[i + 1]) || /^(Sie|Ihr|Ihre|Ihren)\b/.test(l[i + 1])), `${at}: 인사 다음 첫 글자는 소문자`, l[i + 1]); }
  if (m.lang === 'en') no(/\d\s?€/, '영어 금액은 €15');

  // ── ③ 틀과 링크 ──
  const h = m.html, links = [...h.matchAll(/href="([^"]*)"/g)].map((x) => x[1].replace(/&amp;/g, '&'));
  ok(h.startsWith(`<!DOCTYPE html><html lang="${m.lang}">`) && h.includes('/mail/logo.png') && h.includes('/impressum/') && h.includes('/datenschutz/'), `${at}: 공통 틀(로고·법정 링크)`);
  ok(links.every((u) => /^(https:\/\/|mailto:|tel:)/.test(u) && !/undefined|null/.test(u)), `${at}: 링크 주소`, links.filter((u) => !/^(https:\/\/|mailto:|tel:)/.test(u)));
  for (const u of links) { const q = u.match(/^https:\/\/booking\.studio-mean\.com\/\?(?:.*&)?lang=(\w+)/); if (q) ok(q[1] === m.lang, `${at}: 예약 화면 언어`, u); }
  ok(h.length < 60000, `${at}: 크기(지메일은 102KB 에서 자른다)`, h.length);
}
for (const c of V.cases) { const t = new Set(mails.filter((m) => m.key === c.key).map((m) => m.type)); ok(t.size === 1, `${c.key}: 발송 기록의 유형이 언어마다 다르다`, [...t]); }

// ── ④ 사이트와 같은 글 ──
const box = V.fresh(CODE).box, same = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, [a, b]);
const { BEFORE } = await import('data:text/javascript,' + encodeURIComponent(read('frontend/booking/status/text.js')));
same(box.MAIL_BEFORE_, BEFORE, '촬영 전 안내 = 예약 확인 페이지(status/text.js)');
const pick = read('frontend/select/pickup/pickup.js').match(/^ {2}address: (\{.*\}),$/m), door = pick && new Function(`return ${pick[1]}`)();
for (const l of LANGS) ok(door && box.MAIL_DOOR_[l] === door[l], `찾아오는 길(${l}) = 수령 시간 페이지(pickup.js)`, [box.MAIL_DOOR_[l], door && door[l]]);
const land = [...read('frontend/booking/wall.js').matchAll(/land: (\{[^}]*\})/g)].map((m) => new Function(`return ${m[1]}`)()), rest = (s) => s.replace(/^[^.,:]+[,:]\s*/, '').toLowerCase();
LANGS.forEach((l, i) => ['KR', 'DE', 'US', 'any'].forEach((k) => ok(land[i] && rest(box.MAIL_LAND_[k][l]) === (k === 'any' ? land[i][k].toLowerCase() : rest(land[i][k])), `여권 나라 안내(${k} ${l}) = 예약 화면(wall.js)`, [box.MAIL_LAND_[k][l], land[i] && land[i][k]])));

// ── ⑤⑥⑦ 내부 메모, 수신 거부, 홈스냅 ──
const TO = V.TO, one = (fn, L = 'ko') => { const b = V.fresh(CODE); fn(b, L); return b.sent.filter((m) => m.to === TO); };
const book = (b, L, o) => { const r = b.row(b.box.BOOKING_COL, { 예약일시: '2027-01-15 14:30', 상태: '확정됨', 고객명: V.N[L], 이메일: TO, 언어: L, 촬영종류: 'stud', 상품: '스튜디오 Plus', 인원: '3', 총결제액: '240€', 계약금: '50€', 잔금: '190€', 캘린더ID: 'ev1', 확정일시: '2027-01-05 09:40:00', ...o }); b.S.booking.d.push(r); return r; };
const INNER = '[금액정정 2027-01-03] 260→240€ 사유: 재방문 (agent)\n[안내메일 그만] 5월에 답장으로 요청', WISH = '창가 쪽 사진을 남기고 싶어요';
for (const L of LANGS) {
  const [m] = one((b) => { book(b, L, { 요청사항: `${WISH}\n${INNER}` }); b.box.sendConfirmEmail_(V.N[L], TO, L, 'stud', 'Studio Plus', 240, '2027-01-15 14:30', null, [], 50, 190, 'ev1', { rowIndex: 2, productName: '스튜디오 Plus', memo: `${WISH}\n${INNER}`, people: '3' }); }, L);
  const all = m ? V.text(m.htmlBody) + (m.attachments || []).map((a) => a.getDataAsString().replace(/\r\n /g, '')).join('') : '';
  ok(all.includes(WISH) && !/금액정정|안내메일|agent|답장으로 요청/.test(all), `확정 메일(${L}): 요청은 남고 내부 메모는 없다`);
}
const thanks = (memo) => one((b, L) => { book(b, L, { 상태: '작업완료', 예약일시: '2027-01-02 10:00' }); if (memo) book(b, L, { 상태: '작업완료', 예약일시: '2026-03-02 10:00', 요청사항: memo, 이메일: TO.toUpperCase() }); b.box.sendPostShootFollowupEmails_(); }).length;
same([thanks(''), thanks('[안내메일 그만]'), thanks('둘째 줄\n[안내 메일 그만] 답장으로 요청')], [1, 0, 0], "감사 메일: 어느 예약이든 '[안내메일 그만]' 이 있으면 그 손님께 보내지 않는다");
const pass = (memo) => one((b, L) => { book(b, L, { 상태: '촬영완료', 예약일시: '2027-01-05 09:30', 촬영종류: 'pass', 상품: '여권/비자', 요청사항: memo }); b.box.resolvePassportDeliveryFolder_ = () => ({ ok: true, url: 'https://drive.google.com/drive/folders/PASS', name: 'x', permissionStats: { folders: 1, files: 4 } }); b.box.sendPassportPhotosAdmin('t', 2, {}); }).map((m) => /리뷰/.test(m.htmlBody));
same([pass(''), pass('[안내메일 그만]')], [[true], [false]], '여권사진 전달은 언제나 나가고, 그만을 원한 손님께는 리뷰 부탁만 뺀다');
const home = mails.filter((m) => m.key === 'confirmHome');
ok(home.length === 3 && home.every((m) => V.text(m.html).includes('Musterweg 1, 61440 Oberursel')), '홈스냅: 손님 집이 오버우어젤이어도 주소가 사라지지 않는다');
same([box.isHomeAddress_('Musterweg 1, 61440 Oberursel', true), box.isHomeAddress_('Holzweg-Passage 3, 61440 Oberursel', true), box.isHomeAddress_('Musterweg 1, 61440 Oberursel', false)], [true, false, false], '스튜디오 주소와 손님 집을 가린다');

// ── 여권: 계산용 토큰 대신 읽을 수 있는 줄. 손님 말은 한 글자도 사라지지 않는다 ──
same(LANGS.map((l) => box.passMemoForCustomer_('[국가별 신청] 2명:한국+독일, 1명:베트남\n창가', l)), ['2명: 한국 + 독일\n1명: 베트남\n창가', '2 Personen: Südkorea + Deutschland\n1 Person: 베트남\n창가', '2 people: South Korea + Germany\n1 person: 베트남\n창가'], '여권 나라 구성(언어별)');
same(['[국가별 신청] 1명:한국', '[국가별 신청] 1명:기타 창가', '앞 [국가별 신청] 1명:독일+한국 뒤\n둘째', '[국가별 신청] 1명:독일용 사진', '[국가별 신청] 2명:독일, 창가, 벽', '창가'].map((m) => box.passMemoForCustomer_(m, 'ko')), ['', '창가', '앞\n뒤\n둘째', '1명: 독일용\n사진', '2명: 독일\n창가, 벽', '창가'], '여권 나라 구성(같은 줄에 이어진 말)');
for (const m of mails) ok(!/국가별 신청/.test(`${V.text(m.html)}${m.files.map((f) => f.text).join('')}`), `${m.key} ${m.lang}: 계산용 토큰이 보인다`);
for (const m of mails.filter((x) => x.key === 'confirmPass3')) ok({ ko: /2명: 한국 \+ 독일\n1명: Kanada/, de: /2 Personen: Südkorea \+ Deutschland\n1 Person: Kanada/, en: /2 people: South Korea \+ Germany\n1 person: Kanada/ }[m.lang].test(V.text(m.html)), `여권 세 분(${m.lang}): 나라 구성 줄`);

// ── 만나는 곳: 행사는 먼저 가서 준비하고, 야외 촬영만 10분 전에 만난다 ──
const TEN = /10분 전|10 Minuten vor|10 minutes before/, SETUP = /도착해 준비하겠습니다|bereiten alles vor|before the start to set up/;
for (const m of mails.filter((x) => ['confirmBiz', 'confirmCity', 'confirmWed'].includes(x.key))) { const t = V.text(m.html), work = m.key === 'confirmBiz'; ok(SETUP.test(t) === work && TEN.test(t) === !work, `${m.key} ${m.lang}: ${work ? '행사 장소' : '만나는 곳'} 안내`); }
for (const l of LANGS) for (const g of ['biz', 'other', 'snap', 'wed']) { const t = box.getDirectionHtml_(l, { itemGroup: g, location: 'Römerberg, Frankfurt' }).replace(/<[^>]+>/g, ''), work = g === 'biz' || g === 'other'; ok(SETUP.test(t) === work && TEN.test(t) === !work, `오시는 길(${g} ${l})`, t); }

// ── 계약금 기한: 촬영이 먼저 오면 날짜도 '자동 취소' 도 적지 않는다(그 예약은 자동취소되지 않는다) ──
const BEFORE_SHOOT = { ko: /촬영 전까지/, de: /vor Ihrem Termin/, en: /before your session/ }, CANCEL = { ko: /자동으로 취소/, de: /automatisch storniert/, en: /canceled automatically/ };
for (const m of mails.filter((x) => ['confirm', 'confirmSoon', 'depAsk', 'depAskSoon'].includes(x.key))) {
  const t = `${m.subject}\n${V.text(m.html)}`, soon = /Soon$/.test(m.key);
  ok(BEFORE_SHOOT[m.lang].test(t) === soon && CANCEL[m.lang].test(t) === !soon && /IBAN/.test(t), `${m.key} ${m.lang}: ${soon ? '날짜 대신 촬영 전까지' : '날짜와 자동 취소 안내'}`);
}
{
  const { box } = V.fresh(CODE);
  same(['2027-01-16', '2027-01-17', '2027-01-15', ''].map((shoot) => box.depositCancelDay_('2027-01-15', shoot)), ['', '2027-01-16', '', '2027-01-16'], '자동취소일 = 기한 다음 날. 촬영 날이거나 지난 뒤면 없다');
}

// ── ⑧ 견적: 시트에 남은 옛 자동 문구는 새 글로, 사장님이 고친 글은 그대로 ──
const OLD = {
  ko: '안녕하세요 김하늘님,\n\n요청 주신 내용을 바탕으로 견적서를 첨부드립니다.\n• 견적번호: AN-270003\n• 총 금액(부가세 포함): €714.00\n• 유효기한: 2027-02-04\n\n내용 확인 후 진행 의사를 회신 주시면 빠르게 일정 확정을 도와드리겠습니다. 문의사항은 언제든 편하게 연락 주세요.\n\nStudio mean',
  de: 'Guten Tag, Lena Hoffmann,\n\nanbei senden wir Ihnen unser Angebot gemäß Ihrer Anfrage.\n• Angebotsnummer: AN-270003\n• Gesamtbetrag (inkl. 19% MwSt.): €714.00\n• Gültig bis: 2027-02-04\n\nFür eine Beauftragung genügt eine kurze Rückmeldung — wir stimmen den Termin dann umgehend mit Ihnen ab. Bei Fragen stehen wir Ihnen gerne zur Verfügung.\n\nMit freundlichen Grüßen\nStudio mean',
  en: 'Hello Emma Carter,\n\nPlease find our quotation attached based on your request.\n• Quotation No.: AN-270003\n• Total (incl. 19% VAT): €714.00\n• Valid until: 2027-02-04\n\nIf you wish to proceed, a short reply is all we need — we will arrange the schedule right away. Feel free to reach out with any questions.\n\nBest regards,\nStudio mean',
};
const quote = (L, body, subject = '') => one((b) => b.box._sendQuoteEmailInternal_(b.S.quote, 2, { number: 'AN-270003', name: V.N[L], email: TO, lang: L, total: 714, validUntil: '2027-02-04', pdfFileId: 'p', mailSubject: subject, mailBody: body }, subject, body), L)[0];
for (const L of LANGS) {
  ok(box.isOldQuoteMail_(OLD[L]) && box.isOldQuoteMail_(OLD[L].replace(/\n/g, '\r\n')), `옛 견적 문구를 알아본다(${L})`);
  ok(!box.isOldQuoteMail_(OLD[L].replace('Studio mean', '추신\nStudio mean')) && !box.isOldQuoteMail_(''), `손으로 고친 글은 옛 문구가 아니다(${L})`);
  const m = quote(L, OLD[L]), mine = quote(L, `${OLD[L]}\n\nP.S. Parkplatz im Hof.`);
  ok(m && !/•|—/.test(V.text(m.htmlBody)) && V.text(m.htmlBody).includes(L === 'de' ? '714,00 €' : '€714.00'), `견적(${L}): 옛 문구 대신 새 글이 나간다`, m && V.text(m.htmlBody));
  ok(mine && mine.htmlBody.includes('Parkplatz im Hof'), `견적(${L}): 사장님이 덧붙인 글은 나간다`);
}

// ── ⑨ ERP 창이 미리 채우는 인보이스 글 = 서버 글 ──
const admin = read('appscript/AdminV2.html'), fn = admin.slice(admin.indexOf('function buildInvoiceMailDefaults('), admin.indexOf('\n}\n', admin.indexOf('function buildInvoiceMailDefaults(')) + 2);
const erp = new Function('normalizeInvoiceCustomerNameForInvoice', `${fn}; return buildInvoiceMailDefaults;`)((s) => s);
for (const total of [240, 1190.5]) same(erp('de', 'Lena Hoffmann', 'STMIN-270012', total), { ...box.buildInvoiceEmailDefaults_({ name: 'Lena Hoffmann', number: 'STMIN-270012', items: [{ qty: 1, unitGross: total }], total }, 'de') }, `ERP 인보이스 메일 글 = 서버 글(${total})`);

// ── ⑩ 자동화가 제목으로 알아보는 메일 ──
for (const k of ['lead', 'consult']) for (const m of mails.filter((x) => x.key === k)) ok(box.INQUIRY_AUTO_MAIL_RE_.test(m.subject), `${k} ${m.lang}: 답장 여부를 가리는 자동 메일 제목`, m.subject);
const WORD = { chosen: ['셀렉 접수 완료', 'Fotoauswahl erhalten', 'Selection Received'], chosenEdit: ['셀렉 수정 접수', 'Fotoauswahl aktualisiert', 'Selection Updated'] };
for (const k in WORD) LANGS.forEach((l, i) => { const m = mails.find((x) => x.key === k && x.lang === l); ok(m && m.subject.includes(WORD[k][i]) && m.subject.includes(V.N[l]) && read('appscript/Code.gs').split(WORD[k][i]).length > 2, `${k} ${l}: 아침 점검이 찾는 제목`, m && m.subject); });

if (fail) { console.error(`\n✗ 손님 메일 검사 실패 ${fail}건 / ${count}건`); process.exit(1); }
console.log(`✓ 손님 메일 ${mails.length}통 — 글 규칙·틀·사이트와 같은 안내·내부 메모·수신 거부·견적·인보이스·제목 (${count}건)`);
