export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="loaderr" role="alert">
      <p>The show did not load. {message}</p>
      <button type="button" className="btn" onClick={onRetry}>Try again</button>
    </div>
  );
}
