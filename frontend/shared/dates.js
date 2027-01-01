/* 손님 화면의 날짜와 시간. 자료 그대로(2027-01-15 14:30) 보여 주지 않고 그 나라 말로 적는다. ymd = 'yyyy-mm-dd', hm = 'hh:mm' */
const TAG = { ko: 'ko-KR', de: 'de-DE', en: 'en-US' };
export const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
export const berlinToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
const year = (ymd) => (Math.abs(Date.parse(ymd) - Date.parse(berlinToday())) < 300 * 864e5 ? {} : { year: 'numeric' });   // 헷갈릴 만큼 먼 날에만 해를 적는다
const say = (ymd, lang, o) => new Intl.DateTimeFormat(TAG[lang] || TAG.ko, { timeZone: 'UTC', ...o }).format(new Date(`${ymd}T12:00:00Z`));
const glue = (s) => s.replace(/(\d\.) (?=\D)|(?<=[a-z]) (?=\d)/g, '$1\u00a0');   // '15. Januar', 'January 15' 은 줄 끝에서 갈라지지 않게

export function dayText(ymd, lang, weekday) {
  return isYmd(ymd) ? glue(say(ymd, lang, { month: 'long', day: 'numeric', ...(weekday ? { weekday: 'long' } : {}), ...year(ymd) })) : String(ymd || '');
}
/* 영어도 24시간 — 예약 화면과 확인 메일이 그렇게 적는다 */
export function timeText(hm, lang) {
  const t = String(hm || '').trim();
  return /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, '0') + (lang === 'de' ? '\u00a0Uhr' : '') : '';
}
/* 1월 15일 금요일 14:30 / Freitag, 15. Januar, 14:30 Uhr / Friday, January 15, 14:30 */
export function momentText(ymd, hm, lang) {
  const t = timeText(hm, lang);
  return dayText(ymd, lang, true) + (t ? (lang === 'ko' ? ' ' : ', ') + t : '');
}
/* 2월 5일에서 12일 사이 / zwischen dem 5. und 12. Februar / between February 5 and 12 */
export function spanText(a, b, lang) {
  const same = a.slice(0, 7) === b.slice(0, 7), day = String(Number((lang === 'de' ? a : b).slice(8)));
  if (lang === 'de') return `zwischen dem ${same ? `${day}.` : dayText(a, lang)} und ${dayText(b, lang)}`;
  if (lang === 'en') return `between ${dayText(a, lang)} and ${same ? day : dayText(b, lang)}`;
  return `${dayText(a, lang)}에서 ${same ? `${day}일` : dayText(b, lang)} 사이`;
}
