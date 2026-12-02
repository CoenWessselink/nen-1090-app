import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/app/store/auth-store';
import { logoutSession } from '@/api/auth';
import { ApiError } from '@/api/client';
import { PublicAuthShell } from './PublicAuthShell';
import { Button } from '@/components/ui/Button';
import { InlineMessage } from '@/components/feedback/InlineMessage';
export default function LogoutPage() {
  const navigate = useNavigate();
  const clearSession = useAuthStore((state) => state.clearSession);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    void logoutSession()
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) return;
        if (active)
          setError('Uitloggen kon niet worden bevestigd. Probeer opnieuw.');
        throw err;
      })
      .then(() => {
        if (active) {
          clearSession();
          navigate('/login', { replace: true });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [attempt, clearSession, navigate]);
  return (
    <PublicAuthShell>
      <h1>{error ? 'Uitloggen niet voltooid' : 'Uitloggen…'}</h1>
      {error ? (
        <>
          <InlineMessage tone="danger">{error}</InlineMessage>
          <Button onClick={() => setAttempt((value) => value + 1)}>
            Opnieuw proberen
          </Button>
        </>
      ) : (
        <p role="status">Je sessie wordt beëindigd.</p>
      )}
    </PublicAuthShell>
  );
}
