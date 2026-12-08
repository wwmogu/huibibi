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
  synthetic?: boolean;
}

export type HistoryRange = '24h' | '7d' | '30d';

export interface HistoryStats {
  high: number | null;
  low: number | null;
  avg: number | null;
  changePct: number | null;
  /** Current rate percentile within [low, high] from 0 to 100 */
  percentile: number | null;
}

export interface BankCompareEntry {
  bank: BankInfo;
  rate: ExchangeRate;
  source: 'live' | 'fallback';
  fetchedAt: string;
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
  /** Used when ruleType === 'threshold' */
  condition: AlertCondition;
  /** Threshold per 100 units of foreign currency (when ruleType === 'threshold') */
  threshold: number;
  /** Rolling window in hours (when ruleType === 'extreme'): 24 | 168 | 720 */
  windowHours?: number;
  extremeDirection?: ExtremeDirection;
  /** Percent move threshold (when ruleType === 'volatility'), e.g. 0.3 for 0.3% */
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
  ruleType: AlertRuleType;
  condition: AlertCondition;
  threshold: number;
  actualValue: number;
  summary: string;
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

export interface NotificationChannel {
  id: string;
  name: string;
  type: ChannelType;
  enabled: boolean;
  /** Webhook URL, Bot Token, SendKey, PushPlus Token, or WxPusher appToken */
  url: string;
  /** Required for Telegram (Chat ID) or WxPusher (UID) */
  telegramChatId?: string;
  createdAt: string;
  lastTestAt?: string;
  lastTestOk?: boolean;
  lastError?: string;
}
