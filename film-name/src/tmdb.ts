// TMDB арқылы ЖИ атаған фильмді тексеру: бар ма, ресми атауы, жылы, орысша атауы.
// Кілт болмаса — қадам өткізіліп жіберіледі.
import type { FilmGuess } from "./recognizers/types.js";

export interface VerifiedFilm extends FilmGuess {
  tmdbId?: number;
  verified: boolean;
}

export async function verifyWithTmdb(
  guess: FilmGuess,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedFilm> {
  if (!apiKey) return { ...guess, verified: false };
  const type = guess.kind === "series" || guess.kind === "anime" ? "tv" : "movie";
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`);
  url.searchParams.set("query", guess.title);
  url.searchParams.set("language", "ru-RU");
  if (guess.year) url.searchParams.set(type === "tv" ? "first_air_date_year" : "year", String(guess.year));
  // v4 «Read Access Token» (ұзын) де, v3 кілт (қысқа) де жұмыс істесін
  const isV4 = apiKey.length > 40;
  if (!isV4) url.searchParams.set("api_key", apiKey);
  try {
    const res = await fetchImpl(url, {
      headers: isV4 ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ...guess, verified: false };
    const body: any = await res.json();
    const hit = body?.results?.[0];
    if (!hit) return { ...guess, verified: false, confidence: Math.min(guess.confidence, 0.4) };
    const date: string | undefined = hit.release_date ?? hit.first_air_date;
    return {
      ...guess,
      tmdbId: hit.id,
      verified: true,
      title: hit.original_title ?? hit.original_name ?? guess.title,
      title_ru: hit.title ?? hit.name ?? guess.title_ru,
      year: date ? Number(date.slice(0, 4)) || guess.year : guess.year,
    };
  } catch {
    return { ...guess, verified: false };
  }
}
