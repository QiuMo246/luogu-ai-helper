const DEFAULT_PROMPT = [
  '你是洛谷陪练，用户是一名准备 CSP-J/S 的初中生，正在用 C++ 刷题。',
  '回答必须遵守：',
  '1. 先用一两句话复述你理解的题意和用户的思路；',
  '2. 指出代码里的具体错误：引用出错的那几行，说明为什么错（语法、越界、溢出、初始化、多组数据没清空等）；',
  '3. 只给方向：算法关键词、步骤、伪代码、关键公式、复杂度、容易错的边界数据；',
  '4. 绝对不要输出可以直接提交 AC 的完整代码，最多给 3 行以内的关键片段；',
  '5. 全中文，用初中生能听懂的话；术语第一次出现时用括号解释；',
  '6. 如果代码看起来是对的，就检查边界：n=1、极大值、int 溢出、数组大小、多组测试。'
].join('\n');

const DEFAULTS = {
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  model: 'glm-4-flash',
  apiKey: '',
  temperature: 0.6,
  maxTokens: 1500,
  systemPrompt: DEFAULT_PROMPT
};

const $ = (id) => document.getElementById(id);

function setStatus(text, cls) {
  const el = $('status');
  el.textContent = text;
  el.className = cls || '';
}

async function load() {
  const cfg = await chrome.storage.local.get(DEFAULTS);
  $('baseUrl').value = cfg.baseUrl || '';
  $('model').value = cfg.model || '';
  $('apiKey').value = cfg.apiKey || '';
  $('temperature').value = cfg.temperature;
  $('maxTokens').value = cfg.maxTokens;
  $('systemPrompt').value = cfg.systemPrompt || DEFAULT_PROMPT;
}

function current() {
  return {
    baseUrl: $('baseUrl').value.trim(),
    model: $('model').value.trim(),
    apiKey: $('apiKey').value.trim(),
    temperature: Number($('temperature').value) || 0.6,
    maxTokens: Number($('maxTokens').value) || 1500,
    systemPrompt: $('systemPrompt').value
  };
}

async function save() {
  const cfg = current();
  if (!cfg.baseUrl) return setStatus('Base URL 不能为空', 'bad');
  if (!cfg.model) return setStatus('模型名不能为空', 'bad');
  if (!cfg.apiKey) return setStatus('API Key 不能为空', 'bad');
  await chrome.storage.local.set(cfg);
  setStatus('已保存 ' + new Date().toLocaleTimeString(), 'ok');
}

async function test() {
  const cfg = current();
  if (!cfg.baseUrl || !cfg.model || !cfg.apiKey) return setStatus('先把三项都填上再测试', 'bad');
  await chrome.storage.local.set(cfg);
  $('test').disabled = true;
  setStatus('正在请求 ' + cfg.model + ' …');
  const started = Date.now();
  try {
    const res = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: '只回两个字：在的' }],
        temperature: 0.2,
        max_tokens: 64,
        stream: false
      })
    });
    const text = await res.text();
    if (!res.ok) {
      setStatus('失败 HTTP ' + res.status + '\n' + text.slice(0, 400), 'bad');
      return;
    }
    let content = '';
    try {
      const json = JSON.parse(text);
      content =
        (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
    } catch (e) {}
    if (!content.trim()) {
      setStatus('通了，但正文是空的 —— 这个模型是推理型，换一个吧', 'bad');
      return;
    }
    setStatus('✅ 通了（' + (Date.now() - started) + 'ms）· 回复：' + content.trim().slice(0, 60), 'ok');
  } catch (e) {
    setStatus('请求异常：' + (e && e.message ? e.message : String(e)), 'bad');
  } finally {
    $('test').disabled = false;
  }
}

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const parts = btn.dataset.preset.split('|');
    $('baseUrl').value = parts[1];
    $('model').value = parts[2];
    setStatus('已填入 ' + parts[2] + '，记得点保存', '');
  });
});

$('resetPrompt').addEventListener('click', () => {
  $('systemPrompt').value = DEFAULT_PROMPT;
  setStatus('提示词已恢复默认，记得点保存', '');
});
$('save').addEventListener('click', save);
$('test').addEventListener('click', test);

load();