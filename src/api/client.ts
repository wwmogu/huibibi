import type {
  AiProvider,
  AlertCondition,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  BankCode,
  BankCompareEntry,
  BankInfo,
  BankRatesSnapshot,
  ChannelType,
  CurrencyHistoryResponse,
  ExtremeDirection,
  HistoryRange,
  NotificationChannel,
  ParsedAlertDraft,
  ParsedReceiptDraft,
  PublicAiConfig,
  RateField,
  VolatilityDirection,
} from '../types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });

  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getBanks: () => request<{ banks: BankInfo[] }>('/api/banks'),

  getRates: (bank: BankCode, forceRefresh = false) =>
    request<{ snapshot: BankRatesSnapshot; triggeredEvents: AlertEvent[] }>(
      `/api/rates?bank=${encodeURIComponent(bank)}&refresh=${forceRefresh ? 'true' : 'false'}`
    ),

  compareCurrency: (currency: string, forceRefresh = false) =>
    request<{
      currencyCode: string;
      currencyName: string;
      entries: BankCompareEntry[];
    }>(
      `/api/compare?currency=${encodeURIComponent(currency)}&refresh=${forceRefresh ? 'true' : 'false'}`
    ),

  getHistory: (bank: BankCode, currency: string, range: HistoryRange) =>
    request<CurrencyHistoryResponse>(
      `/api/history?bank=${encodeURIComponent(bank)}&currency=${encodeURIComponent(currency)}&range=${encodeURIComponent(range)}`
    ),

  getAlerts: () =>
    request<{ rules: AlertRule[]; events: AlertEvent[] }>('/api/alerts'),

  createAlert: (payload: {
    bankCode: BankCode;
    currencyCode: string;
    currencyName: string;
    rateField: RateField;
    ruleType: AlertRuleType;
    condition?: AlertCondition;
    threshold?: number;
    windowHours?: number;
    extremeDirection?: ExtremeDirection;
    volatilityPercent?: number;
    volatilityDirection?: VolatilityDirection;
    cooldownMinutes?: number;
    note?: string;
  }) =>
    request<{ rule: AlertRule; triggeredEvents: AlertEvent[] }>('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAlert: (
    id: string,
    patch: Partial<
      Pick<
        AlertRule,
        'enabled' | 'threshold' | 'condition' | 'rateField' | 'cooldownMinutes' | 'note'
      >
    >
  ) =>
    request<{ rule: AlertRule }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteAlert: (id: string) =>
    request<{ ok: boolean }>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  triggerTestAlert: (ruleId?: string) =>
    request<{ event: AlertEvent }>('/api/alerts/test', {
      method: 'POST',
      body: JSON.stringify(ruleId ? { ruleId } : {}),
    }),

  clearAlertEvents: () =>
    request<{ ok: boolean }>('/api/alerts/events', {
      method: 'DELETE',
    }),

  getChannels: () =>
    request<{ channels: NotificationChannel[] }>('/api/channels'),

  createChannel: (payload: {
    name: string;
    type: ChannelType;
    url: string;
    telegramChatId?: string;
  }) =>
    request<{ channel: NotificationChannel }>('/api/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChannel: (
    id: string,
    patch: Partial<Pick<NotificationChannel, 'enabled' | 'name' | 'url' | 'telegramChatId'>>
  ) =>
    request<{ channel: NotificationChannel }>(
      `/api/channels/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  deleteChannel: (id: string) =>
    request<{ ok: boolean }>(`/api/channels/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  testChannel: (id: string) =>
    request<{ ok: boolean; error?: string; channel?: NotificationChannel }>(
      `/api/channels/${encodeURIComponent(id)}/test`,
      { method: 'POST' }
    ),

  getAiConfig: () => request<{ config: PublicAiConfig }>('/api/ai/config'),

  updateAiConfig: (payload: {
    enabled?: boolean;
    provider?: AiProvider;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    visionModel?: string;
  }) =>
    request<{ config: PublicAiConfig }>('/api/ai/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testAiConnection: () =>
    request<{ ok: boolean; reply?: string; error?: string }>('/api/ai/test', {
      method: 'POST',
    }),

  parseNaturalAlert: (text: string) =>
    request<{ draft: ParsedAlertDraft }>('/api/ai/parse-alert', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  parseReceiptImage: (imageDataUrl: string) =>
    request<{ draft: ParsedReceiptDraft }>('/api/ai/parse-receipt', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl }),
    }),
};
