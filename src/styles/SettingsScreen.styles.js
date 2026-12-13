import { StyleSheet } from 'react-native';

// Estilos de las preferencias y la vinculación de la cuenta.
export default StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  label: { fontSize: 16 },
  reminderSection: {
    marginTop: 16,
  },
  accountSection: {
    marginTop: 28,
    gap: 12,
  },
  accountTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  accountMessage: {
    fontSize: 14,
    lineHeight: 20,
  },
  accountInput: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
  },
});
