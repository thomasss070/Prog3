// Archivo de configuración y servicios de Firebase para la app
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import {
  initializeAuth,
  getAuth,
  getReactNativePersistence,
  signInAnonymously,
  onAuthStateChanged,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

//  carga datos de mi proyecto, con variables de entorno para no exponer las claves en el código fuente
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// Inicializa Firebase una sola vez (si ya existe, la reutiliza)
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let dbInstance; 
// preparo firestore para usarlo en la app, con cache en memoria y long polling para expo go
try {
  dbInstance = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true, //long polling es para comunicarse con Firestore en Expo Go, que no soporta WebSockets
  });
} catch {
  dbInstance = getFirestore(app); // ya estaba inicializada
}
export const db = dbInstance;

// Autenticación: la sesión se guarda en el celular y no se pierde al cerrar la app
let authInstance;
try {
  authInstance = initializeAuth(app, { // inicializa la autenticación con persistencia en AsyncStorage
    persistence: getReactNativePersistence(AsyncStorage), // guarda la sesión en el celular
  });
} catch {
  authInstance = getAuth(app); // ya estaba inicializada
}
export const auth = authInstance;

// Guarda el inicio de sesión en curso para no hacerlo dos veces
let anonymousUserPromise = null;

// Devuelve el usuario actual o crea uno anónimo
export function ensureAnonymousUser() {
  if (auth.currentUser) {
    return Promise.resolve(auth.currentUser);
  }

  if (anonymousUserPromise) {
    return anonymousUserPromise; 
  }

 // Creo una "promesa": algo que va a dar un resultado más adelante
anonymousUserPromise = new Promise((resolve, reject) => {
  // resolve = salió bien  |  reject = salió mal

  // Le pido a Firebase que me avise si hay un usuario o no
  const unsubscribe = onAuthStateChanged(auth, async (user) => {
    // Caso 1: ya hay usuario, lo devuelvo
    if (user) {
      unsubscribe(); // dejo de escuchar
      resolve(user);
      return;        // corto acá
    }

    // Caso 2: no hay usuario, creo uno anónimo
    try {
      const cred = await signInAnonymously(auth); // espero a que se cree
      unsubscribe();
      resolve(cred.user);
    } catch (err) {
      // Si falla (por ejemplo, sin internet), devuelvo el error
      unsubscribe();
      reject(err);
    }
  });
}).finally(() => {
  // Haya salido bien o mal, la vacío para poder intentar de nuevo
  anonymousUserPromise = null;
});

// Entrego la promesa a quien llamó a la función
return anonymousUserPromise;
}