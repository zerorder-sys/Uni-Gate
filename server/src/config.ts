import { z } from 'zod';
import { defaults, settingsSchema } from '../../shared/schema';
const integer = (min: number, max: number, fallback: number) => z.coerce.number().int().min(min).max(max).default(fallback);
export function environment(input: NodeJS.ProcessEnv) {
  const e = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'), PORT: integer(1, 65535, 3000),
    MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^ \r\n]+$/),
    MONGODB_DB: z.literal('unigate').default('unigate'), ADMIN_GATE_CODE: z.literal('143UNI').default('143UNI'),
    ADMIN_PASSWORD_HASH: z.string().regex(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/),
    SESSION_SECRET: z.string().min(32), APP_ORIGIN: z.url(),
    APP_DEFAULT_NAME: z.string().min(1).max(60).default('UniGate'), APP_DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
    VISITOR_SESSION_TTL_MINUTES: integer(1, 480, 480), ADMIN_SESSION_TTL_MINUTES: integer(5, 1440, 720),
    MAX_MARKDOWN_BYTES: integer(1024, 1048576, 1048576), MAX_IMAGE_BYTES: integer(1024, 10485760, 5242880),
    MAX_ATTACHMENT_BYTES: integer(1024, 20971520, 10485760), MAX_PDF_BYTES: integer(1024, 31457280, 15728640),
    MAX_AUDIO_BYTES: integer(1024, 31457280, 15728640), MAX_VIDEO_BYTES: integer(1024, 52428800, 26214400),
    STORAGE_BUDGET_MB: integer(1, 500, 100), MONGODB_MAX_POOL_SIZE: integer(2, 40, 10),
  }).safeParse(input);
  if (!e.success) throw new Error(`Invalid environment: ${e.error.issues.map(i => i.path.join('.')).join(', ')}`);
  const env = e.data;
  const dbPath = env.MONGODB_URI.split('://')[1].split('?')[0].split('/').slice(1).join('/');
  if (dbPath && dbPath !== 'unigate') throw new Error('MongoDB URI must select unigate or omit the database path.');
  if (new URL(env.APP_ORIGIN).origin !== env.APP_ORIGIN || (env.NODE_ENV === 'production' && !env.APP_ORIGIN.startsWith('https://'))) throw new Error('APP_ORIGIN must be a canonical origin (HTTPS in production).');
  return env;
}
export type Env = ReturnType<typeof environment>;
export function initialSettings(e: Env) {
  return settingsSchema.parse({ ...defaults, name: e.APP_DEFAULT_NAME, timezone: e.APP_DEFAULT_TIMEZONE,
    visitorMinutes: e.VISITOR_SESSION_TTL_MINUTES, storageMB: e.STORAGE_BUDGET_MB,
    markdownBytes: e.MAX_MARKDOWN_BYTES, imageBytes: e.MAX_IMAGE_BYTES, pdfBytes: e.MAX_PDF_BYTES,
    audioBytes: e.MAX_AUDIO_BYTES, videoBytes: e.MAX_VIDEO_BYTES, attachmentBytes: e.MAX_ATTACHMENT_BYTES });
}
