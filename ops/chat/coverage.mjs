// Staged: only ingest server-confirmed contiguous pages; overlapping boundaries required. No synthetic read receipts.
// Bound memory; caller must restart coverage from confirmed cursor when capacity is exceeded.
export function createCoverage({uid,readCursor=null,maxRows=600}){
 const valid=m=>m&&typeof m.id==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(m.id)&&Number.isSafeInteger(m.at)&&m.at>=0&&typeof m.senderId==="string";
 const cmp=(a,b)=>a.at-b.at||(a.id<b.id?-1:a.id>b.id?1:0);
 let rows=new Map(),edges=new Map(),oldestKnown=false,seen=new Set(),last=readCursor;
 function ingest(page,{historyEnd=false}={}){
  if(!Array.isArray(page)||page.length>30||!page.every(valid)||new Set(page.map(m=>m.id)).size!==page.length)throw Error("CHAT_PAGE_INVALID");
  const ordered=[...page].sort(cmp);
  for(const m of ordered){const old=rows.get(m.id);if(old&&(cmp(old,m)!==0||old.senderId!==m.senderId))throw Error("CHAT_PAGE_CONFLICT")}
  for(const m of ordered)rows.set(m.id,{id:m.id,at:m.at,senderId:m.senderId});
  for(let i=1;i<ordered.length;i++)edges.set(ordered[i-1].id,ordered[i].id);
  if(historyEnd&&ordered.length&&(!oldestKnown||cmp(ordered[0],rows.get(oldestKnown))<0))oldestKnown=ordered[0].id;
  if(rows.size>maxRows)throw Error("CHAT_COVERAGE_LIMIT");
 }
 function chain(){
  let p=last?last.id:oldestKnown;if(!p)return {rows:[],gap:rows.size>0};
  const out=[],visited=new Set();if(!last&&rows.has(p))out.push(rows.get(p));
  while(edges.has(p)){if(visited.has(p))throw Error("CHAT_COVERAGE_CYCLE");visited.add(p);p=edges.get(p);if(!rows.has(p))break;out.push(rows.get(p))}
  const newest=[...rows.values()].sort(cmp).at(-1);
  return {rows:out,gap:!!newest&&(!rows.has(p)||cmp(rows.get(p),newest)<0)};
 }
 function observe(ids,{foreground=false}={}){
  if(!foreground)return null;for(const id of ids)if(rows.has(id))seen.add(id);
  let target=null;for(const m of chain().rows){if(m.senderId!==uid&&!seen.has(m.id))break;target=m}
  return target?{id:target.id,at:target.at}:null;
 }
 function confirm(cursor){if(!valid({...cursor,senderId:uid})||(last&&cmp(cursor,last)<0))throw Error("CHAT_CURSOR_INVALID");last={id:cursor.id,at:cursor.at};}
 return {ingest,observe,confirm,state:()=>{const c=chain();return {gap:c.gap,contiguous:c.rows.length,loaded:rows.size}}};
}
