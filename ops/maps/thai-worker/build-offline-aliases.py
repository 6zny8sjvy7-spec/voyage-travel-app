#!/usr/bin/env python3
"""Generate regional offline RTGS aliases from the already verified public assets.
No bookmark names, Google coordinates, external translation calls or handpicked aliases.
Aliases only assist exact civic/name/region checks, never supply coordinates.
"""
import argparse, collections, json, pathlib, re, unicodedata, functools
from pythainlp.transliterate import romanize
TH=re.compile(r'[\u0e00-\u0e7f]')
ROAD_TYPE=re.compile(r'ถนน|ถ\.|ซอย|ตรอก|\b(?:road|rd|street|alley|soi)\b',re.I)
STREET=re.compile(r'^(?:\d+(?:[/-]\d+)*[\s,]+)?(?:ถนน|ถ\.|ซอย|ตรอก)\s*([\u0e01-\u0e5b]+(?:\s+\d+(?:[/-]\d+)*)?)(?=\s|,|$)')
def key(s):
    return ''.join(c for c in unicodedata.normalize('NFKC',ROAD_TYPE.sub('',str(s))).lower() if unicodedata.category(c)[0] in 'LMN')
@functools.lru_cache(maxsize=200000)
def latin(s):
    # Keep numeric alley suffixes literal; RTGS can reject malformed tokens.
    # One unromanizable public name must not discard all valid aliases.
    try:
        parts=re.split(r'(\d+(?:[/-]\d+)*)',s)
        return key(''.join(x if not TH.search(x) else romanize(x.strip(),engine='royin') for x in parts if x))
    except (IndexError,KeyError,ValueError,TypeError):
        return ''
def main(root):
    root=pathlib.Path(root)
    count=aliases_count=skipped=0
    for d in sorted((root/'TH').iterdir()):
        if not d.is_dir() or not re.fullmatch(r'\d{5}',d.name):continue
        groups=collections.defaultdict(set)
        for f in sorted(d.glob('*.json')):
            if not re.fullmatch(r'(?:[noa]\d{2}|mall|venues)\.json',f.name):continue
            for row in json.loads(f.read_text()):
                a=str(row.get('address') or '')
                m=STREET.match(a.strip())
                if not m:continue
                # Derive the base street too, so unseen alley numbers can use
                # the same verified bilingual road spelling, without changing
                # their explicit numeric suffix.
                raw=m[1]
                base=re.sub(r'\s+\d+(?:[/-]\d+)*$','',raw).strip()
                for term in set([raw,base]):
                    native=key(term); translit=latin(term)
                    if not translit:skipped+=1;continue
                    if len(native)>=4 and len(translit)>=4 and not TH.search(translit) and re.findall(r'\d+',native)==re.findall(r'\d+',translit):
                        groups[translit].add(native)
        aliases={}
        for translit,native_set in groups.items():
            if len(native_set)!=1:continue
            native=next(iter(native_set)); aliases[native]=[translit];aliases[translit]=[native]
        if not aliases:continue
        out=d/'street-aliases.json'; data=json.dumps(aliases,ensure_ascii=False,separators=(',',':')).encode()
        if len(aliases)>4000 or len(data)>250000:continue
        out.write_bytes(data);count+=1;aliases_count+=len(aliases)//2
    manifest=root/'manifest.json';m=json.loads(manifest.read_text())
    files=list((root/'TH').glob('*/*.json'))
    m.update(files=len(files),bytes=sum(p.stat().st_size for p in files),max_file_bytes=max(p.stat().st_size for p in files),offline_alias_files=count,offline_street_aliases=aliases_count,offline_alias_method='PyThaiNLP royin RTGS; unambiguous public street names; no external translation')
    manifest.write_text(json.dumps(m,ensure_ascii=False),encoding='utf8')
    assert count>0 and m['files']+2<=20000
    print('OFFLINE_ALIASES_READY',json.dumps({'files':count,'aliases':aliases_count,'index_files':m['files'],'unromanizable_source_tokens':skipped}))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('root');main(p.parse_args().root)
