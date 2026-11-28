// STAGED ONLY: no function deployment, trigger or scheduler yet.
import postgres from "npm:postgres@3.4.7";
import { importRecoveryKey, replicateRevision } from "./revision-replication.mjs";
const BASE = "https://muddy-haze-dafc.kngb2sjjd7.workers.dev";
const KEY_ID = "recovery-v1";
const enc = new TextEncoder();
const reply = (status: number, body: object) => Response.json(body, {status, headers:{"Cache-Control":"no-store"}});
async function equalSecret(a: string, b: string) {
  const [x,y] = await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(a)),crypto.subtle.digest("SHA-256",enc.encode(b))]);
  const aa=new Uint8Array(x),bb=new Uint8Array(y);let d=0;
  for(let i=0;i<aa.length;i++)d|=aa[i]^bb[i];return d===0;
}
async function hash(s: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async req => {
  const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const authorization = req.headers.get("Authorization") || "";
  if(req.method!=="POST" || !admin || !await equalSecret(authorization,"Bearer "+admin)) return reply(401,{error:"unauthorized"});
  // Explicit deployment-side gate; client input cannot enable live writes.
  if(Deno.env.get("VOYAGE_ENABLE_REVISION_REPLICATION")!=="true") return reply(503,{error:"replication_disabled"});
  const dbUrl=Deno.env.get("SUPABASE_DB_URL");
  if(!dbUrl)return reply(503,{error:"database_not_configured"});
  const db=postgres(dbUrl,{max:1,prepare:false,connect_timeout:5,idle_timeout:10});
  try {
    const result=await db.begin(async tx=>{
      await tx.unsafe("set local statement_timeout='8s'; set local timezone='UTC'");
      const [lock]=await tx`select pg_try_advisory_xact_lock(174225661, 7) as held`;
      if(!lock.held)return {state:"busy",verified:0};
      const secrets=await tx`select name,decrypted_secret from vault.decrypted_secrets where name in ('VOYAGE_BACKUP_TOKEN','VOYAGE_BACKUP_RECOVERY_KEY')`;
      const token=secrets.filter(s=>s.name==="VOYAGE_BACKUP_TOKEN");
      const recovery=secrets.filter(s=>s.name==="VOYAGE_BACKUP_RECOVERY_KEY");
      if(token.length!==1||recovery.length!==1||typeof token[0].decrypted_secret!=="string"||token[0].decrypted_secret.length<32||token[0].decrypted_secret===recovery[0].decrypted_secret)throw Error("credentials_not_ready");
      const key=await importRecoveryKey(recovery[0].decrypted_secret);
      const headers={"Authorization":"Bearer "+token[0].decrypted_secret,"Content-Type":"application/json"};
      const transport=async (method:string,path:string,envelope?:object)=>{
        const res=await fetch(BASE+path,{method,headers,redirect:"error",signal:AbortSignal.timeout(5000),...(envelope?{body:JSON.stringify(envelope)}:{})});
        const body=res.status===200?await res.json():null;
        return {status:res.status,body};
      };
      const [overlap]=await tx`select exists(select 1 from voyage_internal.trip_revision_safety s join voyage_internal.trip_revision_delta d using(trip_id,version)) as found`;
      if(overlap.found)throw Error("duplicate_revision_key");
      // Checkpoint exclusion is per immutable key, not a global timestamp cursor.
      // A change to an already acknowledged source must be detected before skipping it.
      const rows=await tx`
        with source as (
          select trip_id,version,'full'::text kind,to_jsonb(s)::text row_json from voyage_internal.trip_revision_safety s
          union all
          select trip_id,version,'delta'::text kind,to_jsonb(d)::text row_json from voyage_internal.trip_revision_delta d
        ), checked as (
          select s.*,a.source_hash,a.source_kind,a.key_id,
            encode(sha256(convert_to(s.row_json,'UTF8')),'hex') current_hash
          from source s left join voyage_internal.cloud_revision_ack a using(trip_id,version)
        )
        select trip_id,version,kind,row_json,current_hash,source_hash,source_kind,key_id
        from checked
        where source_hash is null or source_hash<>current_hash or source_kind<>kind or key_id<>${KEY_ID}
        order by (source_hash is not null) desc,trip_id,version limit 3`;
      let verified=0;
      for(const row of rows){
        if(row.source_hash!==null)throw Error("acknowledged_source_changed");
        const r={trip_id:row.trip_id,version:Number(row.version),kind:row.kind,row_json:row.row_json};
        const sourceHash=await hash(r.row_json);
        if(sourceHash!==row.current_hash)throw Error("source_hash_mismatch");
        const ack=await replicateRevision(r,key,KEY_ID,transport);
        await tx`insert into voyage_internal.cloud_revision_ack(trip_id,version,source_kind,source_hash,remote_digest,key_id)
        values (${r.trip_id},${r.version},${r.kind},${sourceHash},${ack.digest},${KEY_ID})`;
        verified++;
      }
      return {state:"ok",verified};
    });
    return reply(200,result);
  } catch {
    // Never print DB errors, payloads, authorization headers or secrets.
    return reply(503,{error:"replication_batch_failed"});
  } finally {await db.end({timeout:1}).catch(()=>{});}
});
