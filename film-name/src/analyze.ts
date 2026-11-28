// Бейне → кадрлар → Muse Spark → TMDB → нәтиже. Бот пен CLI ортақ қолданады.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Config } from "./config.js";
import { downloadVideo, makeWorkdir } from "./pipeline/download.js";
import { extractFrames } from "./pipeline/frames.js";
import type { Recognizer } from "./recognizers/types.js";
import { verifyWithTmdb, type VerifiedFilm } from "./tmdb.js";
import { TtlCache } from "./cache.js";

export interface Analysis {
  films: VerifiedFilm[];
  isFilmContent: boolean;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  ms: number;
  cached: boolean;
}

export interface AnalyzeSource {
  videoUrl?: string;
  videoPath?: string;
  caption?: string;
  mediaKey?: string; // белгілі болса — жүктемей тұрып кэштен табамыз
}

export class Analyzer {
  private cache = new TtlCache<Analysis>();
  private inflight = new Map<string, Promise<Analysis>>();

  constructor(private cfg: Config, private recognizer: Recognizer) {}

  async analyze(src: AnalyzeSource): Promise<Analysis> {
    const early = src.mediaKey ? `k:${src.mediaKey}` : undefined;
    if (early) {
      const hit = this.cache.get(early);
      if (hit) return { ...hit, cached: true };
      // Бір рилсті бір мезетте 50 адам жіберсе — бір ғана талдау
      const running = this.inflight.get(early);
      if (running) return running.then((a) => ({ ...a, cached: true }));
    }
    const p = this.run(src, early);
    if (early) this.inflight.set(early, p);
    try {
      return await p;
    } finally {
      if (early) this.inflight.delete(early);
    }
  }

  private async run(src: AnalyzeSource, earlyKey?: string): Promise<Analysis> {
    const started = Date.now();
    const wd = await makeWorkdir();
    try {
      const video = src.videoPath ?? (src.videoUrl ? await downloadVideo(src.videoUrl, wd.dir, this.cfg.MAX_VIDEO_MB) : undefined);
      if (!video) throw new Error("Бейне жоқ");
      const bytes = await readFile(video);
      const hashKey = `h:${createHash("sha256").update(bytes).digest("hex")}`;
      const hit = this.cache.get(hashKey);
      if (hit) {
        if (earlyKey) this.cache.set(earlyKey, hit);
        return { ...hit, cached: true };
      }

      const frames = await extractFrames(video, wd.dir, this.cfg.FRAME_COUNT);
      const res = await this.recognizer.recognize({
        caption: src.caption,
        frames,
        videoBase64: this.cfg.MUSE_INPUT_MODE === "video" ? bytes.toString("base64") : undefined,
      });
      const films = await Promise.all(
        res.recognition.films.map((g) => verifyWithTmdb(g, this.cfg.TMDB_API_KEY)),
      );
      const out: Analysis = {
        films,
        isFilmContent: res.recognition.is_film_content,
        model: res.model,
        usage: res.usage,
        ms: Date.now() - started,
        cached: false,
      };
      this.cache.set(hashKey, out);
      if (earlyKey) this.cache.set(earlyKey, out);
      return out;
    } finally {
      await wd.cleanup();
    }
  }
}
