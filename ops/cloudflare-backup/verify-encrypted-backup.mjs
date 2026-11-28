// Node 22+; local synthetic test only. Never reads production records or credentials.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const source = readFileSync(new URL('./worker.js', import.meta.url), 'utf8');
const worker = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const token = randomBytes(32).toString('hex');
const key = randomBytes(32), id = randomUUID(), version = 1;
const env = { BACKUP_TOKEN: token, BACKUP_DB: { prepare(sql) { return { bind(...args) { return { first: async () => db.prepare(sql).get(...args), run: async () => db.prepare(sql).run(...args) }; } }; } } };
const aad = (trip, v, keyId) => Buffer.from(JSON.stringify(['voyage-backup-v1', trip, v, keyId]));
function encrypt(payload, trip = id, v = version) {
  const iv = randomBytes(12), key_id = 'synthetic-test';
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(trip, v, key_id));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { alg: 'AES-256-GCM', ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), key_id };
}
function decrypt(envelope, trip = id, v = version, secret = key) {
  const data = Buffer.from(envelope.ciphertext, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(envelope.iv, 'base64'));
  decipher.setAAD(aad(trip, v, envelope.key_id));
  decipher.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString('utf8'));
}
const req = (method, envelope, auth = token, trip = id, v = version) => worker.fetch(new Request(`https://synthetic.invalid/v1/snapshot/${trip}/${v}`, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, ...(envelope === undefined ? {} : { body: JSON.stringify(envelope) }) }), env);
const payload = { synthetic: true, title: '測試旅行', members: ['fake-member'], expenses: [{ amount: 123 }], list: [{ id: 'fake-item', done: false }] };
const envelope = encrypt(payload);
let passed = 0;
function pass(name) { passed++; console.log('PASS ' + name); }
assert.equal((await req('PUT', envelope, 'wrong')).status, 401); pass('unauthorized write');
assert.equal((await req('GET')).status, 404); pass('absent version');
const put = await req('PUT', envelope); assert.equal(put.status, 200); const ack = await put.json(); pass('encrypted write');
const retry = await req('PUT', envelope); assert.equal(retry.status, 200); assert.equal((await retry.json()).digest, ack.digest); pass('identical retry');
assert.equal((await req('PUT', encrypt({ synthetic: true }))).status, 409); pass('conflicting version rejected');
const get = await req('GET'); assert.equal(get.status, 200); const restored = await get.json();
assert.equal(restored.digest, createHash('sha256').update(JSON.stringify(restored.envelope)).digest('hex'));
assert.deepEqual(decrypt(restored.envelope), payload); pass('digest and authenticated decryption');
assert.throws(() => decrypt(restored.envelope, randomUUID())); pass('trip AAD mismatch rejected');
assert.throws(() => decrypt(restored.envelope, id, 2)); pass('version AAD mismatch rejected');
assert.throws(() => decrypt(restored.envelope, id, version, randomBytes(32))); pass('wrong key rejected');
const bytes = Buffer.from(restored.envelope.ciphertext, 'base64'); bytes[0] ^= 1;
assert.throws(() => decrypt({ ...restored.envelope, ciphertext: bytes.toString('base64') })); pass('tampered ciphertext rejected');
assert.equal((await req('PUT', payload, token, id, 2)).status, 400); pass('plaintext rejected');
assert.equal(db.prepare('SELECT count(*) AS n FROM voyage_backup').get().n, 1); pass('no duplicate rows');
db.prepare('UPDATE voyage_backup SET digest=? WHERE trip_id=?').run('0'.repeat(64), id);
assert.equal((await req('GET')).status, 500); pass('stored digest corruption detected');
db.close(); console.log(`${passed}/13 local checks passed; NOT a Cloudflare deployment or live replication test.`);
