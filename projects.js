/*
  Groowin экожүйесінің жобалары.

  Жаңа жоба қосу — бір жол:
    { id: 'kod', title: 'Атауы', desc: 'Бір сөйлеммен не істейді', url: 'https://…', icon: 'atom', stage: 'beta' },

  stage:
    'main' — негізгі тізім
    'beta' — Beta бөлімі (жаңа жобалар осында басталады, дайын болғанда 'main'-ге ауыстыр)

  url жоқ болса (null), карточка «Жақында» деп көрсетіледі.
  android: { package: 'kz…', apk: 'https://…apk' } — жобаның бөлек Android қосымшасы болса.
        Groowin қосымшасында карточка сол қосымшаны ашады, орнатылмаса жүктеуді ұсынады.
  icon: 'board' | 'atom' | 'jar' | 'baton' | 'speech' — немесе кез келген басқа сөз:
        онда атаудың бірінші әрпімен қолмен салынған белгі шығады.
*/
window.GROOWIN_PROJECTS = [
  { id: 'platform', title: 'Groowin платформасы', desc: 'Мұғалімге: ЖИ көмекші, ҚМЖ, викторина және QR-қатысу', url: 'https://groowin.github.io/groowin-site/platform/', icon: 'board', stage: 'main' },
  { id: 'physics', title: 'Physics-virtual', desc: 'Физиканы виртуалды тәжірибелер арқылы үйрен', url: 'https://groowin.github.io/groowin-site/', icon: 'atom', stage: 'main' },
  { id: 'unem', title: 'Үнем', desc: 'Ақшаң қайда кететінін бақылап, үнемдеуге көмектеседі', url: 'https://groowin.github.io/aqsha-qayda/', icon: 'jar', stage: 'main', android: { package: 'kz.unem.app', apk: 'https://github.com/Groowin/unem-android/releases/download/latest/Unem.apk' } },
  { id: 'maestro', title: 'Маэстро', desc: 'Тапсырмаларыңды үйлестіретін жеке агент', url: null, icon: 'baton', stage: 'beta' },
  { id: 'english', title: 'Ағылшын тілі', desc: 'Күн сайын аз-аздан ағылшынша сөйлеуге үйрен', url: null, icon: 'speech', stage: 'beta' },
];
