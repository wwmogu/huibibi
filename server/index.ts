import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { BANK_LIST, getBankAdapter } from './banks/registry.ts';
import { aiService } from './services/aiService.ts';
import { alertService } from './services/alertService.ts';
import {
  RANGE_HOURS,
  computeStats,
  historyService,
} from './services/historyService.ts';
import { rateService } from './services/rateService.ts';
import { webhookService } from './services/webhookService.ts';
import type {
  AlertCondition,
  AlertRuleType,
  BankCode,
  ChannelType,
  ExtremeDirection,
  HistoryRange,
  RateField,
  VolatilityDirection,
} from './types.ts';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();

app.use(cors());
app.use(express.json({ limit: '8mb' }));

const VALID_RATE_FIELDS = new Set<RateField>([
  'spotBuy',
  'cashBuy',
  'spotSell',
  'cashSell',
  'middleRate',
]);

const VALID_CHANNEL_TYPES = new Set<ChannelType>([
  'feishu',
  'dingtalk',
  'wecom',
  'serverchan',
  'pushplus',
  'wxpusher',
  'bark',
  'ntfy',
  'telegram',
  'webhook',
]);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/banks', (_req, res) => {
  res.json({ banks: BANK_LIST });
});

app.get('/api/rates', async (req, res) => {
  const bankParam = String(req.query.bank ?? 'boc').toLowerCase() as BankCode;
  const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';

  const adapter = getBankAdapter(bankParam);
  if (!adapter) {
    res.status(400).json({
      error: `银行 "${bankParam}" 暂未接入，目前已支持中国银行 (boc)、建设银行 (ccb)、招商银行 (cmb)。`,
    });
    return;
  }

  try {
    const result = await rateService.getRates(bankParam, forceRefresh);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : '获取汇率失败';
    res.status(500).json({ error: message });
  }
});

app.get('/api/compare', async (req, res) => {
  const currency = String(req.query.currency ?? 'USD').trim().toUpperCase();
  const forceRefresh = req.query.refresh === 'true' || req.query.refresh === '1';

  try {
    const data = await rateService.compareCurrency(currency, forceRefresh);
    res.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : '比价查询失败';
    res.status(500).json({ error: message });
  }
});

app.get('/api/history', async (req, res) => {
  const bank = String(req.query.bank ?? 'boc').toLowerCase() as BankCode;
  const currency = String(req.query.currency ?? 'USD').trim().toUpperCase();
  const rangeParam = String(req.query.range ?? '7d') as HistoryRange;
  const range: HistoryRange =
    rangeParam in RANGE_HOURS ? rangeParam : '7d';

  const adapter = getBankAdapter(bank);
  if (!adapter) {
    res.status(400).json({ error: `不支持的银行: ${bank}` });
    return;
  }

  try {
    // Ensure at least current snapshot is recorded
    await rateService.getRates(bank, false);
    const points = historyService.getPoints(bank, currency, RANGE_HOURS[range]);
    const stats = computeStats(points, 'spotSell');
    const compare = await rateService.compareCurrency(currency, false);

    res.json({
      bank: adapter.info,
      currencyCode: currency,
      currencyName: compare.currencyName,
      range,
      points,
      stats,
      compareEntries: compare.entries,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '查询历史走势失败';
    res.status(500).json({ error: message });
  }
});

app.get('/api/alerts', (_req, res) => {
  res.json({
    rules: alertService.listRules(),
    events: alertService.listEvents(),
  });
});

app.post('/api/alerts', async (req, res) => {
  const body = req.body as {
    bankCode?: BankCode;
    currencyCode?: string;
    currencyName?: string;
    rateField?: RateField;
    ruleType?: AlertRuleType;
    condition?: AlertCondition;
    threshold?: number;
    windowHours?: number;
    extremeDirection?: ExtremeDirection;
    volatilityPercent?: number;
    volatilityDirection?: VolatilityDirection;
    cooldownMinutes?: number;
    note?: string;
  };

  const bankCode: BankCode = body.bankCode ?? 'boc';
  const currencyCode = String(body.currencyCode ?? '').trim().toUpperCase();
  const currencyName = String(body.currencyName ?? currencyCode).trim();
  const rateField = body.rateField ?? 'spotSell';
  const ruleType: AlertRuleType = body.ruleType ?? 'threshold';
  const condition = body.condition ?? 'lte';
  const threshold = Number(body.threshold ?? 0);

  if (!currencyCode) {
    res.status(400).json({ error: '请选择币种' });
    return;
  }
  if (!VALID_RATE_FIELDS.has(rateField)) {
    res.status(400).json({ error: '无效的汇率类型' });
    return;
  }
  if (ruleType === 'threshold') {
    if (condition !== 'lte' && condition !== 'gte') {
      res.status(400).json({ error: '无效的触发条件' });
      return;
    }
    if (!Number.isFinite(threshold) || threshold <= 0) {
      res.status(400).json({ error: '目标汇率必须为正数' });
      return;
    }
  } else if (ruleType === 'volatility') {
    const pct = Number(body.volatilityPercent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 50) {
      res.status(400).json({ error: '异动涨跌幅阈值应在 0~50% 之间' });
      return;
    }
  }

  const rule = alertService.createRule({
    bankCode,
    currencyCode,
    currencyName,
    rateField,
    ruleType,
    condition,
    threshold,
    windowHours: body.windowHours,
    extremeDirection: body.extremeDirection,
    volatilityPercent: body.volatilityPercent,
    volatilityDirection: body.volatilityDirection,
    cooldownMinutes: body.cooldownMinutes,
    note: body.note,
  });

  let triggeredEvents: ReturnType<typeof alertService.evaluateRates> = [];
  try {
    const { snapshot } = await rateService.getRates(bankCode, false);
    triggeredEvents = alertService.evaluateRates(bankCode, snapshot.rates);
  } catch {
    // ignore if rates aren't ready yet
  }

  res.status(201).json({ rule, triggeredEvents });
});

app.patch('/api/alerts/:id', (req, res) => {
  const updated = alertService.updateRule(req.params.id, req.body);
  if (!updated) {
    res.status(404).json({ error: '未找到该报警规则' });
    return;
  }
  res.json({ rule: updated });
});

app.delete('/api/alerts/events', (_req, res) => {
  alertService.clearEvents();
  res.json({ ok: true });
});

app.delete('/api/alerts/:id', (req, res) => {
  const deleted = alertService.deleteRule(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: '未找到该报警规则' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/alerts/test', (req, res) => {
  const ruleId = typeof req.body?.ruleId === 'string' ? req.body.ruleId : undefined;
  const event = alertService.triggerTestEvent(ruleId);
  res.json({ event });
});

// Notification webhook channels
app.get('/api/channels', (_req, res) => {
  res.json({ channels: webhookService.listChannels() });
});

app.post('/api/channels', (req, res) => {
  const body = req.body as {
    name?: string;
    type?: ChannelType;
    url?: string;
    telegramChatId?: string;
  };
  const name = String(body.name ?? '').trim();
  const type = body.type ?? 'webhook';
  const url = String(body.url ?? '').trim();

  if (!name) {
    res.status(400).json({ error: '请输入通道名称' });
    return;
  }
  if (!VALID_CHANNEL_TYPES.has(type)) {
    res.status(400).json({ error: '不支持的推送通道类型' });
    return;
  }
  if (!url) {
    const labelMap: Record<ChannelType, string> = {
      telegram: '请输入 Bot Token',
      serverchan: '请输入 SendKey 或完整推送 URL',
      pushplus: '请输入 PushPlus Token',
      wxpusher: '请输入 WxPusher appToken',
      ntfy: '请输入 ntfy Topic URL',
      bark: '请输入 Bark 推送 URL',
      feishu: '请输入飞书 Webhook URL',
      dingtalk: '请输入钉钉 Webhook URL',
      wecom: '请输入企业微信 Webhook URL',
      webhook: '请输入 Webhook URL',
    };
    res.status(400).json({ error: labelMap[type] ?? '请输入推送地址或凭证' });
    return;
  }
  if (type === 'telegram' && !String(body.telegramChatId ?? '').trim()) {
    res.status(400).json({ error: 'Telegram 通道需要填写 Chat ID' });
    return;
  }
  if (type === 'wxpusher' && !String(body.telegramChatId ?? '').trim()) {
    res.status(400).json({ error: 'WxPusher 通道需要填写接收人 UID' });
    return;
  }

  const channel = webhookService.createChannel({
    name,
    type,
    url,
    telegramChatId: body.telegramChatId,
  });
  res.status(201).json({ channel });
});

app.patch('/api/channels/:id', (req, res) => {
  const updated = webhookService.updateChannel(req.params.id, req.body);
  if (!updated) {
    res.status(404).json({ error: '未找到该推送通道' });
    return;
  }
  res.json({ channel: updated });
});

app.delete('/api/channels/:id', (req, res) => {
  const ok = webhookService.deleteChannel(req.params.id);
  if (!ok) {
    res.status(404).json({ error: '未找到该推送通道' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/channels/:id/test', async (req, res) => {
  const result = await webhookService.testChannel(req.params.id);
  if (!result.ok && !result.channel) {
    res.status(404).json({ error: result.error });
    return;
  }
  res.json(result);
});

// BYOK AI routes (OpenAI-compatible / Gemini / DeepSeek / Qwen / Ollama)
app.get('/api/ai/config', (_req, res) => {
  res.json({ config: aiService.getPublicConfig() });
});

app.put('/api/ai/config', (req, res) => {
  const config = aiService.updateConfig(req.body ?? {});
  res.json({ config });
});

app.post('/api/ai/test', async (_req, res) => {
  const result = await aiService.testConnection();
  res.json(result);
});

app.post('/api/ai/parse-alert', async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (!text) {
    res.status(400).json({ error: '请输入一句报警描述，例如：中行美元跌破6.65提醒我' });
    return;
  }
  try {
    const draft = await aiService.parseNaturalLanguageAlert(text);
    res.json({ draft });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '解析失败',
    });
  }
});

app.post('/api/ai/parse-receipt', async (req, res) => {
  const imageDataUrl = String(req.body?.imageDataUrl ?? '').trim();
  if (!imageDataUrl.startsWith('data:image/')) {
    res.status(400).json({ error: '请上传有效的图片文件' });
    return;
  }
  try {
    const draft = await aiService.parseReceiptImage(imageDataUrl);
    res.json({ draft });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '截图识别失败',
    });
  }
});

// Serve built frontend in production mode
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[huibibi] API server running at http://localhost:${PORT}`);
  rateService.startBackgroundPolling(60_000);
});
