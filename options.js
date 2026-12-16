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

const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyPlaceholder: '粘贴 DeepSeek 的 API Key',
    tip: 'DeepSeek 的地址已固定，扩展会自己接上 /chat/completions。'
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'qwen/qwen3-coder:free',
    keyPlaceholder: '粘贴 OpenRouter 的 API Key',
    tip: 'OpenRouter 的地址已固定；免费模型名通常以 :free 结尾，额度有限。'
  },
  custom: {
    label: '自定义',
    baseUrl: '',
    model: '',
    keyPlaceholder: '粘贴这家服务的 API Key',
    tip: '填到 /v1 或 /v4 这一层，扩展会自己接上 /chat/completions，别把 /responses 塞进地址。'
  }
};

const PROVIDER_IDS = Object.keys(PROVIDERS);
const DEFAULT_PROVIDER = 'deepseek';

const DEFAULTS = {
  baseUrl: PROVIDERS.deepseek.baseUrl,
  model: PROVIDERS.deepseek.model,
  apiKey: '',
  temperature: 0.6,
  maxTokens: 1500,
  systemPrompt: DEFAULT_PROMPT
};

const $ = (id) => document.getElementById(id);
const providerRadios = () => document.querySelectorAll('input[name="provider"]');

let activeProvider = DEFAULT_PROVIDER;
let profiles = emptyProfiles();

function setStatus(text, cls) {
  const el = $('status');
  el.textContent = text;
  el.className = cls || '';
}

function emptyProfiles() {
  const out = {};
  PROVIDER_IDS.forEach((id) => {
    out[id] = { baseUrl: PROVIDERS[id].baseUrl, model: PROVIDERS[id].model, apiKey: '' };
  });
  return out;
}

function cleanProfile(id, raw) {
  const base = { baseUrl: PROVIDERS[id].baseUrl, model: PROVIDERS[id].model, apiKey: '' };
  if (!raw || typeof raw !== 'object') return base;
  return {
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : base.baseUrl,
    model: typeof raw.model === 'string' ? raw.model : base.model,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : base.apiKey
  };
}

function normalizeProfiles(raw) {
  const out = {};
  PROVIDER_IDS.forEach((id) => {
    out[id] = cleanProfile(id, raw && raw[id]);
  });
  return out;
}

function inferProvider(baseUrl, savedProvider) {
  if (PROVIDERS[savedProvider]) return savedProvider;
  const url = String(baseUrl || '').trim();
  if (!url) return DEFAULT_PROVIDER;
  if (/api\.deepseek\.com/i.test(url)) return 'deepseek';
  if (/openrouter\.ai/i.test(url)) return 'openrouter';
  return 'custom';
}

function fillForm(id) {
  const meta = PROVIDERS[id];
  const profile = profiles[id] || cleanProfile(id, null);
  providerRadios().forEach((radio) => {
    radio.checked = radio.value === id;
  });

  const isCustom = id === 'custom';
  $('baseUrl').value = isCustom ? profile.baseUrl : meta.baseUrl;
  $('baseUrl').readOnly = !isCustom;
  $('baseUrl').placeholder = isCustom ? 'https://example.com/v1' : meta.baseUrl;
  $('baseUrlLabel').textContent = isCustom ? 'Base URL（填到 /v1 或 /v4）' : 'Base URL（' + meta.label + ' 已固定）';
  $('baseTip').textContent = meta.tip;

  $('model').value = profile.model || '';
  $('model').placeholder = meta.model || '模型名，例如 deepseek-chat 或 qwen3-coder';
  $('apiKey').value = profile.apiKey || '';
  $('apiKey').placeholder = meta.keyPlaceholder;
}

function readForm() {
  return {
    baseUrl: $('baseUrl').value.trim(),
    model: $('model').value.trim(),
    apiKey: $('apiKey').value.trim()
  };
}

function stashCurrent() {
  const form = readForm();
  profiles[activeProvider] = cleanProfile(activeProvider, {
    baseUrl: activeProvider === 'custom' ? form.baseUrl : PROVIDERS[activeProvider].baseUrl,
    model: form.model,
    apiKey: form.apiKey
  });
}

function current() {
  const form = readForm();
  return {
    provider: activeProvider,
    baseUrl: activeProvider === 'custom' ? form.baseUrl : PROVIDERS[activeProvider].baseUrl,
    model: form.model,
    apiKey: form.apiKey,
    temperature: Number($('temperature').value) || 0.6,
    maxTokens: Number($('maxTokens').value) || 1500,
    systemPrompt: $('systemPrompt').value
  };
}

function validate(cfg) {
  if (!cfg.baseUrl) {
    return cfg.provider === 'custom' ? '自定义提供商的 Base URL 不能为空' : 'Base URL 不能为空';
  }
  if (!/^https?:\/\//i.test(cfg.baseUrl)) return 'Base URL 需要以 http:// 或 https:// 开头';
  if (!cfg.model) return '模型名不能为空';
  if (!cfg.apiKey) return 'API Key 不能为空';
  return '';
}

async function persist(cfg) {
  stashCurrent();
  const snapshot = {};
  PROVIDER_IDS.forEach((id) => {
    snapshot[id] = profiles[id];
  });
  await chrome.storage.local.set({
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    apiKey: cfg.apiKey,
    temperature: cfg.temperature,
    maxTokens: cfg.maxTokens,
    systemPrompt: cfg.systemPrompt,
    profiles: snapshot
  });
}

async function load() {
  const raw = await chrome.storage.local.get([
    'provider',
    'profiles',
    'baseUrl',
    'model',
    'apiKey',
    'temperature',
    'maxTokens',
    'systemPrompt'
  ]);
  profiles = normalizeProfiles(raw.profiles);

  const hasProfiles =
    raw.profiles &&
    typeof raw.profiles === 'object' &&
    PROVIDER_IDS.some((id) => raw.profiles[id] && typeof raw.profiles[id] === 'object');

  activeProvider = inferProvider(raw.baseUrl, raw.provider);

  if (hasProfiles) {
    const saved = profiles[activeProvider];
    if (raw.baseUrl || raw.model || raw.apiKey) {
      profiles[activeProvider] = cleanProfile(activeProvider, {
        baseUrl: activeProvider === 'custom' ? raw.baseUrl || saved.baseUrl : PROVIDERS[activeProvider].baseUrl,
        model: raw.model || saved.model,
        apiKey: raw.apiKey || saved.apiKey
      });
    }
  } else if (raw.baseUrl || raw.model || raw.apiKey) {
    // 兼容旧版配置：把原来的 Base URL / 模型 / Key 原样放进对应的提供商档案
    profiles[activeProvider] = cleanProfile(activeProvider, {
      baseUrl: raw.baseUrl || PROVIDERS[activeProvider].baseUrl,
      model: raw.model || PROVIDERS[activeProvider].model,
      apiKey: raw.apiKey || ''
    });
  }

  fillForm(activeProvider);
  $('temperature').value = raw.temperature !== undefined ? raw.temperature : DEFAULTS.temperature;
  $('maxTokens').value = raw.maxTokens !== undefined ? raw.maxTokens : DEFAULTS.maxTokens;
  $('systemPrompt').value = raw.systemPrompt || DEFAULT_PROMPT;
}

async function save() {
  const cfg = current();
  const err = validate(cfg);
  if (err) return setStatus(err, 'bad');
  await persist(cfg);
  setStatus('已保存 ' + new Date().toLocaleTimeString() + ' · 当前：' + PROVIDERS[cfg.provider].label, 'ok');
}

async function test() {
  const cfg = current();
  const err = validate(cfg);
  if (err) return setStatus(err, 'bad');
  await persist(cfg);
  $('test').disabled = true;
  setStatus('正在请求 ' + PROVIDERS[cfg.provider].label + ' · ' + cfg.model + ' …');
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
    setStatus(
      '✅ 通了（' + (Date.now() - started) + 'ms）· ' + PROVIDERS[cfg.provider].label + ' 回复：' + content.trim().slice(0, 60),
      'ok'
    );
  } catch (e) {
    setStatus('请求异常：' + (e && e.message ? e.message : String(e)), 'bad');
  } finally {
    $('test').disabled = false;
  }
}

providerRadios().forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!radio.checked || radio.value === activeProvider) return;
    stashCurrent();
    activeProvider = radio.value;
    fillForm(activeProvider);
    setStatus('已切到 ' + PROVIDERS[activeProvider].label + '，点「保存设置」后生效', '');
  });
});

$('resetPrompt').addEventListener('click', () => {
  $('systemPrompt').value = DEFAULT_PROMPT;
  setStatus('提示词已恢复默认，记得点保存', '');
});
$('save').addEventListener('click', save);
$('test').addEventListener('click', test);

load();