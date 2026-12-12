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
import { useVoiceNoteRecorder } from '../hooks/useVoiceNoteRecorder';
import VoiceNotePlayer from '../components/VoiceNotePlayer';
import ReceiptCameraModal from '../components/ReceiptCameraModal';

export default function NewExpenseModal({ route, navigation }) {
  // Acciones del contexto global de gastos (subida a Cloudinary + persistencia en Firestore + cola offline)
  const { addExpense, updateExpense } = useExpenses();
  const { colors } = useTheme();

  // Hook que encapsula cámara, galería, pre-permiso y optimización local
  const {
    receiptUri,
    setReceiptUri,
    isProcessing,
    processCapturedPhoto,
    showPrePermission,
    requestCaptureFlow,
    cancelPrePermission,
    confirmPrePermissionAndCapture,
    pickFromGallery,
    clearReceipt,
  } = useReceiptPicker();

  // Hook que encapsula grabación de audio, pre-permiso y flujo de grabación
  const {
    isAvailable: isMicAvailable,
    isRecording,
    durationMillis,
    voiceNoteUri,
    showMicPrePermission,
    statusMessage: micStatusMessage,
    isBusy: isMicBusy,
    requestRecordingFlow,
    cancelMicPrePermission,
    confirmMicPrePermissionAndStart,
    stopRecording,
    clearVoiceNote,
  } = useVoiceNoteRecorder();

  const expenseToEdit = route?.params?.expenseToEdit ?? null;
  const isEditing = Boolean(expenseToEdit?.id);

  const [nombreGasto, setNombreGasto] = useState('');
  const [monto, setMontoGasto] = useState('');
  const [categoria, setCategoriaGasto] = useState('');
  const [nota, setNota] = useState('');

  // Evita envíos duplicados mientras se procesa o guarda el gasto
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Marca si el usuario quitó explícitamente el comprobante existente al editar
  const [receiptRemoved, setReceiptRemoved] = useState(false);

  // Controla la visibilidad de la cámara personalizada con recuadro guía (expo-camera)
  const [isCustomCameraVisible, setIsCustomCameraVisible] = useState(false);

  // Guarda el id inicializado para que re-renders de Firestore no pisen cambios locales
  const initializedExpenseIdRef = useRef(undefined);

  // Marca si el usuario quitó explícitamente la nota de voz existente al editar
  const [voiceNoteRemoved, setVoiceNoteRemoved] = useState(false);

  const activeVoiceNoteUri =
    voiceNoteUri ?? (!voiceNoteRemoved ? (expenseToEdit?.voiceNoteUri ?? null) : null);

  // Sincroniza los campos, la nota y el comprobante existente al abrir en edición o alta nueva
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
      setNota(expenseToEdit.notes ?? '');
      setReceiptUri(
        expenseToEdit.receiptUrl ?? expenseToEdit.pendingReceiptLocalUri ?? null
      );
      setReceiptRemoved(false);
      setVoiceNoteRemoved(false);
    } else {
      setNombreGasto('');
      setMontoGasto('');
      setCategoriaGasto('');
      setNota('');
      setReceiptUri(null);
      setReceiptRemoved(false);
      setVoiceNoteRemoved(false);
    }
  }, [expenseToEdit, setReceiptUri]);

  // Cierra el modal de forma segura incluso si no hay pantalla anterior en el stack
  const closeModalOrGoBack = () => {
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
    } else {
      navigation?.navigate?.('Tabs', { screen: 'Gastos' });
    }
  };

  // Limpia la vista previa local y registra que el comprobante fue quitado
  const handleClearReceipt = () => {
    clearReceipt();
    setReceiptRemoved(true);
  };

  // Abre el flujo de captura del sistema y resetea el estado de eliminación si llega una foto nueva
  const handleCapturePhoto = async () => {
    setReceiptRemoved(false);
    requestCaptureFlow();
  };

  // Abre la cámara personalizada con recuadro guía para encuadrar el ticket
  const handleOpenCustomCamera = () => {
    setReceiptRemoved(false);
    setIsCustomCameraVisible(true);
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

  // Ejecuta el guardado/actualización; si no hay conexión, el contexto encola el comprobante
  const persistExpense = async ({ omitReceipt = false } = {}) => {
    if (isSubmitting || isRecording) return;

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
      notes: nota.trim(),
      receiptLocalUri: localUriToUpload,
      voiceNoteUri: activeVoiceNoteUri,
    };

    try {
      console.log('[MODAL] 1. Iniciando persistExpense', {
        isEditing,
        hasReceiptLocalUri: Boolean(payload.receiptLocalUri),
        hasNotes: Boolean(payload.notes),
      });
      setIsSubmitting(true);

      if (isEditing) {
        console.log('[MODAL] 2a. Llamando a updateExpense');
        const res = await updateExpense(expenseToEdit.id, payload, existingUrlToKeep);
        console.log('[MODAL] 3a. updateExpense respondió', res);
        Alert.alert(
          res?.queuedForLater
            ? 'Gasto actualizado (comprobante pendiente)'
            : 'Gasto actualizado',
          res?.queuedForLater
            ? `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}\n\nSin conexión: el comprobante se subirá automáticamente cuando vuelva internet.`
            : `Nombre: ${payload.title}\nMonto: ${amount}\nCategoría: ${payload.category}`,
          [{ text: 'OK', onPress: closeModalOrGoBack }]
        );
        return;
      }

      console.log('[MODAL] 2b. Llamando a addExpense');
      await addExpense(payload);
      console.log('[MODAL] 3b. addExpense respondió');
      closeModalOrGoBack();
    } catch (error) {
      console.error('[MODAL] ERROR en persistExpense:', error?.message || error);
      Alert.alert(
        'Error al guardar',
        error?.message || 'No se pudo guardar el gasto.'
      );
    } finally {
      console.log('[MODAL] 4. finally -> setIsSubmitting(false)');
      setIsSubmitting(false);
    }
  };

  const handleClearVoiceNote = () => {
    clearVoiceNote();
    setVoiceNoteRemoved(true);
  };

  const handleStartRecording = () => {
    setVoiceNoteRemoved(false);
    requestRecordingFlow();
  };

  const handleGuardar = () => {
    persistExpense({ omitReceipt: false });
  };

  return (
    <View style={{ flex: 1 }}>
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

          <Text style={[styles.label, { color: colors.text }]}>Nota (opcional):</Text>
          <TextInput
            style={[
              styles.input,
              styles.notesInput,
              {
                backgroundColor: colors.card,
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
            value={nota}
            onChangeText={setNota}
            placeholder="Agregá un detalle o comentario sobre el gasto..."
            placeholderTextColor="#999"
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            editable={!isSubmitting}
          />

          {/* Sección opcional para adjuntar comprobante vía cámara (del sistema o con guía) o galería */}
          <View style={styles.receiptSection}>
            <Text style={[styles.label, { color: colors.text }]}>
              Comprobante (opcional):
            </Text>

            <View style={styles.actionsRow}>
              <Button
                title="Fotografiar comprobante"
                onPress={handleCapturePhoto}
                disabled={isProcessing || isSubmitting || isRecording}
              />
              <Button
                title="Cámara con guía"
                onPress={handleOpenCustomCamera}
                disabled={isProcessing || isSubmitting || isRecording}
                color="#2e7d32"
              />
              <Button
                title="Elegir de la galería"
                onPress={handlePickFromGallery}
                disabled={isProcessing || isSubmitting || isRecording}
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
                    disabled={isSubmitting || isRecording}
                  />
                  <Button
                    title="Quitar foto"
                    onPress={handleClearReceipt}
                    disabled={isSubmitting || isRecording}
                    color="#b00020"
                  />
                </View>
              </View>
            )}
          </View>

          {/* Sección opcional de nota de voz mediante micrófono */}
          <View style={styles.receiptSection}>
            <Text style={[styles.label, { color: colors.text }]}>
              Nota de voz (opcional):
            </Text>

            {!isMicAvailable ? (
              <Text style={{ color: '#b00020', fontSize: 13 }}>
                Micrófono no disponible en este dispositivo. Podés registrar el gasto normalmente.
              </Text>
            ) : (
              <View style={styles.actionsRow}>
                {!isRecording ? (
                  <Button
                    title={activeVoiceNoteUri ? 'Regrabar nota de voz' : 'Grabar nota de voz'}
                    onPress={handleStartRecording}
                    disabled={isSubmitting || isProcessing || isMicBusy}
                  />
                ) : (
                  <Button
                    title={`Detener (${Math.floor(durationMillis / 1000)}s)`}
                    onPress={stopRecording}
                    disabled={isSubmitting || isMicBusy}
                    color="#b00020"
                  />
                )}

                {activeVoiceNoteUri && !isRecording && (
                  <Button
                    title="Quitar audio"
                    onPress={handleClearVoiceNote}
                    disabled={isSubmitting}
                    color="#555"
                  />
                )}
              </View>
            )}

            {activeVoiceNoteUri && !isRecording && (
              <VoiceNotePlayer uri={activeVoiceNoteUri} label="Vista previa de nota de voz" />
            )}

            {micStatusMessage ? (
              <Text style={{ color: '#666', fontSize: 13 }}>{micStatusMessage}</Text>
            ) : null}
          </View>

          {/* Diálogo previo a solicitar permiso de micrófono */}
          <Modal
            visible={showMicPrePermission}
            transparent
            animationType="fade"
            onRequestClose={cancelMicPrePermission}
          >
            <View style={styles.modalBackdrop}>
              <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  Acceso al micrófono
                </Text>
                <Text style={[styles.modalBody, { color: colors.text }]}>
                  Usamos el micrófono para grabar notas de voz rápidas sobre tus gastos
                  cuando no querés escribir manualmente.
                </Text>
                <View style={styles.modalButtons}>
                  <Button title="Cancelar" onPress={cancelMicPrePermission} color="#777" />
                  <Button title="Continuar" onPress={confirmMicPrePermissionAndStart} />
                </View>
              </View>
            </View>
          </Modal>

          {/* Indicador de progreso mientras se guarda el gasto */}
          {isSubmitting && (
            <View style={styles.processingBox}>
              <ActivityIndicator size="small" />
              <Text style={{ color: colors.text }}>Guardando gasto…</Text>
            </View>
          )}

          <View style={styles.buttonContainer}>
            <Button
              title={
                isSubmitting
                  ? 'Guardando…'
                  : isEditing
                    ? 'Actualizar'
                    : 'Guardar Gasto'
              }
              onPress={handleGuardar}
              disabled={isSubmitting || isProcessing || isRecording}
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

      {/* Cámara personalizada con recuadro guía para encuadrar tickets */}
      <ReceiptCameraModal
        visible={isCustomCameraVisible}
        onClose={() => setIsCustomCameraVisible(false)}
        onCapturePhoto={async (photo) => {
          const processedUri = await processCapturedPhoto(photo);
          if (processedUri) setReceiptRemoved(false);
        }}
      />
    </View>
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
  notesInput: {
    minHeight: 84,
    paddingTop: 12,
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