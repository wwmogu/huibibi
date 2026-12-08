import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AlertEvent, ChannelType, NotificationChannel } from '../types.ts';
import { RATE_FIELD_LABELS } from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CHANNELS_PATH = path.join(DATA_DIR, 'channels.json');

export function formatAlertMessage(event: AlertEvent): { title: string; text: string } {
  const prefix = event.isTest ? '[测试] ' : '';
  const fieldLabel = RATE_FIELD_LABELS[event.rateField];
  const title = `${prefix}汇比比报警 · ${event.bankName} ${event.currencyName}(${event.currencyCode})`;
  const lines = [
    title,
    `牌价类型：${fieldLabel}`,
    `当前牌价：${event.actualValue}（每100外币）`,
    `触发原因：${event.summary}`,
    `触发时间：${new Date(event.triggeredAt).toLocaleString('zh-CN', { hour12: false })}`,
  ];
  if (event.note) {
    lines.push(`备注：${event.note}`);
  }
  return { title, text: lines.join('\n') };
}

function assertSafeOutboundUrl(rawUrl: string): void {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅允许 http:// 或 https:// 推送地址');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog'
  ) {
    throw new Error('禁止向云主机元数据地址发送请求');
  }
}

async function sendToChannel(
  channel: NotificationChannel,
  event: AlertEvent
): Promise<{ ok: boolean; error?: string }> {
  const { title, text } = formatAlertMessage(event);
  let targetUrl = channel.url.trim();
  let body: string;
  let headers: Record<string, string> = { 'Content-Type': 'application/json' };

  switch (channel.type) {
    case 'feishu':
      body = JSON.stringify({ msg_type: 'text', content: { text } });
      break;
    case 'dingtalk':
    case 'wecom':
      body = JSON.stringify({ msgtype: 'text', text: { content: text } });
      break;
    case 'serverchan': {
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = `https://sctapi.ftqq.com/${targetUrl}.send`;
      }
      body = JSON.stringify({ title, desp: text });
      break;
    }
    case 'pushplus': {
      const token = targetUrl;
      targetUrl = 'https://www.pushplus.plus/send';
      body = JSON.stringify({ token, title, content: text, template: 'txt' });
      break;
    }
    case 'wxpusher': {
      const appToken = targetUrl;
      const uid = channel.telegramChatId?.trim() ?? '';
      targetUrl = 'https://wxpusher.zjiecode.com/api/send/message';
      body = JSON.stringify({
        appToken,
        content: text,
        summary: title,
        contentType: 1,
        uids: uid ? [uid] : [],
      });
      break;
    }
    case 'telegram': {
      const token = targetUrl.replace(/^https?:\/\/api\.telegram\.org\/bot/, '');
      targetUrl = `https://api.telegram.org/bot${token}/sendMessage`;
      body = JSON.stringify({
        chat_id: channel.telegramChatId?.trim(),
        text,
      });
      break;
    }
    case 'bark':
      body = JSON.stringify({
        title,
        body: text,
        group: '汇比比汇率报警',
      });
      break;
    case 'ntfy':
      headers = { 'Content-Type': 'text/plain; charset=utf-8' };
      body = text;
      break;
    case 'webhook':
    default:
      body = JSON.stringify({
        title,
        text,
        event,
      });
      break;
  }

  try {
    assertSafeOutboundUrl(targetUrl);
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        error: `HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

class WebhookService {
  private channels: NotificationChannel[] = [];

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(CHANNELS_PATH)) {
        const raw = fs.readFileSync(CHANNELS_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.channels = parsed;
        }
      }
    } catch {
      this.channels = [];
    }
  }

  private save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(CHANNELS_PATH, JSON.stringify(this.channels, null, 2), 'utf-8');
    } catch (err) {
      console.error('[WebhookService] Failed to save channels:', err);
    }
  }

  listChannels(): NotificationChannel[] {
    return [...this.channels];
  }

  createChannel(input: {
    name: string;
    type: ChannelType;
    url: string;
    telegramChatId?: string;
  }): NotificationChannel {
    const channel: NotificationChannel = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      type: input.type,
      enabled: true,
      url: input.url.trim(),
      telegramChatId: input.telegramChatId?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    this.channels.unshift(channel);
    this.save();
    return channel;
  }

  updateChannel(
    id: string,
    patch: Partial<Pick<NotificationChannel, 'name' | 'enabled' | 'url' | 'telegramChatId'>>
  ): NotificationChannel | null {
    const ch = this.channels.find((c) => c.id === id);
    if (!ch) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) ch.name = patch.name.trim();
    if (typeof patch.enabled === 'boolean') ch.enabled = patch.enabled;
    if (typeof patch.url === 'string' && patch.url.trim()) ch.url = patch.url.trim();
    if (patch.telegramChatId !== undefined) {
      ch.telegramChatId = patch.telegramChatId.trim() || undefined;
    }
    this.save();
    return { ...ch };
  }

  deleteChannel(id: string): boolean {
    const prev = this.channels.length;
    this.channels = this.channels.filter((c) => c.id !== id);
    if (this.channels.length !== prev) {
      this.save();
      return true;
    }
    return false;
  }

  async testChannel(id: string): Promise<{ ok: boolean; error?: string; channel?: NotificationChannel }> {
    const ch = this.channels.find((c) => c.id === id);
    if (!ch) {
      return { ok: false, error: '未找到该推送通道' };
    }

    const testEvent: AlertEvent = {
      id: crypto.randomUUID(),
      ruleId: 'channel-test',
      bankCode: 'boc',
      bankName: '中国银行',
      currencyCode: 'USD',
      currencyName: '美元',
      rateField: 'spotSell',
      ruleType: 'threshold',
      condition: 'lte',
      threshold: 720,
      actualValue: 719.85,
      summary: '通道连通性测试消息',
      triggeredAt: new Date().toISOString(),
      note: `推送通道：${ch.name}`,
      isTest: true,
    };

    const result = await sendToChannel(ch, testEvent);
    ch.lastTestAt = new Date().toISOString();
    ch.lastTestOk = result.ok;
    ch.lastError = result.error;
    this.save();

    return { ok: result.ok, error: result.error, channel: { ...ch } };
  }

  async dispatchAlert(event: AlertEvent): Promise<void> {
    const enabled = this.channels.filter((c) => c.enabled);
    if (enabled.length === 0) return;

    await Promise.allSettled(
      enabled.map(async (ch) => {
        const res = await sendToChannel(ch, event);
        if (!res.ok) {
          ch.lastError = res.error;
          this.save();
        }
      })
    );
  }
}

export const webhookService = new WebhookService();
