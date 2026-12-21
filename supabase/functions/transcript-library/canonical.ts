import { type Chunk, parseProviderResult, ProviderError } from "./provider.ts";
import { AWM_TRANSCRIPT_PROMPT_V2 } from "./prompt.ts";

// Same fields consumed by ScriptBlock.fromJson / CartoonWordEntry.fromJson.
export type TranscriptToken = {
  pos: string;
  arabic: string;
  english: string;
  headword: string | null;
  entry_type: "word";
  transliteration: string;
};
export type TranscriptParagraph = {
  tokens: TranscriptToken[];
  timestamp: string;
  translation: string;
  paragraph: number;
};
export const supportedPos = [
  "noun",
  "proper noun",
  "proper_noun",
  "interjection",
  "numeral",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "preposition",
  "conjunction",
  "particle",
  "demonstrative",
  "question word",
  "number",
  "expression",
  "unknown",
];
export function timestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new Error("invalid_timing");
  }
  const total = Math.floor(seconds);
  const part = (n: number) => String(n).padStart(2, "0");
  return total >= 3600
    ? `${part(Math.floor(total / 3600))}:${part(Math.floor(total / 60) % 60)}:${
      part(total % 60)
    }`
    : `${part(Math.floor(total / 60))}:${part(total % 60)}`;
}
// Preserve caption boundaries and their actual times; never synthesise timing.
export function sourceChunks(raw: unknown): Chunk[] {
  const result = parseProviderResult(raw);
  if (result.kind !== "transcript") {
    throw new ProviderError("malformed_response");
  }
  return [...result.raw.content].sort((a, b) => a.offset - b.offset);
}
const cleanHeadword =
  /^[\u0621-\u063A\u0641-\u064A\u064B-\u0652\u0670]+(?: [\u0621-\u063A\u0641-\u064A\u064B-\u0652\u0670]+)*$/u;
function string(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 &&
    value.length <= 10000;
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
const paragraphKeys = ["tokens", "timestamp", "translation", "paragraph"];
const tokenKeys = [
  "pos",
  "arabic",
  "english",
  "headword",
  "entry_type",
  "transliteration",
];
function exactKeys(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length &&
    keys.every((key) => key in value);
}
export function validContextualGloss(value: string): boolean {
  const gloss = value.trim().toLowerCase().replace(/\s+/g, " ");
  return !!gloss && gloss.length <= 80 && gloss.split(" ").length <= 10 &&
    ![
      "contextual word",
      "meaning",
      "translation",
      "unknown word",
      "word",
      "n/a",
      "todo",
      "placeholder",
      "dictionary meaning",
    ].includes(gloss) &&
    !/\b(?:conj|prep|pron|adj|adv|pl|sing|s\.o|s\.th)\.|\b(?:apoc|impf|perf|with foll)\b/i
      .test(gloss);
}
function validTimestamp(value: unknown): value is string {
  return typeof value === "string" &&
    /^(?:\d{2}:[0-5]\d|\d{2}:[0-5]\d:[0-5]\d)$/.test(value);
}

/// The canonical boundary shared by manual JSON and automatic enrichment.
export function validateCanonical(
  value: unknown,
  first = 1,
): TranscriptParagraph[] {
  if (!Array.isArray(value)) {
    throw new ProviderError("invalid_enrichment", false, true);
  }
  return value.map((item, i) => {
    if (
      !object(item) || !exactKeys(item, paragraphKeys) ||
      !Array.isArray(item.tokens) || !item.tokens.length ||
      !string(item.translation) || !validTimestamp(item.timestamp) ||
      item.paragraph !== first + i
    ) {
      throw new ProviderError("invalid_enrichment", false, true);
    }
    const tokens = item.tokens.map((token): TranscriptToken => {
      if (
        !object(token) || !exactKeys(token, tokenKeys) ||
        !string(token.arabic) || words(token.arabic).length !== 1 ||
        !string(token.english) || !validContextualGloss(token.english) ||
        !string(token.transliteration) ||
        !supportedPos.includes(token.pos as string) ||
        token.entry_type !== "word" ||
        (token.headword !== null && !string(token.headword)) ||
        (token.english.trim().toLowerCase() === "[unclear]" &&
          (token.pos !== "unknown" || token.headword !== null))
      ) {
        throw new ProviderError("invalid_enrichment", false, true);
      }
      return {
        pos: token.pos as string,
        arabic: token.arabic.trim(),
        english: token.english.trim(),
        headword:
          string(token.headword) && cleanHeadword.test(token.headword.trim())
            ? token.headword.trim()
            : null,
        entry_type: "word",
        transliteration: token.transliteration.trim(),
      };
    });
    return {
      tokens,
      timestamp: item.timestamp,
      translation: item.translation.trim(),
      paragraph: first + i,
    };
  });
}
// Ignore punctuation/spacing, but require every source word in order. Diacritics
// may be added for a usable reading; lexical spelling may not be rewritten.
function words(text: string): string[] {
  return (text.normalize("NFC").replace(
    /[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/gu,
    "",
  )
    .match(/[\p{L}\p{N}]+/gu) ?? []);
}
export function parseCanonical(
  value: unknown,
  chunks: Chunk[],
  first = 1,
): TranscriptParagraph[] {
  if (!Array.isArray(value) || value.length !== chunks.length) {
    throw new ProviderError("invalid_enrichment", false, true);
  }
  return validateCanonical(value, first).map((item, i) => {
    const tokens = item.tokens;
    if (item.timestamp !== timestamp(chunks[i].offset / 1000)) {
      throw new ProviderError("invalid_enrichment", false, true);
    }
    if (
      JSON.stringify(words(tokens.map((t) => t.arabic).join(" "))) !==
        JSON.stringify(words(chunks[i].text))
    ) {
      throw new ProviderError("enrichment_source_changed", false, true);
    }
    return {
      tokens,
      timestamp: timestamp(chunks[i].offset / 1000),
      translation: item.translation.trim(),
      paragraph: first + i,
    };
  });
}

const tokenSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "pos",
    "arabic",
    "english",
    "headword",
    "entry_type",
    "transliteration",
  ],
  properties: {
    pos: { type: "string", enum: supportedPos },
    arabic: { type: "string" },
    english: { type: "string" },
    headword: { type: ["string", "null"] },
    entry_type: { type: "string", enum: ["word"] },
    transliteration: { type: "string" },
  },
};
export const enrichmentSchema = {
  type: "object",
  additionalProperties: false,
  required: ["paragraphs"],
  properties: {
    paragraphs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: paragraphKeys,
        properties: {
          tokens: { type: "array", items: tokenSchema },
          translation: { type: "string" },
          timestamp: { type: "string" },
          paragraph: { type: "integer" },
        },
      },
    },
  },
};

export async function enrichNextBatch(
  raw: unknown,
  saved: unknown,
  enricher: {
    enrich(chunks: Chunk[], first: number): Promise<TranscriptParagraph[]>;
    usageEvents?: unknown[];
  },
): Promise<
  { paragraphs: TranscriptParagraph[]; complete: boolean; changed: boolean; usageEvents: unknown[] }
> {
  const chunks = sourceChunks(raw);
  const previous = Array.isArray(saved) ? saved : [];
  const paragraphs = parseCanonical(previous, chunks.slice(0, previous.length));
  if (paragraphs.length === chunks.length) {
    return { paragraphs, complete: true, changed: false, usageEvents: [] };
  }
  const batch: Chunk[] = [];
  let characters = 0;
  for (const chunk of chunks.slice(paragraphs.length, paragraphs.length + 20)) {
    if (batch.length && characters + chunk.text.length > 12000) break;
    if (chunk.text.length > 10000) {
      throw new ProviderError("invalid_enrichment", false, true);
    }
    batch.push(chunk);
    characters += chunk.text.length;
  }
  paragraphs.push(
    ...parseCanonical(
      await enricher.enrich(batch, paragraphs.length + 1),
      batch,
      paragraphs.length + 1,
    ),
  );
  return {
    paragraphs,
    complete: paragraphs.length === chunks.length,
    changed: true,
    usageEvents: enricher.usageEvents ?? [],
  };
}

export class CanonicalEnricher {
  constructor(
    private config: { key?: string; model?: string },
    private fetcher: typeof fetch = fetch,
  ) {}
  async enrich(chunks: Chunk[], first: number): Promise<TranscriptParagraph[]> {
    if (!this.config.key) {
      throw new ProviderError("enrichment_not_configured");
    }
    const url = "https://api.openai.com/v1/responses";
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(90000),
        headers: {
          Authorization: `Bearer ${this.config.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.config.model ?? "gpt-6-luna",
          store: false,
          max_output_tokens: 16384,
          reasoning: { effort: "low" },
          input: [
            {
              role: "system",
              content: AWM_TRANSCRIPT_PROMPT_V2,
            },
            {
              role: "user",
              content: JSON.stringify(chunks.map((c, i) => ({
                text: c.text,
                timestamp: timestamp(c.offset / 1000),
                paragraph: first + i,
              }))),
            },
          ],
          text: {
            format: {
              type: "json_schema",
              name: "transcript_enrichment",
              strict: true,
              schema: enrichmentSchema,
            },
          },
        }),
      });
    } catch {
      throw new ProviderError("enrichment_unavailable");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new ProviderError(
        response.status === 401 || response.status === 403
          ? "enrichment_auth"
          : "enrichment_unavailable",
      );
    }
    // Bound successful bodies too; never persist provider envelopes or secrets.
    const reader = response.body?.getReader();
    if (!reader) throw new ProviderError("invalid_enrichment", false, true);
    let text = "", bytes = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 1048576) {
          throw new ProviderError("invalid_enrichment", false, true);
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      const body = JSON.parse(text);
      if (
        body.status !== "completed" || body.error || body.incomplete_details ||
        !Array.isArray(body.output)
      ) {
        throw new ProviderError("invalid_enrichment", false, true);
      }
      // Responses can include reasoning before the assistant message.
      const content = body.output.filter((item: { type: string }) =>
        item.type === "message"
      )
        .flatMap((item: { content: unknown[] }) => item.content);
      if (
        !content.length ||
        content.some((part: { type: string; text?: unknown }) =>
          part?.type !== "output_text" || typeof part.text !== "string"
        )
      ) {
        throw new ProviderError("invalid_enrichment", false, true);
      }
      const envelope = JSON.parse(
        content.map((part: { text: string }) => part.text).join(""),
      );
      if (!object(envelope) || !exactKeys(envelope, ["paragraphs"])) {
        throw new ProviderError("invalid_enrichment", false, true);
      }
      return parseCanonical(
        envelope.paragraphs,
        chunks,
        first,
      );
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError("invalid_enrichment", false, true);
    } finally {
      await reader.cancel();
    }
  }
}
