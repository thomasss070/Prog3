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
import { useEffect, useState, useRef } from 'react';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';
import { useReceiptPicker } from '../hooks/useReceiptPicker';

export default function NewExpenseModal({ route, navigation }) {
  // Acciones del contexto global de gastos (subida a Cloudinary + persistencia en Firestore)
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

  // Evita envíos duplicados mientras se sube el comprobante o se guarda el gasto
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Marca si el usuario quitó explícitamente el comprobante existente al editar
  const [receiptRemoved, setReceiptRemoved] = useState(false);

  // Guarda el id inicializado para que re-renders de Firestore no pisen cambios locales
  const initializedExpenseIdRef = useRef(undefined);

  // Sincroniza los campos y el comprobante existente al abrir en edición o alta nueva
  useEffect(() => {
    const currentId = expenseToEdit?.id ?? null;
    if (initializedExpenseIdRef.current === currentId) return;
    initializedExpenseIdRef.current = currentId;

    if (expenseToEdit) {
      setNombreGasto(expenseToEdit.title ?? '');
      setMontoGasto(
        expenseToEdit.amount !== undefined && expenseToEdit.amount !== null
          ? String(expenseToEdit.amount)
          : ''
      );
      setCategoriaGasto(expenseToEdit.category ?? '');
      setReceiptUri(expenseToEdit.receiptUrl ?? null);
      setReceiptRemoved(false);
    } else {
      setNombreGasto('');
      setMontoGasto('');
      setCategoriaGasto('');
      setReceiptUri(null);
      setReceiptRemoved(false);
    }
  }, [expenseToEdit, setReceiptUri]);

  // Limpia la vista previa local y registra que el comprobante fue quitado
  const handleClearReceipt = () => {
    clearReceipt();
    setReceiptRemoved(true);
  };

  // Abre el flujo de captura y resetea el estado de eliminación si llega una foto nueva
  const handleCapturePhoto = async () => {
    setReceiptRemoved(false);
    requestCaptureFlow();
  };

  // Abre la galería y resetea el estado de eliminación si se selecciona una foto
  const handlePickFromGallery = async () => {
    const selected = await pickFromGallery();
    if (selected) {
      setReceiptRemoved(false);
    }
  };

  // Determina si la URI actual es una imagen local nueva (de cámara/galería)
  // o una URL remota ya guardada previamente en el gasto editado
  const isNewLocalUri = (uri) => {
    if (!uri || typeof uri !== 'string') return false;
    return !uri.startsWith('http://') && !uri.startsWith('https://');
  };

  // Ejecuta el guardado/actualización; si omitReceipt es true, guarda sin subir foto nueva
  const persistExpense = async ({ omitReceipt = false } = {}) => {
    if (isSubmitting) return;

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

    const hasNewLocalImage = !omitReceipt && isNewLocalUri(receiptUri);
    const localUriToUpload = hasNewLocalImage ? receiptUri : null;

    // Si el usuario quitó la foto o pidió omitirla, existingUrlToKeep queda en null.
    // Si no cambió nada y sigue mostrando la URL remota original, se conserva.
    const existingUrlToKeep =
      omitReceipt || receiptRemoved || hasNewLocalImage
        ? null
        : (receiptUri ?? expenseToEdit?.receiptUrl ?? null);

    const payload = {
      title: nombreGasto.trim(),
      amount,
      category: categoria.trim(),
      notes: isEditing ? (expenseToEdit.notes ?? '') : '',
      receiptLocalUri: localUriToUpload,
    };

    try {
      setIsSubmitting(true);

      if (isEditing) {
        await updateExpense(expenseToEdit.id, payload, existingUrlToKeep);
        Alert.alert(
          'Gasto actualizado',
          `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
        return;
      }

      // Se espera a Cloudinary (si hay comprobante) antes de cerrar el modal
      await addExpense(payload);

      Alert.alert(
        'Gasto guardado',
        `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}`,
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (error) {
      // Si había comprobante por subir y falló (por ejemplo, sin conexión),
      // se ofrece reintentar o guardar el gasto sin comprobante
      if (localUriToUpload) {
        Alert.alert(
          'Error al subir el comprobante',
          'No se pudo subir la imagen (verificá tu conexión). Podés reintentar o guardar el gasto sin comprobante.',
          [
            {
              text: 'Reintentar',
              onPress: () => persistExpense({ omitReceipt: false }),
            },
            {
              text: 'Guardar sin comprobante',
              onPress: () => persistExpense({ omitReceipt: true }),
            },
            { text: 'Cancelar', style: 'cancel' },
          ]
        );
      } else {
        Alert.alert(
          'Error al guardar',
          error?.message || 'No se pudo guardar el gasto.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuardar = () => {
    persistExpense({ omitReceipt: false });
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
          editable={!isSubmitting}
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
          editable={!isSubmitting}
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
          editable={!isSubmitting}
        />

        {/* Sección opcional para adjuntar comprobante vía cámara o galería */}
        <View style={styles.receiptSection}>
          <Text style={[styles.label, { color: colors.text }]}>
            Comprobante (opcional):
          </Text>

          <View style={styles.actionsRow}>
            <Button
              title="Fotografiar comprobante"
              onPress={handleCapturePhoto}
              disabled={isProcessing || isSubmitting}
            />
            <Button
              title="Elegir de la galería"
              onPress={handlePickFromGallery}
              disabled={isProcessing || isSubmitting}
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
                <Button
                  title="Volver a tomar"
                  onPress={handleCapturePhoto}
                  disabled={isSubmitting}
                />
                <Button
                  title="Quitar foto"
                  onPress={handleClearReceipt}
                  disabled={isSubmitting}
                  color="#b00020"
                />
              </View>
            </View>
          )}
        </View>

        {/* Indicador de progreso mientras sube el comprobante o se guarda el gasto */}
        {isSubmitting && (
          <View style={styles.processingBox}>
            <ActivityIndicator size="small" />
            <Text style={{ color: colors.text }}>
              {isNewLocalUri(receiptUri) ? 'Subiendo comprobante…' : 'Guardando gasto…'}
            </Text>
          </View>
        )}

        <View style={styles.buttonContainer}>
          <Button
            title={
              isSubmitting
                ? isNewLocalUri(receiptUri)
                  ? 'Subiendo comprobante…'
                  : 'Guardando…'
                : isEditing
                  ? 'Actualizar'
                  : 'Guardar Gasto'
            }
            onPress={handleGuardar}
            disabled={isSubmitting || isProcessing}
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