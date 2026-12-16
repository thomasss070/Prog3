import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import StackNavigator from './src/navigation/StackNavigator';
import { ExpensesProvider, useExpenses } from './src/context/ExpensesContext';
import { SettingsProvider, useSettings } from './src/context/settingsContext';
import OfflineBanner from './src/components/OfflineBanner';
 
function AppContent() {
  const { isLoaded: expensesLoaded } = useExpenses(); // Se espera a que los gastos se carguen antes de mostrar la navegación.
  const { settings, isLoaded: settingsLoaded } = useSettings(); 
 // Se espera a que los ajustes se carguen antes de mostrar la navegación, para aplicar el tema correcto.
  if (!expensesLoaded || !settingsLoaded) { 
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}> 
        <ActivityIndicator size="large" color="#007AFF" /> 
      </View>
    );
  }

  return (
    <View 
      style={{
        flex: 1,
        backgroundColor: settings.darkMode ? DarkTheme.colors.background : DefaultTheme.colors.background, 
      }}
    >
      <OfflineBanner /> 
      <NavigationContainer theme={settings.darkMode ? DarkTheme : DefaultTheme}>
        <StackNavigator /> 
      </NavigationContainer> 
    </View>
  );
}
 
export default function App() {
  return (
    <SettingsProvider>
      <ExpensesProvider>
        <AppContent />
      </ExpensesProvider>
    </SettingsProvider>
  );
}
/*`App.js` envuelve la aplicación con los contextos de ajustes y gastos,
 espera a que terminen de cargar y después muestra la navegación. Así, 
 las pantallas consultan un estado compartido sin conectarse directamente a la base de datos.” */