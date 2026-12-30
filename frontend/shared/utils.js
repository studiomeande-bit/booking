export function createRequestId(prefix = 'req') {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function pad2(value) {
  return String(value).padStart(2, '0');
}

export function formatMonthLabel(year, monthIndex, lang = 'ko') {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long' })
      .format(new Date(year, monthIndex, 1));
  }
  if (lang === 'de') {
    return new Intl.DateTimeFormat('de-DE', { year: 'numeric', month: 'long' })
      .format(new Date(year, monthIndex, 1));
  }
  return `${year}년 ${monthIndex + 1}월`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/* 이름 칸 규칙(사장님 2026-12-30: 이메일·특수기호 금지) — 모든 언어의 글자와 띄어쓰기, 실제 이름에 들어가는 하이픈·아포스트로피·마침표만.
   서버(Code.gs isPersonName_)와 같은 규칙. 폰 연락처에서 붙여 넣을 때 딸려 오는 보이지 않는 서식 문자는 무시한다. */
export function isPersonName(value) {
  const name = String(value || '').replace(/\p{Cf}/gu, '').trim();
  return /^[\p{L}\p{M}\p{Pd}\s.'’‘´`]+$/u.test(name) && /\p{L}/u.test(name);
}

export const NAME_RULE_TEXT = {
  ko: '이름은 글자로만 적어 주세요. 이메일 주소, 숫자, 기호는 쓸 수 없습니다.',
  en: 'Please enter the name in letters only. Email addresses, numbers and symbols are not accepted.',
  de: 'Bitte geben Sie den Namen nur in Buchstaben ein. E-Mail-Adressen, Zahlen und Sonderzeichen sind nicht möglich.'
};
