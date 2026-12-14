#!/usr/bin/env node
/* check-bank-csv-watch.mjs — 은행 CSV 자동 가져오기: DB 형식 판별·가져올 기간(지난번 다음 날 ~ 내려받은 날 전날) */
import { bankCsvDates, bankCsvInfo, importWindow } from './bank-csv-watch.mjs';
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const csv = '﻿Umsätze\nKonto;Filial-/Kontonummer;IBAN;Währung\nBusiness BasicKonto;100 6591176 00;DE00;EUR\n\n2.12.2026 - 14.12.2026\nLetzter Kontostand;;;;1,00;EUR\nBuchungstag;Wert;Umsatzart;Begünstigter\n2.12.2026;2.12.2026;SEPA;A;x;;;;;;;-10,00\n13.12.2026;13.12.2026;Karte;B;x;;;;;;;-5,00\n14.12.2026;14.12.2026;Karte;C;x;;;;;;;-7,00\nKontostand;14.12.2026;;;1,00;EUR\n';
const d = bankCsvDates(csv);
ok(d && d.join() === '2026-12-02,2026-12-13,2026-12-14', 'DB 형식 거래일 읽기(잔액 줄 제외)', d);
ok(bankCsvDates('Datum;Betrag\n1.1.2026;5') === null, 'DB 형식 아니면 null');
const w = importWindow({ dates: d, lastEnd: '2026-12-01', downloaded: '2026-12-14' });
ok(w.start === '2026-12-02' && w.end === '2026-12-13' && w.count === 2, '지난번 다음 날 ~ 내려받은 날 전날 (당일분은 다음 번)', w);
ok(importWindow({ dates: d, lastEnd: '2026-12-13', downloaded: '2026-12-14' }).skip, '새 기간 없으면 건너뜀');
ok(importWindow({ dates: d, lastEnd: '2026-12-12', downloaded: '2026-12-14' }).start === '2026-12-13', '겹치는 앞부분은 다시 안 넣음');
ok(importWindow({ dates: ['2027-01-02'], lastEnd: '2026-12-31', downloaded: '2027-01-05' }).start === '2027-01-01', '해 바뀜');
const info = bankCsvInfo(csv);
ok(info.account === '100659117600' && info.from === '2026-12-02' && info.to === '2026-12-14', '본문 계좌번호·조회 기간 읽기', info);
ok(bankCsvInfo(csv.replace('100 6591176 00', '200 1234567 00')).account !== '100659117600', '다른 계좌면 계좌번호가 달라 걸러짐');
const gap = importWindow({ dates: d, lastEnd: '2026-11-25', downloaded: '2026-12-14', from: '2026-12-02' });
ok(gap.skip && gap.gap, '조회 기간이 지난번 끝 다음 날보다 늦으면 빈틈 — 가져오지 않음', gap);
ok(importWindow({ dates: d, lastEnd: '2026-12-01', downloaded: '2026-12-14', from: '2026-12-02' }).start === '2026-12-02', '조회 기간이 딱 이어지면 통과');
console.log(fail ? `FAIL ${fail}` : 'PASS check-bank-csv-watch');
process.exit(fail ? 1 : 0);
