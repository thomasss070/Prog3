//pantalla de detalle de un gasto, con opción de ver comprobante a pantalla completa y reproducir nota de voz si existe.
import { useState } from 'react';
import {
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
import styles from '../styles/ExpenseDetailScreen.styles';

export default function ExpenseDetailScreen({ route, navigation }) {
  // Estado compartido y tema visual utilizados por la pantalla de detalle.
  const { expenses, removeExpense, updateExpense } = useExpenses();
  const { colors } = useTheme();
  const [isFullscreenVisible, setIsFullscreenVisible] = useState(false);
  const [isRemovingReceipt, setIsRemovingReceipt] = useState(false);

  // La navegación pasa el id para que el detalle siempre lea el estado actual.
  const expense = expenses.find((e) => e.id === route.params.id);

  // Si el gasto ya no existe, por ejemplo justo después de eliminarlo.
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
    // Confirma la acción antes de retirar el comprobante del gasto.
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
    // Solicita confirmación y vuelve al listado después de eliminar.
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
    // El contenido desplazable permite consultar todo el detalle en pantallas pequeñas.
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
