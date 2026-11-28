// ffmpeg арқылы бейнеден кадрлар қию.
// Кадрлар бейненің бүкіл ұзындығына біркелкі таратылады (басы мен соңындағы
// 5% тасталады — онда көбіне блогер жүзі, логотип, «жазылыңыз» тұрады).
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function probeDuration(video: string): Promise<number> {
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=nw=1:nk=1",
    video,
  ]);
  const d = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(d) || d <= 0) throw new Error("Бейне ұзақтығы анықталмады");
  return d;
}

export function frameTimestamps(duration: number, count: number): number[] {
  const start = duration * 0.05;
  const span = duration * 0.9;
  if (count === 1) return [duration / 2];
  return Array.from({ length: count }, (_, i) => +(start + (span * i) / (count - 1)).toFixed(3));
}

export interface Frame {
  t: number; // секунд
  path: string;
  jpegBase64: string;
}

export async function extractFrames(video: string, dir: string, count: number): Promise<Frame[]> {
  const duration = await probeDuration(video);
  const times = frameTimestamps(duration, count);
  const frames: Frame[] = [];
  for (const [i, t] of times.entries()) {
    const path = join(dir, `frame_${String(i).padStart(2, "0")}.jpg`);
    // -ss кірістен бұрын — жылдам іздеу; ені 768px (токенді үнемдеу үшін)
    await run("ffmpeg", [
      "-v", "error", "-y",
      "-ss", String(t),
      "-i", video,
      "-frames:v", "1",
      "-vf", "scale='min(768,iw)':-2",
      "-q:v", "4",
      path,
    ]);
    const buf = await readFile(path);
    frames.push({ t, path, jpegBase64: buf.toString("base64") });
  }
  return frames;
}
