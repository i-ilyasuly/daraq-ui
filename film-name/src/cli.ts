// Прототип: Instagram-сыз тану дәлдігін тексеру.
//   npm run identify -- videos/reel1.mp4 [--caption "пост жазуы"] [--ru]
//   npm run identify -- videos/            (бумадағы барлық .mp4)
// Нәтиже results/<аты>.json-ға жазылады, экранға бот жауабы шығады.
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { loadConfig } from "./config.js";
import { Analyzer } from "./analyze.js";
import { MuseRecognizer } from "./recognizers/muse.js";
import { formatReply, detectLang } from "./reply.js";

const args = process.argv.slice(2);
const capIdx = args.indexOf("--caption");
const caption = capIdx >= 0 ? args[capIdx + 1] : undefined;
const targets = args.filter((a, i) => !a.startsWith("--") && i !== capIdx + 1);
if (!targets.length) {
  console.error('Қолданылуы: npm run identify -- <бейне.mp4 | бума | https://...> [--caption "..."]');
  process.exit(1);
}

const cfg = loadConfig();
if (!cfg.MODEL_API_KEY) {
  console.error("MODEL_API_KEY жоқ. Muse Spark кілтін орта айнымалысына қойыңыз.");
  process.exit(1);
}
const analyzer = new Analyzer(
  cfg,
  new MuseRecognizer({
    apiKey: cfg.MODEL_API_KEY,
    baseUrl: cfg.MUSE_BASE_URL,
    model: cfg.MUSE_MODEL,
    webSearch: cfg.MUSE_WEB_SEARCH,
    inputMode: cfg.MUSE_INPUT_MODE,
  }),
);

async function expand(t: string): Promise<string[]> {
  if (/^https?:\/\//.test(t)) return [t];
  const s = await stat(t);
  if (!s.isDirectory()) return [t];
  return (await readdir(t)).filter((f) => /\.(mp4|mov|webm|mkv)$/i.test(f)).sort().map((f) => join(t, f));
}

await mkdir("results", { recursive: true });
for (const t of (await Promise.all(targets.map(expand))).flat()) {
  const isUrl = /^https?:\/\//.test(t);
  process.stdout.write(`\n▶ ${t}\n`);
  try {
    const a = await analyzer.analyze(isUrl ? { videoUrl: t, caption } : { videoPath: t, caption });
    console.log(formatReply(a, args.includes("--ru") ? "ru" : caption ? detectLang(caption) : "kk"));
    console.log(`  (${a.model}, ${(a.ms / 1000).toFixed(1)} с, токен: ${a.usage?.inputTokens ?? "?"}→${a.usage?.outputTokens ?? "?"})`);
    for (const f of a.films) console.log(`  - ${f.title} [${f.year ?? "?"}] сенім=${f.confidence} tmdb=${f.verified ? "✓" : "—"} — ${f.evidence ?? ""}`);
    const name = isUrl ? `url-${Date.now()}` : basename(t, extname(t));
    await writeFile(join("results", `${name}.json`), JSON.stringify(a, null, 2));
  } catch (e) {
    console.error(`  ✗ ${String(e)}`);
  }
}
