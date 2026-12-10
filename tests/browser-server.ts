import { randomUUID } from 'node:crypto';
import { fixture } from './fixture';
import { newPage,snapshot } from '../server/src/publishing';
import { now } from '../server/src/http';
import { access } from 'node:fs/promises';
await access('dist/client/index.html').catch(()=>{throw new Error('Run npm run build before browser tests.');});
if(!process.env.UG_TEST_CODE||!process.env.UG_TEST_PASSWORD)throw new Error('Start the test service through Playwright.');
const f=await fixture(3198,process.env.UG_TEST_PASSWORD);
const p=newPage({title:'Browser field notes',tags:[],description:'Private test document',layout:'Standard article',markdown:
  '## Optics\n\n**Curved surfaces** bend light.\n\n| Profile | Index |\n| --- | --- |\n| Crystal | 1.5 |\n\n:::note\nThis is a controlled callout.\n:::\n\nInline math: $a^2+b^2$.\n\n```js\nconst index = 1.5;\n```\n\n::linkcard[https://example.com]{title="Resources"}\n\n```mermaid\nflowchart LR\n  Light --> Glass\n```'});
await f.s.transaction(async session=>{p.publishedId=await snapshot(f.s,p,'Browser test snapshot',session);await f.s.pages.insertOne(p,{session});
  await f.s.codes.insertOne({_id:randomUUID(),code:process.env.UG_TEST_CODE!,pageId:p._id,revision:1,enabled:true,maximum:null,expiresAt:null,count:0,label:'',notes:'',lastUsedAt:null,createdAt:now(),updatedAt:now()},{session});});
const server=f.app.listen(3198,'127.0.0.1');
const stop=()=>server.close(async()=>{await f.close();process.exit(0);});process.once('SIGTERM',stop);process.once('SIGINT',stop);
