// Пайдаланушыға жауап мәтіні: тілі жіберушінің тіліне қарай (қазақша/орысша).
import type { VerifiedFilm } from "./tmdb.js";

export type Lang = "kk" | "ru";

const KAZAKH_LETTERS = /[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/;
const CYRILLIC = /[а-яёА-ЯЁ]/;

/** Мәтін тілін анықтау. Қазақ әріптері болса — kk; әйтпесе әдепкі — ru (ТМД аудиториясы). */
export function detectLang(...texts: (string | undefined)[]): Lang {
  const t = texts.filter(Boolean).join(" ");
  if (KAZAKH_LETTERS.test(t)) return "kk";
  if (CYRILLIC.test(t)) return "ru";
  return "ru";
}

const T = {
  kk: {
    one: "🎬 Бұл —",
    many: "🎬 Бейнедегі фильмдер:",
    unsure: "🤔 Нақты таба алмадым. Мүмкін:",
    none: "🤷 Бұл бейнеден фильм таба алмадым. Басқа үзіндіні жіберіп көріңіз.",
    notFilm: "🙂 Бұл бейне фильмнен алынбаған сияқты.",
    error: "😔 Бейнені ашу мүмкін болмады. Қайта жіберіп көріңіз.",
    working: "⏳ Қарап жатырмын…",
    hint: "Маған рилс жіберіңіз — фильм атын айтамын 🎬",
    series: "сериал",
  },
  ru: {
    one: "🎬 Это —",
    many: "🎬 Фильмы в видео:",
    unsure: "🤔 Точно не нашёл. Возможно:",
    none: "🤷 Не удалось найти фильм в этом видео. Попробуйте другой отрывок.",
    notFilm: "🙂 Похоже, это видео не из фильма.",
    error: "😔 Не получилось открыть видео. Попробуйте отправить ещё раз.",
    working: "⏳ Смотрю…",
    hint: "Пришлите мне рилс — я назову фильм 🎬",
    series: "сериал",
  },
} as const;

export const SURE = 0.6;

function line(f: VerifiedFilm, lang: Lang): string {
  const names = [f.title_ru, f.title].filter((x, i, a) => x && a.indexOf(x) === i);
  const main = names.length === 2 ? `«${names[0]}» (${names[1]})` : `«${names[0]}»`;
  const extra = [f.year, f.kind === "series" ? T[lang].series : null].filter(Boolean).join(", ");
  return extra ? `${main}, ${extra}` : main;
}

export function formatReply(
  r: { films: VerifiedFilm[]; isFilmContent: boolean },
  lang: Lang,
  maxLen = 900,
): string {
  const t = T[lang];
  if (!r.isFilmContent && r.films.length === 0) return t.notFilm;
  if (r.films.length === 0) return t.none;

  const sure = r.films.filter((f) => f.confidence >= SURE);
  let text: string;
  if (sure.length === 1 && r.films.length <= 2) {
    text = `${t.one} ${line(sure[0]!, lang)}`;
  } else if (sure.length >= 2) {
    text = [t.many, ...sure.map((f, i) => `${i + 1}. ${line(f, lang)}`)].join("\n");
  } else {
    const top = [...r.films].sort((a, b) => b.confidence - a.confidence).slice(0, 3);
    text = [t.unsure, ...top.map((f) => `• ${line(f, lang)}`)].join("\n");
  }
  return text.length > maxLen ? text.slice(0, maxLen - 1) + "…" : text;
}

export const messages = T;
