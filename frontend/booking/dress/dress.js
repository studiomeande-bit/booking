/* 웨딩드레스 무료 대여 — 흰 벽 2027-01-02. 문구는 copy.js, 사진은 photos/{번호}-main-1·2, -detail-1(·2), -thumb */
import { calm, pen, stroke, swing, swingOnScroll } from '../../shared/wall.js';
import { escapeHtml as esc } from '../../shared/utils.js';
import { COPY } from './copy.js';

const ONE_DETAIL = ['03', '06'];           // 디테일 사진이 한 장뿐인 옷
const LANG_KEY = 'studio-mean-lang';       // 예약 화면과 같이 쓴다 — 고른 언어가 이어진다
const $ = (id) => document.getElementById(id);
const known = (l) => (COPY[l] ? l : '');
const store = (v) => { try { if (v) localStorage.setItem(LANG_KEY, v); return localStorage.getItem(LANG_KEY); } catch { return ''; } };
let lang = known(String(new URLSearchParams(location.search).get('lang') || '').trim().toLowerCase()) || known(store()) || known(String(navigator.language || '').slice(0, 2).toLowerCase()) || 'en', on = '';

const src = (no, kind) => `/dress/photos/${no}-${kind}.jpg`;
const book = (no) => `/?lang=${lang}${no ? `&dress=${no}` : ''}`;   // 예약 화면이 번호를 요청사항에 적어 둔다
const rows = (list) => list.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('');

function render() {
  const t = COPY[lang], name = (no, label) => esc(`${no} ${label}`);
  document.documentElement.lang = lang; document.title = `${t.title} · Studio mean`;
  document.querySelectorAll('.lang-btn').forEach((b) => { const now = b.dataset.lang === lang; b.classList.toggle('active', now); b.setAttribute('aria-pressed', String(now)); });
  $('line').setAttribute('aria-label', t.line);
  if (!$('line').firstChild) $('line').innerHTML = t.dresses.map(([no]) => `<a href="#d${no}" data-no="${no}"><div class="hung sway"><span class="print"><img src="${src(no, 'thumb')}" alt="" width="360" height="540"></span></div><b>${no}</b></a>`).join('');
  t.dresses.forEach(([no, label]) => $('line').querySelector(`[data-no="${no}"]`).setAttribute('aria-label', `${no} ${label}`));
  $('intro').innerHTML = `<div><h1>${esc(t.h1)}</h1><p class="lede">${esc(t.lede)}</p></div><dl class="rev">${rows(['count', 'size', 'fee'].map((k) => [t[`fact_${k}_label`], t[`fact_${k}`]]))}</dl>`;
  $('dresses').innerHTML = t.dresses.map(([no, label, note, spec]) => `<article class="dress" id="d${no}"><h2><span class="no">${no}</span>${esc(label)}</h2>`
    + `<div class="pics">${['main-1', 'main-2', 'detail-1', ...(ONE_DETAIL.includes(no) ? [] : ['detail-2'])].map((k) => `<button type="button" aria-label="${name(no, `${label}, ${k.startsWith('main') ? t.cap_full : t.cap_detail}`)}"><span class="print"><img src="${src(no, k)}" alt="" width="1000" height="1500" loading="lazy"></span></button>`).join('')}</div>`
    + `<dl class="spec">${rows(spec)}</dl><p class="about">${esc(note)}</p><a class="ghost-btn" href="${book(no)}">${esc(t.cta)}</a></article>`).join('');
  const part = (h, body) => `<div><h2>${esc(h)}</h2>${body}</div>`, p = (...keys) => keys.map((k) => `<p>${esc(t[k])}</p>`).join('');
  $('guide').innerHTML = part(t.props_h, `<ul>${['veil', 'clip', 'bouquet', 'bout'].map((k) => `<li>${esc(t[`prop_${k}`])}</li>`).join('')}</ul>${p('props_lede', 'props_note')}`)
    + part(t.g_size_h, p('g_size_p1', 'g_size_p2')) + part(t.g_color_h, p('g_color_p1', 'g_color_p2')) + part(t.g_fee_h, p('g_fee_p')) + part(t.g_buy_h, p('g_buy_p'))
    + part(t.g_book_h, `${p('g_book_p')}<a class="btn" href="${book('')}">${esc(t.g_book_cta)}</a>`);
  $('foot').textContent = t.foot_note; $('bigClose').setAttribute('aria-label', t.close);
}

$('line').addEventListener('click', (e) => {
  const a = e.target.closest('a'); if (!a) return;
  e.preventDefault();
  $('line').querySelectorAll('.pen').forEach((x) => x.remove());
  on = a.dataset.no; a.querySelector('b').insertAdjacentHTML('beforeend', pen('oval')); stroke(a.querySelector('.pen'));
  history.replaceState(null, '', `#d${on}`);
  setTimeout(() => $(`d${on}`).scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }), calm.matches ? 0 : 320);   // 동그라미를 본 다음 내려간다
});
let x = 0;
$('line').addEventListener('scroll', () => { const now = $('line').scrollLeft; swing((now - x) * 0.012); x = now; }, { passive: true });
$('dresses').addEventListener('click', (e) => { const b = e.target.closest('.pics button'); if (!b) return; $('bigImg').src = b.querySelector('img').src; $('bigImg').alt = b.getAttribute('aria-label'); $('big').showModal(); });
$('bigImg').addEventListener('click', () => $('big').close());
document.querySelector('.lang-panel').addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return; lang = b.dataset.lang; store(lang); render(); });
swingOnScroll(); render();
if (location.hash) document.querySelector(CSS.escape ? `#${CSS.escape(location.hash.slice(1))}` : location.hash)?.scrollIntoView();   // 번호가 붙은 주소로 바로 들어온 손님
