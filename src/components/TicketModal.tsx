import { FormEvent, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  Ticket,
  TicketFormErrors,
  TicketFormValues,
  TicketPriority,
  TicketStatus,
} from '../types/ticket';
import { TicketStatusLabel } from './TicketStatusDisplay';

interface TicketModalProps {
  isOpen: boolean;
  editingTicket: Ticket | null;
  isSubmitting?: boolean;
  submitError?: string | null;
  canEditRequester?: boolean;
  canEditStatus?: boolean;
  defaultRequesterName?: string;
  onClose: () => void;
  onSubmit: (values: TicketFormValues) => void | Promise<void>;
}

const DEFAULT_VALUES: TicketFormValues = {
  title: '',
  requester: '',
  description: '',
  priority: TicketPriority.Medium,
  status: TicketStatus.Open,
};

function validateForm(
  values: TicketFormValues,
  requireRequester: boolean
): TicketFormErrors {
  const errors: TicketFormErrors = {};
  const trimmedTitle = values.title.trim();
  const trimmedRequester = values.requester.trim();
  const trimmedDescription = values.description.trim();

  if (!trimmedTitle) {
    errors.title = 'Ticket title is required.';
  } else if (trimmedTitle.length < 3) {
    errors.title = 'Title must be at least 3 characters.';
  }

  if (requireRequester) {
    if (!trimmedRequester) {
      errors.requester = 'Requester name is required.';
    } else if (trimmedRequester.length < 2) {
      errors.requester = 'Requester name must be at least 2 characters.';
    }
  }

  if (!trimmedDescription) {
    errors.description = 'Description is required.';
  } else if (trimmedDescription.length < 10) {
    errors.description = 'Description must be at least 10 characters.';
  }

  return errors;
}

export function TicketModal({
  isOpen,
  editingTicket,
  isSubmitting = false,
  submitError = null,
  canEditRequester = false,
  canEditStatus = false,
  defaultRequesterName = '',
  onClose,
  onSubmit,
}: TicketModalProps) {
  const [values, setValues] = useState<TicketFormValues>(DEFAULT_VALUES);
  const [errors, setErrors] = useState<TicketFormErrors>({});
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    if (editingTicket) {
      setValues({
        title: editingTicket.title,
        requester: editingTicket.requester,
        description: editingTicket.description,
        priority: editingTicket.priority,
        status: editingTicket.status,
      });
    } else {
      setValues({
        ...DEFAULT_VALUES,
        requester: canEditRequester ? '' : defaultRequesterName,
      });
    }
    setErrors({});
    setHasSubmitted(false);

    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 10);

    return () => window.clearTimeout(timer);
  }, [isOpen, editingTicket, canEditRequester, defaultRequesterName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const updateField = <K extends keyof TicketFormValues>(
    field: K,
    value: TicketFormValues[K]
  ) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    if (hasSubmitted) {
      setErrors(validateForm(nextValues, canEditRequester));
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    setHasSubmitted(true);
    const nextErrors = validateForm(values, canEditRequester);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    void onSubmit({
      title: values.title.trim(),
      requester: canEditRequester ? values.requester.trim() : values.requester,
      description: values.description.trim(),
      priority: values.priority,
      status: canEditStatus ? values.status : TicketStatus.Open,
    });
  };

  const isEditMode = Boolean(editingTicket);
  const readOnlyRequesterText = isEditMode
    ? editingTicket?.requester || defaultRequesterName || 'Assigned by server'
    : defaultRequesterName || 'Assigned from your profile';
  const readOnlyStatusValue = isEditMode
    ? editingTicket?.status ?? TicketStatus.Open
    : TicketStatus.Open;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2
              id="ticket-modal-title"
              className="font-display text-lg font-semibold text-slate-900"
            >
              {isEditMode
                ? `Edit Ticket ${editingTicket?.id}`
                : 'Create New Ticket'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEditMode
                ? canEditStatus || canEditRequester
                  ? `Created ${editingTicket?.createdAt} · Update ticket details or status.`
                  : `Created ${editingTicket?.createdAt} · Update title, priority, or description.`
                : 'Log a new support request into the helpdesk queue.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4 px-5 py-5 sm:px-6"
        >
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {submitError}
            </div>
          )}

          <div>
            <label
              htmlFor="ticket-title"
              className="block text-sm font-medium text-slate-700"
            >
              Title <span className="text-rose-600">*</span>
            </label>
            <input
              ref={titleInputRef}
              id="ticket-title"
              type="text"
              required
              value={values.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="e.g., Unable to access VPN client"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? 'ticket-title-error' : undefined}
              className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                errors.title
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/20'
              }`}
            />
            {errors.title && (
              <p
                id="ticket-title-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-600"
              >
                {errors.title}
              </p>
            )}
          </div>

          {canEditRequester ? (
            <div>
              <label
                htmlFor="ticket-requester"
                className="block text-sm font-medium text-slate-700"
              >
                Requester <span className="text-rose-600">*</span>
              </label>
              <input
                id="ticket-requester"
                type="text"
                required
                value={values.requester}
                onChange={(e) => updateField('requester', e.target.value)}
                placeholder="e.g., Jordan Lee"
                aria-invalid={Boolean(errors.requester)}
                aria-describedby={
                  errors.requester ? 'ticket-requester-error' : undefined
                }
                className={`mt-1.5 h-10 w-full rounded-lg border px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  errors.requester
                    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/20'
                }`}
              />
              {errors.requester && (
                <p
                  id="ticket-requester-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-rose-600"
                >
                  {errors.requester}
                </p>
              )}
            </div>
          ) : (
            <div>
              <span className="block text-sm font-medium text-slate-700">
                Requester
              </span>
              <div className="mt-1.5 flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <span className="truncate font-medium text-slate-900">
                  {readOnlyRequesterText}
                </span>
                <span className="shrink-0 text-[11px] text-slate-500">
                  {isEditMode ? 'Read-only' : 'Assigned automatically'}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ticket-priority"
                className="block text-sm font-medium text-slate-700"
              >
                Priority
              </label>
              <select
                id="ticket-priority"
                value={values.priority}
                onChange={(e) =>
                  updateField('priority', e.target.value as TicketPriority)
                }
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value={TicketPriority.High}>High</option>
                <option value={TicketPriority.Medium}>Medium</option>
                <option value={TicketPriority.Low}>Low</option>
              </select>
            </div>

            {canEditStatus ? (
              <div>
                <label
                  htmlFor="ticket-status"
                  className="block text-sm font-medium text-slate-700"
                >
                  Status
                </label>
                <select
                  id="ticket-status"
                  value={values.status}
                  onChange={(e) =>
                    updateField('status', e.target.value as TicketStatus)
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value={TicketStatus.Open}>Open</option>
                  <option value={TicketStatus.InProgress}>In Progress</option>
                  <option value={TicketStatus.Resolved}>Resolved</option>
                </select>
              </div>
            ) : (
              <div>
                <span className="block text-sm font-medium text-slate-700">
                  Status
                </span>
                <div className="mt-1.5 flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <TicketStatusLabel status={readOnlyStatusValue} />
                  <span className="shrink-0 text-[11px] text-slate-500">
                    {isEditMode ? 'Managed by support' : 'Set automatically'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="ticket-description"
              className="block text-sm font-medium text-slate-700"
            >
              Description <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="ticket-description"
              rows={4}
              required
              value={values.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="Describe the issue, affected device or system, and steps already taken..."
              aria-invalid={Boolean(errors.description)}
              aria-describedby={
                errors.description ? 'ticket-description-error' : undefined
              }
              className={`mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                errors.description
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-200 focus:border-blue-600 focus:ring-blue-600/20'
              }`}
            />
            {errors.description && (
              <p
                id="ticket-description-error"
                role="alert"
                className="mt-1.5 text-xs font-medium text-rose-600"
              >
                {errors.description}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[40px] rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {isSubmitting
                ? isEditMode
                  ? 'Saving...'
                  : 'Creating...'
                : isEditMode
                  ? 'Save Changes'
                  : 'Create Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
