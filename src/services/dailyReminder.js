import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});
// Función que activa el recordatorio diario de gastos a la hora y minuto especificados.

export async function enableDailyExpenseReminder(hour = 21, minute = 0){
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('daily-expenses', {
      name: 'Recordatorio de gastos',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const current = await Notifications.getPermissionsAsync();
  let status = current.status;

  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }

  if (status !== 'granted') {
    return {
      granted: false,
      reason: 'Permiso de notificaciones denegado. Podés habilitarlo desde Ajustes.',
    };
  }

  // Evita duplicar recordatorios anteriores
  await Notifications.cancelAllScheduledNotificationsAsync();

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'ExpenseTracker',
      body: '¿Registraste los gastos de hoy y su comprobante o nota de voz?',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: Platform.OS === 'android' ? 'daily-expenses' : undefined,
    },
  });

  return { granted: true };
}

export async function disableDailyExpenseReminder() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function hasScheduledDailyReminder() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return scheduled.length > 0;
}