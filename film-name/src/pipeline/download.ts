// Бейнені уақытша бумаға жүктеу. Instagram-ның CDN сілтемесі бірнеше
// сағатта ескіреді, сондықтан webhook келісімен бірден жүктейміз.
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface Workdir {
  dir: string;
  cleanup: () => Promise<void>;
}

export async function makeWorkdir(): Promise<Workdir> {
  const dir = await mkdtemp(join(tmpdir(), "filmname-"));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function downloadVideo(url: string, dir: string, maxMb: number): Promise<string> {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`Бейне жүктелмеді: HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len && len > maxMb * 1024 * 1024) throw new Error(`Бейне тым үлкен: ${(len / 1e6).toFixed(1)} MB`);

  const path = join(dir, "input.mp4");
  let seen = 0;
  const limit = maxMb * 1024 * 1024;
  const body = Readable.fromWeb(res.body as never);
  body.on("data", (chunk: Buffer) => {
    seen += chunk.length;
    if (seen > limit) body.destroy(new Error("Бейне тым үлкен"));
  });
  await pipeline(body, createWriteStream(path));
  return path;
}
