import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { passwordHash } from './password.mjs';
dotenv.config({ quiet:true });
if (process.env.NODE_ENV === 'production') throw new Error('Use npm start for production.');
const local = resolve('.local'); await mkdir(local,{ recursive:true });
let mongo;
if (!process.env.MONGODB_URI) {
  const dbPath = resolve(local,'db'); await mkdir(dbPath,{ recursive:true });
  mongo = await MongoMemoryReplSet.create({ binary:{ version:'7.0.24' },replSet:{ count:1,storageEngine:'wiredTiger' },instanceOpts:[{ dbPath,port:27981 }] });
  process.env.MONGODB_URI = mongo.getUri('unigate');
}
try {
  let credentials = {};
  try { credentials = JSON.parse(await readFile(resolve(local,'development.json'),'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!process.env.ADMIN_PASSWORD_HASH && !credentials.hash) credentials.hash = await passwordHash();
  credentials.secret ??= randomBytes(48).toString('base64url');
  await writeFile(resolve(local,'development.json'),JSON.stringify(credentials),{ mode:0o600 });
  const port = process.env.PORT || '3000';
  // Node's built-in --watch restarts forever when Vite middleware writes and
  // imports its temporary config. tsx watch understands generated files and
  // ignores hidden paths such as .local and node_modules.
  const child = spawn(process.execPath,[resolve('node_modules/tsx/dist/cli.mjs'),'watch','server/src/index.ts'],{ stdio:'inherit',env:{ ...process.env,
    ADMIN_PASSWORD_HASH:process.env.ADMIN_PASSWORD_HASH || credentials.hash,SESSION_SECRET:process.env.SESSION_SECRET || credentials.secret,
    NODE_ENV:'development',UNIGATE_VITE:'1',APP_ORIGIN:process.env.APP_ORIGIN || `http://localhost:${port}`,PORT:port } });
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT',stop); process.once('SIGTERM',stop);
  const code = await new Promise(ok => child.once('exit',ok)); process.exitCode = code ?? 0;
} finally { await mongo?.stop({ doCleanup:false }); }
