import { useEffect } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { useTheme } from '@react-navigation/native';

export default function VoiceNotePlayer({ uri, label = 'Nota de voz' }) {
  const { colors } = useTheme();
  const player = useAudioPlayer(uri ?? null);
  const status = useAudioPlayerStatus(player);

  // Asegura que el audio salga por parlante y no quede bloqueado tras grabar
  useEffect(() => {
    if (!uri) return;
    setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    }).catch(() => {});
  }, [uri]);

  if (!uri) return null;

  const isPlaying = Boolean(status?.playing);
  const currentSec = Math.floor((status?.currentTime ?? 0));
  const durationSec = Math.floor((status?.duration ?? 0));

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
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <View style={styles.infoRow}>
        <Text style={[styles.title, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.time, { color: colors.text }]}>
          {currentSec}s{durationSec > 0 ? ` / ${durationSec}s` : ''}
        </Text>
      </View>

      <Button
        title={isPlaying ? 'Pausar audio' : 'Escuchar audio'}
        onPress={handleTogglePlay}
      />
    </View>
  );
}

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