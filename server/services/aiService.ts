import fs from 'node:fs';
import path from 'node:path';
import type {
  AlertCondition,
  AlertRuleType,
  BankCode,
  ExtremeDirection,
  RateField,
  VolatilityDirection,
} from '../types.ts';

export interface AiConfig {
  enabled: boolean;
  provider: 'deepseek' | 'openai' | 'gemini' | 'qwen' | 'ollama' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
}

export interface PublicAiConfig {
  enabled: boolean;
  provider: AiConfig['provider'];
  baseUrl: string;
  model: string;
  visionModel?: string;
  hasApiKey: boolean;
  maskedApiKey: string;
}

export interface ParsedAlertDraft {
  bankCode: BankCode;
  currencyCode: string;
  currencyName: string;
  rateField: RateField;
  ruleType: AlertRuleType;
  condition: AlertCondition;
  threshold?: number;
  windowHours?: number;
  extremeDirection?: ExtremeDirection;
  volatilityPercent?: number;
  volatilityDirection?: VolatilityDirection;
  note?: string;
  explanation: string;
  engine: 'llm' | 'local';
}

export interface ParsedReceiptDraft {
  action: 'buy' | 'sell';
  bankName: string;
  currencyCode: string;
  fxAmount: number;
  ratePer100: number;
  date: string;
  note?: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'ai-config.json');

const DEFAULT_CONFIG: AiConfig = {
  enabled: false,
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  visionModel: '',
};

const CURRENCY_PATTERNS: Array<{ code: string; name: string; keywords: string[]; typicalPer100Min: number }> = [
  { code: 'USD', name: '美元', keywords: ['美元', '美金', '美刀', 'usd'], typicalPer100Min: 500 },
  { code: 'EUR', name: '欧元', keywords: ['欧元', 'eur'], typicalPer100Min: 500 },
  { code: 'GBP', name: '英镑', keywords: ['英镑', '镑', 'gbp'], typicalPer100Min: 600 },
  { code: 'AUD', name: '澳大利亚元', keywords: ['澳元', '澳币', '澳大利亚元', 'aud'], typicalPer100Min: 300 },
  { code: 'HKD', name: '港币', keywords: ['港币', '港元', 'hkd'], typicalPer100Min: 50 },
  { code: 'JPY', name: '日元', keywords: ['日元', '日币', 'jpy'], typicalPer100Min: 2 },
  { code: 'CAD', name: '加拿大元', keywords: ['加元', '加币', '加拿大元', 'cad'], typicalPer100Min: 300 },
  { code: 'SGD', name: '新加坡元', keywords: ['新元', '坡币', '新加坡元', 'sgd'], typicalPer100Min: 300 },
  { code: 'CHF', name: '瑞士法郎', keywords: ['瑞郎', '瑞士法郎', 'chf'], typicalPer100Min: 500 },
  { code: 'NZD', name: '新西兰元', keywords: ['纽元', '纽币', '新西兰元', 'nzd'], typicalPer100Min: 250 },
  { code: 'KRW', name: '韩国元', keywords: ['韩元', '韩币', '韩国元', 'krw'], typicalPer100Min: 0.2 },
  { code: 'THB', name: '泰国铢', keywords: ['泰铢', '泰国铢', 'thb'], typicalPer100Min: 10 },
];

function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.length <= 8) return '****';
  return `${k.slice(0, 4)}****${k.slice(-4)}`;
}

/**
 * Zero-cost built-in Chinese natural language alert parser.
 * Works completely offline without any LLM API key.
 */
export function parseAlertLocally(text: string): ParsedAlertDraft {
  const raw = text.trim();
  const lower = raw.toLowerCase();

  // 1. Bank detection
  let bankCode: BankCode = 'boc';
  if (lower.includes('建行') || lower.includes('建设银行') || lower.includes('ccb')) {
    bankCode = 'ccb';
  } else if (lower.includes('招行') || lower.includes('招商银行') || lower.includes('cmb')) {
    bankCode = 'cmb';
  }

  // 2. Currency detection
  let currency = CURRENCY_PATTERNS[0]; // default USD
  for (const item of CURRENCY_PATTERNS) {
    if (item.keywords.some((kw) => lower.includes(kw))) {
      currency = item;
      break;
    }
  }

  // 3. Rate field detection
  let rateField: RateField = 'spotSell';
  if (lower.includes('现钞买入') || lower.includes('钞买')) {
    rateField = 'cashBuy';
  } else if (lower.includes('现钞卖出') || lower.includes('钞卖')) {
    rateField = 'cashSell';
  } else if (lower.includes('现汇买入') || lower.includes('汇买') || lower.includes('结汇')) {
    rateField = 'spotBuy';
  } else if (lower.includes('折算') || lower.includes('基准')) {
    rateField = 'middleRate';
  }

  // Extract optional note
  const noteMatch = raw.match(/(?:备注|说明|用于)[：:\s]*([^，。,；;]+)/);
  const note = noteMatch?.[1]?.trim();

  // 4. Smart extreme detection (e.g., "近7天新低", "30天最高", "24小时最低")
  if (
    lower.includes('新低') ||
    lower.includes('新高') ||
    lower.includes('最低') ||
    lower.includes('最高')
  ) {
    let windowHours = 24;
    if (lower.includes('30天') || lower.includes('一个月') || lower.includes('1个月')) {
      windowHours = 720;
    } else if (lower.includes('7天') || lower.includes('一周') || lower.includes('1周')) {
      windowHours = 168;
    }
    const extremeDirection: ExtremeDirection =
      lower.includes('新高') || lower.includes('最高') ? 'high' : 'low';
    const winLabel = windowHours === 720 ? '30天' : windowHours === 168 ? '7天' : '24小时';

    return {
      bankCode,
      currencyCode: currency.code,
      currencyName: currency.name,
      rateField,
      ruleType: 'extreme',
      condition: extremeDirection === 'low' ? 'lte' : 'gte',
      windowHours,
      extremeDirection,
      note,
      explanation: `本地解析：监控 ${currency.name}(${currency.code}) 近${winLabel}${extremeDirection === 'low' ? '新低' : '新高'}`,
      engine: 'local',
    };
  }

  // 5. Volatility detection (e.g., "波动超过0.5%", "异动0.3%")
  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (
    pctMatch &&
    (lower.includes('波动') || lower.includes('异动') || lower.includes('涨跌') || lower.includes('急'))
  ) {
    const volatilityPercent = Number.parseFloat(pctMatch[1]);
    let volatilityDirection: VolatilityDirection = 'both';
    if (lower.includes('急跌') || (lower.includes('跌') && !lower.includes('涨'))) {
      volatilityDirection = 'down';
    } else if (lower.includes('急涨') || (lower.includes('涨') && !lower.includes('跌'))) {
      volatilityDirection = 'up';
    }

    return {
      bankCode,
      currencyCode: currency.code,
      currencyName: currency.name,
      rateField,
      ruleType: 'volatility',
      condition: 'lte',
      volatilityPercent: Number.isFinite(volatilityPercent) ? volatilityPercent : 0.3,
      volatilityDirection,
      note,
      explanation: `本地解析：监控 ${currency.name}(${currency.code}) 异动幅度 ≥ ${volatilityPercent}%`,
      engine: 'local',
    };
  }

  // 6. Threshold detection (e.g., "跌破6.65", "高于730", "小于4.5")
  const condition: AlertCondition =
    lower.includes('高于') ||
    lower.includes('涨破') ||
    lower.includes('超过') ||
    lower.includes('大于') ||
    lower.includes('>=') ||
    lower.includes('≥')
      ? 'gte'
      : 'lte';

  const numMatch = raw.match(/(\d+(?:\.\d+)?)/);
  let threshold = numMatch ? Number.parseFloat(numMatch[1]) : 0;

  // Normalize per-1 input (e.g. 6.65 USD -> 665 per 100 USD; 0.045 JPY -> 4.5 per 100 JPY)
  if (threshold > 0 && threshold < currency.typicalPer100Min / 5) {
    threshold = Number((threshold * 100).toFixed(4));
  }

  return {
    bankCode,
    currencyCode: currency.code,
    currencyName: currency.name,
    rateField,
    ruleType: 'threshold',
    condition,
    threshold: threshold > 0 ? threshold : undefined,
    note,
    explanation: `本地解析：${currency.name}(${currency.code}) ${condition === 'lte' ? '≤' : '≥'} ${threshold || '未识别目标价'}（每100外币）`,
    engine: 'local',
  };
}

function extractJsonObject(text: string): Record<string, unknown> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('模型未返回有效 JSON');
  }
  return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
}

class AiService {
  private config: AiConfig = { ...DEFAULT_CONFIG };

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AiConfig>;
        this.config = { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch {
      this.config = { ...DEFAULT_CONFIG };
    }
  }

  private save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(this.config, null, 2), 'utf-8');
    } catch (err) {
      console.error('[AiService] Failed to save AI config:', err);
    }
  }

  getPublicConfig(): PublicAiConfig {
    return {
      enabled: this.config.enabled,
      provider: this.config.provider,
      baseUrl: this.config.baseUrl,
      model: this.config.model,
      visionModel: this.config.visionModel,
      hasApiKey: Boolean(this.config.apiKey.trim()),
      maskedApiKey: maskKey(this.config.apiKey),
    };
  }

  updateConfig(patch: Partial<AiConfig>): PublicAiConfig {
    if (typeof patch.enabled === 'boolean') this.config.enabled = patch.enabled;
    if (patch.provider) this.config.provider = patch.provider;
    if (typeof patch.baseUrl === 'string' && patch.baseUrl.trim()) {
      this.config.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
    }
    if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
      this.config.apiKey = patch.apiKey.trim();
    }
    if (typeof patch.model === 'string' && patch.model.trim()) {
      this.config.model = patch.model.trim();
    }
    if (typeof patch.visionModel === 'string') {
      this.config.visionModel = patch.visionModel.trim();
    }
    this.save();
    return this.getPublicConfig();
  }

  private isLlmReady(): boolean {
    if (!this.config.enabled || !this.config.baseUrl || !this.config.model) {
      return false;
    }
    // Ollama does not require an API key
    if (this.config.provider === 'ollama') return true;
    return Boolean(this.config.apiKey.trim());
  }

  private async callChatCompletion(
    messages: unknown[],
    modelOverride?: string
  ): Promise<string> {
    const endpoint = `${this.config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Base URL 仅支持 http:// 或 https://');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata.goog'
    ) {
      throw new Error('禁止访问云主机元数据地址');
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.config.apiKey.trim()) {
      headers.Authorization = `Bearer ${this.config.apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model: modelOverride || this.config.model,
        temperature: 0.1,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`LLM HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ''}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('LLM 返回内容为空');
    }
    return content;
  }

  async testConnection(): Promise<{ ok: boolean; reply?: string; error?: string }> {
    if (!this.config.baseUrl || !this.config.model) {
      return { ok: false, error: '请先填写 Base URL 和模型名称' };
    }
    if (this.config.provider !== 'ollama' && !this.config.apiKey.trim()) {
      return { ok: false, error: '请先填写 API Key' };
    }

    try {
      const reply = await this.callChatCompletion([
        { role: 'user', content: '请只回复 OK' },
      ]);
      return { ok: true, reply: reply.trim().slice(0, 60) };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async parseNaturalLanguageAlert(text: string): Promise<ParsedAlertDraft> {
    if (!this.isLlmReady()) {
      return parseAlertLocally(text);
    }

    const systemPrompt = `你是中国银行外汇牌价报警规则解析器。请把用户的中文自然语言需求解析为严格 JSON 对象，不要输出任何额外文字。
JSON 字段说明：
- bankCode: "boc" (中国银行) | "ccb" (建设银行) | "cmb" (招商银行)，未提及默认 "boc"
- currencyCode: ISO 3位代码如 "USD","AUD","EUR","GBP","JPY","HKD","CAD","SGD","CHF","NZD"
- currencyName: 中文币种名如 "美元","澳大利亚元","欧元"
- rateField: "spotSell"(现汇卖出/购汇，默认) | "spotBuy"(现汇买入/结汇) | "cashBuy" | "cashSell" | "middleRate"
- ruleType: "threshold"(固定目标价) | "extreme"(区间新低/新高) | "volatility"(异动涨跌幅)
- condition: "lte" | "gte"
- threshold: 数字，必须归一化为【每100外币】人民币价（例如用户说美元6.65，则输出 665；说日元0.045，输出 4.5）
- windowHours: 仅 extreme 时返回 24 | 168 | 720
- extremeDirection: 仅 extreme 时返回 "low" | "high"
- volatilityPercent: 仅 volatility 时返回百分比数字如 0.5
- volatilityDirection: 仅 volatility 时返回 "both" | "up" | "down"
- note: 可选备注字符串
- explanation: 一句简短中文解释`;

    try {
      const reply = await this.callChatCompletion([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ]);
      const obj = extractJsonObject(reply);
      const fallback = parseAlertLocally(text);

      return {
        bankCode:
          obj.bankCode === 'ccb' || obj.bankCode === 'cmb' || obj.bankCode === 'boc'
            ? obj.bankCode
            : fallback.bankCode,
        currencyCode:
          typeof obj.currencyCode === 'string' && obj.currencyCode.length === 3
            ? obj.currencyCode.toUpperCase()
            : fallback.currencyCode,
        currencyName:
          typeof obj.currencyName === 'string' && obj.currencyName
            ? obj.currencyName
            : fallback.currencyName,
        rateField:
          obj.rateField === 'spotBuy' ||
          obj.rateField === 'cashBuy' ||
          obj.rateField === 'spotSell' ||
          obj.rateField === 'cashSell' ||
          obj.rateField === 'middleRate'
            ? obj.rateField
            : fallback.rateField,
        ruleType:
          obj.ruleType === 'extreme' ||
          obj.ruleType === 'volatility' ||
          obj.ruleType === 'threshold'
            ? obj.ruleType
            : fallback.ruleType,
        condition:
          obj.condition === 'gte' || obj.condition === 'lte'
            ? obj.condition
            : fallback.condition,
        threshold:
          typeof obj.threshold === 'number' && Number.isFinite(obj.threshold)
            ? obj.threshold
            : fallback.threshold,
        windowHours:
          typeof obj.windowHours === 'number' ? obj.windowHours : fallback.windowHours,
        extremeDirection:
          obj.extremeDirection === 'high' || obj.extremeDirection === 'low'
            ? obj.extremeDirection
            : fallback.extremeDirection,
        volatilityPercent:
          typeof obj.volatilityPercent === 'number'
            ? obj.volatilityPercent
            : fallback.volatilityPercent,
        volatilityDirection:
          obj.volatilityDirection === 'up' ||
          obj.volatilityDirection === 'down' ||
          obj.volatilityDirection === 'both'
            ? obj.volatilityDirection
            : fallback.volatilityDirection,
        note: typeof obj.note === 'string' ? obj.note : fallback.note,
        explanation:
          typeof obj.explanation === 'string'
            ? `AI 解析：${obj.explanation}`
            : `AI 解析：${fallback.explanation}`,
        engine: 'llm',
      };
    } catch {
      // Gracefully degrade to local parser if LLM call fails
      return parseAlertLocally(text);
    }
  }

  async parseReceiptImage(imageDataUrl: string): Promise<ParsedReceiptDraft> {
    if (!this.isLlmReady()) {
      throw new Error(
        '截图 OCR 记账需要先在右上角「AI 设置」中配置你自己的多模态模型 API Key（如 Gemini / OpenAI / Qwen-VL / 本地 Ollama）。'
      );
    }

    const visionModel = this.config.visionModel?.trim() || this.config.model;
    const prompt = `请识别这张银行购汇/结汇回单截图，提取交易信息并只返回严格 JSON：
{
  "action": "buy" 或 "sell"（购汇/买入外币填 buy，结汇/卖出外币填 sell）,
  "bankName": "中国银行" | "中国建设银行" | "招商银行" | "中国工商银行" | "中国农业银行" | "其他银行",
  "currencyCode": 3位ISO货币代码如 "USD","AUD","EUR","GBP","JPY","HKD",
  "fxAmount": 外币金额数字,
  "ratePer100": 成交牌价数字（必须归一化为每100外币的人民币价格，例如 6.68 美元汇率则输出 668）,
  "date": "YYYY-MM-DD",
  "note": "简短备注"
}`;

    const reply = await this.callChatCompletion(
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
      visionModel
    );

    const obj = extractJsonObject(reply);
    const fxAmount = Number(obj.fxAmount);
    const ratePer100 = Number(obj.ratePer100);
    if (!Number.isFinite(fxAmount) || fxAmount <= 0 || !Number.isFinite(ratePer100) || ratePer100 <= 0) {
      throw new Error('未能从截图中识别出有效的外币金额或成交牌价，请确认截图清晰且使用了支持视觉的模型。');
    }

    return {
      action: obj.action === 'sell' ? 'sell' : 'buy',
      bankName: typeof obj.bankName === 'string' && obj.bankName ? obj.bankName : '中国银行',
      currencyCode:
        typeof obj.currencyCode === 'string' && obj.currencyCode.length === 3
          ? obj.currencyCode.toUpperCase()
          : 'USD',
      fxAmount,
      ratePer100,
      date:
        typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)
          ? obj.date
          : new Date().toISOString().slice(0, 10),
      note: typeof obj.note === 'string' ? obj.note : 'AI 截图识别入账',
    };
  }
}

export const aiService = new AiService();
