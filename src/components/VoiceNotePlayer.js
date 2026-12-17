import { useEffect } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { useTheme } from '@react-navigation/native';

// Reproductor para escuchar o pausar una nota de voz
export default function VoiceNotePlayer({ uri, label = 'Nota de voz' }) {
  const { colors } = useTheme(); 
  const player = useAudioPlayer(uri ?? null); 
  const status = useAudioPlayerStatus(player);
  useEffect(() => { // Configura el audio cuando hay una nota
    if (!uri) return;
    setAudioModeAsync({ // Configura el modo de audio
      playsInSilentMode: true, // Suena aunque esté en silencio
      allowsRecording: false, // Desactiva el modo grabación
    }).catch(() => {});
  }, [uri]);
  if (!uri) return null; // Sin audio, no muestra nada 

  // Variables derivadas del estado de reproducción
  const isPlaying = Boolean(status?.playing); // ¿Está sonando?
  const currentSec = Math.floor((status?.currentTime ?? 0)); // Segundo actual
  const durationSec = Math.floor((status?.duration ?? 0)); // Duración total
  const handleTogglePlay = async () => { // Reproduce o pausa
   // pausa la reproducción si ya está sonando, o la inicia si está pausada. Si terminó, vuelve al inicio antes de reproducir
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
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {/* Título y contador */}
      <View style={styles.infoRow}>
        <Text style={[styles.title, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.time, { color: colors.text }]}>
          {currentSec}s{durationSec > 0 ? ` / ${durationSec}s` : ''}
        </Text>
      </View>
      {/* Botón de reproducir o pausar */}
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