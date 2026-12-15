// Expone como estado React la conectividad actual observada por NetInfo.
import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { isInternetAvailable } from '../utils/network';

export function useNetworkStatus() {
  // Conserva el estado actual de conexión observado por NetInfo.
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    let isActive = true;

    isInternetAvailable().then((connected) => {
      if (isActive) setIsOnline(connected);
    });

    const unsubscribe = NetInfo.addEventListener(async (state) => {
      const connected = await isInternetAvailable(state);
      if (isActive) setIsOnline(connected);
    });

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, []);

  return isOnline;
}