import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { parseWebhook, verifySignature } from "../src/instagram/webhook.js";
import { detectLang, formatReply } from "../src/reply.js";
import { frameTimestamps } from "../src/pipeline/frames.js";
import { buildMuseRequest, responseText } from "../src/recognizers/muse.js";
import { extractJson } from "../src/recognizers/prompt.js";
import { TtlCache } from "../src/cache.js";
import type { VerifiedFilm } from "../src/tmdb.js";

const film = (o: Partial<VerifiedFilm>): VerifiedFilm => ({
  title: "Inception",
  title_ru: "Начало",
  year: 2010,
  kind: "movie",
  confidence: 0.9,
  verified: true,
  ...o,
});

describe("webhook қолтаңбасы", () => {
  const secret = "s3cret";
  const body = '{"object":"instagram"}';
  const sig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  it("дұрыс қолтаңбаны қабылдайды", () => expect(verifySignature(body, sig, secret)).toBe(true));
  it("жалғанын қабылдамайды", () => {
    expect(verifySignature(body + " ", sig, secret)).toBe(false);
    expect(verifySignature(body, "sha256=abcd", secret)).toBe(false);
    expect(verifySignature(body, undefined, secret)).toBe(false);
  });
});

describe("webhook оқиғалары", () => {
  it("директтегі рилсті таниды, өз эхомызды өткізеді", () => {
    const evs = parseWebhook(
      {
        object: "instagram",
        entry: [
          {
            id: "BOT",
            messaging: [
              {
                sender: { id: "U1" },
                recipient: { id: "BOT" },
                message: {
                  mid: "m1",
                  attachments: [{ type: "ig_reel", payload: { url: "https://cdn/x.mp4", title: "Топ фильм #кино", reel_video_id: "R9" } }],
                },
              },
              { sender: { id: "BOT" }, recipient: { id: "U1" }, message: { mid: "m2", text: "hi", is_echo: true } },
              { sender: { id: "U2" }, message: { mid: "m3", text: "сәлем" } },
            ],
          },
        ],
      },
      "BOT",
    );
    expect(evs).toEqual([
      { kind: "dm_media", senderId: "U1", messageId: "m1", videoUrl: "https://cdn/x.mp4", mediaKey: "R9", caption: "Топ фильм #кино", text: undefined },
      { kind: "dm_text", senderId: "U2", messageId: "m3", text: "сәлем" },
    ]);
  });

  it("@mention мен пікірді таниды", () => {
    const evs = parseWebhook({
      object: "instagram",
      entry: [
        {
          changes: [
            { field: "mentions", value: { media_id: "17", comment_id: "18" } },
            { field: "comments", value: { id: "C1", text: "@filmname бұл не?", from: { id: "U3", username: "a" }, media: { id: "M1" } } },
          ],
        },
      ],
    });
    expect(evs.map((e) => e.kind)).toEqual(["mention", "comment"]);
  });

  it("бөтен объектіні елемейді", () => expect(parseWebhook({ object: "whatsapp" })).toEqual([]));
});

describe("жауап мәтіні", () => {
  it("тілді анықтайды", () => {
    expect(detectLang("Бұл қай фильм?")).toBe("kk");
    expect(detectLang("Что за фильм?")).toBe("ru");
    expect(detectLang(undefined)).toBe("ru");
  });
  it("бір фильм", () => {
    expect(formatReply({ films: [film({})], isFilmContent: true }, "kk")).toBe("🎬 Бұл — «Начало» (Inception), 2010");
  });
  it("бірнеше фильм — тізім", () => {
    const t = formatReply({ films: [film({}), film({ title: "Interstellar", title_ru: "Интерстеллар", year: 2014 })], isFilmContent: true }, "ru");
    expect(t).toContain("1. «Начало»");
    expect(t).toContain("2. «Интерстеллар»");
  });
  it("сенімсіз болса — адал айтады", () => {
    const t = formatReply({ films: [film({ confidence: 0.3 })], isFilmContent: true }, "kk");
    expect(t.startsWith("🤔 Нақты таба алмадым")).toBe(true);
  });
  it("фильм емес", () => {
    expect(formatReply({ films: [], isFilmContent: false }, "kk")).toContain("фильмнен алынбаған");
  });
  it("сериал белгісі және ұзындық шегі", () => {
    expect(formatReply({ films: [film({ kind: "series", title: "Dark", title_ru: "Тьма" })], isFilmContent: true }, "kk")).toContain("сериал");
    const long = formatReply({ films: Array.from({ length: 10 }, (_, i) => film({ title: "X".repeat(200) + i, title_ru: null })), isFilmContent: true }, "kk", 300);
    expect(long.length).toBeLessThanOrEqual(300);
  });
});

describe("Muse сұрауы мен жауабы", () => {
  const frames = [{ t: 1, jpegBase64: "AAA" }, { t: 2, jpegBase64: "BBB" }];
  it("кадр режимі: мәтін + суреттер + web_search", () => {
    const r = buildMuseRequest({ caption: "cap", frames }, { model: "muse-spark-1.3", webSearch: true, inputMode: "frames" });
    expect(r.model).toBe("muse-spark-1.3");
    expect(r.tools).toEqual([{ type: "web_search" }]);
    const content = r.input[0]!.content;
    expect(content[0]!.type).toBe("input_text");
    expect(content.slice(1)).toEqual([
      { type: "input_image", image_url: "data:image/jpeg;base64,AAA" },
      { type: "input_image", image_url: "data:image/jpeg;base64,BBB" },
    ]);
  });
  it("бейне режимі", () => {
    const r = buildMuseRequest({ frames, videoBase64: "VVV" }, { model: "m", webSearch: false, inputMode: "video" });
    expect("tools" in r).toBe(false);
    expect(r.input[0]!.content[1]).toEqual({ type: "input_video", video_url: "data:video/mp4;base64,VVV" });
  });
  it("Responses және Chat Completions жауабынан мәтін алады", () => {
    expect(responseText({ output: [{ type: "web_search_call" }, { type: "message", content: [{ type: "output_text", text: "{}" }] }] })).toBe("{}");
    expect(responseText({ choices: [{ message: { content: "x" } }] })).toBe("x");
  });
  it("```json ішіндегі JSON-ды шығарады", () => {
    expect(extractJson('Міне:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => extractJson("жоқ")).toThrow();
  });
});

describe("көмекшілер", () => {
  it("кадр уақыттары бейнеге біркелкі таралады", () => {
    const ts = frameTimestamps(100, 5);
    expect(ts).toEqual([5, 27.5, 50, 72.5, 95]);
    expect(frameTimestamps(10, 1)).toEqual([5]);
  });
  it("кэш шектеуі", () => {
    const c = new TtlCache<number>(2);
    c.set("a", 1);
    c.set("b", 2);
    c.get("a");
    c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
  });
});
