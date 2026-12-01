import { Button } from '@/components/ui/Button';
export function ErrorState({
  title = 'Er is iets misgegaan.',
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="state-box state-error" role="alert">
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          Opnieuw proberen
        </Button>
      ) : null}
    </div>
  );
}
