// Administra la sesión anónima de Firebase y reintenta autenticarse al volver internet.
import { useCallback, useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, ensureAnonymousUser } from '../services/firebase';
import { withTimeout } from '../utils/async';
import { isInternetAvailable } from '../utils/network';

export function useAuth() {
  const [userId, setUserId] = useState(auth.currentUser?.uid || null);
  const [isLoaded, setIsLoaded] = useState(Boolean(auth.currentUser));

  const ensureUser = useCallback(async () => {
    const user =
      auth.currentUser ||
      (await withTimeout(ensureAnonymousUser(), 2500));

    if (user?.uid) {
      setUserId(user.uid);
      setIsLoaded(true);
      return user.uid;
    }

    return null;
  }, []);

  useEffect(() => {
    let isActive = true;
    let isInitializing = false;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!isActive) return;
      setUserId(user?.uid || null);
      if (user) setIsLoaded(true);
    });

    const initialize = async () => {
      if (!isActive || isInitializing) return;
      isInitializing = true;

      try {
        await ensureUser();
      } catch (error) {
        console.error('Error al iniciar sesion anonima:', error);
        if (isActive) setIsLoaded(true);
      } finally {
        isInitializing = false;
      }
    };

    initialize();

    const unsubscribeNetwork = NetInfo.addEventListener(async (state) => {
      if (await isInternetAvailable(state)) {
        initialize();
      }
    });

    return () => {
      isActive = false;
      unsubscribeAuth();
      unsubscribeNetwork();
    };
  }, [ensureUser]);

  return { userId, isLoaded, ensureUser };
}
