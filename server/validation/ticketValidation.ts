export const ALLOWED_PRIORITIES = ['High', 'Medium', 'Low'] as const;
export const ALLOWED_STATUSES = ['Open', 'In Progress', 'Resolved'] as const;

export type TicketPriorityValue = (typeof ALLOWED_PRIORITIES)[number];
export type TicketStatusValue = (typeof ALLOWED_STATUSES)[number];

export interface CreateTicketInput {
  title: string;
  requester: string;
  description: string;
  priority: TicketPriorityValue;
  status: TicketStatusValue;
}

export interface UpdateTicketInput {
  title?: string;
  requester?: string;
  description?: string;
  priority?: TicketPriorityValue;
  status?: TicketStatusValue;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

const PROTECTED_KEYS = new Set([
  'id',
  'ticket_code',
  'ticketCode',
  'createdAt',
  'created_at',
  'updatedAt',
  'updated_at',
  'created_by_user_id',
  'createdByUserId',
  'userId',
  'user_id',
  'firebase_uid',
  'firebaseUid',
  'role',
]);

const ALLOWED_CREATE_KEYS = new Set([
  'title',
  'requester',
  'description',
  'priority',
  'status',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAllowedPriority(value: unknown): value is TicketPriorityValue {
  return (
    typeof value === 'string' &&
    (ALLOWED_PRIORITIES as readonly string[]).includes(value)
  );
}

function isAllowedStatus(value: unknown): value is TicketStatusValue {
  return (
    typeof value === 'string' &&
    (ALLOWED_STATUSES as readonly string[]).includes(value)
  );
}

export interface CreateTicketValidationOptions {
  requireRequesterField?: boolean;
}

export function validateCreateTicketPayload(
  body: unknown,
  options?: CreateTicketValidationOptions
): ValidationResult<CreateTicketInput> {
  const requireRequesterField = options?.requireRequesterField ?? true;

  if (!isPlainObject(body)) {
    return {
      ok: false,
      errors: { body: 'Request body must be a JSON object.' },
    };
  }

  const errors: Record<string, string> = {};

  for (const key of Object.keys(body)) {
    if (PROTECTED_KEYS.has(key)) {
      errors[key] = `Field "${key}" is server-managed and cannot be supplied.`;
    } else if (!ALLOWED_CREATE_KEYS.has(key)) {
      errors[key] = `Unknown field "${key}".`;
    }
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (typeof body.title !== 'string' || !title) {
    errors.title = 'Ticket title is required.';
  } else if (title.length < 3 || title.length > 160) {
    errors.title = 'Title must be between 3 and 160 characters.';
  }

  const requester =
    typeof body.requester === 'string' ? body.requester.trim() : '';
  if (requireRequesterField) {
    if (typeof body.requester !== 'string' || !requester) {
      errors.requester = 'Requester name is required.';
    } else if (requester.length < 2 || requester.length > 120) {
      errors.requester = 'Requester name must be between 2 and 120 characters.';
    }
  } else if (body.requester !== undefined) {
    if (typeof body.requester !== 'string' || !requester) {
      errors.requester = 'Requester name must be a non-empty string.';
    } else if (requester.length < 2 || requester.length > 120) {
      errors.requester = 'Requester name must be between 2 and 120 characters.';
    }
  }

  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  if (typeof body.description !== 'string' || !description) {
    errors.description = 'Description is required.';
  } else if (description.length < 10 || description.length > 4000) {
    errors.description = 'Description must be between 10 and 4000 characters.';
  }

  let priority: TicketPriorityValue = 'Medium';
  if (body.priority !== undefined) {
    if (!isAllowedPriority(body.priority)) {
      errors.priority = 'Priority must be High, Medium, or Low.';
    } else {
      priority = body.priority;
    }
  }

  let status: TicketStatusValue = 'Open';
  if (body.status !== undefined) {
    if (!isAllowedStatus(body.status)) {
      errors.status = 'Status must be Open, In Progress, or Resolved.';
    } else {
      status = body.status;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: { title, requester, description, priority, status },
  };
}

export function validateUpdateTicketPayload(
  body: unknown
): ValidationResult<UpdateTicketInput> {
  if (!isPlainObject(body)) {
    return {
      ok: false,
      errors: { body: 'Request body must be a JSON object.' },
    };
  }

  const errors: Record<string, string> = {};

  for (const key of Object.keys(body)) {
    if (PROTECTED_KEYS.has(key)) {
      errors[key] = `Field "${key}" is server-managed and cannot be modified.`;
    } else if (!ALLOWED_CREATE_KEYS.has(key)) {
      errors[key] = `Unknown field "${key}".`;
    }
  }

  const data: UpdateTicketInput = {};
  let updatableFieldCount = 0;

  if (body.title !== undefined) {
    updatableFieldCount += 1;
    if (typeof body.title !== 'string') {
      errors.title = 'Title must be a string.';
    } else {
      const trimmed = body.title.trim();
      if (trimmed.length < 3 || trimmed.length > 160) {
        errors.title = 'Title must be between 3 and 160 characters.';
      } else {
        data.title = trimmed;
      }
    }
  }

  if (body.requester !== undefined) {
    updatableFieldCount += 1;
    if (typeof body.requester !== 'string') {
      errors.requester = 'Requester must be a string.';
    } else {
      const trimmed = body.requester.trim();
      if (trimmed.length < 2 || trimmed.length > 120) {
        errors.requester = 'Requester name must be between 2 and 120 characters.';
      } else {
        data.requester = trimmed;
      }
    }
  }

  if (body.description !== undefined) {
    updatableFieldCount += 1;
    if (typeof body.description !== 'string') {
      errors.description = 'Description must be a string.';
    } else {
      const trimmed = body.description.trim();
      if (trimmed.length < 10 || trimmed.length > 4000) {
        errors.description =
          'Description must be between 10 and 4000 characters.';
      } else {
        data.description = trimmed;
      }
    }
  }

  if (body.priority !== undefined) {
    updatableFieldCount += 1;
    if (!isAllowedPriority(body.priority)) {
      errors.priority = 'Priority must be High, Medium, or Low.';
    } else {
      data.priority = body.priority;
    }
  }

  if (body.status !== undefined) {
    updatableFieldCount += 1;
    if (!isAllowedStatus(body.status)) {
      errors.status = 'Status must be Open, In Progress, or Resolved.';
    } else {
      data.status = body.status;
    }
  }

  if (updatableFieldCount === 0 && Object.keys(errors).length === 0) {
    errors.body = 'At least one editable field must be provided.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data };
}
