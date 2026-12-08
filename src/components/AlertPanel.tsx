import { useState } from 'react';
import {
  Activity,
  Bell,
  BellRing,
  CheckCircle2,
  FlaskConical,
  History,
  Plus,
  Send,
  Trash2,
  TrendingDown,
  TrendingUp,
  Webhook,
  XCircle,
} from 'lucide-react';
import type {
  AlertEvent,
  AlertRule,
  BankInfo,
  ChannelType,
  DisplayUnit,
  ExchangeRate,
  NotificationChannel,
} from '../types';
import { CHANNEL_TYPE_LABELS, RATE_FIELD_LABELS } from '../types';
import { formatDateTime, formatRate, getCurrencyFlag } from '../utils/format';

interface AlertPanelProps {
  banks: BankInfo[];
  rules: AlertRule[];
  events: AlertEvent[];
  channels: NotificationChannel[];
  rates: ExchangeRate[];
  unit: DisplayUnit;
  onOpenCreate: () => void;
  onToggleRule: (id: string, enabled: boolean) => void;
  onDeleteRule: (id: string) => void;
  onTriggerTest: () => void;
  onClearEvents: () => void;
  onCreateChannel: (payload: {
    name: string;
    type: ChannelType;
    url: string;
    telegramChatId?: string;
  }) => Promise<void>;
  onToggleChannel: (id: string, enabled: boolean) => Promise<void>;
  onDeleteChannel: (id: string) => Promise<void>;
  onTestChannel: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

const CHANNEL_TYPES: ChannelType[] = [
  'serverchan',
  'pushplus',
  'wxpusher',
  'wecom',
  'feishu',
  'dingtalk',
  'bark',
  'ntfy',
  'telegram',
  'webhook',
];

const CHANNEL_URL_PLACEHOLDERS: Record<ChannelType, string> = {
  serverchan: '填写 SendKey（如 SCT123456...）或完整 URL',
  pushplus: '填写 PushPlus Token',
  wxpusher: '填写 WxPusher appToken（AT_...）',
  wecom: '企业微信群机器人 Webhook URL',
  feishu: '飞书自定义机器人 Webhook URL',
  dingtalk: '钉钉自定义机器人 Webhook URL',
  bark: 'Bark 推送地址（https://api.day.app/你的Key/）',
  ntfy: 'ntfy Topic 地址（https://ntfy.sh/你的主题）',
  telegram: 'Telegram Bot Token（如 123456:ABC...）',
  webhook: '通用 Webhook URL（https://...）',
};

export function AlertPanel({
  banks,
  rules,
  events,
  channels,
  rates,
  unit,
  onOpenCreate,
  onToggleRule,
  onDeleteRule,
  onTriggerTest,
  onClearEvents,
  onCreateChannel,
  onToggleChannel,
  onDeleteChannel,
  onTestChannel,
}: AlertPanelProps) {
  const [tab, setTab] = useState<'rules' | 'history' | 'channels'>('rules');
  const [addingChannel, setAddingChannel] = useState(false);
  const [chType, setChType] = useState<ChannelType>('feishu');
  const [chName, setChName] = useState('');
  const [chUrl, setChUrl] = useState('');
  const [chChatId, setChChatId] = useState('');
  const [chError, setChError] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const rateMap = new Map(rates.map((r) => [r.currencyCode, r]));
  const bankMap = new Map(banks.map((b) => [b.code, b.shortName]));

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setChError(null);
    try {
      await onCreateChannel({
        name: chName || CHANNEL_TYPE_LABELS[chType],
        type: chType,
        url: chUrl,
        telegramChatId:
          chType === 'telegram' || chType === 'wxpusher' ? chChatId : undefined,
      });
      setChName('');
      setChUrl('');
      setChChatId('');
      setAddingChannel(false);
    } catch (err) {
      setChError(err instanceof Error ? err.message : '保存通道失败');
    }
  };

  const renderRuleCondition = (rule: AlertRule) => {
    const ruleType = rule.ruleType ?? 'threshold';
    if (ruleType === 'extreme') {
      const win =
        (rule.windowHours ?? 24) >= 720
          ? '30天'
          : (rule.windowHours ?? 24) >= 168
            ? '7天'
            : '24小时';
      const isLow = (rule.extremeDirection ?? 'low') === 'low';
      return (
        <span className={`cond-badge ${isLow ? 'lte' : 'gte'}`}>
          {isLow ? <TrendingDown size={13} /> : <TrendingUp size={13} />}
          近{win}
          {isLow ? '新低' : '新高'}
        </span>
      );
    }
    if (ruleType === 'volatility') {
      return (
        <span className="cond-badge vol">
          <Activity size={13} />
          异动 ≥ {rule.volatilityPercent ?? 0.3}%
        </span>
      );
    }
    return (
      <span className={`cond-badge ${rule.condition} tabular`}>
        {rule.condition === 'lte' ? (
          <>
            <TrendingDown size={13} />
            ≤ {formatRate(rule.threshold, unit)}
          </>
        ) : (
          <>
            <TrendingUp size={13} />
            ≥ {formatRate(rule.threshold, unit)}
          </>
        )}
      </span>
    );
  };

  return (
    <section className="card" aria-label="汇率报警中心">
      <div className="card-header">
        <h2 className="card-title">
          <BellRing size={16} color="#a71e32" />
          汇率报警中心
        </h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onTriggerTest}
            title="立即发送一条模拟报警，测试弹窗、声音、桌面通知及已启用的 Webhook"
          >
            <FlaskConical size={13} />
            测试
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onOpenCreate}
          >
            <Plus size={13} />
            新建
          </button>
        </div>
      </div>

      <div className="panel-tabs">
        <button
          type="button"
          className={`panel-tab ${tab === 'rules' ? 'active' : ''}`}
          onClick={() => setTab('rules')}
        >
          <Bell size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          规则 ({rules.length})
        </button>
        <button
          type="button"
          className={`panel-tab ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          <History size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          记录 ({events.length})
        </button>
        <button
          type="button"
          className={`panel-tab ${tab === 'channels' ? 'active' : ''}`}
          onClick={() => setTab('channels')}
        >
          <Webhook size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
          推送 ({channels.filter((c) => c.enabled).length})
        </button>
      </div>

      <div className="panel-body">
        {tab === 'rules' &&
          (rules.length === 0 ? (
            <div className="empty-state">
              <Bell size={28} color="#cbd5e1" />
              <p>
                暂无汇率报警规则。
                <br />
                支持 <strong>固定目标价</strong>、<strong>24h/7d/30d 智能极值</strong> 与{' '}
                <strong>异动波动</strong> 监控。
              </p>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onOpenCreate}
              >
                <Plus size={14} />
                创建第一条报警
              </button>
            </div>
          ) : (
            <div className="rule-list">
              {rules.map((rule) => {
                const liveRate =
                  rateMap.get(rule.currencyCode)?.[rule.rateField] ??
                  rule.lastEvaluatedValue ??
                  null;

                return (
                  <div
                    key={rule.id}
                    className={`rule-item ${rule.enabled ? '' : 'disabled'}`}
                  >
                    <div className="rule-top">
                      <div className="rule-title">
                        <span>{getCurrencyFlag(rule.currencyCode)}</span>
                        <span className="bank-mini-tag">
                          {bankMap.get(rule.bankCode) ?? rule.bankCode}
                        </span>
                        <span>{rule.currencyName}</span>
                        <span style={{ fontSize: 11, fontWeight: 500, color: '#64748b' }}>
                          · {RATE_FIELD_LABELS[rule.rateField]}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <label className="switch" title={rule.enabled ? '暂停' : '启用'}>
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) => onToggleRule(rule.id, e.target.checked)}
                          />
                          <span className="slider" />
                        </label>
                        <button
                          type="button"
                          className="icon-btn-subtle"
                          onClick={() => onDeleteRule(rule.id)}
                          title="删除规则"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="rule-condition">
                      {renderRuleCondition(rule)}
                      <span className="tabular" style={{ fontSize: 12, color: '#475569' }}>
                        当前 {formatRate(liveRate, unit)}
                      </span>
                    </div>

                    <div className="rule-meta">
                      <span>{rule.note ?? `冷却 ${rule.cooldownMinutes} 分钟`}</span>
                      <span>
                        {rule.lastTriggeredAt
                          ? `上次 ${formatDateTime(rule.lastTriggeredAt)}`
                          : `每${unit}外币`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'history' &&
          (events.length === 0 ? (
            <div className="empty-state">
              <History size={28} color="#cbd5e1" />
              <p>暂无触发记录。可点击右上角“测试”预览通知效果。</p>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button type="button" className="btn btn-sm" onClick={onClearEvents}>
                  清空记录
                </button>
              </div>
              <div className="rule-list">
                {events.map((ev) => (
                  <div key={ev.id} className="rule-item">
                    <div className="rule-top">
                      <div className="rule-title">
                        <span>{getCurrencyFlag(ev.currencyCode)}</span>
                        <span>
                          {ev.isTest ? '[测试] ' : ''}
                          {ev.currencyName} ({ev.currencyCode})
                        </span>
                      </div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>
                        {formatDateTime(ev.triggeredAt)}
                      </span>
                    </div>
                    <div className="rule-condition">
                      <span style={{ fontSize: 12, color: '#475569' }}>
                        {ev.bankName} · {RATE_FIELD_LABELS[ev.rateField]}
                      </span>
                      <span className="tabular" style={{ fontWeight: 700, color: '#a71e32' }}>
                        {formatRate(ev.actualValue, unit)}
                      </span>
                    </div>
                    <div className="rule-meta">
                      <span>
                        {ev.summary ??
                          `目标 ${ev.condition === 'lte' ? '≤' : '≥'} ${formatRate(ev.threshold, unit)}`}
                      </span>
                      {ev.note && <span>{ev.note}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ))}

        {tab === 'channels' && (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
                fontSize: 12,
                color: '#64748b',
              }}
            >
              <span>零成本自托管 Webhook，永不过期</span>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => setAddingChannel((v) => !v)}
              >
                <Plus size={13} />
                {addingChannel ? '收起' : '添加通道'}
              </button>
            </div>

            {addingChannel && (
              <form
                onSubmit={(e) => void handleSaveChannel(e)}
                className="rule-item"
                style={{ marginBottom: 10, background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div className="form-row">
                  <select
                    className="select"
                    value={chType}
                    onChange={(e) => setChType(e.target.value as ChannelType)}
                  >
                    {CHANNEL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {CHANNEL_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="input"
                    placeholder="通道名称（如 飞书）"
                    value={chName}
                    onChange={(e) => setChName(e.target.value)}
                  />
                </div>
                <input
                  type="text"
                  className="input"
                  placeholder={CHANNEL_URL_PLACEHOLDERS[chType]}
                  value={chUrl}
                  onChange={(e) => setChUrl(e.target.value)}
                  required
                />
                {(chType === 'telegram' || chType === 'wxpusher') && (
                  <input
                    type="text"
                    className="input"
                    placeholder={
                      chType === 'telegram'
                        ? 'Telegram Chat ID'
                        : 'WxPusher 接收人 UID（UID_...）'
                    }
                    value={chChatId}
                    onChange={(e) => setChChatId(e.target.value)}
                    required
                  />
                )}
                {chError && (
                  <div style={{ color: '#dc2626', fontSize: 12 }}>{chError}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setAddingChannel(false)}
                  >
                    取消
                  </button>
                  <button type="submit" className="btn btn-sm btn-primary">
                    保存通道
                  </button>
                </div>
              </form>
            )}

            {channels.length === 0 ? (
              <div className="empty-state" style={{ padding: '20px 10px' }}>
                <Webhook size={26} color="#cbd5e1" />
                <p>
                  支持 <strong>Server酱 / PushPlus / WxPusher / 企业微信 / 飞书 / 钉钉 / Bark / ntfy / Telegram / 通用 Webhook</strong>。
                  触发汇率报警时将自动推送至已启用的通道。
                </p>
              </div>
            ) : (
              <div className="rule-list">
                {channels.map((ch) => (
                  <div
                    key={ch.id}
                    className={`rule-item ${ch.enabled ? '' : 'disabled'}`}
                  >
                    <div className="rule-top">
                      <div className="rule-title">
                        <span className="bank-mini-tag">
                          {CHANNEL_TYPE_LABELS[ch.type]}
                        </span>
                        <span>{ch.name}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <label className="switch">
                          <input
                            type="checkbox"
                            checked={ch.enabled}
                            onChange={(e) => void onToggleChannel(ch.id, e.target.checked)}
                          />
                          <span className="slider" />
                        </label>
                        <button
                          type="button"
                          className="icon-btn-subtle"
                          title="发送测试消息"
                          disabled={testingId === ch.id}
                          onClick={async () => {
                            setTestingId(ch.id);
                            try {
                              await onTestChannel(ch.id);
                            } finally {
                              setTestingId(null);
                            }
                          }}
                        >
                          <Send size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn-subtle"
                          title="删除通道"
                          onClick={() => void onDeleteChannel(ch.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="rule-meta">
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: 180,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ch.url}
                      </span>
                      {ch.lastTestAt && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            color: ch.lastTestOk ? '#059669' : '#dc2626',
                          }}
                          title={ch.lastError}
                        >
                          {ch.lastTestOk ? (
                            <>
                              <CheckCircle2 size={12} /> 连通
                            </>
                          ) : (
                            <>
                              <XCircle size={12} /> 失败
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
