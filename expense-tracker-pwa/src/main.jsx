import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ExpensesProvider } from './context/ExpensesContext.jsx';
import './global.css';
import App from './App.jsx';

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let hasReloaded = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || hasReloaded) return;
    hasReloaded = true;
    window.location.reload();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ExpensesProvider>
      <App />
    </ExpensesProvider>
  </StrictMode>
);
