"""Read-only independent D1 audit. Never output identifiers, payloads or secrets.
Run privately with a D1 Read API token, separate recovery key, and trusted
manifest JSON: [{trip_id, version, source_hash, remote_digest?}, ...].
Manifest must be exported privately before an outage; no Supabase connection.
Dependency: cryptography==46.0.4. Python 3.11+.
"""
import base64, decimal, getpass, hashlib, json, os, re, sys, urllib.request
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

KEY_ID = 'recovery-v1'
UUID = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\Z')
HEX = re.compile(r'[0-9a-f]{64}\Z')

def require(ok):
    if not ok:
        raise ValueError('AUDIT_REJECTED')

def sha(s):
    return hashlib.sha256(s.encode()).hexdigest()

def compact(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':'))

def parse(s):
    def unique(pairs):
        d = dict(pairs)
        require(len(d) == len(pairs))
        return d
    return json.loads(s, parse_float=decimal.Decimal, object_pairs_hook=unique,
                      parse_constant=lambda _: require(False))

def pgtext(v):
    # PostgreSQL jsonb text ordering: UTF-8 key byte length, then byte order.
    if isinstance(v, dict):
        return '{' + ', '.join(compact(k)+': '+pgtext(v[k]) for k in sorted(v, key=lambda k:(len(k.encode()), k.encode()))) + '}'
    if isinstance(v, list):
        return '[' + ', '.join(map(pgtext, v)) + ']'
    if isinstance(v, decimal.Decimal):
        require(v.is_finite())
        return format(abs(v) if v.is_zero() else v, 'f')
    return compact(v)

def identity(x):
    i,v=x['trip_id'],x['version']
    require(isinstance(i,str) and UUID.fullmatch(i) and type(v) is int and 0<v<=999999999999999)
    return i,v

def audit(rows, manifest, secret):
    require(isinstance(secret,str) and re.fullmatch(r'[!-~]{64,128}',secret))
    require(isinstance(manifest,list) and len(manifest)>0)
    expected={}
    for m in manifest:
        k=identity(m); require(k not in expected and HEX.fullmatch(m['source_hash']))
        if 'remote_digest' in m: require(HEX.fullmatch(m['remote_digest']))
        expected[k]=m
    key=AESGCM(hashlib.sha256(('VOYAGE independent recovery key v1\0'+secret).encode()).digest())
    seen=set(); recovered={}; synthetic=0
    for r in rows:
        k=identity(r); require(k not in seen); seen.add(k)
        e=parse(r['ciphertext']); require(set(e)=={'alg','ciphertext','iv','key_id'} and e['alg']=='AES-256-GCM')
        require(sha(r['ciphertext'])==r['digest'] and compact({n:e[n] for n in ('alg','ciphertext','iv','key_id')})==r['ciphertext'])
        # Existing commissioning records have a distinct authenticated key ID.
        require(e['key_id'] in (KEY_ID,'recovery-selftest-v1'))
        iv=base64.b64decode(e['iv'],validate=True); require(len(iv)==12)
        aad=compact(['voyage-backup-v1',*k,e['key_id']]).encode()
        plain=parse(key.decrypt(iv,base64.b64decode(e['ciphertext'],validate=True),aad).decode())
        require(plain['format']=='voyage-revision-v1' and plain['kind'] in ('full','delta'))
        raw=plain['row_json']; obj=parse(raw); require(identity(obj)==k)
        if e['key_id']!='recovery-v1':
            require(k not in expected); synthetic+=1; continue
        require(raw==pgtext(obj)) # Fail closed on unsupported JSONB representation.
        if k in expected:
            m=expected[k]; require(sha(raw)==m['source_hash'])
            if 'remote_digest' in m: require(r['digest']==m['remote_digest'])
        recovered[k]=(plain['kind'],obj)
    require(set(expected)<=set(recovered))
    states={}; full=delta=0
    for k,(kind,obj) in sorted(recovered.items()):
        if kind=='full':
            val=obj['payload']; require(isinstance(val,dict)); full+=1
        else:
            prior=(k[0],k[1]-1); require(obj['previous_version']==prior[1] and prior in states)
            d=obj['delta']; require(isinstance(d['removed'],list) and all(isinstance(x,str) for x in d['removed']) and isinstance(d['changes'],dict))
            val={x:y for x,y in states[prior].items() if x not in d['removed']}; val.update(d['changes'])
            require(hashlib.md5(pgtext(val).encode()).hexdigest()==obj['payload_hash']); delta+=1
        states[k]=val
    return {'manifest_verified':len(expected),'production_rows_verified':len(states),'extra_verified':len(states)-len(expected),'full':full,'delta':delta,'synthetic_authenticated':synthetic,'pass':True}

def d1_rows(account,db,token):
    require(re.fullmatch(r'[a-f0-9]{32}',account) and UUID.fullmatch(db))
    url=f'https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{db}/query'
    last=('',0)
    while True:
        body=compact({'sql':'SELECT trip_id,version,ciphertext,digest FROM voyage_backup WHERE (trip_id,version) > (?,?) ORDER BY trip_id,version LIMIT 25','params':list(last)}).encode()
        req=urllib.request.Request(url,data=body,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'},method='POST')
        # Never follow redirects with a credential.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*args,**kwargs): return None
        with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as res:
            reply=json.load(res)
        require(reply['success'] is True and len(reply['result'])==1 and reply['result'][0]['success'] is True)
        page=reply['result'][0]['results']; require(len(page)<=25)
        for row in page:
            k=identity(row); require(k>last); last=k; yield row
        if len(page)<25: break

def main():
    # No command-line credentials, no credential logging, no payload files.
    require(len(sys.argv)==2 and sys.stdin.isatty())
    with open(sys.argv[1],encoding='utf-8') as f: manifest=json.load(f)
    account=os.environ['VOYAGE_CF_ACCOUNT_ID']; db=os.environ['VOYAGE_D1_DATABASE_ID']
    token=getpass.getpass('Cloudflare D1 read-only API token: ')
    secret=getpass.getpass('Independent recovery key: ')
    print(compact(audit(d1_rows(account,db,token),manifest,secret)))

if __name__=='__main__':
    try: main()
    except Exception: print('{"pass":false,"error":"AUDIT_FAILED"}',file=sys.stderr); sys.exit(1)
