/* 홈페이지 채팅봇 위젯 (2026-12-17) — 모든 페이지 오른쪽 아래. 답은 셔틀 GAS(api=chat, appscript-public/Chat.gs)가
   Claude API 로 만든다. 가격·소요시간·빈 시간은 서버가 예약 시스템에서 직접 읽는다(여기엔 지식 없음).
   대화는 이 탭의 sessionStorage 에만 둔다(페이지를 옮겨도 이어지고, 탭을 닫으면 사라진다). 서버도 저장하지 않는다. */
(() => {
  if (window.__smChat) return;
  window.__smChat = true;
  // 켜기 전(셔틀 스크립트 속성 ANTHROPIC_API_KEY + 실답 확인 전)엔 숨김. 미리 보기: localStorage.setItem('sm-chat-preview','1')
  const ENABLED = false;
  try { if (!ENABLED && !localStorage.getItem("sm-chat-preview")) return; } catch (e) { return; }

  const API = "https://script.google.com/macros/s/AKfycbyb1y964F-MAO4-043gq3LdIg9fPqXb-My_1iV1qcjQwQIiZnfMl17i0wAnRBn6tAj6/exec?api=chat";
  const STORE = "sm-chat-v2";   // v2: 봇 답에 서버 서명(sig)이 붙는다
  const MAX_MESSAGES = 19;   // 서버 상한 20 — 사용자 메시지로 끝나는 홀수
  const MAX_CHARS = 1000;
  const WHATSAPP = "https://wa.me/4917660939400";

  const COPY = {
    ko: {
      btn: "질문하기", title: "Studio mean 문의 도우미", sub: "AI가 바로 답해요 · 확정은 작가가 직접",
      greet: "안녕하세요! 가격, 소요 시간, 빈 시간, 준비할 것 같은 걸 바로 알려 드려요. 무엇이 궁금하세요?",
      chips: ["여권사진 가격과 시간", "이번 주 토요일 예약 가능해요?", "가족사진 상품 차이"],
      placeholder: "질문을 입력하세요", send: "보내기", thinking: "답을 찾는 중…",
      note: "AI가 답합니다. 이름·연락처 같은 개인정보는 적지 마세요.", privacy: "개인정보처리방침",
      error: "지금은 답을 드리기 어려워요. 문의 페이지나 왓츠앱으로 남겨 주시면 작가가 직접 답해 드릴게요.",
      limit: "대화가 길어졌어요. 이어서는 작가에게 직접 물어봐 주세요.",
      contact: "문의하기", reset: "새 대화", close: "닫기", contactPath: "/ko/contact/"
    },
    de: {
      btn: "Fragen?", title: "Studio mean Assistent", sub: "KI antwortet sofort · Verbindliches klärt der Fotograf",
      greet: "Hallo! Ich beantworte Fragen zu Preisen, Dauer, freien Terminen und Vorbereitung. Was möchten Sie wissen?",
      chips: ["Passfoto: Preis und Dauer", "Ist diesen Samstag noch etwas frei?", "Familienfotos: Pakete im Vergleich"],
      placeholder: "Ihre Frage …", send: "Senden", thinking: "Einen Moment …",
      note: "Antworten kommen von einer KI. Bitte keine persönlichen Daten eingeben.", privacy: "Datenschutz",
      error: "Gerade kann ich nicht antworten. Schreiben Sie uns über das Kontaktformular oder WhatsApp – der Fotograf antwortet persönlich.",
      limit: "Das Gespräch ist lang geworden. Für alles Weitere schreiben Sie uns bitte direkt.",
      contact: "Kontakt", reset: "Neues Gespräch", close: "Schließen", contactPath: "/contact/"
    },
    en: {
      btn: "Ask us", title: "Studio mean assistant", sub: "AI answers instantly · the photographer confirms",
      greet: "Hi! I can answer questions about prices, duration, free slots and preparation. What would you like to know?",
      chips: ["Passport photo: price and time", "Anything free this Saturday?", "Family photo packages compared"],
      placeholder: "Type your question", send: "Send", thinking: "One moment…",
      note: "Answers come from an AI. Please don't enter personal data.", privacy: "Privacy",
      error: "I can't answer right now. Please use the contact form or WhatsApp — the photographer will reply personally.",
      limit: "This conversation has gotten long. For anything else, please contact us directly.",
      contact: "Contact", reset: "New chat", close: "Close", contactPath: "/en/contact/"
    }
  };
  const lang = (() => { const l = (document.documentElement.lang || "de").slice(0, 2).toLowerCase(); return COPY[l] ? l : "de"; })();
  const t = COPY[lang];

  let state = { page: location.pathname, msgs: [] };
  try { const saved = JSON.parse(sessionStorage.getItem(STORE) || "null"); if (saved && Array.isArray(saved.msgs)) state = saved; } catch (e) {}
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {} };

  const css = `
.smc-btn{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:9990;display:flex;align-items:center;gap:8px;
  padding:11px 16px 11px 13px;border:0;border-radius:999px;background:var(--text,#211d17);color:var(--on-dark,#faf6f0);font:600 14px/1 var(--font-sans,Inter,Arial,sans-serif);
  box-shadow:0 10px 30px rgba(33,29,23,.22);cursor:pointer}
.smc-btn:hover{background:var(--accent,#b04a2b)}
.smc-btn:focus-visible,.smc-panel :focus-visible{outline:2px solid var(--accent,#b04a2b);outline-offset:2px}
.smc-btn svg{width:18px;height:18px;flex:none}
.smc-panel{position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));z-index:9991;display:flex;flex-direction:column;
  width:min(380px,calc(100vw - 24px));height:min(580px,calc(100dvh - 24px));background:var(--panel,#fffdf9);color:var(--text,#211d17);
  border:1px solid var(--line,#e7e0d5);border-radius:14px;box-shadow:0 22px 60px rgba(66,46,30,.18);font:15px/1.5 var(--font-sans,Inter,Arial,sans-serif);overflow:hidden}
.smc-panel[hidden],.smc-btn[hidden]{display:none}
.smc-head{display:flex;align-items:flex-start;gap:10px;padding:14px 14px 12px 16px;border-bottom:1px solid var(--line,#e7e0d5);background:var(--panel-strong,#f6f1e9)}
.smc-head b{display:block;font-size:15px}
.smc-head small{display:block;color:var(--muted,#6c665e);font-size:12px;margin-top:2px}
.smc-head .smc-sp{flex:1}
.smc-icon{border:0;background:none;color:var(--muted,#6c665e);font:500 12px/1 inherit;padding:6px;border-radius:6px;cursor:pointer}
.smc-icon:hover{background:var(--hover-fill,rgba(33,29,23,.05));color:var(--text,#211d17)}
.smc-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}
.smc-msg{max-width:86%;padding:9px 12px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}
.smc-msg a{color:var(--accent,#b04a2b);text-decoration:underline}
.smc-bot{align-self:flex-start;background:var(--bg-soft,#f2ece2);border-bottom-left-radius:4px}
.smc-me{align-self:flex-end;background:var(--text,#211d17);color:var(--on-dark,#faf6f0);border-bottom-right-radius:4px}
.smc-wait{color:var(--muted,#6c665e);font-style:italic}
.smc-chips{display:flex;flex-wrap:wrap;gap:6px}
.smc-chip{border:1px solid var(--line,#e7e0d5);background:var(--panel,#fffdf9);color:var(--text,#211d17);border-radius:999px;padding:6px 11px;font:13px/1.3 inherit;cursor:pointer;text-align:left}
.smc-chip:hover{border-color:var(--hover-line,rgba(33,29,23,.28))}
.smc-links{display:flex;gap:8px;margin-top:8px}
.smc-links a{font-size:13px}
.smc-form{display:flex;gap:8px;align-items:flex-end;padding:10px 12px 6px;border-top:1px solid var(--line,#e7e0d5)}
.smc-form textarea{flex:1;resize:none;max-height:120px;min-height:40px;padding:9px 11px;border:1px solid var(--line,#e7e0d5);border-radius:10px;background:#fff;color:inherit;font:15px/1.4 inherit}
.smc-form button{border:0;border-radius:10px;padding:10px 14px;background:var(--accent,#b04a2b);color:#fff;font:600 14px/1 inherit;cursor:pointer}
.smc-form button:disabled{opacity:.5;cursor:default}
.smc-note{padding:0 14px 10px;color:var(--muted,#6c665e);font-size:11.5px}
.smc-note a{color:inherit}
@media (max-width:520px){.smc-panel{right:0;left:0;bottom:0;width:100%;height:min(86dvh,620px);border-radius:14px 14px 0 0}}
@media print{.smc-btn,.smc-panel{display:none!important}}`;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const style = el("style"); style.textContent = css; document.head.appendChild(style);

  const btn = el("button", "smc-btn");
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "dialog");
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"/></svg>';
  btn.appendChild(el("span", "", t.btn));

  const panel = el("section", "smc-panel");
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", t.title);
  const head = el("div", "smc-head");
  const titles = el("div", "smc-sp");
  titles.append(el("b", "", t.title), el("small", "", t.sub));
  const resetBtn = el("button", "smc-icon", t.reset); resetBtn.type = "button";
  const closeBtn = el("button", "smc-icon", "✕"); closeBtn.type = "button"; closeBtn.setAttribute("aria-label", t.close);
  head.append(titles, resetBtn, closeBtn);
  const log = el("div", "smc-log"); log.setAttribute("aria-live", "polite");
  const form = el("form", "smc-form");
  const input = el("textarea"); input.rows = 1; input.maxLength = MAX_CHARS; input.placeholder = t.placeholder; input.setAttribute("aria-label", t.placeholder);
  const sendBtn = el("button", "", t.send); sendBtn.type = "submit";
  form.append(input, sendBtn);
  const note = el("div", "smc-note", t.note + " ");
  const privacy = el("a", "", t.privacy); privacy.href = "/datenschutz/#chat";
  note.appendChild(privacy);
  panel.append(head, log, form, note);
  document.body.append(btn, panel);

  // 링크는 우리 도메인·왓츠앱만 — 모델이 다른 주소를 말해도 글자로만 보인다(피싱 링크 방지, 2026-12-23 보안 검토)
  const linkOk = (u) => { try { const x = new URL(u); return x.protocol === "https:" && (x.hostname === "studio-mean.com" || x.hostname.endsWith(".studio-mean.com") || x.hostname === "wa.me"); } catch (e) { return false; } };
  // 봇 답: 글자 그대로(HTML 아님) + 허용된 URL 만 링크로
  function richText(node, text) {
    const re = /https?:\/\/[^\s<>"']+/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      let url = m[0].replace(/[.,;:!?)\]]+$/, "");
      node.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (linkOk(url)) { const a = el("a", "", url); a.href = url; a.target = "_blank"; a.rel = "noopener"; node.appendChild(a); }
      else node.appendChild(document.createTextNode(url));
      last = m.index + url.length;
    }
    node.appendChild(document.createTextNode(text.slice(last)));
  }
  function bubble(role, text) {
    const b = el("div", "smc-msg " + (role === "user" ? "smc-me" : "smc-bot"));
    if (role === "user") b.textContent = text; else richText(b, text);
    log.appendChild(b);
    return b;
  }
  function contactLinks(b) {
    const links = el("div", "smc-links");
    const c = el("a", "", t.contact); c.href = t.contactPath;
    const w = el("a", "", "WhatsApp"); w.href = WHATSAPP; w.target = "_blank"; w.rel = "noopener";
    links.append(c, w);
    b.appendChild(links);
  }
  function render() {
    log.textContent = "";
    bubble("assistant", t.greet);
    if (!state.msgs.length) {
      const chips = el("div", "smc-chips");
      t.chips.forEach((q) => { const c = el("button", "smc-chip", q); c.type = "button"; c.onclick = () => ask(q); chips.appendChild(c); });
      log.appendChild(chips);
    }
    state.msgs.forEach((m) => bubble(m.role, m.text));
    if (state.msgs.length >= MAX_MESSAGES) { contactLinks(bubble("assistant", t.limit)); setBusy(false, true); }
    log.scrollTop = log.scrollHeight;
  }
  function setBusy(busy, locked) {
    input.disabled = sendBtn.disabled = busy || !!locked;
  }

  async function ask(text) {
    text = String(text || "").trim().slice(0, MAX_CHARS);
    if (!text || input.disabled || state.msgs.length >= MAX_MESSAGES) return;
    state.msgs.push({ role: "user", text });
    save(); render();
    const wait = bubble("assistant", t.thinking); wait.classList.add("smc-wait");
    log.scrollTop = log.scrollHeight;
    setBusy(true);
    let reply = "", sig = "", code = "";
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 60000);
      const res = await fetch(API, {
        method: "POST", redirect: "follow", signal: ctl.signal,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ api: "chat", lang, page: state.page, messages: state.msgs })
      });
      clearTimeout(timer);
      const json = await res.json();
      if (json && json.ok && json.data && json.data.reply) { reply = String(json.data.reply); sig = String(json.data.sig || ""); }
      else code = (json && json.error && json.error.code) || "ERROR";
    } catch (e) { code = "NETWORK"; }
    wait.remove();
    setBusy(false);
    if (reply) {
      state.msgs.push({ role: "assistant", text: reply, sig });
      save(); render();
      if (window.gtag) window.gtag("event", "chat_message", { chat_turn: Math.ceil(state.msgs.length / 2) });
    } else {
      state.msgs.pop();   // 답 없는 질문은 기록에서 빼고(다음 요청이 사용자-사용자로 이어지지 않게) 입력칸에 돌려놓는다
      save(); render();
      input.value = text;
      contactLinks(bubble("assistant", code === "CHAT_LIMIT" ? t.limit : t.error));
      log.scrollTop = log.scrollHeight;
    }
    if (!input.disabled) input.focus();
  }

  function open() { panel.hidden = false; btn.hidden = true; render(); input.focus(); if (window.gtag) window.gtag("event", "chat_open"); }
  function close() { panel.hidden = true; btn.hidden = false; btn.focus(); }
  btn.onclick = open;
  closeBtn.onclick = close;
  resetBtn.onclick = () => { state = { page: location.pathname, msgs: [] }; save(); setBusy(false); input.value = ""; render(); input.focus(); };
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value; input.value = ""; ask(v); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(120, input.scrollHeight) + "px"; });
})();
