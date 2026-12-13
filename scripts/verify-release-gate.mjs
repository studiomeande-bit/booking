#!/usr/bin/env node
/**
 * verify-release-gate.mjs — Update 4 릴리스 게이트 중 "회귀" 항목 자동 검증
 *
 * 왜 필요한가: `docs/update-4-plan.md` 의 릴리스 게이트 5건 중 3건은 사람이 실제로
 * 예약/상담을 제출해야 하고(시트·캘린더·메일이 실제로 생김), 1건은 소유자만 가능하다
 * (GAS 200 버전 정리). 나머지 **회귀 항목만은 읽기 전용으로 기계 검증이 가능**하다.
 * 배포 전/후에 이 스크립트를 돌려 A1~A4 가 되돌아가지 않았는지 확인한다.
 *
 * 검사 항목
 *   [A1] GROUP_META 가 7타일이고 famevt/b2b 가 realGroup='biz', b2b 는 consultOnly
 *        → 백엔드 시맨틱 불변 + B2B 는 슬롯 미점유
 *   [A4] getDefaultSelectRetouchPrice_ 가 웨딩급 €20 / 그 외 €10 (주석 제외한 코드에서 — 은퇴한 암트·돌잔치·가족파티 부재까지)
 *   [가격] getWeekendSurcharge_ 에 amtp:50, dolp:50 → 평일 €350 / 토요일 €400
 *   [상수] LOYALTY_CREDIT_EUR_=20 · CONTRACT_MIN_TOTAL=500 · TRAVEL_KM_RATE_=0.30 (게이트가 없던 돈·법정 숫자)
 *   [세금] 부가세 19% — CONFIG.QUOTE_VAT_RATE + 코드에 7%/16% 환산 혼입 없음 · 굿샤인 유효 36개월
 *   [Phase 1] 라이브 init API 에서 biz 상담견적 상품의 가격이 0 이어야 한다
 *        (고정가 amtp·dolp 만 노출) — 내부 단가표가 고객에게 새지 않는지
 *   [회귀] 라이브 init API 에 pass/prof/stud/snap/wed 그룹이 살아 있는지
 *   [셀렉] select 루트가 /v2/ 로 301 되고 쿼리스트링이 보존되는지 (v1 삭제 후속)
 *
 * 사용법
 *   node scripts/verify-release-gate.mjs              # 소스 + 라이브
 *   node scripts/verify-release-gate.mjs --offline    # 소스만 (네트워크 없이)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const OFFLINE = process.argv.includes('--offline');

const fails = [];
const passes = [];
const skipped = [];
const ok = (msg) => passes.push(msg);
const bad = (msg) => fails.push(msg);

/* ---------- [A1] 첫 메뉴 9타일 (2026-12-08 백일·돌 baby · 형제·자매 sib 추가 — prof/stud 의 UI 전용 타일) ---------- */
const bookingJs = read('frontend/booking/booking.js');
const groupMetaBlock = bookingJs.slice(
  bookingJs.indexOf('const GROUP_META = {'),
  bookingJs.indexOf('\n};', bookingJs.indexOf('const GROUP_META = {'))
);
/* 최상위 키만(2칸 들여쓰기) — 중첩 label/sub 키를 세지 않는다. */
const tiles = [...groupMetaBlock.matchAll(/^ {2}([a-z][a-z0-9]*):\s*\{/gm)].map((m) => m[1]);
const EXPECTED_TILES = ['pass', 'cp', 'prof', 'baby', 'stud', 'sib', 'snap', 'wed', 'famevt', 'b2b'];   // cp = 컬러프로필(2026-12-13, prof UI 타일·2027부터)
if (tiles.join(',') === EXPECTED_TILES.join(',')) {
  ok(`[A1] 첫 메뉴 ${EXPECTED_TILES.length}타일 순서 일치: ${tiles.join(' · ')}`);
} else {
  bad(`[A1] GROUP_META 타일이 기대와 다름\n     기대: ${EXPECTED_TILES.join(', ')}\n     실제: ${tiles.join(', ')}`);
}
for (const key of ['famevt', 'b2b']) {
  const seg = groupMetaBlock.slice(groupMetaBlock.indexOf(`  ${key}: {`));
  if (/realGroup:\s*'biz'/.test(seg.slice(0, 400))) ok(`[A1] ${key}.realGroup='biz' (백엔드 시맨틱 불변)`);
  else bad(`[A1] ${key} 에 realGroup='biz' 가 없다 — 백엔드 그룹 시맨틱이 바뀌었을 수 있음`);
}
for (const [key, real] of [['baby', 'prof'], ['sib', 'stud']]) {
  const seg = groupMetaBlock.slice(groupMetaBlock.indexOf(`  ${key}: {`));
  if (new RegExp(`realGroup:\\s*'${real}'`).test(seg.slice(0, 300))) ok(`[A1] ${key}.realGroup='${real}' (UI 전용 타일)`);
  else bad(`[A1] ${key} 에 realGroup='${real}' 가 없다`);
}
{
  const seg = groupMetaBlock.slice(groupMetaBlock.indexOf('  b2b: {'));
  if (/consultOnly:\s*true/.test(seg.slice(0, 400))) ok('[A1] b2b.consultOnly=true (슬롯 미점유)');
  else bad('[A1] b2b.consultOnly 가 없다 — B2B 가 캘린더 슬롯을 점유할 수 있음');
}

/* ---------- [A4] 셀렉 리터칭 기본단가 ---------- */
const gs = read('appscript/Code.gs');
const retouchFn = gs.slice(
  gs.indexOf('function getDefaultSelectRetouchPrice_('),
  gs.indexOf('\n}', gs.indexOf('function getDefaultSelectRetouchPrice_('))
);
if (/g==='wed'\)\s*return\s*20/.test(retouchFn) && /isBefore2027Price_\(pricedAt\)\s*\?\s*10\s*:\s*15;?\s*$/.test(retouchFn.trim())) {
  ok('[A4] getDefaultSelectRetouchPrice_: wed→€20, 기본 €15 (2026 예약 €10)');
} else {
  bad('[A4] 셀렉 리터칭 기본단가 규칙이 바뀌었다 (wed→20 / else 2026 예약 10·이후 15 이어야 함)');
}
/* 주석을 걷어낸 **코드**에서만 본다. 2026-09-25 적발: 이 루프가 '암트'·'돌잔치'·'가족파티' 를 통과시킨 근거는
   €20 패턴이 아니라 **그 규칙이 은퇴했다고 적어 둔 주석**이었다("암트 예식·돌잔치·가족파티는 €10", 사장님 결정
   2026-09-17). 셋 중 하나라도 코드로 돌아오면 고객 안내(€20) ↔ 실제 청구(€10) 가 다시 갈린다 —
   그래서 이제 **있어야 할 것은 있는지, 은퇴한 것은 없는지**를 함께 본다. */
const retouchCode = retouchFn.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
for (const kw of ['웨딩', 'wedding', 'hochzeit']) {
  if (retouchCode.includes(kw)) ok(`[A4] €20 패턴에 '${kw}' 포함`);
  else bad(`[A4] €20 패턴에서 '${kw}' 가 빠졌다 — 웨딩 리터칭이 €10 으로 떨어진다`);
}
for (const kw of ['암트', '돌잔치', '가족파티']) {
  if (!retouchCode.includes(kw)) ok(`[A4] 은퇴한 €20 대상 '${kw}' 가 코드에 없다 (2026-09-17 결정)`);
  else bad(`[A4] '${kw}' 가 €20 패턴에 되돌아왔다 — 안내문 €20 ↔ 청구 €10 불일치 재발`);
}

/* ---------- [상수] 고객에게 나가는 돈·법정 트리거 숫자 고정 ----------
   2026-09-25 결함주입 실험(Code.gs 사본에 상수를 +1 하고 게이트 전체 실행)에서 **아무 게이트도 못 잡던**
   숫자들이다. 셋 다 한 글자 편집으로 고객 청구액이나 계약 의무가 바뀐다 — 바꿀 땐 이 줄을 같이 고칠 것.
   운영 노브(캐시 TTL·스캔 상한·백업 보존일 등)는 의도적으로 고정하지 않는다(소음만 늘어난다). */
for (const [name, want, why] of [
  ['LOYALTY_CREDIT_EUR_', '20', '3회차 혜택 −€20 — 고객 청구액'],
  ['CONTRACT_MIN_TOTAL', '500', '이 금액부터 계약서 필요 — 법적 의무 트리거'],
  ['TRAVEL_KM_RATE_', '0.30', 'EStG 자가용 km 공제액 — 세무 신고 숫자'],
]) {
  const m = gs.match(new RegExp(`const ${name}=(-?[0-9.]+);`));
  if (!m) bad(`[상수] ${name} 를 찾지 못했다 (${why}) — 이름이 바뀌었으면 이 검증기도 고칠 것`);
  else if (m[1] !== want) bad(`[상수] ${name} = ${m[1]} (기대 ${want}) — ${why}`);
  else ok(`[상수] ${name} = ${want} · ${why}`);
}

/* ---------- [세금] 부가세 19% 고정 ----------
   2026-09-25 결함주입: `CONFIG.QUOTE_VAT_RATE` 를 0.19→0.07 로, 장부·환불·세액 환산의 `/1.19` 를 `/1.07` 로
   바꿔도 **27개 게이트 전부 초록**이었다. 이 숫자가 틀리면 ELSTER 에 신고하는 넷토·세액이 통째로 틀린다.
   그래서 ① 설정 상수 ② 코드에 7%/16% 같은 다른 세율 제수가 끼어들지 않았는지를 함께 본다.
   1.20 이상(레이아웃 1.45·1.7 등)은 검사하지 않는다 — 부가세와 무관한 산술이라 소음만 된다. */
{
  const rate = gs.match(/QUOTE_VAT_RATE:\s*([0-9.]+),/);
  if (!rate) bad('[세금] CONFIG.QUOTE_VAT_RATE 를 찾지 못했다');
  else if (rate[1] !== '0.19') bad(`[세금] CONFIG.QUOTE_VAT_RATE = ${rate[1]} (기대 0.19 — 독일 부가세)`);
  else ok('[세금] CONFIG.QUOTE_VAT_RATE = 0.19');

  // 주석을 걷어낸 코드에서만 본다 (주석엔 `11px/1.45` 같은 줄간격 계산이 있다)
  const code = gs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const wrongRates = [...new Set((code.match(/[/*]\s*1\.(?:0\d|1[0-8])\b/g) || []))];
  if (wrongRates.length) bad(`[세금] 19% 아닌 부가세 환산이 코드에 있다: ${wrongRates.join(', ')} — 넷토·세액 계산이 갈린다`);
  else ok('[세금] 부가세 환산 제수가 1.19 하나뿐 (7%·16% 혼입 없음)');

  const months = gs.match(/GUTSCHEIN_VALID_MONTHS:\s*(\d+),/);
  if (!months) bad('[법정] CONFIG.GUTSCHEIN_VALID_MONTHS 를 찾지 못했다');
  else if (months[1] !== '36') bad(`[법정] GUTSCHEIN_VALID_MONTHS = ${months[1]} (기대 36 — 발행연도+3년 12/31 안내와 일치해야 한다)`);
  else ok('[법정] GUTSCHEIN_VALID_MONTHS = 36 (발행연도+3년)');
}

/* ---------- [가격] 토요일 할증 ---------- */
const surchargeFn = gs.slice(
  gs.indexOf('function getWeekendSurcharge_('),
  gs.indexOf('\n}', gs.indexOf('function getWeekendSurcharge_('))
);
for (const [id, amount] of [['amtp', 50], ['dolp', 50]]) {
  if (new RegExp(`${id}\\s*:\\s*${amount}`).test(surchargeFn)) {
    ok(`[가격] 토요일 할증 ${id}:+€${amount} → 평일 €350 / 토요일 €400`);
  } else {
    bad(`[가격] getWeekendSurcharge_ 에 ${id}:${amount} 이 없다 — 토요일 €400 이 깨졌을 수 있음`);
  }
}

/* ---------- 라이브 검사 ---------- */
const API_BASE = (read('frontend/shared/config.js').match(
  /'(https:\/\/script\.google\.com\/macros\/s\/[^']+\/exec)'/
) || [])[1];

/* 상담 견적으로만 안내하는 상품 — 가격이 0 이어야 한다(Phase 1).
   고정가 amtp/dolp 는 예외적으로 노출이 정상. */
const CONSULT_ONLY_IDS = ['biz', 'amtv', 'amtpr', 'amtvr', 'amtpp', 'amtvp', 'evp', 'evv'];
const FIXED_PRICE = { amtp: 350, dolp: 350 };

if (OFFLINE) {
  /* 건너뜀을 passes 에 넣으면 안 된다 — "전부 통과" 로 읽힌다(2026-09-25 적발: check-all 이 기본 --offline 이라
     **내부 단가 노출 검사와 셀렉 v1→v2 301 검사가 배포 흐름에서 한 번도 돌지 않았다**). 경고로만 남긴다. */
  skipped.push('[라이브] API·리다이렉트 검사 (내부 단가 노출 · 상품군 생존 · select 루트 301) — --offline');
} else if (!API_BASE) {
  bad('[라이브] shared/config.js 에서 API base URL 을 찾지 못했다');
} else {
  try {
    const res = await fetch(`${API_BASE}?api=init`, { redirect: 'follow' });
    const payload = await res.json();
    const products = payload?.data?.products || [];
    if (!products.length) throw new Error('products 가 비어 있다');

    const leaked = products.filter((p) => CONSULT_ONLY_IDS.includes(p.id) && Number(p.p) > 0);
    if (leaked.length === 0) {
      ok(`[Phase 1] 상담견적 상품 ${CONSULT_ONLY_IDS.length}종 전부 가격 0 — 단가표 미노출`);
    } else {
      bad(`[Phase 1] 🔴 내부 단가가 고객에게 노출됨: ${leaked.map((p) => `${p.id}=€${p.p}`).join(', ')}`);
    }

    for (const [id, expected] of Object.entries(FIXED_PRICE)) {
      const item = products.find((p) => p.id === id);
      if (!item) bad(`[회귀] 고정가 상품 ${id} 가 init 응답에서 사라졌다`);
      else if (Number(item.p) === expected) ok(`[회귀] ${id} 평일가 €${expected} 유지`);
      else bad(`[회귀] ${id} 가격이 €${expected} → €${item.p} 로 바뀌었다`);
    }

    const groups = new Set(products.map((p) => p.g));
    for (const g of ['pass', 'prof', 'stud', 'snap', 'wed', 'biz']) {
      if (groups.has(g)) ok(`[회귀] 그룹 ${g} 정상`);
      else bad(`[회귀] 그룹 ${g} 이 init 응답에 없다`);
    }
  } catch (err) {
    bad(`[라이브] init API 검사 실패: ${err.message}`);
  }

  /* select v1 삭제 후속 — 루트가 /v2/ 로 살아 넘어가는지 */
  try {
    const probe = 'RELEASEGATE';
    const res = await fetch(`https://select.studio-mean.com/?id=${probe}`, { redirect: 'manual' });
    const loc = res.headers.get('location') || '';
    if (res.status === 301 && loc.includes('/v2/')) {
      const followed = await fetch(`https://select.studio-mean.com/?id=${probe}`, { redirect: 'follow' });
      if (followed.url.includes('/v2/') && followed.url.includes(probe)) {
        ok('[셀렉] 루트 → /v2/ 301, 쿼리스트링 보존');
      } else {
        bad(`[셀렉] 리다이렉트는 되지만 쿼리가 사라졌다: ${followed.url}`);
      }
    } else {
      bad(`[셀렉] 🔴 루트 리다이렉트가 없다 (status=${res.status}, location=${loc || '없음'}) — 기존 v1 링크가 404`);
    }
  } catch (err) {
    bad(`[셀렉] 리다이렉트 검사 실패: ${err.message}`);
  }
}

/* ---------- 결과 ---------- */
console.log();
passes.forEach((m) => console.log(`  ✅ ${m}`));
if (fails.length) {
  console.log();
  fails.forEach((m) => console.log(`  ❌ ${m}`));
  console.log(`\n${fails.length}건 실패 / ${passes.length}건 통과\n`);
  process.exit(1);
}
if (skipped.length) {
  console.log();
  skipped.forEach((m) => console.log(`  ⏭️ ${m}`));
  console.log(`\n⚠️ 소스 항목 ${passes.length}건 통과 · 라이브 항목 ${skipped.length}건 미검사`
    + ` — 배포 전에는 \`node scripts/check-all.mjs --online\` 로 한 번 더 돌릴 것.`);
} else {
  console.log(`\n✅ 회귀 항목 ${passes.length}건 전부 통과(라이브 포함).`);
}
console.log('\n⚠️  이 스크립트가 검증하지 못하는 릴리스 게이트 (사람이 해야 함):');
console.log('   · B2C 행사 예약 1건 실제 제출 (시트+캘린더+메일 생성됨)');
console.log('   · B2B 상담 제출 후 캘린더 이벤트가 안 생기는지 확인');
console.log('   · 사장님 미결 2건 (서비스컷 v2 실세션, 예약 수정 저장 @585)');
console.log('   · GAS 200 버전 정리 (소유자 권한)\n');
