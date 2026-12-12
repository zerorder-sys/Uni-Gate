import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import { ObjectId, type Document } from 'mongodb';
import yazl from 'yazl';
import yauzl from 'yauzl';
import { z } from 'zod';
import { pageSchema, versionSchema, codeSchema, mediaSchema, settingsSchema, analyticsSchema, logSchema, formatOf, id, references, type Settings } from '../../shared/schema';
import type { Store } from './database';
import { demand, HttpError, now } from './http';
import { byteLimit, cleanName, fileDigest, gridWrite, inspectFile, receive, temporary } from './media';
import { validateConfig } from './admin';
import { scopeCss } from '../../shared/custom-css';
import { initialSettings } from './config';

const tables = { pages: pageSchema, page_versions: versionSchema, access_codes: codeSchema, media: mediaSchema, analytics: analyticsSchema, activity_logs: logSchema };
type Table = keyof typeof tables;
const names = Object.keys(tables) as Table[];
const metaMax = 48 * 1048576, entryMax = 50000;
interface Entry { name: string; path: string; bytes: number }
async function unpack(path: string, dir: string, max: number) {
  const zip = await new Promise<yauzl.ZipFile>((resolve,reject) => yauzl.open(path,{ lazyEntries: true, strictFileNames: true },(err,z) => err ? reject(new HttpError(422,'Invalid or truncated ZIP archive.')) : resolve(z!)));
  const entries = new Map<string,Entry>(); let bytes = 0, metadata = 0;
  try {
    demand(zip.entryCount <= entryMax,413,'Archive contains too many entries.');
    await new Promise<void>((resolve,reject) => {
      zip.on('error',reject); zip.on('end',resolve);
      zip.on('entry', (e: yauzl.Entry) => { void (async () => {
        const media = /^files\/[\da-f-]{36}\.bin$/.test(e.fileName);
        demand(media || /^(manifest|settings)\.json$/.test(e.fileName) || /^(pages|page_versions|access_codes|media|analytics|activity_logs)\/\d+\.json$/.test(e.fileName),422,'Unexpected archive entry.');
        demand(!entries.has(e.fileName) && !(e.generalPurposeBitFlag & 1) && ((e.externalFileAttributes >>> 16) & 0xf000) !== 0xa000,422,'Unsupported archive entry.');
        bytes += e.uncompressedSize; if (!media) metadata += e.uncompressedSize;
        demand(bytes <= max && metadata <= metaMax && e.uncompressedSize <= (media ? 52428800 : 7*1048576),413,'Archive exceeds expansion limits.');
        // Never use an archive filename as a filesystem path.
        const dest = join(dir,`entry-${entries.size}`);
        const stream = await new Promise<NodeJS.ReadableStream>((ok,fail) => zip.openReadStream(e,(err,v) => err ? fail(err) : ok(v!)));
        await pipeline(stream,byteLimit(e.uncompressedSize),createWriteStream(dest,{ flags: 'wx' }));
        demand((await stat(dest)).size === e.uncompressedSize,422,'Truncated entry.');
        entries.set(e.fileName,{ name: e.fileName,path: dest,bytes: e.uncompressedSize }); zip.readEntry();
      })().catch(reject); });
      zip.readEntry();
    });
  } catch(e) { if(e instanceof HttpError)throw e; throw new HttpError(422,'Invalid ZIP structure or entry data.'); } finally { zip.close(); }
  return entries;
}
async function validated(s: Store, file: string, dir: string) {
  const entries = await unpack(file,dir,s.env.STORAGE_BUDGET_MB*1048576+metaMax);
  const json = async (entry?: Entry) => { demand(entry,422,'Missing archive entry.'); try { return JSON.parse(await readFile(entry.path,'utf8')) as unknown; } catch { throw new HttpError(422,'Invalid archive JSON.'); } };
  z.strictObject({ application: z.literal('UniGate'), schema: z.literal(1), exportedAt: z.iso.datetime() }).parse(await json(entries.get('manifest.json')));
  const settings = settingsSchema.parse(await json(entries.get('settings.json')));
  try {scopeCss(settings.appearance.customCss);}catch{throw new HttpError(422,'Invalid public CSS in backup.');}
  const rows = Object.fromEntries(names.map(n => [n,[]])) as unknown as { [K in Table]: z.infer<(typeof tables)[K]>[] };
  const seen = new Set<string>(), available = new Set<string>(), fileMap = new Map<string,string>();
  for (const entry of entries.values()) {
    const name = entry.name.split('/')[0] as Table;
    if (!Object.hasOwn(tables,name)) continue;
    const doc = tables[name].parse(await json(entry));
    demand(!seen.has(`${name}:${doc._id}`),422,'Duplicate record in backup.'); seen.add(`${name}:${doc._id}`);
    (rows[name] as Document[]).push(doc);
  }
  const cfg = initialSettings(s.env);
  for(const k of ['storageMB','markdownBytes','imageBytes','videoBytes','audioBytes','pdfBytes','attachmentBytes'] as const)
    demand(settings[k]<=cfg[k],422,`Backup ${k} exceeds the configured server maximum.`);
  for (const m of rows.media) {
    demand(cleanName(m.filename)===m.filename,422,'Invalid media filename.');
    const binary = entries.get(`files/${m._id}.bin`); demand(binary && binary.bytes === m.size && await fileDigest(binary.path) === m.checksum,422,'Media size or checksum mismatch.');
    const info = await inspectFile(binary.path,m.filename,m.mime,cfg);
    demand(m.visibility === 'protected' || info.mime.startsWith('image/'),422,'Invalid public branding asset.');
    available.add(m._id); fileMap.set(m._id,binary.path);
  }
  demand([...entries.keys()].filter(n => n.startsWith('files/')).length === available.size,422,'Unlisted file in archive.');
  const pageIds = new Set(rows.pages.map(p => p._id)), versions = new Map(rows.page_versions.map(v => [v._id,v]));
  const validateRefs = (text: string, ids: string[]) => {
    demand(Buffer.byteLength(text)<=cfg.markdownBytes,413,'Backup document content exceeds the server limit.');
    demand([...references(text)].sort().join() === [...ids].sort().join() && ids.every(x => available.has(x)),422,'Invalid media references.');
  };
  for (const p of rows.pages) {
    validateRefs(p.draft.markdown,p.mediaIds);
    demand([p.publishedId,p.scheduledId].every(v => !v || versions.get(v)?.pageId === p._id) && !!p.publishAt === !!p.scheduledId,422,'Invalid version reference.');
    demand(!(p.deletedAt || p.archived) || (!p.publishedId && !p.scheduledId),422,'Deleted or archived pages cannot be published.');
  }
  const numbers = new Set<string>();
  for (const v of rows.page_versions) {
    demand(pageIds.has(v.pageId) && !numbers.has(`${v.pageId}:${v.number}`),422,'Invalid history.');
    numbers.add(`${v.pageId}:${v.number}`); validateRefs(v.markdown,v.mediaIds);
  }
  const branding = new Set(rows.media.filter(m=>m.visibility==='branding' && m.mime.startsWith('image/')).map(m=>m._id));
  for(const ref of [settings.logo,settings.favicon,settings.appearance.wallpaper])if(id.safeParse(ref).success)demand(branding.has(ref),422,'Backup references a missing public branding asset.');
  const codes = new Set<string>();
  for (const c of rows.access_codes) { demand(c.code !== s.env.ADMIN_GATE_CODE && pageIds.has(c.pageId) && !codes.has(c.code),422,'Invalid or reserved code record.'); codes.add(c.code); }
  for (const a of rows.analytics) demand(a._id === `${a.day}:${a.pageId}:${a.codeId}`,422,'Invalid analytics record.');
  return { rows,settings,fileMap };
}
export async function garbageCollect(s: Store) {
  const cutoff = new Date(Date.now()-3600000);
  for await (const stage of s.stages.find({ expiresAt: { $lt: new Date() } })) await s.stages.deleteOne({ _id: stage._id });
  for await (const f of s.bucket.find({ uploadDate: { $lt: cutoff } })) {
    const key = f._id.toHexString();
    if (!await s.media.findOne({ $or: [{ fileId: key },{ thumbnailId: key }] }, { projection: { _id: 1 } }) && !await s.stages.findOne({ fileId: key })) await s.bucket.delete(f._id).catch(() => {});
  }
  // GridFS creates its files record at close. A process crash can leave only chunks.
  const chunks = s.db.collection('assets.chunks');
  const orphan = chunks.aggregate([{ $match: { files_id: { $lt: ObjectId.createFromTime(Math.floor(cutoff.getTime()/1000)) } } }, { $group: { _id: '$files_id' } },
    { $lookup: { from: 'assets.files', localField: '_id', foreignField: '_id', as: 'file' } }, { $match: { file: { $size: 0 } } }]);
  for await (const g of orphan) await chunks.deleteMany({ files_id: g._id });
}
export function backupRoutes(s: Store) {
  const r = Router(); let active: symbol | null = null;
  function acquire() {
    demand(!active,429,'Another archive operation is running.');
    const owner = Symbol(); active = owner;
    return () => { if (active === owner) active = null; };
  }
  r.get('/pages/:id/bundle', async (req,res) => {
    const p = await s.pages.findOne({ _id: id.parse(req.params.id) }); demand(p,404,'Page unavailable.');
    const zip = new yazl.ZipFile(); let text = p.draft.markdown;
    for await (const m of s.media.find({ _id: { $in: p.mediaIds } })) {
      const file = `media/${m._id}-${m.filename}`;
      text = text.replaceAll(`media:${m._id}`,file);
      zip.addReadStreamLazy(file,{ compress:false },cb => cb(null,s.bucket.openDownloadStream(new ObjectId(m.fileId))));
    }
    zip.addBuffer(Buffer.from(text),`document.${formatOf(p.draft)==='html'?'html':'md'}`); res.attachment('unigate-page.zip');
    const done = pipeline(zip.outputStream,res); zip.end(); await done;
  });
  r.get('/backup', async (req,res) => {
    const release = acquire();
    try {
      await temporary(async dir => {
        const zip = new yazl.ZipFile(), dest = join(dir,'export.zip');
        const writing = pipeline(zip.outputStream,createWriteStream(dest)); writing.catch(() => {});
        try {
          let metaBytes = 0, records = 0;
          const add = (name: string,data: unknown) => {
            const buf = Buffer.from(JSON.stringify(data)); metaBytes += buf.length; records++;
            demand(metaBytes <= metaMax && records <= entryMax,413,'Backup metadata exceeds the single-archive limit.');
            zip.addBuffer(buf,name);
          };
          await s.client.withSession({ snapshot:true }, async session => {
            add('manifest.json',{ application:'UniGate',schema:1,exportedAt:now() }); add('settings.json',await s.config(session));
            for (const name of names) {
              if ((name === 'analytics' && req.query.analytics === '0') || (name === 'activity_logs' && req.query.logs === '0')) continue;
              let index = 0;
              for await (const doc of s.db.collection<Document>(name).find({}, { session })) {
                add(`${name}/${index++}.json`,doc);
                if (name === 'media') { records++; zip.addReadStreamLazy(`files/${doc._id}.bin`,{ compress:false },cb => cb(null,s.bucket.openDownloadStream(new ObjectId(doc.fileId)))); }
              }
            }
          });
          zip.end(); await writing; release();
          res.attachment(`unigate-${now().slice(0,10)}.zip`); await pipeline(createReadStream(dest),res);
        } catch (e) { (zip.outputStream as import('node:stream').Readable).destroy(); await writing.catch(() => {}); throw e; }
      });
      await s.log('Backup exported','Backup and restore');
    } finally { release(); }
  });
  r.post('/restore', async (req,res) => {
    const release = acquire();
    try { await temporary(async dir => {
      const path = join(dir,'input.zip'); await receive(req,path,s.env.STORAGE_BUDGET_MB*1048576+metaMax);
      const v = await validated(s,path,dir);
      const summary: Record<string,{ records:number; conflicts:number }> = {};
      for (const table of names) {
        const keys = v.rows[table].map(row => row._id);
        summary[table] = { records:keys.length, conflicts:await s.db.collection<{ _id:string }>(table).countDocuments({ _id: { $in:keys } }) };
      }
      const stageId = randomUUID(), expiresAt = new Date(Date.now()+30*60000);
      demand(await s.stages.countDocuments({ expiresAt:{ $gt:new Date() } }) < 2,429,'Two restore previews are already staged. Apply or discard one first.');
      const fileId = await gridWrite(s,path,'restore-stage.zip');
      await s.stages.insertOne({ _id:stageId,fileId,expiresAt,digest:await fileDigest(path),busyUntil:null });
      release(); res.json({ stageId,expiresAt,summary,settingsName:v.settings.name });
    }); } finally { release(); }
  });
  r.delete('/restore/:id', async (req,res) => {
    const st = await s.stages.findOneAndDelete({ _id:id.parse(req.params.id),busyUntil:null }); demand(st,409,'Stage unavailable.');
    await s.bucket.delete(new ObjectId(st.fileId)); res.sendStatus(204);
  });
  r.post('/restore/:id', async (req,res) => {
    const { policy } = z.strictObject({ policy:z.enum(['abort','replace']) }).parse(req.body), key = id.parse(req.params.id);
    const st = await s.stages.findOneAndUpdate({ _id:key,expiresAt:{ $gt:new Date() },$or:[{ busyUntil:null },{ busyUntil:{ $lt:new Date() } }] },{ $set:{ busyUntil:new Date(Date.now()+15*60000) } });
    demand(st,409,'Restore stage expired or busy.');
    const staged: string[] = []; let committed = false;
    try { await temporary(async dir => {
      const path = join(dir,'restore.zip'); await pipeline(s.bucket.openDownloadStream(new ObjectId(st.fileId)),createWriteStream(path));
      demand(await fileDigest(path) === st.digest,422,'Stage integrity check failed.');
      const v = await validated(s,path,dir);
      for (const m of v.rows.media) {
        m.fileId = await gridWrite(s,v.fileMap.get(m._id)!,m.filename); staged.push(m.fileId);
        m.thumbnailId = null; m.thumbnailBytes = 0;
      }
      await s.transaction(async session => {
        demand(await s.stages.findOne({ _id:key },{ session }),409,'Stage no longer available.');
        let delta = 0;
        for (const table of names) for (const doc of v.rows[table]) {
          const collection = s.db.collection<Document & { _id:string }>(table), old = await collection.findOne({ _id:doc._id },{ session });
          demand(policy !== 'abort' || !old,409,'An existing record conflicts. Choose replace or discard the stage.');
          if (table === 'media') delta += (doc as z.infer<typeof mediaSchema>).size - (old ? old.size+old.thumbnailBytes : 0);
          if (table === 'pages') await s.grants.deleteMany({ pageId:doc._id },{ session });
          if (table === 'access_codes') await s.grants.deleteMany({ codeId:doc._id },{ session });
          await collection.replaceOne({ _id:doc._id },doc,{ session,upsert:true });
        }
        for (const p of v.rows.pages) {
          const last=await s.versions.find({pageId:p._id},{session,projection:{number:1}}).sort({number:-1}).limit(1).next();
          if(last)await s.pages.updateOne({_id:p._id},{$max:{sequence:last.number}},{session});
        }
        await validateConfig(s,v.settings,session);
        demand((await s.budget.updateOne({ _id:'media',bytes:{ $lte:v.settings.storageMB*1048576-delta } },{ $inc:{ bytes:delta } },{ session })).matchedCount,413,'Restored media exceeds storage budget.');
        await s.settings.updateOne({ _id:'site' },{ $set:{ value:v.settings as Settings },$inc:{ revision:1 } },{ session });
        await s.stages.deleteOne({ _id:key },{ session }); await s.log('Backup restored','Backup and restore',policy,'success',session);
      }); committed = true;
    }); res.sendStatus(204);
    } finally {
      if (committed) await s.bucket.delete(new ObjectId(st.fileId)).catch(() => {});
      else { for (const f of staged) await s.bucket.delete(new ObjectId(f)).catch(() => {}); await s.stages.updateOne({ _id:key },{ $set:{ busyUntil:null } }); }
    }
  });
  return r;
}
