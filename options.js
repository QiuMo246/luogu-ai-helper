const DEFAULT_PROMPT = [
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

// 旧版默认提示词：如果用户没改过，就自动换成新的
const LEGACY_PROMPTS = [
  [
    '你是洛谷陪练，用户是一名准备 CSP-J/S 的初中生，正在用 C++ 刷题。',
    '回答必须遵守：',
    '1. 先用一两句话复述你理解的题意和用户的思路；',
    '2. 指出代码里的具体错误：引用出错的那几行，说明为什么错（语法、越界、溢出、初始化、多组数据没清空等）；',
    '3. 只给方向：算法关键词、步骤、伪代码、关键公式、复杂度、容易错的边界数据；',
    '4. 绝对不要输出可以直接提交 AC 的完整代码，最多给 3 行以内的关键片段；',
    '5. 全中文，用初中生能听懂的话；术语第一次出现时用括号解释；',
    '6. 如果代码看起来是对的，就检查边界：n=1、极大值、int 溢出、数组大小、多组测试。'
  ].join('\n')
];

const PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyPlaceholder: '粘贴 DeepSeek 的 API Key',
    tip: 'DeepSeek 的地址不用改，扩展会自己补上 /chat/completions。'
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'qwen/qwen3-coder:free',
    keyPlaceholder: '粘贴 OpenRouter 的 API Key',
    tip: 'OpenRouter 的地址不用改；免费模型名通常以 :free 结尾，额度有限。'
  },
  custom: {
    label: '自定义',
    baseUrl: '',
    model: '',
    keyPlaceholder: '粘贴这家服务的 API Key',
    tip: '填到 /v1 或 /v4 这一层，扩展会自己补上 /chat/completions，别把 /responses 写进去。'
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
  reasoningEffort: 'default',
  systemPrompt: DEFAULT_PROMPT
};

const $ = (id) => document.getElementById(id);
const providerRadios = () => document.querySelectorAll('input[name="provider"]');

let activeProvider = DEFAULT_PROVIDER;
let profiles = emptyProfiles();

const MAX_MODEL_OPTIONS = 200;
let modelCache = {};
let modelRequestId = 0;
let modelFetchTimer = null;
let modelAbort = null;
let modelLoading = false;
let menuOpen = false;
let filterModels = false;
let activeOptionIndex = -1;
let visibleModels = [];
let visibleTotal = 0;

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
  resetModelPickerForProvider();
}

/* ---------------- 可用模型拉取 ---------------- */

function setModelTip(text, cls) {
  const el = $('modelTip');
  el.textContent = text;
  el.className = 'tip model-tip' + (cls ? ' ' + cls : '');
}

function setRefreshLoading(loading) {
  const btn = $('refreshModels');
  btn.disabled = loading;
  btn.classList.toggle('loading', loading);
  $('refreshModelsText').textContent = loading ? '拉取中…' : '刷新可用模型';
}

function modelCredentials() {
  return {
    baseUrl: $('baseUrl').value.trim().replace(/\/+$/, ''),
    apiKey: $('apiKey').value.trim()
  };
}

function credKey(creds) {
  return creds.baseUrl + '\n' + creds.apiKey;
}

function getCachedModels() {
  const entry = modelCache[activeProvider];
  if (!entry || entry.key !== credKey(modelCredentials())) return null;
  return entry.models;
}

function extractModels(json, provider) {
  const raw = Array.isArray(json) ? json : (json && (json.data || json.models || json.result)) || [];
  const list = [];
  const seen = Object.create(null);
  (Array.isArray(raw) ? raw : []).forEach((item) => {
    let id = '';
    if (typeof item === 'string') id = item;
    else if (item && typeof item === 'object') id = item.id || item.name || item.model || '';
    id = String(id || '').trim();
    if (id && !seen[id]) {
      seen[id] = true;
      list.push(id);
    }
  });
  const preferFree = provider === 'openrouter';
  list.sort((a, b) => {
    if (preferFree) {
      const af = /:free$/i.test(a) ? 0 : 1;
      const bf = /:free$/i.test(b) ? 0 : 1;
      if (af !== bf) return af - bf;
    }
    return a.localeCompare(b);
  });
  return list;
}

function pickDefaultModel(provider, models) {
  const preferred = PROVIDERS[provider].model;
  if (preferred && models.includes(preferred)) return preferred;
  if (provider === 'openrouter') {
    const coder = models.find((id) => /:free$/i.test(id) && /coder/i.test(id));
    if (coder) return coder;
    const free = models.find((id) => /:free$/i.test(id));
    if (free) return free;
  }
  return models[0] || '';
}

function syncActiveOption() {
  const rows = $('modelMenu').querySelectorAll('.combo-option');
  rows.forEach((row, index) => {
    const on = index === activeOptionIndex;
    row.classList.toggle('active', on);
    if (on && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  });
}

function renderModelMenu() {
  const menu = $('modelMenu');
  menu.textContent = '';
  const cached = getCachedModels();
  const inputValue = ($('model').value || '').trim();
  const query = filterModels ? inputValue.toLowerCase() : '';
  let list = cached || [];
  if (query) list = list.filter((id) => id.toLowerCase().includes(query));
  visibleTotal = list.length;
  visibleModels = list.slice(0, MAX_MODEL_OPTIONS);
  if (activeOptionIndex >= visibleModels.length) activeOptionIndex = -1;

  if (!cached) {
    const empty = document.createElement('div');
    empty.className = 'combo-empty';
    empty.textContent = modelLoading
      ? '正在拉取可用模型…'
      : '还没有拉到模型列表，可以点上方「刷新可用模型」，或直接输入模型名。';
    menu.appendChild(empty);
    return;
  }
  if (!visibleModels.length) {
    const empty = document.createElement('div');
    empty.className = 'combo-empty';
    empty.textContent = query
      ? '没有匹配「' + inputValue + '」的模型，仍可直接使用这个名称。'
      : '没有可用模型，仍可手动填写模型名。';
    menu.appendChild(empty);
    return;
  }

  visibleModels.forEach((id, index) => {
    const row = document.createElement('div');
    row.className = 'combo-option' + (index === activeOptionIndex ? ' active' : '');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', id === inputValue ? 'true' : 'false');

    const label = document.createElement('span');
    label.className = 'model-id';
    label.textContent = id;
    row.appendChild(label);

    if (/:free$/i.test(id)) {
      const badge = document.createElement('span');
      badge.className = 'model-badge';
      badge.textContent = '免费';
      row.appendChild(badge);
    }

    row.addEventListener('mousedown', (e) => {
      e.preventDefault();
      chooseModel(id);
    });
    row.addEventListener('mouseenter', () => {
      activeOptionIndex = index;
      syncActiveOption();
    });
    menu.appendChild(row);
  });

  if (visibleTotal > visibleModels.length) {
    const more = document.createElement('div');
    more.className = 'combo-empty';
    more.textContent = '还有 ' + (visibleTotal - visibleModels.length) + ' 个模型，输入关键词可以继续筛选。';
    menu.appendChild(more);
  }
}

function openModelMenu() {
  renderModelMenu();
  $('modelMenu').hidden = false;
  menuOpen = true;
  $('modelToggle').setAttribute('aria-expanded', 'true');
  $('model').setAttribute('aria-expanded', 'true');
}

function closeModelMenu() {
  $('modelMenu').hidden = true;
  menuOpen = false;
  activeOptionIndex = -1;
  $('modelToggle').setAttribute('aria-expanded', 'false');
  $('model').setAttribute('aria-expanded', 'false');
}

function chooseModel(id) {
  $('model').value = id;
  filterModels = false;
  closeModelMenu();
}

function cancelModelWork() {
  clearTimeout(modelFetchTimer);
  modelFetchTimer = null;
  if (modelAbort) {
    try {
      modelAbort.abort();
    } catch (e) {}
    modelAbort = null;
  }
  modelRequestId += 1;
  modelLoading = false;
  setRefreshLoading(false);
}

function scheduleModelFetch(delay) {
  clearTimeout(modelFetchTimer);
  modelFetchTimer = setTimeout(() => {
    modelFetchTimer = null;
    fetchModels(false, false);
  }, delay);
}

function resetModelPickerForProvider() {
  cancelModelWork();
  filterModels = false;
  activeOptionIndex = -1;
  closeModelMenu();
  const cached = getCachedModels();
  if (cached) {
    renderModelMenu();
    setModelTip('已记住 ' + cached.length + ' 个可用模型，点右侧箭头选择，或直接输入筛选。', 'ok');
    return;
  }
  renderModelMenu();
  const creds = modelCredentials();
  if (creds.baseUrl && creds.apiKey) {
    setModelTip('正在准备拉取可用模型…', '');
    scheduleModelFetch(250);
  } else {
    setModelTip('填好 Base URL 和 API Key 后会自动拉取可用模型。', '');
  }
}

function onCredentialsChanged() {
  cancelModelWork();
  filterModels = false;
  activeOptionIndex = -1;
  const creds = modelCredentials();
  if (!creds.baseUrl || !creds.apiKey) {
    renderModelMenu();
    setModelTip('填好 Base URL 和 API Key 后会自动拉取可用模型。', '');
    return;
  }
  if (menuOpen) renderModelMenu();
  setModelTip('正在准备拉取可用模型…', '');
  scheduleModelFetch(650);
}

async function fetchModels(force, manual) {
  const creds = modelCredentials();
  if (!creds.baseUrl || !creds.apiKey) {
    setModelTip(
      manual ? '先填好 Base URL 和 API Key，再拉取模型列表。' : '填好 Base URL 和 API Key 后会自动拉取可用模型。',
      manual ? 'bad' : ''
    );
    return;
  }
  if (!/^https?:\/\//i.test(creds.baseUrl)) {
    setModelTip('Base URL 需要以 http:// 或 https:// 开头才能拉取模型。', manual ? 'bad' : '');
    return;
  }

  const key = credKey(creds);
  const cached = modelCache[activeProvider];
  if (!force && cached && cached.key === key) {
    renderModelMenu();
    setModelTip('已拉取 ' + cached.models.length + ' 个可用模型，点右侧箭头选择，或直接输入筛选。', 'ok');
    return;
  }

  clearTimeout(modelFetchTimer);
  modelFetchTimer = null;
  if (modelAbort) {
    try {
      modelAbort.abort();
    } catch (e) {}
  }
  const controller = new AbortController();
  modelAbort = controller;
  const reqId = ++modelRequestId;
  const provider = activeProvider;
  modelLoading = true;
  activeOptionIndex = -1;
  setRefreshLoading(true);
  setModelTip('正在从 ' + PROVIDERS[provider].label + ' 拉取可用模型…', '');
  renderModelMenu();

  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15000);

  try {
    const res = await fetch(creds.baseUrl + '/models', {
      method: 'GET',
      headers: { authorization: 'Bearer ' + creds.apiKey, accept: 'application/json' },
      signal: controller.signal
    });
    const text = await res.text();
    if (reqId !== modelRequestId) return;
    if (!res.ok) {
      let detail = '';
      try {
        const j = JSON.parse(text);
        detail = j && j.error ? j.error.message || j.error : '';
      } catch (e) {}
      throw new Error('HTTP ' + res.status + (detail ? ' · ' + String(detail).slice(0, 80) : ''));
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('返回的不是 JSON');
    }
    const models = extractModels(json, provider);
    if (!models.length) throw new Error('接口没有返回任何模型');

    modelCache[provider] = { key, models };
    modelLoading = false;
    setRefreshLoading(false);
    if (!$('model').value.trim()) {
      const picked = pickDefaultModel(provider, models);
      if (picked) $('model').value = picked;
    }
    if (provider === activeProvider) {
      setModelTip('已拉取 ' + models.length + ' 个可用模型，点右侧箭头选择，或直接输入筛选。', 'ok');
      if (manual) {
        filterModels = false;
        openModelMenu();
      } else {
        renderModelMenu();
      }
    }
  } catch (e) {
    if (reqId !== modelRequestId) return;
    modelLoading = false;
    setRefreshLoading(false);
    const message =
      timedOut || (e && e.name === 'AbortError') ? '请求超时' : e && e.message ? e.message : String(e);
    delete modelCache[provider];
    if (provider === activeProvider) {
      setModelTip((manual ? '拉取模型失败：' : '自动拉取模型失败：') + message.slice(0, 120) + '。仍可手动填写模型名。', manual ? 'bad' : '');
      renderModelMenu();
    }
  } finally {
    clearTimeout(timeoutId);
    if (reqId === modelRequestId && modelAbort === controller) modelAbort = null;
  }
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
    reasoningEffort: $('reasoningEffort').value || 'default',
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
    reasoningEffort: cfg.reasoningEffort,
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
    'reasoningEffort',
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
  $('reasoningEffort').value = raw.reasoningEffort || DEFAULTS.reasoningEffort;
  const storedPrompt = typeof raw.systemPrompt === 'string' ? raw.systemPrompt : '';
  const usesLegacy = LEGACY_PROMPTS.indexOf(storedPrompt.trim()) !== -1;
  $('systemPrompt').value = !storedPrompt.trim() || usesLegacy ? DEFAULT_PROMPT : storedPrompt;
  if (usesLegacy) {
    // 用户没改过提示词：直接把存储里的旧默认换成新的，不用手动点保存
    try {
      await chrome.storage.local.set({ systemPrompt: DEFAULT_PROMPT });
    } catch (e) {}
  }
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
    const body = {
      model: cfg.model,
      messages: [{ role: 'user', content: '只回两个字：在的' }],
      temperature: 0.2,
      // 推理型模型会先花掉一大截额度思考，给少了正文必然是空的
      max_tokens: 1024,
      stream: false
    };
    // 和面板里的提问保持一致：只在 OpenRouter 上带思考强度参数
    if (cfg.reasoningEffort !== 'default' && /openrouter\.ai/i.test(cfg.baseUrl)) {
      body.reasoning = cfg.reasoningEffort === 'none' ? { enabled: false } : { effort: cfg.reasoningEffort };
    }
    const res = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    if (!res.ok) {
      setStatus('失败 HTTP ' + res.status + '\n' + text.slice(0, 400), 'bad');
      return;
    }
    let content = '';
    let reasoning = '';
    try {
      const json = JSON.parse(text);
      const message = (json.choices && json.choices[0] && json.choices[0].message) || {};
      content = (typeof message.content === 'string' && message.content) || '';
      reasoning =
        (typeof message.reasoning_content === 'string' && message.reasoning_content) ||
        (typeof message.reasoning === 'string' && message.reasoning) ||
        '';
    } catch (e) {}
    if (!content.trim()) {
      setStatus(
        reasoning.trim()
          ? '连上了，但正文是空的：这个模型是推理型，只返回了思考过程。面板里能看思考过程，想要正文就换一个模型。'
          : '连上了，但正文和思考都是空的，换一个模型试试。',
        'bad'
      );
      return;
    }
    setStatus(
      '连接成功（' + (Date.now() - started) + 'ms）· ' + PROVIDERS[cfg.provider].label + ' 回复：' + content.trim().slice(0, 60),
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

$('baseUrl').addEventListener('input', onCredentialsChanged);
$('apiKey').addEventListener('input', onCredentialsChanged);

$('refreshModels').addEventListener('click', () => {
  filterModels = false;
  fetchModels(true, true);
});

$('modelToggle').addEventListener('click', () => {
  if (menuOpen) {
    closeModelMenu();
    return;
  }
  filterModels = false;
  activeOptionIndex = -1;
  openModelMenu();
  const creds = modelCredentials();
  if (!getCachedModels() && creds.baseUrl && creds.apiKey && !modelLoading) fetchModels(false, false);
});

$('model').addEventListener('focus', () => {
  const cached = getCachedModels();
  if (cached && cached.length) {
    filterModels = false;
    openModelMenu();
  }
});

$('model').addEventListener('input', () => {
  filterModels = true;
  activeOptionIndex = -1;
  openModelMenu();
});

$('model').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!menuOpen) {
      const cached = getCachedModels();
      if (!cached || !cached.length) return;
      filterModels = false;
      openModelMenu();
    }
    if (!visibleModels.length) return;
    e.preventDefault();
    if (activeOptionIndex < 0) activeOptionIndex = e.key === 'ArrowDown' ? 0 : visibleModels.length - 1;
    else activeOptionIndex = (activeOptionIndex + (e.key === 'ArrowDown' ? 1 : -1) + visibleModels.length) % visibleModels.length;
    syncActiveOption();
  } else if (e.key === 'Enter') {
    if (menuOpen && activeOptionIndex >= 0 && visibleModels[activeOptionIndex]) {
      e.preventDefault();
      chooseModel(visibleModels[activeOptionIndex]);
    }
  } else if (e.key === 'Escape') {
    if (menuOpen) {
      e.preventDefault();
      closeModelMenu();
    }
  } else if (e.key === 'Tab') {
    closeModelMenu();
  }
});

document.addEventListener('mousedown', (e) => {
  if (menuOpen && !$('modelCombo').contains(e.target)) closeModelMenu();
});

$('resetPrompt').addEventListener('click', () => {
  $('systemPrompt').value = DEFAULT_PROMPT;
  setStatus('已恢复默认提示词，点保存后生效', '');
});
$('save').addEventListener('click', save);
$('test').addEventListener('click', test);

load();