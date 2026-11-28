// Instagram Graph API — жауап жіберу.
// ЕСКЕРТУ (Meta ережесі): бөтен адамға өзіміз бірінші директ жаза алмаймыз;
// тек бізге жазған адамға 24 сағат ішінде жауап береміз. Бөтен постта — тек ашық пікір.
export interface IgOptions {
  accessToken: string;
  igUserId: string;
  igBase: string; // https://graph.instagram.com/vXX
  fbBase: string; // https://graph.facebook.com/vXX (Mentions API)
  fetchImpl?: typeof fetch;
}

export class InstagramClient {
  constructor(private o: IgOptions) {}

  private async call(url: string, init: RequestInit = {}): Promise<any> {
    const f = this.o.fetchImpl ?? fetch;
    const res = await f(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.o.accessToken}`, "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(15_000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Instagram API HTTP ${res.status}: ${body?.error?.message ?? ""}`);
    return body;
  }

  /** Директке мәтін жіберу (тек бізге жазған адамға). */
  sendText(recipientId: string, text: string) {
    return this.call(`${this.o.igBase}/${this.o.igUserId}/messages`, {
      method: "POST",
      body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
    });
  }

  /** «Жазып жатыр…» белгісі — пайдаланушы күтіп отырғанын білсін. */
  typing(recipientId: string) {
    return this.call(`${this.o.igBase}/${this.o.igUserId}/messages`, {
      method: "POST",
      body: JSON.stringify({ recipient: { id: recipientId }, sender_action: "typing_on" }),
    }).catch(() => undefined);
  }

  /** Өз постымыздағы пікірге жауап. */
  replyToComment(commentId: string, message: string) {
    return this.call(`${this.o.igBase}/${commentId}/replies`, {
      method: "POST",
      body: JSON.stringify({ message }),
    });
  }

  /** Бөтен посттағы белгілеуге (@mention) ашық жауап — Mentions API. */
  replyToMention(mediaId: string, commentId: string | undefined, message: string) {
    const u = new URL(`${this.o.fbBase}/${this.o.igUserId}/mentions`);
    u.searchParams.set("media_id", mediaId);
    if (commentId) u.searchParams.set("comment_id", commentId);
    u.searchParams.set("message", message);
    return this.call(u.toString(), { method: "POST" });
  }

  /**
   * Бот белгіленген бөтен посттың бейнесі мен жазуы.
   * ТЕКСЕРІЛМЕДІ: Meta бөтен посттың media_url-ін бере ме — App Review-дан кейін ғана анық.
   * Бермесе null қайтарамыз, бот «маған директке жіберіңіз» деп жауап береді.
   */
  async mentionedMedia(mediaId: string, commentId?: string): Promise<{ videoUrl?: string; caption?: string } | null> {
    const fields = "caption,media_type,media_url";
    const u = new URL(`${this.o.fbBase}/${this.o.igUserId}`);
    u.searchParams.set(
      "fields",
      commentId
        ? `mentioned_comment.comment_id(${commentId}){media{${fields}}}`
        : `mentioned_media.media_id(${mediaId}){${fields}}`,
    );
    try {
      const b = await this.call(u.toString());
      const m = commentId ? b?.mentioned_comment?.media : b?.mentioned_media;
      if (!m) return null;
      return { videoUrl: m.media_type === "VIDEO" ? m.media_url : undefined, caption: m.caption };
    } catch {
      return null;
    }
  }
}
