// Small shared building blocks so every screen looks and behaves the same.

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className = '', actions }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const BUTTON_STYLES = {
  primary: 'bg-teal-600 text-white hover:bg-teal-700',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  ghost: 'text-teal-700 hover:bg-teal-50',
};

export function Button({ variant = 'primary', className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${BUTTON_STYLES[variant]} ${className}`}
      {...props}
    />
  );
}

const inputClass = (error) =>
  `mt-1 w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 ${
    error ? 'border-red-500' : 'border-slate-300 focus:border-teal-600'
  }`;

/**
 * Label + control + hint/error. `as` is 'input' | 'textarea' | 'select'.
 * The hint and error sit outside the <label> and are linked with aria-describedby, so a screen
 * reader announces the label as the field's name and the hint or error as its description.
 */
export function Field({ label, error, hint, as = 'input', id, children, ...props }) {
  const Control = as;
  const fieldId = id || props.name;
  const noteId = `${fieldId}-note`;
  return (
    <div className="text-sm">
      <label htmlFor={fieldId} className="font-medium text-slate-700">
        {label}
      </label>
      <Control
        id={fieldId}
        className={inputClass(error)}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? noteId : undefined}
        rows={as === 'textarea' ? 3 : undefined}
        {...props}
      >
        {children}
      </Control>
      {(error || hint) && (
        <span id={noteId} className={`mt-1 block text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>{error.message || String(error)}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-medium underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <p className="py-10 text-center text-sm text-slate-500" role="status">
      {label}
    </p>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Previous / next pager for `{ page, totalPages }` list responses. */
export function Pager({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-end gap-3 text-sm">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="text-slate-600">
        Page {page} of {totalPages}
      </span>
      <Button variant="secondary" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </div>
  );
}

export const formatDate = (value) =>
  value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
