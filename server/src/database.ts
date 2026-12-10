import { createHmac, randomUUID } from 'node:crypto';
import { MongoClient, GridFSBucket, type ClientSession } from 'mongodb';
import { type AccessCode, type Page, type Settings, type Version, type Media, type Activity, analyticsSchema } from '../../shared/schema';
import type { z } from 'zod';
import { initialSettings, type Env } from './config';

interface Grant { _id: string; pageId: string; codeId: string; codeRev: number; pageRev: number; issuedAt: Date; expiresAt: Date; lastActivity: Date; revoked: boolean }
interface Session { _id: string; expiresAt: Date; lastActivity: Date; credential: string; revoked: boolean }
interface Expiring { _id: string; expiresAt: Date }
export async function connect(env: Env) {
  const client = new MongoClient(env.MONGODB_URI, { maxPoolSize: env.MONGODB_MAX_POOL_SIZE, serverSelectionTimeoutMS: 12000 });
  await client.connect();
  const db = client.db('unigate');
  const pages = db.collection<Page>('pages'), versions = db.collection<Version>('page_versions'), codes = db.collection<AccessCode>('access_codes');
  const grants = db.collection<Grant>('visitor_grants'), sessions = db.collection<Session>('admin_sessions');
  const challenges = db.collection<Expiring>('login_challenges'), rates = db.collection<Expiring & { hits: number }>('rate_limits');
  const media = db.collection<Media>('media'), analytics = db.collection<z.infer<typeof analyticsSchema>>('analytics');
  const settings = db.collection<{ _id: string; revision: number; value: Settings }>('settings');
  const logs = db.collection<Activity>('activity_logs'), budget = db.collection<{ _id: string; bytes: number }>('storage');
  const stages = db.collection<{ _id: string; fileId: string; expiresAt: Date; digest: string; busyUntil: Date | null }>('restore_stages');
  const bucket = new GridFSBucket(db, { bucketName: 'assets' });
  try {
    await Promise.all([
      pages.createIndex({ deletedAt: 1, updatedAt: -1 }), pages.createIndex({ publishAt: 1 }), pages.createIndex({ unpublishAt: 1 }), pages.createIndex({ mediaIds: 1 }),
      codes.createIndex({ code: 1 }, { unique: true }), codes.createIndex({ pageId: 1 }), codes.createIndex({ expiresAt: 1 }),
      versions.createIndex({ pageId: 1, number: -1 }, { unique: true }), versions.createIndex({ mediaIds: 1 }),
      ...[grants, sessions, challenges, rates].map(c => c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })),
      grants.createIndex({ codeId: 1 }), grants.createIndex({ pageId: 1 }),
      analytics.createIndex({ day: 1, pageId: 1, codeId: 1 }, { unique: true }), logs.createIndex({ at: -1 }),
      media.createIndex({ createdAt: -1 }), stages.createIndex({ expiresAt: 1 }),
      settings.updateOne({ _id: 'site' }, { $setOnInsert: { revision: 1, value: initialSettings(env) } }, { upsert: true }),
      budget.updateOne({ _id: 'media' }, { $setOnInsert: { bytes: 0 } }, { upsert: true }),
    ]);
    // Transactions are essential for access limits. Refuse a standalone mongod.
    const hello = await db.command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('UniGate requires a MongoDB replica set.');
    const limits=initialSettings(env);
    for (const key of ['markdownBytes','pdfBytes','imageBytes','videoBytes','audioBytes','attachmentBytes','storageMB'] as const) {
      const field=`value.${key}` as const;
      await settings.updateOne({_id:'site',[field]:{$gt:limits[key]}},{$set:{[field]:limits[key]},$inc:{revision:1}});
    }
  } catch (err) { await client.close(); throw err; }
  const hash = (value: string) => createHmac('sha256', env.SESSION_SECRET).update(value).digest('base64url');
  const credential = hash(`password:${env.ADMIN_PASSWORD_HASH}`);
  return { env, client, db, bucket, pages, codes, versions, grants, sessions, challenges, rates, media, analytics, settings, logs, stages, budget, hash, credential,
    async config(session?: ClientSession) { return (await settings.findOne({ _id: 'site' }, { session }))!.value; },
    async transaction<T>(work: (s: ClientSession) => Promise<T>) { return client.withSession(s => s.withTransaction(() => work(s), { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })); },
    async log(action: string, resource: string, summary = '', outcome: Activity['outcome'] = 'success', session?: ClientSession) {
      await logs.insertOne({ _id: randomUUID(), action, resource, summary, outcome, at: new Date().toISOString() }, { session });
    },
  };
}
export type Store = Awaited<ReturnType<typeof connect>>;
