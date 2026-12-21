"""Convert the private partner roster to a local import. No patient data, no network."""
import hashlib
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
def text(node):
    return ''.join(x.text or '' for x in node.iter(W+'t')).strip()

def read(path):
    with ZipFile(path) as archive:
        body = ET.fromstring(archive.read('word/document.xml')).find(W+'body')
    ps, tables = [], []
    for el in body:
        if el.tag == W+'p' and text(el):
            ps.append(text(el))
        elif el.tag == W+'tbl':
            tables.append((ps[-1], [[text(c) for c in r.findall(W+'tc')] for r in el.findall(W+'tr')]))
    return ps, tables

def check(ok, msg):
    if not ok:
        raise ValueError(msg)

# Cross-campus appointments confirmed by the hospital titles and specialist profiles.
LINKS = {'沈玺':'眼科', '金佳斌':'胰腺外科', '赵维莅':'血液科', '胡晓霞':'血液科'}
SITES = [('ruijin','上海瑞金医院','上海'), ('yaoying','上海曜影医院','上海'),
         ('shca','复旦大学附属肿瘤医院','上海'), ('changzheng','上海长征医院','上海'),
         ('boao','瑞金海南医院','琼海')]

def convert(path):
    ps, tables = read(path)
    check(len(tables)==len(SITES), 'unexpected hospital count')
    sites, people, roles = [], {}, []
    bios, promoted = {}, set()
    for i, line in enumerate(ps):
        m = re.fullmatch('◆ (.+?)(（主推专家）)? 资料补充（供技术团队参考）',line)
        if not m:
            continue
        name = m[1]
        if m[2]:
            promoted.add(name)
        parts = ps[i+1:i+4]
        check([v.split('】')[0] for v in parts]==['【技术特色','【代表论文','【荣誉奖项'],line)
        bios[name] = dict(zip(['technique','publications','honours'],parts))
        if ps[i-4].startswith(name):
            bios[name]['profile'] = '\n'.join(ps[i-3:i])
    check(len(bios)==6 and len(promoted)==3,'review featured profiles before importing')
    for (code, alias, city), (heading,rows) in zip(SITES,tables):
        header=next(x for x in ps if re.match(r'^\d+\. ',x) and alias in x)
        name=header.split('. ',1)[1].split('（')[0]
        check(heading.startswith(name) and alias in heading and rows[0]==['科室','姓名','职称与职务','专业方向简介'],heading)
        sites.append(dict(id=code,name=name,city=city,alias=alias,description=ps[ps.index(header)+1]))
        if code=='shca' and not any(r[1].startswith('季冬梅') for r in rows):
            check('复旦大学附属肿瘤医院' in bios['季冬梅']['profile'],'missing affiliation')
            rows.append(['头颈及神经内分泌肿瘤内科','季冬梅','主任医师、教授、博士生导师','头颈部肿瘤及神经内分泌肿瘤的药物治疗与综合治疗'])
        for n,(department,label,title,focus) in enumerate(rows[1:],1):
            doctor=label.split('（')[0].strip()
            check(all((doctor,department,title,focus)), (code,n))
            primary,dept=code,department
            if code=='boao' and doctor in LINKS:
                check('瑞金医院' in title, title)
                primary,dept='ruijin',LINKS[doctor]
            key=hashlib.sha256('|'.join([primary,dept,doctor]).encode()).hexdigest()[:24]
            if primary!=code:
                check(key in people,'cross-site identity mismatch')
            check(key not in people or primary!=code, 'duplicate identity, review before import')
            people.setdefault(key,dict(id=key,name=doctor,priority=2 if doctor in promoted else int(doctor in bios),details=bios.get(doctor,{})))
            roles.append(dict(person=key,site=code,department=department,title=title,focus=focus,
                              origin='正文' if doctor=='季冬梅' else f'表{len(sites)}第{n}条'))
    check(set(bios)<={p['name'] for p in people.values()},'missing specialist')
    return dict(digest=hashlib.sha256(path.read_bytes()).hexdigest(),sites=sites,people=list(people.values()),roles=roles)

def add_site_names(data, directory):
    zh, en = (json.loads((directory / (lang + '.json')).read_text()) for lang in ['zh','en'])
    aliases = {name: en[k] for k, name in zh.items() if k in en and en[k].isascii()}
    for item in data['sites'] + data['people']:
        if not item.get('english') and item['name'] in aliases:
            item['english'] = aliases[item['name']]

if __name__=='__main__':
    data=convert(Path(sys.argv[1]))
    if len(sys.argv)>2: add_site_names(data, Path(sys.argv[2]))
    print(json.dumps(data,ensure_ascii=False,indent=2))
