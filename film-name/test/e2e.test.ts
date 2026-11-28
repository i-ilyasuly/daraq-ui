// Толық тізбек: жасанды бейне (ffmpeg) → кадрлар → жалған Muse API → бот → жалған Instagram.
// Нақты Meta/Muse серверлеріне сұрау жіберілмейді.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { Analyzer } from "../src/analyze.js";
import { Bot } from "../src/bot.js";
import { createApp } from "../src/app.js";
import { InstagramClient } from "../src/instagram/client.js";
import { JobQueue } from "../src/queue.js";
import { MuseRecognizer } from "../src/recognizers/muse.js";
import { extractFrames } from "../src/pipeline/frames.js";

const dir = mkdtempSync(join(tmpdir(), "fn-test-"));
const video = join(dir, "clip.mp4");
let cdn: Server;
let cdnUrl = "";

beforeAll(async () => {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=duration=6:size=640x360:rate=24", "-pix_fmt", "yuv420p", video]);
  const bytes = readFileSync(video);
  cdn = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "video/mp4", "content-length": bytes.length });
    res.end(bytes);
  });
  await new Promise<void>((r) => cdn.listen(0, "127.0.0.1", () => r()));
  const addr = cdn.address();
  cdnUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}/reel.mp4`;
});
afterAll(() => {
  cdn?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("кадр қию (нақты ffmpeg)", () => {
  it("8 JPEG кадр шығарады", async () => {
    const frames = await extractFrames(video, dir, 8);
    expect(frames).toHaveLength(8);
    for (const f of frames) expect(Buffer.from(f.jpegBase64, "base64").subarray(0, 2).toString("hex")).toBe("ffd8");
    expect(frames[0]!.t).toBeCloseTo(0.3, 1);
  });
});

describe("толық тізбек", () => {
  it("рилс → фильм аты директке, кэш қайта талдатпайды", async () => {
    const museCalls: any[] = [];
    const igCalls: { url: string; body: any }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith("https://api.meta.ai/")) {
        museCalls.push({ url, auth: (init!.headers as any).Authorization, body: JSON.parse(String(init!.body)) });
        const answer = { is_film_content: true, films: [{ title: "Inception", title_ru: "Начало", year: 2010, kind: "movie", confidence: 0.92, evidence: "spinning top" }], note: null };
        return new Response(JSON.stringify({ model: "muse-spark-1.3", output: [{ type: "message", content: [{ type: "output_text", text: "```json\n" + JSON.stringify(answer) + "\n```" }] }], usage: { input_tokens: 9000, output_tokens: 80 } }), { status: 200 });
      }
      igCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response("{}", { status: 200 });
    };

    const cfg = loadConfig({ MODEL_API_KEY: "test-key", META_APP_SECRET: "sec", META_VERIFY_TOKEN: "vt", IG_ACCESS_TOKEN: "igt", IG_USER_ID: "BOT", FRAME_COUNT: "4" });
    const recognizer = new MuseRecognizer({ apiKey: "test-key", baseUrl: cfg.MUSE_BASE_URL, model: cfg.MUSE_MODEL, webSearch: true, inputMode: "frames", fetchImpl: fakeFetch });
    const ig = new InstagramClient({ accessToken: "igt", igUserId: "BOT", igBase: cfg.IG_API_BASE, fbBase: cfg.FB_API_BASE, fetchImpl: fakeFetch });
    const queue = new JobQueue(2);
    const app = createApp(cfg, new Bot(new Analyzer(cfg, recognizer), ig, () => {}), queue);

    // webhook тіркеу
    const ok = await app.request("/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42");
    expect(await ok.text()).toBe("42");
    expect((await app.request("/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42")).status).toBe(403);

    const send = (mid: string, text?: string) => {
      const raw = JSON.stringify({
        object: "instagram",
        entry: [{ id: "BOT", messaging: [{ sender: { id: "U1" }, recipient: { id: "BOT" }, message: { mid, text, attachments: [{ type: "ig_reel", payload: { url: cdnUrl, title: "Бұл қай фильм?", reel_video_id: "R1" } }] } }] }],
      });
      const sig = "sha256=" + createHmac("sha256", "sec").update(raw).digest("hex");
      return app.request("/webhook", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig } });
    };

    // қолтаңбасыз — тосылады
    expect((await app.request("/webhook", { method: "POST", body: "{}" })).status).toBe(401);

    const r1 = await send("m1");
    expect(r1.status).toBe(200);
    await queue.drain();
    await send("m1"); // Meta қайталауы — елеусіз
    await send("m2"); // басқа адам сол рилсті жіберді — кэштен
    await queue.drain();

    expect(museCalls).toHaveLength(1);
    expect(museCalls[0].auth).toBe("Bearer test-key");
    expect(museCalls[0].url).toBe("https://api.meta.ai/v1/responses");
    expect(museCalls[0].body.input[0].content.filter((c: any) => c.type === "input_image")).toHaveLength(4);

    const texts = igCalls.filter((c) => c.body?.message?.text).map((c) => c.body.message.text);
    expect(texts).toEqual(["🎬 Бұл — «Начало» (Inception), 2010", "🎬 Бұл — «Начало» (Inception), 2010"]);
    expect(igCalls.every((c) => c.url === "https://graph.instagram.com/v23.0/BOT/messages")).toBe(true);
  }, 30_000);

  it("Muse қатесінде пайдаланушыға кешірім айтады", async () => {
    const igTexts: string[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      if (String(input).startsWith("https://api.meta.ai/")) return new Response(JSON.stringify({ error: { message: "region not supported" } }), { status: 403 });
      const b = init?.body ? JSON.parse(String(init.body)) : null;
      if (b?.message?.text) igTexts.push(b.message.text);
      return new Response("{}");
    };
    const cfg = loadConfig({ FRAME_COUNT: "2" });
    const bot = new Bot(
      new Analyzer(cfg, new MuseRecognizer({ apiKey: "k", baseUrl: cfg.MUSE_BASE_URL, model: "m", webSearch: false, inputMode: "frames", fetchImpl: fakeFetch })),
      new InstagramClient({ accessToken: "t", igUserId: "BOT", igBase: cfg.IG_API_BASE, fbBase: cfg.FB_API_BASE, fetchImpl: fakeFetch }),
      () => {},
    );
    await bot.handle({ kind: "dm_media", senderId: "U9", messageId: "x", videoUrl: cdnUrl, text: "Что за фильм?" });
    expect(igTexts).toEqual(["😔 Не получилось открыть видео. Попробуйте отправить ещё раз."]);
  }, 30_000);
});
