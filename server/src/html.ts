import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { formatOf, id } from '../../shared/schema';
import { authorized, bearer } from './access';
import type { Store } from './database';
import { adminSession, cookie, demand, putCookie, same, token } from './http';
import { reconcile } from './publishing';

/*
 * Published HTML is authored by the administrator and intentionally keeps its inline
 * styles and scripts. It is delivered only through short-lived tickets and is always
 * sandboxed into an opaque origin, so it cannot read the gateway's cookies, session
 * storage or administrator APIs.
 */
const ticketSchema = z.strictObject({
  kind: z.enum(['access', 'admin']), pageId: id, versionId: id.nullable(),
  grant: z.string().max(120), session: z.string().max(120), device: z.string().max(120),
  expires: z.number().int().positive(),
});
type Ticket = z.infer<typeof ticketSchema>;
const sandbox = 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads';
// The app origin is listed explicitly because a sandboxed document has an opaque
// origin, for which 'self' does not match relative URLs (notably in development).
function htmlPolicy(origin: string) {
  return [
    sandbox, "default-src 'none'", `script-src 'unsafe-inline' 'unsafe-eval' blob: https: ${origin}`,
    `style-src 'unsafe-inline' blob: https: ${origin}`, `img-src data: blob: https: ${origin}`,
    `font-src data: https: ${origin}`, `media-src data: blob: https: ${origin}`,
    `connect-src https: wss: ${origin}`, `frame-src https: ${origin}`, `worker-src blob: ${origin}`,
    `form-action https: ${origin}`, "base-uri 'none'", "object-src 'none'", "frame-ancestors 'self'",
  ].join('; ');
}

function sign(s: Store, ticket: Ticket) {
  const payload = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return `${payload}.${s.hash(`html:${payload}`)}`;
}
function verify(s: Store, raw: string): Ticket {
  const [payload, signature] = raw.split('.');
  demand(payload && payload.length < 1200 && signature && same(signature, s.hash(`html:${payload}`)), 403, 'Invalid HTML ticket.');
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { parsed = null; }
  const ticket = ticketSchema.safeParse(parsed);
  demand(ticket.success, 403, 'Invalid HTML ticket.');
  demand(ticket.data.expires > Date.now(), 403, 'HTML ticket expired.');
  return ticket.data;
}
function device(s: Store, req: Request, res: Response) {
  let raw = cookie(req, 'ug_device');
  if (!raw) { raw = token(); putCookie(s, res, 'ug_device', raw, 86400000); }
  return s.hash(raw);
}
function send(s: Store, res: Response, content: string) {
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': 'inline', 'Content-Security-Policy': htmlPolicy(s.env.APP_ORIGIN),
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  res.send(content);
}

export function htmlRoutes(s: Store) {
  const r = Router();
  r.post('/access/html-ticket', async (req, res) => {
    await reconcile(s);
    const grant = bearer(s, req.get('authorization')), access = await authorized(s, grant);
    const version = await s.versions.findOne({ _id: access.versionId, pageId: access.page._id });
    demand(version && formatOf(version) === 'html', 404, 'HTML document unavailable.');
    const expires = Math.min(Date.now() + 5 * 60000, access.grant.expiresAt.getTime());
    const ticket = sign(s, { kind: 'access', pageId: access.page._id, versionId: null, grant, session: '', device: device(s, req, res), expires });
    res.json({ url: `/api/v1/html/${ticket}`, expiresAt: expires });
  });
  r.get('/html/:ticket', async (req, res) => {
    const ticket = verify(s, String(req.params.ticket));
    demand(same(ticket.device, s.hash(cookie(req, 'ug_device'))), 403, 'HTML ticket is not valid on this device.');
    let content: string;
    if (ticket.kind === 'access') {
      await reconcile(s);
      const access = await authorized(s, ticket.grant);
      demand(access.page._id === ticket.pageId, 403, 'HTML document unavailable.');
      const version = await s.versions.findOne({ _id: access.versionId, pageId: access.page._id });
      demand(version && formatOf(version) === 'html', 404, 'HTML document unavailable.');
      content = version.markdown;
    } else {
      demand(await adminSession(s, req) && same(ticket.session, s.hash(cookie(req, 'ug_admin'))), 401, 'Sign in again to view this preview.');
      const page = await s.pages.findOne({ _id: ticket.pageId });
      demand(page, 404, 'Page unavailable.');
      if (ticket.versionId) {
        const version = await s.versions.findOne({ _id: ticket.versionId, pageId: page._id });
        demand(version && formatOf(version) === 'html', 404, 'HTML version unavailable.');
        content = version.markdown;
      } else {
        demand(formatOf(page.draft) === 'html', 422, 'This draft is not HTML.');
        content = page.draft.markdown;
      }
    }
    send(s, res, content);
  });
  return r;
}

export function adminHtmlRoutes(s: Store) {
  const r = Router();
  r.post('/pages/:id/html-ticket', async (req, res) => {
    const pageId = id.parse(req.params.id);
    const body = z.strictObject({ versionId: id.optional() }).parse(req.body ?? {});
    const page = await s.pages.findOne({ _id: pageId });
    demand(page, 404, 'Page not found.');
    if (body.versionId) {
      const version = await s.versions.findOne({ _id: body.versionId, pageId });
      demand(version, 404, 'Version not found.'); demand(formatOf(version) === 'html', 422, 'This version is not HTML.');
    } else demand(formatOf(page.draft) === 'html', 422, 'This draft is not HTML.');
    const expires = Date.now() + 5 * 60000;
    const ticket = sign(s, { kind: 'admin', pageId, versionId: body.versionId ?? null, grant: '',
      session: s.hash(cookie(req, 'ug_admin')), device: device(s, req, res), expires });
    res.json({ url: `/api/v1/html/${ticket}`, expiresAt: expires });
  });
  return r;
}
