import { View, Text, StyleSheet, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@react-navigation/native';
import { CATEGORY_STYLES } from '../data/categories';
import { getReceiptImageUrl } from '../services/cloudinary';
 // Componente que representa un gasto individual en la lista de gastos, mostrando descripción, monto, categoría y miniatura del comprobante si existe.
export default function ExpenseItem({ description, amount, category, receiptUrl }) {
  // Resuelve el icono y el color según la categoría del gasto.
  const { colors } = useTheme();
  const { icon, color } = CATEGORY_STYLES[category] || { icon: 'pricetag', color: '#999' };

  // Genera la miniatura desde Cloudinary (w_200,q_auto) solo si existe receiptUrl
  const thumbnailUrl = receiptUrl ? getReceiptImageUrl(receiptUrl, 200) : null;

  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <Ionicons name={icon} size={24} color={color} />
      <Text style={[styles.description, { color: colors.text }]}>{description}</Text>

      {/* Indicador y miniatura reducida para gastos con comprobante */}
      {thumbnailUrl ? (
        <View style={styles.receiptBox}>
          <Image
            source={{ uri: thumbnailUrl }}
            style={[styles.thumbnail, { borderColor: colors.border }]}
            resizeMode="cover"
          />
        </View>
      ) : null}

      <Text style={[styles.amount, { color }]}>${amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 8,
  },
  description: { flex: 1, fontSize: 16, marginLeft: 4 },
  receiptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  clipIcon: {
    fontSize: 14,
  },
  thumbnail: {
    width: 40,
    height: 40,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: '#eee',
  },
  amount: { fontSize: 16, fontWeight: '600' },
});