const thai=/[\u0e00-\u0e7f]/u;
const chinese=/[\u3400-\u9fff]/u;
const model='@cf/meta/m2m100-1.2b';
const normalize=name=>name.normalize('NFKC').trim();

export function thaiTranslator(env) {
  const provider=env.TRANSLATOR?'service-binding':env.THAI_TRANSLATION_PROVIDER==='workers-ai'&&env.AI?'workers-ai':'mymemory';
  return async ({names})=>{
    const translate=async original=>{
      const name=normalize(original);
      if(thai.test(name))return original.trim();
      const source_lang=chinese.test(name)?'chinese':'english';
      const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([provider,provider==='workers-ai'?model:'v1',source_lang,name])));
      const key=Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('');
      const cached=await env.LOCATIONS.prepare('SELECT term FROM thai_translation WHERE id=?').bind(key).first();
      if(cached)return cached.term;
      let output;
      if(provider==='workers-ai'){
        const result=await env.AI.run(model,{text:name,source_lang,target_lang:'thai'});
        output=result?.translated_text;
      }else if(provider==='service-binding'){
        const response=await env.TRANSLATOR.fetch('https://translate.voyage.internal/translate',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({names:[name],language:'th'}),signal:AbortSignal.timeout(6500)
        });
        if(!response.ok)throw Error('Translator unavailable');
        [output]=await response.json();
      }else{
        // MyMemory GET: public place name only; never send trip data, URL or credentials.
        if(new TextEncoder().encode(name).length>500)return '';
        const url=new URL('https://api.mymemory.translated.net/get');
        url.searchParams.set('q',name);
        url.searchParams.set('langpair',(source_lang==='chinese'?'zh-TW':'en')+'|th');
        const response=await fetch(url,{signal:AbortSignal.timeout(6500),redirect:'manual'});
        if(!response.ok)throw Error('MyMemory unavailable');
        const result=await response.json();
        if(Number(result?.responseStatus)!==200||result?.quotaFinished===true)throw Error('MyMemory unavailable or quota exhausted');
        output=result?.responseData?.translatedText;
      }
      const term=typeof output==='string'?normalize(output):'';
      if(!thai.test(term))return '';
      await env.LOCATIONS.prepare('INSERT OR IGNORE INTO thai_translation (id,term) VALUES (?,?)').bind(key,term).run();
      return term;
    };
    const terms=await Promise.allSettled([...new Set(names.map(normalize).filter(Boolean))].slice(0,3).map(translate));
    if(terms.length&&terms.every(term=>term.status==='rejected'))throw Error('Thai translation unavailable');
    return [...new Set(terms.flatMap(term=>term.status==='fulfilled'&&term.value?[term.value]:[]))];
  };
}
