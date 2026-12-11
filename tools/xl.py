import zipfile,re,sys,json,xml.etree.ElementTree as ET
ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
z=zipfile.ZipFile(sys.argv[1])
ss=[]
if 'xl/sharedStrings.xml' in z.namelist():
  for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',ns):
    ss.append(''.join(t.text or '' for t in si.iter('{%s}t'%ns['m'])))
wb=ET.fromstring(z.read('xl/workbook.xml'))
rels=ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
rm={r.get('Id'):r.get('Target') for r in rels}
out={}
def col(c):
  n=0
  for ch in re.match('[A-Z]+',c).group(): n=n*26+ord(ch)-64
  return n-1
for s in wb.find('m:sheets',ns):
  t=rm[s.get('{%s}id'%ns['r'])].lstrip('/')
  if not t.startswith('xl/'): t='xl/'+t
  rows=[]
  for row in ET.fromstring(z.read(t)).iter('{%s}row'%ns['m']):
    r=[]
    for c in row.findall('m:c',ns):
      i=col(c.get('r'));
      while len(r)<i: r.append(None)
      v=c.find('m:v',ns); typ=c.get('t')
      if typ=='s': val=ss[int(v.text)]
      elif typ=='inlineStr': val=''.join(x.text or '' for x in c.iter('{%s}t'%ns['m']))
      else: val=v.text if v is not None else None
      r.append(val)
    rows.append(r)
  out[s.get('name')]=rows
json.dump(out,open(sys.argv[2],'w',encoding='utf-8'),ensure_ascii=False,indent=0)
for k,v in out.items(): print(k,len(v)); [print(x) for x in v[:3]]
