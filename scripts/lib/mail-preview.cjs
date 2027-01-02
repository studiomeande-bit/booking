/* mail-preview.cjs — 손님께 나가는 메일 전부를 그려 본다. 진짜 Code.gs 를 가짜 구글 서비스 위에서 돌리고, 밖으로 나가는 것은 없다.
 * 손님 이름·주소·금액은 지어낸 것이다. 새 메일을 만들면 아래 add() 에 한 줄 더한다. scripts/check-mails.mjs 가 이 목록으로 검사한다.
 *   node scripts/lib/mail-preview.cjs <나갈 폴더> [key,key] [ko,de,en]   → <key>_<언어>.html 과 index.html */
process.env.TZ = 'Europe/Berlin';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const NOW = Date.parse('2027-01-05T10:00:00+01:00');   // 화요일
const CODE = path.join(__dirname, '..', '..', 'appscript', 'Code.gs');
/* 상품설정 시트에서 이 목록에 필요한 줄만(2027-01) */
const PRODUCTS = [
  ["sb", "stud", "group", "스튜디오 Basic", "Studio Basic", "Studio Basic", 170, 30, 15],
  ["sp", "stud", "group", "스튜디오 Plus", "Studio Plus", "Studio Plus", 240, 60, 15],
  ["pb", "prof", "single", "프로필 Basic", "Profile Basic", "Profil Basic", 65, 15, 15],
  ["pbus", "prof", "single", "프로필 Business", "Profile Business", "Profil Business", 115, 30, 15],
  ["pass", "pass", "passport", "여권/비자", "Passport/Visa", "Passfoto/Visum", 30, 15, 0],
  ["bd", "stud", "group", "백일·돌 베이직", "100 Days & 1st Birthday Basic", "100 Tage & 1. Geburtstag Basic", 270, 45, 30],
  ["op", "snap", "snap", "야외/홈스냅 Plus", "Outdoor/Home Plus", "Outdoor/Home Plus", 220, 60, 15],
  ["hd", "snap", "snap", "하이델베르크 스냅", "Photo Shoot in Heidelberg", "Fotoshooting in Heidelberg", 490, 180, 15],
  ["wp", "wed", "single", "프리웨딩 Plus", "Pre-Wedding Plus", "Pre-Wedding Plus", 650, 240, 60],
  ["evp", "biz", "custom", "행사/이벤트 사진촬영 (상담 견적)", "Event Photo (Custom Quote)", "Event Foto (Angebot)", 0, 60, 15]
].map(([id, g, t, nameKo, nameEn, nameDe, p, d, prep]) => ({ id, g, t, nameKo, nameEn, nameDe, p, d, prep }));
const p2 = (n) => String(n).padStart(2, '0');
function fmt(d, tz, f) {
  const o = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  const w = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[o.weekday];
  return String(f).replace(/'([^']*)'|yyyy|yy|MM|dd|HH|mm|ss|EEEE|EEE|E|u|M(?!a)|d(?!a)|Z/g, (m, q) => q !== undefined ? q : ({ yyyy: o.year, yy: o.year.slice(2), MM: o.month, dd: o.day, HH: o.hour, mm: o.minute, ss: o.second, EEE: o.weekday, E: o.weekday, EEEE: o.weekday, u: String(w), M: String(+o.month), d: String(+o.day), Z: '+0100' })[m]);
}
class Sheet {
  constructor(name, headers) { this.name = name; this.d = [headers.slice()]; this.w = headers.length; }
  getName() { return this.name; } getLastRow() { return this.d.length; } getLastColumn() { return this.w; } getMaxRows() { return 1000; } getMaxColumns() { return this.w; } getSheetId() { return 1; }
  getParent() { return this.ss; } getDataRange() { return this.getRange(1, 1, this.d.length, this.w); } appendRow(r) { this.d.push(r.slice()); return this; } insertColumnAfter() { return this; } insertColumnsAfter() { return this; } setFrozenRows() { return this; } deleteRow(i) { this.d.splice(i - 1, 1); } hideSheet() {} getFilter() { return null; } setColumnWidth() { return this; } setColumnWidths() { return this; }
  getRange(r, c, h = 1, w = 1) {
    if (typeof r === 'string') { r = 1; c = 1; }
    const s = this, cell = (i, j) => { const v = (s.d[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; };
    const g = { getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cell(i, j))), getValue: () => cell(0, 0), getDisplayValue: () => String(cell(0, 0)), getDisplayValues: () => g.getValues().map((x) => x.map(String)), getFormulas: () => g.getValues().map((x) => x.map(() => '')), getFormula: () => '',
      setValue: (v) => { (s.d[r - 1] = s.d[r - 1] || [])[c - 1] = v; return g; }, setValues: (vv) => { vv.forEach((row, i) => row.forEach((v, j) => { (s.d[r - 1 + i] = s.d[r - 1 + i] || [])[c - 1 + j] = v; })); return g; }, clearContent: () => g, getRow: () => r, getColumn: () => c, getSheet: () => s, getNote: () => '', getBackground: () => '' };
    return new Proxy(g, { get: (t, k) => (k in t ? t[k] : () => g) });
  }
}
const any = (name) => { const f = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : f), apply: () => f }); return f; };
function load(file) {
  const sent = [], logs = [], cache = {}, props = { ACTION_SECRET: 'x'.repeat(40), ACTION_LINK_SECRET: 'x'.repeat(40) };
  const blob = (b, type, name) => ({ _b: b, type, name, getName: () => name, getBytes: () => [...Buffer.from(String(b))], getContentType: () => type, getDataAsString: () => String(b), setName(n) { this.name = n; return this; }, getAs() { return this; }, copyBlob() { return this; } });
  const folder = (id, name) => ({ getId: () => id, getName: () => name, getUrl: () => 'https://drive.google.com/drive/folders/' + id, getFiles: () => { let n = 8; return { hasNext: () => n > 0, next: () => { n--; return { getName: () => `DSC_${n}.jpg`, getMimeType: () => 'image/jpeg', getId: () => 'f' + n }; } }; }, getFolders: () => ({ hasNext: () => false }), setSharing() { return this; }, getSharingAccess: () => 'ANYONE_WITH_LINK', getSharingPermission: () => 'VIEW', getParents: () => ({ hasNext: () => false }) });
  const pdf = (n) => ({ getBlob: () => blob('PDF', 'application/pdf', n), getAs: () => blob('PDF', 'application/pdf', n), getId: () => 'pdf1', getUrl: () => 'https://drive.google.com/file/d/pdf1', getName: () => n, setTrashed() {} });
  const html = (h) => { const o = { _h: h, getContent: () => h, setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o, append: () => o }; return o; };
  const box = { console, Logger: { log: (m) => logs.push(String(m)) },
    Utilities: { formatDate: (d, tz, f) => fmt(d, tz, f), newBlob: blob, sleep() {}, getUuid: () => 'uuid-1', base64Encode: (b) => Buffer.from(b).toString('base64'), base64Decode: (s) => [...Buffer.from(String(s), 'base64')], base64EncodeWebSafe: (b) => Buffer.from(Array.isArray(b) ? Uint8Array.from(b.map((x) => x & 255)) : String(b)).toString('base64url'), computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', String(k)).update(String(v)).digest()], computeDigest: (a, v) => [...crypto.createHash('sha256').update(String(v)).digest()], DigestAlgorithm: { SHA_256: 1, MD5: 2 }, Charset: { UTF_8: 1 }, formatString: (f, ...a) => a.reduce((s, x) => s.replace(/%s/, x), f) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, setProperties() {}, getProperties: () => props, deleteProperty: (k) => { delete props[k]; } }), getUserProperties: () => any(), getDocumentProperties: () => any() },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; }, getAll: () => ({}), putAll() {}, removeAll() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {}, hasLock: () => true }) },
    MailApp: { sendEmail: (o) => sent.push(o), getRemainingDailyQuota: () => 500 }, GmailApp: any(), CalendarApp: any(), UrlFetchApp: { fetch: () => { throw new Error('막힘: 바깥 요청'); } }, LanguageApp: { translate: () => '(번역)' },
    HtmlService: { createHtmlOutput: html, createTemplate: any(), XFrameOptionsMode: {} }, ContentService: any(), Session: any(), ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/LIVE/exec' }), getProjectTriggers: () => [] }, MimeType: { PDF: 'application/pdf' },
    DriveApp: { getFolderById: (id) => folder(id, 'f'), getFileById: () => pdf('dokument.pdf'), Access: {}, Permission: {} }, SpreadsheetApp: { flush() {}, openById: () => ss, getActiveSpreadsheet: () => ss } };
  const sheets = {}, ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = new Sheet(n, [''])), getId: () => 'ss', getSheets: () => Object.values(sheets), toast() {} };
  vm.createContext(box);
  vm.runInContext(`{const R=Date;globalThis.Date=class Date extends R{constructor(...a){if(a.length)super(...a);else super(${NOW});}static now(){return ${NOW};}};}`, box);
  const src = fs.readFileSync(file, 'utf8').replace(/^const /gm, 'var ').replace(/^let /gm, 'var ');
  vm.runInContext(src, box, { filename: 'Code.gs' });
  const C = box.CONFIG, mk = (n, h) => { const s = new Sheet(n, h); s.ss = ss; sheets[n] = s; return s; };
  const S = { booking: mk(C.BOOKING_SHEET, C.BOOKING_HEADERS), select: mk(box.SELECT_SHEET_NAME, box.SELECT_HEADERS), wait: mk(box.WAITLIST_SHEET_NAME, box.WAITLIST_HEADERS), print: mk(C.PRINT_SHEET, C.PRINT_HEADERS), invoice: mk(C.INVOICE_SHEET, box.INVOICE_HEADERS), quote: mk(C.QUOTE_SHEET, box.QUOTE_HEADERS), gut: mk(C.GUTSCHEIN_SHEET, box.GUTSCHEIN_HEADERS), contract: mk('계약서', box.CONTRACT_HEADERS), prep: mk(box.PREP_SHEET_NAME, box.PREP_HEADERS), thread: mk(C.THREAD_SHEET, box.THREAD_HEADERS), log: mk(C.MESSAGE_LOG_SHEET, box.MESSAGE_LOG_HEADERS) };
  const bundle = { ss, bookingSheet: S.booking, printSheet: S.print, invoiceSheet: S.invoice, quoteSheet: S.quote, messageLogSheet: S.log, threadSheet: S.thread, walkinSheet: mk(C.WALKIN_SHEET, C.WALKIN_HEADERS), settingsSheet: mk(C.SETTINGS_SHEET, ['k', 'v']) };
  const partners = mk(C.PARTNER_SHEET, box.PARTNER_HEADERS); partners.d.push(...box.PARTNER_SEED_ROWS);
  Object.assign(box, { ensureSheets_: () => bundle, getDbSheet: () => S.booking, ensureSelectSheet_: () => S.select, ensureWaitlistSheet_: () => S.wait, getGutscheinSheet_: () => S.gut, getContractSheet_: () => S.contract, assertAdmin_() {}, getCachedProducts_: () => PRODUCTS, getPromoProducts_: () => [], getSettingsMap_: () => box.__set, __set: { same_day_return_discount_rate: '10', return_discount_rate: '10', BOOKING_SITE_URL: 'https://booking.studio-mean.com' },
    readLegacyVisitsByName_: () => ({}), sendSms_() {}, deleteBookingCalendarEventById_: () => true, deletePhotoScheduleCopyForRow_() {}, cleanupBookingExtraDayEvents_() {}, bumpCalCacheVer_() {}, shareFolderViewByLink_() {}, translateToKo_: () => '', recordPartnerImpression_() {}, resolveConfirmCalendarTimeInfo_: (t, g, p, e, d) => { const s = box.parseDateSafe_(t).obj; return { start: s, end: new Date(+s + 60 * 6e4), location: (d && d.location) || '' }; },
    createInvoicePdf_: () => ({ fileId: 'p', url: 'https://x' }), createQuotePdf_: () => ({ fileId: 'p', url: 'https://x' }), createGutscheinPdf_: () => ({ fileId: 'p', url: 'https://x' }), _persistContractPdf_: () => ({ fileId: 'p', url: 'https://x' }),
    ensurePartnerSheet_: () => partners });
  const row = (col, o) => { const r = Array(Object.keys(col).length).fill(''); for (const k in o) { if (col[k] == null) throw new Error('없는 칸 ' + k); r[col[k]] = o[k]; } return r; };
  return { box, S, sent, logs, cache, props, row, folder };
}
exports.load = load;

/* ===== 메일이 나가는 경우 전부 ===== */
const N = { ko: '김하늘', de: 'Lena Hoffmann', en: 'Emma Carter' }, TO = 'kunde@example.test';
const SAY = { ko: '첫째가 낯을 조금 가립니다. 창가 쪽 사진을 꼭 남기고 싶어요.', de: 'Unser Sohn ist anfangs etwas schüchtern. Ein Bild am Fenster wäre uns wichtig.', en: 'Our son is a little shy at first. We would love one photo by the window.' };
const cases = [];
const add = (group, key, title, run, o = {}) => cases.push({ group, key, title, run, ...o });
/* 도우미 */
const book = (b, L, o = {}) => b.row(b.box.BOOKING_COL, { 예약일시: '2027-01-15 14:30', 상태: '확정됨', 고객명: N[L], 연락처: '+49 151 2345678', 이메일: TO, 언어: L, 촬영종류: 'stud', 상품: '스튜디오 Plus', 인원: '3', 총결제액: '240€', 계약금: '50€', 잔금: '190€', 결제수단: '미결제', 요청사항: SAY[L], 캘린더ID: 'ev1', 확정일시: '2027-01-05 09:40:00', accepted_at: '2027-01-04 21:12:30', early_start_requested: 'Y', privacy_terms_accepted: 'Y', contract_terms_accepted: 'Y', GDPR동의: 'Y', 마케팅동의: 'N', ...o });
const put = (b, L, o) => { const r = book(b, L, o); b.S.booking.d.push(r); return r; };
const P = (b, id) => PRODUCTS.find((p) => p.id === id), pn = (p, L) => p[{ ko: 'nameKo', de: 'nameDe', en: 'nameEn' }[L]];
const sel = (b, L, o = {}) => b.row(b.box.SELECT_COL, { 세션ID: 'sid1', 고객명: N[L], 이메일: TO, 연락처: '+49 151 2345678', 촬영일: '2027-01-15 14:30', 촬영종류: 'stud', 상품: '스튜디오 Plus', 기본보정수: 7, 리터칭단가: 15, 언어: L, 드라이브링크: 'https://drive.google.com/drive/folders/ORIGINAL', 예약장부행: 2, 상태: '발송', 셀렉마감일: '2027-04-22', 페이지버전: 'v2', ...o });
const putSel = (b, L, o) => { const r = sel(b, L, o); b.S.select.d.push(r); return r; };
const confirm = (id, o = {}) => (b, L) => {
  const p = P(b, id), price = o.price, dep = o.dep || 0;
  put(b, L, { 촬영종류: p.g, 상품: p.nameKo, 총결제액: price + '€', 계약금: dep + '€', 잔금: price - dep + '€', 인원: o.people || '1', 예약일시: o.at || '2027-01-15 14:30', 옵션: o.options || '', 요청사항: (o.tag ? o.tag + ' ' : '') + SAY[L], ...(o.row || {}) });
  b.box.sendConfirmEmail_(N[L], TO, L, p.g, pn(p, L), price, o.at || '2027-01-15 14:30', o.countries, o.survey || [], dep, price - dep, 'ev1', { rowIndex: 2, productName: p.nameKo, memo: (o.tag ? o.tag + ' ' : '') + SAY[L], people: o.people || '1', phone: '+49 151 2345678', location: o.location ? o.location[L] : '', optionKeys: o.optionKeys || [], payMethod: '미결제', contractTermsAccepted: 'Y', privacyTermsAccepted: 'Y', gdprConsent: 'Y', marketingConsent: 'N', babyType: o.baby || '', ...(o.details || {}) });
};
/* ① 문의 */
add('문의', 'lead', '홈페이지 문의 접수', (b, L) => b.box._sendPortfolioLeadCustomerEmail_({ lang: L, name: N[L], email: TO, phone: '+49 151 2345678', projectType: { ko: '가족 사진', de: 'Familienfotos', en: 'Family photos' }[L], preferredDate: { ko: '2월 중순', de: 'Mitte Februar', en: 'mid-February' }[L], location: 'Oberursel', message: SAY[L] }));
add('문의', 'walkin', '방문 고객 정보 접수', (b, L) => b.box.sendWalkinCustomerReceipt_({ lang: L, name: N[L], email: TO, phone: '+49 151 2345678', serviceLabel: { ko: '여권사진', de: 'Passfoto', en: 'Passport photo' }[L], address: 'Musterweg 1, 61440 Oberursel', memo: SAY[L] }, '2027-01-05 10:00'));
add('문의', 'consult', '상담 설문 접수', (b, L) => b.box._sendConsultationCustomerEmail_({ lang: L, name: N[L], email: TO, phone: '+49 151 2345678', id: 'c1', typeLabel: { ko: '행사 촬영', de: 'Event', en: 'Event' }[L], company: 'Muster GmbH', shootDate: '2027-02-20', location: 'Frankfurt', preferredSchedule: '', message: SAY[L] }), { rare: true });
add('문의', 'appt', '상담 일정 등록', (b, L) => b.box._sendConsultationAppointmentUpdateEmail_({ lang: L, name: N[L], email: TO, id: 'c1' }, { at: '2027-01-12 11:00', method: { ko: '스튜디오 방문', de: 'Besuch im Studio', en: 'Studio visit' }[L], location: '' }, ''), { rare: true });
add('문의', 'apptX', '상담 일정 취소', (b, L) => b.box._sendConsultationAppointmentUpdateEmail_({ lang: L, name: N[L], email: TO, id: 'c1' }, { at: '2027-01-12 11:00', method: { ko: '전화', de: 'Telefon', en: 'Phone' }[L] }, 'cancel'), { rare: true });
add('문의', 'waitOn', '대기 등록', (b, L) => b.box._sendWaitlistConfirmEmail_(TO, N[L], L, '2027-01-16', pn(P(b, 'sp'), L)));
add('문의', 'waitOpen', '대기 중이던 자리가 남', (b, L) => { b.S.wait.d.push(b.row(b.box.WAITLIST_COL, { 상태: '대기중', 고객명: N[L], 이메일: TO, 언어: L, 희망상품: pn(P(b, 'sp'), L), 상품그룹: 'stud', 희망날짜: '2027-01-16' })); b.box.notifyWaitlistForDate_('2027-01-16', 'stud'); });
/* ② 예약 */
const pend = (id, q, req = {}) => (b, L) => { const p = P(b, id); put(b, L, { 상태: '대기중', 촬영종류: p.g, 상품: p.nameKo }); b.box.sendCustomerPendingEmail_({ name: N[L], email: TO, lang: L, phone: '+49 151 2345678', date: '2027-01-15', time: '14:30', memo: SAY[L], contract_terms_accepted: 'true', privacy_terms_accepted: 'true', gdprConsent: 'true', marketing: false, surveyKeys: [], ...req }, { itemGroup: p.g, product: p, people: 3, totalPrice: 240, depositAmount: 50, balanceAmount: 190, isDeposit: true, optionKeys: [], productLabelKo: p.nameKo, ...q }, pn(p, L), false, 'ev1', {}); };
add('예약', 'pending', '예약 신청 접수', pend('sp', {}));
add('예약', 'pendingPass', '예약 신청 접수 (여권)', pend('pass', { people: 1, totalPrice: 30, depositAmount: 0, balanceAmount: 30, isDeposit: false, passCountries: ['DE'] }));
add('예약', 'pendingBiz', '예약 신청 접수 (행사, 견적 전)', pend('evp', { people: 0, totalPrice: 0, depositAmount: 0, balanceAmount: 0, isDeposit: false, isQuoteOnly: true, businessMode: 'photo', businessHours: 3 }, { location: 'Messe Frankfurt, Halle 3' }));
add('예약', 'confirm', '예약 확정 (스튜디오, 계약금)', confirm('sp', { price: 240, dep: 50, people: '3', at: '2027-01-22 14:30' }));
add('예약', 'confirmSoon', '예약 확정 (촬영이 입금 기한보다 먼저)', confirm('sp', { price: 240, dep: 50, people: '3', at: '2027-01-09 11:00' }));
add('예약', 'confirmProf', '예약 확정 (프로필, 계약금 없음)', confirm('pb', { price: 65 }));
add('예약', 'confirmPass', '예약 확정 (여권)', confirm('pass', { price: 30, countries: ['DE'] }));
add('예약', 'confirmPass3', '예약 확정 (여권, 세 분이 서로 다른 나라)', confirm('pass', { price: 100, people: '3', countries: ['KR', 'DE'], tag: '[국가별 신청] 2명:한국+독일, 1명:Kanada\n' }));
add('예약', 'confirmBaby', '예약 확정 (백일)', confirm('bd', { price: 270, dep: 50, people: '3', baby: 'baekil', survey: ['baby'] }));
add('예약', 'confirmCity', '예약 확정 (하이델베르크, 옵션)', confirm('hd', { price: 575, dep: 50, people: '2', at: '2027-01-16 09:00', options: '당일 미리보기 3장 +25€ | 세로 릴스 30초 +60€', optionKeys: ['pre3', 'reel'], location: { ko: '하이델베르크 구시가지', de: 'Heidelberg, Altstadt', en: 'Heidelberg Old Town' } }));
add('예약', 'confirmHome', '예약 확정 (홈스냅)', confirm('op', { price: 220, dep: 50, people: '3', tag: '[홈스냅]', location: { ko: 'Musterweg 1, 61440 Oberursel', de: 'Musterweg 1, 61440 Oberursel', en: 'Musterweg 1, 61440 Oberursel' } }));
add('예약', 'confirmWed', '예약 확정 (프리웨딩)', confirm('wp', { price: 650, dep: 50, people: '2', location: { ko: 'Schlosspark, Bad Homburg', de: 'Schlosspark, Bad Homburg', en: 'Schlosspark, Bad Homburg' } }));
add('예약', 'confirmBiz', '예약 확정 (행사, 견적 전)', confirm('evp', { price: 0, people: '', location: { ko: 'Messe Frankfurt, Halle 3', de: 'Messe Frankfurt, Halle 3', en: 'Messe Frankfurt, Halle 3' } }));
add('예약', 'confirmFree', '예약 확정 (금액을 싣지 않는 건)', confirm('sb', { price: 170, people: '2', details: { hidePrice: true } }));
add('예약', 'confirmThird', '예약 확정 (세 번째 방문)', (b, L) => { put(b, L, { 예약일시: '2026-03-01 10:00', 상태: '작업완료', 캘린더ID: 'a' }); put(b, L, { 예약일시: '2026-08-01 10:00', 상태: '작업완료', 캘린더ID: 'b' }); confirm('pbus', { price: 115, dep: 50 })(b, L); });
add('예약', 'change', '예약 내용 변경', (b, L) => { const a = book(b, L); put(b, L, { 예약일시: '2027-01-16 10:00', 인원: '4', 총결제액: '300€', 잔금: '250€' }); b.box.sendBookingChangeNoticeEmail_(a, b.S.booking.d[1], 2); });
add('예약', 'moveYes', '일정 변경 수락', (b, L) => b.box.sendRescheduleDecisionEmail_(put(b, L), { originalDate: '2027-01-15 14:30', preferredDate: '2027-01-16 10:00', note: { ko: '회사 일정이 생겼습니다.', de: 'Ein Termin in der Firma kam dazwischen.', en: 'Something came up at work.' }[L] }, 'approved', '2027-01-16 10:00', ''));
add('예약', 'moveNo', '일정 변경 어려움', (b, L) => b.box.sendRescheduleDecisionEmail_(put(b, L), { originalDate: '2027-01-15 14:30', preferredDate: '2027-01-17 10:00', note: '' }, 'rejected', '', { ko: '그날은 이미 다른 촬영이 있습니다.', de: 'An diesem Tag ist bereits ein anderes Shooting geplant.', en: 'We already have another shoot on that day.' }[L]));
add('예약', 'postponed', '미룬 촬영의 새 날짜 고르기', (b, L) => { put(b, L, { 상태: '촬영연기' }); b.box.sendPostponedRescheduleLinkAdmin('t', 2, ''); });
add('예약', 'cancel', '예약 취소 (환불 있음)', (b, L) => { put(b, L, { 계약금입금여부: 'Y', 계약금입금금액: '50' }); b.box.cancelBookingAdmin('t', 2, 50, false, '', 'bank'); });
add('예약', 'withdrawal', '계약 철회 접수 확인', (b, L) => { const r = put(b, L); b.box.submitBookingWithdrawal_({ name: N[L], contract: pn(P(b, 'sp'), L) + ', 2027-01-15 14:30', email: TO, lang: L, ref: b.box.createBookingRowActionRef_(2, r) }); });
add('예약', 'reply', '손님 문의에 답장', (b, L) => { put(b, L); b.box.replyBookingThreadAdmin('t', 2, { ko: '네, 유모차는 1층에 두고 올라오실 수 있습니다.\n계단이 있어 도움이 필요하시면 전화 주세요.', de: 'Ja, den Kinderwagen können Sie unten im Eingang stehen lassen.\nWenn Sie Hilfe auf der Treppe brauchen, rufen Sie kurz an.', en: 'Yes, you can leave the stroller downstairs at the entrance.\nIf you need a hand on the stairs, just call us.' }[L]); });
/* ③ 결제 */
add('결제', 'depOk', '계약금 입금 확인', (b, L) => b.box.sendDepositConfirmationEmail_(2, put(b, L), 50, '2027-01-05'));
add('결제', 'depAsk', '계약금 입금 기한 알림', (b, L) => b.box.sendDepositReminderEmail_(2, put(b, L, { 확정일시: '2026-12-29 09:40:00' }), 50, 7));
add('결제', 'depAskSoon', '계약금 입금 기한 알림 (촬영이 먼저)', (b, L) => b.box.sendDepositReminderEmail_(2, put(b, L, { 확정일시: '2026-12-29 09:40:00', 예약일시: '2027-01-08 14:30' }), 50, 7));
add('결제', 'depHold', '미뤄 둔 계약금 계좌 안내', (b, L) => { b.box.__set.deposit_hold_from = '2026-12-20'; b.box.__set.deposit_hold_until = '2027-01-05'; put(b, L, { 확정일시: '2026-12-22 10:00:00', 예약일시: '2027-02-12 14:30' }); b.box.releaseDepositHold_({}); });
add('결제', 'depOut', '계약금 미입금 자동 취소', (b, L) => b.box.autoCancelBookingForMissingDeposit_(2, put(b, L)));
add('결제', 'refund', '환불 안내', (b, L) => b.box._sendBookingRefundEmail_(2, { email: TO, lang: L, name: N[L], event: { amount: 50, method: 'bank', payoutDate: '2027-01-05' } }));
/* ④ 촬영 전날·직후 */
const remind = (o, loc) => (b, L) => { put(b, L, { 예약일시: '2027-01-06 14:30', ...o, 요청사항: (loc ? `[촬영장소:${loc[L]}] ` : '') + (o.home ? '[홈스냅] ' : '') + SAY[L], home: undefined }); b.box.sendBookingReminders_(); };
add('촬영 전후', 'remind', '내일 촬영 (스튜디오)', (b, L) => { put(b, L, { 예약일시: '2027-01-06 14:30' }); b.box.sendBookingReminders_(); });
add('촬영 전후', 'remindOut', '내일 촬영 (야외)', (b, L) => { put(b, L, { 예약일시: '2027-01-06 09:00', 촬영종류: 'snap', 상품: '하이델베르크 스냅', 요청사항: '[촬영장소:' + { ko: '하이델베르크 구시가지', de: 'Heidelberg, Altstadt', en: 'Heidelberg Old Town' }[L] + '] ' + SAY[L] }); b.box.sendBookingReminders_(); });
add('촬영 전후', 'remindPass', '내일 촬영 (여권)', (b, L) => { put(b, L, { 예약일시: '2027-01-06 11:00', 촬영종류: 'pass', 상품: '여권/비자', 총결제액: '30€', 계약금: '0€', 잔금: '30€', 인원: '1' }); b.box.sendBookingReminders_(); });
add('촬영 전후', 'sample', '촬영 직후 미리보기', (b, L) => { put(b, L, { 예약일시: '2027-01-05 09:00', 상태: '촬영완료' }); b.box.sendBookingSampleAdmin('t', 2, { folderUrl: 'https://drive.google.com/drive/folders/SAMPLE12345' }); });
/* ⑤ 사진 고르기 */
const link = (o = {}) => (b, L) => b.box.sendSelectLinkEmail_({ name: N[L], email: TO, lang: L, itemGroup: 'stud', product: '스튜디오 Plus', date: '2027-01-05 09:00', deadline: '2027-04-12', ...o }, 'https://select.studio-mean.com/v2/?id=sid1', 'https://drive.google.com/drive/folders/ORIGINAL', 7, 15, o.bonus === undefined ? 2 : o.bonus);
add('사진 고르기', 'choose', '사진 고르기 안내', link());
add('사진 고르기', 'chooseMrt', '사진 고르기 안내 (마이리얼트립)', link({ itemGroup: '마이리얼트립', product: '프랑크푸르트 스냅', payMethod: '마이리얼트립' }));
add('사진 고르기', 'chooseAgain', '사진 고르기 다시 보냄', link({ isResend: true }));
add('사진 고르기', 'chooseNew', '재촬영 사진 추가', link({ isReshoot: true }));
add('사진 고르기', 'nudge', '사진 고르기 알림 (1차)', (b, L) => b.box._sendSelectReminderEmail_(putSel(b, L), 1));
add('사진 고르기', 'nudgeLast', '사진 고르기 알림 (마지막)', (b, L) => b.box._sendSelectReminderEmail_(putSel(b, L), 2));
const photos = (L, n) => Array.from({ length: n }, (_, i) => ({ num: String(4120 + i * 7), name: `DSC_${4120 + i * 7}.jpg`, note: i === 1 ? { ko: '옷 주름을 조금 펴 주세요.', de: 'Bitte die Falten im Kleid etwas glätten.', en: 'Please smooth the creases in the dress a little.' }[L] : '', persons: 1 }));
add('사진 고르기', 'chosen', '고른 사진 접수', (b, L) => b.box.sendCustomerSelectReceipt_(putSel(b, L, { 제출일시: '2027-01-05 10:00:00' }), photos(L, 5), [], 0, 0, 0, 0, 'N', { method: 'pickup' }, null, [], { rest: { left: 2, used: 5, total: 7, until: '2027-01-19' } }, false, ''));
add('사진 고르기', 'chosenExtra', '고른 사진 접수 (추가 주문 있음)', (b, L) => b.box.sendCustomerSelectReceipt_(putSel(b, L, { 제출일시: '2027-01-05 10:00:00' }), photos(L, 9), [{ photoNum: '4120', printId: 'basic_10x15_r', label: '시그니처 10×15cm', qty: 1, price: 0, included: true, isRetouched: true }, { photoNum: '4127', printId: 'basic_a4_r', label: '시그니처 A4 (포함 차액)', qty: 1, price: 7, isRetouched: true, source: 'quota_upgrade' }, { photoNum: '4134', printId: 'premium_a4_e', label: '파인아트 A4', qty: 2, price: 20, isRetouched: false, note: { ko: '흰 여백 없이', de: 'Bitte ohne weißen Rand', en: 'No white border, please' }[L] }], 2, 30, 47, 77, 'Y', { method: 'mail', mailName: N[L], mailAddress: 'Musterweg 1, 61440 Oberursel' }, null, [], {}, false, '2027-01-05 10:00:00'));
add('사진 고르기', 'chosenEdit', '고른 사진 수정 접수', (b, L) => b.box.sendCustomerSelectReceipt_(putSel(b, L, { 제출일시: '2027-01-05 10:00:00' }), photos(L, 7), [], 0, 0, 0, 0, 'N', { method: 'pickup' }, null, [], {}, true, ''));
/* ⑥ 보정본·납품 */
add('사진 받기', 'done', '보정본 완성', (b, L) => { put(b, L, { 상태: '촬영완료' }); putSel(b, L, { 상태: '작업대기', 제출일시: '2026-12-15 10:00', 선택사진: JSON.stringify(photos(L, 7)) }); b.box.resolveRetouchSubfolder_ = () => ({ ok: true, folder: {}, url: 'https://drive.google.com/drive/folders/RETOUCHED', name: '보정본', photos: 7 }); b.box.sendRetouchCompleteAdmin('t', 2, {}); });
add('사진 받기', 'redo', '보정 수정 요청 접수', (b, L) => { put(b, L, { 상태: '촬영완료' }); putSel(b, L, { 상태: '보정본발송', 보정본발송일시: '2027-01-03 18:00' }); b.box.reviseRetouch_('sid1', { submitted: '1', note: { ko: '4127번 사진에서 머리카락을 조금 정리해 주세요.', de: 'Bei Bild 4127 bitte die Haare etwas ordnen.', en: 'Please tidy the hair a little in photo 4127.' }[L] }); });
add('사진 받기', 'passDone', '여권사진 전달', (b, L) => { put(b, L, { 촬영종류: 'pass', 상품: '여권/비자', 예약일시: '2027-01-05 09:30', 상태: '촬영완료' }); b.box.resolvePassportDeliveryFolder_ = () => ({ ok: true, url: 'https://drive.google.com/drive/folders/PASS', name: '260105', permissionStats: { folders: 1, files: 4 } }); b.box.sendPassportPhotosAdmin('t', 2, {}); });
add('사진 받기', 'allDone', '원본·보정본 한 번에 전달', (b, L) => { put(b, L, { 상태: '촬영완료', 촬영종류: 'prof', 상품: '프로필 Basic' }); b.box.resolveSelectDeliveryFolder_ = () => ({ ok: true, url: 'https://drive.google.com/drive/folders/ORIGINAL' }); b.box.resolveRetouchSubfolder_ = () => ({ ok: true, folder: {}, url: 'https://drive.google.com/drive/folders/RETOUCHED', name: '보정본', photos: 2 }); b.box.sendFinalDeliveryAdmin('t', 2, {}); });
/* ⑦ 인화 */
const debt = (b, L) => { b.box.getUnpaidExtraForSession_ = () => 24; };
add('인화', 'prints', '인화 추가 주문 링크', (b, L) => b.box._sendSelectReprintEmail_({ name: N[L], email: TO, lang: L }, 'https://select.studio-mean.com/v2/?id=sid2', ''));
add('인화', 'ready', '인화 완료, 수령 시간 정하기', (b, L) => { debt(b, L); const r = putSel(b, L, { 수령방식: 'pickup', 출력완료일시: '2027-01-05 09:00' }); b.box.selectHasPendingExternal_ = () => false; b.box.maybeSendSelectPickupInvite_(b.S.select, r, 2, 'sid1'); });
add('인화', 'readyAgain', '인화 수령 다시 안내', (b, L) => b.box._sendSelectPickupReminderEmail_('sid1', N[L], TO, L, 2));
add('인화', 'slot', '수령 시간 확정', (b, L) => { debt(b, L); b.box._sendSelectPickupConfirmEmail_(TO, N[L], L, '2027-01-09', '11:00', 'sid1', false); });
add('인화', 'slotMove', '수령 시간 변경', (b, L) => { b.box.getUnpaidExtraForSession_ = () => 0; b.box._sendSelectPickupConfirmEmail_(TO, N[L], L, '2027-01-09', '11:00', 'sid1', true); });
add('인화', 'slotTomorrow', '내일 수령', (b, L) => { b.box.getUnpaidExtraForSession_ = () => 0; b.box._sendSelectPickupDayBeforeEmail_('sid1', N[L], TO, L, '2027-01-06 16:00', 2, true); });
add('인화', 'toMail', '우편으로 바꿈', (b, L) => b.box._sendSelectDeliverySwitchMailEmail_(TO, N[L], L, N[L] + '\nMusterweg 1\n61440 Oberursel', '2027-01-09 11:00'));
add('인화', 'shipPay', '우편 보내기 전 추가금 안내', (b, L) => b.box._sendSelectShipPaymentRequestEmail_('sid1', N[L], TO, L, 2, 54, { retouchItems: '추가보정×2(15€)', items: 'DSC_4120.jpg번 파인아트 A4×1(20€), DSC_4134.jpg번 시그니처 10×15cm×1(4€), 급행 작업×1(30€)' }, 'STMIN-270012'));
add('인화', 'shipped', '우편 발송', (b, L) => b.box._sendSelectShippedEmail_({ email: TO, lang: L, name: N[L], handedOverAt: '2027-01-05 15:00', sessionId: 'sid1', bookingRowIndex: 2 }));
/* ⑧ 그 뒤 */
add('그 뒤', 'thanks', '감사 인사 (촬영 뒤)', (b, L) => { put(b, L, { 상태: '작업완료', 예약일시: '2027-01-02 10:00' }); b.box.sendPostShootFollowupEmails_(); });
add('그 뒤', 'thanksPass', '감사 인사 (여권)', (b, L) => { put(b, L, { 상태: '작업완료', 예약일시: '2027-01-02 10:00', 촬영종류: 'pass', 상품: '여권/비자', 총결제액: '30€' }); b.box.sendPostShootFollowupEmails_(); });
add('그 뒤', 'after', '보정본 받은 뒤 안부', (b, L) => { put(b, L, { 상태: '작업완료' }); putSel(b, L, { 상태: '최종작업완료', 보정본발송일시: '2027-01-01 10:00' }); b.box.sendPostRetouchFollowupEmails_(); });
add('그 뒤', 'dol', '돌 촬영 권유 (백일 뒤)', (b, L) => { put(b, L, { 상태: '작업완료', 예약일시: '2026-07-10 10:00', 촬영종류: 'stud', 상품: '백일·돌 베이직', 분위기: 'baekil', 요청사항: '[백일촬영]' }); b.box.sendDolRecommendationEmails_(); });
add('그 뒤', 'year', '1년 뒤 다시', (b, L) => { put(b, L, { 상태: '작업완료', 예약일시: '2026-01-10 10:00' }); b.box.sendAnniversaryRecommendationEmails_(); });
/* ⑨ 서류 */
add('서류', 'invoice', '인보이스', (b, L) => { b.S.invoice.d.push(b.row(b.box.INVOICE_COL, { 인보이스번호: 'STMIN-270012', 고객명: 'Lena Hoffmann', 이메일: TO })); b.box.sendInvoiceEmailInternal_({ number: 'STMIN-270012', name: L === 'ko' ? 'Kim Haneul' : N[L], email: TO, total: 240, items: [{ description: 'Studio Plus', qty: 1, unitGross: 240 }] }, '', '', L); });
add('서류', 'quote', '견적서', (b, L) => b.box._sendQuoteEmailInternal_(b.S.quote, 2, { number: 'AN-270003', name: N[L], email: TO, lang: L, total: 714, validUntil: '2027-02-04', pdfFileId: 'p' }, '', ''));
add('서류', 'voucher', '상품권', (b, L) => { b.S.gut.d.push(b.row(b.box.GUTSCHEIN_COL, { 코드: 'ABCD-EFGH-JKLM', 타입: 'product', 상품ID: 'sp', 상품명스냅샷: 'Studio Plus', 구매자명: N[L], 구매자이메일: TO, 받는분명: { ko: '이수민', de: 'Paul Weber', en: 'Grace Miller' }[L], '발행금액(€)': 240, 발행일: '2027-01-05', 유효기한: '2030-12-31', 상태: '판매완료', 언어: L })); b.box.sendGutscheinEmailAdmin('t', 'ABCD-EFGH-JKLM', '', '', L, {}); });
const contract = (b, L, o) => b.S.contract.d.push(b.row(b.box.CONTRACT_COL, { 계약ID: 'DV-270002', 상태: '초안', 언어: L, 고객명: N[L], 회사명: 'Muster GmbH', 이메일: TO, 업무내용: { ko: '행사 사진 촬영 3시간', de: 'Eventfotografie, 3 Stunden', en: 'Event photography, 3 hours' }[L], '총액(€)': 714, '계약금(€)': 200, PDF파일ID: 'p', ...o }));
add('서류', 'contract', '계약서 서명 요청', (b, L) => { contract(b, L); b.box.internalMemoGuard_ = () => {}; b.box.sendContractForAgent_({ contractId: 'DV-270002' }); });
add('서류', 'signed', '서명된 계약서', (b, L) => { contract(b, L, { 상태: '발송' }); const exp = 4e9; b.box.submitContractSignaturePublic('DV-270002', exp, b.box.signAction_('contract_sign', 'DV-270002', exp), N[L], 'UA'); });

exports.cases = cases; exports.N = N; exports.TO = TO;
exports.run = (file = CODE, langs = ['ko', 'de', 'en'], only) => {
  const out = [], problems = [];
  for (const L of langs) {
    for (const c of cases) {
      if (only && !only.includes(c.key)) continue;
      const b = exports.fresh(file);
      try { c.run(b, L); } catch (e) { problems.push(`${c.key} ${L}: ${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' ')}`); }
      const mine = b.sent.filter((m) => m.to === TO);
      if (mine.length !== 1) problems.push(`${c.key} ${L}: 손님 메일 ${mine.length}통 ${b.logs.slice(0, 3).join(' / ')}`);
      const log = b.S.log.d.slice(1).filter((r) => r[b.box.MESSAGE_LOG_COL['대상']] === TO || String(r[b.box.MESSAGE_LOG_COL['이메일']]) === TO).pop();
      for (const m of mine) out.push({ group: c.group, key: c.key, title: c.title, rare: !!c.rare, lang: L, subject: m.subject, html: m.htmlBody, files: (m.attachments || []).map((a) => ({ name: a.getName && a.getName(), text: a.getDataAsString && a.getDataAsString() })), type: log ? log[b.box.MESSAGE_LOG_COL['유형']] : '', logs: b.logs.slice() });
    }
  }
  return { mails: out, problems };
};
/* 서버 파일을 매번 새로 읽으면 느리다 — 한 번 읽어 두고 가짜 시트와 바꿔 낀 함수만 되돌린다 */
const pool = {};
exports.fresh = (file) => {
  if (!pool[file]) { const b = load(file); pool[file] = { b, fns: { ...Object.fromEntries(Object.keys(b.box).filter((k) => typeof b.box[k] === 'function').map((k) => [k, b.box[k]])) }, set: { ...b.box.__set }, props: { ...b.props } }; }
  const { b, fns, set, props } = pool[file];
  for (const k in fns) { if (b.box[k] !== fns[k]) b.box[k] = fns[k]; for (const p of Object.keys(fns[k])) delete fns[k][p]; }   // 함수에 붙여 둔 '이번 실행' 기억(isFollowupStopped_.list)도 지운다
  b.box.__set = { ...set }; for (const k in b.cache) delete b.cache[k]; for (const k in b.props) delete b.props[k]; Object.assign(b.props, props);
  Object.values(b.S).forEach((s) => { s.d.length = 1; }); b.sent.length = 0; b.logs.length = 0;
  return b;
};
const plain = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;|\u00a0/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#847;|&zwnj;/g, '').replace(/&amp;/g, '&');
/* 메일을 글로: 표의 칸은 ' | ', 문단은 줄바꿈 */
exports.text = (h) => plain(h.replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<title>[\s\S]*?<\/title>/g, '').replace(/<div style="display:none[\s\S]*?<\/div>/, '').replace(/\n/g, ' ').replace(/<br\s*\/?>/g, '\n').replace(/<\/td>\s*<td/g, '</td> | <td').replace(/<\/(p|tr|h1|h2|h3|li|div|table)>/g, '\n').replace(/<[^>]+>/g, '')).split('\n').map((s) => s.replace(/\s+/g, ' ').replace(/^[ |]+|[ |]+$/g, '').trim()).filter(Boolean).join('\n');
if (require.main === module) {
  const [, , out, keys, langs] = process.argv;
  if (!out) { console.log('node scripts/lib/mail-preview.cjs <나갈 폴더> [key,key] [ko,de,en]\n' + cases.map((c) => `  ${c.key.padEnd(13)}${c.group} · ${c.title}`).join('\n')); process.exit(0); }
  const r = exports.run(CODE, langs ? langs.split(',') : undefined, keys && keys !== 'all' ? keys.split(',') : null), esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.mkdirSync(out, { recursive: true });
  for (const m of r.mails) fs.writeFileSync(path.join(out, `${m.key}_${m.lang}.html`), m.html);
  fs.writeFileSync(path.join(out, 'index.html'), '<!DOCTYPE html><meta charset="utf-8"><title>손님 메일</title><body style="font:16px/1.7 sans-serif;margin:32px;">' + r.mails.map((m) => `<div>${m.lang} <a href="${m.key}_${m.lang}.html">${esc(m.title)}</a> ${esc(m.subject)}</div>`).join(''));
  r.problems.forEach((p) => console.error('!', p)); console.log(`${r.mails.length}통 → ${path.join(out, 'index.html')}`); process.exit(r.problems.length ? 1 : 0);
}
