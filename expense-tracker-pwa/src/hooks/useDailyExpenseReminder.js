import { useEffect } from 'react';
import { useExpenses } from '../context/ExpensesContext';
import {
  getTodayLocalIsoDate,
  triggerDailyReminderNotification,
} from '../services/pushNotifications';
import {
  SETTINGS_STORAGE_KEY,
  SETTINGS_UPDATED_EVENT,
  loadFromStorage,
  loadPushReminderState,
  savePushReminderState,
} from '../utils/storage';

function isNotificationsSettingEnabled() {
  const settings = loadFromStorage(
    SETTINGS_STORAGE_KEY,
    { notifications: false },
    (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  );
  return Boolean(settings.notifications);
}

function hasExpenseRecordedToday(expenses, todayIso) {
  return expenses.some((expense) => {
    const rawDate = expense.createdAt ?? expense.date;
    if (!rawDate) return false;
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      return String(rawDate).startsWith(todayIso);
    }
    return getTodayLocalIsoDate(parsed) === todayIso;
  });
}

function parseReminderMinutes(reminderTime) {
  const [hoursStr, minutesStr] = String(reminderTime || '20:00').split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return { hours: 20, minutes: 0 };
  }
  return {
    hours: Math.min(23, Math.max(0, hours)),
    minutes: Math.min(59, Math.max(0, minutes)),
  };
}

export function useDailyExpenseReminder() {
  const { expenses, isLoaded } = useExpenses();

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined' || !('Notification' in window)) {
      return undefined;
    }

    let timerId = null;

    const evaluateAndSchedule = async () => {
      window.clearTimeout(timerId);

      if (!isNotificationsSettingEnabled() || Notification.permission !== 'granted') {
        return;
      }

      const { reminderTime, lastNotifiedDate } = loadPushReminderState();
      const now = new Date();
      const todayIso = getTodayLocalIsoDate(now);
      const { hours, minutes } = parseReminderMinutes(reminderTime);

      const scheduledToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        hours,
        minutes,
        0,
        0
      );

      if (now >= scheduledToday) {
        if (lastNotifiedDate !== todayIso && !hasExpenseRecordedToday(expenses, todayIso)) {
          const result = await triggerDailyReminderNotification({
            title: 'ExpenseTracker · Recordatorio del día',
            body: 'Todavía no registraste gastos hoy. ¿Querés anotar alguno antes de cerrar el día?',
            url: '/new',
          });
          if (result.ok) {
            savePushReminderState({ lastNotifiedDate: todayIso });
          }
        }

        // Programar para mañana a la misma hora mientras la app siga abierta.
        const scheduledTomorrow = new Date(scheduledToday.getTime() + 24 * 60 * 60 * 1000);
        timerId = window.setTimeout(
          evaluateAndSchedule,
          Math.max(1000, scheduledTomorrow.getTime() - Date.now())
        );
        return;
      }

      timerId = window.setTimeout(
        evaluateAndSchedule,
        Math.max(1000, scheduledToday.getTime() - now.getTime())
      );
    };

    evaluateAndSchedule();

    const handleSettingsChange = () => {
      evaluateAndSchedule();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        evaluateAndSchedule();
      }
    };

    window.addEventListener(SETTINGS_UPDATED_EVENT, handleSettingsChange);
    window.addEventListener('storage', handleSettingsChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener(SETTINGS_UPDATED_EVENT, handleSettingsChange);
      window.removeEventListener('storage', handleSettingsChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [expenses, isLoaded]);
}
