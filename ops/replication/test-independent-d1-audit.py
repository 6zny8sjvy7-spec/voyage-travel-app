"""Synthetic-only regression for independent-d1-audit.py. No network calls."""
import importlib.util, hashlib, base64, os, decimal
from pathlib import Path
s=importlib.util.spec_from_file_location('audit',Path(__file__).with_name('independent-d1-audit.py')); a=importlib.util.module_from_spec(s); s.loader.exec_module(a)
secret='x'*64; ident='00000000-0000-4000-8000-000000000001'; key=a.AESGCM(hashlib.sha256(('VOYAGE independent recovery key v1\0'+secret).encode()).digest())
def row(v, kind, data, kid=a.KEY_ID):
 obj={'trip_id':ident,'version':v,**data}; raw=a.pgtext(obj); iv=os.urandom(12); aad=a.compact(['voyage-backup-v1',ident,v,kid]).encode(); plain=a.compact({'format':'voyage-revision-v1','kind':kind,'row_json':raw}).encode(); e=a.compact({'alg':'AES-256-GCM','ciphertext':base64.b64encode(key.encrypt(iv,plain,aad)).decode(),'iv':base64.b64encode(iv).decode(),'key_id':kid}); return {'trip_id':ident,'version':v,'ciphertext':e,'digest':a.sha(e)}, {'trip_id':ident,'version':v,'source_hash':a.sha(raw),'remote_digest':a.sha(e)}
p={'a':decimal.Decimal('123.4500'),'字':True,'gone':'x','xx':[None,'\n']}; q={k:v for k,v in p.items() if k!='gone'}; q['a']=decimal.Decimal('0.0001'); r1,m1=row(1,'full',{'payload':p}); r2,m2=row(2,'delta',{'previous_version':1,'delta':{'removed':['gone'],'changes':{'a':q['a']}},'payload_hash':hashlib.md5(a.pgtext(q).encode()).hexdigest()}); rs=[r1,r2]; ms=[m1,m2]; assert a.audit(rs,ms,secret)['production_rows_verified']==2
cases=[([r1],ms,secret),([r2], [m2],secret),(rs+[r1],ms,secret),(rs,ms,'y'*64),(rs,[{**m1,'source_hash':'0'*64},m2],secret),(rs,[{**m1,'remote_digest':'0'*64},m2],secret),([r1,{**r2,'digest':'0'*64}],ms,secret),([r1,{**r2,'version':3}],ms,secret),([r1,row(2,'delta',{'previous_version':1,'delta':{'removed':[],'changes':{}},'payload_hash':'0'*32})[0]],[m1],secret),(rs,[m1,m1],secret), (rs,[],secret)]
for i,(r,m,k) in enumerate(cases):
 try:a.audit(r,m,k)
 except Exception:continue
 raise AssertionError(i)
print('12/12 synthetic checks passed; actual D1 not accessed')
print(a.pgtext(q));print(hashlib.md5(a.pgtext(q).encode()).hexdigest())
