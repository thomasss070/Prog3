import { useState, useCallback } from 'react';
import { Alert, Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { optimizeReceiptImage } from '../services/imageOptimizer';
 // Hook personalizado para manejar la selección de recibos, ya sea desde la galería o mediante la cámara, incluyendo permisos y optimización de imágenes
export function useReceiptPicker() {
  // URI de la imagen final procesada (o null si todavía no hay comprobante)
  const [receiptUri, setReceiptUri] = useState(null);
  // Indica si se está comprimiendo/optimizando una imagen en este momento
  const [isProcessing, setIsProcessing] = useState(false);
  // Controla la visibilidad del diálogo explicativo previo al permiso de cámara
  const [showPrePermission, setShowPrePermission] = useState(false);

  // Optimiza un asset (de cámara o galería), guarda su URI y actualiza el estado de procesamiento
  const processAsset = useCallback(async (asset) => {
    // Si no hay URI válida, no hace nada
    if (!asset?.uri) return null;

    setIsProcessing(true);
    try {
      // Comprime/ajusta la imagen manteniendo legibilidad y guarda la URI resultante
      const optimized = await optimizeReceiptImage(asset.uri, asset.width);
      setReceiptUri(optimized.uri);
      return optimized.uri;
    } finally {
      // Asegura que isProcessing vuelva a false aunque ocurra un error al optimizar
      setIsProcessing(false);
    }
  }, []);

  // Solicita permiso de galería, abre el selector de imágenes y procesa la foto elegida
  const pickFromGallery = useCallback(async () => {
    // Pide permiso para acceder a las fotos del dispositivo
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    // Si el usuario denegó el permiso, informa y ofrece ir a Ajustes si ya no se puede volver a preguntar
    if (!permission.granted) {
      Alert.alert(
        'Permiso de fotos denegado',
        permission.canAskAgain === false
          ? 'Habilitá el acceso a las fotos desde los ajustes del teléfono para elegir un comprobante.'
          : 'Necesitamos permiso para acceder a las fotos y adjuntar un comprobante.',
        [
          // Solo agrega el botón de Ajustes cuando el sistema bloqueó volver a pedir el permiso
          ...(permission.canAskAgain === false
            ? [
                {
                  text: 'Abrir ajustes',
                  onPress: () => Linking.openSettings(),
                },
              ]
            : []),
          { text: 'Cancelar', style: 'cancel' },
        ]
      );
      return null;
    }

    // Abre la galería del teléfono filtrando solo imágenes a máxima calidad inicial
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    // Si el usuario canceló o no vino ningún asset, corta el flujo
    if (result.canceled || !result.assets?.[0]) {
      return null;
    }

    // Optimiza y guarda la imagen seleccionada
    return processAsset(result.assets[0]);
  }, [processAsset]);

  // Abre la cámara del sistema (asumiendo permiso ya concedido) y procesa la foto tomada
  const openCameraAfterPermission = useCallback(async () => {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });

    // Si el usuario canceló la captura o no se devolvió una foto válida, retorna null
    if (result.canceled || !result.assets?.[0]) {
      return null;
    }

    // Optimiza y guarda la foto capturada
    return processAsset(result.assets[0]);
  }, [processAsset]);

  // Paso 1: abre el diálogo propio de "pre-permiso" antes de pedir permiso de cámara al SO
  const requestCaptureFlow = useCallback(() => {
    setShowPrePermission(true);
  }, []);

  // Cierra el diálogo propio de "pre-permiso" si el usuario cancela
  const cancelPrePermission = useCallback(() => {
    setShowPrePermission(false);
  }, []);

  // Paso 2: cierra el pre-permiso, pide el permiso real de cámara y abre la cámara o muestra alternativas
  const confirmPrePermissionAndCapture = useCallback(async () => {
    setShowPrePermission(false);

    // Solicita el permiso nativo de cámara del sistema operativo
    const { status, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();

    // Si se otorgó el permiso, abre directamente la cámara
    if (status === 'granted') {
      return openCameraAfterPermission();
    }

    // Si se denegó, ofrece elegir desde galería, abrir Ajustes (si aplica) o cancelar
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

  // Limpia el comprobante seleccionado actualmente
  const clearReceipt = useCallback(() => {
    setReceiptUri(null);
  }, []);

  // Expone los estados y acciones para que los consuma el componente de interfaz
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