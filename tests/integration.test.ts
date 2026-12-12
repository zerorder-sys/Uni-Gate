import { randomUUID } from 'node:crypto';
import { beforeAll,afterAll,describe,expect,it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import yazl from 'yazl';
import { fixture } from './fixture';
import { environment } from '../server/src/config';
import type { Page,Media,AccessCode,Version } from '../shared/schema';
import { reconcile } from '../server/src/publishing';
import { garbageCollect } from '../server/src/backup';

describe.sequential('same-origin UniGate service with isolated replica set',()=>{
  let f:Awaited<ReturnType<typeof fixture>>,agent:ReturnType<typeof request.agent>,csrf:string,p:Page,c:AccessCode,asset:Media,grant:string,device:string,ticket:string,archive:Buffer;
  const base='/api/v1',edit=()=>({Origin:f.origin,'X-CSRF-Token':csrf});
  const redeem=(code:string,requestId=randomUUID())=>request(f.app).post(`${base}/access/redeem`).set('Origin',f.origin).send({code,requestId});
  const act=(action:string,body:unknown={})=>agent.post(`${base}/admin/pages/${p._id}/${action}`).set(edit()).send(body as object);
  const text={title:'Private field notes',description:'A working document',tags:['field'],layout:'Standard article',markdown:'First snapshot'};
  beforeAll(async()=>{f=await fixture();agent=request.agent(f.app);});
  afterAll(async()=>{await f?.close();});
  it('rejects unintended database selection and fails closed without production secrets',()=>{
    expect(()=>environment({...f.s.env,MONGODB_URI:'mongodb://localhost/wrong'} as unknown as NodeJS.ProcessEnv)).toThrow();
    expect(()=>environment({NODE_ENV:'production'})).toThrow();
    expect(f.s.db.databaseName).toBe('unigate');
  });
  it('serves readiness and only public configuration; rejects missing authority, origin and object-valued codes',async()=>{
    expect((await request(f.app).get('/health')).body.status).toBe('ready');
    const cfg=await request(f.app).get(`${base}/public/settings`);expect(cfg.body.name).toBe('UniGate');expect(cfg.body.visitorMinutes).toBeUndefined();
    for(const path of ['admin/dashboard','admin/pages','admin/backup','content','admin/media'])expect((await request(f.app).get(`${base}/${path}`)).status).toBe(401);
    expect((await request(f.app).post(`${base}/access/redeem`).send({})).status).toBe(403);
    expect((await request(f.app).post(`${base}/access/redeem`).set('Origin',f.origin).send({code:{text:'ABC123'},requestId:randomUUID()})).status).toBe(400);
  });
  it('requires a one-time challenge then Argon2id verification, with independent CSRF protection',async()=>{
    expect((await agent.post(`${base}/auth/admin/login`).set('Origin',f.origin).send({password:f.password})).status).toBe(401);
    const challenge=await agent.post(`${base}/access/redeem`).set('Origin',f.origin).send({code:f.s.env.ADMIN_GATE_CODE.toLowerCase(),requestId:randomUUID()});
    expect(challenge.body.kind).toBe('challenge');expect((await agent.get(`${base}/admin/dashboard`)).status).toBe(401);
    expect((await agent.post(`${base}/auth/admin/login`).set('Origin',f.origin).send({password:'incorrect'})).status).toBe(401);
    const r=await agent.post(`${base}/auth/admin/login`).set('Origin',f.origin).send({password:f.password});expect(r.status).toBe(200);csrf=r.body.csrf;
    expect(r.headers['set-cookie'][0]).toMatch(/HttpOnly/);expect(r.headers['set-cookie'][0]).toMatch(/SameSite=Strict/);
    expect((await agent.post(`${base}/admin/pages`).set('Origin',f.origin).send(text)).status).toBe(403);
    expect((await agent.post(`${base}/auth/admin/login`).set('Origin',f.origin).send({password:f.password})).status).toBe(401);
  });
  it('creates a private draft, validates uploads, optimizes images and prevents casual public access',async()=>{
    p=(await agent.post(`${base}/admin/pages`).set(edit()).send(text).expect(201)).body;
    const bytes=await sharp({create:{width:32,height:24,channels:3,background:'#a0c0af'}}).png().toBuffer();
    asset=(await agent.post(`${base}/admin/media`).set(edit()).attach('file',bytes,{filename:'study.png',contentType:'image/png'}).expect(201)).body;
    expect(asset.mime).toBe('image/webp');expect(asset.width).toBe(32);
    await request(f.app).get(`${base}/public/assets/${asset._id}`).expect(404);
    await agent.post(`${base}/admin/media`).set(edit()).attach('file',Buffer.from('not an image'),{filename:'note.png',contentType:'image/png'}).expect(415);
    p=(await agent.patch(`${base}/admin/pages/${p._id}`).set(edit()).send({draft:{...text,markdown:`First snapshot\n![Study](media:${asset._id})`},revision:p.draftRev,checkpoint:true}).expect(200)).body;
    await agent.delete(`${base}/admin/media/${asset._id}`).set(edit()).expect(409);
  });
  it('enforces uniqueness, reserved codes and unpublished page availability',async()=>{
    c=(await agent.post(`${base}/admin/codes`).set(edit()).send({pageId:p._id,maximum:2}).expect(201)).body;expect(c.code).toMatch(/^[A-Z0-9]{6}$/);
    await agent.post(`${base}/admin/codes`).set(edit()).send({pageId:p._id,code:c.code}).expect(409);
    await agent.post(`${base}/admin/codes`).set(edit()).send({pageId:p._id,code:f.s.env.ADMIN_GATE_CODE}).expect(409);
    expect((await redeem(c.code)).status).toBe(403);await act('publish').expect(204);
  });
  it('does not reset enabled state or limits when patching a private label',async()=>{
    const patch=(v:object)=>agent.patch(`${base}/admin/codes/${c._id}`).set(edit()).send(v).expect(204);
    await patch({enabled:false,notes:'Existing note'});await patch({label:'Field release'});
    expect(await f.s.codes.findOne({_id:c._id})).toMatchObject({enabled:false,notes:'Existing note',maximum:2});
    await patch({enabled:true});
  });
  it('serializes concurrent redemptions and idempotent retries without counting refreshes',async()=>{
    const key=randomUUID();const first=await redeem(c.code.toLowerCase(),key);expect(first.status).toBe(200);grant=first.body.grant;
    device=first.headers['set-cookie'][0].split(';')[0];
    const results=await Promise.all([redeem(c.code,key),redeem(c.code,key),...Array.from({length:5},()=>redeem(c.code))]);
    expect(results.slice(0,2).every(x=>x.body.grant===grant)).toBe(true);expect(results.slice(2).filter(x=>x.status===200)).toHaveLength(1);
    for(let i=0;i<3;i++)await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${grant}`).expect(200);
    const d=await agent.get(`${base}/admin/dashboard`).expect(200);expect(d.body.visits).toBe(2);expect(d.body.today).toBe(2);
  });
  it('isolates unfinished edits, detects revision conflicts, authorizes media by version and binds range tickets to a cookie',async()=>{
    p=(await agent.patch(`${base}/admin/pages/${p._id}`).set(edit()).send({draft:{...text,markdown:'Unfinished edit'},revision:p.draftRev}).expect(200)).body;
    await agent.patch(`${base}/admin/pages/${p._id}`).set(edit()).send({draft:text,revision:1}).expect(409);
    expect((await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${grant}`)).body.markdown).toContain('First snapshot');
    const h={Origin:f.origin,Authorization:`Bearer ${grant}`,Cookie:device};
    await request(f.app).post(`${base}/media/ticket`).set(h).send({mediaId:randomUUID()}).expect(403);
    ticket=(await request(f.app).post(`${base}/media/ticket`).set(h).send({mediaId:asset._id}).expect(200)).body.url;
    await request(f.app).get(ticket).expect(403);const r=await request(f.app).get(ticket).set('Cookie',device).set('Range','bytes=0-3').expect(206);
    expect(r.body.toString()).toBe('RIFF');await request(f.app).get(ticket).set('Cookie',device).set('Range',`bytes=${asset.size+1}-`).expect(416);
  });
  it('takes persisted schedule snapshots and reconciles concurrent wake-ups idempotently',async()=>{
    await act('schedule',{publishAt:new Date(Date.now()+600000).toISOString(),unpublishAt:null,revision:p.draftRev}).expect(204);
    const scheduled=(await f.s.pages.findOne({_id:p._id}))!.scheduledId;
    // Advance only the persisted fixture deadline, simulating a sleeping service.
    await f.s.pages.updateOne({_id:p._id},{$set:{publishAt:new Date(Date.now()-1000).toISOString()}});
    await Promise.all([reconcile(f.s),reconcile(f.s)]);
    const content=await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${grant}`).expect(200);expect(content.body._id).toBe(scheduled);
    expect(content.body.markdown).toBe('Unfinished edit');await request(f.app).get(ticket).set('Cookie',device).expect(403);
    await agent.delete(`${base}/admin/media/${asset._id}`).set(edit()).expect(409);
  });
  it('revokes old grants across disable/re-enable, code changes, expiration and manual lock',async()=>{
    const patch=(data:object)=>agent.patch(`${base}/admin/codes/${c._id}`).set(edit()).send(data).expect(204);
    await patch({enabled:false});const disabled=await redeem(c.code);expect(disabled.status).toBe(403);
    await patch({enabled:true,maximum:null});await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${grant}`).expect(401);
    let r=await redeem(c.code);grant=r.body.grant;
    const replacement=randomUUID().replaceAll('-','').slice(0,6).toUpperCase();await patch({code:replacement});await request(f.app).get(`${base}/access/status`).set('Authorization',`Bearer ${grant}`).expect(401);c.code=replacement;
    await patch({expiresAt:new Date(Date.now()-1000).toISOString()});expect((await redeem(c.code)).body.error).toBe(disabled.body.error);
    await patch({expiresAt:null});r=await redeem(c.code);grant=r.body.grant;
    await request(f.app).post(`${base}/access/revoke`).set({Origin:f.origin,Authorization:`Bearer ${grant}`}).expect(204);
    await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${grant}`).expect(401);
  });
  it('restores versions to draft and deleted pages privately, retaining media',async()=>{
    const history=await agent.get(`${base}/admin/pages/${p._id}/versions`).expect(200);expect(history.body.total).toBeGreaterThan(1);
    const old=history.body.items.at(-1);
    await agent.post(`${base}/admin/pages/${p._id}/versions/${old._id}/restore`).set(edit()).send({}).expect(204);
    p=(await agent.get(`${base}/admin/pages/${p._id}`)).body;expect(p.draft.markdown).toContain('First snapshot');expect(p.publishedId).not.toBe(old._id);
    await act('trash').expect(204);expect((await agent.get(`${base}/admin/recycle-bin`)).body.total).toBe(1);await act('restore').expect(204);
    p=(await agent.get(`${base}/admin/pages/${p._id}`)).body;expect(p.publishedId).toBeNull();expect((await redeem(c.code)).status).toBe(403);
  });
  it('checks grant expiry immediately, including before MongoDB TTL cleanup',async()=>{
    await act('publish').expect(204);const r=await redeem(c.code);const key=f.s.hash(r.body.grant);
    await f.s.grants.updateOne({_id:key},{$set:{expiresAt:new Date(Date.now()-1000)}});
    await request(f.app).get(`${base}/access/status`).set('Authorization',`Bearer ${r.body.grant}`).expect(401);
    await act('schedule',{publishAt:null,unpublishAt:new Date(Date.now()+60000).toISOString(),revision:p.draftRev}).expect(204);
    await f.s.pages.updateOne({_id:p._id},{$set:{unpublishAt:new Date(Date.now()-1000).toISOString()}});
    await agent.get(`${base}/admin/pages`).expect(200);expect((await f.s.pages.findOne({_id:p._id}))?.publishedId).toBeNull();
  });
  it('persists appearance, protects configuration revisions, and keeps the administrator gate available during maintenance',async()=>{
    const cfg=(await agent.get(`${base}/admin/settings`)).body;
    cfg.value.maintenance=true;cfg.value.appearance.quality='Balanced';
    await agent.patch(`${base}/admin/settings`).set(edit()).send(cfg).expect(200);
    await agent.patch(`${base}/admin/settings`).set(edit()).send(cfg).expect(409);
    expect((await request(f.app).get(`${base}/public/settings`)).body.appearance.quality).toBe('Balanced');
    expect((await redeem(f.s.env.ADMIN_GATE_CODE)).body.kind).toBe('challenge');
    await agent.post(`${base}/admin/settings/reset`).set(edit()).send({}).expect(204);
    expect(await f.s.pages.countDocuments()).toBe(1);
  });
  it('publishes full HTML as a sandboxed, device-bound document and preserves format across workflows',async()=>{
    const source='<!doctype html><html><head><title>HTML field notes</title><style>body{color:#123}</style></head><body><h1>HTML field notes</h1><script>document.body.dataset.runtime="yes"</script></body></html>';
    let htmlPage=(await agent.post(`${base}/admin/pages`).set(edit()).send({title:'HTML field notes',description:'Sandboxed document',tags:['html'],layout:'Wide document',format:'html',markdown:source}).expect(201)).body as Page;
    const htmlCode=(await agent.post(`${base}/admin/codes`).set(edit()).send({pageId:htmlPage._id,maximum:null}).expect(201)).body as AccessCode;
    await agent.post(`${base}/admin/pages/${htmlPage._id}/publish`).set(edit()).send({revision:htmlPage.draftRev}).expect(204);
    const redeemed=await redeem(htmlCode.code).expect(200),htmlGrant=redeemed.body.grant as string,htmlDevice=redeemed.headers['set-cookie'][0].split(';')[0];
    expect((await request(f.app).get(`${base}/content`).set('Authorization',`Bearer ${htmlGrant}`).expect(200)).body.format).toBe('html');
    const ticket=(await request(f.app).post(`${base}/access/html-ticket`).set({Origin:f.origin,Authorization:`Bearer ${htmlGrant}`,Cookie:htmlDevice}).send({}).expect(200)).body.url as string;
    const html=await request(f.app).get(ticket).set('Cookie',htmlDevice).expect(200);
    expect(html.headers['content-type']).toContain('text/html');expect(html.headers['content-security-policy']).toContain('sandbox');
    expect(html.text).toContain('<script>document.body.dataset.runtime="yes"</script>');
    await request(f.app).get(ticket).expect(403);
    const preview=(await agent.post(`${base}/admin/pages/${htmlPage._id}/html-ticket`).set(edit()).send({}).expect(200)).body.url as string;
    expect((await agent.get(preview).expect(200)).text).toContain('HTML field notes');
    const versions=(await agent.get(`${base}/admin/pages/${htmlPage._id}/versions`).expect(200)).body.items as Version[];
    const snapshot=(await agent.post(`${base}/admin/pages/${htmlPage._id}/html-ticket`).set(edit()).send({versionId:versions[0]._id}).expect(200)).body.url as string;
    await agent.get(snapshot).expect(200);
    await agent.post(`${base}/admin/pages/${p._id}/html-ticket`).set(edit()).send({}).expect(422);

    await agent.post(`${base}/admin/pages/${htmlPage._id}/duplicate`).set(edit()).send({}).expect(204);
    const copy=await f.s.pages.findOne({'draft.title':'HTML field notes (copy)'});
    expect(copy?.draft.format).toBe('html');expect(copy?.draft.markdown).toBe(source);

    await agent.post(`${base}/admin/pages/${htmlPage._id}/schedule`).set(edit()).send({publishAt:new Date(Date.now()+600000).toISOString(),unpublishAt:null,revision:htmlPage.draftRev}).expect(204);
    const scheduledPage=await f.s.pages.findOne({_id:htmlPage._id});
    const scheduled=await f.s.versions.findOne({_id:scheduledPage!.scheduledId!});
    expect(scheduled?.format).toBe('html');
    await agent.post(`${base}/admin/pages/${htmlPage._id}/cancel-schedule`).set(edit()).send({}).expect(204);

    htmlPage=(await agent.patch(`${base}/admin/pages/${htmlPage._id}`).set(edit()).send({draft:{...htmlPage.draft,format:'markdown',markdown:'# temporary markdown'},revision:htmlPage.draftRev,checkpoint:true}).expect(200)).body as Page;
    expect(htmlPage.draft.format).toBe('markdown');
    await agent.post(`${base}/admin/pages/${htmlPage._id}/versions/${versions[0]._id}/restore`).set(edit()).send({}).expect(204);
    htmlPage=(await agent.get(`${base}/admin/pages/${htmlPage._id}`).expect(200)).body as Page;
    expect(htmlPage.draft.format).toBe('html');expect(htmlPage.draft.markdown).toBe(source);

    await request(f.app).post(`${base}/access/revoke`).set({Origin:f.origin,Authorization:`Bearer ${htmlGrant}`}).expect(204);
    await request(f.app).get(ticket).set('Cookie',htmlDevice).expect(401);
  });
  it('exports a streaming ZIP and validates, previews, rolls back conflicts and restores staged data',async()=>{
    const r=await agent.get(`${base}/admin/backup`).buffer(true).parse((res,cb)=>{const chunks:Buffer[]=[];res.on('data',c=>chunks.push(c));res.on('end',()=>cb(null,Buffer.concat(chunks)));}).expect(200);
    archive=r.body;expect(archive.subarray(0,2).toString()).toBe('PK');
    const stage=await agent.post(`${base}/admin/restore`).set(edit()).attach('file',archive,'backup.zip').expect(200);
    expect(stage.body.summary.pages.conflicts).toBe(3);
    await agent.post(`${base}/admin/restore/${stage.body.stageId}`).set(edit()).send({policy:'abort'}).expect(409);
    await agent.post(`${base}/admin/restore/${stage.body.stageId}`).set(edit()).send({policy:'replace'}).expect(204);
    expect(await f.s.stages.countDocuments()).toBe(0);expect(await f.s.media.countDocuments()).toBe(1);
    const restored=(await f.s.media.findOne({_id:asset._id}))!;expect(restored.fileId).not.toBe(asset.fileId);
    expect((await agent.get(`${base}/admin/media/${asset._id}/file`)).body.length).toBe(asset.size);
    const restoredHtml=await f.s.pages.findOne({'draft.title':'HTML field notes'});
    expect(restoredHtml?.draft.format).toBe('html');
    expect((await f.s.versions.findOne({pageId:restoredHtml!._id,number:1}))?.format).toBe('html');
    await garbageCollect(f.s);
  });
  it('rejects archives outside the allowlist without staging changes, and rejects oversized media',async()=>{
    const zip=new yazl.ZipFile(),parts:Buffer[]=[];const done=new Promise<void>(r=>zip.outputStream.on('end',r));zip.outputStream.on('data',v=>parts.push(v));
    zip.addBuffer(Buffer.from('unexpected'),'unlisted.txt');zip.end();await done;
    await agent.post(`${base}/admin/restore`).set(edit()).attach('file',Buffer.concat(parts),'invalid.zip').expect(422);
    expect(await f.s.stages.countDocuments()).toBe(0);
    const cfg=(await agent.get(`${base}/admin/settings`)).body;cfg.value.attachmentBytes=1024;await agent.patch(`${base}/admin/settings`).set(edit()).send(cfg).expect(200);
    await agent.post(`${base}/admin/media`).set(edit()).attach('file',Buffer.alloc(2048,65),'notes.txt').expect(413);
  });
  it('limits guessing and removes session authority on logout',async()=>{
    const session=(await f.s.sessions.findOne({}))!;
    await f.s.sessions.updateOne({_id:session._id},{$set:{credential:'obsolete-credential-version'}});
    await agent.get(`${base}/admin/dashboard`).expect(401);
    await f.s.sessions.updateOne({_id:session._id},{$set:{credential:f.s.credential}});
    const responses=[];for(let i=0;i<31;i++)responses.push((await redeem('000000')).status);expect(responses).toContain(429);
    await agent.post(`${base}/auth/admin/logout`).set(edit()).send({}).expect(204);await agent.get(`${base}/admin/pages`).expect(401);
  });
});
