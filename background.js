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
  reasoningEffort: 'default',
  systemPrompt: ''
};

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
        message: '还没填 API Key。点面板右上角的设置按钮，选服务商、填模型名和 Key。'
      });
      return;
    }
    if (!baseUrl) {
      safePost(port, {
        type: 'error',
        message: 'Base URL 是空的。去设置里选一个服务商，或在「自定义」里填，例如 https://api.deepseek.com/v1'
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
      const body = {
        model: cfg.model,
        messages,
        stream: true,
        temperature: Number(cfg.temperature) || 0.6,
        max_tokens: Number(cfg.maxTokens) || 1500
      };
      withReasoning(body, baseUrl, cfg.reasoningEffort);
      res = await fetch(baseUrl + '/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + apiKey
        },
        body: JSON.stringify(body),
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
    let gotContent = false;
    let gotReasoning = false;
    let truncated = false;

    const finish = () => {
      if (!gotContent && !gotReasoning) {
        safePost(port, {
          type: 'error',
          message: '模型什么都没返回。换一个模型，或把设置里的「最大回复 token」调大再试。'
        });
        return;
      }
      safePost(port, { type: 'done', noContent: !gotContent, truncated });
    };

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
            finish();
            return;
          }
          try {
            const json = JSON.parse(data);
            const choice = (json.choices && json.choices[0]) || {};
            const delta = choice.delta || choice.message || {};

            // 推理型模型把思考过程放在单独的字段里，正文可能一直是空的
            const think = pickReasoning(delta);
            if (think) {
              gotReasoning = true;
              safePost(port, { type: 'reasoning', text: think });
            }

            const piece = typeof delta.content === 'string' ? delta.content : '';
            if (piece) {
              gotContent = true;
              safePost(port, { type: 'delta', text: piece });
            }

            if (choice.finish_reason === 'length') truncated = true;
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

    finish();
  });
});

/**
 * 不同服务商的思考字段不一样：
 * 智谱 / DeepSeek 用 reasoning_content，OpenRouter 用 reasoning 或 reasoning_details[]。
 * 只取第一个有内容的来源，避免同一条思考被重复拼接。
 */
function pickReasoning(delta) {
  if (!delta || typeof delta !== 'object') return '';
  if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
    return delta.reasoning_content;
  }
  if (typeof delta.reasoning === 'string' && delta.reasoning) {
    return delta.reasoning;
  }
  const details = delta.reasoning_details;
  if (Array.isArray(details)) {
    let out = '';
    for (const item of details) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.text === 'string') out += item.text;
      else if (typeof item.summary === 'string') out += item.summary;
    }
    return out;
  }
  return '';
}

function safePost(port, payload) {
  try {
    port.postMessage(payload);
  } catch (e) {}
}

/**
 * 思考强度：只有 OpenRouter 支持用 reasoning 字段调思考。
 * 其他 OpenAI 兼容接口收到未知字段可能直接报错，所以只对 openrouter.ai 生效。
 */
function withReasoning(body, baseUrl, effort) {
  const mode = String(effort || 'default');
  if (mode === 'default') return body;
  if (!/openrouter\.ai/i.test(String(baseUrl || ''))) return body;
  if (mode === 'none') body.reasoning = { enabled: false };
  else if (mode === 'low') body.reasoning = { effort: 'low' };
  return body;
}