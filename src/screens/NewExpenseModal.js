import {
  StyleSheet, Text, View, TextInput, Button, Alert,
  KeyboardAvoidingView, ScrollView, Platform,
} from 'react-native';
import { useEffect, useState } from 'react';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';

export default function NewExpenseModal({ route, navigation }) {

      


      const [testReceiptUrl, setTestReceiptUrl] = useState(null);
const [uploadingTest, setUploadingTest] = useState(false);

  const { addExpense, updateExpense } = useExpenses();
  const { colors } = useTheme();

  const expenseToEdit = route?.params?.expenseToEdit ?? null;
  const isEditing = Boolean(expenseToEdit?.id);

  const [nombreGasto, setNombreGasto] = useState('');
  const [monto, setMontoGasto] = useState('');
  const [categoria, setCategoriaGasto] = useState('');

  useEffect(() => {
    if (expenseToEdit) {
      setNombreGasto(expenseToEdit.title ?? '');
      setMontoGasto(
        expenseToEdit.amount !== undefined && expenseToEdit.amount !== null
          ? String(expenseToEdit.amount)
          : ''
      );
      setCategoriaGasto(expenseToEdit.category ?? '');
    } else {
      setNombreGasto('');
      setMontoGasto('');
      setCategoriaGasto('');
    }
  }, [expenseToEdit]);

  const handleGuardar = () => {
    // Acepta coma decimal y convierte el texto antes de validar y guardar.
    const amount = Number(monto.trim().replace(',', '.'));

    if (!nombreGasto.trim()) {
      Alert.alert('Faltan datos', 'Ingresá el nombre del gasto.');
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Monto inválido', 'Ingresá un monto numérico mayor que cero.');
      return;
    }

    const payload = {
      title: nombreGasto.trim(),
      amount,
      category: categoria.trim(),
      notes: isEditing ? (expenseToEdit.notes ?? '') : '',
    };

    if (isEditing) {
      updateExpense(expenseToEdit.id, payload);
      Alert.alert(
        'Gasto actualizado',
        `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}`,
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
      return;
    }

    addExpense(payload);

    Alert.alert(
      'Gasto guardado',
      `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}`,
      [{ text: 'OK', onPress: () => navigation.goBack() }]
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { backgroundColor: colors.background },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {isEditing ? 'Editar Gasto' : 'Registrar Nuevo Gasto'}
        </Text>

        <Text style={[styles.label, { color: colors.text }]}>Nombre del Gasto:</Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.card,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
          value={nombreGasto}
          onChangeText={setNombreGasto}
          placeholder="Ingrese el nombre del gasto"
          placeholderTextColor="#999"
        />

        <Text style={[styles.label, { color: colors.text }]}>Monto:</Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.card,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
          value={monto}
          onChangeText={setMontoGasto}
          placeholder="Ingrese el monto"
          placeholderTextColor="#999"
          keyboardType="numeric"
        />

        <Text style={[styles.label, { color: colors.text }]}>Categoría:</Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.card,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
          value={categoria}
          onChangeText={setCategoriaGasto}
          placeholder="Ingrese la categoría"
          placeholderTextColor="#999"
        />

        <View style={styles.buttonContainer}>
          <Button
            title={isEditing ? 'Actualizar' : 'Guardar Gasto'}
            onPress={handleGuardar}
            color="#007AFF"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#fff',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 5,
    color: '#333',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 15,
    backgroundColor: '#f9f9f9',
  },
  buttonContainer: {
    marginTop: 10,
  },
});