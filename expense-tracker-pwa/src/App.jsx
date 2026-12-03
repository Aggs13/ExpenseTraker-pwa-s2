import { usePWAInstall } from '../hooks/usePWAInstall';
import AppRouter from '../router/AppRouter';
import BiometricLockScreen from './components/BiometricLockScreen';
import {
  BiometricAuthProvider,
  useBiometricAuth,
} from './context/BiometricAuthContext';
import { useDailyExpenseReminder } from './hooks/useDailyExpenseReminder';

function AppContent() {
  const { isLocked } = useBiometricAuth();
  useDailyExpenseReminder();
  usePWAInstall();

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
    <BiometricAuthProvider>
      <AppContent />
    </BiometricAuthProvider>
  );
}

export default App;
