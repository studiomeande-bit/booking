import { READ, READ_SHUTTLE, buildPayloadUrl, buildReadUrl, buildUrl, parseJsonResponse, postPayload, readPayloadViaShuttle, readViaShuttle, requestJson, takeEarlyResponse } from './api-core.js';
import { CONFIG } from './config.js';

/* 고객이 자유입력을 담아 보내는 '제출' 계열은 전부 POST 다(booking·walkin-intake·consultation·waitlist-join).
   GET + ?payload= 는 URL 길이 한계에 걸린다 — 실측 2026-08-27: URL 약 12,000자 초과 시 구글이 HTTP 400.
   한글은 URL 인코딩에서 1자가 9자가 되므로 요청사항 한글 1,300자 남짓이면 넘긴다. 상세 = api-core.js 주석.
   조회 계열(quote·contact-lookup·address-lookup·gutschein-validate 등)은 payload 가 짧아 GET 을 유지한다.
   requestJson / READ(25초 + 1회 재시도)는 api-core.js 에 있다 — 셀렉 조회와 공유. */

/* 협력업체 클릭 집계 — 응답을 기다리지 않는다(링크는 이미 새 탭에서 열렸다).
   keepalive 로 페이지가 바뀌어도 전송이 살아남는다. 실패는 조용히 무시: 집계 때문에
   고객 흐름을 막지 않는다. 개인정보는 보내지 않는다(업체·출처·언어·상품군만). */
export function pingPartnerClick({ partnerId, source, lang, itemGroup, linkKind }) {
  if (!partnerId) return;
  try {
    fetch(buildUrl('partner-click', { p: partnerId, s: source || 'web', lang: lang || '', g: itemGroup || '', l: linkKind || '' }), {
      method: 'GET',
      keepalive: true,
      cache: 'no-store',
      mode: 'no-cors'
    }).catch(() => {});
  } catch { /* ignore */ }
}

/* 예약 퍼널·협력업체 노출 집계 — pingPartnerClick 과 같은 원칙(기다리지 않음 · 실패 무시 · 개인정보 없음).
   kind: visit | start | submit | partner_view(targets=업체 id 배열).
   주소에 ?smoke=1 이 있으면 출처를 smoke 로 보내 통계에서 빠진다(배포 점검용). 자동화 브라우저·봇은 보내지 않는다. */
export function pingSiteEvent(kind, { targets, lang, itemGroup } = {}) {
  try {
    if (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent || '')) return;
    const source = /[?&]smoke=1/.test(window.location.search) ? 'smoke' : 'web';
    fetch(buildUrl('site-event', { k: kind, t: (targets || []).join(','), s: source, lang: lang || '', g: itemGroup || '' }), {
      method: 'GET',
      keepalive: true,
      cache: 'no-store',
      mode: 'no-cors'
    }).catch(() => {});
  } catch { /* ignore */ }
}

export function fetchPartners() {
  return requestJson(buildUrl('partners'), READ);
}

/* 조회 4종(init·calendar-batch·slots·quote)은 셔틀 먼저 — readViaShuttle 은 api-core.js(셀렉 조회와 공유). */
export async function fetchInitData() {
  // booking/index.html <head> 가 번들보다 먼저 띄운 요청(window.__smInitEarly)이 있으면 그걸 쓴다 — 한 번만, 실패·지연이면 정상 경로.
  const early = await takeEarlyResponse('__smInitEarly');
  if (early) { try { return await parseJsonResponse(early); } catch (error) { /* 정상 경로로 */ } }
  return readViaShuttle('init');
}

export function fetchCalendarBatch({ year, month, totalDur, itemGroup }) {
  return readViaShuttle('calendar-batch', { year, month, totalDur, itemGroup });
}

export function fetchSlots({ date, totalDur, itemGroup }) {
  return readViaShuttle('slots', { date, totalDur, itemGroup });
}

/* 그 달의 날짜별 슬롯을 한 번에(셔틀 전용 slots-month — 메인엔 없는 라우트라 폴백하지 않는다). 실패·미지원이면 null:
   호출자는 날짜별 fetchSlots 로 그대로 동작한다. month 는 calendar-batch 와 같은 0-기준. */
export async function fetchSlotsMonth({ year, month, totalDur, itemGroup }) {
  if (!CONFIG.readApiBaseUrl || CONFIG.readApiBaseUrl === CONFIG.apiBaseUrl) return null;
  try { return await requestJson(buildReadUrl('slots-month', { year, month, totalDur, itemGroup }), READ_SHUTTLE); }
  catch (error) { return null; }
}

export function fetchQuote(data) {
  return readPayloadViaShuttle('quote', data);   // 가격 계산은 읽기 전용 — 셔틀 먼저(브라우저 실측 메인 5.7초)
}

export function fetchReturnEligibility(data) {
  return requestJson(buildPayloadUrl('return-check', data), READ);
}

export function submitBooking(data, requestId) {
  return postPayload('booking', data, { requestId });
}

export function submitWalkinIntake(data, requestId) {
  return postPayload('walkin-intake', data, { requestId });
}

export function fetchWalkinToken() {
  return requestJson(buildUrl('walkin-token'), READ);
}

export function submitConsultation(data, requestId) {
  return postPayload('consultation', data, { requestId });
}

export function joinWaitlist(data, requestId) {
  return postPayload('waitlist-join', data, { requestId });
}

export function lookupContact(data) {
  return requestJson(buildPayloadUrl('contact-lookup', data), READ);
}

export function lookupAddress(data) {
  return requestJson(buildPayloadUrl('address-lookup', data), READ);
}

export function fetchGutscheinTicket(code) {
  return requestJson(buildUrl('gutschein-ticket', { code }), READ);
}

export function validateGutschein(data) {
  return requestJson(buildPayloadUrl('gutschein-validate', data), READ);
}

/* 이벤트 당첨 코드(굿샤인 아님) — 조회 전용, hold 없음. 1회용은 예약 제출 때 서버가 굳힌다. */
export function checkPrizeCode(data) {
  return requestJson(buildPayloadUrl('prize-code-check', data), READ);
}

export function holdGutschein(data, requestId) {
  return requestJson(buildPayloadUrl('gutschein-hold', data, { requestId }));
}

export function releaseGutschein(data) {
  return requestJson(buildPayloadUrl('gutschein-release', data));
}

export function buildGutscheinReleaseUrl(data) {
  return buildPayloadUrl('gutschein-release', data);
}
