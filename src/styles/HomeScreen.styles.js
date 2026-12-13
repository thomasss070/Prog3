import { StyleSheet } from 'react-native';

// Estilos exclusivos de la pantalla inicial y su resumen.
export default StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#fff',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 20,
    marginBottom: 10,
  },
  description: {
    fontSize: 16,
    textAlign: 'center',
    color: '#666',
  },
  emptyMessage: { color: '#666', fontSize: 16, textAlign: 'center' },
  summary: { alignItems: 'center', marginVertical: 16 },
  summaryText: { fontSize: 16, fontWeight: '600', marginVertical: 4 },
  buttonContainer: {
    width: '100%',
    paddingHorizontal: 20,
  },
});
