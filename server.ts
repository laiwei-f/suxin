import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
app.use(express.json({ limit: '2mb' }));

// Allow Tauri desktop WebView origins to call /api/* when connected to a deployed backend
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin &&
    (origin.startsWith('tauri://') ||
      origin === 'http://tauri.localhost' ||
      origin === 'https://tauri.localhost' ||
      origin.startsWith('http://localhost:'))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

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
    throw new Error('模型返回的 JSON 格式无法解析，请稍后重试。');
  }
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// AI Reading Assistant & Council of Scholars endpoint
app.post('/api/ai/ask', async (req, res) => {
  try {
    const {
      question,
      mode = 'assistant',
      bookTitle = '',
      chapterTitle = '',
      contextText = '',
    } = req.body ?? {};

    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: '请输入您想探讨的问题。' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API 密钥尚未配置，请在 Settings > Secrets 中设置 GEMINI_API_KEY。',
      });
    }

    const systemInstruction =
      mode === 'council'
        ? `你主持一个跨时代的“智囊研读会”（由司马光【史家考据派】、王夫之【历史哲学派】、张居正【经世致用派】三位大家组成）。
针对读者正在阅读的典籍《${bookTitle}》（当前篇目：${chapterTitle}），请以简洁、凝练、有洞察力的中文分别呈现三位名家的不同视角短评（每家 2–3 句），并在最后给出 1 条综合读法建议。`
        : `你是一位博学精深的文史读书助手，正在陪伴读者精读《${bookTitle}》（当前篇目：${chapterTitle}）。
请结合所给原文语境，用清晰、雅致、条理分明的中文回答读者的问题。适当引用原文词句并给出史实/义理依据，避免冗长空洞的套话。`;

    const promptInput = contextText
      ? `【当前阅读章节上下文】\n${String(contextText).slice(0, 4000)}\n\n【读者提问】\n${question.trim()}`
      : question.trim();

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: promptInput,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      return res.status(502).json({ error: '模型未返回有效文本，请稍后重试。' });
    }

    return res.json({ answer });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI 服务调用失败';
    console.error('AI /api/ai/ask error:', message);
    return res.status(500).json({ error: `研读助手暂不可用：${message}` });
  }
});

// AI Passage Deep Analysis (for selected text or paragraph)
app.post('/api/ai/analyze', async (req, res) => {
  try {
    const {
      passage = '',
      translation = '',
      contextParagraph = '',
      bookTitle = '',
      chapterTitle = '',
      focus = 'deep',
    } = req.body ?? {};

    if (!passage || typeof passage !== 'string') {
      return res.status(400).json({ error: '缺少需要解析的原文内容。' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API 密钥尚未配置，请在 Settings > Secrets 中设置 GEMINI_API_KEY。',
      });
    }

    const isDefine = focus === 'define';
    const safeContext = typeof contextParagraph === 'string' ? contextParagraph.trim() : '';

    const focusPrompt =
      focus === 'dilemma'
        ? '请将这段文本的核心历史/人生抉择提炼为一个“思辨推演”问题，列出2-3种可能选择、各自的历史逻辑与深远影响。'
        : focus === 'glossary'
          ? '请解析这段文本中的核心名物典章、官职制度、重点实词与历史人物，给出简明精准的训诂释义。'
          : '请对这段文本做“精读解析”：1）核心主旨提炼；2）关键词句训诂与白话疏通；3）历史背景或义理启发；4）推荐 2-3 个适合标注的批注标签。';

    const inputPrompt = isDefine
      ? `书籍：《${bookTitle}》· ${chapterTitle}\n选中词句：${passage.slice(0, 500)}\n${safeContext ? `所在语境（仅用于判断词义，不要分析整段）：${safeContext.slice(0, 600)}\n` : ''}\n请简明回答：\n1. **词义**：该词句的基本含义；\n2. **语境义**：它在这个句子里具体指什么或起什么作用（1-2句话）；\n3. **补充**：如有必要的历史/文化背景、器物常识或典故，用1-2句话点明（没有则省略）。`
      : `典籍：《${bookTitle}》· ${chapterTitle}\n原文：${passage.slice(0, 2500)}\n${translation ? `参考译文：${translation.slice(0, 2000)}\n` : ''}\n任务：${focusPrompt}`;

    const systemInstruction = isDefine
      ? '你是博学且克制的阅读词典助手。用户选中了书中的一个词或短句，请你只聚焦解释该词句本身，切勿展开分析整段、整章或全书主旨，也不要推荐批注标签。语言简洁自然，适配现代小说与古典文献。'
      : '你是专攻古籍文献与经典精读的学者，回答条理清晰、分点明快、语言典雅准确。';

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: inputPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const result = interaction.output_text?.trim();
    if (!result) {
      return res.status(502).json({ error: '未能生成解析结果，请重试。' });
    }

    return res.json({ result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI 解析失败';
    console.error('AI /api/ai/analyze error:', message);
    return res.status(500).json({ error: `解析服务异常：${message}` });
  }
});

// AI Smart Book / Passage Segmenter & Translator (for importing custom books)
app.post('/api/ai/import-parse', async (req, res) => {
  try {
    const { rawText = '', title = '' } = req.body ?? {};
    if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 5) {
      return res.status(400).json({ error: '请提供至少 5 个字的文本内容。' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API 密钥尚未配置，请在 Settings > Secrets 中设置 GEMINI_API_KEY。',
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `书名/篇名：${title || '未命名篇章'}\n文本内容：\n${rawText.slice(0, 6000)}`,
      system_instruction:
        '将输入的文本智能切分为若干自然段落（最多12段）。如果是文言文或外文/艰深文本，为每段生成流畅准确的现代汉语白话译文/导读；如果已是现代白话文，则为每段提炼精炼的“段意导读与核心批注提示”。同时提取2个主题标签和1条简短名家式点评。严格按JSON Schema返回。',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            paragraphs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  original: { type: 'string', description: '分段后的原文文本' },
                  translation: { type: 'string', description: '对应的现代译文或段意导读' },
                  tags: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '1到3个主题标签',
                  },
                  scholarNote: { type: 'string', description: '简短的导读或点评' },
                },
                required: ['original', 'translation', 'tags', 'scholarNote'],
              },
            },
          },
          required: ['paragraphs'],
        },
      },
    });

    const jsonStr = interaction.output_text?.trim();
    if (!jsonStr) {
      return res.status(502).json({ error: '未能解析导入文本。' });
    }

    const parsed = parseJsonFromModelText(jsonStr);
    return res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '智能分段失败';
    console.error('AI /api/ai/import-parse error:', message);
    return res.status(500).json({ error: `智能分段服务异常：${message}` });
  }
});

// AI Entity Card Auto-fill (for user-created Person or Place marks)
app.post('/api/ai/entity-fill', async (req, res) => {
  try {
    const {
      name = '',
      category = 'person',
      domainMode = 'classic',
      context = '',
      bookTitle = '',
      chapterTitle = '',
    } = req.body ?? {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: '缺少词条名称。' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API 密钥尚未配置，请在 Settings > Secrets 中设置 GEMINI_API_KEY。',
      });
    }

    const isPlace = category === 'place';
    const isTerm = category === 'term';
    const isPeriod = category === 'period';
    const isFiction = domainMode === 'fiction';

    let taskPrompt = '';
    if (isPlace && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理地点/场景「${name.trim()}」：
1. subLabel：4-14字以内的所属大区或世界界域（如“中央大陆·菲托亚领”“北境魔族领”）；
2. role：15字以内的场景类型或势力归属（如“边境村落”“冒险者公会据点”）；
3. bio：70-150字左右的地貌设定、重要剧情事件与背景说明；
其余人物字段全部留空字符串 ""。`;
    } else if (isPlace) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证地点「${name.trim()}」：
1. subLabel：4-12字以内的古今地望或简称（如“今山西太原”“东周王都”）；
2. role：15字以内的历史所属或地理方位定位（如“战国赵地重镇”“关中平原腹地”）；
3. bio：70-150字左右的地理沿革、在该书/历史中的重要事件与背景说明；
其余人物生卒字段全部留空字符串 ""。`;
    } else if (isTerm && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理专有名词「${name.trim()}」：
1. subLabel：4-12字以内的词条类别或简短标签（如“魔术体系”“组织势力”“神器装备”“种族称号”）；
2. role：15字以内的所属势力、体系或领域定位（如“米里斯教团·核心制度”“上级攻击魔术”）；
3. bio：70-150字左右的设定释义、运作机制与在剧情中的作用说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isTerm) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证专有名词「${name.trim()}」：
1. subLabel：4-12字以内的类别或时期简称（如“官职制度”“礼制器物”“学派术语”“历史事件”）；
2. role：15字以内的所属领域、朝代或体系定位（如“西周宗法制度”“秦汉中央官职”）；
3. bio：70-150字左右的释义、渊源流变及在典籍语境中的含义说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isPeriod && isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理时段/篇章「${name.trim()}」：
1. subLabel：起止纪年、跨度或卷数范围（如“甲龙历407-410”“第1-3卷”）；
2. role：15字以内的阶段定位或所属纪元（如“少年成长篇”“转移事件后”）；
3. bio：70-150字左右的该时段背景格局、关键事件与人物走向说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isPeriod) {
      taskPrompt = `请结合典籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证时段/纪年「${name.trim()}」：
1. subLabel：起止年份或时间跨度（如“627-649”“前453-前403”）；
2. role：15字以内的所属朝代或历史阶段定位（如“唐初·太宗朝”“战国早期”）；
3. bio：70-150字左右的时代特征、重大事件及典籍相关脉络说明；
其余人物生卒与字号字段全部留空字符串 ""。`;
    } else if (isFiction) {
      taskPrompt = `请结合小说/文学作品《${bookTitle || '作品'}》（${chapterTitle || '当前章节'}）及上下文语境，简明整理角色「${name.trim()}」：
1. courtesyName：称号、外号或常用别名（没有则填 ""）；
2. subLabel：简短状态、年龄阶段或核心标签（如“主角·少年期”“剑王”）；
3. role：15字以内的阵营、势力或职业定位（如“阿斯拉王国·魔法师”“剑神流弟子”）；
4. calendar：若作品有明确历法，可填 "其他"（并在 calendarDetail 填历法名如“甲龙历”）或 "公历"，没有则填 ""；
5. calendarDetail / birthEra / birthYear / birthMonth / birthDay / deathEra / deathYear / deathMonth / deathDay：若原著明确提及作品内纪年则填写，否则全部留空 ""；
6. bio：70-150字左右的性格特征、人物关系与在书中的关键剧情作用。`;
    } else {
      taskPrompt = `请结合书籍《${bookTitle || '典籍'}》（${chapterTitle || '当前篇目'}）及上下文语境，简明考证人物「${name.trim()}」：
1. calendar：所用历法，严格从 ["", "公历", "农历", "年号纪年", "干支纪年", "其他"] 中选最匹配的一项，不明确则填 ""；
2. calendarDetail：仅当 calendar 为 "其他" 时填历法名称，否则填 ""；
3. birthEra / birthYear / birthMonth / birthDay：生时纪元/年号（如 "公元前"、"北宋·天禧"）及生年/生月/生日（不知道的项填 ""，切勿编造具体月日）；
4. deathEra / deathYear / deathMonth / deathDay：逝时纪元/年号及卒年/卒月/卒日（不知道的项填 ""）；
5. courtesyName：字号或别称（如 "字子长"，没有则填 ""）；
6. subLabel：简短生卒或字号摘要（如 "前445-前396" 或 "?-前396"）；
7. role：15字以内的身份、朝代或职官定位（如“战国魏国国君”“西汉史学家”）；
8. bio：70-150字左右的生平要略与在书中的主要事迹。`;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `${taskPrompt}\n\n【所在段落上下文】\n${String(context).slice(0, 1200)}`,
      system_instruction: isFiction
        ? '你是文学作品与小说设定整理专家。请严格按 JSON Schema 返回简明、贴合原著设定的中文词条释义；未知项请留空字符串 ""，绝不编造。'
        : '你是专攻文史地理与典籍考据的学者。请严格按 JSON Schema 返回简明、准确、无虚构的中文词条释义；不确定的年月日请留空字符串 ""，绝不编造。',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            subLabel: { type: 'string', description: '简短摘要、状态标签或今地望/界域' },
            role: { type: 'string', description: '身份头衔、阵营职业或地理方位定位' },
            bio: { type: 'string', description: '精炼的词条释义与背景说明' },
            calendar: { type: 'string', description: '历法："", "公历", "农历", "年号纪年", "干支纪年", "其他"' },
            calendarDetail: { type: 'string', description: '自定义历法名称或补充，没有留空' },
            birthEra: { type: 'string', description: '生时纪元或年号（如公元前、唐·贞观），没有留空' },
            birthYear: { type: 'string', description: '生年，不详留空' },
            birthMonth: { type: 'string', description: '生月，不详留空' },
            birthDay: { type: 'string', description: '生日，不详留空' },
            deathEra: { type: 'string', description: '逝时纪元或年号，没有留空' },
            deathYear: { type: 'string', description: '卒年，不详留空' },
            deathMonth: { type: 'string', description: '卒月，不详留空' },
            deathDay: { type: 'string', description: '卒日，不详留空' },
            courtesyName: { type: 'string', description: '字号、称号或别名，没有留空' },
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
      },
    });

    const jsonStr = interaction.output_text?.trim();
    if (!jsonStr) {
      return res.status(502).json({ error: '未能生成词条释义。' });
    }

    const parsed = parseJsonFromModelText(jsonStr);
    return res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '词条考据失败';
    console.error('AI /api/ai/entity-fill error:', message);
    return res.status(500).json({ error: `AI 补全异常：${message}` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
