import { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Button,
  Alert,
  Image,
  Pressable,
  Modal,
  ScrollView,
} from 'react-native';
import { useTheme } from '@react-navigation/native';
import { useExpenses } from '../context/ExpensesContext';
import { getReceiptImageUrl } from '../services/cloudinary';
import VoiceNotePlayer from '../components/VoiceNotePlayer';

export default function ExpenseDetailScreen({ route, navigation }) {
  const { expenses, removeExpense, updateExpense } = useExpenses();
  const { colors } = useTheme();
  const [isFullscreenVisible, setIsFullscreenVisible] = useState(false);
  const [isRemovingReceipt, setIsRemovingReceipt] = useState(false);

  // La navegación pasa el id para que el detalle siempre lea el estado actual.
  const expense = expenses.find((e) => e.id === route.params.id);

  // Si el gasto ya no existe (por ejemplo, justo después de eliminarlo)
  if (!expense) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Text style={[styles.label, { color: colors.text }]}>No se encontró el gasto.</Text>
      </View>
    );
  }

  // Solicita a Cloudinary una versión de 800 px de ancho con calidad automática
  const receiptUri = expense.receiptUrl ?? expense.pendingReceiptLocalUri ?? null;
  const detailReceiptUrl = receiptUri
    ? getReceiptImageUrl(receiptUri, 800)
    : null;

  const handleRemoveReceipt = () => {
    Alert.alert('Quitar comprobante', '¿Querés quitar el comprobante de este gasto?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          setIsRemovingReceipt(true);
          try {
            await updateExpense(
              expense.id,
              {
                title: expense.title,
                amount: expense.amount,
                category: expense.category ?? '',
                notes: expense.notes ?? '',
                receiptLocalUri: null,
                ...(expense.voiceNoteUri !== undefined
                  ? { voiceNoteUri: expense.voiceNoteUri }
                  : {}),
              },
              null
            );
            setIsFullscreenVisible(false);
          } catch (error) {
            Alert.alert(
              'No se pudo quitar el comprobante',
              error?.message || 'Intentá nuevamente.'
            );
          } finally {
            setIsRemovingReceipt(false);
          }
        },
      },
    ]);
  };

  const handleEliminar = () => {
    Alert.alert('Eliminar gasto', `¿Querés eliminar "${expense.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => {
          // El usuario confirmó; se elimina y se vuelve al listado.
          removeExpense(expense.id);
          navigation.goBack();
        },
      },
    ]);
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { backgroundColor: colors.background },
      ]}
    >
      <Text style={[styles.title, { color: colors.text }]}>{expense.title}</Text>
      <Text style={styles.amount}>${expense.amount}</Text>

      <Text style={styles.label}>Categoría</Text>
      <Text style={[styles.value, { color: colors.text }]}>
        {expense.category || 'Sin categoría'}
      </Text>

      <Text style={styles.label}>Fecha</Text>
      <Text style={[styles.value, { color: colors.text }]}>
        {new Date(expense.createdAt).toLocaleDateString('es-AR')}
      </Text>

      {expense.notes ? (
        <>
          <Text style={styles.label}>Notas</Text>
          <Text style={[styles.value, { color: colors.text }]}>{expense.notes}</Text>
        </>
      ) : null}

      {/* Muestra el comprobante remoto o el archivo local todavía pendiente de subir */}
      {detailReceiptUrl ? (
        <View style={styles.receiptContainer}>
          <Text style={styles.label}>Comprobante</Text>
          <Pressable onPress={() => setIsFullscreenVisible(true)}>
            <Image
              source={{ uri: detailReceiptUrl }}
              style={styles.receiptImage}
              resizeMode="cover"
            />
            <Text style={styles.tapHint}>Tocá la imagen para verla completa</Text>
          </Pressable>
          {expense.receiptUploadStatus === 'pending_upload' ? (
            <Text style={[styles.tapHint, { color: colors.text }]}>
              Pendiente de sincronización
            </Text>
          ) : null}
          <View style={styles.receiptActions}>
            <Button
              title="Cambiar comprobante"
              onPress={() =>
                navigation.navigate('NuevoGasto', { expenseToEdit: expense })
              }
              disabled={isRemovingReceipt}
            />
            <Button
              title="Quitar comprobante"
              onPress={handleRemoveReceipt}
              color="#d32f2f"
              disabled={isRemovingReceipt}
            />
          </View>
        </View>
      ) : null}

      {/* Reproductor de nota de voz si el gasto tiene voiceNoteUri */}
      {expense.voiceNoteUri ? (
        <View style={styles.receiptContainer}>
          <Text style={styles.label}>Nota de voz</Text>
          <VoiceNotePlayer uri={expense.voiceNoteUri} label="Nota de voz del gasto" />
        </View>
      ) : null}

      <View style={styles.buttonContainer}>
        <Button
          title="Editar gasto"
          onPress={() => navigation.navigate('NuevoGasto', { expenseToEdit: expense })}
        />
        <Button title="Eliminar gasto" onPress={handleEliminar} color="#d32f2f" />
      </View>

      {/* Visor a pantalla completa al tocar el comprobante */}
      <Modal
        visible={isFullscreenVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsFullscreenVisible(false)}
      >
        <View style={styles.fullscreenBackdrop}>
          <Image
            source={{ uri: detailReceiptUrl }}
            style={styles.fullscreenImage}
            resizeMode="contain"
          />
          <View style={styles.closeButtonWrapper}>
            <Button
              title="Cerrar"
              onPress={() => setIsFullscreenVisible(false)}
              color="#fff"
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 4 },
  amount: { fontSize: 20, color: '#007AFF', marginBottom: 20 },
  label: { fontSize: 14, color: '#666', marginTop: 12 },
  value: { fontSize: 16, color: '#333' },
  receiptContainer: { marginTop: 8 },
  receiptActions: { gap: 8, marginTop: 12 },
  receiptImage: {
    width: '100%',
    height: 240,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#eee',
  },
  tapHint: {
    fontSize: 12,
    color: '#666',
    marginTop: 6,
  },
  buttonContainer: { marginTop: 30, gap: 10 },
  fullscreenBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    padding: 16,
  },
  fullscreenImage: {
    width: '100%',
    height: '80%',
  },
  closeButtonWrapper: {
    marginTop: 20,
    alignSelf: 'center',
    minWidth: 140,
  },
});