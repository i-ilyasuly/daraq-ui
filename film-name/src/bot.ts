// Боттың мінез-құлқы: қай оқиғаға не істейді.
import type { Analyzer } from "./analyze.js";
import type { InstagramClient } from "./instagram/client.js";
import type { BotEvent } from "./instagram/webhook.js";
import { detectLang, formatReply, messages } from "./reply.js";
import { TtlCache } from "./cache.js";

const BOT_MENTION = /@\w+/;

export class Bot {
  // Meta webhook-ты қайталап жіберуі мүмкін — бір хабарды екі рет өңдемейміз
  private seen = new TtlCache<true>(20_000, 24 * 3600_000);

  constructor(
    private analyzer: Analyzer,
    private ig: InstagramClient,
    private log: (msg: string, extra?: unknown) => void = (m, e) => console.log(m, e ?? ""),
  ) {}

  private once(id: string): boolean {
    if (this.seen.get(id)) return false;
    this.seen.set(id, true);
    return true;
  }

  async handle(ev: BotEvent): Promise<void> {
    switch (ev.kind) {
      case "dm_media": {
        if (!this.once(`m:${ev.messageId}`)) return;
        const lang = detectLang(ev.text, ev.caption);
        if (!ev.videoUrl) {
          await this.ig.sendText(ev.senderId, messages[lang].error);
          return;
        }
        await this.ig.typing(ev.senderId);
        try {
          const a = await this.analyzer.analyze({ videoUrl: ev.videoUrl, caption: ev.caption, mediaKey: ev.mediaKey });
          this.log("[dm] талданды", { films: a.films.map((f) => f.title), ms: a.ms, cached: a.cached, usage: a.usage });
          await this.ig.sendText(ev.senderId, formatReply(a, lang));
        } catch (e) {
          this.log("[dm] қате", String(e));
          await this.ig.sendText(ev.senderId, messages[lang].error);
        }
        return;
      }

      case "dm_text": {
        if (!this.once(`m:${ev.messageId}`)) return;
        await this.ig.sendText(ev.senderId, messages[detectLang(ev.text)].hint);
        return;
      }

      case "mention": {
        if (!this.once(`men:${ev.mediaId}:${ev.commentId ?? ""}`)) return;
        const media = await this.ig.mentionedMedia(ev.mediaId, ev.commentId);
        const lang = detectLang(media?.caption);
        if (!media?.videoUrl) {
          await this.ig.replyToMention(ev.mediaId, ev.commentId, messages[lang].hint);
          return;
        }
        try {
          const a = await this.analyzer.analyze({ videoUrl: media.videoUrl, caption: media.caption, mediaKey: `ig:${ev.mediaId}` });
          await this.ig.replyToMention(ev.mediaId, ev.commentId, formatReply(a, lang, 500));
        } catch (e) {
          this.log("[mention] қате", String(e));
        }
        return;
      }

      case "comment": {
        // Өз постымыздағы пікір: тек ботты белгілесе ғана жауап береміз
        if (!BOT_MENTION.test(ev.text) || !this.once(`c:${ev.commentId}`)) return;
        await this.ig.replyToComment(ev.commentId, messages[detectLang(ev.text)].hint);
        return;
      }
    }
  }
}
