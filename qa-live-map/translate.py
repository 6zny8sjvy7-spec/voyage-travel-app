import sys, json, re
from argostranslate import package, translate
if sys.argv[1] == '--install':
    package.update_package_index()
    available=package.get_available_packages()
    for a,b in [('zh','en'),('en','th')]:
        p=next(p for p in available if p.from_code==a and p.to_code==b and p.package_version=='1.9')
        package.install_from_path(p.download())
    print('Installed genuine Argos zh-en and en-th model packages')
else:
    names=json.loads(sys.argv[1])
    terms=[]
    for name in names:
        if re.search(r'[\u0e00-\u0e7f]',name): terms.append(name); continue
        if re.search(r'[\u3400-\u9fff]',name):
            name=translate.translate(name,'zh','en')
        terms.append(translate.translate(name,'en','th'))
    print(json.dumps(terms,ensure_ascii=False))
