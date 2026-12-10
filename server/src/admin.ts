import { randomInt, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Document, ClientSession } from 'mongodb';
import { appearanceSchema, codeInput, codePatch, id, settingsSchema, type AccessCode, type Settings } from '../../shared/schema';
import { scopeCss } from '../../shared/custom-css';
import { initialSettings } from './config';
import type { Store } from './database';
import { demand, HttpError, now, paging } from './http';
import { verifyMedia } from './publishing';

export async function validateConfig(s: Store, cfg: Settings, session: ClientSession) {
  try { scopeCss(cfg.appearance.customCss); } catch { throw new HttpError(422, 'Custom CSS contains an unsupported selector or declaration.'); }
  const bounds = initialSettings(s.env);
  for (const k of ['storageMB','markdownBytes','imageBytes','audioBytes','videoBytes','attachmentBytes','pdfBytes'] as const)
    demand(cfg[k] <= bounds[k], 422, `${k} exceeds the environment limit.`);
  const ids = [...new Set([cfg.logo, cfg.favicon, cfg.appearance.wallpaper].filter(x => id.safeParse(x).success))];
  await verifyMedia(s, ids, session);
  if (ids.length) demand(await s.media.countDocuments({ _id: { $in: ids }, visibility: 'branding', mime: /^image\// }, { session }) === ids.length, 422, 'Choose explicitly public branding images.');
}
const codeStatus: Document = { $switch: { branches: [
  { case: { $eq: ['$enabled', false] }, then: 'Disabled' }, { case: { $and: ['$expiresAt', { $lte: ['$expiresAt', now()] }] }, then: 'Expired' },
  { case: { $and: ['$maximum', { $gte: ['$count','$maximum'] }] }, then: 'Exhausted' },
  { case: { $or: [{ $not: ['$page.publishedId'] }, '$page.deletedAt', '$page.maintenance', '$page.archived'] }, then: 'Unpublished page' },
], default: 'Active' } };
function codeList(): Document[] {
  const status = structuredClone(codeStatus); status.$switch.branches[1].case.$and[1].$lte[1] = now();
  return [{ $lookup: { from: 'pages', localField: 'pageId', foreignField: '_id', pipeline: [{ $project: { 'draft.title': 1, publishedId: 1, deletedAt: 1, archived: 1, maintenance: 1 } }], as: 'page' } },
    { $unwind: { path: '$page', preserveNullAndEmptyArrays: true } }, { $set: { status, pageTitle: '$page.draft.title' } }, { $unset: 'page' }];
}
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function generateCode() { return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(''); }
export function adminRoutes(s: Store) {
  const r = Router();
  r.get('/dashboard', async (_req, res) => {
    const [counts, statuses, visits, storage, recent, cfg] = await Promise.all([
      s.pages.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: null, pages: { $sum: 1 },
        published: { $sum: { $cond: ['$publishedId', 1, 0] } }, drafts: { $sum: { $cond: [{ $or: ['$publishedId','$scheduledId','$archived'] }, 0, 1] } }, scheduled: { $sum: { $cond: ['$scheduledId',1,0] } } } }]).next(),
      s.codes.aggregate([...codeList(), { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
      s.analytics.aggregate([{ $group: { _id: null, total: { $sum: '$count' }, today: { $sum: { $cond: [{ $eq: ['$day', now().slice(0,10)] }, '$count', 0] } } } }]).next(),
      s.budget.findOne({ _id: 'media' }), s.logs.find().sort({ at: -1 }).limit(8).toArray(), s.config(),
    ]);
    res.json({ pages: counts?.pages ?? 0, published: counts?.published ?? 0, drafts: counts?.drafts ?? 0, scheduled: counts?.scheduled ?? 0,
      active: statuses.find(x => x._id === 'Active')?.n ?? 0, expired: statuses.find(x => x._id === 'Expired')?.n ?? 0,
      visits: visits?.total ?? 0, today: visits?.today ?? 0, bytes: storage?.bytes ?? 0, budget: cfg.storageMB * 1048576, recent });
  });
  r.get('/codes', async (req, res) => {
    const q = paging(req);
    const pipeline = codeList();
    if (q.q) pipeline.push({ $match: { $or: [{ code: q.text }, { label: q.text }, { pageTitle: q.text }] } });
    if (q.filter) pipeline.push({ $match: { status: q.filter } });
    const [out] = await s.codes.aggregate([...pipeline, { $facet: { items: [
      { $sort: q.sort === 'name' ? { code: 1 } : q.sort === 'visits' ? { count: -1 } : { updatedAt: q.sort === 'oldest' ? 1 : -1 } },
      { $skip: q.skip }, { $limit: q.limit }], total: [{ $count: 'n' }] } }]).toArray();
    res.json({ items: out.items, total: out.total[0]?.n ?? 0 });
  });
  r.post('/codes', async (req, res) => {
    const b = codeInput.parse(req.body);
    demand(b.code !== s.env.ADMIN_GATE_CODE, 409, 'Reserved access code.');
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = b.code ?? generateCode(); if (code === s.env.ADMIN_GATE_CODE) continue;
      try {
        const c = await s.transaction(async session => {
          const p = await s.pages.findOneAndUpdate({ _id: b.pageId, deletedAt: null }, { $set: { updatedAt: now() } }, { session });
          demand(p, 404, 'Page not found.');
          const cfg = await s.config(session);
          const c: AccessCode = { ...b, code, _id: randomUUID(), count: 0, revision: 1, lastUsedAt: null,
            expiresAt: b.expiresAt === undefined ? (cfg.defaultExpiryDays ? new Date(Date.now()+cfg.defaultExpiryDays*86400000).toISOString() : null) : b.expiresAt,
            maximum: b.maximum === undefined ? cfg.defaultMaximum || null : b.maximum, createdAt: now(), updatedAt: now() };
          await s.codes.insertOne(c, { session }); await s.log('Code created', c._id, '', 'success', session); return c;
        }); return res.status(201).json(c);
      } catch (e) { if (b.code || (e as {code?: number}).code !== 11000) throw e; }
    } throw new HttpError(503, 'Could not allocate a unique code.');
  });
  r.patch('/codes/:id', async (req, res) => {
    const key = id.parse(req.params.id), patch = codePatch.parse(req.body);
    demand(patch.code !== s.env.ADMIN_GATE_CODE, 409, 'Reserved access code.');
    await s.transaction(async session => {
      const c = await s.codes.findOne({ _id: key }, { session }); demand(c, 404, 'Code not found.');
      if (patch.pageId) demand(await s.pages.findOneAndUpdate({ _id: patch.pageId, deletedAt: null }, { $set: { updatedAt: now() } }, { session }), 404, 'Page unavailable.');
      const revoke = (patch.code !== undefined && c.code !== patch.code) || (patch.enabled !== undefined && c.enabled !== patch.enabled) ||
        (patch.pageId !== undefined && c.pageId !== patch.pageId) || (patch.expiresAt !== undefined && patch.expiresAt !== c.expiresAt);
      await s.codes.updateOne({ _id: key }, { $set: { ...patch, updatedAt: now() }, $inc: { revision: revoke ? 1 : 0 } }, { session });
      await s.log('Code updated', key, '', 'success', session);
    }); res.sendStatus(204);
  });
  r.post('/codes/bulk', async (req, res) => {
    const b = z.strictObject({ ids: z.array(id).min(1).max(100), action: z.enum(['enable','disable','delete']) }).parse(req.body);
    const filter = { _id: { $in: b.ids } };
    await s.transaction(async session => {
      if (b.action === 'delete') await s.codes.deleteMany(filter, { session });
      else await s.codes.updateMany({ ...filter, enabled: b.action === 'disable' }, { $set: { enabled: b.action === 'enable', updatedAt: now() }, $inc: { revision: 1 } }, { session });
      await s.log(`Codes: ${b.action}`, 'Access codes', `${b.ids.length} selected`, 'success', session);
    }); res.sendStatus(204);
  });
  r.delete('/codes/:id', async (req, res) => { const key = id.parse(req.params.id); await s.codes.deleteOne({ _id: key }); await s.log('Code deleted',key); res.sendStatus(204); });
  r.get(['/settings','/appearance'], async (req, res) => {
    const cfg = (await s.settings.findOne({ _id: 'site' }))!;
    res.json({ revision: cfg.revision, value: req.path === '/appearance' ? cfg.value.appearance : cfg.value });
  });
  r.patch(['/settings','/appearance'], async (req, res) => {
    const b = z.strictObject({ revision: z.int().positive(), value: z.unknown() }).parse(req.body);
    res.json(await s.transaction(async session => {
      const cfg = req.path === '/settings' ? settingsSchema.parse(b.value) : { ...await s.config(session), appearance: appearanceSchema.parse(b.value) };
      await validateConfig(s, cfg, session);
      const updated = await s.settings.findOneAndUpdate({ _id: 'site', revision: b.revision }, { $set: { value: cfg }, $inc: { revision: 1 } }, { session, returnDocument: 'after' });
      demand(updated, 409, 'Configuration was changed in another session. Reload before saving.');
      await s.log('Configuration saved', req.path.slice(1), '', 'success', session); return { revision: updated.revision };
    }));
  });
  r.post('/settings/reset', async (_req, res) => { await s.settings.updateOne({ _id: 'site' }, { $set: { value: initialSettings(s.env) }, $inc: { revision: 1 } }); await s.log('Configuration reset','Website settings'); res.sendStatus(204); });
  r.get('/activity', async (req, res) => { const q = paging(req), filter = q.q ? { $or: [{ action: q.text }, { summary: q.text }, { resource: q.text }] } : {}; res.json({ items: await s.logs.find(filter).sort({ at: -1 }).skip(q.skip).limit(q.limit).toArray(), total: await s.logs.countDocuments(filter) }); });
  r.get('/analytics', async (req, res) => {
    const q = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), period: z.enum(['daily','monthly']).default('daily'), format: z.enum(['json','csv']).default('json') }).parse(req.query);
    demand(!q.from || !q.to || q.from <= q.to, 400, 'Invalid date range.');
    const match = q.from || q.to ? { day: { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) } } : {};
    if (q.format === 'csv') {
      res.attachment('unigate-redemptions.csv').type('text/csv'); res.write('UTC date,Page ID,Code ID,Redemptions\r\n');
      for await (const a of s.analytics.find(match).sort({ day: 1 })) res.write(`${a.day},${a.pageId},${a.codeId},${a.count}\r\n`);
      return res.end();
    }
    const rank = (field: string, from: string, name: string) => [{ $group: { _id: `$${field}`, count: { $sum: '$count' } } }, { $sort: { count: -1 } }, { $limit: 100 },
      { $lookup: { from, localField: '_id', foreignField: '_id', pipeline: [{ $project: { [name]: 1 } }], as: 'ref' } },
      { $project: { count: 1, label: { $ifNull: [{ $first: `$ref.${name}` }, 'Deleted resource'] } } }];
    const data = await s.analytics.aggregate([{ $match: match }, { $facet: { series: [{ $group: { _id: { $substrBytes: ['$day',0,q.period === 'daily' ? 10 : 7] }, count: { $sum: '$count' } } }, { $sort: { _id: 1 } }], pages: rank('pageId','pages','draft.title'), codes: rank('codeId','access_codes','code') } }]).next();
    res.json(data);
  });
  return r;
}
