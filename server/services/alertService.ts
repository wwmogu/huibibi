import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AlertCondition,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  BankCode,
  ExchangeRate,
  ExtremeDirection,
  RateField,
  VolatilityDirection,
} from '../types.ts';
import { getBankInfo } from '../banks/registry.ts';
import { historyService } from './historyService.ts';
import { webhookService } from './webhookService.ts';

interface AlertStoreData {
  rules: AlertRule[];
  events: AlertEvent[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'alerts.json');
const MAX_EVENTS = 100;

export interface RuleEvalContext {
  windowMin?: number | null;
  windowMax?: number | null;
  previousValue?: number | null;
  historyCount?: number;
}

export function checkRuleCondition(
  rule: AlertRule,
  rate: ExchangeRate,
  nowMs: number,
  context: RuleEvalContext = {}
): {
  matched: boolean;
  actualValue: number | null;
  inCooldown: boolean;
  summary: string;
} {
  const actualValue = rate[rule.rateField];
  if (actualValue === null || actualValue === undefined) {
    return { matched: false, actualValue: null, inCooldown: false, summary: '' };
  }

  const ruleType: AlertRuleType = rule.ruleType ?? 'threshold';
  let meets = false;
  let summary = '';

  if (ruleType === 'threshold') {
    meets =
      rule.condition === 'lte'
        ? actualValue <= rule.threshold
        : actualValue >= rule.threshold;
    summary = `${rule.condition === 'lte' ? '≤' : '≥'} 目标价 ${rule.threshold}`;
  } else if (ruleType === 'extreme') {
    const windowHours = rule.windowHours ?? 24;
    const windowLabel =
      windowHours >= 720 ? '30天' : windowHours >= 168 ? '7天' : '24小时';
    const dir: ExtremeDirection = rule.extremeDirection ?? 'low';

    if ((context.historyCount ?? 0) >= 2) {
      if (dir === 'low' && context.windowMin !== null && context.windowMin !== undefined) {
        meets = actualValue < context.windowMin;
        summary = `跌破近 ${windowLabel} 新低（原最低 ${context.windowMin}）`;
      } else if (
        dir === 'high' &&
        context.windowMax !== null &&
        context.windowMax !== undefined
      ) {
        meets = actualValue > context.windowMax;
        summary = `突破近 ${windowLabel} 新高（原最高 ${context.windowMax}）`;
      }
    }
  } else if (ruleType === 'volatility') {
    const prev = context.previousValue;
    const pctThreshold = rule.volatilityPercent ?? 0.3;
    const dir: VolatilityDirection = rule.volatilityDirection ?? 'both';

    if (prev !== null && prev !== undefined && prev > 0) {
      const pctChange = ((actualValue - prev) / prev) * 100;
      const absPct = Math.abs(pctChange);
      if (absPct >= pctThreshold) {
        if (dir === 'both' || (dir === 'up' && pctChange > 0) || (dir === 'down' && pctChange < 0)) {
          meets = true;
          summary = `短线异动 ${pctChange > 0 ? '+' : ''}${pctChange.toFixed(2)}%（阈值 ${pctThreshold}%）`;
        }
      }
    }
  }

  if (!meets) {
    return { matched: false, actualValue, inCooldown: false, summary };
  }

  if (rule.lastTriggeredAt) {
    const lastMs = Date.parse(rule.lastTriggeredAt);
    const cooldownMs = Math.max(1, rule.cooldownMinutes) * 60 * 1000;
    if (Number.isFinite(lastMs) && nowMs - lastMs < cooldownMs) {
      return { matched: false, actualValue, inCooldown: true, summary };
    }
  }

  return { matched: true, actualValue, inCooldown: false, summary };
}

class AlertService {
  private data: AlertStoreData = { rules: [], events: [] };

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AlertStoreData>;
        this.data = {
          rules: Array.isArray(parsed.rules)
            ? parsed.rules.map((r) => ({ ...r, ruleType: r.ruleType ?? 'threshold' }))
            : [],
          events: Array.isArray(parsed.events) ? parsed.events : [],
        };
      }
    } catch {
      this.data = { rules: [], events: [] };
    }
  }

  private save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('[AlertService] Failed to persist alerts:', err);
    }
  }

  listRules(): AlertRule[] {
    return [...this.data.rules];
  }

  listEvents(): AlertEvent[] {
    return [...this.data.events];
  }

  createRule(input: {
    bankCode: BankCode;
    currencyCode: string;
    currencyName: string;
    rateField: RateField;
    ruleType?: AlertRuleType;
    condition?: AlertCondition;
    threshold?: number;
    windowHours?: number;
    extremeDirection?: ExtremeDirection;
    volatilityPercent?: number;
    volatilityDirection?: VolatilityDirection;
    cooldownMinutes?: number;
    note?: string;
  }): AlertRule {
    const ruleType: AlertRuleType = input.ruleType ?? 'threshold';
    const rule: AlertRule = {
      id: crypto.randomUUID(),
      bankCode: input.bankCode,
      currencyCode: input.currencyCode.toUpperCase(),
      currencyName: input.currencyName,
      rateField: input.rateField,
      ruleType,
      condition: input.condition ?? 'lte',
      threshold: Number(input.threshold ?? 0),
      windowHours: ruleType === 'extreme' ? (input.windowHours ?? 24) : undefined,
      extremeDirection:
        ruleType === 'extreme' ? (input.extremeDirection ?? 'low') : undefined,
      volatilityPercent:
        ruleType === 'volatility' ? Number(input.volatilityPercent ?? 0.3) : undefined,
      volatilityDirection:
        ruleType === 'volatility' ? (input.volatilityDirection ?? 'both') : undefined,
      enabled: true,
      cooldownMinutes: Math.max(1, Math.min(1440, input.cooldownMinutes ?? 15)),
      note: input.note?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    this.data.rules.unshift(rule);
    this.save();
    return rule;
  }

  updateRule(
    id: string,
    patch: Partial<
      Pick<
        AlertRule,
        | 'enabled'
        | 'threshold'
        | 'condition'
        | 'rateField'
        | 'cooldownMinutes'
        | 'note'
        | 'windowHours'
        | 'extremeDirection'
        | 'volatilityPercent'
        | 'volatilityDirection'
      >
    >
  ): AlertRule | null {
    const rule = this.data.rules.find((r) => r.id === id);
    if (!rule) return null;

    if (typeof patch.enabled === 'boolean') rule.enabled = patch.enabled;
    if (typeof patch.threshold === 'number' && Number.isFinite(patch.threshold)) {
      rule.threshold = patch.threshold;
    }
    if (patch.condition === 'lte' || patch.condition === 'gte') {
      rule.condition = patch.condition;
    }
    if (patch.rateField) rule.rateField = patch.rateField;
    if (typeof patch.cooldownMinutes === 'number' && Number.isFinite(patch.cooldownMinutes)) {
      rule.cooldownMinutes = Math.max(1, Math.min(1440, patch.cooldownMinutes));
    }
    if (patch.note !== undefined) {
      rule.note = patch.note.trim() || undefined;
    }
    if (patch.windowHours) rule.windowHours = patch.windowHours;
    if (patch.extremeDirection) rule.extremeDirection = patch.extremeDirection;
    if (typeof patch.volatilityPercent === 'number') {
      rule.volatilityPercent = patch.volatilityPercent;
    }
    if (patch.volatilityDirection) rule.volatilityDirection = patch.volatilityDirection;

    this.save();
    return { ...rule };
  }

  deleteRule(id: string): boolean {
    const prevLen = this.data.rules.length;
    this.data.rules = this.data.rules.filter((r) => r.id !== id);
    if (this.data.rules.length !== prevLen) {
      this.save();
      return true;
    }
    return false;
  }

  clearEvents(): void {
    this.data.events = [];
    this.save();
  }

  evaluateRates(bankCode: BankCode, rates: ExchangeRate[]): AlertEvent[] {
    const rateByCode = new Map<string, ExchangeRate>();
    for (const rate of rates) {
      rateByCode.set(rate.currencyCode.toUpperCase(), rate);
    }

    const bankName = getBankInfo(bankCode)?.name ?? bankCode.toUpperCase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const triggered: AlertEvent[] = [];
    let dirty = false;

    for (const rule of this.data.rules) {
      if (rule.bankCode !== bankCode) continue;
      const rate = rateByCode.get(rule.currencyCode.toUpperCase());
      if (!rate) continue;

      const value = rate[rule.rateField];
      if (rule.lastEvaluatedValue !== value) {
        rule.lastEvaluatedValue = value;
        dirty = true;
      }

      if (!rule.enabled) continue;

      let ctx: RuleEvalContext = {};
      if (rule.ruleType === 'extreme' || rule.ruleType === 'volatility') {
        const bounds = historyService.getWindowBounds(
          bankCode,
          rule.currencyCode,
          rule.rateField,
          rule.windowHours ?? 24
        );
        ctx = {
          windowMin: bounds.min,
          windowMax: bounds.max,
          previousValue: bounds.previous,
          historyCount: bounds.count,
        };
      }

      const check = checkRuleCondition(rule, rate, nowMs, ctx);
      if (check.matched && check.actualValue !== null) {
        rule.lastTriggeredAt = nowIso;
        dirty = true;

        const event: AlertEvent = {
          id: crypto.randomUUID(),
          ruleId: rule.id,
          bankCode: rule.bankCode,
          bankName,
          currencyCode: rule.currencyCode,
          currencyName: rule.currencyName,
          rateField: rule.rateField,
          ruleType: rule.ruleType ?? 'threshold',
          condition: rule.condition,
          threshold: rule.threshold,
          actualValue: check.actualValue,
          summary: check.summary,
          triggeredAt: nowIso,
          note: rule.note,
        };

        triggered.push(event);
        this.data.events.unshift(event);
        // Dispatch to external Webhook channels asynchronously
        void webhookService.dispatchAlert(event);
      }
    }

    if (this.data.events.length > MAX_EVENTS) {
      this.data.events = this.data.events.slice(0, MAX_EVENTS);
      dirty = true;
    }

    if (dirty) {
      this.save();
    }

    return triggered;
  }

  triggerTestEvent(ruleId?: string): AlertEvent {
    const existing = ruleId
      ? this.data.rules.find((r) => r.id === ruleId)
      : this.data.rules[0];

    const bankCode: BankCode = existing?.bankCode ?? 'boc';
    const bankName = getBankInfo(bankCode)?.name ?? '中国银行';
    const threshold = existing?.threshold || 720.0;
    const condition: AlertCondition = existing?.condition ?? 'lte';
    const actualValue =
      condition === 'lte'
        ? Number((threshold - 0.15).toFixed(2))
        : Number((threshold + 0.15).toFixed(2));

    const event: AlertEvent = {
      id: crypto.randomUUID(),
      ruleId: existing?.id ?? 'test-rule',
      bankCode,
      bankName,
      currencyCode: existing?.currencyCode ?? 'USD',
      currencyName: existing?.currencyName ?? '美元',
      rateField: existing?.rateField ?? 'spotSell',
      ruleType: existing?.ruleType ?? 'threshold',
      condition,
      threshold,
      actualValue,
      summary: `${condition === 'lte' ? '≤' : '≥'} 目标价 ${threshold}`,
      triggeredAt: new Date().toISOString(),
      note: existing?.note ?? '模拟触发测试通知',
      isTest: true,
    };

    this.data.events.unshift(event);
    if (this.data.events.length > MAX_EVENTS) {
      this.data.events = this.data.events.slice(0, MAX_EVENTS);
    }
    this.save();
    void webhookService.dispatchAlert(event);
    return event;
  }
}

export const alertService = new AlertService();
