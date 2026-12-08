import type { AlertEvent, DisplayUnit } from '../types';
import { RATE_FIELD_LABELS } from '../types';
import { formatRate } from './format';

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return await Notification.requestPermission();
}

export function playAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // A5 -> D6 crisp two-tone chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.3);
    });
  } catch {
    // Ignore autoplay restrictions
  }
}

export function sendDesktopNotification(event: AlertEvent, unit: DisplayUnit): void {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }
  if (Notification.permission !== 'granted') {
    return;
  }

  const op = event.condition === 'lte' ? '≤' : '≥';
  const fieldLabel = RATE_FIELD_LABELS[event.rateField];
  const title = `${event.isTest ? '[测试] ' : ''}${event.bankName} · ${event.currencyName}(${event.currencyCode}) 汇率报警`;
  const body = `${fieldLabel}当前为 ${formatRate(event.actualValue, unit)}（触发条件 ${op} ${formatRate(event.threshold, unit)}，每${unit}外币）${event.note ? `\n备注：${event.note}` : ''}`;

  try {
    new Notification(title, {
      body,
      tag: event.id,
    });
  } catch {
    // Ignore notification errors in restricted contexts
  }
}
