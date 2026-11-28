// Meta webhook: қолтаңбаны тексеру және оқиғаларды біздің ішкі түрлерге айналдыру.
import { createHmac, timingSafeEqual } from "node:crypto";

/** X-Hub-Signature-256: "sha256=<hex>" — app secret-пен HMAC. Жалған сұрауларды тосады. */
export function verifySignature(rawBody: string, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice("sha256=".length);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}

export type BotEvent =
  | {
      kind: "dm_media"; // директке рилс/пост/бейне жіберілді
      senderId: string;
      messageId: string;
      videoUrl?: string; // уақытша CDN сілтемесі
      mediaKey?: string; // кэш кілті (reel_video_id т.б.)
      caption?: string;
      text?: string;
    }
  | { kind: "dm_text"; senderId: string; messageId: string; text: string }
  | { kind: "mention"; mediaId: string; commentId?: string } // ботты белгіледі
  | { kind: "comment"; commentId: string; mediaId?: string; text: string; fromId?: string; username?: string };

const MEDIA_TYPES = new Set(["ig_reel", "reel", "share", "video", "ig_post", "story_mention"]);

export function parseWebhook(body: any, botId?: string): BotEvent[] {
  const out: BotEvent[] = [];
  if (!body || (body.object !== "instagram" && body.object !== "page")) return out;

  for (const entry of body.entry ?? []) {
    // 1) Директ хабарламалары
    for (const m of entry.messaging ?? []) {
      const msg = m.message;
      const senderId: string | undefined = m.sender?.id;
      if (!msg || !senderId) continue;
      if (msg.is_echo || msg.is_deleted || (botId && senderId === botId)) continue; // өз хабарымыз

      const att = (msg.attachments ?? []).find((a: any) => MEDIA_TYPES.has(a?.type));
      if (att) {
        const p = att.payload ?? {};
        out.push({
          kind: "dm_media",
          senderId,
          messageId: msg.mid,
          videoUrl: p.url,
          mediaKey: p.reel_video_id ?? p.id ?? undefined,
          caption: p.title ?? undefined,
          text: msg.text ?? undefined,
        });
      } else if (typeof msg.text === "string" && msg.text.trim()) {
        out.push({ kind: "dm_text", senderId, messageId: msg.mid, text: msg.text });
      }
    }

    // 2) Пікірлер мен белгілеулер
    for (const ch of entry.changes ?? []) {
      const v = ch.value ?? {};
      if (ch.field === "mentions" && v.media_id) {
        out.push({ kind: "mention", mediaId: String(v.media_id), commentId: v.comment_id ? String(v.comment_id) : undefined });
      } else if (ch.field === "comments" && v.id && typeof v.text === "string") {
        if (botId && v.from?.id === botId) continue;
        out.push({
          kind: "comment",
          commentId: String(v.id),
          mediaId: v.media?.id,
          text: v.text,
          fromId: v.from?.id,
          username: v.from?.username,
        });
      }
    }
  }
  return out;
}
