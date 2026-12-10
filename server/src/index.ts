import { environment } from './config';
import { connect } from './database';
import { application } from './app';
import { housekeeping, reconcile } from './publishing';
import { garbageCollect } from './backup';

async function main() {
  const env = environment(process.env), s = await connect(env);
  await reconcile(s);
  const dev = env.NODE_ENV === 'development' && process.env.UNIGATE_VITE === '1';
  const app = application(s,!dev);
  const server = app.listen(env.PORT,'0.0.0.0');
  const vite = dev ? await (await import('vite')).createServer({ server:{ middlewareMode:true,hmr:{ server } },appType:'spa' }) : null;
  if (vite) app.use(vite.middlewares);
  console.info(`UniGate listening on port ${env.PORT}`);
  let lastCleanup = 0, running = false;
  const jobs = setInterval(async () => {
    if (running) return; running = true;
    try { await reconcile(s); if (Date.now()-lastCleanup > 3600000) { await housekeeping(s); await garbageCollect(s); lastCleanup = Date.now(); } }
    catch { console.error('Scheduled maintenance will retry.'); } finally { running = false; }
  },60000).unref();
  const shutdown = () => {
    clearInterval(jobs); server.close(async () => { await vite?.close(); await s.client.close(); process.exit(0); });
    setTimeout(() => process.exit(1),10000).unref();
  };
  process.once('SIGTERM',shutdown); process.once('SIGINT',shutdown);
}
main().catch(e => { console.error(e instanceof Error && e.message.startsWith('Invalid environment:') ? e.message : 'UniGate startup failed. Check the environment, Atlas connectivity and replica-set configuration.'); process.exitCode = 1; });
