// Called only after the existing administrative bearer authorization passes.
// Separate namespace/table; no delete, overwrite, or access to revision backups.
const ID=/^[a-zA-Z0-9_-]{1,100}$/,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX=690000,enc=new TextEncoder();
const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
function valid(e){return e&&Object.keys(e).sort().join(',')==='ciphertext,format,iv,key_id,sha256'&&e.format==='voyage-wishlist-photo-v1'&&typeof e.key_id==='string'&&ID.test(e.key_id)&&typeof e.iv==='string'&&/^[A-Za-z0-9+/]{16}$/.test(e.iv)&&typeof e.ciphertext==='string'&&e.ciphertext.length>=28&&e.ciphertext.length<=682688&&e.ciphertext.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(e.ciphertext)&&typeof e.sha256==='string'&&/^[0-9a-f]{64}$/.test(e.sha256)}
async function body(req){const reader=req.body?.getReader();if(!reader)throw Error('invalid');const chunks=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX){await reader.cancel();throw Error('too_large')}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(n);let offset=0;for(const b of chunks){bytes.set(b,offset);offset+=b.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
export async function photoBackupRoute(req,db){const u=new URL(req.url),m=u.pathname.match(/^\/v1\/wishlist-photo\/([^/]+)\/([^/]+)$/);if(!m||u.search||!UUID.test(m[1])||!ID.test(m[2]))return reply(404,{error:'not_found'});const [,trip,id]=m;
try{const read=()=>db.prepare('SELECT envelope,digest FROM voyage_wishlist_photo_backup WHERE trip_id=? AND photo_id=?').bind(trip,id).first();
if(req.method==='GET'){const row=await read();if(!row)return reply(404,{error:'not_found'});if(await hash(row.envelope)!==row.digest)return reply(500,{error:'integrity_failure'});const e=JSON.parse(row.envelope);if(!valid(e))return reply(500,{error:'invalid_envelope'});return reply(200,e)}
if(req.method!=='PUT')return reply(405,{error:'method_not_allowed'});if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return reply(415,{error:'json_required'});
let e;try{e=await body(req)}catch(err){return reply(err.message==='too_large'?413:400,{error:'invalid_body'})}if(!valid(e))return reply(400,{error:'invalid_envelope'});
const envelope=JSON.stringify({format:e.format,key_id:e.key_id,iv:e.iv,ciphertext:e.ciphertext,sha256:e.sha256}),digest=await hash(envelope);
await db.prepare('INSERT INTO voyage_wishlist_photo_backup(trip_id,photo_id,envelope,digest) VALUES(?,?,?,?) ON CONFLICT(trip_id,photo_id) DO NOTHING').bind(trip,id,envelope,digest).run();const row=await read();if(!row||await hash(row.envelope)!==row.digest)return reply(503,{error:'backup_not_verified'});if(row.digest!==digest)return reply(409,{error:'immutable_conflict'});return reply(200,{digest});
}catch{return reply(503,{error:'backup_unavailable'})}}
