import { randomUUID } from 'node:crypto';
import { fixture } from './fixture';
import { newPage,snapshot } from '../server/src/publishing';
import { now } from '../server/src/http';
import { access } from 'node:fs/promises';
await access('dist/client/index.html').catch(()=>{throw new Error('Run npm run build before browser tests.');});
if(!process.env.UG_TEST_CODE||!process.env.UG_TEST_HTML_CODE||!process.env.UG_TEST_PASSWORD)throw new Error('Start the test service through Playwright.');
const f=await fixture(3198,process.env.UG_TEST_PASSWORD);
const p=newPage({title:'Browser field notes',tags:[],description:'Private test document',layout:'Standard article',format:'markdown',markdown:
  '## Optics\n\n**Curved surfaces** bend light.\n\n| Profile | Index |\n| --- | --- |\n| Crystal | 1.5 |\n\n:::note\nThis is a controlled callout.\n:::\n\nInline math: $a^2+b^2$.\n\n```js\nconst index = 1.5;\n```\n\n::linkcard[https://example.com]{title="Resources"}\n\n```mermaid\nflowchart LR\n  Light --> Glass\n```'});
await f.s.transaction(async session=>{p.publishedId=await snapshot(f.s,p,'Browser test snapshot',session);await f.s.pages.insertOne(p,{session});
  await f.s.codes.insertOne({_id:randomUUID(),code:process.env.UG_TEST_CODE!,pageId:p._id,revision:1,enabled:true,maximum:null,expiresAt:null,count:0,label:'',notes:'',lastUsedAt:null,createdAt:now(),updatedAt:now()},{session});});
const html=newPage({title:'HTML field notes',tags:['html'],description:'A sandboxed HTML document',layout:'Wide document',format:'html',markdown:
  '<!doctype html><html><head><meta charset="utf-8"><style>h1{color:rgb(18,52,86)}</style></head><body><h1>Inside the sandbox</h1><p id="proof">HTML runtime</p><script>document.body.dataset.runtime="yes"</script></body></html>'});
await f.s.transaction(async session=>{html.publishedId=await snapshot(f.s,html,'Browser HTML snapshot',session);await f.s.pages.insertOne(html,{session});
  await f.s.codes.insertOne({_id:randomUUID(),code:process.env.UG_TEST_HTML_CODE!,pageId:html._id,revision:1,enabled:true,maximum:null,expiresAt:null,count:0,label:'',notes:'',lastUsedAt:null,createdAt:now(),updatedAt:now()},{session});});
const server=f.app.listen(3198,'127.0.0.1');
const stop=()=>server.close(async()=>{await f.close();process.exit(0);});process.once('SIGTERM',stop);process.once('SIGINT',stop);
