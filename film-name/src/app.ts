// HTTP қабаты (Hono): webhook тіркеу (GET), оқиғалар (POST), денсаулық тексеру.
import { Hono } from "hono";
import type { Config } from "./config.js";
import type { Bot } from "./bot.js";
import type { JobQueue } from "./queue.js";
import { parseWebhook, verifySignature } from "./instagram/webhook.js";

export function createApp(cfg: Config, bot: Bot, queue: JobQueue) {
  const app = new Hono();

  app.get("/", (c) => c.text("Film Name? бот жұмыс істеп тұр 🎬"));
  app.get("/healthz", (c) => c.json({ ok: true, queue: queue.stats }));

  // Meta webhook-ты тіркегенде бір рет шақырады
  app.get("/webhook", (c) => {
    const mode = c.req.query("hub.mode");
    const token = c.req.query("hub.verify_token");
    const challenge = c.req.query("hub.challenge");
    if (mode === "subscribe" && cfg.META_VERIFY_TOKEN && token === cfg.META_VERIFY_TOKEN && challenge) {
      return c.text(challenge);
    }
    return c.text("forbidden", 403);
  });

  app.post("/webhook", async (c) => {
    const raw = await c.req.text();
    if (!cfg.META_APP_SECRET) return c.text("app secret not configured", 503);
    if (!verifySignature(raw, c.req.header("x-hub-signature-256"), cfg.META_APP_SECRET)) {
      return c.text("bad signature", 401);
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.text("bad json", 400);
    }
    const events = parseWebhook(body, cfg.IG_USER_ID);
    for (const ev of events) queue.push(() => bot.handle(ev));
    // Meta 20 секундта жауап күтеді — талдауды күтпей бірден 200
    return c.text("EVENT_RECEIVED");
  });

  return app;
}
