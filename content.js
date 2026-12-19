/**
 * content.js —— 洛谷页面里的 UI 与采集（新版 columba / 旧版 article 双兼容）。
 * 只在顶层 frame 建界面；代码由主世界的 page-bridge 读出来再 postMessage 过来。
 */
(() => {
  if (window.top !== window) return;
  if (window.__luoguAiUiReady) return;
  window.__luoguAiUiReady = true;

  const DEFAULT_SYSTEM_PROMPT = [
    '你在帮一名准备 CSP-J/S 的初中生看洛谷的 C++ 代码。',
    '回答要求：',
    '1. 先用一两句话说清你理解的题意和用户的思路。',
    '2. 有错就指出具体是哪几行、为什么错（语法、越界、溢出、没初始化、多组数据没清空等）。',
    '3. 只给方向：算法关键词、步骤、伪代码、关键公式、复杂度、容易漏的边界。',
    '4. 不要输出能直接提交的完整代码，关键片段最多 3 行。',
    '5. 用中文，说人话，术语第一次出现时用括号解释一句。',
    '6. 代码看起来没问题时，检查 n=1、极大值、int 溢出、数组大小、多组测试。',
    '7. 不要用 emoji，不要写「我们一起」「别急」这类客套话，开头结尾也不要加鼓励语，直接说内容。'
  ].join('\n');

  const state = {
    open: false,
    code: '',
    codeFrom: 'none',
    manualCode: '',
    problem: null,
    busy: false,
    text: ''
  };

  /* ---------------- 采集 ---------------- */

  function clean(t) {
    return (t || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function problemRoot() {
    return (
      document.querySelector('div.main') ||
      document.querySelector('article') ||
      document.querySelector('.main-content') ||
      document.querySelector('main') ||
      document.body
    );
  }

  function grabProblem() {
    const root = problemRoot();
    const m = location.pathname.match(/\/problem\/([A-Za-z0-9_]+)/);
    const id = m ? m[1].toUpperCase() : '';

    // 1) 先把整块题面文本抓下来（对两版都有效）
    let raw = clean(root.innerText || '');
    raw = raw
      .replace(/^复制\s*Markdown.*\n/i, '')
      .replace(/^中文\s*\n/i, '')
      .replace(/^\s*展开\s*$/gim, '')
      .replace(/^\s*进入\s*IDE\s*模式?\s*$/gim, '');

    // 2) 再尝试按标题分节，分不到就用全文
    const sections = { desc: '', input: '', output: '', hint: '', samples: '' };
    const heads = [...root.querySelectorAll('h1, h2, h3, h4')];
    const marks = [
      ['desc', /题目描述|题目背景|问题描述/],
      ['input', /输入格式/],
      ['output', /输出格式/],
      ['samples', /样例|输入输出样例/],
      ['hint', /说明|提示|数据范围|数据规模/]
    ];
    if (heads.length) {
      const blocks = [];
      heads.forEach((h, i) => {
        const title = clean(h.innerText);
        let text = '';
        let node = h.nextElementSibling;
        while (node && !/^H[1-4]$/.test(node.tagName)) {
          text += '\n' + (node.innerText || '');
          node = node.nextElementSibling;
        }
        blocks.push({ title, text: clean(text) });
      });
      blocks.forEach((b) => {
        for (const [key, re] of marks) {
          if (re.test(b.title) && !sections[key]) {
            sections[key] = b.text.slice(0, 2400);
            break;
          }
        }
      });
    }

    const hasSections = sections.desc || sections.input || sections.output;
    return {
      id,
      title: clean(document.title.replace(/\s*-\s*洛谷\s*$/, '')) || '洛谷题目',
      sections: hasSections ? sections : null,
      raw: raw.slice(0, 6000)
    };
  }

  function collectFromFrames() {
    return new Promise((resolve) => {
      const found = [];
      const onMsg = (e) => {
        const d = e.data;
        if (!d || d.__luoguAi !== 'code') return;
        if (d.code && d.code.trim()) found.push(d);
      };
      window.addEventListener('message', onMsg);
      const targets = [window];
      document.querySelectorAll('iframe').forEach((f) => {
        try {
          if (f.contentWindow) targets.push(f.contentWindow);
        } catch (e) {}
      });
      targets.forEach((w) => {
        try {
          w.postMessage({ __luoguAi: 'grab' }, '*');
        } catch (e) {}
      });
      setTimeout(() => {
        window.removeEventListener('message', onMsg);
        if (!found.length) return resolve({ code: '', from: 'none' });
        found.sort((a, b) => b.code.length - a.code.length);
        resolve(found[0]);
      }, 700);
    });
  }

  async function refresh() {
    state.problem = grabProblem();
    const got = await collectFromFrames();
    if (got.code && got.code.trim()) {
      state.code = got.code;
      state.codeFrom = got.from;
    } else if (state.manualCode) {
      state.code = state.manualCode;
      state.codeFrom = '手动粘贴';
    } else {
      state.code = '';
      state.codeFrom = 'none';
    }
    renderMeta();
  }

  /* ---------------- 组装 ---------------- */

  function buildPrompt(question) {
    const p = state.problem || {};
    const parts = ['<题目>'];
    if (p.id) parts.push('题号：' + p.id);
    parts.push('标题：' + (p.title || '未知'));
    if (p.sections) {
      const s = p.sections;
      if (s.desc) parts.push('题目描述：\n' + s.desc);
      if (s.input) parts.push('输入格式：\n' + s.input);
      if (s.output) parts.push('输出格式：\n' + s.output);
      if (s.samples) parts.push('样例：\n' + s.samples);
      if (s.hint) parts.push('说明/提示：\n' + s.hint);
    } else if (p.raw) {
      parts.push('题面原文：\n' + p.raw);
    }
    parts.push('</题目>');
    if (state.code && state.code.trim()) {
      parts.push('<我的代码>\n' + state.code.slice(0, 12000) + '\n</我的代码>');
    } else {
      parts.push('<我的代码>（没抓到代码，用户还没开始写或编辑器读不到）</我的代码>');
    }
    parts.push('<我的问题>\n' + question + '\n</我的问题>');
    return parts.join('\n\n');
  }

  /* ---------------- 请求 ---------------- */

  function ask(question) {
    if (state.busy) return;
    const q = (question || '').trim();
    if (!q) return;
    state.busy = true;
    state.text = '';
    pushBubble('user', q);
    const answerEl = pushBubble('ai', '思考中…');
    setBusy(true);

    let port;
    try {
      port = chrome.runtime.connect({ name: 'luogu-ai' });
    } catch (e) {
      answerEl.querySelector('.lu-body').textContent = '扩展已失效，请到 chrome://extensions 重新加载。';
      setBusy(false);
      state.busy = false;
      return;
    }

    let thinkText = '';
    let thinkEl = null;
    let thinkSum = null;
    let thinkBody = null;

    // 推理型模型的思考过程单独放一块，默认折叠
    const ensureThink = () => {
      if (thinkEl) return;
      thinkEl = document.createElement('details');
      thinkEl.className = 'lu-think';
      thinkSum = document.createElement('summary');
      thinkBody = document.createElement('div');
      thinkBody.className = 'lu-think-body';
      thinkEl.appendChild(thinkSum);
      thinkEl.appendChild(thinkBody);
      const bubble = answerEl.querySelector('.lu-bubble');
      bubble.insertBefore(thinkEl, answerEl.querySelector('.lu-body'));
    };

    port.onMessage.addListener((msg) => {
      if (msg.type === 'reasoning') {
        thinkText += msg.text;
        ensureThink();
        thinkBody.textContent = thinkText;
        thinkSum.textContent = '思考过程 · ' + thinkText.length + ' 字';
        if (!state.text) {
          answerEl.querySelector('.lu-body').innerHTML =
            '<span class="lu-thinking">正在思考<span class="lu-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>';
        }
        scrollBottom();
      } else if (msg.type === 'delta') {
        state.text += msg.text;
        answerEl.querySelector('.lu-body').innerHTML = renderMarkdown(state.text);
        scrollBottom();
      } else if (msg.type === 'done') {
        const body = answerEl.querySelector('.lu-body');
        if (msg.noContent) {
          body.innerHTML =
            '<span class="lu-err">' +
            escapeHtml(
              thinkText
                ? '这个模型只返回了思考过程，没有正文。把设置里的「最大回复 token」调大，或者换一个非推理模型。'
                : '（空回复）'
            ) +
            '</span>';
        } else {
          body.innerHTML = renderMarkdown(state.text);
          if (msg.truncated) {
            const cut = document.createElement('div');
            cut.className = 'lu-cut';
            cut.textContent = '回复被「最大回复 token」截断了，可以去设置里调大。';
            answerEl.querySelector('.lu-bubble').appendChild(cut);
          }
        }
        setBusy(false);
        state.busy = false;
        try { port.disconnect(); } catch (e) {}
        scrollBottom();
      } else if (msg.type === 'error') {
        answerEl.querySelector('.lu-body').innerHTML =
          '<span class="lu-err">' + escapeHtml(msg.message || '出错了') + '</span>';
        setBusy(false);
        state.busy = false;
        try { port.disconnect(); } catch (e) {}
        scrollBottom();
      }
    });

    port.postMessage({ type: 'ask', user: buildPrompt(q) });
  }

  /* ---------------- 渲染 ---------------- */

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    return escapeHtml(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function renderMarkdown(text) {
    const out = [];
    const lines = String(text).split('\n');
    let inCode = false;
    let buf = [];
    const flushCode = () => {
      out.push('<pre><code>' + escapeHtml(buf.join('\n')) + '</code></pre>');
      buf = [];
    };
    for (const line of lines) {
      if (/^\s*```/.test(line)) {
        if (inCode) {
          flushCode();
          inCode = false;
        } else {
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        buf.push(line);
        continue;
      }
      if (!line.trim()) {
        out.push('');
        continue;
      }
      if (/^\s*#{1,6}\s+/.test(line)) {
        out.push('<h4>' + inline(line.replace(/^\s*#{1,6}\s+/, '')) + '</h4>');
      } else if (/^\s*[-*]\s+/.test(line)) {
        out.push('<div class="lu-li">• ' + inline(line.replace(/^\s*[-*]\s+/, '')) + '</div>');
      } else if (/^\s*\d+[.)]\s+/.test(line)) {
        out.push('<div class="lu-li">' + inline(line.trim()) + '</div>');
      } else {
        out.push('<p>' + inline(line) + '</p>');
      }
    }
    if (inCode) flushCode();
    return out.join('');
  }

  /* ---------------- 样式与 DOM ---------------- */

  const PET_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="currentColor"><ellipse cx="11.5" cy="18.5" rx="4.2" ry="5.4" transform="rotate(-24 11.5 18.5)"/><ellipse cx="21" cy="11.8" rx="4.2" ry="5.5" transform="rotate(-8 21 11.8)"/><ellipse cx="31" cy="12.4" rx="4.2" ry="5.5" transform="rotate(10 31 12.4)"/><ellipse cx="39" cy="20.5" rx="4.2" ry="5.4" transform="rotate(25 39 20.5)"/><path d="M24 23.5c-6.1 0-11.3 4.5-12.5 10.2-.8 3.7 1.7 6.1 5 5.2 3.1-.9 4.8-1.2 7.5-1.2s4.4.3 7.5 1.2c3.3.9 5.8-1.5 5-5.2C35.3 28 30.1 23.5 24 23.5Z"/></svg>`;
  const ICONS = {
    refresh: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/></svg>`,
    paste: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="5" width="13" height="16" rx="2"/><path d="M9 5.5V4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M9 11h6M9 15h6"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.94 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.57 15 1.7 1.7 0 0 0 3 14H3v-4h.08A1.7 1.7 0 0 0 4.6 8.94a1.7 1.7 0 0 0-.34-1.88L4.2 7l2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.57 1.7 1.7 0 0 0 10 3h4v.08a1.7 1.7 0 0 0 1.06 1.52 1.7 1.7 0 0 0 1.88-.34L17 4.2 19.8 7l-.06.06a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 21 10h.08v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>`,
    close: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>`,
    send: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m21 3-8.5 18-2.1-7.4L3 11.5 21 3Z"/><path d="m10.4 13.6 4.2-4.2"/></svg>`,
    code: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/></svg>`,
    doc: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 12h6M9 16h5"/></svg>`
  };

  const CSS = `
  :host {
    all: initial;
    --lu-ink: #203752;
    --lu-muted: #5c7188;
    --lu-blue: #3977bd;
    --lu-blue-dark: #2c639f;
    --lu-sky: #e8f2fc;
    --lu-cloud: #f6faff;
    --lu-paper: #ffffff;
    --lu-line: #d4e2ef;
    --lu-coral: #a94750;
    --lu-green: #28785b;
  }
  * { box-sizing: border-box; }
  *, button, textarea { font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif; }
  button { -webkit-tap-highlight-color: transparent; }
  button:focus-visible, textarea:focus-visible {
    outline: 3px solid rgba(57,119,189,.24); outline-offset: 2px;
  }
  ::selection { background: #cfe5fa; color: #172c45; }
  .lu-fab {
    position: fixed; right: 22px; bottom: 92px; width: 58px; height: 58px; border-radius: 20px;
    background: var(--lu-blue); color: #fff; border: 0; cursor: pointer;
    box-shadow: 0 12px 30px rgba(39,76,116,.28); z-index: 2147483000;
    display: flex; align-items: center; justify-content: center;
    transition: transform .2s cubic-bezier(.16,1,.3,1), background .2s ease, box-shadow .2s ease;
  }
  .lu-fab svg { width: 31px; height: 31px; }
  .lu-fab:hover { transform: translateY(-3px) rotate(-3deg); background: var(--lu-blue-dark); box-shadow: 0 16px 34px rgba(39,76,116,.32); }
  .lu-fab:active { transform: translateY(0) scale(.96); }
  .lu-panel {
    position: fixed; right: 22px; bottom: 160px; width: 430px; max-width: calc(100vw - 32px);
    height: 600px; max-height: calc(100vh - 190px); max-height: calc(100dvh - 190px);
    background: var(--lu-paper); color: var(--lu-ink); border: 0; border-radius: 22px;
    box-shadow: 0 24px 64px rgba(32,55,82,.26);
    display: flex; flex-direction: column; overflow: hidden; z-index: 2147483000;
    transform-origin: 90% 100%; animation: lu-arrive .28s cubic-bezier(.16,1,.3,1);
  }
  @keyframes lu-arrive {
    from { opacity: .4; transform: translateY(14px) scale(.97); clip-path: inset(10% 0 0 0 round 22px); }
    to { opacity: 1; transform: translateY(0) scale(1); clip-path: inset(0 0 0 0 round 22px); }
  }
  .lu-head {
    display: flex; align-items: center; gap: 9px; padding: 14px 14px 13px;
    background: var(--lu-sky); border-bottom: 1px solid var(--lu-line);
  }
  .lu-avatar {
    position: relative; flex: 0 0 40px; width: 40px; height: 40px; border-radius: 14px;
    display: grid; place-items: center; background: var(--lu-blue); color: #fff;
  }
  .lu-avatar svg { width: 25px; height: 25px; }
  .lu-avatar::after {
    content: ""; position: absolute; right: -2px; bottom: -2px; width: 9px; height: 9px;
    border-radius: 50%; background: #55ad86; border: 2px solid var(--lu-sky);
  }
  .lu-panel.is-busy .lu-avatar svg { animation: lu-think 1.15s ease-in-out infinite; }
  .lu-panel.is-busy .lu-avatar::after { background: #d69b45; }
  @keyframes lu-think { 0%,100% { transform: rotate(-7deg) translateY(1px); } 50% { transform: rotate(7deg) translateY(-2px); } }
  .lu-heading { min-width: 0; }
  .lu-title { font-size: 14px; line-height: 1.25; font-weight: 700; letter-spacing: .01em; }
  .lu-sub { font-size: 11px; color: var(--lu-muted); margin-top: 4px; }
  .lu-head .lu-spacer { flex: 1; }
  .lu-tools { display: flex; align-items: center; gap: 3px; }
  .lu-icon {
    width: 30px; height: 30px; display: grid; place-items: center; padding: 0;
    background: transparent; border: 0; color: #526d89; cursor: pointer; border-radius: 9px;
    transition: background .15s ease, color .15s ease;
  }
  .lu-icon svg { width: 17px; height: 17px; }
  .lu-icon:hover { background: rgba(255,255,255,.78); color: var(--lu-blue-dark); }
  .lu-meta {
    padding: 10px 14px; display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
    background: #fbfdff; border-bottom: 1px solid #e5edf5; font-size: 11px; color: var(--lu-muted);
  }
  .lu-problem {
    min-width: 0; flex: 1 1 100%; display: flex; align-items: center; gap: 7px;
    font-size: 12px; color: var(--lu-ink);
  }
  .lu-problem > svg { flex: 0 0 15px; width: 15px; height: 15px; color: var(--lu-blue); }
  .lu-problem b { flex: none; color: var(--lu-blue-dark); font-size: 12px; }
  .lu-problem-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
  .lu-state {
    display: inline-flex; align-items: center; gap: 5px; max-width: 100%; padding: 4px 8px;
    border-radius: 999px; background: var(--lu-sky); color: #48657f; line-height: 1.25;
  }
  .lu-state svg { width: 12px; height: 12px; flex: none; }
  .lu-state.ok { background: #e7f4ed; color: var(--lu-green); }
  .lu-state.warn { background: #fff0ed; color: #a64e50; }
  .lu-body-wrap {
    flex: 1; min-height: 0; overflow-y: auto; padding: 18px 14px 16px; background: var(--lu-cloud);
    scrollbar-width: thin; scrollbar-color: #b8ccde transparent;
  }
  .lu-body-wrap::-webkit-scrollbar { width: 7px; }
  .lu-body-wrap::-webkit-scrollbar-thumb { background: #b8ccde; border-radius: 10px; }
  .lu-empty { min-height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px 28px; }
  .lu-empty-pet {
    width: 64px; height: 64px; border-radius: 22px; display: grid; place-items: center;
    background: var(--lu-sky); color: var(--lu-blue); margin-bottom: 16px; transform: rotate(-4deg);
  }
  .lu-empty-pet svg { width: 38px; height: 38px; }
  .lu-empty h3 { margin: 0 0 8px; font-size: 16px; line-height: 1.4; color: var(--lu-ink); }
  .lu-empty p { margin: 0; max-width: 270px; color: var(--lu-muted); font-size: 12.5px; line-height: 1.75; }
  .lu-empty-note { margin-top: 14px; padding: 6px 10px; border-radius: 999px; background: #eaf3fb; color: #52708d; font-size: 10.5px; }
  .lu-msg { margin-bottom: 15px; display: flex; align-items: flex-start; gap: 8px; }
  .lu-msg.user { justify-content: flex-end; }
  .lu-mini-pet {
    flex: 0 0 26px; width: 26px; height: 26px; margin-top: 3px; border-radius: 9px;
    display: grid; place-items: center; background: #dfeefa; color: var(--lu-blue);
  }
  .lu-mini-pet svg { width: 16px; height: 16px; }
  .lu-bubble {
    border-radius: 16px; padding: 11px 13px; font-size: 13px; line-height: 1.75;
    max-width: 91%; word-break: break-word; overflow-wrap: anywhere;
  }
  .lu-msg.ai .lu-bubble { background: var(--lu-paper); color: var(--lu-ink); border: 1px solid #dee9f2; border-top-left-radius: 6px; }
  .lu-msg.user .lu-bubble { background: var(--lu-blue); color: #fff; border-bottom-right-radius: 6px; }
  .lu-bubble p { margin: 0 0 8px; }
  .lu-bubble p:last-child { margin-bottom: 0; }
  .lu-bubble h4 { margin: 15px 0 6px; font-size: 13px; color: var(--lu-blue-dark); font-weight: 700; }
  .lu-bubble h4:first-child { margin-top: 0; }
  .lu-bubble pre {
    background: #203752; color: #eef6ff; border: 0; border-radius: 10px;
    padding: 10px 12px; overflow-x: auto; margin: 9px 0; line-height: 1.6;
  }
  .lu-bubble code { font-family: "Cascadia Code", "JetBrains Mono", Consolas, monospace; font-size: 11.5px; }
  .lu-bubble p code, .lu-bubble .lu-li code { background: #e5eff8; color: #285c91; padding: 1px 5px; border-radius: 5px; }
  .lu-msg.user .lu-bubble code { background: rgba(255,255,255,.16); color: #fff; }
  .lu-li { margin: 4px 0; padding-left: 2px; }
  .lu-err { display: block; color: var(--lu-coral); background: #fff1ef; border: 1px solid #f0d2cf; border-radius: 10px; padding: 9px 10px; }
  .lu-toast {
    position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
    max-width: 320px; padding: 8px 13px; border-radius: 10px;
    background: #203752; color: #fff; font-size: 12px; line-height: 1.5;
    text-align: center; z-index: 2147483002; box-shadow: 0 10px 28px rgba(32,55,82,.24);
  }
  .lu-thinking { display: inline-flex; align-items: center; gap: 8px; color: var(--lu-muted); }
  .lu-think {
    margin: 0 0 9px; border: 1px solid #e2ebf3; border-radius: 10px;
    background: #f5f9fd; color: var(--lu-muted); font-size: 11.5px; line-height: 1.7;
  }
  .lu-think > summary {
    cursor: pointer; padding: 6px 10px; list-style: none; color: #52708d;
    font-size: 11px; user-select: none;
  }
  .lu-think > summary::-webkit-details-marker { display: none; }
  .lu-think > summary::before { content: "\u25B8 "; }
  .lu-think[open] > summary::before { content: "\u25BE "; }
  .lu-think-body {
    padding: 0 10px 8px; white-space: pre-wrap; word-break: break-word;
    max-height: 220px; overflow-y: auto;
  }
  .lu-cut { margin-top: 8px; font-size: 11px; color: #a64e50; }
  .lu-dots { display: inline-flex; gap: 3px; }
  .lu-dots i { width: 4px; height: 4px; border-radius: 50%; background: var(--lu-blue); animation: lu-dot 1s ease-in-out infinite; }
  .lu-dots i:nth-child(2) { animation-delay: .14s; }
  .lu-dots i:nth-child(3) { animation-delay: .28s; }
  @keyframes lu-dot { 0%,100% { transform: translateY(1px); opacity: .45; } 50% { transform: translateY(-3px); opacity: 1; } }
  .lu-quick { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 6px; padding: 10px 14px 0; background: var(--lu-paper); }
  .lu-chip {
    min-width: 0; padding: 7px 4px; font-size: 11px; line-height: 1.25; color: #41617f;
    background: var(--lu-cloud); border: 1px solid var(--lu-line); border-radius: 999px; cursor: pointer;
    transition: background .15s ease, color .15s ease, border-color .15s ease;
  }
  .lu-chip:hover { background: var(--lu-sky); border-color: #a9c9e5; color: var(--lu-blue-dark); }
  .lu-input-wrap { padding: 10px 14px 13px; background: var(--lu-paper); }
  .lu-input {
    display: block; width: 100%; height: 66px; resize: none; background: #f8fbfe; color: var(--lu-ink);
    caret-color: var(--lu-blue); border: 1px solid #cbdce9; border-radius: 13px;
    padding: 10px 11px; font-size: 13px; line-height: 1.55; outline: none;
  }
  .lu-input::placeholder { color: #5f7489; }
  .lu-input:focus { border-color: #7ca9d3; box-shadow: 0 0 0 3px rgba(90,145,198,.12); background: #fff; }
  .lu-foot { display: flex; align-items: center; gap: 10px; margin-top: 9px; }
  .lu-hint { font-size: 10px; color: #5f7489; flex: 1; white-space: nowrap; }
  .lu-hint kbd { font: inherit; color: #4b6985; background: #edf4fa; border-radius: 4px; padding: 1px 4px; }
  .lu-send {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 82px;
    background: var(--lu-blue); color: #fff; border: 0; border-radius: 11px;
    padding: 8px 13px; font-size: 12px; font-weight: 600; cursor: pointer;
    transition: background .15s ease, transform .15s ease;
  }
  .lu-send svg { width: 15px; height: 15px; }
  .lu-send:hover:not([disabled]) { background: var(--lu-blue-dark); transform: translateY(-1px); }
  .lu-send[disabled] { opacity: .56; cursor: wait; transform: none; }
  .lu-mask {
    position: fixed; inset: 0; background: rgba(28,48,70,.42); display: flex; align-items: center;
    justify-content: center; z-index: 2147483001; padding: 20px;
  }
  .lu-modal {
    width: 540px; max-width: calc(100vw - 40px); background: var(--lu-paper); border: 0;
    border-radius: 20px; padding: 20px; color: var(--lu-ink);
    box-shadow: 0 24px 64px rgba(32,55,82,.28); animation: lu-modal-in .22s cubic-bezier(.16,1,.3,1);
  }
  @keyframes lu-modal-in { from { opacity: .4; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }
  .lu-modal-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .lu-modal-head .lu-empty-pet { width: 36px; height: 36px; border-radius: 12px; margin: 0; transform: none; }
  .lu-modal-head .lu-empty-pet svg { width: 22px; height: 22px; }
  .lu-modal h3 { margin: 0; font-size: 15px; color: var(--lu-ink); }
  .lu-modal p { margin: 0 0 13px; font-size: 12px; color: var(--lu-muted); line-height: 1.7; }
  .lu-modal textarea {
    width: 100%; height: 300px; background: #f7fafc; color: #233c57; caret-color: var(--lu-blue);
    border: 1px solid #cbdce9; border-radius: 12px; padding: 12px; outline: none; resize: vertical;
    font-family: "Cascadia Code", Consolas, monospace; font-size: 12px; line-height: 1.65;
  }
  .lu-modal textarea:focus { border-color: #7ca9d3; box-shadow: 0 0 0 3px rgba(90,145,198,.12); background: #fff; }
  .lu-modal .lu-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 13px; }
  .lu-btn-ghost {
    background: #fff; color: #4c6883; border: 1px solid #cbdce9; border-radius: 11px;
    padding: 8px 15px; font-size: 12px; cursor: pointer;
  }
  .lu-btn-ghost:hover { background: var(--lu-cloud); color: var(--lu-blue-dark); }
  @media (max-width: 520px) {
    .lu-fab { right: 14px; bottom: 76px; width: 54px; height: 54px; border-radius: 18px; }
    .lu-panel { left: 12px; right: 12px; bottom: 140px; width: auto; max-width: none; height: 590px; max-height: calc(100dvh - 156px); }
    .lu-head { padding: 12px 11px; gap: 7px; }
    .lu-avatar { flex-basis: 36px; width: 36px; height: 36px; }
    .lu-tools { gap: 1px; }
    .lu-icon { width: 28px; height: 28px; }
    .lu-sub { display: none; }
    .lu-meta, .lu-body-wrap, .lu-input-wrap { padding-left: 12px; padding-right: 12px; }
    .lu-quick { padding-left: 12px; padding-right: 12px; gap: 5px; }
    .lu-chip { font-size: 10.5px; }
    .lu-hint { font-size: 9px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lu-panel, .lu-modal, .lu-panel.is-busy .lu-avatar svg, .lu-dots i { animation: none; }
    .lu-fab, .lu-send { transition: none; }
  }
  `;

  let root, panel, fab, metaEl, listEl, inputEl, sendEl;

  function buildUi() {
    const host = document.createElement('div');
    host.id = 'luogu-ai-host';
    host.style.all = 'initial';
    document.documentElement.appendChild(host);
    root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    fab = document.createElement('button');
    fab.className = 'lu-fab';
    fab.type = 'button';
    fab.title = '洛谷 AI 陪练（Alt+A）';
    fab.setAttribute('aria-label', '打开洛谷 AI 陪练');
    fab.innerHTML = PET_SVG;
    root.appendChild(fab);

    panel = document.createElement('div');
    panel.className = 'lu-panel';
    panel.style.display = 'none';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '洛谷 AI 陪练');
    panel.innerHTML = `
      <div class="lu-head">
        <div class="lu-avatar" aria-hidden="true">${PET_SVG}</div>
        <div class="lu-heading">
          <div class="lu-title">洛谷 AI 陪练</div>
          <div class="lu-sub">讲思路、找错，不给完整代码</div>
        </div>
        <div class="lu-spacer"></div>
        <div class="lu-tools">
          <button type="button" class="lu-icon" id="lu-refresh" title="重新抓取题目和代码" aria-label="重新抓取题目和代码">${ICONS.refresh}</button>
          <button type="button" class="lu-icon" id="lu-paste" title="手动粘贴代码" aria-label="手动粘贴代码">${ICONS.paste}</button>
          <button type="button" class="lu-icon" id="lu-settings" title="设置 API" aria-label="设置 API">${ICONS.settings}</button>
          <button type="button" class="lu-icon" id="lu-close" title="收起" aria-label="收起陪练面板">${ICONS.close}</button>
        </div>
      </div>
      <div class="lu-meta" id="lu-meta">正在抓取…</div>
      <div class="lu-body-wrap" id="lu-list" role="log" aria-live="polite" aria-label="陪练对话">
        <div class="lu-empty" id="lu-empty">
          <div class="lu-empty-pet" aria-hidden="true">${PET_SVG}</div>
          <h3>可以直接问了</h3>
          <p>点下面的快捷提问，或者自己写一句。</p>
          <div class="lu-empty-note">题面和你写的代码会随问题一起发送</div>
        </div>
      </div>
      <div class="lu-quick" id="lu-quick" aria-label="快捷提问"></div>
      <div class="lu-input-wrap">
        <textarea class="lu-input" id="lu-input" aria-label="向陪练提问" placeholder="写下你的问题，例如：这段代码为什么只得 20 分？"></textarea>
        <div class="lu-foot">
          <div class="lu-hint"><kbd>Enter</kbd> 发送 · <kbd>Shift</kbd>+<kbd>Enter</kbd> 换行 · <kbd>Alt</kbd>+<kbd>A</kbd> 开合</div>
          <button type="button" class="lu-send" id="lu-send"><span id="lu-send-label">发送</span>${ICONS.send}</button>
        </div>
      </div>`;
    root.appendChild(panel);

    metaEl = panel.querySelector('#lu-meta');
    listEl = panel.querySelector('#lu-list');
    inputEl = panel.querySelector('#lu-input');
    sendEl = panel.querySelector('#lu-send');

    const quick = panel.querySelector('#lu-quick');
    [
      ['帮我找错', '帮我看一下这段代码哪里写错了，指出具体行和原因。'],
      ['给我思路', '我还没想清楚怎么做，给我讲思路和算法关键词，别给代码。'],
      ['检查边界', '帮我检查一下边界情况：n=1、极大值、溢出、数组越界、多组数据。'],
      ['算复杂度', '帮我分析这段代码的时间复杂度和空间复杂度，会不会 TLE。']
    ].forEach(([label, text]) => {
      const b = document.createElement('button');
      b.className = 'lu-chip';
      b.textContent = label;
      b.addEventListener('click', () => {
        ask(text);
      });
      quick.appendChild(b);
    });

    fab.addEventListener('click', toggle);
    panel.querySelector('#lu-close').addEventListener('click', toggle);
    panel.querySelector('#lu-refresh').addEventListener('click', refresh);
    panel.querySelector('#lu-paste').addEventListener('click', openPaste);
    panel.querySelector('#lu-settings').addEventListener('click', openSettings);
    const submit = () => {
      const v = inputEl.value;
      if (!v.trim()) return;
      if (state.busy) {
        // 上一个回答还没结束，先别把输入框清空，不然写好的话就没了
        showToast('上一个问题还没答完，稍等一下');
        return;
      }
      inputEl.value = '';
      ask(v);
    };
    sendEl.addEventListener('click', submit);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      // Shift+Enter 换行；输入法选字时的 Enter 不算发送
      if (e.shiftKey) return;
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      submit();
    });
    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        toggle();
      }
    });
  }

  function openSettings() {
    try {
      window.open(chrome.runtime.getURL('options.html'), '_blank', 'noopener');
    } catch (e) {
      showToast('设置页没打开，请检查是否拦截了新标签页');
    }
  }

  function showToast(text) {
    const old = root.querySelector('.lu-toast');
    if (old) old.remove();
    const toast = document.createElement('div');
    toast.className = 'lu-toast';
    toast.textContent = text;
    root.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  function openPaste() {
    const mask = document.createElement('div');
    mask.className = 'lu-mask';
    mask.innerHTML = `
      <div class="lu-modal" role="dialog" aria-modal="true" aria-labelledby="lu-paste-title">
        <div class="lu-modal-head">
          <div class="lu-empty-pet" aria-hidden="true">${PET_SVG}</div>
          <h3 id="lu-paste-title">粘贴代码</h3>
        </div>
        <p>状态栏显示「代码未读到」时，把代码粘到这里。粘一次会一直用，直到你重新抓取。</p>
        <textarea id="lu-paste-area" aria-label="粘贴 C++ 代码" placeholder="// 把 C++ 代码粘进来"></textarea>
        <div class="lu-actions">
          <button type="button" class="lu-btn-ghost" id="lu-paste-cancel">取消</button>
          <button type="button" class="lu-send" id="lu-paste-ok"><span>用它</span>${ICONS.send}</button>
        </div>
      </div>`;
    root.appendChild(mask);
    const area = mask.querySelector('#lu-paste-area');
    area.value = state.manualCode || state.code || '';
    mask.querySelector('#lu-paste-cancel').addEventListener('click', () => mask.remove());
    mask.querySelector('#lu-paste-ok').addEventListener('click', () => {
      state.manualCode = area.value;
      state.code = area.value;
      state.codeFrom = '手动粘贴';
      mask.remove();
      renderMeta();
    });
  }

  function toggle() {
    state.open = !state.open;
    panel.style.display = state.open ? 'flex' : 'none';
    if (state.open) refresh();
  }

  function setBusy(busy) {
    state.busy = busy;
    sendEl.disabled = busy;
    panel.classList.toggle('is-busy', busy);
    listEl.setAttribute('aria-busy', String(busy));
    const label = panel.querySelector('#lu-send-label');
    if (label) label.textContent = busy ? '思考中' : '发送';
  }

  function renderMeta() {
    if (!metaEl) return;
    const p = state.problem || {};
    const codeLen = (state.code || '').length;
    const from = state.codeFrom === 'none' ? '没抓到' : state.codeFrom;
    const title = (p.title || '洛谷题目').replace(/^[A-Za-z0-9_]+\s*/, '');
    metaEl.innerHTML =
      '<div class="lu-problem" title="' + escapeHtml(p.title || '洛谷题目') + '">' + ICONS.doc +
        '<b>' + escapeHtml(p.id || '题目') + '</b>' +
        '<span class="lu-problem-title">' + escapeHtml(title) + '</span>' +
      '</div>' +
      '<span class="lu-state ' + (codeLen ? 'ok' : 'warn') + '" title="代码来源：' + escapeHtml(from) + '">' + ICONS.code +
        (codeLen ? '代码 ' + codeLen + ' 字 · ' + escapeHtml(from) : '代码未读到') +
      '</span>' +
      '<span class="lu-state">' + ICONS.doc + '题面' + (p.sections ? '已分节' : '已读取') + '</span>';
  }

  function pushBubble(role, text) {
    const empty = listEl.querySelector('.lu-empty');
    if (empty) empty.remove();
    const row = document.createElement('div');
    row.className = 'lu-msg ' + role;
    if (role === 'ai') {
      const avatar = document.createElement('div');
      avatar.className = 'lu-mini-pet';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.innerHTML = PET_SVG;
      row.appendChild(avatar);
    }
    const bubble = document.createElement('div');
    bubble.className = 'lu-bubble';
    const body = document.createElement('div');
    body.className = 'lu-body';
    body.innerHTML = role === 'user'
      ? '<p>' + escapeHtml(String(text).slice(0, 300)) + '</p>'
      : text === '思考中…'
        ? '<span class="lu-thinking">正在思考<span class="lu-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>'
        : escapeHtml(text);
    bubble.appendChild(body);
    row.appendChild(bubble);
    listEl.appendChild(row);
    scrollBottom();
    return row;
  }

  function scrollBottom() {
    listEl.scrollTop = listEl.scrollHeight;
  }

  buildUi();
})();