import { z } from 'zod';

export const access = z.enum(['pending', 'approved', 'rejected', 'revoked', 'suspended']);
export const email = z.string().trim().max(160).email().transform(value => value.toLowerCase());
export const password = z.string().max(256);
export const newPassword = password.min(12).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/)
  .regex(/[^a-zA-Z0-9\s]/).refine(value => new TextEncoder().encode(value).length <= 72);
export const uuid = z.uuid();
export const otp = z.string().regex(/^\d{6,10}$/);
export const maxBodyBytes = 3_800_000;

const records = z.array(z.record(z.string(), z.unknown())).max(100_000);
const studyState = z.looseObject({
  version: z.literal(2),
  subjects: records,
  cycle: z.array(z.string().max(160)).max(100_000),
  history: records,
  reviews: records.optional(),
  workspaces: records.optional(),
  calendarEvents: records.optional(),
  studyPlans: records.optional(),
  contests: records.optional(),
  simulations: records.optional(),
  flashcardDecks: records.optional(),
});

const preferences = z.strictObject({
  theme: z.enum(['light', 'dark', 'black']).optional(),
  accent: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/).optional(),
  motion: z.string().regex(/^[a-z][a-z0-9-]{0,20}$/).optional(),
  compact: z.enum(['0', '1']).optional(),
  profile: z.string().max(1_500_000).optional(),
});

export const saveInput = z.strictObject({
  account: uuid,
  revision: z.int().min(0).max(2_147_483_646),
  mutation: uuid,
  document: z.strictObject({ state: studyState.nullable(), preferences }),
});

export const authInput = {
  login: z.strictObject({ email, password: password.min(1), remember: z.boolean() }),
  register: z.strictObject({ email, name: z.string().trim().min(2).max(80), password: newPassword }),
  recover: z.strictObject({ email }),
  resend: z.strictObject({ email }),
  confirm: z.strictObject({ email, token: otp, type: z.enum(['signup', 'recovery']) }),
  'confirm-link': z.strictObject({ token_hash: z.string().regex(/^(?:pkce_)?(?:[a-f0-9]{56}|[a-f0-9]{64})$/), type: z.enum(['signup', 'recovery']) }),
  reset: z.strictObject({ password: newPassword }),
  change: z.strictObject({ old: password.min(1), password: newPassword }),
  logout: z.strictObject({}),
};

const adminDecision = z.strictObject({
  user: uuid, expected: access, status: access, reason: z.string().trim().max(500).optional(),
});
const adminOperation = z.strictObject({
  user: uuid, expected: access, reason: z.string().trim().max(500).optional(),
  action: z.enum(['revoke_sessions', 'delete_account']),
  confirmation: z.string().max(160).optional(),
});
export const adminInput = z.union([adminDecision, adminOperation]);

export const adminQuery = z.object({
  q: z.string().trim().max(120).catch(''),
  status: access.optional().catch(undefined),
  order: z.enum(['alphabetical', 'newest', 'oldest']).catch('alphabetical'),
  offset: z.coerce.number().int().min(0).max(2_147_483_647).catch(0),
});

export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

export function isSameOrigin(request: Request, configuredOrigin: string): boolean {
  return request.headers.get('origin') === configuredOrigin &&
    !['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site') ?? '');
}

export async function readJson(request: Request, limit: number): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Formato de requisição inválido.');
  }
  if (!request.body || Number(request.headers.get('content-length')) > limit) {
    throw new RequestError(413, 'A requisição excede o limite permitido.');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let raw = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new RequestError(413, 'A requisição excede o limite permitido.');
      }
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'Dados inválidos.');
  } finally {
    reader.releaseLock();
  }
}

export class RequestError extends Error {
  readonly status: number;
  readonly retryAfter?: number;

  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function validated<T extends z.ZodType>(request: Request, schema: T, limit = 8192): Promise<z.output<T>> {
  const parsed = schema.safeParse(await readJson(request, limit));
  if (!parsed.success) throw new RequestError(400, 'Confira os campos e o formato dos dados.');
  return parsed.data;
}
