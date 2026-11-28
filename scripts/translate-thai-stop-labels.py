#!/usr/bin/env python3
"""Generate offline Chinese reference labels from English OTP names.
Never translate user content or overwrite official source names.
"""
import json,sys,re,datetime
from pathlib import Path
from transformers import MarianTokenizer
from huggingface_hub import snapshot_download
import ctranslate2
from opencc import OpenCC
p=Path(sys.argv[1]);out=Path(sys.argv[2]);data=json.loads(p.read_text())
model="Helsinki-NLP/opus-mt-en-zh"
repo=snapshot_download(model,allow_patterns=["config.json","generation_config.json","pytorch_model.bin","model.safetensors","*.spm","*.json","*.txt"])
tok=MarianTokenizer.from_pretrained(repo,local_files_only=True)
converter=ctranslate2.converters.TransformersConverter(repo)
converter.convert("/tmp/voyage-marian-ct2",quantization="int8",force=True)
tr=ctranslate2.Translator("/tmp/voyage-marian-ct2",device="cpu",inter_threads=2,intra_threads=2)
cc=OpenCC("s2twp")
def english(name,en=""):
    if en and re.search(r"[A-Za-z]",en) and not re.search(r"[\u0e00-\u0e7f]",en):return en.strip()
    return next((x.strip() for x in name.split(";") if re.search(r"[A-Za-z]",x) and not re.search(r"[\u0e00-\u0e7f]",x)),"")
keys=set()
for s in data["stops"]:
    key=english(s[0],s[4])
    if key:keys.add(key)
for p in data["patterns"]:
    key=english(p[1])
    if key:keys.add(key)
keys=sorted(keys)
mapping={}
for i in range(0,len(keys),128):
    batch=keys[i:i+128]
    inputs=[tok.convert_ids_to_tokens(tok.encode(x,truncation=True,max_length=100)) for x in batch]
    results=tr.translate_batch(inputs,beam_size=1,max_batch_size=128,max_decoding_length=80)
    for k,r in zip(batch,results):
        text=cc.convert(tok.decode(tok.convert_tokens_to_ids(r.hypotheses[0]),skip_special_tokens=True)).strip()
        if re.search(r"[\u3400-\u9fff]",text) and len(text)<180 and not re.search(r"[\u0e00-\u0e7f]",text):
            mapping[k]=text
    if i%1024==0: print("translation progress",i,len(keys),len(mapping),flush=True)
if len(mapping)<len(keys)*.70:raise SystemExit("Insufficient translated labels; do not publish")
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps({"model":model,"license":"Apache-2.0","generated":datetime.datetime.now(datetime.timezone.utc).isoformat(),"source":"OTP GTFS English station names; machine translated reference, not official Chinese signage","names":mapping},ensure_ascii=False,separators=(",",":")),encoding="utf-8")
print(json.dumps({"sourceNames":len(keys),"translations":len(mapping),"examples":list(mapping.items())[:8]},ensure_ascii=False))
