/**
 * content.js —— 洛谷页面里的 UI 与采集（新版 columba / 旧版 article 双兼容）。
 * 只在顶层 frame 建界面；代码由主世界的 page-bridge 读出来再 postMessage 过来。
 */
(() => {
  if (window.top !== window) return;
  if (window.__luoguAiUiReady) return;
  window.__luoguAiUiReady = true;

  const DEFAULT_SYSTEM_PROMPT = [
    '你是洛谷陪练，用户是一名准备 CSP-J/S 的初中生，正在用 C++ 刷题。',
    '回答必须遵守：',
    '1. 先用一两句话复述你理解的题意和用户的思路；',
    '2. 指出代码里的具体错误：引用出错的那几行，说明为什么错（语法、越界、溢出、初始化、多组数据没清空等）；',
    '3. 只给方向：算法关键词、步骤、伪代码、关键公式、复杂度、容易错的边界数据；',
    '4. 绝对不要输出可以直接提交 AC 的完整代码，最多给 3 行以内的关键片段；',
    '5. 全中文，用初中生能听懂的话；术语第一次出现时用括号解释；',
    '6. 如果代码看起来是对的，就检查边界：n=1、极大值、int 溢出、数组大小、多组测试。'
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

    port.onMessage.addListener((msg) => {
      if (msg.type === 'delta') {
        state.text += msg.text;
        answerEl.querySelector('.lu-body').innerHTML = renderMarkdown(state.text);
        scrollBottom();
      } else if (msg.type === 'done') {
        answerEl.querySelector('.lu-body').innerHTML = renderMarkdown(state.text || '（空回复）');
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

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: -apple-system, "Segoe UI", "Microsoft YaHei", system-ui, sans-serif; }
  .lu-fab {
    position: fixed; right: 22px; bottom: 96px; width: 54px; height: 54px; border-radius: 50%;
    background: linear-gradient(145deg, #7c5cff, #4f46e5); color: #fff; border: none; cursor: pointer;
    box-shadow: 0 10px 28px rgba(79,70,229,.42); font-size: 24px; z-index: 2147483000;
    display: flex; align-items: center; justify-content: center; transition: transform .15s ease;
  }
  .lu-fab:hover { transform: scale(1.07); }
  .lu-panel {
    position: fixed; right: 22px; bottom: 160px; width: 430px; max-width: calc(100vw - 32px);
    height: 560px; max-height: calc(100vh - 200px); background: #17171d; color: #e9e9f2;
    border-radius: 18px; box-shadow: 0 24px 60px rgba(0,0,0,.55); border: 1px solid #2b2b38;
    display: flex; flex-direction: column; overflow: hidden; z-index: 2147483000;
  }
  .lu-head { display: flex; align-items: center; gap: 6px; padding: 12px 14px; border-bottom: 1px solid #262632; }
  .lu-title { font-size: 13px; font-weight: 600; letter-spacing: .3px; }
  .lu-sub { font-size: 11px; color: #8b8ba3; margin-top: 2px; }
  .lu-head .lu-spacer { flex: 1; }
  .lu-icon { background: transparent; border: none; color: #9a9ab5; cursor: pointer; font-size: 15px; padding: 4px 6px; border-radius: 6px; }
  .lu-icon:hover { background: #262632; color: #fff; }
  .lu-meta { padding: 8px 14px; font-size: 11px; color: #8b8ba3; border-bottom: 1px solid #22222d; display: flex; gap: 10px; flex-wrap: wrap; }
  .lu-meta b { color: #b9b9d0; font-weight: 600; }
  .lu-body-wrap { flex: 1; overflow-y: auto; padding: 12px 14px; }
  .lu-msg { margin-bottom: 12px; display: flex; }
  .lu-msg.user { justify-content: flex-end; }
  .lu-bubble { border-radius: 12px; padding: 9px 12px; font-size: 12.5px; line-height: 1.65; max-width: 92%; word-break: break-word; }
  .lu-msg.user .lu-bubble { background: #4f46e5; color: #fff; }
  .lu-msg.ai .lu-bubble { background: #21212b; color: #e6e6f0; border: 1px solid #2c2c3a; }
  .lu-bubble p { margin: 0 0 6px; }
  .lu-bubble p:last-child { margin-bottom: 0; }
  .lu-bubble h4 { margin: 8px 0 4px; font-size: 12.5px; color: #c9b6ff; }
  .lu-bubble pre { background: #0e0e14; border: 1px solid #2c2c3a; border-radius: 8px; padding: 8px 10px; overflow-x: auto; margin: 6px 0; }
  .lu-bubble code { font-family: "JetBrains Mono", Consolas, monospace; font-size: 11.5px; }
  .lu-bubble p code, .lu-bubble .lu-li code { background: #2a2a38; padding: 1px 4px; border-radius: 4px; }
  .lu-li { margin: 2px 0 2px 2px; }
  .lu-err { color: #ff8a8a; }
  .lu-quick { display: flex; gap: 6px; flex-wrap: wrap; padding: 8px 14px 0; }
  .lu-chip { font-size: 11px; color: #c9c9dc; background: #21212b; border: 1px solid #2f2f3d; border-radius: 999px; padding: 4px 10px; cursor: pointer; }
  .lu-chip:hover { border-color: #6d5bd0; color: #fff; }
  .lu-input-wrap { padding: 10px 14px 12px; border-top: 1px solid #262632; }
  .lu-input { width: 100%; height: 60px; resize: none; background: #101017; color: #e9e9f2; border: 1px solid #2f2f3d; border-radius: 10px; padding: 8px 10px; font-size: 12.5px; outline: none; }
  .lu-input:focus { border-color: #6d5bd0; }
  .lu-foot { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
  .lu-hint { font-size: 10.5px; color: #6f6f88; flex: 1; }
  .lu-send { background: linear-gradient(145deg, #7c5cff, #4f46e5); color: #fff; border: none; border-radius: 8px; padding: 6px 16px; font-size: 12px; cursor: pointer; }
  .lu-send[disabled] { opacity: .5; cursor: default; }
  .lu-mask { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: flex; align-items: center; justify-content: center; z-index: 2147483001; }
  .lu-modal { width: 520px; max-width: calc(100vw - 40px); background: #17171d; border: 1px solid #2f2f3d; border-radius: 14px; padding: 16px; }
  .lu-modal h3 { margin: 0 0 6px; font-size: 13px; color: #e9e9f2; }
  .lu-modal p { margin: 0 0 10px; font-size: 11.5px; color: #8b8ba3; }
  .lu-modal textarea { width: 100%; height: 300px; background: #0e0e14; color: #dfe6ff; border: 1px solid #2f2f3d; border-radius: 10px; padding: 10px; font-family: Consolas, monospace; font-size: 12px; outline: none; resize: vertical; }
  .lu-modal .lu-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; }
  .lu-btn-ghost { background: #21212b; color: #c9c9dc; border: 1px solid #2f2f3d; border-radius: 8px; padding: 6px 14px; font-size: 12px; cursor: pointer; }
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
    fab.title = '洛谷 AI 陪练（Alt+A）';
    fab.textContent = '🐾';
    root.appendChild(fab);

    panel = document.createElement('div');
    panel.className = 'lu-panel';
    panel.style.display = 'none';
    panel.innerHTML = `
      <div class="lu-head">
        <div>
          <div class="lu-title">洛谷 AI 陪练</div>
          <div class="lu-sub">只给思路，不喂答案</div>
        </div>
        <div class="lu-spacer"></div>
        <button class="lu-icon" id="lu-refresh" title="重新抓取题目和代码">⟳</button>
        <button class="lu-icon" id="lu-paste" title="手动粘贴代码">📋</button>
        <button class="lu-icon" id="lu-settings" title="设置 API">⚙</button>
        <button class="lu-icon" id="lu-close" title="收起">✕</button>
      </div>
      <div class="lu-meta" id="lu-meta">正在抓取…</div>
      <div class="lu-body-wrap" id="lu-list"></div>
      <div class="lu-quick" id="lu-quick"></div>
      <div class="lu-input-wrap">
        <textarea class="lu-input" id="lu-input" placeholder="想问什么？例如：这段代码为什么只得 20 分？"></textarea>
        <div class="lu-foot">
          <div class="lu-hint">Ctrl+Enter 发送 · Alt+A 开合</div>
          <button class="lu-send" id="lu-send">发送</button>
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
    panel.querySelector('#lu-settings').addEventListener('click', () => {
      if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    });
    sendEl.addEventListener('click', () => {
      const v = inputEl.value;
      inputEl.value = '';
      ask(v);
    });
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        const v = inputEl.value;
        inputEl.value = '';
        ask(v);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        toggle();
      }
    });
  }

  function openPaste() {
    const mask = document.createElement('div');
    mask.className = 'lu-mask';
    mask.innerHTML = `
      <div class="lu-modal">
        <h3>粘贴你的代码</h3>
        <p>如果上面显示「代码 0 字」，说明编辑器读不到，就把代码粘到这里。粘一次会一直用，直到你重新抓取。</p>
        <textarea id="lu-paste-area" placeholder="// 把 C++ 代码粘进来"></textarea>
        <div class="lu-actions">
          <button class="lu-btn-ghost" id="lu-paste-cancel">取消</button>
          <button class="lu-send" id="lu-paste-ok">用它</button>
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
    sendEl.textContent = busy ? '生成中…' : '发送';
  }

  function renderMeta() {
    if (!metaEl) return;
    const p = state.problem || {};
    const codeLen = (state.code || '').length;
    const from = state.codeFrom === 'none' ? '没抓到' : state.codeFrom;
    metaEl.innerHTML =
      '<span>题目 <b>' + escapeHtml(p.id || '?') + '</b> ' + escapeHtml((p.title || '').slice(0, 24)) + '</span>' +
      '<span>代码 <b>' + codeLen + '</b> 字（' + escapeHtml(from) + '）</span>' +
      '<span>题面 <b>' + (p.sections ? '分节' : '全文') + '</b></span>';
  }

  function pushBubble(role, text) {
    const row = document.createElement('div');
    row.className = 'lu-msg ' + role;
    const bubble = document.createElement('div');
    bubble.className = 'lu-bubble';
    const body = document.createElement('div');
    body.className = 'lu-body';
    body.innerHTML =
      role === 'user' ? '<p>' + escapeHtml(String(text).slice(0, 300)) + '</p>' : escapeHtml(text);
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