# Film Name? 🎬 — Instagram бот

Пайдаланушы директке рилс жібереді, ал бот ондағы фильмнің атын жазып береді. Посттың астында ботты белгілесе (@mention), бот пікірге жауап ретінде фильм атын жазады.

Тану үшін **Muse Spark** (Meta Model API, `muse-spark-1.3`) қолданылады, интернеттен іздеу (web search) құралы қосулы.

## Қалай жұмыс істейді

```
Instagram ──webhook──▶ /webhook (Hono, Cloud Run)
                         │ қолтаңбаны тексереді → дереу 200 OK
                         ▼
                     кезек (JobQueue)
                         │
   бейнені жүктеу → ffmpeg: 8 кадр → Muse Spark (+web search) → TMDB тексеру
                         │
                     кэш (бір рилс бір рет талданады)
                         ▼
          директке жауап / пікірге жауап (Instagram Graph API)
```

| Файл | Не істейді |
|---|---|
| `src/server.ts` | Іске қосу нүктесі |
| `src/app.ts` | HTTP: `GET /webhook` (тіркеу), `POST /webhook` (оқиғалар), `/healthz` |
| `src/instagram/webhook.ts` | Meta қолтаңбасын тексеру, оқиғаларды тану (DM рилс, мәтін, @mention, пікір) |
| `src/instagram/client.ts` | Директке жауап, пікірге жауап, Mentions API |
| `src/bot.ts` | Қай оқиғаға не істейді, қайталанған webhook-тан қорғаныс |
| `src/analyze.ts` | Бейне → кадр → ЖИ → TMDB, кэш, бір мезеттегі қайталауларды біріктіру |
| `src/recognizers/muse.ts` | Muse Spark Responses API |
| `src/reply.ts` | Жауап мәтіні: қазақша/орысша, сенімсіз болса адал айтады |
| `src/cli.ts` | Прототип: Instagram-сыз тану дәлдігін тексеру |

## Тану дәлдігін тексеру (прототип)

```bash
npm install
export MODEL_API_KEY=...        # Muse Spark кілті (чатқа жазбаңыз!)
npm run identify -- videos/                 # бумадағы барлық бейне
npm run identify -- videos/reel1.mp4 --caption "пост жазуы"
```

Нәтиже `results/*.json` бумасына жазылады.

## Баптаулар (env)

`.env.example` файлын қараңыз. Ең маңыздылары:

- `MODEL_API_KEY` — Muse Spark кілті.
- `MUSE_INPUT_MODE` — `frames` (8 кадр, әдепкі) немесе `video` (бейненің өзі жіберіледі, дыбысы да талданады).
- `MUSE_WEB_SEARCH` — `on`/`off`.
- `META_APP_SECRET`, `META_VERIFY_TOKEN`, `IG_ACCESS_TOKEN`, `IG_USER_ID` — Instagram үшін.
- `TMDB_API_KEY` — міндетті емес.

## Тесттер

```bash
npm test          # 20 тест: webhook, қолтаңба, жауап мәтіні, ffmpeg, толық тізбек (жалған API)
npm run typecheck
```

## Cloud Run-ға шығару (кейін)

```bash
gcloud run deploy filmname-api --source . --region europe-west1 \
  --no-cpu-throttling --min-instances 1 --memory 1Gi --timeout 120 \
  --set-secrets MODEL_API_KEY=MODEL_API_KEY:latest,META_APP_SECRET=META_APP_SECRET:latest,IG_ACCESS_TOKEN=IG_ACCESS_TOKEN:latest \
  --set-env-vars META_VERIFY_TOKEN=...,IG_USER_ID=...
```

`--no-cpu-throttling` міндетті: талдау 200 OK қайтарылғаннан кейін фонда жүреді.

## Meta шектеулері

- Бөтен адамға бірінші болып директ жазуға болмайды. Бот тек өзіне жазған адамға 24 сағат ішінде жауап береді.
- Бөтен постта тек ашық пікір жазуға болады (Mentions API).
- Бөтен посттың бейнесін (`media_url`) Mentions API бере ме, әлі **тексерілмеді**. Бермесе, бот «маған директке жіберіңіз» деп жауап береді.
- Барлық адамға қызмет көрсету үшін Meta App Review және Business Verification керек.
