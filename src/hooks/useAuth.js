// Administra la sesión anónima de Firebase y reintenta autenticarse al volver internet.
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

// Hook que expone el UID del usuario actual, si ya finalizó la carga inicial y cómo asegurar la sesión.
export function useAuth() {
  // Inicializa con el UID actual si Firebase Auth ya tiene una sesión en memoria.
  const [userId, setUserId] = useState(auth.currentUser?.uid || null);
  // Indica que la comprobación inicial terminó (true si ya hay usuario al montar).
  const [isLoaded, setIsLoaded] = useState(Boolean(auth.currentUser));

  // Garantiza que exista un usuario autenticado y devuelve su UID (o null si no se logró).
  const ensureUser = useCallback(async () => {
    // Reutiliza la sesión activa si existe; si no, intenta autenticar con límite de 2.5 s.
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
    // Bandera para evitar actualizar estado si el hook se desmonta mientras hay promesas pendientes.
    let isActive = true;
    // Evita ejecuciones superpuestas de initialize() si llegan varios eventos seguidos.
    let isInitializing = false;

    // Sincroniza el estado local cada vez que Firebase Auth notifica un cambio de usuario.
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!isActive) return;
      setUserId(user?.uid || null);
      if (user) setIsLoaded(true);
    });

    // Intenta obtener o crear la sesión anónima sin bloquear indefinidamente la interfaz.
    const initialize = async () => {
      if (!isActive || isInitializing) return;
      isInitializing = true;

      try {
        await ensureUser();
      } catch (error) {
        console.error('Error al iniciar sesion anonima:', error);
        // Marca como cargado aun sin sesión para que la app no quede atrapada en carga inicial.
        if (isActive) setIsLoaded(true);
      } finally {
        isInitializing = false;
      }
    };

    // Ejecuta el intento inicial de autenticación al montar el hook.
    initialize();

    // Reintenta inicializar la sesión cuando el dispositivo recupera conexión a internet.
    const unsubscribeNetwork = NetInfo.addEventListener(async (state) => {
      if (await isInternetAvailable(state)) {
        initialize();
      }
    });

    // Limpia suscripciones y desactiva actualizaciones de estado al desmontar.
    return () => {
      isActive = false;
      unsubscribeAuth();
      unsubscribeNetwork();
    };
  }, [ensureUser]);

  return { userId, isLoaded, ensureUser };
}