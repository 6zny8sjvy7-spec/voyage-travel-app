import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {verifiedIdentitySnapshot} from './open-position-backup.mjs';
import {importRecoveryKey,replicateRevision,recoverRevision} from '../replication/revision-replication.mjs';

const [database,out]=process.argv.slice(2);
const db=new DatabaseSync(database,{readOnly:true});
const values=db.prepare('SELECT identity,evidence FROM independent_identity_positions').all()
  .map(row=>[row.identity,JSON.parse(row.evidence)]);
db.close();
const stored=verifiedIdentitySnapshot(values);
assert.ok(stored.length>0);
const id='580f0b3a-ba84-4a14-aea1-9ece645bc72c',version=1;
const row={trip_id:id,version,payload:{openPositions:stored}};
const wire={trip_id:id,version,kind:'full',row_json:JSON.stringify(row)};
const key=await importRecoveryKey(randomBytes(48).toString('hex'));
const keyId='qa-only';
const envelopeFile=out+'/separate-backup.envelope.json';
const transport=async(method,_url,envelope)=>{
  if(method==='GET'){
    try{return {status:200,body:JSON.parse(await readFile(envelopeFile,'utf8'))};}
    catch(e){if(e.code==='ENOENT')return {status:404};throw e;}
  }
  const digest=createHash('sha256').update(JSON.stringify({
    alg:envelope.alg,ciphertext:envelope.ciphertext,iv:envelope.iv,key_id:envelope.key_id
  })).digest('hex');
  await writeFile(envelopeFile,JSON.stringify({trip_id:id,version,envelope,digest}),{mode:0o600});
  return {status:200};
};
const first=await replicateRevision(wire,key,keyId,transport);
const again=await replicateRevision(wire,key,keyId,transport);
const {envelope}=JSON.parse(await readFile(envelopeFile,'utf8'));
const restored=await recoverRevision(id,version,envelope,key,keyId);
const positions=verifiedIdentitySnapshot(JSON.parse(restored.row_json).payload.openPositions);
assert.deepEqual(positions,stored);
assert.equal(first.state,'written_verified');
assert.equal(again.state,'already_verified');
await writeFile(out+'/recovered-identities.json',JSON.stringify(positions,null,2),{mode:0o600});
console.log(JSON.stringify({positions:positions.length,encrypted:true,idempotent:true,independentRecovery:true}));
