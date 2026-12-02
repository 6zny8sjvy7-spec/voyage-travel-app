import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const expected='52d8c1faea0881034d01685a42b4f00fdc04efef0a3598675fd8466752a0fb01';
const parts=["8ca00060d73538ff2e652afabfccea5fe5a94904","f6df5e53448d124bb031202259d8471e73ead4d8","07137dcbda22fff07f7127e2c9185ef27b3d9840","724daad831c982467a0dea4f5f9bb030032148fd","f886573aa3205e840bad3b880b987e3002df29a6","9ce35cfe06dfc9446588f68ec5539f1ef947b975","b062e6141144cb31784eb176fa24c6a112b03883"];
const blocks=parts.map((sha,i)=>{
  const data=readFileSync(new URL('./artifact/part-'+i,import.meta.url));
  const gitHash=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
  assert.equal(gitHash,sha,'Transport part integrity failure: '+i);
  return data;
});
const bytes=gunzipSync(Buffer.concat(blocks));
assert.equal(bytes.length,46220);
assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,'Generated worker differs from audited source');
const c=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
assert.equal(c.name,'voyage-location-candidate');
assert.equal(c.main,'worker.mjs');
assert.equal(c.keep_vars,true);
assert.deepEqual(c.triggers.crons,['*/5 * * * *']);
assert.deepEqual(c.d1_databases,[{binding:'LOCATIONS',database_name:'voyage-location',database_id:'99366358-c715-4ebb-bd0a-361367fc685b'}]);
// Reconstruct the exact audited bookmark-3 artifact from the verified bookmark-2 transport.
let revised=bytes.toString('utf8');
const changes=[
  [
    "const temporary = [429,500,502,503,504].includes(response.status);",
    "const temporary = [429,500,502,503,504].includes(response.status) || (response.status>=200&&response.status<300) || (redirects.has(response.status)&&!next);"
  ],
  [
    "const resolverRevision=\"20261201-bookmark-2\";",
    "const resolverRevision=\"20261201-bookmark-3\";"
  ],
  [
    "  const retry=['pending','unknown'].includes(result.status)&&(result.retryable===true||['destination-coordinate-unverified','no-explicit-destination-coordinate'].includes(result.reason));",
    "  const bounded=['no-redirect','share-destination-unconfirmed'].includes(result.reason);\n  const retry=(!bounded||job.attempts<3)&&['pending','unknown'].includes(result.status)&&(result.retryable===true||['destination-coordinate-unverified','no-explicit-destination-coordinate'].includes(result.reason));"
  ]
];
for(const [before,after] of changes){
  assert.equal(revised.split(before).length,2,'Unexpected base source');
  revised=revised.replace(before,after);
}
const output=Buffer.from(revised,'utf8');
assert.equal(output.length,46427);
assert.equal(createHash('sha256').update(output).digest('hex'),'662ad5c902faa369478380557bd90474441c7cfc0bc30a69813898a6a40d41db','bookmark-3 artifact mismatch');
// Apply the exact reviewed restaurant-match delta without changing bindings, secrets or schema.
const delta=gunzipSync(Buffer.from(readFileSync(new URL('./artifact/match-followup.b64',import.meta.url),'utf8'),'base64'));
assert.equal(createHash('sha256').update(delta).digest('hex'),'0c131bd1f1821ace324c7d72cc39424cd0c713dde2aacc9afb8e3e7f5d48e3bc','Restaurant match delta mismatch');
const temp=mkdtempSync(join(tmpdir(),'voyage-match-'));
try{
  writeFileSync(join(temp,'worker.mjs'),output);
  writeFileSync(join(temp,'match.diff'),delta);
  execFileSync('git',['apply','--unidiff-zero','--check','match.diff'],{cwd:temp});
  execFileSync('git',['apply','--unidiff-zero','match.diff'],{cwd:temp});
  const worker=readFileSync(join(temp,'worker.mjs'));
  assert.equal(worker.length,49427);
  assert.equal(createHash('sha256').update(worker).digest('hex'),'cf4d93de99e14e25b107470e15608313258e6995566793d77e8c8adac3862550','Restaurant match Worker mismatch');
  // Apply the exact multilingual delta from successful browser QA run 46806170077.
  const local=gunzipSync(Buffer.from(readFileSync(new URL('./artifact/local2-followup.b64',import.meta.url),'utf8'),'base64'));
  assert.equal(createHash('sha256').update(local).digest('hex'),'0da0cbd985b863d15eec2825f31c9fc7dea87e183c6fb0584b8d6107b6da5123');
  writeFileSync(join(temp,'local2.diff'),local);
  execFileSync('git',['apply','--unidiff-zero','--check','local2.diff'],{cwd:temp});
  execFileSync('git',['apply','--unidiff-zero','local2.diff'],{cwd:temp});
  const finalWorker=readFileSync(join(temp,'worker.mjs'));
  assert.equal(finalWorker.length,51176);
  assert.equal(createHash('sha256').update(finalWorker).digest('hex'),'d62d3a9ebdbaa3b74bf593254431b704e199233d056a131d6ab0f5c3465d7ff7');
  writeFileSync(new URL('./worker.mjs',import.meta.url),finalWorker);
}finally{rmSync(temp,{recursive:true,force:true});}
console.log('Exact reviewed 20261202-local2 Worker reconstructed; existing Builds uploads inactive version only.');
