import { useCallback, useEffect, useState } from 'react';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

// Hook personalizado para gestionar permisos, estado del grabador, inicio/detención y URI de notas de voz
export function useVoiceNoteRecorder() {
  // Instancia del grabador configurada con preset de alta calidad de expo-audio
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  // Estado reactivo del grabador (por ejemplo: si está grabando y duración acumulada)
  const recorderState = useAudioRecorderState(recorder);

  // Indica si el hardware/módulo de grabación está disponible en el dispositivo
  const [isAvailable, setIsAvailable] = useState(true);
  // URI del archivo de audio grabado (o null si no hay nota de voz guardada)
  const [voiceNoteUri, setVoiceNoteUri] = useState(null);
  // Controla si se muestra el modal/aviso previo a pedir el permiso nativo de micrófono
  const [showMicPrePermission, setShowMicPrePermission] = useState(false);
  // Mensaje informativo o de error para mostrar al usuario en la UI
  const [statusMessage, setStatusMessage] = useState('');
  // Indica si hay una operación asíncrona en curso (pedir permiso, preparar o detener grabación)
  const [isBusy, setIsBusy] = useState(false);

  // Comprueba al montar si AudioModule existe y responde sin lanzar excepciones
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        // Verifica que el módulo y el método de consulta de permisos estén disponibles
        if (!AudioModule || typeof AudioModule.getRecordingPermissionsAsync !== 'function') {
          if (mounted) {
            setIsAvailable(false);
            setStatusMessage('La grabación de audio no está disponible en este dispositivo.');
          }
          return;
        }
        await AudioModule.getRecordingPermissionsAsync();
      } catch (error) {
        // Si falla la consulta (ej. entorno sin soporte de audio), marca el micrófono como no disponible
        if (mounted) {
          setIsAvailable(false);
          setStatusMessage('Micrófono no disponible en este dispositivo.');
        }
      }
    })();

    // Evita actualizar estados en un componente ya desmontado
    return () => {
      mounted = false;
    };
  }, []);

  // Paso 1 del flujo just-in-time: valida disponibilidad y abre el diálogo explicativo previo
  const requestRecordingFlow = useCallback(() => {
    if (!isAvailable) {
      setStatusMessage('El micrófono no está disponible en este dispositivo.');
      return;
    }
    setStatusMessage('');
    setShowMicPrePermission(true);
  }, [isAvailable]);

  // Cierra el diálogo previo si el usuario cancela y deja un mensaje aclaratorio
  const cancelMicPrePermission = useCallback(() => {
    setShowMicPrePermission(false);
    setStatusMessage('Se canceló el acceso al micrófono. Podés guardar el gasto sin nota de voz.');
  }, []);

  // Paso 2 del flujo just-in-time: solicita permiso al SO, configura el modo de audio y empieza a grabar
  const confirmMicPrePermissionAndStart = useCallback(async () => {
    setIsBusy(true);
    setStatusMessage('');

    try {
      // Solicita el permiso nativo del micrófono al sistema operativo
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setStatusMessage(
          permission.canAskAgain === false
            ? 'Permiso de micrófono denegado. Habilitalo desde los ajustes del teléfono o guardá el gasto sin audio.'
            : 'Permiso de micrófono denegado. Podés volver a intentarlo o guardar el gasto sin audio.'
        );
        return;
      }

      // Habilita grabación y reproducción aun con el teléfono en silencio
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });

      // Limpia cualquier grabación previa antes de preparar una nueva
      setVoiceNoteUri(null);
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      setStatusMessage(
        'No se pudo iniciar la grabación. Verificá que el micrófono esté disponible.'
      );
    } finally {
      // Cierra el aviso previo y libera el estado de ocupado pase lo que pase
      setShowMicPrePermission(false);
      setIsBusy(false);
    }
  }, [recorder]);

  // Detiene la grabación actual, guarda la URI generada y devuelve el modo de audio a solo reproducción
  const stopRecording = useCallback(async () => {
    setIsBusy(true);
    try {
      await recorder.stop();
      const uri = recorder.uri ?? null;
      setVoiceNoteUri(uri);
      // Desactiva allowsRecording al terminar para dejar el modo de audio limpio
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      });
      return uri;
    } catch (error) {
      setStatusMessage('Ocurrió un error al detener la grabación.');
      return null;
    } finally {
      setIsBusy(false);
    }
  }, [recorder]);

  // Borra la nota de voz actual y limpia el mensaje de estado
  const clearVoiceNote = useCallback(() => {
    setVoiceNoteUri(null);
    setStatusMessage('');
  }, []);

  // Expone los estados derivados y acciones para que los consuma la pantalla o formulario
  return {
    isAvailable,
    isRecording: Boolean(recorderState?.isRecording),
    durationMillis: recorderState?.durationMillis ?? 0,
    voiceNoteUri,
    showMicPrePermission,
    statusMessage,
    isBusy,
    requestRecordingFlow,
    cancelMicPrePermission,
    confirmMicPrePermissionAndStart,
    stopRecording,
    clearVoiceNote,
  };
}