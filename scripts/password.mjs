import password from '@inquirer/password';
import argon2 from 'argon2';
export async function passwordHash() {
  const value = await password({ message:'Administrator password (at least 12 characters)', mask:'•', validate:v => v.length >= 12 && v.length <= 512 || 'Use 12–512 characters.' });
  const confirmation = await password({ message:'Confirm administrator password', mask:'•' });
  if (value !== confirmation) throw new Error('Passwords do not match.');
  return argon2.hash(value,{ type:argon2.argon2id,memoryCost:65536,timeCost:3,parallelism:1 });
}
if (import.meta.main) console.log(await passwordHash());
