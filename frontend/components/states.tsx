import { ReactNode } from 'react';

type LoadingVariant =
  | 'list'
  | 'table'
  | 'board'
  | 'calendar'
  | 'detail'
  | 'dashboard';

export function LoadingState({
  label = 'Loading…',
  variant = 'list',
  rows = 4,
}: {
  label?: string;
  variant?: LoadingVariant;
  rows?: number;
}) {
  return (
    <div className="state state--loading" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className={`skeleton skeleton--${variant}`} aria-hidden="true">
        {variant === 'table' && (
          <div className="skeleton-table">
            {Array.from({ length: rows }, (_, index) => (
              <div className="skeleton-row" key={index}>
                <span className="skeleton-line skeleton-line--wide" />
                <span className="skeleton-line" />
                <span className="skeleton-line" />
                <span className="skeleton-line skeleton-line--short" />
              </div>
            ))}
          </div>
        )}

        {variant === 'list' && (
          <div className="skeleton-list">
            {Array.from({ length: rows }, (_, index) => (
              <div className="skeleton-list-item" key={index}>
                <span className="skeleton-line skeleton-line--short" />
                <span className="skeleton-line skeleton-line--wide" />
                <span className="skeleton-line" />
              </div>
            ))}
          </div>
        )}

        {variant === 'board' && (
          <div className="skeleton-board">
            {Array.from({ length: rows }, (_, column) => (
              <div className="skeleton-column" key={column}>
                <span className="skeleton-line skeleton-line--short" />
                <span className="skeleton-card" />
                <span className="skeleton-card" />
                <span className="skeleton-card skeleton-card--short" />
              </div>
            ))}
          </div>
        )}

        {variant === 'calendar' && (
          <div className="skeleton-calendar">
            {Array.from({ length: 7 }, (_, day) => (
              <div className="skeleton-day" key={day}>
                <span className="skeleton-line skeleton-line--short" />
                <span className="skeleton-card" />
                <span className="skeleton-card skeleton-card--short" />
              </div>
            ))}
          </div>
        )}

        {variant === 'detail' && (
          <div className="skeleton-detail">
            <span className="skeleton-line skeleton-line--title" />
            <span className="skeleton-line skeleton-line--wide" />
            <span className="skeleton-line" />
            <div className="skeleton-grid">
              {Array.from({ length: 6 }, (_, index) => (
                <span className="skeleton-line" key={index} />
              ))}
            </div>
          </div>
        )}

        {variant === 'dashboard' && (
          <div className="skeleton-dashboard">
            <div className="skeleton-kpis">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="skeleton-kpi" key={index}>
                  <span className="skeleton-line skeleton-line--short" />
                  <span className="skeleton-line skeleton-line--title" />
                  <span className="skeleton-line" />
                </div>
              ))}
            </div>
            <div className="skeleton-panels">
              {Array.from({ length: 3 }, (_, index) => (
                <div className="skeleton-panel" key={index}>
                  <span className="skeleton-line skeleton-line--short" />
                  <span className="skeleton-line skeleton-line--wide" />
                  <span className="skeleton-line skeleton-line--wide" />
                  <span className="skeleton-line" />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state state--empty">
      <strong className="state-title">{title}</strong>
      {hint && <p className="state-hint">{hint}</p>}
      {action && <div className="state-actions">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'We could not load this view.',
  message,
  hint = 'Check your connection and try again.',
  onRetry,
  action,
}: {
  title?: string;
  message?: string;
  hint?: string;
  onRetry?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="state state--error" role="alert">
      <strong className="state-title">{title}</strong>
      {message && <p className="state-message">{message}</p>}
      <p className="state-hint">{hint}</p>
      {(onRetry || action) && (
        <div className="state-actions">
          {onRetry && (
            <button type="button" className="btn btn--sm" onClick={onRetry}>
              Retry
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

export function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="inline-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn--sm btn--ghost" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
