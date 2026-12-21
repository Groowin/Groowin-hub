# Groowin Hub

Groowin экожүйесінің барлық жобалары бір қосымшада. Сайт ретінде ашылады және Android-қа PWA болып орнатылады.

## Жаңа жоба қосу

`projects.js` файлына бір жол қос:

```js
{ id: 'kod', title: 'Атауы', desc: 'Бір сөйлеммен не істейді', url: 'https://…', icon: 'atom', stage: 'beta' },
```

- `stage: 'beta'` — Beta бөлімінде тұрады. Дайын болғанда `'main'` деп өзгерт.
- `url: null` — карточка «Жақында» деп көрсетіледі.
- `icon` — `atom`, `jar`, `baton`, `speech` немесе кез келген сөз (онда атаудың бірінші әрпімен белгі салынады).
  Жаңа иллюстрацияны `illustrations.js` ішіне қосуға болады.

## Жариялау

GitHub Pages: Settings → Pages → Branch `main`, папка `/ (root)`.
`sw.js` ішіндегі файлдар өзгерсе, `VERSION` мәнін көтер.

## Құрылым

- `index.html`, `styles.css`, `app.js` — хабтың өзі
- `projects.js` — жобалар тізімі
- `illustrations.js` — қолмен салынған иконкалар
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA
- `search-index.js` — іздеуге арналған ішкі беттер (Physics-virtual зертханалары)
- `theme.js` — Ақ, Сүтті, Қара тақырыптары
- `fonts/` — Unbounded және Onest (қазақ әріптерімен)

## Android қосымшасы

`android/` — хабты ашатын WebView қабығы (`kz.groowin.hub`).
- groowin.github.io ішіндегі жобалар осы терезеде ашылады, «Артқа» батырмасы хабқа қайтарады.
- «Үнем» Android қосымшасы (`kz.unem.app`) орнатылса, «Үнем» карточкасы соны іске қосады.
- Басқа сайттар браузерде ашылады.

APK `main`-ге `android/` өзгергенде GitHub Actions арқылы жиналады:
Releases → `latest` → `Groowin.apk`.
Тұрақты қолтаңба үшін репо Secrets-ке `GROOWIN_KEYSTORE_B64` және `GROOWIN_KS_PASS` қос
(әйтпесе әр жиналым debug кілтімен қол қойылады да, жаңарту ескісінің үстіне орнатылмауы мүмкін).

## Функциялар

- **Іздеу** (`Ctrl K`, `/`): жобалар және `search-index.js`-тегі беттер. Индексті
  `scripts/build_index.py` жасайды, `.github/workflows/index.yml` күн сайын жаңартады.
- **Жалғастыру**: соңғы ашылған жобалар мен беттер (құрылғыда, кірсең аккаунтта).
- **Тез жолдар**: `?open=<id>`, `?go=<url>`, `#search`; PWA shortcuts және Android иконкасы.
- **Жаңалықтар және «Жаңа» белгісі** (`live.js`): `source` бойынша GitHub-тағы соңғы коммиттер.
  Коммит хабарламасы жаңалық мәтіні болады, сондықтан оны қазақша, түсінікті жаз.
- **Жаңартулар**: Groowin Android қосымшасы `android.release` репосындағы `build N`
  нөмірін телефондағы versionCode-пен салыстырады.
- **Аккаунт** (`account.js`): платформамен бір Supabase. Деректер `user_metadata.groowin_hub`-та.
  Google арқылы кіру үшін Supabase → Authentication → URL Configuration → Redirect URLs-ке
  `https://groowin.github.io/Groowin-hub/` қос.

## Маэстро (ЖИ-көмекші)

Хабтың ішіндегі агент: төменгі оң жақтағы дөңгелек батырма (басқанда толық экранға жайылады), Beta-дағы «Маэстро» карточкасы, `Ctrl+J`, `?open=maestro` немесе `#maestro` / `#plan`. Жоғарыда лимит дөңгелегі: қанша сұрау қалғаны пайызбен және жаңару уақыты (Алматы уақытымен түн ортасы).

- **Не біледі:** жобалар (`projects.js`), барлық ішкі беттер (`search-index.js`), соңғы өзгерістер, соңғы ашқандар, жоспар, бүгінгі күн. Мұның бәрін `maestro.js` әр сұраумен бірге жібереді.
- **Не істейді:** жобаны немесе зертхананы ашуға, сабақта көрсетуге батырма ұсынады; жоспарға тапсырма қосады, белгілейді; тақырыпты ауыстырады. Тек контексттегі мекенжайлар ашылады.
- **Жобаларым** (`plans.js`): қолданушының өз жобалары, әрқайсысының түсі мен иконкасы бар. Екі көрініс: карточкалар және карта (ортада «Мен», айналасында жобалар мен қадамдар). Маэстро жобаны қадамдарымен өзі құра алады. Деректер `groowin-myprojects` пен `groowin-plan`-да, аккаунт арқылы синхрондалады.
- **Сервер:** Supabase Edge Function `maestro` (UNEM жобасы), коды `supabase/functions/maestro/index.ts`. Кілттер Secrets-те, клиентте кілт жоқ. Күнделікті лимит бар (`MAESTRO_LIMIT_DEVICE`, әдепкі 80).
- **Жаңа модель қосу** (мысалы Newmatron 3 Ultra): Supabase → Edge Functions → Secrets-ке `MAESTRO_URL` (OpenAI-ға үйлесімді `/chat/completions`), `MAESTRO_KEY`, `MAESTRO_MODEL` сал. Ол тізбектің басына шығады, істемей қалса қалған модельдер жалғастырады.

## Edge функциялар (Supabase, UNEM жобасы)

- `supabase/functions/_shared/llm.ts`: ортақ ЖИ қабаты. Үлгілер тізбегі, екі кілт, суыту уақыты, лог (`llm ok / llm fail`).
- `supabase/functions/research`: терең зерттеу. `prompts.ts` (агенттер), `text.ts` (тазалау, сандарды дереккөзбен салыстыру), `index.ts` (тізбек).
- `supabase/functions/maestro`: чат.
- Тест: `deno test -A --node-modules-dir=none --no-lock supabase/tests`
- Жариялау: функцияның `index.ts` файлы бір жол ғана, GitHub-тағы нақты коммиттен импорттайды:
  `import "https://raw.githubusercontent.com/Groowin/Groowin-hub/<коммит>/supabase/functions/research/index.ts";`
  Кері қайтару үшін алдыңғы коммиттің нөмірін қоясың.

## «Күнделікті» бөлімі

`routines.js` (Маэстро ішіндегі қойынды) мен `Routines.kt` (телефон жағы). Түрлері: жаңалық, ауа райы, өз ісі.
Тізім `groowin-routines` кілтінде, көшірмесі телефонның SharedPreferences-інде тұрады.

- Жол (тек Маэстро сөйлесуінде): 2GIS-ке тек барар нүкте беріледі, басталуы — қолданушы тұрған жер. Кілт керек емес.
- Мекенжай: қосымшада Android Geocoder, сайтта OpenStreetMap Nominatim.
- Жаңалық: Google News RSS, телефонның өзі жүктейді.
- `Routines.kt` ішіндегі `route` түрін бет енді жібермейді: келесі APK өзгерісінде алып тастауға болады.
- Қай автобус қашан келетінін хабарландырудың ішінде көрсету үшін 2GIS Public Transport API кілті керек. Әзірге жоқ.
