// Importa la inicialización de la app y los métodos para recuperar instancias existentes.
import { initializeApp, getApps, getApp } from 'firebase/app'; 
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
// Importa la autenticación, su persistencia para React Native y el acceso anónimo.
import {
  initializeAuth,
  getAuth,
  getReactNativePersistence,
  signInAnonymously,
  onAuthStateChanged,
} from 'firebase/auth';
// AsyncStorage permite conservar la sesión entre reinicios de la aplicación.
import AsyncStorage from '@react-native-async-storage/async-storage';

// Configuración del proyecto; los valores se leen de variables de entorno públicas de Expo.
const firebaseConfig = {
  // Configuración pública cargada desde las variables de entorno de Expo.
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// Reutiliza la app si Firebase ya se inicializó, por ejemplo durante una recarga en desarrollo.
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Crea Firestore con caché en memoria y long polling para mejorar compatibilidad de red.
let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
  });
} catch {
  // Si Firestore ya estaba inicializado, recupera su instancia existente.
  dbInstance = getFirestore(app);
}

// Instancia de Firestore compartida por los servicios que acceden a los datos.
export const db = dbInstance;

// Configura Auth para guardar la sesión de forma persistente en AsyncStorage.
let authInstance;
try {
  authInstance = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch {
  // Si Auth ya estaba inicializado, recupera la instancia existente.
  authInstance = getAuth(app);
}

// Instancia de autenticación compartida por el resto de la aplicación.
export const auth = authInstance;

// Comparte la promesa mientras se crea o recupera la sesión anónima,
// evitando iniciar varios procesos de autenticación en paralelo.
let anonymousUserPromise = null;

// Devuelve la sesión actual o inicia sesión anónimamente si todavía no existe.
export function ensureAnonymousUser() {
  // No hace falta autenticar de nuevo si ya hay un usuario activo.
  if (auth.currentUser) {
    return Promise.resolve(auth.currentUser);
  }

  // Reutiliza el inicio de sesión que ya esté en curso.
  if (anonymousUserPromise) {
    return anonymousUserPromise;
  }

  // Espera a que Auth determine si ya hay un usuario antes de crear uno anónimo.
  anonymousUserPromise = new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // Deja de observar cambios y devuelve la sesión existente.
        unsubscribe();
        resolve(user);
        return;
      }
      try {
        // Si no hay sesión, crea un usuario anónimo en Firebase.
        const cred = await signInAnonymously(auth);
        unsubscribe();
        resolve(cred.user);
      } catch (err) {
        // Limpia la suscripción y propaga el error al código que llamó la función.
        unsubscribe();
        reject(err);
      }
    });
  }).finally(() => {
    // Permite volver a intentarlo después de que esta operación termine.
    anonymousUserPromise = null;
  });

  return anonymousUserPromise;
}

// Este código configura la integración de Firebase en una aplicación React Native. Inicializa
//  la app de Firebase, Firestore y Auth, asegurando que se reutilicen las instancias existentes si ya están inicializadas.
//  Además, implementa la autenticación anónima y maneja la persistencia de la sesión usando AsyncStorage. La función `ensureAnonymousUser` 
// garantiza que siempre haya un usuario anónimo activo, evitando múltiples procesos de autenticación simultáneos.