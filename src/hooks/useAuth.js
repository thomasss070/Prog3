import { useCallback, useEffect, useState } from 'react';
// Escucha cambios en el estado de conectividad de red del dispositivo.
import NetInfo from '@react-native-community/netinfo';
// Suscriptor de Firebase Auth para detectar cambios de sesión (inicio, cierre o restauración).
import { onAuthStateChanged } from 'firebase/auth';
// Instancia de Auth y helper que garantiza o crea un usuario anónimo único.
import { auth, ensureAnonymousUser } from '../services/firebase';
// Limita el tiempo de espera de promesas para no bloquear el arranque sin red.
import { withTimeout } from '../utils/async';
// Verifica si existe conexión a internet efectiva según el estado de red.
import { isInternetAvailable } from '../utils/network';

// Hook que maneja la sesión del usuario
export function useAuth() {
  // userId: identificador del usuario (null si no hay)
  const [userId, setUserId] = useState(auth.currentUser?.uid || null);
  // isLoaded: indica si ya terminó la carga inicial
  const [isLoaded, setIsLoaded] = useState(Boolean(auth.currentUser));

  // Se asegura de que haya un usuario y devuelve su UID
  const ensureUser = useCallback(async () => {
    // Usa el usuario actual o crea uno, esperando máximo 2,5 segundos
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

  // Efecto que escucha cambios de usuario y reintenta iniciar sesión cuando vuelve internet
  useEffect(() => {
    let isActive = true;        // ¿el componente sigue en pantalla?
    let isInitializing = false; // ¿ya hay un intento en curso?

    // Escucha los cambios de usuario y actualiza el estado
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!isActive) return;
      setUserId(user?.uid || null);
      if (user) setIsLoaded(true);
    });

    // Intenta iniciar la sesión, sin repetir intentos a la vez
    const initialize = async () => {
      if (!isActive || isInitializing) return;
      isInitializing = true;

      try {
        await ensureUser();
      } catch (error) {
        console.error('Error al iniciar sesion anonima:', error);
        // Aunque falle, la app no se queda cargando
        if (isActive) setIsLoaded(true);
      } finally {
        isInitializing = false;
      }
    };

    initialize(); // primer intento

    // Cuando vuelve internet, lo intenta de nuevo
    const unsubscribeNetwork = NetInfo.addEventListener(async (state) => {
      if (await isInternetAvailable(state)) {
        initialize();
      }
    });

    // Limpieza al desmontar el componente
    return () => {
      isActive = false;
      unsubscribeAuth();
      unsubscribeNetwork();
    };
  }, [ensureUser]);

  // Lo que el hook le entrega a la app
  return { userId, isLoaded, ensureUser }; //
  // userId: UID del usuario actual (null si no hay)
  // isLoaded: indica si ya terminó la carga inicial (aunque no haya usuario)
  // ensureUser: función que asegura que haya un usuario y devuelve su UID (o null si falla)
} 
