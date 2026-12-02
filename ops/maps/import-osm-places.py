"""Extract named open OSM place nodes from reviewed Geofabrik regional PBFs."""
import argparse
import json
import math
import re
from urllib.parse import urlsplit
from pathlib import Path
import osmium

KINDS = {"amenity","shop","tourism","leisure","office","historic","craft","healthcare","building","public_transport","railway"}
TAG_NAMES = {"name","official_name","alt_name","short_name"}
LANGUAGES = ("en","th","ko","ja","zh","zh-Hant","zh-TW")

def contact_alias(tags):
    if tags.get('amenity') not in ('restaurant','cafe','fast_food'):
        return None
    try:
        match = urlsplit(tags.get('contact:facebook') or tags.get('facebook') or '')
    except ValueError:
        return None
    if match.scheme != 'https' or match.netloc not in ('facebook.com','www.facebook.com'):
        return None
    handle = match.path.strip('/')
    return handle if re.fullmatch(r'[A-Za-z][A-Za-z0-9.]{5,80}',handle) else None


class Places(osmium.SimpleHandler):
    def __init__(self, country, out, contact_only=False, streets_only=False):
        super().__init__()
        self.country = country
        self.out = out
        self.count = 0
        self.contact_only = contact_only
        self.streets_only = streets_only
        self.street_keys = set()

    def write(self, item, lon, lat, kind):
        tags = item.tags
        name = tags.get("name")
        addressed_building = kind=="way" and bool(tags.get("building") and tags.get("addr:housenumber")
                                                  and tags.get("addr:postcode") and tags.get("addr:street"))
        if not name and addressed_building:
            name = tags.get("addr:housenumber")+" "+tags.get("addr:street")
        if self.streets_only:
            return
        if not name or not any(key in tags for key in KINDS) or not all(map(math.isfinite, (lon, lat))):
            return
        aliases = {name}
        for key in TAG_NAMES:
            value = tags.get(key)
            if value:
                aliases.update(value.split(";"))
        for language in LANGUAGES:
            value = tags.get("name:"+language)
            if value:
                aliases.add(value)
        handle = contact_alias(tags) if self.country=='TH' else None
        if self.contact_only and not handle:
            return
        civic = " ".join(filter(None, [tags.get("addr:housenumber"), tags.get("addr:street")]))
        record = {
            "id": f"{kind}/{item.id}", "country": self.country, "name": name,
            "names": sorted(aliases), "lat": lat, "lon": lon,
            "address": civic, "region": tags.get("addr:city", "") or tags.get("addr:district", ""),
            "postal": tags.get("addr:postcode", ""), "street": tags.get("addr:street", ""),
            "house": tags.get("addr:housenumber", ""),
            "level": ("mall" if tags.get("shop")=="mall" else "landmark" if tags.get("tourism") in
                      ("attraction","museum","zoo","viewpoint","theme_park") else "building" if addressed_building and not (tags.get("shop") or tags.get("amenity")) else "place"),
            "source": "OpenStreetMap", "licenses": [["OpenStreetMap contributors", "ODbL-1.0"]],
            "sourceUrl": f"https://www.openstreetmap.org/{kind}/{item.id}",
            "geometryKind": "node" if kind == "node" else "representative-point",
        }
        if handle:
            record['contactAlias'] = handle
        if self.count:
            self.out.write(",\n")
        self.out.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")))
        self.count += 1

    def node(self, n):
        if n.location.valid():
            self.write(n, n.location.lon, n.location.lat, "node")

    def way(self, w):
        if self.streets_only:
            tags=w.tags
            if tags.get("highway") and tags.get("name") and tags.get("name:en"):
                names = tuple(sorted({tags.get("name"), tags.get("name:en")}))
                if names not in self.street_keys:
                    self.street_keys.add(names)
                    if self.count:
                        self.out.write(",\n")
                    self.out.write(json.dumps({"country":self.country,"names":names,"sourceId":f"way/{w.id}"},ensure_ascii=False))
                    self.count += 1
            return
        if not (w.tags.get("name") or w.tags.get("building") and w.tags.get("addr:housenumber")) or not w.is_closed() or len(w.nodes)<4:
            return
        if not any(key in w.tags for key in KINDS) or not all(n.location.valid() for n in w.nodes):
            return
        from shapely.geometry import Polygon
        polygon = Polygon([(n.location.lon,n.location.lat) for n in w.nodes])
        if not polygon.is_valid or polygon.is_empty:
            return
        point = polygon.representative_point()
        self.write(w,point.x,point.y,"way")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("country",choices=["TH","KR","JP","TW"])
    parser.add_argument("pbf",type=Path)
    parser.add_argument("out",type=Path)
    parser.add_argument("--areas",action="store_true")
    parser.add_argument('--contact-only',action='store_true',help='Extract dining places with a tagged public business handle only')
    parser.add_argument('--streets-only',action='store_true',help='Extract bilingual road aliases with source identifiers')
    args=parser.parse_args()
    if args.streets_only and args.areas:
        parser.error('--streets-only does not need node locations')
    with args.out.open("w") as f:
        f.write("[\n")
        handler=Places(args.country,f,args.contact_only,args.streets_only)
        handler.apply_file(args.pbf,locations=args.areas)
        f.write("\n]\n")
    print(handler.count,args.country)

if __name__=="__main__":
    main()
