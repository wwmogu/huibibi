import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Construction, ExternalLink } from 'lucide-react';
import { api } from './api/client';
import { AiSettingsModal } from './components/AiSettingsModal';
import { AlertModal } from './components/AlertModal';
import { AlertPanel } from './components/AlertPanel';
import { AlertToast } from './components/AlertToast';
import { CompareView } from './components/CompareView';
import { ConverterCard } from './components/ConverterCard';
import { CurrencyDetailDrawer } from './components/CurrencyDetailDrawer';
import { Header } from './components/Header';
import { HighlightsBar } from './components/HighlightsBar';
import { LedgerView } from './components/LedgerView';
import { ParallelConverterView } from './components/ParallelConverterView';
import { RateTable } from './components/RateTable';
import type {
  AlertCondition,
  AlertEvent,
  AlertRule,
  AlertRuleType,
  BankCode,
  BankInfo,
  BankRatesSnapshot,
  ChannelType,
  DisplayUnit,
  ExchangeRate,
  ExtremeDirection,
  MainTab,
  NotificationChannel,
  PublicAiConfig,
  RateField,
  VolatilityDirection,
} from './types';
import {
  getNotificationPermission,
  playAlertChime,
  requestNotificationPermission,
  sendDesktopNotification,
} from './utils/notification';

const FAVORITES_STORAGE_KEY = 'huibibi:favorites';
const DEFAULT_FAVORITES = ['USD', 'EUR', 'HKD', 'JPY', 'GBP'];

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_FAVORITES;
  } catch {
    return DEFAULT_FAVORITES;
  }
}

export default function App() {
  const [banks, setBanks] = useState<BankInfo[]>([]);
  const [activeTab, setActiveTab] = useState<MainTab>('boc');
  const [snapshot, setSnapshot] = useState<BankRatesSnapshot | null>(null);
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [channels, setChannels] = useState<NotificationChannel[]>([]);
  const [toasts, setToasts] = useState<AlertEvent[]>([]);
  const [unit, setUnit] = useState<DisplayUnit>(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalBankCode, setModalBankCode] = useState<BankCode>('boc');
  const [modalCurrency, setModalCurrency] = useState<string | undefined>(undefined);
  const [aiConfig, setAiConfig] = useState<PublicAiConfig | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  const [drawerTarget, setDrawerTarget] = useState<{
    bankCode: BankCode;
    currencyCode: string;
  } | null>(null);

  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getNotificationPermission);

  const seenEventIdsRef = useRef<Set<string>>(new Set());

  const fireNotifications = useCallback(
    (newEvents: AlertEvent[]) => {
      const fresh = newEvents.filter((ev) => !seenEventIdsRef.current.has(ev.id));
      if (fresh.length === 0) return;

      for (const ev of fresh) {
        seenEventIdsRef.current.add(ev.id);
        sendDesktopNotification(ev, unit);
      }
      playAlertChime();

      setToasts((prev) => [...fresh, ...prev].slice(0, 4));
      for (const ev of fresh) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== ev.id));
        }, 8000);
      }
    },
    [unit]
  );

  const fetchAllAlerts = useCallback(async () => {
    try {
      const data = await api.getAlerts();
      setRules(data.rules);
      setEvents(data.events);
      if (seenEventIdsRef.current.size === 0) {
        data.events.forEach((ev) => seenEventIdsRef.current.add(ev.id));
      }
    } catch {
      // keep existing
    }
  }, []);

  const fetchChannels = useCallback(async () => {
    try {
      const data = await api.getChannels();
      setChannels(data.channels);
    } catch {
      // keep existing
    }
  }, []);

  const fetchRates = useCallback(
    async (bankCode: BankCode, force = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getRates(bankCode, force);
        setSnapshot(res.snapshot);
        if (res.triggeredEvents.length > 0) {
          fireNotifications(res.triggeredEvents);
          await fetchAllAlerts();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '获取汇率失败');
      } finally {
        setLoading(false);
      }
    },
    [fireNotifications, fetchAllAlerts]
  );

  useEffect(() => {
    void api.getBanks().then((res) => setBanks(res.banks));
    void api.getAiConfig().then((res) => setAiConfig(res.config)).catch(() => {});
    void fetchAllAlerts();
    void fetchChannels();
  }, [fetchAllAlerts, fetchChannels]);

  const isToolTab =
    activeTab === 'compare' ||
    activeTab === 'converter' ||
    activeTab === 'ledger';
  const selectedBank: BankCode = isToolTab ? 'boc' : activeTab;
  const currentBankInfo = banks.find((b) => b.code === selectedBank);
  const isBankActive = !currentBankInfo || currentBankInfo.status === 'active';

  useEffect(() => {
    if (isToolTab) {
      void fetchRates('boc', false);
      return;
    }
    if (!isBankActive) return;
    void fetchRates(selectedBank, false);
    const timer = setInterval(() => {
      void fetchRates(selectedBank, true);
    }, 60_000);
    return () => clearInterval(timer);
  }, [activeTab, isToolTab, selectedBank, isBankActive, fetchRates]);

  const handleToggleFavorite = (code: string) => {
    setFavorites((prev) => {
      const next = prev.includes(code)
        ? prev.filter((c) => c !== code)
        : [code, ...prev];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleRequestNotification = async () => {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
  };

  const openAlertModal = (bankCode: BankCode, currencyCode?: string) => {
    setModalBankCode(bankCode);
    setModalCurrency(currencyCode);
    setModalOpen(true);
  };

  const handleQuickAlert = (rate: ExchangeRate) => {
    openAlertModal(isBankActive ? selectedBank : 'boc', rate.currencyCode);
  };

  const handleCreateAlert = async (payload: {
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
    cooldownMinutes: number;
    note?: string;
  }) => {
    const res = await api.createAlert(payload);
    if (res.triggeredEvents.length > 0) {
      fireNotifications(res.triggeredEvents);
    }
    await fetchAllAlerts();
  };

  const handleToggleRule = async (id: string, enabled: boolean) => {
    await api.updateAlert(id, { enabled });
    await fetchAllAlerts();
  };

  const handleDeleteRule = async (id: string) => {
    await api.deleteAlert(id);
    await fetchAllAlerts();
  };

  const handleTriggerTest = async () => {
    const { event } = await api.triggerTestAlert();
    fireNotifications([event]);
    await fetchAllAlerts();
  };

  const handleClearEvents = async () => {
    await api.clearAlertEvents();
    await fetchAllAlerts();
  };

  const handleCreateChannel = async (payload: {
    name: string;
    type: ChannelType;
    url: string;
    telegramChatId?: string;
  }) => {
    await api.createChannel(payload);
    await fetchChannels();
  };

  const handleToggleChannel = async (id: string, enabled: boolean) => {
    await api.updateChannel(id, { enabled });
    await fetchChannels();
  };

  const handleDeleteChannel = async (id: string) => {
    await api.deleteChannel(id);
    await fetchChannels();
  };

  const handleTestChannel = async (id: string) => {
    const res = await api.testChannel(id);
    await fetchChannels();
    return { ok: res.ok, error: res.error };
  };

  return (
    <div>
      <Header
        banks={banks}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        snapshot={isBankActive ? snapshot : null}
        unit={unit}
        onChangeUnit={setUnit}
        loading={loading}
        onRefresh={() => void fetchRates(selectedBank, true)}
        onOpenCreateAlert={() => openAlertModal(isBankActive ? selectedBank : 'boc')}
        aiEnabled={Boolean(aiConfig?.enabled)}
        onOpenAiSettings={() => setAiModalOpen(true)}
        notificationPermission={notifPermission}
        onRequestNotification={() => void handleRequestNotification()}
      />

      <main className="container">
        {activeTab === 'compare' ||
        activeTab === 'converter' ||
        activeTab === 'ledger' ? (
          <div className="workspace-grid">
            {activeTab === 'compare' && (
              <CompareView
                unit={unit}
                onOpenDetail={(bankCode, currencyCode) =>
                  setDrawerTarget({ bankCode, currencyCode })
                }
                onQuickAlert={(bankCode, currencyCode) =>
                  openAlertModal(bankCode, currencyCode)
                }
              />
            )}

            {activeTab === 'converter' && (
              <ParallelConverterView unit={unit} />
            )}

            {activeTab === 'ledger' && (
              <LedgerView
                rates={snapshot?.rates ?? []}
                unit={unit}
                onOpenAiSettings={() => setAiModalOpen(true)}
              />
            )}

            <aside className="sidebar-stack">
              <AlertPanel
                banks={banks}
                rules={rules}
                events={events}
                channels={channels}
                rates={snapshot?.rates ?? []}
                unit={unit}
                onOpenCreate={() => openAlertModal('boc')}
                onToggleRule={(id, enabled) => void handleToggleRule(id, enabled)}
                onDeleteRule={(id) => void handleDeleteRule(id)}
                onTriggerTest={() => void handleTriggerTest()}
                onClearEvents={() => void handleClearEvents()}
                onCreateChannel={handleCreateChannel}
                onToggleChannel={handleToggleChannel}
                onDeleteChannel={handleDeleteChannel}
                onTestChannel={handleTestChannel}
              />

              {activeTab !== 'converter' && snapshot && (
                <ConverterCard rates={snapshot.rates} />
              )}
            </aside>
          </div>
        ) : !isBankActive && currentBankInfo ? (
          <div className="planned-card">
            <Construction size={40} color={currentBankInfo.color} />
            <h2>
              {currentBankInfo.name}（{currentBankInfo.englishName}）计划支持
            </h2>
            <p>
              {currentBankInfo.description}
              <br />
              本项目采用统一的 <code>BankAdapter</code> 适配器架构，目前已原生直连{' '}
              <strong>中国银行、建设银行、招商银行</strong>，只需在{' '}
              <code>server/banks/</code> 下新增解析文件即可接入更多银行。
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setActiveTab('compare')}
              >
                前往多行比价
              </button>
              <a
                href={currentBankInfo.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="btn"
                style={{ textDecoration: 'none' }}
              >
                查看官网牌价页
                <ExternalLink size={14} />
              </a>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="banner warning">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} />
                  {error}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void fetchRates(selectedBank, true)}
                >
                  重试
                </button>
              </div>
            )}

            {snapshot?.warning && (
              <div className="banner warning">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} />
                  {snapshot.warning}
                </span>
              </div>
            )}

            {snapshot && (
              <>
                <HighlightsBar
                  rates={snapshot.rates}
                  unit={unit}
                  onQuickAlert={handleQuickAlert}
                  onSelectCurrency={(rate) =>
                    setDrawerTarget({
                      bankCode: selectedBank,
                      currencyCode: rate.currencyCode,
                    })
                  }
                />

                <div className="workspace-grid">
                  <RateTable
                    bank={snapshot.bank}
                    rates={snapshot.rates}
                    unit={unit}
                    rules={rules}
                    favorites={favorites}
                    onToggleFavorite={handleToggleFavorite}
                    onQuickAlert={handleQuickAlert}
                    onSelectCurrency={(rate) =>
                      setDrawerTarget({
                        bankCode: selectedBank,
                        currencyCode: rate.currencyCode,
                      })
                    }
                  />

                  <aside className="sidebar-stack">
                    <AlertPanel
                      banks={banks}
                      rules={rules}
                      events={events}
                      channels={channels}
                      rates={snapshot.rates}
                      unit={unit}
                      onOpenCreate={() => openAlertModal(selectedBank)}
                      onToggleRule={(id, enabled) => void handleToggleRule(id, enabled)}
                      onDeleteRule={(id) => void handleDeleteRule(id)}
                      onTriggerTest={() => void handleTriggerTest()}
                      onClearEvents={() => void handleClearEvents()}
                      onCreateChannel={handleCreateChannel}
                      onToggleChannel={handleToggleChannel}
                      onDeleteChannel={handleDeleteChannel}
                      onTestChannel={handleTestChannel}
                    />

                    <ConverterCard rates={snapshot.rates} />
                  </aside>
                </div>
              </>
            )}
          </>
        )}
      </main>

      <AlertModal
        open={modalOpen}
        banks={banks}
        initialBankCode={modalBankCode}
        rates={snapshot?.rates ?? []}
        unit={unit}
        initialCurrencyCode={modalCurrency}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreateAlert}
      />

      <CurrencyDetailDrawer
        open={Boolean(drawerTarget)}
        bankCode={drawerTarget?.bankCode ?? 'boc'}
        currencyCode={drawerTarget?.currencyCode ?? 'USD'}
        unit={unit}
        onClose={() => setDrawerTarget(null)}
        onCreateAlert={(bankCode, currencyCode) => {
          setDrawerTarget(null);
          openAlertModal(bankCode, currencyCode);
        }}
      />

      <AlertToast
        toasts={toasts}
        unit={unit}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <AiSettingsModal
        open={aiModalOpen}
        config={aiConfig}
        onClose={() => setAiModalOpen(false)}
        onSaved={(next) => setAiConfig(next)}
      />
    </div>
  );
}
