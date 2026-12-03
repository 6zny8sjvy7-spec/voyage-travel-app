#!/usr/bin/env python3
"""Derive name shards from existing independent civic index, no network or travel data."""
import json,hashlib,unicodedata,sys,pathlib,collections
root=pathlib.Path(sys.argv[1]); mpath=root/'manifest.json'; manifest=json.loads(mpath.read_text())
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKC',str(s or '')).lower() if unicodedata.category(c)[0] in 'LMN')
shards=collections.defaultdict(dict)
for p in sorted((root/'TH').glob('*/*.json')):
 if not (p.stem.startswith(('n','o')) and p.stem[1:].isdigit() or p.stem in ('mall','venues')):continue
 for row in json.loads(p.read_text()):
  if row.get('level') not in ('place','mall'):continue
  for n in set([row.get('name',''),*row.get('names',[])]):
   k=norm(n)
   if len(k)<4:continue
   shard=hashlib.sha256(k.encode()).hexdigest()[:3]
   shards[shard][(row['source'],row['id'],row.get('postal',''))]=row
out=root/'TH'/'names';out.mkdir(exist_ok=True)
for p in out.glob('*.json'):p.unlink()
for shard,rows in sorted(shards.items()):
 data=json.dumps(list(rows.values()),ensure_ascii=False,separators=(',',':')).encode()
 assert len(data)<=2*1024*1024 and len(rows)<=10000
 (out/(shard+'.json')).write_bytes(data)
files=list(root.rglob('*.json')); files=[p for p in files if p!=mpath]
manifest.update(files=len(files),bytes=sum(p.stat().st_size for p in files),max_file_bytes=max(p.stat().st_size for p in files),name_index_files=len(shards))
assert manifest['files']+2<=20000
mpath.write_text(json.dumps(manifest,ensure_ascii=False))
print('NAME_INDEX_READY',len(shards),'shards',sum(len(v) for v in shards.values()),'entries')
