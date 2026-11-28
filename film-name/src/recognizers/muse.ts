// Muse Spark (Meta Model API) — Responses API арқылы.
// Құжат: https://dev.meta.ai/docs (POST /v1/responses, Authorization: Bearer MODEL_API_KEY)
// Responses API таңдалды, себебі web_search құралы тек онда жұмыс істейді
// (Chat Completions-та web_search_options → HTTP 400).
import { recognitionSchema, type RecognitionInput, type RecognitionResult, type Recognizer } from "./types.js";
import { SYSTEM_PROMPT, extractJson, userText } from "./prompt.js";

export interface MuseOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  webSearch: boolean;
  inputMode: "video" | "frames";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

type ContentPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string }
  | { type: "input_video"; video_url: string };

export function buildMuseRequest(input: RecognitionInput, o: Pick<MuseOptions, "model" | "webSearch" | "inputMode">) {
  const content: ContentPart[] = [];
  const useVideo = o.inputMode === "video" && input.videoBase64;
  content.push({ type: "input_text", text: userText(input.caption, useVideo ? [] : input.frames.map((f) => f.t)) });
  if (useVideo) {
    content.push({ type: "input_video", video_url: `data:video/mp4;base64,${input.videoBase64}` });
  } else {
    for (const f of input.frames) {
      content.push({ type: "input_image", image_url: `data:image/jpeg;base64,${f.jpegBase64}` });
    }
  }
  return {
    model: o.model,
    instructions: SYSTEM_PROMPT,
    input: [{ role: "user", content }],
    ...(o.webSearch ? { tools: [{ type: "web_search" }] } : {}),
  };
}

// Responses API жауабынан мәтінді жинау (OpenAI-үйлесімді пішін):
// output: [{type:"message", content:[{type:"output_text", text}]}, {type:"web_search_call",...}]
export function responseText(body: any): string {
  if (typeof body?.output_text === "string" && body.output_text) return body.output_text;
  const parts: string[] = [];
  for (const item of body?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const c of item.content ?? []) {
      if ((c?.type === "output_text" || c?.type === "text") && typeof c.text === "string") parts.push(c.text);
    }
  }
  // Chat Completions пішіні келсе де түсінеміз
  const cc = body?.choices?.[0]?.message?.content;
  if (!parts.length && typeof cc === "string") parts.push(cc);
  return parts.join("\n");
}

export class MuseRecognizer implements Recognizer {
  name = "muse";
  constructor(private o: MuseOptions) {}

  async recognize(input: RecognitionInput): Promise<RecognitionResult> {
    const f = this.o.fetchImpl ?? fetch;
    const res = await f(`${this.o.baseUrl.replace(/\/$/, "")}/responses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.o.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildMuseRequest(input, this.o)),
      signal: AbortSignal.timeout(this.o.timeoutMs ?? 90_000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error?.message ?? JSON.stringify(body).slice(0, 300);
      throw new Error(`Muse API қатесі HTTP ${res.status}: ${msg}`);
    }
    const recognition = recognitionSchema.parse(extractJson(responseText(body)));
    return {
      recognition,
      model: body?.model ?? this.o.model,
      usage: {
        inputTokens: body?.usage?.input_tokens ?? body?.usage?.prompt_tokens,
        outputTokens: body?.usage?.output_tokens ?? body?.usage?.completion_tokens,
      },
      raw: body,
    };
  }
}
