#!/usr/bin/env node
/* check-chat-shuttle.mjs — 홈페이지 채팅봇(appscript-public/Chat.gs) 서버 가드 (2026-12-17)
 * 기록 형식 가드 · FAQ JSON-LD 추출 · 도구 입력 가드 · 시간당 상한 · 키 없으면 API 미호출 · 도구 루프(도구 결과 → 최종 답). API 는 부르지 않는다(가짜 UrlFetchApp). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'appscript-public', 'Chat.gs'), 'utf8');
const shim = readFileSync(join(root, 'appscript-public', 'Shim.gs'), 'utf8');

let fail = 0; const ok = (c, l) => { if (!c) { fail++; console.error('  ✗ ' + l); } };

function load({ key = 'k', calls = [], replies = [] } = {}) {
  const store = new Map();
  const env = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'ANTHROPIC_API_KEY' ? key : null) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (store.has(k) ? store.get(k) : null), put: (k, v) => store.set(k, v) }) },
    Utilities: { formatDate: (d, tz, f) => (f === 'yyyyMMddHH' ? '2026121710' : f === 'EEEE' ? 'Saturday' : '2026-12-17 (Thursday)') },
    UrlFetchApp: {
      fetch: (url, opt) => { calls.push(JSON.parse(opt.payload)); const r = replies.shift(); return { getResponseCode: () => 200, getContentText: () => JSON.stringify(r) }; },
      fetchAll: () => [],
    },
    console: { error() {} },
    jsonOk_: (d) => ({ ok: true, data: d }),
    jsonError_: (c, m) => ({ ok: false, code: c, message: m }),
    getCustomerProducts_: () => [{ id: 'pass', g: 'pass', p: 30, d: 15, nameKo: '여권', nameDe: 'Pass', nameEn: 'Pass', descKo: '', descDe: '' },
                                 { id: 'pb', g: 'prof', p: 55, pNext: 65, d: 15, nameKo: '프로필', nameDe: 'Profil', nameEn: 'Profile', descKo: '', descDe: '' }],
    getSettingsMap_: () => ({ notice_ko: '공지', notice_de: 'Hinweis' }),
    getPromoConfig_: () => ({ start: '2026-12-19', end: '2026-12-19' }),
    isPromoEnabledForCustomer_: () => false,
    getPromoProducts_: () => [],
    calculateQuote_: (r) => ({ productLabelDe: r.itemId, people: r.people, totalPrice: 30 * r.people, isDeposit: false, depositAmount: 0, balanceAmount: 30 * r.people, shootDuration: 15, totalDuration: 20, itemGroup: 'pass', weekendSurcharge: 0 }),
    getPublicSlots_: (d, dur, g) => [{ time: '09:30', status: 'available' }, { time: '10:00', status: 'request_only', manualReviewRequired: true }],
  };
  const names = Object.keys(env);
  return new Function(...names, `${src}; return { chatRoute_, chatNormalizeHistory_, chatExtractFaq_, chatRunTool_, chatTakeQuota_, chatCatalog_, chatSystemPrompt_, CHAT_HOURLY_CAP_ };`)(...names.map((n) => env[n]));
}

// 1) 기록 가드
{
  const C = load();
  ok(!C.chatNormalizeHistory_([], '').ok, '빈 기록 거절');
  ok(!C.chatNormalizeHistory_([{ role: 'assistant', text: 'hi' }], '').ok, '봇으로 시작하면 거절');
  ok(!C.chatNormalizeHistory_([{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }], '').ok, '봇으로 끝나면 거절');
  ok(!C.chatNormalizeHistory_([{ role: 'user', text: 'a' }, { role: 'user', text: 'b' }], '').ok, '번갈지 않으면 거절');
  ok(!C.chatNormalizeHistory_([{ role: 'user', text: 'x'.repeat(1001) }], '').ok, '1000자 넘는 질문 거절');
  ok(!C.chatNormalizeHistory_([{ role: 'system', text: 'x' }], '').ok, 'system 역할 주입 거절');
  const h = C.chatNormalizeHistory_([{ role: 'user', text: ' 여권 얼마? ' }], '/ko/passport-photo/<script>');
  ok(h.ok && h.messages[0].content === '[Seite: /ko/passport-photo/script]\n여권 얼마?', '페이지 경로 정리 후 첫 메시지에 붙임');
}
// 2) FAQ 추출 (FAQPage JSON-LD, @graph 포함, 태그 제거)
{
  const C = load();
  const html = '<script type="application/ld+json">{"@context":"x","@graph":[{"@type":"WebPage"},{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Wie lange?","acceptedAnswer":{"@type":"Answer","text":"Ca. <b>15</b> Min."}}]}]}</script>'
    + '<script type="application/ld+json">{broken</script>';
  const qa = C.chatExtractFaq_(html);
  ok(qa.length === 1 && qa[0] === 'F: Wie lange?\nA: Ca. 15 Min.', 'FAQ 추출·태그 제거·깨진 JSON 무시');
}
// 3) 도구 가드
{
  const C = load();
  const cat = C.chatCatalog_();
  ok(C.chatRunTool_('get_quote', { product_id: 'nope' }, cat).error, '모르는 상품 거절');
  const q = C.chatRunTool_('get_quote', { product_id: 'pass', people: 99 }, cat);
  ok(q.people === 30 && q.total_eur === 900, '인원 상한 30');
  ok(C.chatRunTool_('check_availability', { product_id: 'pass', date: '19.12.2026' }, cat).error, '날짜 형식 거절');
  const a = C.chatRunTool_('check_availability', { product_id: 'pass', date: '2026-12-19' }, cat);
  ok(a.times.join(',') === '09:30,10:00' && a.needs_confirmation === true, '빈 시간·확인 필요 표시');
  const sys = C.chatSystemPrompt_(cat);
  ok(sys.includes('[pb]') && sys.includes('ab 01.01.2027: €65') && sys.includes('Hinweis'), '시스템 프롬프트에 상품·2027 가격·공지');
}
// 4) 시간당 상한
{
  const C = load();
  let n = 0; while (C.chatTakeQuota_()) n++;
  ok(n === C.CHAT_HOURLY_CAP_, `시간당 ${C.CHAT_HOURLY_CAP_}회 뒤 차단`);
}
// 5) 키 없으면 API 를 부르지 않는다
{
  const calls = [];
  const C = load({ key: '', calls });
  const r = C.chatRoute_({ lang: 'ko', messages: [{ role: 'user', text: '안녕' }] });
  ok(!r.ok && r.code === 'CHAT_UNAVAILABLE' && calls.length === 0, '키 없음: CHAT_UNAVAILABLE, 호출 0');
}
// 6) 도구 루프: tool_use → tool_result 를 같은 턴에 덧붙여 재호출 → 최종 텍스트
{
  const calls = [];
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'get_quote', input: { product_id: 'pass', people: 2 } }] },
    { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's2' }, { type: 'text', text: '2명 €60이에요.' }] },
  ];
  const C = load({ calls, replies });
  const r = C.chatRoute_({ lang: 'ko', page: '/ko/', messages: [{ role: 'user', text: '여권 2명 얼마?' }] });
  ok(r.ok && r.data.reply === '2명 €60이에요.', '최종 답 텍스트만 돌려줌');
  ok(calls.length === 2, 'API 2회(도구 1회)');
  const second = calls[1];
  ok(second.messages.length === 3 && second.messages[1].content[0].type === 'thinking' && second.messages[2].content[0].type === 'tool_result'
    && JSON.parse(second.messages[2].content[0].content).total_eur === 60, '두 번째 호출: thinking 포함 응답 그대로 + tool_result');
  ok(calls[0].model === 'claude-opus-5-5' && calls[0].output_config.effort === 'low' && calls[0].fallbacks === 'default' && !('temperature' in calls[0]), '모델·effort·fallbacks, 샘플링 인자 없음');
  ok(JSON.stringify(calls[0].system) === JSON.stringify(second.system) && JSON.stringify(calls[0].tools) === JSON.stringify(second.tools), '턴 안에서 system·tools 불변(캐시·preserved thinking)');
}
// 7) 라우팅
ok(/if \(api === 'chat'\) \{[\s\S]{0,120}chatRoute_\(body\)/.test(shim), 'Shim doPost 가 api=chat 을 chatRoute_ 로');

if (fail) { console.error(`\n✗ 채팅봇 서버 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 채팅봇 서버 — 기록 가드·FAQ 추출·도구 가드·시간당 상한·키 없음 무호출·도구 루프');
