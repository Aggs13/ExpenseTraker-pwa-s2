import AppRouter from '../router/AppRouter';
import BiometricLockScreen from './components/BiometricLockScreen';
import {
  BiometricAuthProvider,
  useBiometricAuth,
} from './context/BiometricAuthContext';
import { ThemeProvider } from './context/ThemeContext';

function AppContent() {
  const { isLocked } = useBiometricAuth();

  return (
    <>
      <div inert={isLocked} aria-hidden={isLocked || undefined}>
        <AppRouter />
      </div>
      {isLocked && <BiometricLockScreen />}
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <BiometricAuthProvider>
        <AppContent />
      </BiometricAuthProvider>
    </ThemeProvider>
  );
}

export default App;
