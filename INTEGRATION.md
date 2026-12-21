# Groowin экожүйесіне өнім қосу

Өнім groowin.github.io доменінде тұруы керек (кіру localStorage арқылы бөлінеді).

## 1. Хабқа плитка (бір жол)
`projects.js` ішіне қос:
```js
{ id: 'ubt', title: 'ҰБТ', desc: 'Бір сөйлеммен не істейді', url: 'https://groowin.github.io/…/', icon: 'ubt', stage: 'beta' },
```

## 2. Кіру мен ортақ деректер (SDK)
Өнім бетіне:
```html
<script src="https://groowin.github.io/Groowin-hub/sdk.js"></script>
<script>
(async () => {
  const g = await Groowin.init('ubt');          // id: кіші әріп, сан, сызықша; хабтағы id-мен бірдей
  if (!g.user) return Groowin.signIn();         // хабқа жібереді, Google-мен кіргеннен кейін осы бетке қайтады
  if (!g.allowed) return alert('Рұқсат жоқ');   // hub_access тізімінде жоқ
  Groowin.store.set('best', 42);                // құрылғыда сақталады, бұлтқа өзі жіберіледі
  Groowin.store.get('best', 0);
  Groowin.progress.add(20);                     // экожүйенің ортақ XP-і мен streak-іне
  Groowin.progress.summary();                   // { total, today, streak }
})();
</script>
```
Оқиғалар: `groowin:progress` (XP қосылғанда), `groowin:app-synced` (басқа құрылғыдан дерек келгенде).

## Ережелер
- `Groowin.user` (аты, суреті) тек көрсету үшін. Рұқсатты тек сервер (`hub` функциясы) тексереді. Клиенттегі деректерге сүйеніп рұқсат берме.
- Бір аккаунтта өнім кілттері 120-дан аспайды, әрқайсысы 400 КБ-қа дейін. Үлкен дерек (сурет, файл) сақтама.
- `store` екі құрылғы арасында соңғы өзгергені жеңеді. Есептегіш (XP) үшін `progress.add` қолдан: ол құрылғылар бойынша ең үлкенін алады.
- Өнім id хабтың өз кілттерімен (`hub`) қайталанбасын.
