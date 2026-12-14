#!/usr/bin/env node
/* check-bank-csv-watch.mjs — 은행 CSV 자동 가져오기: DB 형식 판별·가져올 기간(지난번 다음 날 ~ 내려받은 날 전날) */
import { bankCsvDates, importWindow } from './bank-csv-watch.mjs';
let fail = 0; const ok = (c, l, g) => { if (!c) { fail++; console.error('  ✗ ' + l + (g === undefined ? '' : ' — ' + JSON.stringify(g))); } };
const csv = '﻿Umsätze\nKonto;Filial-/Kontonummer;IBAN;Währung\nx\n\n2.12.2026 - 14.12.2026\nLetzter Kontostand;;;;1,00;EUR\nBuchungstag;Wert;Umsatzart;Begünstigter\n2.12.2026;2.12.2026;SEPA;A;x;;;;;;;-10,00\n13.12.2026;13.12.2026;Karte;B;x;;;;;;;-5,00\n14.12.2026;14.12.2026;Karte;C;x;;;;;;;-7,00\nKontostand;14.12.2026;;;1,00;EUR\n';
const d = bankCsvDates(csv);
ok(d && d.join() === '2026-12-02,2026-12-13,2026-12-14', 'DB 형식 거래일 읽기(잔액 줄 제외)', d);
ok(bankCsvDates('Datum;Betrag\n1.1.2026;5') === null, 'DB 형식 아니면 null');
const w = importWindow({ dates: d, lastEnd: '2026-12-01', downloaded: '2026-12-14' });
ok(w.start === '2026-12-02' && w.end === '2026-12-13' && w.count === 2, '지난번 다음 날 ~ 내려받은 날 전날 (당일분은 다음 번)', w);
ok(importWindow({ dates: d, lastEnd: '2026-12-13', downloaded: '2026-12-14' }).skip, '새 기간 없으면 건너뜀');
ok(importWindow({ dates: d, lastEnd: '2026-12-12', downloaded: '2026-12-14' }).start === '2026-12-13', '겹치는 앞부분은 다시 안 넣음');
ok(importWindow({ dates: ['2027-01-02'], lastEnd: '2026-12-31', downloaded: '2027-01-05' }).start === '2027-01-01', '해 바뀜');
console.log(fail ? `FAIL ${fail}` : 'PASS check-bank-csv-watch');
process.exit(fail ? 1 : 0);
