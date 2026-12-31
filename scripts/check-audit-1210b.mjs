#!/usr/bin/env node
/* check-audit-1210b.mjs — 2026-12-10 검수 2차 수리(사장님 결정 4건 + 결함 묶음)
 * 셀렉: 서비스 칸 다인 컷 1인분 무료(서버=화면, 무작위 대조) · 동반요금 서비스 상한 · 동의 판정 · 포토카드 위조 · 수정 잠금/쿨다운/상태/인보이스 재발행 · 재수정 2회차 코멘트
 * 회계: 굿샤인=잔금에서만 차감 · 복원 시 이월 코드 취소 · 비과세 인보이스 순액 · CSV 재임포트 연결 유지 · 송금 수수료 같은 날 2건
 * 예약: 캘린더=촬영시간만 · 영상 옵션 유지 · 얼리버드 가장 이른 시각 / 메일: 리마인더 날짜 키 · 묶음 메일 행별 try · 내부 메모 숨김 · 지난 날짜 대기자 · 남용 상한 */
process.env.TZ = 'Europe/Berlin';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gsPath = process.argv[2] || join(ROOT, 'appscript', 'Code.gs');
const gs = readFileSync(gsPath, 'utf8');
const sel = readFileSync(join(ROOT, 'frontend', 'select', 'v2', 'select.js'), 'utf8');
const admin = readFileSync(process.argv[3] || join(ROOT, 'appscript', 'AdminV2.html'), 'utf8');
const nope = new Proxy({}, { get: () => () => { throw new Error('stub'); } });
Object.assign(globalThis, { SpreadsheetApp: nope, CalendarApp: nope, MailApp: nope, UrlFetchApp: nope, DriveApp: nope, Logger: { log() {} }, LanguageApp: nope,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
  Utilities: { formatDate: () => '2026-12-10' }, Session: { getScriptTimeZone: () => 'Europe/Berlin' }, ScriptApp: { getService: () => ({ getUrl: () => '' }) }, HtmlService: {}, MimeType: {}, LockService: {} });
let gStub = {};
const M = new Function('gStub', `${gs}
function getPrintInfo_(){ return {label:''}; }
function getDbSheet(){ return gStub.bookingSheet; }
function getGutscheinSheet_(){ return gStub.gSheet; }
function _findGutscheinRow_(){ return {rowIndex:2,row:[]}; }
function gutscheinRowToObject_(){ return gStub.g; }
function _assertGutscheinAllowedForBooking_(){}
function _bookingMatchesGutschein_(){ return true; }
return {computeSelectExtraRetouch_,computeSelectCompanionFee_,buildSelectRetouchCaps_,normalizeSelectPhotocard_,_previewGutscheinApplyCore_,
  normalizeInvoiceItemForStorage_,getInvoiceOutputTotal_,getBankFeeExpenseMap_,parseBookingOptionKeysFromText_,customerVisibleMemo_,BOOKING_COL,SELECT_COL,SELECT_HEADERS,CONFIG};`)(gStub);
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };

// ── 셀렉: 서비스 칸 다인 컷 ──
const caps = (o) => Object.assign({ marketingAgreed: false, perPerson: true, bonusCap: 0, serviceCap: 0 }, o);
const P = (num, persons, extra) => Object.assign({ num, note: '', persons }, extra || {});
ok(M.computeSelectExtraRetouch_([P('1', 1), P('2', 2, { isBonus: true, isService: true })], 1, caps({ serviceCap: 1 })) === 1, '기본1·서비스1, 일반 1장 + 서비스 칸 2인 → 추가 1장(종전 2)');
ok(M.computeSelectExtraRetouch_([P('2', 2, { isBonus: true, isService: true })], 1, caps({ serviceCap: 1 })) === 0, '서비스 칸 2인 컷의 나머지 1인은 기본 포함분이 먼저 흡수');
ok(M.computeSelectExtraRetouch_([P('2', 3, { isBonus: true, isService: true })], 0, caps({ serviceCap: 2 })) === 2, '서비스컷 2개여도 한 줄(3인)은 1인분만 무료 → 2');
ok(M.computeSelectExtraRetouch_([P('', 1, { isBonus: true, isService: true })], 0, caps({ serviceCap: 1 })) === 0, '빈 서비스 칸은 슬롯 안 씀');
// 서버 = 화면(무작위)
const grab = (src, name) => { const st = src.indexOf(`function ${name}(`); let d = 0; for (let i = src.indexOf('{', st); i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) return src.slice(st, i + 1); } throw new Error(name); };
const clientSrc = ['retouchAllocation', 'photoRetouchSlots', 'isPerPersonRetouchSession', 'companionFee', 'normalizePersons', 'getServiceCutCount', 'getMarketingBonusCount', 'getRetouchExtraCount', 'photoPaidSlots'].map((n) => grab(sel, n)).join('\n');
const C = new Function('state', 'PERSONS_MAX', `${clientSrc}; return {getRetouchExtraCount, photoPaidSlots};`);
let rnd = 7; const r = (n) => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd % n; };
let mism = 0, paidSum = 0;
for (let t = 0; t < 3000; t++) {
  const base = r(4), svc = r(3), bon = r(3), agreed = r(2) === 1, prof = r(4) !== 0;
  const photos = Array.from({ length: 1 + r(7) }, () => { const k = r(4); const persons = 1 + r(3); const filled = r(5) !== 0;
    return k === 0 ? { num: filled ? 'x' : '', note: '', persons, isBonus: true, isService: true } : k === 1 ? { num: filled ? 'x' : '', note: '', persons, isBonus: true } : { num: 'y', note: '', persons }; });
  const server = M.computeSelectExtraRetouch_(photos, base, { marketingAgreed: agreed, perPerson: prof, bonusCap: bon, serviceCap: svc });
  const state = { session: { baseRetouchCount: base, serviceCutCount: svc, marketingBonusCount: bon, itemGroup: prof ? 'prof' : 'stud', companionFee: 0 }, marketing: agreed ? 'Y' : 'N', photos };
  const cl = C(state, 3);
  const sumPaid = photos.reduce((a, p, i) => a + cl.photoPaidSlots(p, i), 0);
  if (cl.getRetouchExtraCount() !== server || sumPaid !== server) { mism++; if (mism < 3) console.error('   mismatch', JSON.stringify({ base, svc, bon, agreed, prof, photos, server, client: cl.getRetouchExtraCount(), sumPaid })); }
  paidSum += server;
}
ok(mism === 0 && paidSum > 0, '무작위 3000건: 서버 추가 장수 = 화면 추가 장수 = 줄별 유료 합', { mism });
// 동반 요금 서비스 상한
const cf = M.computeSelectCompanionFee_([P('1', 3, { isService: true }), P('2', 3, { isService: true })], 15, 1);
ok(cf.count === 2 && cf.amount === 30, '동반요금: 서비스 플래그 면제는 서비스컷수(1)까지 — 두 번째 3인 컷은 2명분', cf);
ok(M.computeSelectCompanionFee_([P('1', 3, { isService: true })], 15, 0).amount === 30, '서비스컷 0개 세션에선 플래그 위조로 면제 안 됨');
// 동의 판정
const row = new Array(M.SELECT_HEADERS.length).fill('');
ok(M.buildSelectRetouchCaps_({ marketing: 'yx' }, row, 0).marketingAgreed === false && M.buildSelectRetouchCaps_({ marketing: 'Y' }, row, 0).marketingAgreed === true, "동의 판정: 'yx' 는 미동의, 'Y' 는 동의");
ok(!/\/\^y\/i\.test\(String\(\(sub&&sub\.marketing\)/.test(gs), '/^y/i 동의 판정 잔존 없음');
// 포토카드
ok(/if\(!included\) return null;/.test(gs) && /qty:Math\.max\(1,getSelectPhotocardQty_\(row\)\)/.test(gs) && /if\(!selectHasIncludedPhotocard_\(row\)\|\|included\.some/.test(gs), '포토카드: 포함 상품에서만·포함 수량·플래그 인화 1건 제한');
// 셀렉 수정
ok(/lock=LockService\.getScriptLock\(\);\n\s*if\(!lock\.tryLock\(10000\)\)/.test(gs) && /finally\{ if\(lockToRelease\)/.test(gs) && /_updCache\.put\(_updCoolKey,'1',20\)/.test(gs), '셀렉 수정: 자체 잠금·finally 해제·20초 쿨다운');
ok(/const submittedStatus=rawStatus==='재수정요청'\?'재수정요청':selectSubmittedStatus_\(photos\);/.test(gs) && (gs.match(/const submittedStatus=selectSubmittedStatus_\(photos\);/g) || []).length === 1, '수정 제출: 재수정요청 상태 유지(첫 제출은 그대로)');
ok(/if\(oldInv\) voidInvoiceByNumber_\(oldInv\);/.test(gs) && /createInvoiceRecord_\(buildSelectExtraInvoicePayload_\(/.test(gs) && /function voidInvoiceByNumber_\(invNumber\)/.test(gs), '수정 제출: B2B 인보이스 발행취소 후 재발행');
ok(/if\(revCount>=2&&String\(row\[SELECT_COL\['상태'\]\]\|\|''\)\.trim\(\)!=='재수정요청'\) return _retouchRevisionMaxedPage_/.test(gs), '재수정 2회차 진행 중 추가 코멘트 허용');
ok(/\.slice\(0,20\);   \/\/ 한 제출당 20장/.test(gs), '구운 사진 한 제출당 20장');

// ── 회계 ──
const B = M.BOOKING_COL; const bw = Math.max(...Object.values(B)) + 1;
const brow = new Array(bw).fill(''); brow[B['고객명']] = 'A'; brow[B['상태']] = '확정됨'; brow[B['총결제액']] = 170; brow[B['계약금']] = 50; brow[B['계약금입금여부']] = 'Y';
gStub.bookingSheet = { getLastColumn: () => bw, getRange: () => ({ getValues: () => [brow] }) };
gStub.g = { code: 'G1', amount: 170, status: 'SOLD', validUntil: '2099-12-31' };
gStub.gSheet = {};
const pv = M._previewGutscheinApplyCore_(5, 'G1').calculations;
ok(pv.discountAmount === 120 && pv.adjustedTotal === 50 && pv.adjustedDeposit === 50 && pv.finalBalance === 0, '굿샤인 170 · 계약금 50 입금 → 잔금 120만 차감, 총액 50 유지(남은 50 은 이월)', pv);
brow[B['계약금입금여부']] = '';
const pv2 = M._previewGutscheinApplyCore_(5, 'G1').calculations;
ok(pv2.discountAmount === 170 && pv2.adjustedTotal === 0, '계약금 미입금이면 종전처럼 전액 차감', pv2);
ok(/const tag='상위 굿샤인 '\+code\+' · 예약행 '\+bookingRowIndex\+' ';/.test(gs) && /setValue\(GUTSCHEIN_STATUS\.CANCELLED\);\n\s*residualNote\+=' 이월 코드 '/.test(gs), '굿샤인 복원: 이 적용의 이월 코드 취소(사용분은 메모)');
const netItem = M.normalizeInvoiceItemForStorage_({ description: 'Shooting', qty: 1, unitNet: 2700, priceInputMode: 'netto' }, 'netto');
ok(M.getInvoiceOutputTotal_({ vatMode: 'exempt_third_country', items: [netItem], total: netItem.unitGross }) === 2700, '비과세: 예약 순액 2700 → 인보이스 청구 2700(종전 2268.91)', netItem);
ok(/const _exemptFromBooking=isVatExempt_\(/.test(gs) && /const total=isVatExempt_\(inv&&inv\.vatMode\)\?roundCurrency_\(getInvoiceOutputTotal_\(inv\)\)/.test(gs), '비과세: 자동 품목·총액 한 줄 netto 저장 + 예약 반영은 순액 비교');
ok(/if\(_prevT&&String\(_prevT\.matchStatus\|\|''\)==='matched'&&String\(_prevT\.matchRow\|\|''\)\.trim\(\)\)/.test(gs), 'CSV 재임포트: 이미 연결된 거래는 재매칭 안 함');
const feeRows = [['2026-11-30', 'Deutsche Bank', '', '', 5.5, '', '', '', '', '', '', '', 'bank_fee:abc'], ['2026-11-29', 'Deutsche Bank', '', '', 5.5, '', '', '', '', '', '', '', '']];
const fm = M.getBankFeeExpenseMap_({ getLastRow: () => 3, getRange: () => ({ getValues: () => feeRows.map((r) => r.concat(new Array(M.CONFIG.EXPENSE_HEADERS.length).fill('')).slice(0, M.CONFIG.EXPENSE_HEADERS.length)) }) });
ok(fm.byId['bank_fee:abc'] === 2 && !Object.keys(fm.byDateAmount).some((k) => k.startsWith('2026-11-30')) && Object.keys(fm.byDateAmount).length === 1, '송금 수수료: 자동 행은 날짜·금액 맵에서 제외(수기만)', fm);

// ── 예약 ──
ok(/new Date\(startTime\.getTime\(\)\+\(Number\(quote\.shootDuration\)\|\|Number\(quote\.totalDuration\)\)\*60000\)/.test(gs) && /slotAvailable_\(data\.date,data\.time,quote\.totalDuration,/.test(gs) && /durationMin=quote\.shootDuration\|\|quote\.duration\|\|durationMin;/.test(gs), '캘린더 이벤트=촬영시간만(빈 시간 검사는 준비 포함 창)');
ok(M.parseBookingOptionKeysFromText_('video|dog').sort().join() === 'dog,video' && M.parseBookingOptionKeysFromText_('영상 촬영 원해요').length === 0, '옵션 열 video 인식(메모 낱말은 아님)');
ok(/shootDuration:duration\+passAddonDur,videoFee:videoFee,/.test(gs) && /add\('Videoclip \(ca\. 3 Min\.\)',1,q\.videoFee\)/.test(gs) && /\['dog','bg','outfit','express','video'\](\.concat\(SNAP_EXTRA_KEYS_\))?\.indexOf\(k\)!==-1/.test(gs) && /optionKeys\.indexOf\('video'\)<0/.test(gs), '영상 옵션: 견적 videoFee·인보이스 줄·어드민 저장·상품변경 이어받기');
ok(/\{key:'video',label:'🎬 3분 영상/.test(admin), '어드민 수정 모달에 영상 옵션');
ok((gs.match(/\.sort\(function\(a,b\)\{return a-b;\}\)\[0\];   \/\/ 가장 이른 값/g) || []).length === 2, '얼리버드 기준시각 = 가장 이른 값(재견적·인보이스)');

// ── 메일·남용 ──
ok(/const remKey='rem24_'\+_md5\(eventId\+'\|'\+dateInfo\.str\.slice\(0,10\)\);/.test(gs) && /_legacySent>=Utilities\.formatDate/.test(gs), '전날 리마인더 키에 날짜(옛 키는 오늘 보낸 것만 인정)');
ok((gs.match(/catch\(sendErr\)\{ Logger\.log\('follow-up mail skipped/g) || []).length === 4, '감사·돌·기념일·보정후 메일 행별 try');
ok(M.customerVisibleMemo_('창가 자리 원해요\n[일정동기화 2026-12-01] a → b · x\nGmail Message ID: 123\n파트너센터: https://x') === '창가 자리 원해요', '고객 메일: 일정동기화·MRT 내부 줄 숨김');
ok(/if\(String\(dateStr\)\.slice\(0,10\)<Utilities\.formatDate\(new Date\(\),CONFIG\.TIMEZONE,'yyyy-MM-dd'\)\) return \{notified:0,skipped:'past'\};/.test(gs), '지난 날짜 대기자 알림 없음');
ok(/if\(!_cxlDup\) sendTrackedEmail_\(\{/.test(gs) && /_hrN>=10/.test(gs) && /pc_evt_/.test(gs), '남용 상한: 취소요청 6시간 1통·메시지 시간당 10통·제휴 클릭 분당 60');

if (fail) { console.error(`\n✗ 12/10 검수 2차 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 12/10 검수 2차 — 서비스컷 다인(서버=화면 3000건)·동반요금·동의·포토카드·셀렉수정·굿샤인·비과세·CSV·수수료·캘린더·영상·얼리버드·메일·남용');
