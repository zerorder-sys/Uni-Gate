import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { environment } from '../server/src/config';
import { connect } from '../server/src/database';
import { application } from '../server/src/app';
export async function fixture(port=3197, password=randomBytes(24).toString('base64url')) {
  // Never read a database connection or credential from the developer's environment.
  const mongo=await MongoMemoryReplSet.create({binary:{version:'7.0.24'},replSet:{count:1,storageEngine:'wiredTiger',ip:'127.0.0.1'}});
  try {
    const origin=`http://127.0.0.1:${port}`;
    const env=environment({NODE_ENV:'test',MONGODB_URI:mongo.getUri('unigate'),ADMIN_PASSWORD_HASH:await argon2.hash(password,{type:argon2.argon2id}),SESSION_SECRET:randomBytes(36).toString('hex'),APP_ORIGIN:origin,PORT:String(port)});
    const s=await connect(env);return {s,app:application(s),password,origin,async close(){await s.client.close();await mongo.stop();}};
  } catch(e){await mongo.stop();throw e;}
}
