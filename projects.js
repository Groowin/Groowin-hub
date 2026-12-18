/*
  Groowin экожүйесінің жобалары.

  Жаңа жоба қосу — бір жол:
    { id: 'kod', title: 'Атауы', desc: 'Бір сөйлеммен не істейді', url: 'https://…', icon: 'atom', stage: 'beta' },

  stage:
    'main' — негізгі тізім
    'beta' — Beta бөлімі (жаңа жобалар осында басталады, дайын болғанда 'main'-ге ауыстыр)

  color: 'ochre' | 'blue' | 'green' | 'lilac' | 'coral' — иллюстрация түсі (міндетті емес).
  url жоқ болса (null), карточка «Жақында» деп көрсетіледі.
  android: { package: 'kz…', apk: 'https://…apk', release: 'Groowin/репо' } — жобаның бөлек Android қосымшасы болса.
        Groowin қосымшасында карточка сол қосымшаны ашады, орнатылмаса жүктеуді ұсынады.
        release: APK шығатын репо; жаңа нұсқа шықса, хаб «Жаңарту бар» деп көрсетеді.
  source: { repo: 'Groowin/репо', path: 'папка' } — жобаның коды қайда.
        Сол папкадағы соңғы өзгерістер «Жаңалықтар»-да шығады, карточкада «Жаңа» белгісі пайда болады.
  icon: 'board' | 'atom' | 'jar' | 'baton' | 'speech' — немесе кез келген басқа сөз:
        онда атаудың бірінші әрпімен қолмен салынған белгі шығады.
*/
window.GROOWIN_PROJECTS = [
  { id: 'platform', title: 'Groowin платформасы', desc: 'Мұғалімге: ЖИ көмекші, ҚМЖ, викторина және QR-қатысу', url: 'https://groowin.github.io/groowin-site/platform/', icon: 'board', stage: 'main', source: { repo: 'Groowin/groowin-site', path: 'platform' } },
  { id: 'physics', title: 'Physics-virtual', desc: 'Физиканы виртуалды тәжірибелер арқылы үйрен', url: 'https://groowin.github.io/groowin-site/', icon: 'atom', stage: 'main', source: { repo: 'Groowin/groowin-site', path: 'Physics-virtual' } },
  { id: 'unem', title: 'Үнем', desc: 'Ақшаң қайда кететінін бақылап, үнемдеуге көмектеседі', url: 'https://groowin.github.io/aqsha-qayda/', icon: 'jar', stage: 'main', source: { repo: 'Groowin/groowin.github.io', path: 'aqsha-qayda' }, android: { package: 'kz.unem.app', apk: 'https://github.com/Groowin/unem-android/releases/download/latest/Unem.apk', release: 'Groowin/unem-android' } },
  { id: 'maestro', title: 'Маэстро', desc: 'Бәрін білетін ЖИ-көмекші: табады, жоспарлайды, ашады', url: null, action: 'maestro', icon: 'baton', stage: 'beta' },
  { id: 'english', title: 'Ағылшын тілі', desc: 'Күн сайын аз-аздан ағылшынша сөйлеуге үйрен', url: null, icon: 'speech', stage: 'beta' },
];

/* Groowin хабының өз Android қосымшасы: жаңа нұсқасын тексеру үшін */
window.GROOWIN_HUB_APP = { package: 'kz.groowin.hub', apk: 'https://github.com/Groowin/Groowin-hub/releases/download/latest/Groowin.apk', release: 'Groowin/Groowin-hub' };
