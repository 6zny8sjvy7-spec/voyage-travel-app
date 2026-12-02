"""Build a private searchable index from Overture Places GeoParquet."""
import argparse
import json
import os
import re
import sqlite3
import unicodedata
from pathlib import Path

import duckdb

REGIONS = {
    'TH': [(13.58, 14.70, 100.36, 100.84)],
    'KR': [(37.37, 37.72, 126.72, 127.24)],
    'JP': [(35.42, 35.91, 139.37, 140.04), (34.52, 35.12, 135.32, 135.88), (34.92, 35.33, 136.65, 137.15)],
    'TW': [(24.88, 25.24, 121.27, 121.73), (24.05, 24.33, 120.47, 120.85), (22.51, 22.83, 120.19, 120.46)],
}
LICENSES = {'CDLA-Permissive-2.0', 'Apache-2.0', 'CC0-1.0', 'MIT'}

def key(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', value).lower() if unicodedata.category(c)[0] in 'LN')

def bilingual_titles(name):
    # Providers sometimes put equivalent native and Latin titles in one field.
    pieces = re.split(r'\s+[-–—]\s+', name)
    if len(pieces) != 2:
        return []
    latin = re.compile(r'^[\x20-\x7e]+$')
    thai = re.compile(r'[\u0e00-\u0e7f]')
    if latin.fullmatch(pieces[0]) and thai.search(pieces[1]) and not re.search('[A-Za-z]',pieces[1]):
        return pieces
    if latin.fullmatch(pieces[1]) and thai.search(pieces[0]) and not re.search('[A-Za-z]',pieces[0]):
        return pieces
    return []


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--release', default='2026-11-18.0')
    parser.add_argument('--parquet-glob', help='Read regional HTTPS-extracted Parquet from local disk')
    args = parser.parse_args()
    if not args.release.replace('-', '').replace('.', '').isdigit():
        parser.error('Invalid Overture release')
    scratch = args.output.with_name(args.output.name + '.building')
    if args.output.exists() or scratch.exists():
        parser.error('Choose a fresh output path for the index')
    country_cases = []
    for country, regions in REGIONS.items():
        extent = ' OR '.join(f'(bbox.ymin BETWEEN {a} AND {b} AND bbox.xmin BETWEEN {c} AND {d})' for a,b,c,d in regions)
        country_cases.append((country, extent))
    cases = ' '.join(f"WHEN {extent} THEN '{code}'" for code, extent in country_cases)
    bbox_filter = ' OR '.join(extent for _, extent in country_cases)
    con = duckdb.connect()
    con.execute("SET threads=2; SET memory_limit='475MB'; SET preserve_insertion_order=false;")
    if not args.parquet_glob:
        con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    parquet = args.parquet_glob or f"s3://overturemaps-us-west-2/release/{args.release}/theme=places/type=place/*.parquet"
    query = f"""SELECT id,names,addresses,bbox.ymin,bbox.xmin,basic_category,confidence,sources, CASE {cases} END
                FROM read_parquet(?) WHERE ({bbox_filter}) AND coalesce(operating_status,'open') NOT IN ('closed','permanently_closed') AND confidence >= 0.45"""
    db = sqlite3.connect(scratch)
    db.executescript("""CREATE TABLE places(id TEXT PRIMARY KEY,country TEXT,wire TEXT);
        CREATE TABLE aliases(country TEXT,key TEXT,id TEXT,PRIMARY KEY(country,key,id)) WITHOUT ROWID;
        CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT);
        CREATE TABLE place_spatial(id TEXT PRIMARY KEY,lat REAL,lon REAL);
        CREATE INDEX place_spatial_lat_lon ON place_spatial(lat,lon);""")
    db.execute("INSERT INTO meta VALUES('release',?)",(args.release,))
    cur = con.execute(query,[parquet])
    count = 0
    while batch := cur.fetchmany(4000):
        places, aliases = [], []
        for id,names,addresses,lat,lon,categories,confidence,sources,country in batch:
            if not names or not names.get('primary') or not sources or any(s.get('license') not in LICENSES for s in sources):
                continue
            if addresses and any(a.get('country') and a['country'].upper()!=country for a in addresses):
                continue
            primary = names['primary']
            common = list((names.get('common') or {}).values())
            rules = [rule.get('value') for rule in names.get('rules') or [] if rule.get('value')]
            variants = sorted({key(value) for value in [primary, *common, *rules, *bilingual_titles(primary)] if isinstance(value,str) and len(key(value))>=3})
            if not variants:
                continue
            item = dict(id=id, country=country, name=primary, address=(addresses or [{}])[0].get('freeform') or '',
                        region=(addresses or [{}])[0].get('locality') or '',lat=lat,lon=lon, names=list(dict.fromkeys([primary,*common,*rules,*bilingual_titles(primary)])),
                        category=categories or '',confidence=confidence,
                        sources=sorted({(s['dataset'],s['license']) for s in sources if s.get('dataset')}))
            if not item['sources']:
                continue
            places.append((id,country,json.dumps(item,ensure_ascii=False,separators=(',',':'))))
            aliases.extend((country,name,id) for name in variants)
        db.executemany('INSERT OR IGNORE INTO places VALUES(?,?,?)',places)
        db.executemany('INSERT OR IGNORE INTO aliases VALUES(?,?,?)',aliases)
        db.executemany('INSERT OR IGNORE INTO place_spatial VALUES(?,?,?)',[(id,json.loads(wire)['lat'],json.loads(wire)['lon']) for id,country,wire in places])
        db.commit()
        count+=len(places)
    db.close()
    os.replace(scratch,args.output)
    print(f'{count} licensed Overture places indexed',flush=True)

if __name__ == '__main__':
    main()
