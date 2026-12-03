import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Button,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  Image,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useEffect, useState } from 'react';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';
import { useReceiptPicker } from '../hooks/useReceiptPicker';

export default function NewExpenseModal({ route, navigation }) {
  // Acciones del contexto global de gastos (Firestore + estado)
  const { addExpense, updateExpense } = useExpenses();
  const { colors } = useTheme();

  // Hook que encapsula cámara, galería, pre-permiso y optimización local
  const {
    receiptUri,
    setReceiptUri,
    isProcessing,
    showPrePermission,
    requestCaptureFlow,
    cancelPrePermission,
    confirmPrePermissionAndCapture,
    pickFromGallery,
    clearReceipt,
  } = useReceiptPicker();

  const expenseToEdit = route?.params?.expenseToEdit ?? null;
  const isEditing = Boolean(expenseToEdit?.id);

  const [nombreGasto, setNombreGasto] = useState('');
  const [monto, setMontoGasto] = useState('');
  const [categoria, setCategoriaGasto] = useState('');

  // Sincroniza los campos y el comprobante al abrir en modo edición o alta nueva
  useEffect(() => {
    if (expenseToEdit) {
      setNombreGasto(expenseToEdit.title ?? '');
      setMontoGasto(
        expenseToEdit.amount !== undefined && expenseToEdit.amount !== null
          ? String(expenseToEdit.amount)
          : ''
      );
      setCategoriaGasto(expenseToEdit.category ?? '');
      setReceiptUri(expenseToEdit.receiptUrl ?? null);
    } else {
      setNombreGasto('');
      setMontoGasto('');
      setCategoriaGasto('');
      setReceiptUri(null);
    }
  }, [expenseToEdit, setReceiptUri]);

  const handleGuardar = () => {
    // Acepta coma decimal y convierte el texto antes de validar y guardar
    const amount = Number(monto.trim().replace(',', '.'));

    if (!nombreGasto.trim()) {
      Alert.alert('Faltan datos', 'Ingresá el nombre del gasto.');
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Monto inválido', 'Ingresá un monto numérico mayor que cero.');
      return;
    }

    // Si hay comprobante optimizado, se envía receiptLocalUri para que el
    // Context / servicio lo suba a Cloudinary y persista receiptUrl en Firestore
    const payload = {
      title: nombreGasto.trim(),
      amount,
      category: categoria.trim(),
      notes: isEditing ? (expenseToEdit.notes ?? '') : '',
      receiptLocalUri: receiptUri ?? null,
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

        {/* Sección opcional para adjuntar comprobante vía cámara o galería */}
        <View style={styles.receiptSection}>
          <Text style={[styles.label, { color: colors.text }]}>
            Comprobante (opcional):
          </Text>

          <View style={styles.actionsRow}>
            <Button
              title="Fotografiar comprobante"
              onPress={requestCaptureFlow}
              disabled={isProcessing}
            />
            <Button
              title="Elegir de la galería"
              onPress={pickFromGallery}
              disabled={isProcessing}
              color="#555"
            />
          </View>

          {isProcessing && (
            <View style={styles.processingBox}>
              <ActivityIndicator size="small" />
              <Text style={{ color: colors.text }}>Optimizando imagen...</Text>
            </View>
          )}

          {/* Vista previa con acciones para retomar o quitar el comprobante */}
          {receiptUri && !isProcessing && (
            <View style={styles.previewBox}>
              <Image source={{ uri: receiptUri }} style={styles.previewImage} />
              <View style={styles.actionsRow}>
                <Button title="Volver a tomar" onPress={requestCaptureFlow} />
                <Button
                  title="Quitar foto"
                  onPress={clearReceipt}
                  color="#b00020"
                />
              </View>
            </View>
          )}
        </View>

        <View style={styles.buttonContainer}>
          <Button
            title={isEditing ? 'Actualizar' : 'Guardar Gasto'}
            onPress={handleGuardar}
            color="#007AFF"
          />
        </View>
      </ScrollView>

      {/* Pre-Permission Dialog propio: explica el uso antes de pedir permiso al SO */}
      <Modal
        visible={showPrePermission}
        transparent
        animationType="fade"
        onRequestClose={cancelPrePermission}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Acceso a la cámara
            </Text>
            <Text style={[styles.modalBody, { color: colors.text }]}>
              Necesitamos usar la cámara para fotografiar tus tickets o facturas y
              adjuntarlos al gasto.
            </Text>
            <View style={styles.modalButtons}>
              <Button
                title="Cancelar"
                onPress={cancelPrePermission}
                color="#777"
              />
              <Button
                title="Continuar"
                onPress={confirmPrePermissionAndCapture}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  receiptSection: {
    marginBottom: 16,
    gap: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  processingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  previewBox: {
    marginTop: 6,
    gap: 10,
  },
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    resizeMode: 'cover',
  },
  buttonContainer: {
    marginTop: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    borderRadius: 12,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalBody: {
    fontSize: 15,
    lineHeight: 22,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
});