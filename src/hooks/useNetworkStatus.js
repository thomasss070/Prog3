import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';

export function useNetworkStatus() {
  // Conserva el estado actual de conexión observado por NetInfo.
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    NetInfo.fetch().then((state) => {
      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      setIsOnline(connected);
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      setIsOnline(connected);
    });

    return () => unsubscribe();
  }, []);

  return isOnline;
}