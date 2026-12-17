import { useEffect, useState } from 'react';
import { View, Button, Text, Alert, StyleSheet } from 'react-native';
import { useTheme } from '@react-navigation/native';
import {
  enableDailyExpenseReminder,
  disableDailyExpenseReminder,
  hasScheduledDailyReminder,
} from '../services/dailyReminder';
// Componente que muestra un botón para activar/desactivar el recordatorio diario de gastos
export default function DailyReminderButton({ hour = 21, minute = 0 }) {
  const { colors } = useTheme();
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
// Efecto que consulta si hay un recordatorio activo al montar el componente
  useEffect(() => {
    let mounted = true;
    hasScheduledDailyReminder()
      .then((active) => {
        if (mounted) setReminderEnabled(active);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
// Formatea la hora y minuto para mostrarla en el texto del botón
  const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
// Función que alterna el estado del recordatorio y solicita permisos si es necesario
  const handleToggleReminder = async () => {
    // Alterna el recordatorio y solicita permiso cuando corresponde.
    if (isUpdating) return; // Evita que se pulse varias veces mientras se actualiza
    setIsUpdating(true);
    

   // Intenta activar o desactivar el recordatorio según el estado actual 
    try {
      if (!reminderEnabled) {
        const res = await enableDailyExpenseReminder(hour, minute);
        if (!res.granted) {
          Alert.alert('Permiso requerido', res.reason);
          return;
        }
        setReminderEnabled(true);
        Alert.alert(
          'Recordatorio activado',
          `Te avisaremos todos los días a las ${formattedTime}.`
        );
      } else {
        await disableDailyExpenseReminder();
        setReminderEnabled(false);
        Alert.alert('Recordatorio desactivado', 'Se canceló el aviso diario.');
      }
    } catch (error) {
      Alert.alert(
        'Error',
        error?.message || 'No se pudo configurar el recordatorio.'
      );
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.text, { color: colors.text }]}>
        Recordatorio diario ({formattedTime}):{' '}
        {reminderEnabled ? 'Activado' : 'Desactivado'}
      </Text>
      <Button
        title={
          isUpdating
            ? 'Actualizando...'
            : reminderEnabled
              ? 'Desactivar recordatorio'
              : 'Activar recordatorio diario'
        }
        onPress={handleToggleReminder}
        disabled={isUpdating}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginVertical: 10,
    padding: 12,
    borderWidth: 1,
    borderRadius: 8,
    gap: 8,
  },
  text: {
    fontSize: 14,
    fontWeight: '500',
  },
});