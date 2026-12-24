"""
Іздеу индексін (search-index.js) жасайды.
Қолдану: python3 scripts/build_index.py <groowin-site папкасы>
GitHub Actions мұны күн сайын іске қосады (.github/workflows/index.yml).
"""
import html
import json
import os
import re
import sys
import urllib.parse

site = sys.argv[1] if len(sys.argv) > 1 else '../groowin-site'
labs = os.path.join(site, 'Physics-virtual')

BASE = 'https://groowin.github.io/groowin-site/'
LAB = BASE + 'Physics-virtual/PhysicsLab.html'


def keywords(path):
    """Зертхана бетінің сипаттамасынан іздеу сөздері: «7-сынып физикасы: <осы бөлігі>. …»"""
    with open(path, encoding='utf-8') as f:
        m = re.search(r'<meta name="description" content="([^"]*)"', f.read(20000))
    text = html.unescape(m[1]) if m else ''
    return text.split(':', 1)[1].split('. ')[0].strip(' .') if ':' in text else ''


# PhysicsLab: тақырыптар тізімі беттің өзінде (const SECTIONS), сілтеме #id арқылы бірден зертхананы ашады
with open(os.path.join(labs, 'PhysicsLab.html'), encoding='utf-8') as f:
    page = f.read()
sections = json.JSONDecoder().raw_decode(page.split('const SECTIONS=', 1)[1])[0]

items = []
for s, (section, _, topics) in enumerate(sections, 1):
    for t, (topic, grades, places, *extra) in enumerate(topics, 1):
        for k, (place, name) in enumerate(places or [], 1):
            own = extra[0].get('id') if extra and k == 1 else None
            words = keywords(os.path.join(labs, name))
            items.append({
                'title': topic if k == 1 else f'{topic}: {place}',
                'project': 'physics',
                'hint': f'{section}, {place}, {", ".join(grades)}-сынып',
                'keys': f'{name[:-5].split(" – ")[0]}, {words}'.strip(', '),
                'url': f'{LAB}#{own or f"t{s}-{t}-{k}"}',
            })
# Беттің құрылымы өзгерсе, бос индекс жарияланбасын: ескісі сақталады
if len(items) < 50:
    sys.exit(f'PhysicsLab тізімі күмәнді: {len(items)} зертхана')

# groowin-site түбіріндегі физика модельдері (3D және интерактив). Тек физикаға қатыстылары.
EXTRA = [
    ('Solar-system-3D', 'Күн жүйесі 3D', '3D модель, астрономия'),
    ('atom-model', 'Атом моделі: толық зертхана', 'Атом физикасы, интерактив'),
    ('Retherford-1911zh', 'Резерфорд тәжірибесі', 'Атом физикасы, 1911'),
    ('Fotoaffact', 'Фотоэффект', 'Кванттық физика, виртуалды зертхана'),
    ('Frank-hertz', 'Франк–Герц тәжірибесі', 'Кванттық физика, виртуалды зертхана'),
    ('Blackbody-radiation', 'Қара дене сәулеленуі: жұлдыздар түсі', 'Кванттық физика'),
    ('planck_9grade', 'Жылулық сәуле шығару (9-сынып)', 'Планк гипотезасы'),
    ('planck_module', 'Жылулық сәуле шығару: Планк гипотезасы', 'Кванттық физика'),
    ('Radioactive-decay', 'Радиоактивті ыдырау', 'Ядро физикасы, ойын-модель'),
    ('izotop-atom', 'Ядролық реакциялар: жасанды радиоактивтілік', 'Ядро физикасы'),
    ('бөгет-3д-модель', 'Бөгет пішіні және су соққысы: 3D толқын науасы', '3D модель, гидродинамика'),
    ('Моторлы толқын жасағыш', 'Моторлы толқын жасағыш', 'Толқындар, модель'),
    ('квест-7сынып', 'Ньютонның құлыптаулы бөлмесі (7-сынып квест)', 'Ойын, Ньютон заңдары'),
]
for f, title, hint in EXTRA:
    if os.path.exists(os.path.join(site, f + '.html')):
        items.append({'title': title, 'project': 'physics', 'hint': hint,
                      'url': BASE + urllib.parse.quote(f + '.html')})

head = '''/*
  Іздеу индексі: жобалардың ішіндегі нақты беттер.
  Жобаларды іздеу projects.js-тен өздігінен алынады; мұнда тек ішкі беттер.
  Жол: { title, project (projects.js id), hint (қосымша мәтін), keys (тек іздеу сөздері), url }
  Бұл файлды scripts/build_index.py жасайды, қолмен өзгертпе.
*/
window.GROOWIN_INDEX = [
'''
body = ''.join('  ' + json.dumps(i, ensure_ascii=False) + ',\n' for i in items)
with open('search-index.js', 'w', encoding='utf-8') as f:
    f.write(head + body + '];\n')
print(f'{len(items)} бет')
