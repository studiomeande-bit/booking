#!/usr/bin/env node
/* 손님 메일의 언어 — 독일어·영어 확정 메일의 세부내역에 한국어가 섞이지 않는지(2026-12-31: 평범한 예약에서 60가지 줄이 한국어였다).
   장부에 남는 글(buildBookingDetailsText_)은 파서가 되읽으므로 한국어 표시가 그대로 있어야 한다.
   실행: node scripts/check-mail-language.mjs */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const gs = readFileSync(new URL('../appscript/Code.gs', import.meta.url), 'utf8');
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub), apply: () => stub });
const ctx = vm.createContext({ console, Utilities: stub, SpreadsheetApp: stub, PropertiesService: stub, CacheService: stub, CalendarApp: stub, Logger: stub, Session: stub, LockService: stub, ScriptApp: stub, UrlFetchApp: stub, HtmlService: stub, DriveApp: stub, MailApp: stub, GmailApp: stub });
vm.runInContext(gs, ctx);
let bad = 0, n = 0;
const ok = (c, label, got) => { n++; if (!c) { bad++; console.error('  ✗', label, got === undefined ? '' : '— ' + JSON.stringify(got).slice(0, 300)); } };
const rows = (html) => [...html.matchAll(/<tr><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td><\/tr>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, '')]);

const data = { name: 'Test', phone: '1', email: 'a@b.c', bgColors: ['white', 'sky'], babyType: 'dol', babyName: 'Ben', privacy_terms_accepted: true, contract_terms_accepted: true, marketing: true, businessInvoiceNeeded: true, businessInvoiceRef: 'PO 7', businessDetails: 'Sommerfest' };
const base = { people: 1, itemGroup: 'prof', productLabelEn: 'Profile', productLabelDe: 'Profil', productLabelKo: '프로필', totalPrice: 100, depositAmount: 50, balanceAmount: 50, passAddon: true, passAddonPeople: 1, passAddonDur: 15 };
const quotes = [
  { ...base, ageGroup: 'kids', kidsDiscount: 10, familyDiscount: 15, returnDiscount: 5, eventDiscount: 5, earlyBirdDiscount: 5, marketingDiscount: 5, weekendSurcharge: 30 },
  { ...base, ageGroup: 'senior', seniorDiscountLabel: '시니어 평일 무료 혜택' }, { ...base, ageGroup: 'senior', seniorDiscountLabel: '시니어 평일 할인 -10€' }, { ...base, ageGroup: 'baby', seniorDiscountLabel: '시니어 토요일 할인 -5€' },
  ...['photo', 'video', 'hybrid'].map((businessMode) => ({ ...base, itemGroup: 'biz', businessMode, businessHours: 2, businessVideoEdit: 'basic', businessAddonKeys: ['drone'], isQuoteOnly: businessMode === 'video' })),
];
const memo = '[돌촬영] [배경1:white][배경2:sky] [여권콤보:1명] [나이:3] Bitte ohne Brille.';
for (const lang of ['de', 'en']) for (const [i, q] of quotes.entries()) for (const paymentMethod of ['계좌이체', '카드', '현금', '굿샤인', '마이리얼트립']) for (const d of [data, { ...data, babyType: 'baekil', privacy_terms_accepted: '', gdprConsent: 'N', contract_terms_accepted: 'N', aiConsent: true, marketing: false }]) {
  const left = rows(ctx.buildBookingDetailsHtml_({ ...d, lang }, q, { lang, memo, paymentMethod })).filter((r) => /[가-힣]/.test(r.join(' ')));
  ok(!left.length, `${lang} ${i} ${paymentMethod}`, left);
}
const conf = Object.fromEntries(rows(ctx.buildBookingDetailsHtml_({ name: 'Test', lang: 'de', memo, privacy_terms_accepted: 'Y', contract_terms_accepted: 'Y', marketing: 'N' }, { people: 1 }, { lang: 'de', memo, localProductName: 'Profil' })));   // 확정 메일은 장부의 꼬리표에서 되살린다
ok(conf.Hintergrund === 'Weiß, Himmelblau', '배경은 제 칸으로', conf); ok(conf['Baby-Details'] === 'Erster Geburtstag', '돌은 제 칸으로', conf); ok(/^1 Pers\., \d+ Min\. zusätzlich$/.test(conf['Passfoto-Kombi'] || ''), '여권 콤보는 제 칸으로', conf);
ok(conf['Wunsch/Notiz'] === 'Bitte ohne Brille.', '요청사항에는 손님이 쓴 말만', conf); ok(conf.Einwilligungen === 'Datenschutz: ja | Vertragsbedingungen: ja | Marketing: nein', '동의 줄', conf);
const own = rows(ctx.buildBookingDetailsHtml_({ ...data, name: '키즈 카드', lang: 'de' }, quotes[0], { lang: 'de', memo: '현금 카드 이야기' })); ok(own.some((r) => r[1] === '키즈 카드') && own.some((r) => r[1] === '현금 카드 이야기'), '손님이 적은 칸은 그대로', own);
const sheet = ctx.buildBookingDetailsText_({ ...data, lang: 'de' }, quotes[0], { lang: 'de', memo }); ok(/돌촬영/.test(sheet) && /토요일 추가금/.test(sheet) && /\[여권콤보:1명\]/.test(sheet), '장부 글은 한국어 표시 그대로', sheet);
ok(/개인정보 Y/.test(ctx.buildBookingDetailsHtml_({ ...data, lang: 'ko' }, quotes[0], { lang: 'ko', memo, keepAuditMemo: true })), '사장님 메일은 원문 그대로');
console.log(bad ? `✗ 메일 언어 ${bad}/${n}건 실패` : `✓ 메일 언어 ${n}건 통과`); process.exit(bad ? 1 : 0);
