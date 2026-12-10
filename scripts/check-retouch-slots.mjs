#!/usr/bin/env node
/**
 * check-retouch-slots.mjs — 프로필 다인 컷 보정 슬롯 계산 검증기
 *
 * 사장님 결정 2026-09-23: 프로필(prof)은 1인 기준 가격이라 한 컷에 여러 명이 나오면
 * 포함 보정 슬롯을 인원수만큼 쓴다(1인=1 · 2인=2 · 3인 이상=3). 초과분은 기존 추가보정
 * 단가(€10/슬롯). 스튜디오·스냅·웨딩·마이리얼트립은 종전대로 장 단위.
 *
 * 2026-12-02 추가: 백일·돌 프로필은 슬롯 차감 대신 한 컷 = 1장, 아기 외 함께 나온 사람 1명당 €15
 * (computeSelectCompanionFee_ · 화면 companionTotals). 인원 상한 6, 일반 프로필 슬롯은 3에서 멈춤.
 *
 * 청구 정본은 서버이므로 재구현이 아니라 Code.gs **원본 소스를 떼어내** 돌린다.
 *   node scripts/check-retouch-slots.mjs        (불일치 시 exit 1)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const gs = readFileSync(join(ROOT, 'appscript/Code.gs'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} 을 찾지 못했습니다.`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') { depth -= 1; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`${name} 본문 끝을 찾지 못했습니다.`);
}

function extractConst(src, name) {
  const m = src.match(new RegExp(`const ${name}\\s*=\\s*[^;\\n]+;`));
  if (!m) throw new Error(`${name} 상수를 찾지 못했습니다.`);
  return m[0];
}
const FNS = ['normalizeSelectPersons_', 'selectPhotoRetouchSlots_', 'isSelectPerPersonRetouchGroup_', 'computeSelectExtraRetouch_',
  'roundCurrency_', 'computeSelectCompanionFee_'];
const SRC = [extractConst(gs, 'SELECT_PERSONS_MAX_')].concat(FNS.map((n) => extractFn(gs, n))).join('\n');
// eslint-disable-next-line no-new-func
const api = new Function(`${SRC}\nreturn {${FNS.join(',')}};`)();
const { computeSelectExtraRetouch_: extra, isSelectPerPersonRetouchGroup_: perPersonOf, normalizeSelectPersons_: norm,
  selectPhotoRetouchSlots_: slotsOf, computeSelectCompanionFee_: companionOf } = api;

const P = (persons, opts = {}) => ({ num: String(opts.num || '0001'), note: opts.note || '', persons, ...opts });
const caps = (group, o = {}) => ({
  perPerson: perPersonOf(group),
  marketingAgreed: !!o.marketingAgreed,
  bonusCap: o.bonusCap || 0,
  serviceCap: o.serviceCap || 0
});

let failed = 0;
const eq = (label, actual, expected) => {
  if (actual === expected) { console.log(`  ✓ ${label} → ${actual}`); return; }
  failed += 1;
  console.error(`  ✗ ${label} → ${actual} (기대 ${expected})`);
};

console.log('■ 인원 정규화 (상한 6 · 하한 1) — 일반 프로필 슬롯은 3에서 멈춘다');
[[undefined, 1], [null, 1], [0, 1], [1, 1], ['2', 2], [3, 3], [5, 5], [9, 6], [-4, 1], ['abc', 1]]
  .forEach(([input, want]) => eq(`persons=${JSON.stringify(input)}`, norm(input), want));
eq('슬롯(prof): 5인 컷 → 3슬롯', slotsOf({ persons: 5 }, true), 3);
eq('슬롯(장 단위): 5인 컷 → 1슬롯', slotsOf({ persons: 5 }, false), 1);

console.log('\n■ prof — 1인 기준 가격이라 인원수만큼 슬롯 차감');
// pp(Professional) 기본 3장
eq('pp 3장 모두 1인 → 추가 0', extra([P(1), P(1), P(1)], 3, caps('prof')), 0);
eq('pp 1인+2인 (3슬롯) → 추가 0', extra([P(1), P(2)], 3, caps('prof')), 0);
eq('pp 2인+2인 (4슬롯) → 추가 1', extra([P(2), P(2)], 3, caps('prof')), 1);
eq('pp 3인 컷 1장 (3슬롯) → 추가 0', extra([P(3)], 3, caps('prof')), 0);
eq('pp 3인+3인 (6슬롯) → 추가 3', extra([P(3), P(3)], 3, caps('prof')), 3);
// pb(Basic) 기본 1장 — 사장님이 든 대표 사례
eq('pb 2인 컷 1장 → 추가 1 (€10)', extra([P(2)], 1, caps('prof')), 1);
eq('pb 3인 이상 컷 1장 → 추가 2 (€20)', extra([P(3)], 1, caps('prof')), 2);
eq('pb 1인 컷 1장 → 추가 0', extra([P(1)], 1, caps('prof')), 0);
// pbus(Business) 기본 2장
eq('pbus 2인 컷 1장 → 추가 0', extra([P(2)], 2, caps('prof')), 0);

console.log('\n■ 다른 촬영군은 장 단위 그대로 (인원값이 있어도 무시)');
['stud', 'snap', 'wed', '마이리얼트립'].forEach((g) => {
  eq(`${g}: 3인 컷 2장 · 기본 3 → 추가 0`, extra([P(3), P(3)], 3, caps(g)), 0);
});
eq('stud Basic(3장): 4장 선택 → 추가 1', extra([P(1), P(1), P(1), P(1)], 3, caps('stud')), 1);

console.log('\n■ 무료 슬롯(보너스·서비스컷)과의 상호작용');
// 빈 placeholder 는 슬롯을 소비하지 않는다 (memory: select-free-slot-placeholders)
eq('빈 보너스행은 슬롯 소비 없음', extra(
  [P(1), { num: '', note: '', isBonus: true }], 1, caps('prof', { marketingAgreed: true, bonusCap: 2 })), 0);
// 남는 보너스는 일반 초과분을 흡수한다 (2026-08-25 강예슬 규칙) — 인원 기준에서도 유지
eq('pb + 보너스2 미사용: 3인 컷 → 추가 0', extra(
  [P(3)], 1, caps('prof', { marketingAgreed: true, bonusCap: 2 })), 0);
eq('pb + 보너스2 미사용: 3인+2인(5슬롯) → 추가 2', extra(
  [P(3), P(2)], 1, caps('prof', { marketingAgreed: true, bonusCap: 2 })), 2);
// 미동의면 보너스 캡은 0
eq('마케팅 미동의면 보너스 흡수 없음 → 추가 2', extra(
  [P(3)], 1, caps('prof', { marketingAgreed: false, bonusCap: 2 })), 2);
// 서비스컷(사장님 확정 2026-12-10): 서비스 칸 한 줄 = 1인분 무료, 나머지 인원은 유료 후보(기본 포함분이 먼저 흡수)
eq('서비스컷 1 잔여에 2인 서비스컷 → 1인분 유료(기본 0)', extra(
  [P(2, { isService: true, isBonus: true })], 0, caps('prof', { serviceCap: 1 })), 1);
eq('서비스컷 2 잔여여도 한 줄(2인)은 1인분만 무료 → 추가 1', extra(
  [P(2, { isService: true, isBonus: true })], 0, caps('prof', { serviceCap: 2 })), 1);
eq('서비스 칸 2인 컷의 나머지 1인은 기본 포함분이 흡수 → 추가 0', extra(
  [P(2, { isService: true, isBonus: true })], 1, caps('prof', { serviceCap: 1 })), 0);

console.log('\n■ 백일·돌 프로필 — 한 컷 = 1장, 아기 외 1명당 €15 (2026-12-02)');
{
  const babyCaps = { ...caps('prof'), perPerson: false };   // buildSelectRetouchCaps_ 가 companionFee>0 이면 끈다(아래 검사)
  const FEE = 15;
  eq('Business(2): 단독 1 + 네 가족 1 → 추가 0장', extra([P(1), P(4)], 2, babyCaps), 0);
  eq('Business(2): 단독 1 + 네 가족 1 → 동반 €45', companionOf([P(1), P(4)], FEE).amount, 45);
  eq('Business(2): 단독 1 + 형제 1 → 동반 €15', companionOf([P(1), P(2)], FEE).amount, 15);
  eq('Business(2): 단독 3장 → 추가 1장(€10), 동반 0', extra([P(1), P(1), P(1)], 2, babyCaps) * 10 + companionOf([P(1), P(1), P(1)], FEE).amount, 10);
  eq('Business(2): 단독 2 + 네 가족 1 → 추가 1장 + 동반 3명 = €55', extra([P(1), P(1), P(4)], 2, babyCaps) * 10 + companionOf([P(1), P(1), P(4)], FEE).amount, 55);
  eq('서비스컷의 동반 인원은 받지 않음(서비스컷수 안)', companionOf([P(3, { isService: true, isBonus: true })], FEE, 1).count, 0);
  eq('서비스컷수 0 인데 서비스 플래그만 붙이면 면제 안 됨(위조 차단 2026-12-10)', companionOf([P(3, { isService: true, isBonus: true })], FEE, 0).count, 2);
  eq('빈 행(placeholder)은 받지 않음', companionOf([{ num: '', note: '', persons: 4, isBonus: true }], FEE).count, 0);
  eq('보너스 컷의 동반 인원은 받음', companionOf([P(2, { isBonus: true })], FEE).count, 1);
  eq('요금 0(백일·돌 아님) → 0', companionOf([P(4)], 0).amount, 0);
  eq('9인 입력 → 상한 6 → 동반 5명', companionOf([P(9)], FEE).count, 5);
}

console.log('\n■ 백일·돌 판정 + 적용 시작일 (selectCompanionFeeForRow_ · buildSelectRetouchCaps_)');
{
  const SCOL = { 촬영종류: 0, 생성일시: 1, 예약장부행: 2, 마케팅동의: 3, 마케팅보너스수: 4, 상품: 5, 서비스컷수: 6 };
  const BCOL = { 요청사항: 0, 추가항목: 1, 분위기: 2, 상품: 3 };
  const stubs = `const SELECT_COL=${JSON.stringify(SCOL)};const BOOKING_COL=${JSON.stringify(BCOL)};
    const CONFIG={BOOKING_HEADERS:[1,2,3,4]};function ensureSheets_(){throw new Error('시트 접근 없음');}
    function parseDateSafe_(v){return {str:String(v||'')};}function normalizeSelectMarketingBonusCount_(){return 0;}`;
  const SRC2 = [stubs, extractConst(gs, 'SELECT_COMPANION_RETOUCH_FEE_'), extractConst(gs, 'SELECT_COMPANION_FEE_FROM_')]
    .concat(['parseBookingBabyTypeFromRow_', 'selectCompanionFeeForRow_', 'isSelectPerPersonRetouchGroup_', 'isMarketingConsentYes_', 'buildSelectRetouchCaps_'].map((n) => extractFn(gs, n))).join('\n');
  // eslint-disable-next-line no-new-func
  const b = new Function(`${SRC2}\nreturn {selectCompanionFeeForRow_, buildSelectRetouchCaps_};`)();
  const sel = (group, created) => [group, created, 5, '', '', '', ''];
  const bk = (memo) => [memo, '', '', '프로필 Business'];
  eq('prof + [백일촬영] + 12/02 생성 → €15', b.selectCompanionFeeForRow_(sel('prof', '2026-12-02 10:00'), null, bk('[백일촬영] [배경1:white]')), 15);
  eq('prof + [돌촬영] → €15', b.selectCompanionFeeForRow_(sel('prof', '2027-01-05 10:00'), null, bk('[돌촬영]')), 15);
  eq('prof + [일반 영유아] → 0', b.selectCompanionFeeForRow_(sel('prof', '2026-12-10 10:00'), null, bk('[일반 영유아]')), 0);
  eq('prof + 성인 → 0', b.selectCompanionFeeForRow_(sel('prof', '2026-12-10 10:00'), null, bk('[배경:grey]')), 0);
  eq('stud + [백일촬영] → 0 (스튜디오는 장 단위)', b.selectCompanionFeeForRow_(sel('stud', '2026-12-10 10:00'), null, bk('[백일촬영]')), 0);
  eq('12/01 이전 생성 세션 → 0 (기존 세션 금액 보존)', b.selectCompanionFeeForRow_(sel('prof', '2026-12-01 23:59'), null, bk('[백일촬영]')), 0);
  eq('예약행 없음 → 0', b.selectCompanionFeeForRow_(['prof', '2026-12-10 10:00', '', '', '', '', ''], null, null), 0);
  eq('caps: 동반 요금 있으면 슬롯 차감 끔', b.buildSelectRetouchCaps_({}, sel('prof', ''), 15).perPerson, false);
  eq('caps: 동반 요금 없으면 슬롯 차감 유지', b.buildSelectRetouchCaps_({}, sel('prof', ''), 0).perPerson, true);
}

console.log('\n■ 총액 경로마다 동반 인원 보정비가 빠지지 않는다 (주석 제거 후 코드만 검사)');
{
  const code = (n) => extractFn(gs, n).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  ['submitPhotoSelection', 'updatePhotoSelection'].forEach((fn) => {
    eq(`${fn}: 총액에 companion.amount`, /totalExtra=roundCurrency_\([^;]*companion\.amount\)/.test(code(fn)), true);
    eq(`${fn}: 인화장부 항목에 동반 인원 줄`, /동반 인원 보정×/.test(code(fn)), true);
  });
  eq('updateSelectManualAdmin: 수기 수정도 동반 몫 유지', /totalExtra=roundCurrency_\([^;]*keptCompanion\)/.test(code('updateSelectManualAdmin')), true);
  eq('submitPhotoSelection: 인보이스 동반 인원 줄', /companion\.amount>0\) items\.push/.test(code('submitPhotoSelection')), true);
  // 화면이 요금을 알아야 고객이 제출 전에 본다 — 세션 페이로드가 빠지면 '화면 €0 · 메일 €45'
  const sess = code('getSelectSession');
  eq('getSelectSession: companionFee 를 예약행에서 계산', /companionFee=selectCompanionFeeForRow_\(row,null,bRow\)/.test(sess), true);
  eq('getSelectSession: 세션에 companionFee 실음', /companionFee:companionFee\b/.test(sess), true);
}

console.log('\n■ 보정 0장(출력만) 경로는 그대로 (memory: select-prints-only-no-retouch)');
eq('사진 없음 → 추가 0', extra([], 1, caps('prof')), 0);

/* ── 화면(select.js) 미러가 서버와 같은 답을 내는지 ───────────────────────────────
 * 고객은 화면에서 본 금액을 기준으로 제출하고 청구는 서버가 한다. 두 규칙이 갈리면
 * "화면엔 0€ 였는데 메일엔 20€" 가 된다 — 인원 기준 과금에서 특히 어긋나기 쉽다. */
const js = readFileSync(join(ROOT, 'frontend/select/v2/select.js'), 'utf8');
const UI_FNS = ['isPerPersonRetouchSession', 'companionFee', 'normalizePersons', 'photoRetouchSlots', 'photoCompanions', 'companionTotals',
  'getMarketingBonusCount', 'getServiceCutCount', 'retouchAllocation', 'getRetouchFreeLimit', 'getRetouchUsedSlots', 'getRetouchExtraCount', 'photoPaidSlots'];
const UI_SRC = [extractConst(js, 'PERSONS_MAX'), extractConst(js, 'money2')].concat(UI_FNS.map((n) => extractFn(js, n))).join('\n');
// eslint-disable-next-line no-new-func
const ui = new Function('state', `${UI_SRC}\nreturn {${UI_FNS.join(',')}};`);

console.log('\n■ 화면 미러(select.js) ↔ 서버(Code.gs) 일치');
const MIRROR = [
  ['pb 2인 컷', 'prof', 1, [P(2)], { marketing: 'N', bonusCount: 0 }],
  ['pb 3인 컷', 'prof', 1, [P(3)], { marketing: 'N', bonusCount: 0 }],
  ['pp 2인+2인', 'prof', 3, [P(2), P(2)], { marketing: 'N', bonusCount: 0 }],
  ['pp 3인+3인', 'prof', 3, [P(3), P(3)], { marketing: 'N', bonusCount: 0 }],
  ['pbus 1인×3', 'prof', 2, [P(1), P(1), P(1)], { marketing: 'N', bonusCount: 0 }],
  ['pb + 보너스2 미사용 3인', 'prof', 1, [P(3)], { marketing: 'Y', bonusCount: 2 }],
  ['pb + 보너스2 미사용 3인+2인', 'prof', 1, [P(3), P(2)], { marketing: 'Y', bonusCount: 2 }],
  ['stud 3인 컷 2장(장 단위)', 'stud', 3, [P(3), P(3)], { marketing: 'N', bonusCount: 0 }],
  ['snap 4장 초과', 'snap', 3, [P(1), P(1), P(1), P(1)], { marketing: 'N', bonusCount: 0 }]
];
console.log('\n■ 백일·돌 화면 미러 — 동반 인원 금액 일치');
[
  ['Business 단독1 + 네 가족1', 2, [P(1), P(4)]],
  ['Business 단독2 + 형제1', 2, [P(1), P(1), P(2)]],
  ['Pro 단독1 + 가족(6인 입력)1 + 서비스 3인', 3, [P(1), P(6), P(3, { isService: true, isBonus: true })]]
].forEach(([label, base, photos]) => {
  const state = { marketing: 'N', photos: photos.map((p) => ({ ...p })), session: { itemGroup: 'prof', baseRetouchCount: base, companionFee: 15 } };
  const u = ui(state);
  const clientAmt = u.getRetouchExtraCount() * 10 + u.companionTotals().amount;
  const serverAmt = extra(photos, base, { ...caps('prof'), perPerson: false }) * 10 + companionOf(photos, 15).amount;
  if (clientAmt === serverAmt) { console.log(`  ✓ ${label} → 양쪽 €${serverAmt}`); return; }
  failed += 1;
  console.error(`  ✗ ${label} → 화면 €${clientAmt} / 서버 €${serverAmt}`);
});

MIRROR.forEach(([label, group, base, photos, opt]) => {
  const state = {
    marketing: opt.marketing,
    photos: photos.map((p) => ({ ...p })),
    session: { itemGroup: group, baseRetouchCount: base, marketingBonusCount: opt.bonusCount }
  };
  const client = ui(state).getRetouchExtraCount();
  const server = extra(photos, base, caps(group, { marketingAgreed: opt.marketing === 'Y', bonusCap: opt.bonusCount }));
  if (client === server) { console.log(`  ✓ ${label} → 양쪽 ${server}`); return; }
  failed += 1;
  console.error(`  ✗ ${label} → 화면 ${client} / 서버 ${server}`);
});

console.log('\n■ 유료 슬롯 분해 (한 컷이 반만 유료일 수 있다)');
{
  // pb(기본 1장) + 2인 컷 1장 → 그 컷의 2슬롯 중 1슬롯만 유료
  const state = { marketing: 'N', photos: [{ num: '1', persons: 2 }], session: { itemGroup: 'prof', baseRetouchCount: 1 } };
  eq('pb 2인 컷의 유료 슬롯', ui(state).photoPaidSlots(state.photos[0], 0), 1);
  const state2 = { marketing: 'N', photos: [{ num: '1', persons: 1 }, { num: '2', persons: 3 }], session: { itemGroup: 'prof', baseRetouchCount: 3 } };
  eq('pp 1인 컷(전액 무료)', ui(state2).photoPaidSlots(state2.photos[0], 0), 0);
  eq('pp 뒤따르는 3인 컷 유료 슬롯', ui(state2).photoPaidSlots(state2.photos[1], 1), 1);
}

if (failed) { console.error(`\n❌ ${failed}건 불일치`); process.exit(1); }
console.log('\n✅ 보정 슬롯 계산 전부 일치 (서버·화면 동일)');
