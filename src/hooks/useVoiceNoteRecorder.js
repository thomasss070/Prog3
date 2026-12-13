import { useCallback, useEffect, useState } from 'react';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

export function useVoiceNoteRecorder() {
  // Administra el permiso, preparación y resultado de una grabación.
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  const [isAvailable, setIsAvailable] = useState(true);
  const [voiceNoteUri, setVoiceNoteUri] = useState(null);
  const [showMicPrePermission, setShowMicPrePermission] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  // Verifica si el módulo de audio / permiso actual responde sin lanzar excepciones
  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        if (!AudioModule || typeof AudioModule.getRecordingPermissionsAsync !== 'function') {
          if (mounted) {
            setIsAvailable(false);
            setStatusMessage('La grabación de audio no está disponible en este dispositivo.');
          }
          return;
        }
        await AudioModule.getRecordingPermissionsAsync();
      } catch (error) {
        if (mounted) {
          setIsAvailable(false);
          setStatusMessage('Micrófono no disponible en este dispositivo.');
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Paso 1 del flujo just-in-time: muestra explicación antes de pedir permiso al SO
  const requestRecordingFlow = useCallback(() => {
    if (!isAvailable) {
      setStatusMessage('El micrófono no está disponible en este dispositivo.');
      return;
    }
    setStatusMessage('');
    setShowMicPrePermission(true);
  }, [isAvailable]);

  const cancelMicPrePermission = useCallback(() => {
    setShowMicPrePermission(false);
    setStatusMessage('Se canceló el acceso al micrófono. Podés guardar el gasto sin nota de voz.');
  }, []);

  // Paso 2 del flujo just-in-time: pide permiso al SO e inicia la grabación si es concedido
  const confirmMicPrePermissionAndStart = useCallback(async () => {
    setShowMicPrePermission(false);
    setIsBusy(true);
    setStatusMessage('');

    try {
      const current = await AudioModule.getRecordingPermissionsAsync();
      let granted = Boolean(current?.granted);

      if (!granted) {
        const requested = await AudioModule.requestRecordingPermissionsAsync();
        granted = Boolean(requested?.granted);
      }

      if (!granted) {
        setStatusMessage(
          'Permiso de micrófono denegado. Podés habilitarlo en ajustes o guardar el gasto sin audio.'
        );
        return;
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });

      setVoiceNoteUri(null);
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      setStatusMessage(
        'No se pudo iniciar la grabación. Verificá que el micrófono esté disponible.'
      );
    } finally {
      setIsBusy(false);
    }
  }, [recorder]);

  const stopRecording = useCallback(async () => {
    setIsBusy(true);
    try {
      await recorder.stop();
      const uri = recorder.uri ?? null;
      setVoiceNoteUri(uri);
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

  const clearVoiceNote = useCallback(() => {
    setVoiceNoteUri(null);
    setStatusMessage('');
  }, []);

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