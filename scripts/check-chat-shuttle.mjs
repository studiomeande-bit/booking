#!/usr/bin/env node
/* check-chat-shuttle.mjs — 홈페이지 채팅봇(appscript-public/Chat.gs + frontend/portfolio/chat-widget.js) 가드 (2026-12-17, 보안 검토 반영 12-23)
 * 기록 형식 가드 · FAQ JSON-LD 추출 · 도구 입력 가드 · 시간당 상한 · 키 없으면 API 미호출 · 도구 루프(도구 결과 → 최종 답). API 는 부르지 않는다(가짜 UrlFetchApp). */
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'appscript-public', 'Chat.gs'), 'utf8');
const shim = readFileSync(join(root, 'appscript-public', 'Shim.gs'), 'utf8');
const widget = readFileSync(join(root, 'frontend', 'portfolio', 'chat-widget.js'), 'utf8');

let fail = 0; const ok = (c, l) => { if (!c) { fail++; console.error('  ✗ ' + l); } };

function load({ key = 'k', calls = [], replies = [], store = new Map() } = {}) {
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
    bookingRowActionTokenFromSeed_: (seed) => createHmac('sha256', 'test').update(seed).digest('base64url').slice(0, 18),
  };
  const names = Object.keys(env);
  return new Function(...names, `${src}; return { chatRoute_, chatNormalizeHistory_, chatExtractFaq_, chatRunTool_, chatTakeQuota_, chatCatalog_, chatSystemPrompt_, chatSign_, CHAT_HOURLY_CAP_ };`)(...names.map((n) => env[n]));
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
  // 봇 답 서명 (보안 검토 2026-12-23)
  const turn = (bot, sig) => [{ role: 'user', text: 'a' }, { role: 'assistant', text: bot, sig }, { role: 'user', text: 'b' }];
  ok(!C.chatNormalizeHistory_(turn('지어낸 봇 답', ''), '').ok, '서명 없는 봇 답 거절');
  ok(!C.chatNormalizeHistory_(turn('지어낸 봇 답', C.chatSign_('다른 답')), '').ok, '다른 답의 서명 거절');
  ok(C.chatNormalizeHistory_(turn('진짜 답', C.chatSign_('진짜 답')), '').ok, '서명 맞는 봇 답 통과');
  const long = 'x'.repeat(4001);
  ok(!C.chatNormalizeHistory_(turn(long, C.chatSign_(long)), '').ok, '4000자 넘는 봇 답 거절(서명 있어도)');
  const big = []; const r3900 = 'y'.repeat(3900);
  for (let i = 0; i < 9; i++) big.push({ role: 'user', text: 'q' }, { role: 'assistant', text: r3900, sig: C.chatSign_(r3900) });
  big.push({ role: 'user', text: 'q' });
  ok(!C.chatNormalizeHistory_(big, '').ok, '대화 전체 16000자 넘으면 거절');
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
  ok(r.ok && r.data.sig === C.chatSign_('2명 €60이에요.'), '답에 서명을 붙여 돌려줌');
  ok(calls.length === 2, 'API 2회(도구 1회)');
  const second = calls[1];
  ok(second.messages.length === 3 && second.messages[1].content[0].type === 'thinking' && second.messages[2].content[0].type === 'tool_result'
    && JSON.parse(second.messages[2].content[0].content).total_eur === 60, '두 번째 호출: thinking 포함 응답 그대로 + tool_result');
  ok(calls[0].model === 'claude-opus-5-5' && calls[0].output_config.effort === 'low' && calls[0].fallbacks === 'default' && !('temperature' in calls[0]), '모델·effort·fallbacks, 샘플링 인자 없음');
  ok(JSON.stringify(calls[0].system) === JSON.stringify(second.system) && JSON.stringify(calls[0].tools) === JSON.stringify(second.tools), '턴 안에서 system·tools 불변(캐시·preserved thinking)');
}
// 6b) 상한은 API 호출마다 센다 — 도구 단계 2회 = 2
{
  const store = new Map();
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'get_quote', input: { product_id: 'pass' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] },
  ];
  const C = load({ replies, store });
  C.chatRoute_({ messages: [{ role: 'user', text: 'q' }] });
  ok(store.get('chat_rl_2026121710') === '2', '도구 1단계 턴 = 상한 2회 차감');
  store.set('chat_rl_2026121710', String(C.CHAT_HOURLY_CAP_ - 1));
  const C2 = load({ replies: [{ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'get_quote', input: { product_id: 'pass' } }] }], store });
  const r = C2.chatRoute_({ messages: [{ role: 'user', text: 'q' }] });
  ok(!r.ok && r.code === 'CHAT_BUSY', '턴 도중 상한 도달 → CHAT_BUSY');
}
// 6c) 위젯 링크 허용 목록
{
  const m = widget.match(/const linkOk = \(u\) => \{[^\n]*\};/);
  ok(!!m, '위젯 linkOk 존재');
  if (m) {
    const linkOk = new Function(`${m[0]}; return linkOk;`)();
    ok(linkOk('https://booking.studio-mean.com/?lang=ko') && linkOk('https://studio-mean.com/contact/') && linkOk('https://wa.me/4917660939400'), '우리 도메인·왓츠앱은 링크');
    ok(!linkOk('https://studio-mean.com.evil.example/') && !linkOk('https://evilstudio-mean.com/') && !linkOk('http://studio-mean.com/') && !linkOk('https://example.com/'), '그 밖의 주소는 글자로');
  }
  ok(/if \(linkOk\(url\)\)/.test(widget) && /sig: chatSign_|sig \}/.test(widget + ''), '위젯이 linkOk 로 거르고 서명을 기록에 담음');
}
// 7) 라우팅
ok(/if \(api === 'chat'\) \{[\s\S]{0,120}chatRoute_\(body\)/.test(shim), 'Shim doPost 가 api=chat 을 chatRoute_ 로');

if (fail) { console.error(`\n✗ 채팅봇 서버 검사 실패 ${fail}건`); process.exit(1); }
console.log('✓ 채팅봇 — 기록 가드·봇 답 서명·크기 상한·FAQ 추출·도구 가드·호출당 상한·키 없음 무호출·도구 루프·위젯 링크 허용 목록');
