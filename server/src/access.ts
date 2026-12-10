import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import type { ClientSession } from 'mongodb';
import type { Store } from './database';
import { adminSession, cookie, demand, HttpError, limiter, now, putCookie, requireAdmin, token } from './http';
import { reconcile } from './publishing';
import { codeFormat, publicSettings } from '../../shared/schema';

export async function authorized(s: Store, key: string, session?: ClientSession) {
  const grant = await s.grants.findOne({ _id: key, expiresAt: { $gt: new Date() }, revoked: false }, { session });
  demand(grant, 401, 'Your access has ended.');
  const config = await s.config(session);
  demand(!config.maintenance, 403, config.maintenanceMessage || 'Gateway under maintenance.');
  const page = await s.pages.findOne({ _id: grant.pageId, accessRev: grant.pageRev, deletedAt: null, maintenance: false, archived: false }, { session });
  const code = await s.codes.findOne({ _id: grant.codeId, pageId: grant.pageId, revision: grant.codeRev, enabled: true }, { session });
  demand(page?.publishedId && code && (!code.expiresAt || code.expiresAt > now()), 401, 'Your access has ended.');
  if (!session && Date.now() - grant.lastActivity.getTime() > 300000) await s.grants.updateOne({ _id: key }, { $set: { lastActivity: new Date() } });
  return { grant, page, versionId: page.publishedId };
}
export function bearer(s: Store, header?: string) {
  demand(header && /^Bearer [\w-]{43}$/.test(header), 401, 'Enter an access code to continue.');
  return s.hash(header.slice(7));
}
export function accessRoutes(s: Store) {
  const r = Router(); let verifying = 0;
  r.get('/public/settings', async (_req, res) => { res.json(publicSettings(await s.config())); });
  r.post('/access/redeem', limiter(s, 'redeem', 30, 10 * 60000), async (req, res) => {
    const data = z.strictObject({ code: codeFormat, requestId: z.uuidv4() }).safeParse(req.body);
    const config = await s.config();
    demand(data.success, 400, config.errorMessage);
    const { code, requestId } = data.data;
    if (code === s.env.ADMIN_GATE_CODE) {
      const raw = token(), ttl = 5 * 60000;
      await s.challenges.insertOne({ _id: s.hash(raw), expiresAt: new Date(Date.now() + ttl) });
      putCookie(s, res, 'ug_challenge', raw, ttl);
      return res.json({ kind: 'challenge' });
    }
    await reconcile(s);
    const raw = s.hash(`redemption:${requestId}:${code}`), key = s.hash(raw);
    try {
      const expiresAt = await s.transaction(async session => {
        const existing = await s.grants.findOne({ _id: key }, { session });
        if (existing) return (await authorized(s, key, session)).grant.expiresAt;
        const settings = await s.config(session);
        const c = await s.codes.findOne({ code }, { session });
        demand(c, 403, 'Unknown code');
        demand(!settings.maintenance, 403, 'Global maintenance');
        demand(c.enabled, 403, 'Disabled code');
        demand(!c.expiresAt || c.expiresAt > now(), 403, 'Expired code');
        demand(c.maximum === null || c.count < c.maximum, 403, 'Redemption limit reached');
        const page = await s.pages.findOne({ _id: c.pageId, deletedAt: null, archived: false, maintenance: false }, { session });
        demand(page?.publishedId, 403, 'Page unavailable');
        const date = new Date(), day = date.toISOString().slice(0,10);
        const expiresAt = new Date(Math.min(date.getTime() + settings.visitorMinutes * 60000, c.expiresAt ? Date.parse(c.expiresAt) : Infinity));
        await s.codes.updateOne({ _id: c._id }, { $inc: { count: 1 }, $set: { lastUsedAt: date.toISOString() } }, { session });
        await s.grants.insertOne({ _id: key, codeId: c._id, pageId: page._id, codeRev: c.revision, pageRev: page.accessRev,
          issuedAt: date, lastActivity: date, expiresAt, revoked: false }, { session });
        await s.analytics.updateOne({ _id: `${day}:${page._id}:${c._id}` }, { $setOnInsert: { day, pageId: page._id, codeId: c._id }, $inc: { count: 1 } }, { upsert: true, session });
        return expiresAt;
      });
      if (!cookie(req, 'ug_device')) putCookie(s, res, 'ug_device', token(), 24 * 3600000);
      res.json({ kind: 'content', grant: raw, expiresAt });
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      await s.log('Redemption denied', 'Access portal', e.message, 'denied');
      throw new HttpError(403, config.errorMessage);
    }
  });
  r.get(['/access/status', '/content', '/content/version'], async (req, res) => {
    await reconcile(s);
    const a = await authorized(s, bearer(s, req.get('authorization')));
    if (req.path === '/content') {
      const v = await s.versions.findOne({ _id: a.versionId, pageId: a.page._id });
      demand(v, 404, 'Page unavailable.');
      res.json(v);
    } else res.json({ versionId: a.versionId, expiresAt: a.grant.expiresAt });
  });
  r.post('/access/revoke', async (req, res) => {
    await s.grants.updateOne({ _id: bearer(s, req.get('authorization')) }, { $set: { revoked: true } }); res.sendStatus(204);
  });
  r.get('/auth/admin/session', async (req, res) => {
    const session = await adminSession(s, req);
    res.json({ authenticated: !!session, csrf: session ? s.hash(`csrf:${session._id}`) : null,
      challenge: !session && !!await s.challenges.findOne({ _id: s.hash(cookie(req, 'ug_challenge')), expiresAt: { $gt: new Date() } }) });
  });
  r.post('/auth/admin/login', limiter(s, 'login', 8, 15 * 60000), async (req, res) => {
    const challenge = s.hash(cookie(req, 'ug_challenge'));
    demand(await s.challenges.findOne({ _id: challenge, expiresAt: { $gt: new Date() } }), 401, 'Return to the access portal.');
    const { password } = z.strictObject({ password: z.string().min(1).max(512) }).parse(req.body);
    demand(verifying < 2,429,'Sign-in is busy. Try again shortly.');
    verifying++; let valid = false;
    try { valid = await argon2.verify(s.env.ADMIN_PASSWORD_HASH, password); } finally { verifying--; }
    if (!valid) {
      await s.log('Sign-in denied', 'Administration', 'Incorrect password', 'denied');
      throw new HttpError(401, 'The password was not accepted.');
    }
    const raw = token(), ttl = s.env.ADMIN_SESSION_TTL_MINUTES * 60000, key = s.hash(raw);
    await s.transaction(async session => {
      demand((await s.challenges.deleteOne({ _id: challenge, expiresAt: { $gt: new Date() } }, { session })).deletedCount, 401, 'Challenge expired.');
      await s.sessions.deleteOne({ _id: s.hash(cookie(req, 'ug_admin')) }, { session });
      await s.sessions.insertOne({ _id: key, expiresAt: new Date(Date.now() + ttl), lastActivity: new Date(), credential: s.credential, revoked: false }, { session });
      await s.log('Signed in', 'Administration', '', 'success', session);
    });
    putCookie(s, res, 'ug_admin', raw, ttl); putCookie(s, res, 'ug_challenge', '', 0);
    res.json({ authenticated: true, csrf: s.hash(`csrf:${key}`) });
  });
  r.post('/auth/admin/logout', requireAdmin(s), async (req, res) => {
    await s.sessions.deleteOne({ _id: s.hash(cookie(req, 'ug_admin')) });
    putCookie(s, res, 'ug_admin', '', 0); await s.log('Signed out', 'Administration'); res.sendStatus(204);
  });
  return r;
}
