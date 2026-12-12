import { resolve } from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { MongoServerError } from 'mongodb';
import type { Store } from './database';
import { accessRoutes } from './access';
import { adminRoutes } from './admin';
import { pageRoutes } from './pages';
import { mediaRoutes } from './media';
import { backupRoutes } from './backup';
import { adminHtmlRoutes, htmlRoutes } from './html';
import { HttpError, requireAdmin } from './http';
import { reconcile } from './publishing';
export function application(s: Store, serveClient = true) {
  const app = express(), prod = s.env.NODE_ENV === 'production';
  app.disable('x-powered-by'); app.set('trust proxy', prod ? 1 : false);
  app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: {
    defaultSrc:["'self'"], scriptSrc:prod || serveClient ? ["'self'"] : ["'self'","'unsafe-inline'"],
    styleSrc:["'self'","'unsafe-inline'"], imgSrc:["'self'","data:","blob:","https:"], fontSrc:["'self'","data:"],
    frameSrc:["'self'","https://www.youtube-nocookie.com"], frameAncestors:["'self'"], objectSrc:["'none'"],
    mediaSrc:["'self'","blob:","https:"], connectSrc:prod ? ["'self'"] : ["'self'","ws://localhost:*","ws://127.0.0.1:*"],
    baseUri:["'none'"], formAction:["'self'"], workerSrc:["'self'","blob:"], ...(prod && { upgradeInsecureRequests:[] }),
  } }, xFrameOptions:{ action:'sameorigin' }, crossOriginEmbedderPolicy:false, referrerPolicy:{ policy:'no-referrer' }, strictTransportSecurity:prod ? undefined : false }));
  app.use((_req,res,next) => { res.set('X-Robots-Tag','noindex, nofollow, noarchive'); next(); });
  let lastReady = 0;
  app.get('/health',async (_req,res) => {
    try { if (Date.now()-lastReady > 10000) { await s.db.command({ ping:1 },{ timeoutMS:2500 }); lastReady = Date.now(); } res.json({ status:'ready' }); }
    catch { res.status(503).json({ status:'starting' }); }
  });
  app.use('/api',(req,res,next) => {
    res.set('Cache-Control','private, no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && (req.get('origin') !== s.env.APP_ORIGIN || req.get('sec-fetch-site') === 'cross-site')) return res.status(403).json({ error:'Origin verification failed.' });
    next();
  });
  const smallJson=express.json({limit:'4kb',strict:true}),editorJson=express.json({limit:'7mb',strict:true});
  app.use('/api',(req,res,next)=>req.path.startsWith('/v1/admin/')?next():smallJson(req,res,next));
  const media = mediaRoutes(s);
  app.use('/api/v1',accessRoutes(s),media.publicApi,htmlRoutes(s));
  // HTML tickets must match before the generic /pages/:id/:action router.
  app.use('/api/v1/admin',requireAdmin(s),editorJson,async (_req,_res,next) => { await reconcile(s); next(); },adminRoutes(s),adminHtmlRoutes(s),pageRoutes(s),media.admin,backupRoutes(s));
  app.use('/api',(_req,res) => { res.status(404).json({ error:'Endpoint not found.' }); });
  if (serveClient) {
    const root = resolve('dist/client');
    app.use('/assets',express.static(resolve(root,'assets'),{ immutable:true,maxAge:'1y' }));
    app.use(express.static(root,{ maxAge:0,index:false }));
    app.get('/{*path}',(req,res) => {
      if (!req.accepts('html') || /\.[a-z0-9]{1,5}$/i.test(req.path)) return res.sendStatus(404);
      res.set('Cache-Control','no-store').sendFile(resolve(root,'index.html'));
    });
  }
  const errors: ErrorRequestHandler = (err,req,res,next) => {
    if (res.headersSent) return next(err);
    if (res.locals.csrf && !['GET','HEAD'].includes(req.method)) {
      const area=req.originalUrl.split(/[/?]/)[4];
      const resource=['pages','codes','settings','appearance','media','restore'].includes(area)?area:'Workspace';
      void s.log('Administrative change failed',resource,`${req.method} was not applied`,'failure').catch(()=>{});
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error:err.message });
    if (err instanceof ZodError) return res.status(422).json({ error:`Invalid value: ${err.issues[0]?.path.join('.') || 'request'}.` });
    if (err instanceof MongoServerError && err.code === 11000) return res.status(409).json({ error:'A unique record already exists.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error:'Request exceeds size limit.' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error:'Invalid JSON.' });
    console.error('Request failed:',err instanceof Error ? err.name : 'UnknownError');
    res.status(500).json({ error:'The operation could not be completed.' });
  };
  app.use(errors); return app;
}
