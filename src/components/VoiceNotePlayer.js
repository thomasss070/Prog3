import { useEffect } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { useTheme } from '@react-navigation/native';

// Reproductor visual para escuchar o pausar una nota de voz guardada
export default function VoiceNotePlayer({ uri, label = 'Nota de voz' }) {
  // Colores activos del tema de navegación (soporte claro/oscuro)
  const { colors } = useTheme();
  // Crea la instancia del reproductor vinculada a la URI del audio (o null si aún no hay)
  const player = useAudioPlayer(uri ?? null);
  // Suscribe el componente a los cambios de estado de reproducción (playing, currentTime, duration)
  const status = useAudioPlayerStatus(player);

  // Asegura que el audio salga por parlante y no quede bloqueado tras grabar
  useEffect(() => {
    if (!uri) return;
    setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    }).catch(() => {});
  }, [uri]);

  // Si no hay URI de audio, no renderiza nada
  if (!uri) return null;

  // Estados derivados para la interfaz y el control de reproducción
  const isPlaying = Boolean(status?.playing);
  const currentSec = Math.floor((status?.currentTime ?? 0));
  const durationSec = Math.floor((status?.duration ?? 0));

  // Alterna entre pausar y reproducir; si el audio ya terminó, rebobina a 0 antes de iniciar
  const handleTogglePlay = async () => {
    // Pausa la reproducción o vuelve al inicio al terminar el audio.
    try {
      if (isPlaying) {
        player.pause();
        return;
      }

      // Si llegó al final (o muy cerca), vuelve al inicio antes de reproducir
      if (
        status?.duration > 0 &&
        status?.currentTime >= status.duration - 0.15
      ) {
        await player.seekTo(0);
      }

      player.play();
    } catch (e) {
      console.error('Error al reproducir nota de voz:', e);
    }
  };

  return (
    // Contenedor con colores adaptados al tema actual
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {/* Fila superior con el título de la nota y el contador en segundos */}
      <View style={styles.infoRow}>
        <Text style={[styles.title, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.time, { color: colors.text }]}>
          {currentSec}s{durationSec > 0 ? ` / ${durationSec}s` : ''}
        </Text>
      </View>

      {/* Botón principal para pausar o reproducir el audio */}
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