import { useState, useCallback } from 'react';
import { Alert, Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { optimizeReceiptImage } from '../services/imageOptimizer';
 // Hook personalizado para manejar la selección de recibos, ya sea desde la galería o mediante la cámara, incluyendo permisos y optimización de imágenes
export function useReceiptPicker() {
  // Estado compartido por cámara, galería, permisos y vista previa.
  const [receiptUri, setReceiptUri] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPrePermission, setShowPrePermission] = useState(false);

  const processAsset = useCallback(async (asset) => {
    if (!asset?.uri) return null;
    setIsProcessing(true);
    try {
      const optimized = await optimizeReceiptImage(asset.uri, asset.width);
      setReceiptUri(optimized.uri);
      return optimized.uri;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const pickFromGallery = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (result.canceled || !result.assets?.[0]) {
      return null;
    }

    return processAsset(result.assets[0]);
  }, [processAsset]);

  const openCameraAfterPermission = useCallback(async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    if (result.canceled || !result.assets?.[0]) {
      return null;
    }

    return processAsset(result.assets[0]);
  }, [processAsset]);

  // Paso 1 al tocar "Fotografiar comprobante": muestra el Pre-Permission Dialog propio
  const requestCaptureFlow = useCallback(() => {
    setShowPrePermission(true);
  }, []);

  const cancelPrePermission = useCallback(() => {
    setShowPrePermission(false);
  }, []);

  // Paso 2: recién tras confirmar en el Pre-Permission Dialog se pide el permiso del sistema
  const confirmPrePermissionAndCapture = useCallback(async () => {
    setShowPrePermission(false);

    const { status, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();

    if (status === 'granted') {
      return openCameraAfterPermission();
    }

    Alert.alert(
      'Permiso de cámara denegado',
      'Podés elegir el comprobante desde tu galería o habilitar la cámara en los ajustes del teléfono.',
      [
        {
          text: 'Elegir de la galería',
          onPress: () => {
            pickFromGallery();
          },
        },
        ...(canAskAgain === false
          ? [
              {
                text: 'Abrir ajustes',
                onPress: () => {
                  Linking.openSettings();
                },
              },
            ]
          : []),
        { text: 'Cancelar', style: 'cancel' },
      ]
    );

    return null;
  }, [openCameraAfterPermission, pickFromGallery]);

  const clearReceipt = useCallback(() => {
    setReceiptUri(null);
  }, []);

  return {
    receiptUri,
    setReceiptUri,
    isProcessing,
    processCapturedPhoto: processAsset,
    showPrePermission,
    requestCaptureFlow,
    cancelPrePermission,
    confirmPrePermissionAndCapture,
    pickFromGallery,
    clearReceipt,
  };
}