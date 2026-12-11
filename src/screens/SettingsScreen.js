import { useEffect, useState } from 'react';
import {
  ScrollView,
  View,
  Text,
  Switch,
  StyleSheet,
  TextInput,
  Button,
  Alert,
} from 'react-native';
import { useTheme } from '@react-navigation/native';
import {
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
} from 'firebase/auth';
import { useSettings } from '../context/settingsContext';
import DailyReminderButton from '../components/DailyReminderButton';
import { auth, ensureAnonymousUser } from '../services/firebase';

export default function SettingsScreen() {
  const { settings, updateSetting } = useSettings();
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAccountLinked, setIsAccountLinked] = useState(false);
  const [isLinkingAccount, setIsLinkingAccount] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setIsAccountLinked(Boolean(user && !user.isAnonymous));
    });
    return unsubscribe;
  }, []);

  const handleLinkAccount = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || password.length < 6) {
      Alert.alert(
        'Datos incompletos',
        'Ingresá un email válido y una contraseña de al menos 6 caracteres.'
      );
      return;
    }

    setIsLinkingAccount(true);
    try {
      const user = auth.currentUser || (await ensureAnonymousUser());
      if (!user.isAnonymous) {
        setIsAccountLinked(true);
        return;
      }

      const credential = EmailAuthProvider.credential(normalizedEmail, password);
      await linkWithCredential(user, credential);
      setPassword('');
      Alert.alert(
        'Cuenta vinculada',
        'Podés iniciar sesión con este email y contraseña en la PWA. Tus gastos conservaron su identidad.'
      );
    } catch (error) {
      const message =
        error?.code === 'auth/email-already-in-use'
          ? 'Ese email ya pertenece a otra cuenta. Si iniciás sesión con ella, los gastos de este usuario anónimo no se trasladarán automáticamente.'
          : error?.message || 'No se pudo vincular la cuenta.';
      Alert.alert('No se pudo vincular la cuenta', message);
    } finally {
      setIsLinkingAccount(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.title, { color: colors.text }]}>Configuración</Text>

      <View style={[styles.row, { borderBottomColor: colors.border }]}>
        <Text style={[styles.label, { color: colors.text }]}>Notificaciones</Text>
        <Switch
          value={settings.notifications}
          onValueChange={(value) => updateSetting('notifications', value)}
        />
      </View>

      <View style={[styles.row, { borderBottomColor: colors.border }]}>
        <Text style={[styles.label, { color: colors.text }]}>Modo oscuro</Text>
        <Switch
          value={settings.darkMode}
          onValueChange={(value) => updateSetting('darkMode', value)}
        />
      </View>

      <View style={styles.reminderSection}>
        <DailyReminderButton hour={21} minute={0} />
      </View>

      <View style={styles.accountSection}>
        <Text style={[styles.accountTitle, { color: colors.text }]}>
          Compartir con la PWA
        </Text>
        {isAccountLinked ? (
          <Text style={[styles.accountMessage, { color: colors.text }]}>
            La cuenta ya está vinculada. Usá el mismo email y contraseña en la PWA.
          </Text>
        ) : (
          <>
            <Text style={[styles.accountMessage, { color: colors.text }]}>
              Vinculá este usuario anónimo para conservar sus gastos y abrirlos en la PWA.
            </Text>
            <TextInput
              style={[styles.accountInput, { color: colors.text, borderColor: colors.border }]}
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor={colors.text}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              editable={!isLinkingAccount}
            />
            <TextInput
              style={[styles.accountInput, { color: colors.text, borderColor: colors.border }]}
              value={password}
              onChangeText={setPassword}
              placeholder="Contraseña (mínimo 6 caracteres)"
              placeholderTextColor={colors.text}
              secureTextEntry
              autoComplete="new-password"
              editable={!isLinkingAccount}
            />
            <Button
              title={isLinkingAccount ? 'Vinculando…' : 'Vincular cuenta'}
              onPress={handleLinkAccount}
              disabled={isLinkingAccount}
            />
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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