"""
Іздеу индексін (search-index.js) жасайды.
Қолдану: python3 scripts/build_index.py <groowin-site папкасы>
GitHub Actions мұны күн сайын іске қосады (.github/workflows/index.yml).
"""
import json
import os
import re
import sys
import urllib.parse

site = sys.argv[1] if len(sys.argv) > 1 else '../groowin-site'
labs = os.path.join(site, 'Physics-virtual')

CHAPTERS = {
    1: 'Кинематика', 2: 'Динамика', 3: 'Статика', 4: 'Сақталу заңдары',
    5: 'Сұйықтар мен газдар механикасы', 6: 'Молекулалық-кинетикалық теория',
    7: 'Жылу құбылыстары', 8: 'Термодинамика', 9: 'Агрегаттық күйлер',
    10: 'Электростатика', 11: 'Тұрақты ток', 12: 'Әртүрлі ортадағы электр тогы',
}


def order(name):
    m = re.match(r'(\d+)\.(\d+) ', name)
    return (0, int(m[1]), int(m[2]), name) if m else (1, 0, 0, name)


items = []
for name in sorted((f[:-5] for f in os.listdir(labs) if f.endswith('.html')), key=order):
    m = re.match(r'(\d+)\.(\d+) (.*)', name)
    if m:
        chapter = CHAPTERS.get(int(m[1]), f'{m[1]}-тарау')
        title, hint = m[3], f'{chapter}, {m[1]}.{m[2]}'
    else:
        title, hint = name, 'Қосымша зертхана'
    items.append({
        'title': title,
        'project': 'physics',
        'hint': hint,
        'url': 'https://groowin.github.io/groowin-site/Physics-virtual/' + urllib.parse.quote(name + '.html'),
    })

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
                      'url': 'https://groowin.github.io/groowin-site/' + urllib.parse.quote(f + '.html')})

head = '''/*
  Іздеу индексі: жобалардың ішіндегі нақты беттер.
  Жобаларды іздеу projects.js-тен өздігінен алынады; мұнда тек ішкі беттер.
  Жол: { title, project (projects.js id), hint (қосымша мәтін), url }
  Бұл файлды scripts/build_index.py жасайды, қолмен өзгертпе.
*/
window.GROOWIN_INDEX = [
'''
body = ''.join('  ' + json.dumps(i, ensure_ascii=False) + ',\n' for i in items)
with open('search-index.js', 'w', encoding='utf-8') as f:
    f.write(head + body + '];\n')
print(f'{len(items)} бет')
