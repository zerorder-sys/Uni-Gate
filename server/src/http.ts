import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response, RequestHandler } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { Store } from './database';
import { z } from 'zod';
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function demand(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new HttpError(status, message);
}
export const now = () => new Date().toISOString();
export const token = () => randomBytes(32).toString('base64url');
export const same = (a: string, b: string) => a.length === b.length && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function cookie(req: Request, name: string) { return (req.headers.cookie ?? '').split(';').map(p => p.trim()).find(p => p.startsWith(`${name}=`))?.slice(name.length + 1) ?? ''; }
export function putCookie(s: Store, res: Response, name: string, value: string, maxAge: number) {
  res.cookie(name, value, { httpOnly: true, sameSite: 'strict', secure: s.env.NODE_ENV === 'production', path: '/api/v1', maxAge });
}
export async function adminSession(s: Store, req: Request) {
  const raw = cookie(req, 'ug_admin');
  if (!raw) return null;
  return s.sessions.findOne({ _id: s.hash(raw), expiresAt: { $gt: new Date() }, revoked: false, credential: s.credential });
}
export function requireAdmin(s: Store): RequestHandler {
  return async (req, res, next) => {
    const session = await adminSession(s, req);
    demand(session, 401, 'Sign in again to continue.');
    const csrf = s.hash(`csrf:${session._id}`);
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) demand(same(req.get('x-csrf-token') ?? '', csrf), 403, 'Invalid request verification.');
    if (Date.now() - session.lastActivity.getTime() > 60000) await s.sessions.updateOne({ _id: session._id }, { $set: { lastActivity: new Date() } });
    res.locals.csrf = csrf;
    next();
  };
}
export function limiter(s: Store, namespace: string, limit: number, windowMs: number) {
  return rateLimit({ windowMs, limit, legacyHeaders: false, standardHeaders: 'draft-7',
    keyGenerator: req => s.hash(`${namespace}:${ipKeyGenerator(req.ip ?? '127.0.0.1')}`),
    message: { error: 'Too many attempts. Try again later.' },
    store: {
      async increment(key: string) {
        const slot = Math.floor(Date.now() / windowMs);
        const resetTime = new Date((slot + 1) * windowMs);
        const result = await s.rates.findOneAndUpdate({ _id: `${key}.${slot}` }, { $inc: { hits: 1 }, $setOnInsert: { expiresAt: resetTime } }, { upsert: true, returnDocument: 'after' });
        return { totalHits: result!.hits, resetTime };
      },
      async decrement(key: string) { await s.rates.updateOne({ _id: `${key}.${Math.floor(Date.now()/windowMs)}`, hits: { $gt: 0 } }, { $inc: { hits: -1 } }); },
      async resetKey(key: string) { await s.rates.deleteOne({ _id: `${key}.${Math.floor(Date.now()/windowMs)}` }); },
    },
  });
}
const listQuery = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().max(100).default(''), sort: z.enum(['recent','oldest','name','visits']).default('recent'), filter: z.string().max(60).default('') });
export function paging(req: Request) { const q = listQuery.parse(req.query); return { ...q, skip: (q.page - 1) * q.limit, text: new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }; }
export const reason = (e: unknown) => e instanceof Error ? e.message : 'Operation failed.';
