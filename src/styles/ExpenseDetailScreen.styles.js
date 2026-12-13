import { StyleSheet } from 'react-native';

// Estilos exclusivos de la pantalla de detalle y su visor a pantalla completa.
export default StyleSheet.create({
  container: { flexGrow: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 4 },
  amount: { fontSize: 20, color: '#007AFF', marginBottom: 20 },
  label: { fontSize: 14, color: '#666', marginTop: 12 },
  value: { fontSize: 16, color: '#333' },
  receiptContainer: { marginTop: 8 },
  receiptActions: { gap: 8, marginTop: 12 },
  receiptImage: {
    width: '100%',
    height: 240,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#eee',
  },
  tapHint: {
    fontSize: 12,
    color: '#666',
    marginTop: 6,
  },
  buttonContainer: { marginTop: 30, gap: 10 },
  fullscreenBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    padding: 16,
  },
  fullscreenImage: {
    width: '100%',
    height: '80%',
  },
  closeButtonWrapper: {
    marginTop: 20,
    alignSelf: 'center',
    minWidth: 140,
  },
});
