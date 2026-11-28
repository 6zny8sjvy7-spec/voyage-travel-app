// Administrative exporter; private owner-only control row gates bounded trial writes.
import postgres from "npm:postgres@3.4.7";
import { importRecoveryKey, replicateRevision, recoverRevision, seal, open } from "./revision-replication.mjs";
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
  const authorization = req.headers.get("Authorization") || "";
  if(req.method!=="POST" || !/^Bearer [a-f0-9]{64}$/.test(authorization)) return reply(401,{error:"unauthorized"});
  const mode=new URL(req.url).searchParams.get("mode");
  if(mode!=="selftest" && mode!=="replicate") return reply(400,{error:"invalid_mode"});
  const dbUrl=Deno.env.get("SUPABASE_DB_URL");
  if(!dbUrl)return reply(503,{error:"database_not_configured"});
  const db=postgres(dbUrl,{max:1,prepare:false,connect_timeout:5,idle_timeout:10});
  try {
    const result=await db.begin(async tx=>{
      await tx.unsafe("set local statement_timeout='8s'");
      await tx.unsafe("set local timezone='UTC'");
      const auth=await tx`select decrypted_secret from vault.decrypted_secrets where name='VOYAGE_REPLICATION_INVOKE_TOKEN'`;
      if(auth.length!==1||!await equalSecret(authorization,"Bearer "+auth[0].decrypted_secret))return {state:"unauthorized",verified:0};

      const [lock]=await tx`select pg_try_advisory_xact_lock(174225661, 7) as held`;
      if(!lock.held)return {state:"busy",verified:0};
      let batchLimit=3;
      if(mode==="replicate"){
        const [ctl]=await tx`select enabled, max_verified_total from voyage_internal.cloud_revision_control where singleton=true for update`;
        if(!ctl?.enabled)return {state:"replication_disabled",verified:0};
        const [usage]=await tx`select count(*)::int as n from voyage_internal.cloud_revision_ack`;
        batchLimit=Math.min(3,Number(ctl.max_verified_total)-usage.n);
        if(batchLimit<=0)return {state:"trial_limit_reached",verified:0};
      }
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
      if(mode==="selftest"){
        const id=crypto.randomUUID();
        const payload={synthetic:true,expenses:[123],members:["fake"],list:[{id:"fake",done:false}]};
        const full={trip_id:id,version:1,kind:"full",row_json:JSON.stringify({trip_id:id,version:1,payload})};
        const delta={trip_id:id,version:2,kind:"delta",row_json:JSON.stringify({trip_id:id,version:2,previous_version:1,delta:{expenses:[124]},payload_hash:"synthetic"})};
        const k="recovery-selftest-v1";
        const a=await replicateRevision(full,key,k,transport);
        const b=await replicateRevision(delta,key,k,transport);
        const retry=await replicateRevision(full,key,k,transport);
        const got=await transport("GET","/v1/snapshot/"+id+"/1");
        if(got.status!==200)throw Error("selftest_read");
        const recovered=await recoverRevision(id,1,got.body.envelope,key,k);
        const independent=JSON.stringify(JSON.parse(recovered.row_json).payload)===JSON.stringify(payload);
        const rejects=async (f:()=>Promise<unknown>)=>{try{await f();return false}catch{return true}};
        const wrongKey=await importRecoveryKey(Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join(""));
        const envelope=got.body.envelope;
        const tampered={...envelope,ciphertext:(envelope.ciphertext[0]==="A"?"B":"A")+envelope.ciphertext.slice(1)};
        const checks={full:a.state==="written_verified",delta:b.state==="written_verified",retry:retry.state==="already_verified",independent,wrong_key:await rejects(()=>open(full,envelope,wrongKey,k)),wrong_version:await rejects(()=>recoverRevision(id,2,envelope,key,k)),wrong_trip:await rejects(()=>recoverRevision(crypto.randomUUID(),1,envelope,key,k)),tamper:await rejects(()=>open(full,tampered,key,k)),conflict:await rejects(()=>replicateRevision({...full,row_json:full.row_json.replace("123","125")},key,k,transport)),outage:await rejects(()=>replicateRevision(full,key,k,async()=>({status:503,body:null})))};
        if(!Object.values(checks).every(Boolean))throw Error("selftest_failed");
        return {state:"selftest_passed",checks,synthetic_records:2,verified:0};
      }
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
        order by (source_hash is not null) desc,trip_id,version limit ${batchLimit}`;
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
    return reply(result.state==="unauthorized"?401:result.state==="replication_disabled"?503:200,result);
  } catch {
    // Never print DB errors, payloads, authorization headers or secrets.
    return reply(503,{error:"replication_batch_failed"});
  } finally {await db.end({timeout:1}).catch(()=>{});}
});
