import { useEffect } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { useTheme } from '@react-navigation/native';

<<<<<<< HEAD
// Reproductor para escuchar o pausar una nota de voz
export default function VoiceNotePlayer({ uri, label = 'Nota de voz' }) {
  const { colors } = useTheme(); 
  const player = useAudioPlayer(uri ?? null); 
=======
// Reproductor visual para escuchar o pausar una nota de voz guardada
export default function VoiceNotePlayer({ uri, label = 'Nota de voz' }) {
  // Colores activos del tema de navegación (soporte claro/oscuro)
  const { colors } = useTheme();
  // Crea la instancia del reproductor vinculada a la URI del audio (o null si aún no hay)
  const player = useAudioPlayer(uri ?? null);
  // Suscribe el componente a los cambios de estado de reproducción (playing, currentTime, duration)
>>>>>>> 9ec21fd7d4dfcea6d823fccc2af29cf3e79061fb
  const status = useAudioPlayerStatus(player);
  useEffect(() => { // Configura el audio cuando hay una nota
    if (!uri) return;
    setAudioModeAsync({ // Configura el modo de audio
      playsInSilentMode: true, // Suena aunque esté en silencio
      allowsRecording: false, // Desactiva el modo grabación
    }).catch(() => {});
  }, [uri]);
  if (!uri) return null; // Sin audio, no muestra nada 

<<<<<<< HEAD
  // Variables derivadas del estado de reproducción
  const isPlaying = Boolean(status?.playing); // ¿Está sonando?
  const currentSec = Math.floor((status?.currentTime ?? 0)); // Segundo actual
  const durationSec = Math.floor((status?.duration ?? 0)); // Duración total
  const handleTogglePlay = async () => { // Reproduce o pausa
   // pausa la reproducción si ya está sonando, o la inicia si está pausada. Si terminó, vuelve al inicio antes de reproducir
=======
  // Si no hay URI de audio, no renderiza nada
  if (!uri) return null;

  // Estados derivados para la interfaz y el control de reproducción
  const isPlaying = Boolean(status?.playing);
  const currentSec = Math.floor((status?.currentTime ?? 0));
  const durationSec = Math.floor((status?.duration ?? 0));

  // Alterna entre pausar y reproducir; si el audio ya terminó, rebobina a 0 antes de iniciar
  const handleTogglePlay = async () => {
    // Pausa la reproducción o vuelve al inicio al terminar el audio.
>>>>>>> 9ec21fd7d4dfcea6d823fccc2af29cf3e79061fb
    try {
      if (isPlaying) {
        player.pause(); // 
        return;
      }
      if (
        status?.duration > 0 && 
        status?.currentTime >= status.duration - 0.15  
      ) {
        await player.seekTo(0); // Si terminó, vuelve al inicio
      }
      player.play(); 
    } catch (e) {
      console.error('Error al reproducir nota de voz:', e);
    }
  };
  return (
    // Contenedor con colores adaptados al tema actual
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
<<<<<<< HEAD
      {/* Título y contador */}
=======
      {/* Fila superior con el título de la nota y el contador en segundos */}
>>>>>>> 9ec21fd7d4dfcea6d823fccc2af29cf3e79061fb
      <View style={styles.infoRow}>
        <Text style={[styles.title, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.time, { color: colors.text }]}>
          {currentSec}s{durationSec > 0 ? ` / ${durationSec}s` : ''}
        </Text>
      </View>
<<<<<<< HEAD
      {/* Botón de reproducir o pausar */}
=======

      {/* Botón principal para pausar o reproducir el audio */}
>>>>>>> 9ec21fd7d4dfcea6d823fccc2af29cf3e79061fb
      <Button
        title={isPlaying ? 'Pausar audio' : 'Escuchar audio'}
        onPress={handleTogglePlay}
      />
    </View>
  );
}

// Estilos del reproductor de nota de voz
const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 8,
    marginTop: 6,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  time: {
    fontSize: 13,
  },
});