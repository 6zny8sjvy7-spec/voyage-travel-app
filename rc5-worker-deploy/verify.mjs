import {readFileSync,writeFileSync} from 'node:fs';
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
writeFileSync(new URL('./worker.mjs',import.meta.url),output);
console.log('Exact audited bookmark-3 artifact reconstructed and verified; inactive version upload only through existing Builds settings.');
