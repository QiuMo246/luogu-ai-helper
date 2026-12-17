/**
 * background.js —— service worker，负责真正调模型。
 * 把请求放在这里发，可以绕开洛谷页面的 CSP，也能流式转发。
 */

const DEFAULTS = {
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  apiKey: '',
  temperature: 0.6,
  maxTokens: 1500,
  systemPrompt: ''
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'open-options') return false;
  let responded = false;
  const done = (ok) => {
    if (responded) return;
    responded = true;
    sendResponse({ ok });
  };
  const openByTab = () => {
    try {
      chrome.tabs.create({ url: chrome.runtime.getURL('options.html'), active: true })
        .then(() => done(true), () => done(false));
    } catch (e) {
      done(false);
    }
  };
  try {
    chrome.runtime.openOptionsPage().then(() => done(true), openByTab);
  } catch (e) {
    openByTab();
  }
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'luogu-ai') return;
  let controller = null;

  port.onDisconnect.addListener(() => {
    if (controller) controller.abort();
  });

  port.onMessage.addListener(async (msg) => {
    if (!msg || msg.type !== 'ask') return;
    if (controller) controller.abort();
    controller = new AbortController();

    const cfg = await chrome.storage.local.get(DEFAULTS);
    const baseUrl = String(cfg.baseUrl || '').replace(/\/+$/, '');
    const apiKey = String(cfg.apiKey || '').trim();

    if (!apiKey) {
      safePost(port, {
        type: 'error',
        message: '还没填 API Key。点面板右上角 ⚙ 打开设置，选好 AI 提供商并填上模型名和 Key 就能用了。'
      });
      return;
    }
    if (!baseUrl) {
      safePost(port, {
        type: 'error',
        message: 'Base URL 是空的，去 ⚙ 设置里选一个 AI 提供商，或在「自定义」里填，例如 https://api.deepseek.com/v1'
      });
      return;
    }

    const messages = [];
    if (cfg.systemPrompt && cfg.systemPrompt.trim()) {
      messages.push({ role: 'system', content: cfg.systemPrompt });
    }
    messages.push({ role: 'user', content: msg.user });

    let res;
    try {
      res = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + apiKey
        },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          stream: true,
          temperature: Number(cfg.temperature) || 0.6,
          max_tokens: Number(cfg.maxTokens) || 1500
        }),
        signal: controller.signal
      });
    } catch (e) {
      safePost(port, { type: 'error', message: '请求发不出去：' + (e && e.message ? e.message : String(e)) });
      return;
    }

    if (!res.ok) {
      let detail = '';
      try {
        detail = await res.text();
      } catch (e) {}
      safePost(port, {
        type: 'error',
        message: 'HTTP ' + res.status + ' · ' + String(detail).slice(0, 300)
      });
      return;
    }

    if (!res.body) {
      safePost(port, { type: 'error', message: '服务器没有返回流，换个模型或关掉 stream 试试。' });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let gotAny = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || !line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            safePost(port, { type: 'done' });
            return;
          }
          try {
            const json = JSON.parse(data);
            const choice = (json.choices && json.choices[0]) || {};
            const delta = choice.delta || {};
            const piece = delta.content || '';
            if (piece) {
              gotAny = true;
              safePost(port, { type: 'delta', text: piece });
            }
          } catch (e) {
            /* 半截 JSON，忽略 */
          }
        }
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      safePost(port, { type: 'error', message: '读取流时断了：' + (e && e.message ? e.message : String(e)) });
      return;
    }

    if (!gotAny) {
      safePost(port, {
        type: 'error',
        message:
          '模型返回了空内容。多半是推理型模型（reasoning）把话写进了 reasoning_content，换成 deepseek-chat 或 qwen/qwen3-coder:free 这类非推理模型。'
      });
    } else {
      safePost(port, { type: 'done' });
    }
  });
});

function safePost(port, payload) {
  try {
    port.postMessage(payload);
  } catch (e) {}
}