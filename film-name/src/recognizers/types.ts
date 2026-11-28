import { z } from "zod";

// ЖИ-ден күтілетін жауап құрылымы (JSON)
export const filmGuessSchema = z.object({
  title: z.string(), // түпнұсқа атауы
  title_ru: z.string().nullish(), // орысша прокаттағы атауы
  year: z.number().int().nullish(),
  kind: z.enum(["movie", "series", "cartoon", "anime", "other"]).catch("movie"),
  confidence: z.number().min(0).max(1),
  evidence: z.string().nullish(), // неге солай ойлайды (қысқа)
});

export const recognitionSchema = z.object({
  films: z.array(filmGuessSchema).max(10),
  is_film_content: z.boolean(), // бейнеде фильм/сериал үзіндісі бар ма
  note: z.string().nullish(),
});

export type FilmGuess = z.infer<typeof filmGuessSchema>;
export type Recognition = z.infer<typeof recognitionSchema>;

export interface RecognitionInput {
  caption?: string; // пост жазуы, хэштегтер
  frames: { t: number; jpegBase64: string }[];
  videoBase64?: string; // MUSE_INPUT_MODE=video болғанда
}

export interface RecognitionResult {
  recognition: Recognition;
  usage?: { inputTokens?: number; outputTokens?: number };
  model: string;
  raw?: unknown;
}

export interface Recognizer {
  name: string;
  recognize(input: RecognitionInput): Promise<RecognitionResult>;
}
