import { CheckCircle2, Info, Trash2, X } from 'lucide-react';
import { ToastMessage } from '../types/ticket';

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const icon =
    toast.tone === 'danger' ? (
      <Trash2 className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
    ) : toast.tone === 'info' ? (
      <Info className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
    ) : (
      <CheckCircle2
        className="h-4 w-4 shrink-0 text-emerald-600"
        aria-hidden="true"
      />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-lg sm:left-auto sm:max-w-sm"
    >
      {icon}
      <span className="flex-1">{toast.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
