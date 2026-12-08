import {
  Award,
  Bell,
  BellRing,
  Calculator,
  Landmark,
  Plus,
  RefreshCw,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { BankInfo, BankRatesSnapshot, DisplayUnit, MainTab } from '../types';
import { formatClockTime } from '../utils/format';

interface HeaderProps {
  banks: BankInfo[];
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  snapshot: BankRatesSnapshot | null;
  unit: DisplayUnit;
  onChangeUnit: (unit: DisplayUnit) => void;
  loading: boolean;
  onRefresh: () => void;
  onOpenCreateAlert: () => void;
  aiEnabled: boolean;
  onOpenAiSettings: () => void;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotification: () => void;
}

export function Header({
  banks,
  activeTab,
  onSelectTab,
  snapshot,
  unit,
  onChangeUnit,
  loading,
  onRefresh,
  onOpenCreateAlert,
  aiEnabled,
  onOpenAiSettings,
  notificationPermission,
  onRequestNotification,
}: HeaderProps) {
  return (
    <header className="header">
      <div className="header-inner">
        <div className="header-top">
          <div className="brand">
            <div className="brand-logo" aria-hidden="true">
              <Landmark size={20} />
            </div>
            <div>
              <h1 className="brand-title">
                汇比比
                {snapshot &&
                  activeTab !== 'compare' &&
                  activeTab !== 'converter' &&
                  activeTab !== 'ledger' && (
                    <span
                      className={`status-pill ${
                        snapshot.source === 'live' ? 'live' : 'fallback'
                      }`}
                    >
                      <span className="status-dot" />
                      {snapshot.source === 'live'
                        ? `实时同步 · ${formatClockTime(snapshot.fetchedAt)}`
                        : `演示数据 · ${formatClockTime(snapshot.fetchedAt)}`}
                    </span>
                  )}
              </h1>
              <p className="brand-subtitle">
                中国各大银行外汇牌价实时比价、并行换算、本地账本与全通道报警
              </p>
            </div>
          </div>

          <div className="header-actions">
            <div className="segmented" role="group" aria-label="计价单位切换">
              <button
                type="button"
                className={unit === 100 ? 'active' : ''}
                onClick={() => onChangeUnit(100)}
              >
                每100外币
              </button>
              <button
                type="button"
                className={unit === 1 ? 'active' : ''}
                onClick={() => onChangeUnit(1)}
              >
                每1外币
              </button>
            </div>

            {notificationPermission !== 'unsupported' && (
              <button
                type="button"
                className={`btn ${notificationPermission === 'granted' ? '' : 'btn-soft'}`}
                onClick={onRequestNotification}
                title="开启浏览器桌面通知，触发汇率报警时第一时间弹窗提醒"
              >
                {notificationPermission === 'granted' ? (
                  <>
                    <BellRing size={15} />
                    桌面通知已开启
                  </>
                ) : (
                  <>
                    <Bell size={15} />
                    开启桌面通知
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              className="btn"
              onClick={onOpenAiSettings}
              title="配置你自己的 AI 模型接口（BYOK：OpenAI / Gemini / DeepSeek / Ollama）"
            >
              <Sparkles size={15} color={aiEnabled ? '#059669' : '#a71e32'} />
              {aiEnabled ? 'AI 已启用' : 'AI 设置'}
            </button>

            <button
              type="button"
              className="btn"
              onClick={onRefresh}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
              {loading ? '刷新中…' : '立即刷新'}
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={onOpenCreateAlert}
            >
              <Plus size={15} />
              新建报警
            </button>
          </div>
        </div>

        <nav className="bank-tabs" aria-label="银行与比价切换">
          <button
            type="button"
            className={`bank-tab ${activeTab === 'compare' ? 'active' : ''}`}
            onClick={() => onSelectTab('compare')}
          >
            <Award size={14} />
            <span>多行比价</span>
            <span className="bank-badge" style={{ background: '#fdf2f4', color: '#a71e32', borderColor: '#f6ccd3' }}>
              3行实时
            </span>
          </button>

          <button
            type="button"
            className={`bank-tab ${activeTab === 'converter' ? 'active' : ''}`}
            onClick={() => onSelectTab('converter')}
          >
            <Calculator size={14} />
            <span>并行换算</span>
          </button>

          <button
            type="button"
            className={`bank-tab ${activeTab === 'ledger' ? 'active' : ''}`}
            onClick={() => onSelectTab('ledger')}
          >
            <Wallet size={14} />
            <span>外汇账本</span>
          </button>

          {banks.map((bank) => {
            const isActive = bank.code === activeTab;
            return (
              <button
                key={bank.code}
                type="button"
                className={`bank-tab ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTab(bank.code)}
              >
                <span
                  className="bank-dot"
                  style={{ backgroundColor: bank.color }}
                />
                <span>{bank.name}</span>
                {bank.status === 'planned' && (
                  <span className="bank-badge">计划支持</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
