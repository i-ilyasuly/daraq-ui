// Баптаулар — тек орта айнымалыларынан (env). Құпиялар кодқа жазылмайды:
// өндірісте GCP Secret Manager арқылы Cloud Run-ға env ретінде беріледі.
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().default(8080),

  // Muse Spark (Meta Model API, OpenAI-үйлесімді)
  MODEL_API_KEY: z.string().optional(), // Meta ресми құжатындағы атау
  MUSE_BASE_URL: z.string().default("https://api.meta.ai/v1"),
  MUSE_MODEL: z.string().default("muse-spark-1.3"),
  // Интернеттен іздеу (әр іздеу ~$0.0025) — фильмді тексеруге көмектеседі
  MUSE_WEB_SEARCH: z
    .enum(["on", "off"])
    .default("on")
    .transform((v) => v === "on"),
  // "video" — бейненің өзін жібереміз; "frames" — тек кадрларды (арзан әрі әмбебап)
  MUSE_INPUT_MODE: z.enum(["video", "frames"]).default("frames"),

  // Instagram / Meta
  META_APP_SECRET: z.string().optional(), // webhook қолтаңбасын тексеру үшін
  META_VERIFY_TOKEN: z.string().optional(), // webhook тіркеу кезіндегі сөз
  IG_ACCESS_TOKEN: z.string().optional(), // Instagram аккаунт токені
  IG_USER_ID: z.string().optional(), // ботттың Instagram ID-і
  IG_API_BASE: z.string().default("https://graph.instagram.com/v23.0"),
  FB_API_BASE: z.string().default("https://graph.facebook.com/v23.0"),

  // TMDB — фильм атауын, жылын, орысша атын тексеру (міндетті емес)
  TMDB_API_KEY: z.string().optional(),

  FRAME_COUNT: z.coerce.number().int().min(1).max(16).default(8),
  MAX_VIDEO_MB: z.coerce.number().default(60),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}
