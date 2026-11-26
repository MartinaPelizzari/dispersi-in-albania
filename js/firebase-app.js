// Inizializzazione condivisa di Firebase (solo modalità non demo): app ed eventuale App Check.
import { firebaseConfig, CONFIG } from './config.js';

let promise;
export function getFirebaseApp() {
  promise ||= (async () => {
    const { initializeApp } = await import('firebase/app');
    const app = initializeApp(firebaseConfig);
    if (CONFIG.recaptchaSiteKey) {
      const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
      initializeAppCheck(app, { provider: new ReCaptchaV3Provider(CONFIG.recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
    }
    return app;
  })();
  return promise;
}
