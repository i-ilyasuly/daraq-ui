import { serve } from "@hono/node-server";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { Analyzer } from "./analyze.js";
import { Bot } from "./bot.js";
import { InstagramClient } from "./instagram/client.js";
import { JobQueue } from "./queue.js";
import { MuseRecognizer } from "./recognizers/muse.js";

const cfg = loadConfig();
const missing = ["MODEL_API_KEY", "META_APP_SECRET", "META_VERIFY_TOKEN", "IG_ACCESS_TOKEN", "IG_USER_ID"].filter(
  (k) => !cfg[k as keyof typeof cfg],
);
if (missing.length) console.warn(`[config] жоқ айнымалылар: ${missing.join(", ")} — бот толық жұмыс істемейді`);

const recognizer = new MuseRecognizer({
  apiKey: cfg.MODEL_API_KEY ?? "",
  baseUrl: cfg.MUSE_BASE_URL,
  model: cfg.MUSE_MODEL,
  webSearch: cfg.MUSE_WEB_SEARCH,
  inputMode: cfg.MUSE_INPUT_MODE,
});
const ig = new InstagramClient({
  accessToken: cfg.IG_ACCESS_TOKEN ?? "",
  igUserId: cfg.IG_USER_ID ?? "",
  igBase: cfg.IG_API_BASE,
  fbBase: cfg.FB_API_BASE,
});
const bot = new Bot(new Analyzer(cfg, recognizer), ig);
const app = createApp(cfg, bot, new JobQueue(3));

serve({ fetch: app.fetch, port: cfg.PORT }, (i) => console.log(`[server] :${i.port} тыңдап тұр`));
