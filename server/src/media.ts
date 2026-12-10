import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { Router, type Request, type Response } from 'express';
import Busboy from 'busboy';
import { fileTypeFromFile } from 'file-type';
import sharp from 'sharp';
import { ObjectId, type ClientSession } from 'mongodb';
import { z } from 'zod';
import { id, type Media, type Settings } from '../../shared/schema';
import { cookie, demand, HttpError, now, paging, same, token, putCookie } from './http';
import { authorized, bearer } from './access';
import type { Store } from './database';
import { reconcile } from './publishing';

sharp.concurrency(1); sharp.cache({ memory: 16, files: 0 });
export async function temporary<T>(work: (dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'unigate-'));
  try { return await work(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
export function cleanName(name: string) { return basename(name.replaceAll('\\','/')).replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu,'_').slice(-180) || 'attachment'; }
export async function receive(req: Request, path: string, max: number) {
  demand(req.is('multipart/form-data'), 415, 'Send multipart form data.');
  const parser = Busboy({ headers: req.headers, limits: { files: 1, fields: 0, parts: 2, fileSize: max + 1, headerPairs: 30 } });
  let name = '', mime = '', limit = false, write: Promise<void> | undefined;
  parser.on('file', (_key, stream, info) => {
    name = cleanName(info.filename ?? 'attachment'); mime = info.mimeType;
    stream.once('limit', () => { limit = true; });
    write = pipeline(stream, createWriteStream(path, { flags: 'wx', mode: 0o600 })); write.catch(err => parser.destroy(err));
  });
  for (const event of ['partsLimit','filesLimit','fieldsLimit']) parser.once(event, () => { limit = true; });
  try { await pipeline(req, parser); await write; }
  catch { await write?.catch(() => {}); throw new HttpError(400, 'Incomplete multipart upload.'); }
  demand(name, 400, 'Select a file.'); demand(!limit && (await stat(path)).size <= max, 413, 'File is too large.');
  return { name, mime };
}
const formats: Record<string, [keyof Pick<Settings,'imageBytes'|'pdfBytes'|'videoBytes'|'audioBytes'|'markdownBytes'|'attachmentBytes'>, string[]]> = {
  'image/jpeg': ['imageBytes',['.jpg','.jpeg']], 'image/png': ['imageBytes',['.png']], 'image/webp': ['imageBytes',['.webp']], 'image/gif': ['imageBytes',['.gif']],
  'application/pdf': ['pdfBytes',['.pdf']], 'audio/mpeg': ['audioBytes',['.mp3']], 'audio/ogg': ['audioBytes',['.ogg','.oga','.opus']],
  'audio/opus': ['audioBytes',['.opus','.ogg']], 'audio/wav': ['audioBytes',['.wav']], 'audio/mp4': ['audioBytes',['.m4a']],
  'video/mp4': ['videoBytes',['.mp4']], 'video/webm': ['videoBytes',['.webm']],
  'text/plain': ['attachmentBytes',['.txt','.csv']], 'text/markdown': ['markdownBytes',['.md','.markdown']],
};
export async function inspectFile(path: string, filename: string, declared: string, cfg: Settings) {
  const ext = extname(filename).toLowerCase(), size = (await stat(path)).size;
  demand(size > 0, 422, 'Empty file.');
  let mime = (await fileTypeFromFile(path).catch(() => undefined))?.mime as string | undefined;
  if (!mime && ['.txt','.csv','.md','.markdown'].includes(ext)) {
    mime = ['.md','.markdown'].includes(ext) ? 'text/markdown' : 'text/plain';
    demand(size <= cfg[formats[mime][0]], 413, 'Text exceeds its limit.');
    try { const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(path)); demand(!text.includes('\0'), 415, 'Invalid text file.'); } catch { throw new HttpError(415, 'Expected UTF-8 text.'); }
  }
  if (mime === 'audio/x-wav') mime = 'audio/wav';
  if (mime === 'audio/x-m4a') mime = 'audio/mp4';
  demand(mime && formats[mime]?.[1].includes(ext), 415, 'Unsupported file or mismatched signature.');
  demand(!declared || declared === 'application/octet-stream' || declared === mime ||
    (mime.startsWith('text/') && ['text/plain','text/csv','text/markdown'].includes(declared)) ||
    (mime === 'audio/wav' && declared === 'audio/x-wav') || (mime === 'audio/opus' && declared === 'audio/ogg'), 415, 'MIME type does not match the file.');
  demand(size <= cfg[formats[mime][0]], 413, 'File exceeds its type limit.');
  let width: number | null = null, height: number | null = null;
  if (mime.startsWith('image/')) {
    try {
      const meta = await sharp(path, { limitInputPixels: 32000000, animated: true }).metadata();
      width = meta.width; height = meta.pageHeight ?? meta.height;
      demand(width * height * (meta.pages ?? 1) <= 32000000 && Math.max(width,height) <= 12000, 413, 'Decoded image exceeds pixel limits.');
    } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(415,'Invalid or oversized image.'); }
  }
  return { mime, size, width, height };
}
export async function fileDigest(path: string) { const hash = createHash('sha256'); for await (const chunk of createReadStream(path)) hash.update(chunk); return hash.digest('hex'); }
export async function gridWrite(s: Store, path: string, name: string) {
  const out = s.bucket.openUploadStream(name);
  try { await pipeline(createReadStream(path), out); }
  catch (e) { await s.bucket.delete(out.id).catch(() => {}); throw e; }
  return out.id.toHexString();
}
export async function mediaUsage(s: Store, key: string, session?: ClientSession) {
  const a = await s.pages.distinct('_id', { mediaIds: key }, { session });
  const b = await s.versions.distinct('pageId', { mediaIds: key }, { session });
  const cfg = await s.config(session);
  return { pages: [...new Set([...a,...b])], branding: [cfg.logo,cfg.favicon,cfg.appearance.wallpaper].includes(key) };
}
async function removeUnused(s: Store, ids: string[]) {
  const removed = await s.transaction(async session => {
    const files: string[] = [];
    for (const key of new Set(ids)) {
      const usage = await mediaUsage(s, key, session); demand(!usage.pages.length && !usage.branding, 409, 'Media is still referenced by a page, history or branding.');
      const m = await s.media.findOneAndDelete({ _id: key }, { session }); demand(m, 404, 'Media not found.');
      files.push(m.fileId); if (m.thumbnailId) files.push(m.thumbnailId);
      await s.budget.updateOne({ _id: 'media' }, { $inc: { bytes: -m.size-m.thumbnailBytes } }, { session });
      await s.log('Media deleted',key,m.filename,'success',session);
    } return files;
  });
  for (const file of removed) await s.bucket.delete(new ObjectId(file));
}
export async function streamFile(s: Store, req: Request, res: Response, m: Media, thumb = false) {
  const thumbnail = thumb && m.thumbnailId, size = thumbnail ? m.thumbnailBytes : m.size;
  let start = 0, end = size - 1;
  res.set({ 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Type': thumbnail ? 'image/webp' : m.mime,
    'Content-Disposition': `${!thumbnail && (m.mime.startsWith('text/') || req.query.download === '1') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(m.filename)}` });
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (!range || (!range[1] && !range[2])) { res.status(416).set('Content-Range', `bytes */${size}`).end(); return; }
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(end, Number(range[2])) : end;
    if (!Number.isSafeInteger(start) || start > end || start >= size) { res.status(416).set('Content-Range', `bytes */${size}`).end(); return; }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.set('Content-Length', String(end - start + 1));
  if (req.method === 'HEAD') { res.end(); return; }
  await pipeline(s.bucket.openDownloadStream(new ObjectId(thumbnail || m.fileId), { start, end: end+1 }), res);
}
export function mediaRoutes(s: Store) {
  const admin = Router(), publicApi = Router();
  let uploads = 0;
  admin.post('/media', async (req, res) => {
    demand(uploads < 2, 429, 'Media processing is busy. Try again shortly.'); uploads++;
    try {
      const result = await temporary(async dir => {
        const cfg = await s.config(); demand(cfg.media, 403, 'Media uploads are disabled.');
        let path = join(dir,'input');
        const { name, mime: declared } = await receive(req,path,Math.max(cfg.videoBytes,cfg.audioBytes,cfg.imageBytes,cfg.attachmentBytes,cfg.pdfBytes,cfg.markdownBytes));
        const info = await inspectFile(path,name,declared,cfg);
        let { mime, size } = info, filename = name, thumbnailBytes = 0;
        const thumb = join(dir,'thumb.webp');
        if (mime.startsWith('image/')) {
          if (mime !== 'image/gif') {
            const output = join(dir,'optimized.webp');
            const encoded = await sharp(path, { limitInputPixels: 32000000, animated: true }).rotate().webp({ quality: cfg.imageQuality }).toFile(output);
            demand(encoded.size <= cfg.imageBytes, 413, 'Optimized image exceeds limit.');
            info.width = encoded.width; info.height = encoded.height; path = output; mime = 'image/webp'; size = encoded.size; filename = `${name.slice(0,-extname(name).length)}.webp`;
          }
          await sharp(path).resize({ width: 320, height: 240, fit: 'inside', withoutEnlargement: true }).webp({ quality: 70 }).toFile(thumb);
          thumbnailBytes = (await stat(thumb)).size;
        }
        const stored: string[] = [];
        try {
          stored.push(await gridWrite(s,path,filename)); if (thumbnailBytes) stored.push(await gridWrite(s,thumb,'thumbnail.webp'));
          const m: Media = { _id: randomUUID(), filename, mime, size, checksum: await fileDigest(path), width: info.width, height: info.height,
            fileId: stored[0], thumbnailId: stored[1] ?? null, thumbnailBytes, visibility: 'protected', alt: '', createdAt: now(), updatedAt: now() };
          await s.transaction(async session => {
            const limit = (await s.config(session)).storageMB * 1048576;
            demand((await s.budget.updateOne({ _id: 'media', bytes: { $lte: limit-size-thumbnailBytes } }, { $inc: { bytes: size+thumbnailBytes } }, { session })).matchedCount, 413, 'Storage budget exceeded.');
            await s.media.insertOne(m, { session }); await s.log('Media uploaded',m._id,m.filename,'success',session);
          }); return m;
        } catch (e) { for (const f of stored) await s.bucket.delete(new ObjectId(f)).catch(() => {}); throw e; }
      }); res.status(201).json(result);
    } finally { uploads--; }
  });
  admin.get('/media', async (req,res) => {
    const q = paging(req), cfg = await s.config();
    const filter = { ...(q.q && { filename: q.text }), ...(['image','audio','video','application','text'].includes(q.filter) && { mime: new RegExp(`^${q.filter}/`) }) };
    const usage = ['pages','page_versions'].map((from,i) => ({ $lookup: { from, localField: '_id', foreignField: 'mediaIds', pipeline: [{ $project: { _id: 1, pageId: 1 } }], as: `ref${i}` } }));
    const [result] = await s.media.aggregate([{ $match: filter }, ...usage, { $set: { pageIds: { $setUnion: ['$ref0._id','$ref1.pageId'] }, branding: { $in: ['$_id',[cfg.logo,cfg.favicon,cfg.appearance.wallpaper]] } } },
      ...(q.filter === 'unused' ? [{ $match: { pageIds: { $size: 0 }, branding: false } }] : []), { $unset: ['ref0','ref1'] },
      { $facet: { items: [{ $sort: q.sort === 'name' ? { filename: 1 } : { createdAt: q.sort === 'oldest' ? 1 : -1 } }, { $skip: q.skip }, { $limit: q.limit }], total: [{ $count: 'n' }] } }]).toArray();
    res.json({ items: result.items, total: result.total[0]?.n ?? 0, bytes: (await s.budget.findOne({ _id: 'media' }))!.bytes, budget: cfg.storageMB*1048576 });
  });
  admin.patch('/media/:id', async (req,res) => {
    const key = id.parse(req.params.id), b = z.strictObject({ alt: z.string().max(500), visibility: z.enum(['branding','protected']) }).parse(req.body);
    await s.transaction(async session => {
      const m = await s.media.findOne({ _id: key }, { session }); demand(m,404,'Media not found.');
      demand(b.visibility !== 'branding' || m.mime.startsWith('image/'),422,'Only images can be public branding.');
      if (b.visibility === 'protected') demand(!(await mediaUsage(s,key,session)).branding,409,'Remove the branding assignment first.');
      await s.media.updateOne({ _id: key }, { $set: { ...b, updatedAt: now() } }, { session });
      await s.log('Media metadata updated',key,b.visibility,'success',session);
    }); res.sendStatus(204);
  });
  admin.post('/media/cleanup', async (req,res) => { const b = z.object({ ids: z.array(id).min(1).max(50) }).parse(req.body); await removeUnused(s,b.ids); res.sendStatus(204); });
  admin.delete('/media/:id', async (req,res) => { await removeUnused(s,[id.parse(req.params.id)]); res.sendStatus(204); });
  admin.get('/media/:id/file', async (req,res) => { const m = await s.media.findOne({ _id: id.parse(req.params.id) }); demand(m,404,'File not found.'); await streamFile(s,req,res,m,req.query.thumb === '1'); });
  publicApi.get('/public/assets/:id', async (req,res) => { const m = await s.media.findOne({ _id: id.parse(req.params.id), visibility: 'branding' }); demand(m,404,'File not found.'); await streamFile(s,req,res,m); });
  publicApi.post('/media/ticket', async (req,res) => {
    const { mediaId } = z.strictObject({ mediaId: id }).parse(req.body);
    await reconcile(s); const key = bearer(s,req.get('authorization')), a = await authorized(s,key);
    const cfg = await s.config(); demand(cfg.media,403,'Media disabled.');
    demand(await s.versions.findOne({ _id: a.versionId, mediaIds: mediaId }, { projection: { _id: 1 } }),403,'File unavailable.');
    const device = cookie(req,'ug_device') || token(); if (!cookie(req,'ug_device')) putCookie(s,res,'ug_device',device,86400000);
    const expiry = Math.min(Date.now()+5*60000,a.grant.expiresAt.getTime());
    const payload = Buffer.from(JSON.stringify([mediaId,key,s.hash(device),expiry])).toString('base64url');
    res.json({ url: `/api/v1/media/stream/${payload}.${s.hash(`ticket:${payload}`)}`, expiresAt: expiry });
  });
  publicApi.get('/media/stream/:ticket', async (req,res) => {
    const [payload, sig] = String(req.params.ticket).split('.');
    demand(payload.length < 800 && sig && same(sig,s.hash(`ticket:${payload}`)),403,'Invalid media ticket.');
    const [mediaId, key, device, expiry] = JSON.parse(Buffer.from(payload,'base64url').toString()) as [string,string,string,number];
    demand(expiry > Date.now() && same(device,s.hash(cookie(req,'ug_device'))),403,'Ticket expired.');
    await reconcile(s); const a = await authorized(s,key);
    demand((await s.config()).media && await s.versions.findOne({ _id: a.versionId, mediaIds: mediaId }, { projection: { _id: 1 } }),403,'File unavailable.');
    const m = await s.media.findOne({ _id: mediaId }); demand(m,404,'File not found.'); await streamFile(s,req,res,m);
  });
  return { admin, publicApi };
}
export function byteLimit(max: number) {
  let bytes = 0;
  return new Transform({ transform(chunk,_enc,cb) { bytes += chunk.length; cb(bytes > max ? new HttpError(413,'Expanded entry too large.') : null,chunk); } });
}
