
import { Text, View, Button } from 'react-native';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';
import styles from '../styles/HomeScreen.styles';

export default function HomeScreen({ onNavegarAGastos, navigation }) {
  // Lee los gastos compartidos y el tema activo para mantener el resumen actualizado.
  const { expenses } = useExpenses();
  const { colors } = useTheme();
  // El resumen refleja las altas y bajas del Context sin mantener otro estado.
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Presentación principal de la aplicación. */}
      <Text style={[styles.title, { color: colors.text }]}>ExpenseTracker</Text>
      <Text style={[styles.subtitle, { color: colors.text }]}>¡Bienvenido/a!</Text>
      <Text style={[styles.description, { color: colors.text }]}>
        Esta aplicación te permitirá registrar y administrar tus gastos diarios de forma sencilla.
      </Text>

      {expenses.length === 0 ? (
        // Se informa al usuario cuando todavía no existen movimientos.
        <Text style={[styles.emptyMessage, { color: colors.text }]}>
          Todavía no registraste gastos.
        </Text>
      ) : (
        // Los totales se calculan a partir del estado global, sin duplicar datos.
        <View style={styles.summary}>
          <Text style={[styles.summaryText, { color: colors.text }]}>
            Total registrado: ${total.toLocaleString('es-AR')}
          </Text>
          <Text style={[styles.summaryText, { color: colors.text }]}>
            Movimientos: {expenses.length}
          </Text>
        </View>
      )}

      <View style={styles.buttonContainer}>
        <Button 
          title="Cargar Nuevo Gasto" 
          onPress={() => navigation.navigate('Gastos')}

          color="#007AFF" 
        />
      </View>
    </View>
  );
}
 