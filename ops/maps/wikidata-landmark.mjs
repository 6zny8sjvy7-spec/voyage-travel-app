const countries = {TH:'Q869',KR:'Q884',JP:'Q17',TW:'Q865'};
const physical = new Map([
  ['Q1497364','mall'], ['Q11315','mall'], ['Q33506','place'],
  ['Q16560','place'], ['Q44539','place'], ['Q570116','place'],
  ['Q15243209','place'], ['Q174782','place']
]);
const languages = {TH:'th',KR:'ko',JP:'ja',TW:'zh-tw'};
const key = s => String(s||'').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const values = (entity,property) => (entity.claims?.[property]||[])
  .filter(c=>c.rank!=='deprecated').map(c=>c.mainsnak?.datavalue?.value).filter(Boolean);

export function createWikidataLookup(userAgent,fetcher) {
  if (!userAgent) return async()=>null;
  let nextRequest = 0;
  async function call(params,signal) {
    const url = new URL('https://www.wikidata.org/w/api.php');
    url.search = new URLSearchParams({format:'json',...params});
    const now = Date.now(), start = Math.max(now,nextRequest);
    nextRequest=start+1250;
    if (start-now>5000) return null;
    await new Promise(r=>setTimeout(r,start-now));
    const res = await fetcher(url,{signal,redirect:'error',credentials:'omit',headers:{'User-Agent':userAgent,Accept:'application/json'}});
    if (!res.ok) return null;
    return res.json();
  }
  return async (title,country) => {
    if (!countries[country] || key(title).length<4 || title.length>150) return null;
    const lang = /^[a-z\d\s'&.()/-]+$/i.test(title)?'en':languages[country];
    const signal=AbortSignal.timeout(10500);
    try {
      const search=await call({action:'wbsearchentities',language:lang,search:title,limit:'5'},signal);
      const ids=(search?.search||[]).filter(x=>/^Q\d+$/.test(x.id) &&
        [x.label,x.match?.text,...(x.aliases||[])].some(label=>key(label)===key(title))).map(x=>x.id);
      if(!ids.length) return null;
      const data=await call({action:'wbgetentities',ids:ids.join('|'),languages:[lang,'en'].join('|'),props:'info|labels|aliases|claims'},signal);
      const matches=Object.values(data?.entities||{}).flatMap(e=>{
        const titleMatch=[...Object.values(e.labels||{}),...Object.values(e.aliases||{}).flat()].some(x=>key(x.value)===key(title));
        if (!titleMatch || !values(e,'P17').some(x=>x.id===countries[country])) return [];
        const coordinates=values(e,'P625').filter(x=>x.globe==='http://www.wikidata.org/entity/Q2'&&Number.isFinite(x.latitude)&&Number.isFinite(x.longitude)&&x.precision<=0.001);
        const level=values(e,'P31').map(x=>physical.get(x.id)).find(Boolean);
        if(coordinates.length!==1||!level) return [];
        const p=coordinates[0];
        const address=values(e,'P6375').find(x=>x.language===languages[country])?.text || values(e,'P6375').find(x=>x.language==='en')?.text || '';
        return [{id:e.id,name:e.labels?.[lang]?.value||e.labels?.en?.value||title,address,
          region:'',lat:p.latitude,lon:p.longitude,level,source:'Wikidata',release:String(e.lastrevid||'public-record'),
          licenses:[['Wikidata','CC0-1.0']]}];
      });
      return matches.length===1?matches[0]:null;
    } catch { return null; }
  };
}
