import { useNetworkStatus } from '../hooks/useNetworkStatus';
import '../styles/OfflineBanner.css';

export default function OfflineBanner() {
  const isOnline = useNetworkStatus();

  if (isOnline) return null;

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      Sin conexión
    </div>
  );
}