import '../styles/SettingsScreen.css';
import { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { useSettings } from '../context/SettingsContext';
import { useExpenses } from '../context/ExpensesContext';
import { auth } from '../services/firebase';

function SettingsScreen() {
  const { settings, updateSetting } = useSettings();
  const { currentUser } = useExpenses();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleSignIn = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword('');
    } catch (error) {
      const message =
        error?.code === 'auth/invalid-credential' ||
        error?.code === 'auth/user-not-found' ||
        error?.code === 'auth/wrong-password'
          ? 'Email o contraseña incorrectos. Usá los mismos datos que vinculaste en la app móvil.'
          : error?.code === 'auth/too-many-requests'
            ? 'Hubo demasiados intentos. Esperá un momento e intentá de nuevo.'
            : error?.message || 'No se pudo iniciar sesión.';
      setErrorMessage(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="settings">
      <header className="settings__header">
        <h1 className="settings__title">Ajustes</h1>
      </header>

      <main className="settings__main">
        <label className="settings__row" htmlFor="notifications">
          <span>Notificaciones</span>
          <input
            id="notifications"
            className="settings__switch"
            type="checkbox"
            role="switch"
            checked={settings.notifications}
            onChange={(e) => updateSetting('notifications', e.target.checked)}
          />
        </label>

        <label className="settings__row" htmlFor="darkMode">
          <span>Modo oscuro</span>
          <input
            id="darkMode"
            className="settings__switch"
            type="checkbox"
            role="switch"
            checked={settings.darkMode}
            onChange={(e) => updateSetting('darkMode', e.target.checked)}
          />
        </label>

        <section className="settings__account" aria-labelledby="account-title">
          <h2 id="account-title">Compartir gastos con la app móvil</h2>
          {currentUser ? (
            currentUser.isAnonymous ? (
              <>
                <p>
                  Iniciá sesión con el email y la contraseña que vinculaste en la app móvil
                  para ver los mismos gastos y comprobantes.
                </p>
                <form className="settings__account-form" onSubmit={handleSignIn}>
                  <label>
                    Email
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                      disabled={isSigningIn}
                    />
                  </label>
                  <label>
                    Contraseña
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      disabled={isSigningIn}
                    />
                  </label>
                  {errorMessage && (
                    <p className="settings__account-error" role="alert">
                      {errorMessage}
                    </p>
                  )}
                  <button type="submit" disabled={isSigningIn}>
                    {isSigningIn ? 'Iniciando sesión…' : 'Iniciar sesión'}
                  </button>
                </form>
              </>
            ) : (
              <p>
                Sesión iniciada como <strong>{currentUser.email}</strong>. Los gastos se
                sincronizan con esa cuenta.
              </p>
            )
          ) : (
            <p>Conectando con Firebase…</p>
          )}
        </section>
      </main>
    </div>
  );
}

export default SettingsScreen;