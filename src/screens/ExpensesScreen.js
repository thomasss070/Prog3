import { View, Text, FlatList, Button, TouchableOpacity } from 'react-native';
import { useTheme } from '@react-navigation/native';
import ExpenseItem from '../components/ExpensesItem';
import { useExpenses } from '../context/ExpensesContext';
import styles from '../styles/ExpensesScreen.styles';

export default function ExpensesScreen({ navigation }) {
  // Obtiene los gastos y colores para construir la vista actual.
  const { expenses } = useExpenses();
  const { colors } = useTheme();
  // El total se deriva del mismo estado que alimenta las filas de la lista.
  const total = expenses.reduce((sum, item) => sum + item.amount, 0);

  // La navegación envía solo el id; el detalle consulta el gasto en el Context.
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>Mis gastos</Text>

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          // Estado vacío: se muestra si no hay gastos registrados.
          <Text style={[styles.emptyMessage, { color: colors.text }]}>
            Todavía no registraste gastos.
          </Text>
        }
        renderItem={({ item }) => (
          // Cada fila abre el detalle enviando únicamente el identificador.
          <TouchableOpacity
            onPress={() => navigation.navigate('DetalleGasto', { id: item.id })}
          >
            {/* Se pasa receiptUrl (puede ser null o undefined en gastos sin comprobante) */}
            <ExpenseItem
              description={item.title}
              amount={item.amount}
              category={item.category}
              receiptUrl={item.receiptUrl}
            />
          </TouchableOpacity>
        )}
        ListFooterComponent={
          // Pie de la lista que resume el total acumulado.
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: colors.text }]}>Total</Text>
            <Text style={[styles.totalAmount, { color: colors.text }]}>${total}</Text>
          </View>
        }
      />

      <Button
        title="Agregar gasto"
        onPress={() => navigation.navigate('NuevoGasto')}
      />
    </View>
  );
}
