/**
 * page-bridge.js —— 运行在页面的「主世界」里。
 * content script 在隔离世界里读不到 Monaco / CodeMirror 的实例，
 * 所以由这里直接问编辑器要原文，再 postMessage 回顶层窗口。
 */
(() => {
  if (window.__luoguAiBridgeReady) return;
  window.__luoguAiBridgeReady = true;

  function readMonaco() {
    try {
      const monaco = window.monaco;
      if (!monaco || !monaco.editor || typeof monaco.editor.getModels !== 'function') return '';
      const models = monaco.editor.getModels();
      if (!models || !models.length) return '';
      return models
        .map((m) => (typeof m.getValue === 'function' ? m.getValue() : ''))
        .filter((t) => t && t.trim())
        .join('\n\n');
    } catch (e) {
      return '';
    }
  }

  function readCodeMirror5() {
    try {
      const hosts = document.querySelectorAll('.CodeMirror');
      for (const host of hosts) {
        if (host.CodeMirror && typeof host.CodeMirror.getValue === 'function') {
          const v = host.CodeMirror.getValue();
          if (v && v.trim()) return v;
        }
      }
    } catch (e) {}
    return '';
  }

  function readCodeMirror6() {
    try {
      const nodes = document.querySelectorAll('.cm-content');
      const parts = [];
      nodes.forEach((n) => {
        const t = n.innerText;
        if (t && t.trim()) parts.push(t);
      });
      return parts.join('\n');
    } catch (e) {
      return '';
    }
  }

  function readTextarea() {
    try {
      const areas = [...document.querySelectorAll('textarea')];
      let best = '';
      for (const a of areas) {
        const v = a.value || a.textContent || '';
        if (v.trim().length > best.length) best = v;
      }
      return best;
    } catch (e) {
      return '';
    }
  }

  function readAce() {
    try {
      const ace = window.ace;
      const nodes = document.querySelectorAll('.ace_editor');
      if (!ace || !nodes.length) return '';
      const ed = ace.edit(nodes[0]);
      return ed && typeof ed.getValue === 'function' ? ed.getValue() : '';
    } catch (e) {
      return '';
    }
  }

  function grab() {
    const readers = [
      ['monaco', readMonaco],
      ['codemirror5', readCodeMirror5],
      ['codemirror6', readCodeMirror6],
      ['ace', readAce],
      ['textarea', readTextarea]
    ];
    for (const [from, fn] of readers) {
      const code = fn();
      if (code && code.trim()) return { code, from };
    }
    return { code: '', from: 'none' };
  }

  function reply(payload) {
    const msg = { __luoguAi: 'code', ...payload };
    try {
      if (window.top && window.top !== window) window.top.postMessage(msg, '*');
      else window.postMessage(msg, '*');
    } catch (e) {
      try {
        window.parent.postMessage(msg, '*');
      } catch (e2) {}
    }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window && e.source !== window.parent) return;
    if (!e.data || e.data.__luoguAi !== 'grab') return;
    reply(grab());
  });
})();