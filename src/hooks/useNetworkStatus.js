// Expone como estado React la conectividad actual observada por NetInfo.
import { useEffect, useState } from 'react';
// Escucha cambios en el estado de red del dispositivo (Wi-Fi, datos móviles, sin conexión).
import NetInfo from '@react-native-community/netinfo';
// Evalúa si hay conexión a internet disponible a partir del estado de red.
import { isInternetAvailable } from '../utils/network';

// Hook que devuelve un booleano indicando si el dispositivo tiene conexión a internet.
export function useNetworkStatus() {
  // Conserva el estado actual de conexión observado por NetInfo (inicia en true optimista).
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    // Evita actualizar el estado si el componente que usa el hook ya se desmontó.
    let isActive = true;

    // Consulta el estado inicial de conectividad al montar el hook.
    isInternetAvailable().then((connected) => {
      if (isActive) setIsOnline(connected);
    });

    // Suscribe a cambios de red y actualiza `isOnline` cada vez que cambia el estado.
    const unsubscribe = NetInfo.addEventListener(async (state) => {
      const connected = await isInternetAvailable(state);
      if (isActive) setIsOnline(connected);
    });

    // Limpia la bandera y desuscribe el listener al desmontar.
    return () => {
      isActive = false;
      unsubscribe();
    };
  }, []);

  return isOnline;
}