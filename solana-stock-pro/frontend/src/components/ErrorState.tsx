/**
 * ErrorState — plain message plus "Reintentar". No technical details in the UI.
 * Props: message, onRetry.
 */
import { Button } from './Button';

type Props = {
  message: string;
  onRetry: () => void;
  className?: string;
};

export function ErrorState({ message, onRetry, className = '' }: Props) {
  return (
    <div className={`card space-y-3 ${className}`.trim()} role="alert">
      <p className="text-body text-text">{message}</p>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

export default ErrorState;
