import { View, Text, FlatList, Button, TouchableOpacity } from 'react-native';
import { useTheme } from '@react-navigation/native';
import ExpenseItem from '../components/ExpensesItem';
import { useExpenses } from '../context/ExpensesContext';
import styles from '../styles/ExpensesScreen.styles';
// Pantalla que muestra la lista de gastos registrados, con resumen y navegación a detalle o creación de nuevos gastos.
export default function ExpensesScreen({ navigation }) {
  const { expenses } = useExpenses(); 
  const { colors } = useTheme();
  const total = expenses.reduce((sum, item) => sum + item.amount, 0); //calcula el total de gastos para mostrarlo en la parte inferior de la lista


  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>Mis gastos</Text>
       //La lista se construye con `FlatList`, que representa cada movimiento con un componente reutilizable (ExepensesItem)
      <FlatList 
        data={expenses} // 
        keyExtractor={(item) => item.id} //
        ListEmptyComponent={ // Estado vacío: se muestra si no hay gastos registrados.
          <Text style={[styles.emptyMessage, { color: colors.text }]}>
            Todavía no registraste gastos.
          </Text>
        }
        renderItem={({ item }) => ( // Cada gasto es presionable para navegar a su detalle.
          <TouchableOpacity// permite que cada gasto sea presionable para navegar al detalle.
            onPress={() => navigation.navigate('DetalleGasto', { id: item.id })}
          >
            {/* Se pasa receiptUrl para mostrar el comprobante (puede ser null o undefined en gastos sin comprobante) */}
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
