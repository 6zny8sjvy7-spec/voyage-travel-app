const thai=/[\u0e00-\u0e7f]/u;
const chinese=/[\u3400-\u9fff]/u;
const korean=/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u;
const japanese=/[\u3040-\u30ff]/u;
const nativeScripts={th:thai,ko:korean,ja:japanese,'zh-TW':chinese};
export function nativeTerm(value,language){return Boolean(nativeScripts[language]?.test(value));}
export function termLanguage(value){return thai.test(value)?'th':korean.test(value)?'ko':japanese.test(value)?'ja':chinese.test(value)?'zh-TW':'en';}
const model='@cf/meta/m2m100-1.2b';
const normalize=name=>name.normalize('NFKC').trim();
// One provider failure must not cause multiple discovery stages to retry a denied service.
// Isolate-local cooldown only; never remove durable translation or position records.
const cooldownByDatabase=new WeakMap();
const inflight=new WeakMap();

export function thaiTranslator(env,language='th') {
  const provider=env.TRANSLATOR?'service-binding':language==='th'&&env.THAI_TRANSLATION_PROVIDER==='workers-ai'&&env.AI?'workers-ai':'mymemory';
  let cooldown=cooldownByDatabase.get(env.LOCATIONS);
  if(!cooldown){cooldown=new Map();cooldownByDatabase.set(env.LOCATIONS,cooldown);}
  return async ({names})=>{
    const translate=async original=>{
      const name=normalize(original);
      if(nativeTerm(name,language))return original.trim();
      const source=termLanguage(name);
      const source_lang=source==='zh-TW'?'chinese':source==='en'?'english':source;
      const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([provider,provider==='workers-ai'?model:'v1',source_lang,name,...(language==='th'?[]:[language])])));
      const key=Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('');
      const cached=await env.LOCATIONS.prepare('SELECT term FROM thai_translation WHERE id=?').bind(key).first();
      if(cached)return cached.term;
      if(provider==='mymemory'&&new TextEncoder().encode(name).length>500)return '';
      if((cooldown.get(provider)||0)>Date.now())throw Error('Translation provider temporarily unavailable');
      // Share work only inside this environment/database, not across users or projects.
      let active=inflight.get(env.LOCATIONS);
      if(!active){active=new Map();inflight.set(env.LOCATIONS,active);}
      if(active.has(key))return active.get(key);
      const task=(async()=>{
        let output;
        if(provider==='workers-ai'){
          const result=await env.AI.run(model,{text:name,source_lang,target_lang:'thai'});
          output=result?.translated_text;
        }else if(provider==='service-binding'){
          const response=await env.TRANSLATOR.fetch('https://translate.voyage.internal/translate',{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({names:[name],language}),signal:AbortSignal.timeout(6500)
          });
          if(!response.ok)throw Error('Translator unavailable');
          [output]=await response.json();
        }else{
          // MyMemory GET: public place name only; never send trip data, URL or credentials.
          if(new TextEncoder().encode(name).length>500)return '';
          const url=new URL('https://api.mymemory.translated.net/get');
          url.searchParams.set('q',name);
          url.searchParams.set('langpair',source+'|'+language);
          const response=await fetch(url,{signal:AbortSignal.timeout(6500),redirect:'manual'});
          if(!response.ok){
            if([403,429,503].includes(response.status))cooldown.set(provider,Date.now()+60000);
            throw Error('MyMemory unavailable');
          }
          const result=await response.json();
          if(Number(result?.responseStatus)!==200||result?.quotaFinished===true){
            if(result?.quotaFinished===true||[403,429,503].includes(Number(result?.responseStatus)))cooldown.set(provider,Date.now()+60000);
            throw Error('MyMemory unavailable or quota exhausted');
          }
          output=result?.responseData?.translatedText;
        }
        const term=typeof output==='string'?normalize(output):'';
        if(!nativeTerm(term,language)&&!(language==='ja'&&chinese.test(term)))return '';
        await env.LOCATIONS.prepare('INSERT OR IGNORE INTO thai_translation (id,term) VALUES (?,?)').bind(key,term).run();
        return term;

      })();
      active.set(key,task);
      try{return await task;}finally{active.delete(key);if(!active.size)inflight.delete(env.LOCATIONS);}
    };
    const terms=await Promise.allSettled([...new Set(names.map(normalize).filter(Boolean))].slice(0,3).map(translate));
    if(terms.length&&terms.every(term=>term.status==='rejected'))throw Error('Local translation unavailable');
    return [...new Set(terms.flatMap(term=>term.status==='fulfilled'&&term.value?[term.value]:[]))];
  };
}
