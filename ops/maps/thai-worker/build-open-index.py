#!/usr/bin/env python3
"""Build immutable regional assets from licensed open data, never travel data.
Requires Python 3, pyarrow and shapely. OSM venue input is optional GeoJSONSeq
from an OSM extract (attributes @type/@id); Overture input is a place parquet.
OSM venue files remain separate from the Overture index; retain attribution.
"""
import argparse, collections, json, pathlib, re, hashlib
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import shape

LICENSES={'CDLA-Permissive-2.0','Apache-2.0','CC0-1.0','MIT','ODbL-1.0'}
MALLS={'shopping_mall','shopping_center','department_store'}
BBOX=(100.40,13.60,100.72,13.90)
def in_region(p):
    return BBOX[0]<=p.x<=BBOX[2] and BBOX[1]<=p.y<=BBOX[3]
def postal(v):
    v=str(v or '').strip()
    return v if re.fullmatch(r'\d{5}',v) else None
def names_of(n):
    n=n or {};names=[n.get('primary')]
    common=n.get('common') or {}
    if isinstance(common,dict):names+=list(common.values())
    elif isinstance(common,list):names += [v[1] for v in common if isinstance(v,(list,tuple)) and len(v)==2]
    names += [x.get('value') for x in n.get('rules') or [] if isinstance(x,dict)]
    return list(dict.fromkeys(x.strip() for x in names if isinstance(x,str) and x.strip()))
def overture(path):
    cols=['id','geometry','names','addresses','basic_category','confidence','sources','operating_status']
    for batch in pq.ParquetFile(path).iter_batches(columns=cols,batch_size=10000):
        for row in batch.to_pylist():
            if row['operating_status'] in ('closed','permanently_closed'):continue
            names=names_of(row['names'])
            if not names:continue
            sources=row['sources'] or []
            if not sources or any(x.get('license') not in LICENSES for x in sources):continue
            licenses=sorted({(x['dataset'],x['license']) for x in sources if x.get('dataset')})
            if not licenses:continue
            g=wkb.loads(row['geometry'])
            if g.geom_type!='Point' or g.is_empty or not in_region(g):continue
            level='mall' if row['basic_category'] in MALLS else 'place'
            for a in row['addresses'] or []:
                p=postal(a.get('postcode'))
                if a.get('country')!='TH' or not p:continue
                address=(a.get('freeform') or '').strip()
                if not address and level!='mall':continue
                rec=dict(id=row['id'],country='TH',postal=p,name=names[0],names=names,address=address,
                    region=a.get('locality') or '',lat=g.y,lon=g.x,level=level,source='Overture Places',
                    licenses=licenses,confidence=row.get('confidence') or 0,sourceUrl='https://explore.overturemaps.org/places/'+row['id'])
                if level=='mall':yield p,'mall',rec
                m=re.match(r'^(\d+)(?:[/-]\d+)*[\s,]+',address)
                if m:yield p,'n%02d'%(int(m[1])%32),rec
def osm_venues(path):
    with open(path,encoding='utf8') as f:
        for line in f:
            if not line.strip():continue
            o=json.loads(line.lstrip('\x1e'))
            t=o.get('properties') or {}
            if t.get('disused')=='yes' or t.get('abandoned')=='yes' or t.get('construction'):continue
            names=list(dict.fromkeys(v.strip() for k,v in t.items() if (k=='name' or k in ('name:en','name:th','name:zh','name:th-Latn','official_name','alt_name')) and isinstance(v,str) and v.strip()))
            p=postal(t.get('addr:postcode'))
            if not p:continue
            typ=t.get('@type');ident=t.get('@id')
            if typ not in ('node','way','relation') or not re.fullmatch(r'\d+',str(ident)):continue
            g=shape(o['geometry'])
            if g.geom_type not in ('Point','Polygon','MultiPolygon') or g.is_empty or not g.is_valid:continue
            pt=g.representative_point()
            if not in_region(pt):continue
            number=str(t.get('addr:housenumber') or '').strip()
            street=str(t.get('addr:street') or '').strip()
            base=dict(id='osm:'+typ+':'+str(ident),country='TH',postal=p,name=names[0] if names else '',
              names=names,address=' '.join(v for v in (number,street) if v),
              lat=pt.y,lon=pt.x,source='OpenStreetMap',licenses=[['OpenStreetMap contributors','ODbL-1.0']],
              sourceUrl='https://www.openstreetmap.org/'+typ+'/'+str(ident))
            if names and g.geom_type in ('Polygon','MultiPolygon') and (t.get('shop')=='mall' or t.get('landuse')=='retail'):
                yield p,'venues',dict(base,level='mall',venueEvidence='osm-retail-area')
            if names and (t.get('amenity') in ('restaurant','cafe','fast_food') or t.get('shop') not in (None,'no','vacant','mall','closed','disused')) and re.fullmatch(r'\d+(?:[/-]\d+)*',number) and street:
                yield p,'o%02d'%(int(re.match(r'\d+',number)[0])%32),dict(base,level='place',poiEvidence='osm-named-business-address')
            if g.geom_type in ('Polygon','MultiPolygon') and t.get('building') not in (None,'no','ruins','construction','demolished') and re.fullmatch(r'\d+(?:[/-]\d+)*',number) and street:
                yield p,'a%02d'%(int(re.match(r'\d+',number)[0])%32),dict(base,level='building',houseNumber=number,streetName=street,premiseEvidence='osm-exact-building-address')
def build(args):
    root=pathlib.Path(args.out);root.mkdir(parents=True,exist_ok=True)
    groups=collections.defaultdict(list)
    for p,k,r in overture(args.places):groups[p,k].append(r)
    if args.osm:
        for p,k,r in osm_venues(args.osm):groups[p,k].append(r)
    count=size=maximum=venues=premises=pois=0
    for (p,k),rows in sorted(groups.items()):
        rows=sorted({(r['id'],r.get('address','')):r for r in rows}.values(),key=lambda r:(r['id'],r.get('address','')))
        path=root/'TH'/p/(k+'.json');path.parent.mkdir(parents=True,exist_ok=True)
        data=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()
        if len(data)>2*1024*1024:raise ValueError('shard exceeds conservative runtime size limit: '+str(path))
        path.write_bytes(data);count+=1;size+=len(data);maximum=max(maximum,len(data))
        if k=='venues':venues+=len(rows)
        if k.startswith('a'):premises+=len(rows)
        if k.startswith('o'):pois+=len(rows)
    manifest={'layout':'civic-v1','region':'TH Bangkok bounding area','bbox':BBOX,'files':count,'bytes':size,'max_file_bytes':maximum,'venue_records':venues,'premise_records':premises,'osm_poi_records':pois,'sources':{'Overture Places':'https://docs.overturemaps.org/attribution/','OpenStreetMap contributors':'https://www.openstreetmap.org/copyright'}}
    assert count>0 and count+2<=20000
    (root/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf8')
    (root/'ATTRIBUTION.txt').write_text('Overture Maps Places data: https://docs.overturemaps.org/attribution/\nSeparate OpenStreetMap retail area records: © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright . Derived database files available under ODbL; no Google or private travel data included.\n',encoding='utf8')
    print('OPEN_INDEX_ASSETS',json.dumps(manifest,ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--places',required=True);p.add_argument('--osm');p.add_argument('--out',required=True);build(p.parse_args())
