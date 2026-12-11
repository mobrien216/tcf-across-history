import json,sys
d=json.load(open('data/sheet.json',encoding='utf-8'));g=json.load(open('data/geocodes.json'))
rows=d['Timeline entries'][1:]
CITY=(41.4822,-81.6697);COUNTY=(41.4339,-81.6758);NEO=(41.47,-81.60);DT=(41.4993,-81.6900)
area={
 '14 performing arts organizations across Greater Cleveland':COUNTY,
 'Academy of Medicine of Cleveland (1957 location not confirmed)':CITY,
 'City of Cleveland playgrounds, citywide':CITY,
 'Cleveland (Adoption Service Bureau; location not confirmed)':CITY,
 "Cleveland (Children's Bureau and Cleveland Humane Society programs)":CITY,
 'Cleveland (Welfare Federation program, citywide)':CITY,
 "Cleveland (multiple women's organizations)":CITY,
 'Cleveland Department of Public Health (citywide)':CITY,
 'Cleveland Girl Scout Council (1941 location not confirmed)':CITY,
 'Cleveland and Akron, OH (multiple venues)':(41.29,-81.56),
 'Cleveland and inner-ring suburbs (alliance operates citywide)':CITY,
 'Cleveland neighborhoods, citywide':CITY,
 'Cleveland public elementary schools, citywide':CITY,
 'Cleveland public schools, citywide':CITY,
 'Clinics across Greater Cleveland (countywide campaign)':COUNTY,
 'Cuyahoga County (ECDI microlending program)':COUNTY,
 'Cuyahoga County (countywide program)':COUNTY,
 'Cuyahoga County (countywide public arts funding)':COUNTY,
 'Cuyahoga County (countywide study)':COUNTY,
 'Downtown Cleveland, OH 44114/44115':DT,
 'Eight pilot neighborhoods in Cleveland, Parma and Shaker Heights':CITY,
 "Farmers' markets across Cuyahoga County":COUNTY,
 'Greater Cleveland Associated Foundation offices, downtown Cleveland (address not confirmed)':DT,
 'Host arts organizations across Greater Cleveland':COUNTY,
 'Lifelong learning centers across Greater Cleveland':COUNTY,
 'Northeast Ohio (region-wide)':NEO,'Northeast Ohio (regional collaborative)':NEO,
 'Online: CommunityFoundationAtlas.org':(g['Hanna Building, 1422 Euclid Ave, Suite 1300, Cleveland, OH 44115']['lat'],g['Hanna Building, 1422 Euclid Ave, Suite 1300, Cleveland, OH 44115']['lng']),
 'RTA Red Line corridor, Cleveland Hopkins Airport to downtown Cleveland':(41.4826,-81.7031),
 'Trust for Public Land Cleveland field office (address not confirmed)':CITY,
 'Vacant lots across Cleveland':CITY,
 # Added 12-11-2026: area-wide 2015+ entries, shown at a midpoint of the route
 'Cleveland Foundation Centennial Lake Link Trail, Scranton Rd/Columbus Rd (south end) to Whiskey Island, Cleveland, OH 44113':(41.4910,-81.7060),
 'The Midline: Norfolk Southern rail corridor from Euclid Ave near E. 55th St southeast to Opportunity Corridor (MidTown, Fairfax and Central neighborhoods), Cleveland, OH':(41.4940,-81.6400),
 'Sheraton-Cleveland Hotel (now Renaissance Cleveland Hotel), 24 Public Square, Cleveland, OH 44113':(41.4991,-81.6947),
}
THEME={'Community & Economic Development':'neigh','Public Safety & Disaster Management':'neigh','Sports & Recreation':'neigh',
 'Arts & Culture':'region','Environment':'region','Science':'region','Agriculture, Fishing & Forestry':'region','International Relations':'region','Public Affairs':'region','Information & Communications':'region',
 'Education':'pros','Social Sciences':'pros','International Human Rights':'pros',
 'Health':'well','Human Services':'well','Religion':'well','Philanthropy':'org'}
out=[];miss=[]
fix=lambda s:(s or '').replace('�','—').strip()
for r in rows:
  r=r+[None]*(15-len(r))
  a=r[7]
  if a in area: lat,lng=area[a];approx=True
  elif a in g and g[a]['lat']: lat,lng=g[a]['lat'],g[a]['lng'];approx=False
  else: miss.append(a);continue
  basis=r[8] or ''
  if basis.startswith('Area only') or basis.startswith('Multiple'): approx=True
  out.append({'n':int(r[0]),'y':int(r[1]),'d':fix(r[2]),'t':fix(r[3]),'b':fix(r[4]),'f':r[5],'f2':r[6],'th':THEME[r[5]],
   'a':fix(a),'ab':basis,'ap':approx,'sec':r[10],'cat':r[11],'ot':fix(r[12]),'u':r[13],'ro':r[14] or '','lat':round(lat,6),'lng':round(lng,6)})
print(len(out),'built; missing',miss)
open(sys.argv[1],'w',encoding='utf-8').write('/* Generated from data/TCF Centennial Timeline Entries.xlsx ('+str(len(out))+' entries). Coordinates: OpenStreetMap Nominatim for street addresses;\n   area-wide entries ("citywide", "countywide", "location not confirmed") use a representative point and carry ap:true. */\nwindow.ENTRIES = '+json.dumps(out,ensure_ascii=False,separators=(',',':')).replace('},{','},\n{')+';\n')
import collections;print(collections.Counter(e['th'] for e in out))

# Images: each timeline entry's photos from the centennial site (see data/eventimages.json), copied into assets/img.
import re as _re
imgs=json.load(open('data/eventimages.json'));sizes=json.load(open('data/imagesizes.json'))
for e in out:
  m=_re.search(r'eid=(\d+)',e['u'] or '')
  e['im']=[[f,*sizes[f]] for f in imgs.get(m.group(1),[])] if m else []
print(sum(1 for e in out if e['im']),'entries with images')
open(sys.argv[1],'w',encoding='utf-8').write('/* Generated from data/TCF Centennial Timeline Entries.xlsx ('+str(len(out))+' entries). Coordinates: OpenStreetMap Nominatim for street addresses;\n   area-wide entries ("citywide", "countywide", "location not confirmed") use a representative point and carry ap:true.\n   im: [file in assets/img, width, height] from the centennial timeline site. */\nwindow.ENTRIES = '+json.dumps(out,ensure_ascii=False,separators=(',',':')).replace('},{','},\n{')+';\n')
