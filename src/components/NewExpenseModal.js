import { //importaciones de React Native y hooks de React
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
} from 'react-native'; //importaciones de React Native y hooks de React
import { useEffect, useState, useRef } from 'react';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';
import { useReceiptPicker } from '../hooks/useReceiptPicker';
import { useVoiceNoteRecorder } from '../hooks/useVoiceNoteRecorder';
import VoiceNotePlayer from './VoiceNotePlayer';
import ReceiptCameraModal from './ReceiptCameraModal';
import styles from '../styles/NewExpenseModal.styles';

// Componente principal del modal para crear o editar un gasto, con campos controlados y validación.
export default function NewExpenseModal({ route, navigation }) { 
  // Acciones globales y tema usado para crear o actualizar un gasto.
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
  // Lee el gasto a editar si se pasó por navegación; si no, es un nuevo gasto
  const expenseToEdit = route?.params?.expenseToEdit ?? null;
  const isEditing = Boolean(expenseToEdit?.id);

  // Campos controlados del formulario.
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
  
  // Determina la URI activa de la nota de voz según el estado actual y si se quitó o no
  const activeVoiceNoteUri =
    voiceNoteUri ?? (!voiceNoteRemoved ? (expenseToEdit?.voiceNoteUri ?? null) : null);

  // Sincroniza los campos, la nota y el comprobante existente al abrir en edición o alta nueva
  useEffect(() => { // para inicializar los campos del formulario según el gasto a editar o limpiar para un nuevo gasto
    // Inicializa una sola vez los campos según el gasto recibido por navegación.
   const currentId = expenseToEdit?.id ?? null;
    if (initializedExpenseIdRef.current === currentId) return;
    initializedExpenseIdRef.current = currentId;
   // Si hay un gasto a editar, llena los campos con sus valores; si no, limpia los campos para un nuevo gasto.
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
    // Vuelve al lugar anterior o navega directamente al listado como alternativa segura.
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
    } else {
      navigation?.navigate?.('Tabs', { screen: 'Gastos' });
    }
  };

  // Limpia la vista previa local y registra que el comprobante fue quitado
  const handleClearReceipt = () => {
    // Limpia la vista previa y marca explícitamente que el comprobante fue quitado.
    clearReceipt();
    setReceiptRemoved(true);
  };

  // Abre el flujo de captura del sistema y resetea el estado de eliminación si llega una foto nueva
  const handleCapturePhoto = async () => {
    // Reinicia el estado de eliminación antes de abrir el flujo de captura.
    setReceiptRemoved(false);
    requestCaptureFlow();
  };

  // Abre la cámara personalizada con recuadro guía para encuadrar el ticket
  const handleOpenCustomCamera = () => {
    // Abre la cámara con recuadro guía propia.
    setReceiptRemoved(false);
    setIsCustomCameraVisible(true);
  };

  // Abre la galería y resetea el estado de eliminación si se selecciona una foto
  const handlePickFromGallery = async () => {
    // Selecciona una imagen y evita conservar el estado de comprobante eliminado.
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
    // Valida, prepara y guarda el gasto mediante el contexto global.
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
          res?.queuedForLater // si la actualización se encoló por falta de conexión, se informa al usuario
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
    // Quita la grabación activa y registra que no debe conservarse al editar.
    clearVoiceNote();
    setVoiceNoteRemoved(true);
  };

  const handleStartRecording = () => {
    // Permite reemplazar una nota existente antes de iniciar una nueva grabación.
    setVoiceNoteRemoved(false);
    requestRecordingFlow();
  };

  const handleGuardar = () => {
    persistExpense({ omitReceipt: false });
  };

  return (
    // Contenedor principal del modal y su desplazamiento para evitar teclado.
    <View style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoidingView}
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
                onPress={handleCapturePhoto} // hook que encapsula el flujo de captura del sistema y resetea el estado de eliminación si llega una foto nueva
                disabled={ isProcessing || isSubmitting || isRecording} // desabilita mientras se procesa la imagen, se guarda el gasto o se graba audio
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
            {receiptUri && !isProcessing && ( // Solo muestra la vista previa si hay una URI y no se está procesando la imagen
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
              <Text style={styles.unavailableMessage}>
                Micrófono no disponible en este dispositivo. Podés registrar el gasto normalmente.
              </Text>
            ) : (
              <View style={styles.actionsRow}>
                {!isRecording ? (
                  <Button
                    title={activeVoiceNoteUri ? 'Regrabar nota de voz' : 'Grabar nota de voz'}
                    onPress={handleStartRecording}
                    disabled={isSubmitting || isProcessing || isMicBusy} //el botón de grabar se desactiva si se está procesando la imagen, guardando el gasto o si el micrófono está ocupado
                  />
                ) : (
                  <Button
                    title={`Detener (${Math.floor(durationMillis / 1000)}s)`}
                    onPress={stopRecording}
                    disabled={isSubmitting || isMicBusy}
                    color="#b00020"
                  />
                )}
              </View>
            )}

            {activeVoiceNoteUri && !isRecording && (
              <View style={styles.actionsRow}>
                <Button
                  title="Quitar audio"
                  onPress={handleClearVoiceNote}
                  disabled={isSubmitting}
                  color="#b00020"
                />
              </View>
            )}

            {activeVoiceNoteUri && !isRecording && (
              <VoiceNotePlayer uri={activeVoiceNoteUri} label="Vista previa de nota de voz" />
            )}

            {micStatusMessage ? (
              <Text style={styles.micStatusMessage}>{micStatusMessage}</Text>
            ) : null}
          </View>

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

      {/* Mantiene el diálogo de micrófono fuera del contenido desplazable del formulario */}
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
              <Button
                title="Cancelar"
                onPress={cancelMicPrePermission}
                color="#777"
                disabled={isMicBusy}
              />
              <Button
                title={isMicBusy ? 'Solicitando permiso…' : 'Continuar'}
                onPress={confirmMicPrePermissionAndStart}
                disabled={isMicBusy}
              />
            </View>
          </View>
        </View>
      </Modal>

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
