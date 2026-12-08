import type { DisplayUnit } from '../types';

export const CURRENCY_FLAGS: Record<string, string> = {
  USD: '🇺🇸',
  EUR: '🇪🇺',
  HKD: '🇭🇰',
  JPY: '🇯🇵',
  GBP: '🇬🇧',
  AUD: '🇦🇺',
  CAD: '🇨🇦',
  SGD: '🇸🇬',
  CHF: '🇨🇭',
  KRW: '🇰🇷',
  NZD: '🇳🇿',
  THB: '🇹🇭',
  MOP: '🇲🇴',
  TWD: '🇹🇼',
  SEK: '🇸🇪',
  DKK: '🇩🇰',
  NOK: '🇳🇴',
  PHP: '🇵🇭',
  RUB: '🇷🇺',
  MYR: '🇲🇾',
  IDR: '🇮🇩',
  INR: '🇮🇳',
  BRL: '🇧🇷',
  AED: '🇦🇪',
  SAR: '🇸🇦',
  ZAR: '🇿🇦',
  TRY: '🇹🇷',
};

export function getCurrencyFlag(code: string): string {
  return CURRENCY_FLAGS[code.toUpperCase()] ?? '💱';
}

export function formatRate(value: number | null | undefined, unit: DisplayUnit): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  const scaled = unit === 1 ? value / 100 : value;
  const decimals = scaled < 1 ? 4 : scaled < 10 ? 4 : 2;
  return scaled.toFixed(decimals);
}

export function scaleValue(value: number, unit: DisplayUnit): number {
  return unit === 1 ? value / 100 : value;
}

export function formatClockTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}
