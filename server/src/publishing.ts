import { randomUUID } from 'node:crypto';
import type { ClientSession } from 'mongodb';
import type { Store } from './database';
import { formatOf, references, type Draft, type Page, type Settings, type Version } from '../../shared/schema';
import { demand, now } from './http';

export async function verifyMedia(s: Store, ids: string[], session: ClientSession) {
  if (!ids.length) return;
  // Taking a write lock also serializes a competing unused-media deletion.
  const r = await s.media.updateMany({ _id: { $in: ids } }, { $set: { updatedAt: now() } }, { session });
  demand(r.matchedCount === ids.length, 422, 'A referenced media item does not exist.');
}
export async function checkDraft(s: Store, draft: Draft, config: Settings, session: ClientSession) {
  demand(Buffer.byteLength(draft.markdown) <= Math.min(config.markdownBytes, s.env.MAX_MARKDOWN_BYTES), 413, 'Document content exceeds the configured limit.');
  const refs = references(draft.markdown);
  await verifyMedia(s, refs, session);
  return refs;
}
export function newPage(draft: Draft): Page {
  const timestamp = now(), normalized = { ...draft, format: formatOf(draft) };
  return { _id: randomUUID(), draft: normalized, mediaIds: references(normalized.markdown), draftRev: 1, accessRev: 0, sequence: 0,
    publishedId: null, scheduledId: null, publishAt: null, unpublishAt: null, maintenance: false, archived: false,
    deletedAt: null, createdAt: timestamp, updatedAt: timestamp };
}
export async function snapshot(s: Store, p: Page, summary: string, session: ClientSession) {
  const version: Version = { ...p.draft, _id: randomUUID(), pageId: p._id, number: ++p.sequence,
    mediaIds: p.mediaIds, createdAt: now(), summary };
  await s.versions.insertOne(version, { session });
  return version._id;
}
export async function trimHistory(s: Store, p: Page, keep: number, session: ClientSession) {
  const excess = await s.versions.find({ pageId: p._id }, { session, projection: { _id: 1 } }).sort({ number: -1 }).skip(keep).toArray();
  const ids = excess.map(v => v._id).filter(i => i !== p.publishedId && i !== p.scheduledId);
  if (ids.length) await s.versions.deleteMany({ _id: { $in: ids } }, { session });
}
export async function reconcile(s: Store) {
  const time = now();
  const due = s.pages.find({ deletedAt: null, archived: false, $or: [
    { publishAt: { $type: 'string', $lte: time } }, { unpublishAt: { $type: 'string', $lte: time } },
  ] }, { projection: { _id: 1 } });
  for await (const item of due) await s.transaction(async session => {
    const p = await s.pages.findOne({ _id: item._id, deletedAt: null, archived: false }, { session });
    if (!p) return;
    const publish = p.publishAt && p.publishAt <= time && p.scheduledId;
    const unpublish = p.unpublishAt && p.unpublishAt <= time;
    if (!publish && !unpublish) return;
    if (publish) { p.publishedId = p.scheduledId; p.scheduledId = null; p.publishAt = null; }
    if (unpublish) { p.publishedId = null; p.unpublishAt = null; p.accessRev++; }
    p.updatedAt = time;
    await s.pages.replaceOne({ _id: p._id }, p, { session });
    await s.log(unpublish ? 'Scheduled unpublish' : 'Scheduled publish', p._id, '', 'success', session);
  });
}
export async function erasePage(s: Store, pageId: string, session: ClientSession) {
  await s.grants.deleteMany({ pageId }, { session });
  await s.codes.deleteMany({ pageId }, { session });
  await s.versions.deleteMany({ pageId }, { session });
  await s.pages.deleteOne({ _id: pageId }, { session });
}
export async function housekeeping(s: Store) {
  const config = await s.config(), before = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  await s.analytics.deleteMany({ day: { $lt: before(config.analyticsDays).slice(0, 10) } });
  await s.logs.deleteMany({ at: { $lt: before(config.logDays) } });
  const overLimit = s.versions.aggregate<{_id:string}>([{ $group:{ _id:'$pageId',count:{ $sum:1 } } },{ $match:{ count:{ $gt:config.versionRetention } } }]);
  for await (const group of overLimit) await s.transaction(async session=>{
    const p=await s.pages.findOne({_id:group._id},{session});if(p)await trimHistory(s,p,config.versionRetention,session);
  });
  for await (const p of s.pages.find({ deletedAt: { $type: 'string', $lt: before(config.recycleDays) } }, { projection: { _id: 1 } })) {
    await s.transaction(async session => {
      if (await s.pages.findOne({ _id: p._id, deletedAt: { $type: 'string', $lt: before(config.recycleDays) } }, { session })) await erasePage(s, p._id, session);
    });
  }
}
