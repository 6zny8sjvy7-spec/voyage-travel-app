#!/usr/bin/env python3
# OTP GTFS route reference, not a timetable prediction.
import csv,io,json,math,sys,zipfile,hashlib,datetime,collections
from pathlib import Path
src,out=map(Path,sys.argv[1:3]); z=zipfile.ZipFile(src)
def rows(n):
    if n in z.namelist():
        with z.open(n) as f:
            yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
def clean(s): return (s or "").strip()[:300]
def metro(a,b): return 13.35<=a<=14.15 and 99.95<=b<=101.05
ag={r.get("agency_id",""):clean(r.get("agency_name")) for r in rows("agency.txt")}
national="--national" in sys.argv
def mode(r):
    t=r.get("route_type","")
    if not t.isdigit(): return ""
    t=int(t)
    if t==3 or 700<=t<=716: return "BUS"
    if national and (t in (0,1,2,12) or 100<=t<=117 or 400<=t<=405 or 900<=t<=906): return "RAIL"
    if national and (t==4 or 1000<=t<=1021 or 1200<=t<=1207): return "FERRY"
    return ""
rt={r["route_id"]:r for r in rows("routes.txt") if mode(r)}
ss={}
for r in rows("stops.txt"):
    try: a,b=float(r["stop_lat"]),float(r["stop_lon"])
    except (ValueError,KeyError): continue
    n=clean(r.get("stop_name"))
    if n and math.isfinite(a) and math.isfinite(b) and 5<a<22 and 97<b<106: ss[r["stop_id"]]=[n,round(a,6),round(b,6),"","",""]
for r in rows("translations.txt"):
    if r.get("table_name")!="stops" or r.get("field_name")!="stop_name" or r.get("record_id") not in ss: continue
    lang=r.get("language","").lower()[:2]; val=clean(r.get("translation"))
    if lang in ("zh","en","th") and val: ss[r["record_id"]][{"zh":3,"en":4,"th":5}[lang]]=val
tr={r["trip_id"]:r for r in rows("trips.txt") if r.get("route_id") in rt}
ts=collections.defaultdict(list); bad=set()
for r in rows("stop_times.txt"):
    t=r.get("trip_id"); s=r.get("stop_id")
    if t not in tr: continue
    try: seq=int(r["stop_sequence"])
    except (ValueError,KeyError): bad.add(t); continue
    if s not in ss: bad.add(t); continue
    ts[t].append((seq,s,int(r.get("pickup_type","0") in ("","0")),int(r.get("drop_off_type","0") in ("","0"))))
patterns={}; used=set()
for t,v in ts.items():
    if t in bad or len(v)<2: continue
    v.sort()
    if len({x[0] for x in v})!=len(v) or (not national and sum(metro(*ss[x[1]][1:3]) for x in v)<2): continue
    r=rt[tr[t]["route_id"]]; line=clean(r.get("route_short_name")) or clean(r.get("route_long_name"))
    if not line: continue
    head=clean(tr[t].get("trip_headsign")); k=(tr[t]["route_id"],head,tuple(x[1:] for x in v))
    if k in patterns: continue
    patterns[k]=[line,head,ag.get(r.get("agency_id",""),""),[list(x[1:]) for x in v],mode(r)]
    used.update(x[1] for x in v)
if len(patterns)<30 or len(used)<300: raise SystemExit(f"Insufficient bus data: {len(patterns)} patterns, {len(used)} stops")
ids=sorted(used); ix={s:i for i,s in enumerate(ids)}
pats=[[p[0],p[1],p[2],[[ix[s],a,b] for s,a,b in p[3]],p[4]] if national else [p[0],p[1],p[2],[[ix[s],a,b] for s,a,b in p[3]]] for p in patterns.values()]
dates=[r.get("end_date","") for r in rows("calendar.txt")]+[r.get("date","") for r in rows("calendar_dates.txt")]
valid=next((r.get("feed_end_date") for r in rows("feed_info.txt") if r.get("feed_end_date")),None) or max(dates,default="")
d={"version":1,"scope":"TH national bus/rail/ferry" if national else "Bangkok-connected bus","source":"https://namtang-api.otp.go.th/opendata","download":"https://namtang-api.otp.go.th/download/namtang-gtfs.zip","generated":datetime.datetime.now(datetime.timezone.utc).isoformat(),"feedSha256":hashlib.sha256(src.read_bytes()).hexdigest(),"validThrough":valid,"routeCount":len({k[0] for k in patterns}),"stops":[ss[s] for s in ids],"patterns":pats}
out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
if out.stat().st_size>15_000_000: raise SystemExit("Dataset too large; do not publish")
print(json.dumps({"modes":dict(collections.Counter(p[4] for p in patterns.values())),"routes":d["routeCount"],"patterns":len(pats),"stops":len(ids),"validThrough":valid,"bytes":out.stat().st_size,"operators":sorted({p[2] for p in pats})},ensure_ascii=False))
