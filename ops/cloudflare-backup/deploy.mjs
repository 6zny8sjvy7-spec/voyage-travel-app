// Deploy the existing VOYAGE backup receiver only, from Cloudflare Workers Builds.
// No tokens, database content, or encryption keys are written to Git.
import { writeFileSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const id=process.env.VOYAGE_D1_DATABASE_ID?.trim()||"";
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||id==="00000000-0000-0000-0000-000000000000"){
  console.error("Set VOYAGE_D1_DATABASE_ID to the existing voyage-backup D1 database UUID in Workers Builds. No deployment performed.");
  process.exit(1);
}
const dir=fileURLToPath(new URL(".",import.meta.url));
const config=fileURLToPath(new URL("./wrangler.generated.json",import.meta.url));
writeFileSync(config,JSON.stringify({
  name:"muddy-haze-dafc",
  main:"worker.js",
  compatibility_date:"2026-11-28",
  workers_dev:true,
  preview_urls:false,
  keep_vars:true,
  d1_databases:[{binding:"BACKUP_DB",database_name:"voyage-backup",database_id:id}]
},null,2),{flag:"wx"});
try{
  const result=spawnSync("npx",["--yes","wrangler@4","deploy","--config",config],{cwd:dir,stdio:"inherit",shell:false});
  process.exitCode=result.status??1;
}finally{unlinkSync(config)}
