export type BankCode = 'boc' | 'ccb' | 'cmb' | 'icbc' | 'abc';

export interface BankInfo {
  code: BankCode;
  name: string;
  shortName: string;
  englishName: string;
  status: 'active' | 'planned';
  sourceUrl: string;
  color: string;
  description: string;
}

export type RateField =
  | 'spotBuy'
  | 'cashBuy'
  | 'spotSell'
  | 'cashSell'
  | 'middleRate';

export const RATE_FIELD_LABELS: Record<RateField, string> = {
  spotBuy: '现汇买入价',
  cashBuy: '现钞买入价',
  spotSell: '现汇卖出价',
  cashSell: '现钞卖出价',
  middleRate: '折算/基准价',
};

export interface ExchangeRate {
  currencyName: string;
  currencyCode: string;
  unit: number;
  spotBuy: number | null;
  cashBuy: number | null;
  spotSell: number | null;
  cashSell: number | null;
  middleRate: number | null;
  publishedAt: string;
  deltaSpotSell?: number | null;
  history?: number[];
}

export interface BankRatesSnapshot {
  bank: BankInfo;
  rates: ExchangeRate[];
  fetchedAt: string;
  source: 'live' | 'fallback';
  warning?: string;
}

export interface HistoryPoint {
  ts: string;
  spotBuy: number | null;
  spotSell: number | null;
  middleRate: number | null;
}

export type HistoryRange = '24h' | '7d' | '30d';

export interface HistoryStats {
  high: number | null;
  low: number | null;
  avg: number | null;
  changePct: number | null;
  percentile: number | null;
}

export interface BankCompareEntry {
  bank: BankInfo;
  rate: ExchangeRate;
  source: 'live' | 'fallback';
  fetchedAt: string;
}

export interface CurrencyHistoryResponse {
  bank: BankInfo;
  currencyCode: string;
  currencyName: string;
  range: HistoryRange;
  points: HistoryPoint[];
  stats: HistoryStats;
  compareEntries: BankCompareEntry[];
}

export type AlertRuleType = 'threshold' | 'extreme' | 'volatility';
export type AlertCondition = 'lte' | 'gte';
export type ExtremeDirection = 'low' | 'high';
export type VolatilityDirection = 'both' | 'up' | 'down';

export interface AlertRule {
  id: string;
  bankCode: BankCode;
  currencyCode: string;
  currencyName: string;
  rateField: RateField;
  ruleType: AlertRuleType;
  condition: AlertCondition;
  threshold: number;
  windowHours?: number;
  extremeDirection?: ExtremeDirection;
  volatilityPercent?: number;
  volatilityDirection?: VolatilityDirection;
  enabled: boolean;
  cooldownMinutes: number;
  note?: string;
  createdAt: string;
  lastTriggeredAt?: string;
  lastEvaluatedValue?: number | null;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  bankCode: BankCode;
  bankName: string;
  currencyCode: string;
  currencyName: string;
  rateField: RateField;
  ruleType?: AlertRuleType;
  condition: AlertCondition;
  threshold: number;
  actualValue: number;
  summary?: string;
  triggeredAt: string;
  note?: string;
  isTest?: boolean;
}

export type ChannelType =
  | 'feishu'
  | 'dingtalk'
  | 'wecom'
  | 'serverchan'
  | 'pushplus'
  | 'wxpusher'
  | 'bark'
  | 'ntfy'
  | 'telegram'
  | 'webhook';

export const CHANNEL_TYPE_LABELS: Record<ChannelType, string> = {
  serverchan: 'Server酱 (微信)',
  pushplus: 'PushPlus (微信)',
  wxpusher: 'WxPusher (微信)',
  wecom: '企业微信',
  feishu: '飞书机器人',
  dingtalk: '钉钉机器人',
  bark: 'Bark (iOS)',
  ntfy: 'ntfy (安卓/桌面)',
  telegram: 'Telegram',
  webhook: '通用 Webhook',
};

export interface NotificationChannel {
  id: string;
  name: string;
  type: ChannelType;
  enabled: boolean;
  url: string;
  telegramChatId?: string;
  createdAt: string;
  lastTestAt?: string;
  lastTestOk?: boolean;
  lastError?: string;
}

export type DisplayUnit = 100 | 1;
export type MainTab = BankCode | 'compare' | 'converter' | 'ledger';

export type AiProvider = 'deepseek' | 'openai' | 'gemini' | 'qwen' | 'ollama' | 'custom';

export interface PublicAiConfig {
  enabled: boolean;
  provider: AiProvider;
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
