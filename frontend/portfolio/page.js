/* Service pages and the studio page: the booking bar on phones, the large print that changes by itself, the photos on the rail that sway and can be pulled with a mouse.
   Without this file the pages are complete: one large photo, a rail that scrolls. The homepage has its own script, portfolio.js. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), rails = $$('.lp-gallery'), hero = $('.lp-hero-visual[data-stop]'), top = $('.lp-hero .acts');
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, button = (label, d) => { const b = document.createElement('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = icon(d); return b; };

  if (top) new IntersectionObserver(([e]) => document.body.classList.toggle('scrolled', !e.isIntersecting), { rootMargin: '-80px 0px 0px' }).observe(top); // phones: the booking bar shows while the first button is out of view

  for (const el of rails) {
    let raf = 0, last = 0, x = el.scrollLeft, v0 = 0, a = 0, va = 0, down = null, pulled = false;
    const tick = (now) => { // the same pendulum as on the homepage
      const dt = Math.min(0.034, (now - last) / 1000 || 0.016), v = (el.scrollLeft - x) / dt; last = now; x = el.scrollLeft;
      va += (v - v0) * -0.0032 - (a * 27 + va * 2.2) * dt; v0 = v; a = Math.max(-2.2, Math.min(2.2, a + va * dt));
      const on = Math.abs(v) > 1 || Math.abs(a) > 0.012 || Math.abs(va) > 0.05; if (!on) a = va = v0 = 0;
      el.style.setProperty('--a', a.toFixed(3)); raf = on ? requestAnimationFrame(tick) : 0;
    };
    el.addEventListener('scroll', () => { if (!raf && !calm.matches) { last = performance.now(); raf = requestAnimationFrame(tick); } }, { passive: true });
    el.addEventListener('dragstart', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { down = { x: e.clientX, s: el.scrollLeft }; pulled = false; } });
    addEventListener('pointermove', (e) => { if (!down) return; const d = e.clientX - down.x; if (Math.abs(d) > 6) { pulled = true; el.classList.add('drag'); } if (pulled) el.scrollLeft = down.s - d; });
    addEventListener('pointerup', () => { down = null; el.classList.remove('drag'); });
    const go = (n) => () => el.scrollBy({ left: n * el.clientWidth * 0.72, behavior: calm.matches ? 'auto' : 'smooth' }), box = document.createElement('div'); box.className = 'arrows';
    const prev = button(el.dataset.prev, '<path d="M14.500 5 8 12l6.500 7"/>'), next = button(el.dataset.next, '<path d="M9.500 5 16 12l-6.500 7"/>'); prev.onclick = go(-1); next.onclick = go(1);
    box.append(prev, next); el.after(box);
  }

  const first = hero && $('img', hero);
  const pool = first ? $$('.lp-gallery img').filter((i) => Math.abs(i.getAttribute('width') / i.getAttribute('height') - first.getAttribute('width') / first.getAttribute('height')) < 0.03) : [];
  if (pool.length < 2) return;
  pool.push(first.cloneNode()); let n = 0, still = false, busy = false;
  const stop = button(hero.dataset.stop, '<path class="ps" d="M9 6v12M15 6v12"/><path class="pl" d="M8.500 6 18 12l-9.500 6z"/>'); stop.className = 'stop'; hero.after(stop);
  stop.onclick = () => { still = !still; stop.classList.toggle('still', still); stop.setAttribute('aria-label', (stop.title = still ? hero.dataset.play : hero.dataset.stop)); if (!still) change(); };
  const quiet = () => still || busy || calm.matches || document.hidden || navigator.connection?.saveData || hero.getBoundingClientRect().bottom < 120;
  function change() { // the next print is let down in front of the one that hangs
    if (quiet()) return; busy = true; const im = pool[n++ % pool.length].cloneNode(); im.sizes = first.sizes; im.loading = 'eager'; im.className = 'over';
    im.decode().then(() => {
      const old = $('img', hero); hero.append(im);
      hero.animate([{ rotate: '0deg', easing: 'ease-out' }, { rotate: '.5deg', easing: 'ease-in-out' }, { rotate: '-.28deg', easing: 'ease-in-out' }, { rotate: '0deg' }], { duration: 1200, delay: 900 });
      return im.animate([{ translate: `0 ${-im.offsetTop - im.offsetHeight - 60}px`, easing: 'cubic-bezier(.3,.05,.2,1)' }, { translate: '0 0' }], 1250).finished.then(() => { old.remove(); im.className = ''; });
    }).catch(() => {}).then(() => { busy = false; });
  }
  setInterval(change, 4200);
})();
