import { isTauriRuntime } from './apiClient';
import { readDesktopJsonOptional, writeDesktopJson } from './tauriStorage';

export type DesktopAiProvider = 'gemini' | 'openai' | 'proxy';

export interface DesktopAiConfig {
  enabled: boolean;
  provider: DesktopAiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  proxyUrl: string;
}

export const AI_CONFIG_FILE = 'ai_config.json';

export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

export interface AvailableModelOption {
  id: string;
  label: string;
}

export const DEFAULT_DESKTOP_AI_CONFIG: DesktopAiConfig = {
  enabled: true,
  provider: 'gemini',
  apiKey: '',
  baseUrl: DEFAULT_GEMINI_BASE_URL,
  model: DEFAULT_GEMINI_MODEL,
  proxyUrl: '',
};

let cachedConfig: DesktopAiConfig | null = null;
let loadedOnce = false;

export function normalizeDesktopAiConfig(
  raw?: Partial<DesktopAiConfig> | null
): DesktopAiConfig {
  const provider: DesktopAiProvider =
    raw?.provider === 'openai' || raw?.provider === 'proxy' ? raw.provider : 'gemini';
  const defaultBase =
    provider === 'openai' ? DEFAULT_OPENAI_BASE_URL : DEFAULT_GEMINI_BASE_URL;
  const defaultModel =
    provider === 'openai' ? DEFAULT_OPENAI_MODEL : DEFAULT_GEMINI_MODEL;

  return {
    enabled: raw?.enabled !== false,
    provider,
    apiKey: typeof raw?.apiKey === 'string' ? raw.apiKey.trim() : '',
    baseUrl:
      typeof raw?.baseUrl === 'string' && raw.baseUrl.trim()
        ? raw.baseUrl.trim().replace(/\/+$/, '')
        : defaultBase,
    model:
      typeof raw?.model === 'string' && raw.model.trim()
        ? raw.model.trim()
        : defaultModel,
    proxyUrl:
      typeof raw?.proxyUrl === 'string'
        ? raw.proxyUrl.trim().replace(/\/+$/, '')
        : '',
  };
}

export function isDesktopAiConfigured(config?: DesktopAiConfig | null): boolean {
  if (!config || !config.enabled) return false;
  if (config.provider === 'gemini') {
    return Boolean(config.apiKey.trim() && config.model.trim());
  }
  if (config.provider === 'openai') {
    return Boolean(config.baseUrl.trim() && config.model.trim());
  }
  if (config.provider === 'proxy') {
    return Boolean(config.proxyUrl.trim());
  }
  return false;
}

export async function loadDesktopAiConfig(forceReload = false): Promise<DesktopAiConfig> {
  if (!isTauriRuntime()) {
    return { ...DEFAULT_DESKTOP_AI_CONFIG };
  }
  if (loadedOnce && cachedConfig && !forceReload) {
    return cachedConfig;
  }
  const stored = await readDesktopJsonOptional<Partial<DesktopAiConfig>>(AI_CONFIG_FILE);
  cachedConfig = normalizeDesktopAiConfig(stored);
  loadedOnce = true;
  return cachedConfig;
}

export async function saveDesktopAiConfig(
  next: Partial<DesktopAiConfig>
): Promise<DesktopAiConfig> {
  const normalized = normalizeDesktopAiConfig(next);
  cachedConfig = normalized;
  loadedOnce = true;
  if (isTauriRuntime()) {
    await writeDesktopJson(AI_CONFIG_FILE, normalized);
  }
  return normalized;
}

export async function clearDesktopAiConfig(): Promise<DesktopAiConfig> {
  const cleared: DesktopAiConfig = {
    ...DEFAULT_DESKTOP_AI_CONFIG,
    apiKey: '',
    proxyUrl: '',
  };
  cachedConfig = cleared;
  loadedOnce = true;
  if (isTauriRuntime()) {
    await writeDesktopJson(AI_CONFIG_FILE, cleared);
  }
  return cleared;
}

interface PromptSpec {
  systemInstruction: string;
  userPrompt: string;
  jsonMode: boolean;
  responseSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
}

export interface DesktopAiRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_AI_TIMEOUT_MS = 45_000;
const DEFAULT_MODELS_TIMEOUT_MS = 20_000;
const DEFAULT_TEST_TIMEOUT_MS = 25_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string,
  networkMessage: string,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw Object.assign(new Error('已取消请求'), { name: 'AbortError' });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw Object.assign(new Error('已取消请求'), { name: 'AbortError' });
    }
    if (timedOut) {
      throw new Error(timeoutMessage);
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(networkMessage);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function buildPromptSpec(path: string, payload: unknown): PromptSpec {
  const body = (payload || {}) as Record<string, unknown>;

  if (path === '/api/ai/ask') {
    const question = String(body.question || '').trim();
    if (!question) {
      throw new Error('请输入您想探讨的问题。');
    }
    const mode = body.mode === 'council' ? 'council' : 'assistant';
    const bookTitle = String(body.bookTitle || '');
    const chapterTitle = String(body.chapterTitle || '');
    const contextText = String(body.contextText || '');

    const systemInstruction =
      mode === 'council'
        ? `你主持一个跨时代的“智囊研读会”（由司马光【史家考据派】、王夫之【历史哲学派】、张居正【经世致用派】三位大家组成）。
针对读者正在阅读的典籍《${bookTitle}》（当前篇目：${chapterTitle}），请以简洁、凝练、有洞察力的中文分别呈现三位名家的不同视角短评（每家 2–3 句），并在最后给出 1 条综合读法建议。`
        : `你是一位博学精深的文史读书助手，正在陪伴读者精读《${bookTitle}》（当前篇目：${chapterTitle}）。
请结合所给原文语境，用清晰、雅致、条理分明的中文回答读者的问题。适当引用原文词句并给出史实/义理依据，避免冗长空洞的套话。`;

    const userPrompt = contextText
      ? `【当前阅读章节上下文】\n${contextText.slice(0, 4000)}\n\n【读者提问】\n${question}`
      : question;

    return { systemInstruction, userPrompt, jsonMode: false };
  }

  if (path === '/api/ai/analyze') {
    const passage = String(body.passage || '');
    if (!passage) {
      throw new Error('缺少需要解析的原文内容。');
    }
    const translation = String(body.translation || '');
    const contextParagraph = String(body.contextParagraph || '').trim();
    const bookTitle = String(body.bookTitle || '');
    const chapterTitle = String(body.chapterTitle || '');
    const focus = String(body.focus || 'deep');

    if (focus === 'define') {
      return {
        systemInstruction:
          '你是博学且克制的阅读词典助手。用户选中了书中的一个词或短句，请你只聚焦解释该词句本身，切勿展开分析整段、整章或全书主旨，也不要推荐批注标签。语言简洁自然，适配现代小说与古典文献。',
        userPrompt: `书籍：《${bookTitle}》· ${chapterTitle}\n选中词句：${passage.slice(0, 500)}\n${contextParagraph ? `所在语境（仅用于判断词义，不要分析整段）：${contextParagraph.slice(0, 600)}\n` : ''}\n请简明回答：\n1. **词义**：该词句的基本含义；\n2. **语境义**：它在这个句子里具体指什么或起什么作用（1-2句话）；\n3. **补充**：如有必要的历史/文化背景、器物常识或典故，用1-2句话点明（没有则省略）。`,
        jsonMode: false,
        maxOutputTokens: 600,
      };
    }

    const focusPrompt =
      focus === 'dilemma'
        ? '请将这段文本的核心历史/人生抉择提炼为一个“思辨推演”问题，列出2-3种可能选择、各自的历史逻辑与深远影响。'
        : focus === 'glossary'
          ? '请解析这段文本中的核心名物典章、官职制度、重点实词与历史人物，给出简明精准的训诂释义。'
          : '请对这段文本做“精读解析”：1）核心主旨提炼；2）关键词句训诂与白话疏通；3）历史背景或义理启发；4）推荐 2-3 个适合标注的批注标签。';

    return {
      systemInstruction: '你是专攻古籍文献与经典精读的学者，回答条理清晰、分点明快、语言典雅准确。',
      userPrompt: `典籍：《${bookTitle}》· ${chapterTitle}\n原文：${passage.slice(0, 2500)}\n${translation ? `参考译文：${translation.slice(0, 2000)}\n` : ''}\n任务：${focusPrompt}`,
      jsonMode: false,
    };
  }

  if (path === '/api/ai/import-parse') {
    const rawText = String(body.rawText || '');
    const title = String(body.title || '');
    if (rawText.trim().length < 5) {
      throw new Error('请提供至少 5 个字的文本内容。');
    }

    return {
      systemInstruction:
        '将输入的文本智能切分为若干自然段落（最多12段）。如果是文言文或外文/艰深文本，为每段生成流畅准确的现代汉语白话译文/导读；如果已是现代白话文，则为每段提炼精炼的“段意导读与核心批注提示”。同时提取2个主题标签和1条简短名家式点评。请严格只返回合法的 JSON 对象，结构为 {"paragraphs":[{"original":"","translation":"","tags":[""],"scholarNote":""}]}。',
      userPrompt: `书名/篇名：${title || '未命名篇章'}\n文本内容：\n${rawText.slice(0, 6000)}`,
      jsonMode: true,
      responseSchema: {
        type: 'OBJECT',
        properties: {
          paragraphs: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                original: { type: 'STRING' },
                translation: { type: 'STRING' },
                tags: { type: 'ARRAY', items: { type: 'STRING' } },
                scholarNote: { type: 'STRING' },
              },
              required: ['original', 'translation', 'tags', 'scholarNote'],
            },
          },
        },
        required: ['paragraphs'],
      },
    };
  }

  if (path === '/api/ai/entity-fill') {
    const name = String(body.name || '').trim();
    if (!name) {
      throw new Error('缺少词条名称。');
    }
    const category =
      body.category === 'place'
        ? 'place'
        : body.category === 'term'
          ? 'term'
          : body.category === 'period'
            ? 'period'
            : 'person';
    const domainMode = body.domainMode === 'fiction' ? 'fiction' : 'classic';
    const context = String(body.context || '');
    const bookTitle = String(body.bookTitle || '');
    const chapterTitle = String(body.chapterTitle || '');
    const isPlace = category === 'place';
    const isTerm = category === 'term';
    const isPeriod = category === 'period';
    const isFiction = domainMode === 'fiction';

    let taskPrompt = '';
    if (isPlace && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理地点/场景「${name}」：
1. subLabel：4-14字以内的所属大区或世界界域（如“中央大陆·菲托亚领”“北境魔族领”）；
2. role：15字以内的场景类型或势力归属（如“边境村落”“冒险者公会据点”）；
3. bio：70-150字左右的地貌设定、重要剧情事件与背景说明；
其余人物字段全部留空字符串 ""。`;
    } else if (isPlace) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证地点「${name}」：
1. subLabel：4-12字以内的古今地望或简称（如“今山西太原”“东周王都”）；
2. role：15字以内的历史所属或地理方位定位（如“战国赵地重镇”“关中平原腹地”）；
3. bio：70-150字左右的地理沿革、在该书/历史中的重要事件与背景说明；
其余人物生卒字段全部留空字符串 ""。`;
    } else if (isTerm && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理专有名词「${name}」：
1. subLabel：4-12字以内的词条类别或简短标签（如“魔术体系”“组织势力”“神器装备”“种族称号”）；
2. role：15字以内的所属势力、体系或领域定位（如“米里斯教团·核心制度”“上级攻击魔术”）；
3. bio：70-150字左右的设定释义、运作机制与在剧情中的作用说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isTerm) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证专有名词「${name}」：
1. subLabel：4-12字以内的类别或时期简称（如“官职制度”“礼制器物”“学派术语”“历史事件”）；
2. role：15字以内的所属领域、朝代或体系定位（如“西周宗法制度”“秦汉中央官职”）；
3. bio：70-150字左右的释义、渊源流变及在典籍语境中的含义说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isPeriod && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理时段/篇章「${name}」：
1. subLabel：起止纪年、跨度或卷数范围（如“甲龙历407-410”“第1-3卷”）；
2. role：15字以内的阶段定位或所属纪元（如“少年成长篇”“转移事件后”）；
3. bio：70-150字左右的该时段背景格局、关键事件与人物走向说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isPeriod) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证时段/纪年「${name}」：
1. subLabel：起止年份或时间跨度（如“627-649”“前453-前403”）；
2. role：15字以内的所属朝代或历史阶段定位（如“唐初·太宗朝”“战国早期”）；
3. bio：70-150字左右的时代特征、重大事件及典籍相关脉络说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理角色「${name}」：
1. courtesyName：称号、外号或常用别名（没有则填 ""）；
2. subLabel：简短状态、年龄阶段或核心标签（如“主角·少年期”“剑王”）；
3. role：15字以内的阵营、势力或职业定位（如“阿斯拉王国·魔法师”“剑神流弟子”）；
4. calendar：若作品有明确历法，可填 "其他"（并在 calendarDetail 填历法名如“甲龙历”）或 "公历"，没有则填 ""；
5. calendarDetail / birthEra / birthYear / birthMonth / birthDay / deathEra / deathYear / deathMonth / deathDay：若原著明确提及作品内纪年则填写，否则全部留空 ""；
6. bio：70-150字左右的性格特征、人物关系与在书中的关键剧情作用。`;
    } else {
      taskPrompt = `请结合书籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证人物「${name}」：
1. calendar：所用历法，严格从 ["", "公历", "农历", "年号纪年", "干支纪年", "其他"] 中选最匹配的一项，不明确则填 ""；
2. calendarDetail：仅当 calendar 为 "其他" 时填历法名称，否则填 ""；
3. birthEra / birthYear / birthMonth / birthDay：生时纪元/年号（如 "公元前"、"北宋·天禧"）及生年/生月/生日（不知道的项填 ""，切勿编造具体月日）；
4. deathEra / deathYear / deathMonth / deathDay：逝时纪元/年号及卒年/卒月/卒日（不知道的项填 ""）；
5. courtesyName：字号或别称（如 "字子长"，没有则填 ""）；
6. subLabel：简短生卒或字号摘要（如 "前445-前396" 或 "?-前396"）；
7. role：15字以内的身份、朝代或职官定位（如“战国魏国国君”“西汉史学家”）；
8. bio：70-150字左右的生平要略与在书中的主要事迹。`;
    }

    return {
      systemInstruction: isFiction
        ? '你是文学作品与小说设定整理专家。请严格只返回合法的 JSON 对象，包含 subLabel, role, bio, calendar, calendarDetail, birthEra, birthYear, birthMonth, birthDay, deathEra, deathYear, deathMonth, deathDay, courtesyName 共14个字符串字段；未知项留空字符串 ""，绝不编造。'
        : '你是专攻文史地理与典籍考据的学者。请严格只返回合法的 JSON 对象，包含 subLabel, role, bio, calendar, calendarDetail, birthEra, birthYear, birthMonth, birthDay, deathEra, deathYear, deathMonth, deathDay, courtesyName 共14个字符串字段；不确定的年月日留空字符串 ""，绝不编造。',
      userPrompt: `${taskPrompt}\n\n【所在段落上下文】\n${context.slice(0, 1200)}`,
      jsonMode: true,
      responseSchema: {
        type: 'OBJECT',
        properties: {
          subLabel: { type: 'STRING' },
          role: { type: 'STRING' },
          bio: { type: 'STRING' },
          calendar: { type: 'STRING' },
          calendarDetail: { type: 'STRING' },
          birthEra: { type: 'STRING' },
          birthYear: { type: 'STRING' },
          birthMonth: { type: 'STRING' },
          birthDay: { type: 'STRING' },
          deathEra: { type: 'STRING' },
          deathYear: { type: 'STRING' },
          deathMonth: { type: 'STRING' },
          deathDay: { type: 'STRING' },
          courtesyName: { type: 'STRING' },
        },
        required: [
          'subLabel',
          'role',
          'bio',
          'calendar',
          'calendarDetail',
          'birthEra',
          'birthYear',
          'birthMonth',
          'birthDay',
          'deathEra',
          'deathYear',
          'deathMonth',
          'deathDay',
          'courtesyName',
        ],
      },
    };
  }

  throw new Error(`不支持的 AI 接口路径：${path}`);
}

function parseJsonFromModelText(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as Record<string, unknown>;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('模型返回的 JSON 格式无法解析，请重试或更换模型。');
  }
}

function normalizeGeminiModelId(rawModel: string): string {
  return rawModel.trim().replace(/^models\//i, '');
}

const EXCLUDED_GEMINI_MODEL_RE =
  /(?:embedding|imagen|veo|lyria|tts|transcribe|audio|live|aqa|robotics|computer-use|omni|genie|image|banana|deep-research|antigravity|decision)/i;

function scoreGeminiModelPriority(id: string): number {
  const lower = id.toLowerCase();
  if (lower === 'gemini-3.5-flash-lite') return 0;
  if (lower === 'gemini-helium') return 1;
  if (lower === 'gemini-4-hydrogen') return 2;
  if (lower === 'gemini-4-neon') return 3;
  if (lower === 'gemini-4-carbon') return 4;
  if (lower.includes('flash-lite')) return 10;
  if (lower.includes('helium')) return 11;
  if (lower.includes('hydrogen')) return 12;
  if (lower.includes('flash') && !lower.includes('2.0') && !lower.includes('1.5')) return 15;
  if (lower.includes('pro') && !lower.includes('1.5')) return 20;
  return 50;
}

export async function fetchAvailableDesktopModels(
  draft: DesktopAiConfig
): Promise<AvailableModelOption[]> {
  const config = normalizeDesktopAiConfig(draft);

  if (config.provider === 'proxy') {
    return [];
  }

  if (config.provider === 'gemini') {
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new Error('请先填写 Google AI Studio API Key。');
    }
    const baseUrl = (config.baseUrl || DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
    const collected = new Map<string, AvailableModelOption>();
    let pageToken = '';

    for (let page = 0; page < 3; page++) {
      const url = pageToken
        ? `${baseUrl}/models?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
        : `${baseUrl}/models?pageSize=100`;

      const res = await fetchWithTimeout(
        url,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
        },
        DEFAULT_MODELS_TIMEOUT_MS,
        '获取可用模型列表超时（超过 20 秒），请检查网络或代理状态。',
        '无法连接 Google AI Studio 获取模型列表，请检查网络或自定义代理地址。'
      );

      const rawText = await res.text();
      let data: {
        error?: { message?: string };
        nextPageToken?: string;
        models?: {
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }[];
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`获取模型列表响应异常（HTTP ${res.status}）`);
      }

      if (!res.ok) {
        throw new Error(
          data.error?.message || `获取可用模型失败（HTTP ${res.status}）`
        );
      }

      for (const m of data.models || []) {
        const rawName = (m.name || '').trim();
        if (!rawName) continue;
        const id = normalizeGeminiModelId(rawName);
        if (!id || EXCLUDED_GEMINI_MODEL_RE.test(id)) continue;
        const methods = m.supportedGenerationMethods || [];
        if (methods.length > 0 && !methods.includes('generateContent')) continue;
        // Skip clearly deprecated 1.0/1.5/2.0 models when listing
        if (/^gemini-(?:1\.0|1\.5|pro$)/i.test(id)) continue;
        const displayName = (m.displayName || '').trim();
        collected.set(id, {
          id,
          label: displayName && displayName !== id ? `${displayName} (${id})` : id,
        });
      }

      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }

    const list = Array.from(collected.values()).sort((a, b) => {
      const pa = scoreGeminiModelPriority(a.id);
      const pb = scoreGeminiModelPriority(b.id);
      if (pa !== pb) return pa - pb;
      return b.id.localeCompare(a.id);
    });

    if (list.length === 0) {
      throw new Error('未识别到可用于文本对话的模型，请检查该 API Key 权限或网络状态。');
    }
    return list;
  }

  // OpenAI-compatible /models endpoint
  const baseUrl = (config.baseUrl || DEFAULT_OPENAI_BASE_URL)
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '');
  const headers: Record<string, string> = {};
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetchWithTimeout(
    `${baseUrl}/models`,
    { method: 'GET', headers },
    DEFAULT_MODELS_TIMEOUT_MS,
    '获取可用模型列表超时（超过 20 秒），请检查网络或代理状态。',
    '无法连接该接口获取模型列表，请检查地址和网络状态。'
  );

  const rawText = await res.text();
  let data: {
    error?: { message?: string } | string;
    data?: { id?: string }[];
  } = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`获取模型列表响应异常（HTTP ${res.status}）`);
  }

  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : data.error?.message || `获取可用模型失败（HTTP ${res.status}）`;
    throw new Error(errMsg);
  }

  const list = (data.data || [])
    .map((item) => (item.id || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .map((id) => ({ id, label: id }));

  if (list.length === 0) {
    throw new Error('接口未返回可用模型列表，可手动输入模型名称。');
  }
  return list;
}

async function callGeminiDirect(
  config: DesktopAiConfig,
  spec: PromptSpec,
  options?: DesktopAiRequestOptions
): Promise<string> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('请先在「设置 → AI 接口配置」中填写 Google AI Studio API Key。');
  }
  const baseUrl = (config.baseUrl || DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
  const model = normalizeGeminiModelId(config.model || DEFAULT_GEMINI_MODEL);
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;

  const generationConfig: Record<string, unknown> = {
    temperature: spec.jsonMode ? 0.2 : 0.7,
  };
  if (spec.maxOutputTokens) {
    generationConfig.maxOutputTokens = spec.maxOutputTokens;
  }
  if (spec.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
    if (spec.responseSchema) {
      generationConfig.responseSchema = spec.responseSchema;
    }
  }

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: spec.systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: spec.userPrompt }],
          },
        ],
        generationConfig,
      }),
    },
    timeoutMs,
    `请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应），可能是当前模型「${model}」响应过慢或网络/代理中断，请切换更快的模型（如 gemini-3.5-flash-lite）或重试。`,
    '无法连接 Google AI Studio 接口，请检查网络、代理或自定义接口地址。',
    options?.signal
  );

  const text = await res.text();
  let data: {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  } = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Google AI Studio 响应异常（HTTP ${res.status}）`);
  }

  if (!res.ok) {
    throw new Error(
      data.error?.message || `Google AI Studio 请求失败（HTTP ${res.status}）`
    );
  }

  const parts = data.candidates?.[0]?.content?.parts || [];
  const answer = parts.map((p) => p.text || '').join('').trim();
  if (!answer) {
    throw new Error('模型未返回有效文本，请稍后重试或切换其他模型。');
  }
  return answer;
}

async function callOpenAiCompatibleDirect(
  config: DesktopAiConfig,
  spec: PromptSpec,
  options?: DesktopAiRequestOptions
): Promise<string> {
  const baseUrl = (config.baseUrl || DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, '');
  const model = (config.model || DEFAULT_OPENAI_MODEL).trim();
  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const reqBody: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: spec.systemInstruction },
      { role: 'user', content: spec.userPrompt },
    ],
    temperature: spec.jsonMode ? 0.2 : 0.7,
  };
  if (spec.maxOutputTokens) {
    reqBody.max_tokens = spec.maxOutputTokens;
  }
  if (spec.jsonMode) {
    reqBody.response_format = { type: 'json_object' };
  }

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(reqBody),
    },
    timeoutMs,
    `请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应），可能是当前模型「${model}」响应过慢或网络中断，请重试。`,
    '无法连接自定义 OpenAI 兼容接口，请检查接口地址和网络状态。',
    options?.signal
  );

  const rawText = await res.text();
  let data: {
    error?: { message?: string } | string;
    choices?: { message?: { content?: string } }[];
  } = {};
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`接口响应异常（HTTP ${res.status}）`);
  }

  if (!res.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : data.error?.message || `请求失败（HTTP ${res.status}）`;
    throw new Error(errMsg);
  }

  const answer = data.choices?.[0]?.message?.content?.trim();
  if (!answer) {
    throw new Error('模型未返回有效文本，请稍后重试。');
  }
  return answer;
}

export async function callDesktopAi<T = Record<string, unknown>>(
  config: DesktopAiConfig,
  path: string,
  payload: unknown,
  options?: DesktopAiRequestOptions
): Promise<T> {
  if (config.provider === 'proxy') {
    const proxyUrl = config.proxyUrl.replace(/\/+$/, '');
    if (!proxyUrl) {
      throw new Error('请先在「设置 → AI 接口配置」中填写代理服务端地址。');
    }
    const timeoutMs = options?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
    const res = await fetchWithTimeout(
      `${proxyUrl}${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      timeoutMs,
      `请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应），请检查代理服务状态或重试。`,
      '无法连接自建 AI 代理服务，请检查地址和网络状态。',
      options?.signal
    );
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`AI 服务响应异常（HTTP ${res.status}）`);
    }
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || `AI 请求失败（HTTP ${res.status}）`);
    }
    return data;
  }

  const spec = buildPromptSpec(path, payload);
  const outputText =
    config.provider === 'gemini'
      ? await callGeminiDirect(config, spec, options)
      : await callOpenAiCompatibleDirect(config, spec, options);

  if (path === '/api/ai/ask') {
    return { answer: outputText } as T;
  }
  if (path === '/api/ai/analyze') {
    return { result: outputText } as T;
  }
  return parseJsonFromModelText(outputText) as T;
}

export async function testDesktopAiConnection(
  draft: DesktopAiConfig
): Promise<string> {
  const normalized = normalizeDesktopAiConfig(draft);
  if (normalized.provider === 'proxy') {
    if (!normalized.proxyUrl) {
      throw new Error('请先填写服务端地址。');
    }
    const res = await fetchWithTimeout(
      `${normalized.proxyUrl}/api/health`,
      { method: 'GET' },
      DEFAULT_TEST_TIMEOUT_MS,
      '连接测试超时（超过 25 秒），请检查服务端地址与网络状态。',
      '无法连接该服务端地址，请确认服务已启动且支持跨域访问。'
    );
    if (!res.ok) {
      throw new Error(`服务端健康检查失败（HTTP ${res.status}）`);
    }
    return '服务端连接成功';
  }

  const spec: PromptSpec = {
    systemInstruction: '你是连接测试助手，只需简短回复。',
    userPrompt: '请回复四个字：连接成功',
    jsonMode: false,
    maxOutputTokens: 32,
  };
  const reply =
    normalized.provider === 'gemini'
      ? await callGeminiDirect(normalized, spec, { timeoutMs: DEFAULT_TEST_TIMEOUT_MS })
      : await callOpenAiCompatibleDirect(normalized, spec, {
          timeoutMs: DEFAULT_TEST_TIMEOUT_MS,
        });
  return `连接成功（${normalized.model}）：${reply.slice(0, 32)}`;
}
