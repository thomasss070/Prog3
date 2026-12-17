// Hooks de React: useRef guarda una referencia y useState guarda estados
import { useRef, useState } from 'react';
// Componentes y utilidades de React Native
import {
  StyleSheet,
  Text,
  View,
  Button,
  Modal,
  Pressable,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
// Vista de cámara y hook de permisos de Expo
import { CameraView, useCameraPermissions } from 'expo-camera';

// Modal que abre la cámara para fotografiar un comprobante
export default function ReceiptCameraModal({
  visible,          // estado
  onClose,          // Función para cerrar el modal
  onCapturePhoto,   // Función que recibe la foto tomada
}) {7

 // Referencia a la cámara, estado de permisos y estados de control de la cámara
  const cameraRef = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);

  // Reinicia los estados y cierra el modal
  const handleClose = () => {
    setIsCameraReady(false);
    setIsTakingPhoto(false);
    onClose();
  };

  // Pide el permiso de cámara
  const handleRequestCameraPermission = async () => {
    try {
      const res = await requestPermission(); // Pide el permiso de cámara y espera la respuesta
      // Si fue rechazado y no se puede volver a preguntar, ofrece ir a Ajustes
      if (res && !res.granted && !res.canAskAgain) {
        Alert.alert(
          'Permiso de cámara bloqueado',
          'Habilitá el permiso de cámara para ExpenseTracker desde los Ajustes del teléfono.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Abrir Ajustes', onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch {
      // Avisa si falla el pedido de permiso
      Alert.alert('Error', 'No se pudo solicitar el permiso de cámara.');
    }
  };

  // Saca la foto del comprobante
  const handleTakePhoto = async () => {
    // Corta si la cámara no está lista o ya hay una foto en curso
    if (!cameraRef.current || !isCameraReady || isTakingPhoto) return;

    try {
      // Bloquea el botón para evitar fotos repetidas
      setIsTakingPhoto(true);
      // Toma la foto con calidad 0.8 (el máximo es 1)
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });

      // Si la foto fue tomada correctamente, la pasa al callback:q es 
      //  y cierra el modal
      if (photo?.uri) {
        await onCapturePhoto(photo);
        handleClose();
      }
    } catch (error) {
      // Registra el error y avisa al usuario
      console.error('Error al capturar o procesar el comprobante:', error);
      Alert.alert(
        'Error al capturar',
        'No se pudo capturar o procesar la foto del comprobante. Podés volver a intentarlo.'
      );
    } finally {
      // Vuelve a habilitar el botón, haya salido bien o mal
      setIsTakingPhoto(false); 
    }
  };
  return (
    <Modal
      visible={Boolean(visible)}
      animationType="none"
      onRequestClose={handleClose}
    >
      <View style={styles.root}>
        {/* Si el modal no está visible no renderiza contenido; si permission es null, muestra carga inicial */}
        {!visible ? null : !permission ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#fff" />
            <Text style={styles.permissionText}>Verificando permiso de cámara...</Text>
          </View>
        ) : !permission.granted ? (
          /* Pantalla alternativa cuando el permiso de cámara todavía no fue concedido */
          <View style={styles.permissionBox}>
            <Text style={styles.permissionTitle}>Permiso de cámara requerido</Text>
            <Text style={styles.permissionText}>
              Necesitamos acceso a la cámara para encuadrar el comprobante dentro del recuadro guía.
            </Text>
            <View style={styles.permissionButtons}>
              <Button title="Cancelar" onPress={handleClose} color="#777" />
              <Button title="Conceder permiso" onPress={handleRequestCameraPermission} />
            </View>
          </View>
        ) : (
          /* Vista principal de cámara trasera con recuadro guía y botón disparador */
          <View style={styles.cameraContainer}>
            <CameraView
              ref={cameraRef}
              style={styles.cameraLayer}
              facing="back"
              onCameraReady={() => setIsCameraReady(true)}
              onMountError={() =>
                Alert.alert(
                  'Error de cámara',
                  'No se pudo iniciar la vista previa de la cámara en este dispositivo.'
                )
              }
            />

            {/* Capa superpuesta de controles; pointerEvents="box-none" deja pasar toques a hijos interactivos */}
            <View style={styles.overlay} pointerEvents="box-none">
              {/* Barra superior con botón Cerrar e indicador de estado de la cámara */}
              <View style={styles.topBar}>
                <Pressable style={styles.smallBtn} onPress={handleClose}>
                  <Text style={styles.smallBtnText}>Cerrar</Text>
                </Pressable>
                <Text style={styles.statusText}>
                  {isCameraReady ? 'Cámara lista' : 'Iniciando cámara...'}
                </Text>
              </View>

              {/* Recuadro guía central; pointerEvents="none" evita bloquear toques sobre la cámara */}
              <View style={styles.guideContainer} pointerEvents="none">
                <Text style={styles.guideHint}>
                  Alineá el ticket o factura dentro del recuadro
                </Text>
                <View style={styles.guideFrame} />
              </View>

              {/* Barra inferior con el botón disparador (shutter) */}
              <View style={styles.bottomBar}>
                <Pressable
                  style={[
                    styles.shutterButton,
                    (!isCameraReady || isTakingPhoto) && styles.shutterDisabled,
                  ]}
                  onPress={handleTakePhoto}
                  disabled={!isCameraReady || isTakingPhoto}
                >
                  {isTakingPhoto ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <View style={styles.shutterInner} />
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  permissionBox: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  permissionTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  permissionText: {
    color: '#ddd',
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  permissionButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    marginTop: 8,
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#000',
  },
   cameraLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
    padding: 20,
    paddingTop: 48,
    paddingBottom: 36,
    backgroundColor: 'transparent',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  smallBtn: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  smallBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  statusText: {
    color: '#fff',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    fontSize: 12,
  },
  guideContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  guideHint: {
    color: '#fff',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    fontSize: 13,
    textAlign: 'center',
  },
  guideFrame: {
    width: '86%',
    height: 360,
    borderWidth: 2,
    borderColor: '#00E676',
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  bottomBar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterButton: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#fff',
  },
  shutterDisabled: {
    opacity: 0.5,
  },
});