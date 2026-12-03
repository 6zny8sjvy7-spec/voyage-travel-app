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
# Include the independently licensed named POIs that were excluded from civic
# shards merely because postal code or house number was absent.
if len(sys.argv)>2:
 import pyarrow.parquet as pq
 from shapely import wkb
 import importlib.util
 spec=importlib.util.spec_from_file_location('civic',pathlib.Path(__file__).with_name('build-open-index.py'))
 civic=importlib.util.module_from_spec(spec);spec.loader.exec_module(civic)
 cols=['id','geometry','names','addresses','basic_category','confidence','sources','operating_status']
 raw_count=0
 for batch in pq.ParquetFile(sys.argv[2]).iter_batches(columns=cols,batch_size=10000):
  for rec in batch.to_pylist():
   if rec.get('operating_status') in ('closed','permanently_closed'):continue
   names=civic.names_of(rec.get('names'))
   if not names:continue
   sources=rec.get('sources') or []
   if not sources or any(x.get('license') not in civic.LICENSES for x in sources):continue
   licenses=sorted({(x['dataset'],x['license']) for x in sources if x.get('dataset')})
   if not licenses:continue
   g=wkb.loads(rec['geometry'])
   if g.geom_type!='Point' or g.is_empty or not civic.in_region(g):continue
   addresses=[a for a in rec.get('addresses') or [] if a.get('country') in (None,'','TH')]
   if not addresses and rec.get('addresses'):continue
   for a in addresses or [{}]:
    postal=civic.postal(a.get('postcode')) or ''
    row=dict(id=rec['id'],country='TH',postal=postal,name=names[0],names=names,address=(a.get('freeform') or '').strip(),region=a.get('locality') or '',lat=g.y,lon=g.x,level='mall' if rec.get('basic_category') in civic.MALLS else 'place',source='Overture Places',licenses=licenses,confidence=rec.get('confidence') or 0,sourceUrl='https://explore.overturemaps.org/places/'+rec['id'])
    raw_count+=1
    for n in names:
     k=norm(n)
     if len(k)<4:continue
     shard=hashlib.sha256(k.encode()).hexdigest()[:3]
     shards[shard][(row['source'],row['id'],row.get('postal',''))]=row
 print('RAW_NAMED_POIS',raw_count)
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
