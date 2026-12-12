import { Router } from 'express';
import { z } from 'zod';
import type { ClientSession, Filter } from 'mongodb';
import type { Store } from './database';
import { draftSchema, formatOf, id, instant, type Page } from '../../shared/schema';
import { checkDraft, erasePage, newPage, snapshot, trimHistory } from './publishing';
import { demand, now, paging } from './http';

const ops = ['publish','unpublish','archive','trash','restore','purge','duplicate','cancel-schedule'] as const;
async function operation(s: Store, pageId: string, op: typeof ops[number], session: ClientSession, revision?: number) {
  const p = await s.pages.findOne({ _id: pageId }, { session });
  demand(p, 404, 'Page not found.');
  if (revision !== undefined) demand(p.draftRev === revision, 409, 'Draft changed. Reload before publishing.');
  demand((op === 'restore' || op === 'purge') === !!p.deletedAt, 409, 'Page is not in the required state.');
  if (op === 'purge') await erasePage(s, p._id, session);
  else if (op === 'duplicate') {
    const copy = newPage({ ...p.draft, title: `${p.draft.title.slice(0,170)} (copy)` });
    await s.pages.insertOne(copy, { session });
  } else {
    if (op === 'publish') { p.publishedId = await snapshot(s, p, 'Published snapshot', session); p.archived = false; p.scheduledId = null; p.publishAt = null; }
    if (['unpublish','archive','trash','restore'].includes(op)) {
      p.publishedId = null; p.accessRev++; p.archived = op === 'archive'; p.deletedAt = op === 'trash' ? now() : null;
    }
    if (['unpublish','archive','trash','restore','cancel-schedule'].includes(op)) { p.publishAt = null; p.unpublishAt = null; p.scheduledId = null; }
    p.updatedAt = now();
    await s.pages.replaceOne({ _id: p._id }, p, { session });
    await trimHistory(s, p, (await s.config(session)).versionRetention, session);
  }
  await s.log(`Page: ${op}`, p._id, p.draft.title, 'success', session);
}
export function pageRoutes(s: Store) {
  const r = Router();
  r.get(['/pages','/recycle-bin','/schedule'], async (req, res) => {
    const q = paging(req);
    const filter: Filter<Page> = { deletedAt: req.path === '/recycle-bin' ? { $ne: null } : null };
    if (q.q) filter.$or = [{ 'draft.title': q.text }, { 'draft.tags': q.text }];
    if (req.path === '/schedule') filter.$and = [{ $or: [{ publishAt: { $ne: null } }, { unpublishAt: { $ne: null } }] }];
    if (q.filter === 'Published') filter.publishedId = { $ne: null };
    if (q.filter === 'Draft') Object.assign(filter, { publishedId: null, scheduledId: null, archived: false });
    if (q.filter === 'Archived') filter.archived = true;
    if (q.filter === 'Scheduled') filter.scheduledId = { $ne: null };
    const [items, total] = await Promise.all([s.pages.find(filter, { projection: { 'draft.markdown': 0 } }).sort(q.sort === 'name' ? { 'draft.title': 1 } : { updatedAt: q.sort === 'oldest' ? 1 : -1 }).skip(q.skip).limit(q.limit).toArray(), s.pages.countDocuments(filter)]);
    res.json({ items, total });
  });
  r.post('/pages', async (req, res) => {
    const draft = draftSchema.parse(req.body);
    const p = newPage(draft);
    await s.transaction(async session => {
      await checkDraft(s, draft, await s.config(session), session);
      await s.pages.insertOne(p, { session }); await s.log('Page created', p._id, draft.title, 'success', session);
    }); res.status(201).json(p);
  });
  r.post('/pages/bulk', async (req, res) => {
    const b = z.strictObject({ ids: z.array(id).min(1).max(50), action: z.enum(ops) }).parse(req.body);
    await s.transaction(async session => { for (const key of new Set(b.ids)) await operation(s, key, b.action, session); });
    res.sendStatus(204);
  });
  r.get('/pages/:id', async (req, res) => { const p = await s.pages.findOne({ _id: id.parse(req.params.id) }); demand(p, 404, 'Page not found.'); res.json(p); });
  r.patch('/pages/:id', async (req, res) => {
    const key = id.parse(req.params.id);
    const b = z.strictObject({ draft: draftSchema, revision: z.int().positive(), maintenance: z.boolean().optional(), checkpoint: z.boolean().default(false) }).parse(req.body);
    res.json(await s.transaction(async session => {
      const p = await s.pages.findOne({ _id: key, deletedAt: null }, { session });
      demand(p, 404, 'Page not found.'); demand(p.draftRev === b.revision, 409, 'This draft changed in another editor.');
      const config = await s.config(session);
      p.mediaIds = await checkDraft(s, b.draft, config, session); p.draft = b.draft; p.draftRev++; p.updatedAt = now();
      if (b.maintenance !== undefined) p.maintenance = b.maintenance;
      if (b.checkpoint) await snapshot(s, p, 'Manual save', session);
      await s.pages.replaceOne({ _id: key }, p, { session });
      await trimHistory(s, p, config.versionRetention, session);
      await s.log(b.checkpoint ? 'Draft saved' : 'Draft autosaved', key, p.draft.title, 'success', session);
      return p;
    }));
  });
  r.get('/pages/:id/versions', async (req, res) => {
    const q = paging(req), pageId = id.parse(req.params.id);
    res.json({ items: await s.versions.find({ pageId }).sort({ number: -1 }).skip(q.skip).limit(q.limit).toArray(), total: await s.versions.countDocuments({ pageId }) });
  });
  r.post('/pages/:id/versions/:version/restore', async (req, res) => {
    const pageId = id.parse(req.params.id), versionId = id.parse(req.params.version);
    await s.transaction(async session => {
      const v = await s.versions.findOne({ _id: versionId, pageId }, { session });
      const p = await s.pages.findOne({ _id: pageId, deletedAt: null }, { session });
      demand(v && p, 404, 'Version unavailable.');
      await snapshot(s, p, 'Before version restoration', session);
      const { title, description, markdown, tags, layout } = v;
      p.draft = { title, description, markdown, tags, layout, format: formatOf(v) }; p.draftRev++; p.mediaIds = v.mediaIds; p.updatedAt = now();
      await s.pages.replaceOne({ _id: pageId }, p, { session }); await trimHistory(s, p, (await s.config(session)).versionRetention, session);
      await s.log('Version restored to draft', pageId, `Version ${v.number}`, 'success', session);
    }); res.sendStatus(204);
  });
  r.post('/pages/:id/schedule', async (req, res) => {
    const b = z.strictObject({ publishAt: instant.nullable(), unpublishAt: instant.nullable(), revision: z.int().positive() }).parse(req.body);
    demand((b.publishAt || b.unpublishAt) && (!b.publishAt || b.publishAt > now()) && (!b.unpublishAt || b.unpublishAt > now()) && (!b.publishAt || !b.unpublishAt || b.unpublishAt > b.publishAt), 400, 'Choose future instants in chronological order.');
    await s.transaction(async session => {
      const p = await s.pages.findOne({ _id: id.parse(req.params.id), deletedAt: null, archived: false }, { session });
      demand(p, 404, 'Page unavailable.'); demand(p.draftRev === b.revision, 409, 'Draft revision changed.');
      p.scheduledId = b.publishAt ? await snapshot(s, p, 'Scheduled snapshot', session) : null;
      p.publishAt = b.publishAt; p.unpublishAt = b.unpublishAt; p.updatedAt = now();
      await s.pages.replaceOne({ _id: p._id }, p, { session }); await trimHistory(s, p, (await s.config(session)).versionRetention, session);
      await s.log('Schedule updated', p._id, p.draft.title, 'success', session);
    }); res.sendStatus(204);
  });
  r.post('/pages/:id/:action', async (req, res) => {
    const op = z.enum(ops).parse(req.params.action), key = id.parse(req.params.id);
    const b = z.object({ revision: z.int().positive().optional() }).parse(req.body ?? {});
    await s.transaction(session => operation(s, key, op, session, b.revision)); res.sendStatus(204);
  });
  r.delete('/pages/:id', async (req, res) => { await s.transaction(ss => operation(s, id.parse(req.params.id), 'trash', ss)); res.sendStatus(204); });
  return r;
}
