// Centraliza la comprobación de conexión e internet para toda la aplicación.
import NetInfo from '@react-native-community/netinfo';
import { withTimeout } from './async';
 // Evalúa si hay conexión a internet disponible a partir del estado de red.
export async function isInternetAvailable(networkState = null) {
  try {
    const state = networkState || await withTimeout(NetInfo.fetch(), 2000);
    return (
      Boolean(state.isConnected) &&
      state.isInternetReachable !== false
    );
  } catch {
    return false;
  }
}
