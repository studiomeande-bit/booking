#!/usr/bin/env node
/* 홈페이지(studio-mean.com) 점검 — 배포 전, 그리고 갤러리 사진을 내린 뒤에 돌린다.
 *
 *   node scripts/check-homepage.mjs          # 사진·링크·움직이는 부품
 *   node scripts/check-homepage.mjs --live   # + 페이지에 적힌 가격이 예약 시스템의 지금 가격과 같은지
 *
 * 왜: 서비스 페이지는 갤러리 사진을 파일 이름으로 직접 건다. 갤러리에서 사진을 내리면 그 페이지에 빈 액자가 남는다.
 * 가격은 상품설정 시트가 정본인데 홈페이지에는 글자로 적혀 있어서, 시트만 고치면 홈페이지가 옛 가격으로 남는다.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '../frontend/portfolio');
const bad = [], say = (m) => bad.push(m);
const pages = [];
(function walk(d) {
  for (const e of readdirSync(join(SITE, d), { withFileTypes: true })) {
    if (e.isDirectory() && e.name !== 'assets') walk(join(d, e.name));
    else if (e.name === 'index.html') pages.push([d || '.', readFileSync(join(SITE, d, e.name), 'utf8')]);
  }
})('');

/* 사진: 목록과 파일, 페이지가 직접 거는 파일, 벽에 이름을 붙여 둔 촬영 */
const photos = JSON.parse(readFileSync(join(SITE, 'portfolio-data.json'), 'utf8')).photos;
for (const p of photos) for (const s of [640, 1440]) if (!existsSync(join(SITE, 'assets/gallery', String(s), p.name))) say(`사진 파일 없음: ${s}/${p.name}`);
for (const [d, html] of pages) {
  for (const [, f] of html.matchAll(/assets\/gallery\/((?:640|1440)\/[\w.-]+)/g)) if (!existsSync(join(SITE, 'assets/gallery', f))) say(`${d}: 갤러리에 없는 사진 ${f}`);
  for (const [, a] of html.matchAll(/(?:href|src)="([^"#?]+)/g)) {
    if (/^(https?:|mailto:|tel:|data:)/.test(a)) continue;
    const f = a.startsWith('/') ? join(SITE, a) : resolve(SITE, d, a);
    if (!existsSync(f) || (a.endsWith('/') && !existsSync(join(f, 'index.html')))) say(`${d}: 없는 주소 ${a}`);
  }
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) say(`${d}: 구글 글꼴을 부른다(개인정보 안내에는 안 부른다고 적혀 있다)`);
}
const js = readFileSync(join(SITE, 'portfolio.js'), 'utf8'), known = new Set(photos.map((p) => p.id.slice(3, 16)));
const table = js.slice(js.indexOf('const SHOOTS = {'), js.indexOf('const CATEGORY'));
for (const [, k, n] of table.matchAll(/'(\d{6}_\w{6})': \[(\d)/g)) {
  if (!known.has(k)) say(`portfolio.js SHOOTS: 갤러리에 없는 촬영 ${k}`);
  else if (!photos.some((p) => p.id.slice(3) === `${k}_0${n}`)) say(`portfolio.js SHOOTS: ${k} 의 ${n}번 사진이 없다`);
}

/* 한글: 페이지에 쓴 글자가 첫 글꼴 파일에 다 있는가(없으면 둘째 파일까지 내려받는다) */
const css = readFileSync(join(SITE, 'portfolio.css'), 'utf8');
const have = new Set([...css.matchAll(/noto-sans-kr-400-1\.woff2[^}]*unicode-range: ([^;]+)/g)].flatMap(([, r]) => r.split(',').flatMap((x) => { const [a, b = a] = x.trim().slice(2).split('-').map((h) => parseInt(h, 16)); return Array.from({ length: b - a + 1 }, (_, i) => a + i); })));
const lack = new Set(pages.filter(([d]) => d.startsWith('ko')).flatMap(([, h]) => [...h.slice(h.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '')].filter((c) => c >= '가' && c <= '힣' && !have.has(c.codePointAt(0)))));
if (lack.size) say(`첫 한글 글꼴 파일에 없는 글자: ${[...lack].join('')}`);

/* 가격: JSON-LD 의 sku = 상품 id */
if (process.argv.includes('--live')) {
  const cfg = readFileSync(resolve(SITE, '../shared/config.js'), 'utf8'), url = cfg.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/)[0];
  const r = await (await fetch(`${url}?api=init&smoke=1`)).json(), live = new Map((r.data || r).products.map((p) => [p.id, Number(p.p)]));
  let n = 0;
  for (const [d, html] of pages) for (const [, s] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    for (const o of JSON.parse(s).hasOfferCatalog?.itemListElement || []) {
      if (!o.sku) continue; n++;
      if (!live.has(o.sku)) say(`${d}: ${o.name} (${o.sku}) 가 지금 예약 상품에 없다`);
      else if (live.get(o.sku) !== Number(o.price)) say(`${d}: ${o.name} ${o.price} € 인데 예약 시스템은 ${live.get(o.sku)} €`);
    }
  }
  console.log(`가격 ${n}개를 예약 시스템과 견줬다`);
}

console.log(bad.length ? bad.join('\n') : `OK — ${pages.length}쪽, 사진 ${photos.length}장`);
process.exit(bad.length ? 1 : 0);
