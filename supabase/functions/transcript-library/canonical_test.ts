function assertEquals(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}
function assertThrows(
  call: () => unknown,
  errorType: new (message: string) => Error,
) {
  try {
    call();
  } catch (error) {
    if (error instanceof errorType) return;
    throw error;
  }
  throw new Error("Expected an error");
}
async function assertRejects(
  call: () => Promise<unknown>,
  errorType: new (message: string) => Error,
  message?: string,
) {
  try {
    await call();
  } catch (error) {
    if (
      error instanceof errorType &&
      (!message || error.message.includes(message))
    ) return;
    throw error;
  }
  throw new Error("Expected rejection");
}
import {
  CanonicalEnricher,
  enrichNextBatch,
  parseCanonical,
  sourceChunks,
  timestamp,
  validateCanonical,
} from "./canonical.ts";
import { ProviderError } from "./provider.ts";
import { processWork, type Work } from "./worker.ts";

const chunk = { text: "أين ذهبت؟", offset: 65039, duration: 1760 };
const paragraph = {
  tokens: [
    {
      pos: "question word",
      arabic: "أين",
      english: "where",
      headword: "أين",
      entry_type: "word" as const,
      transliteration: "ayna",
    },
    {
      pos: "verb",
      arabic: "ذَهَبْتَ؟",
      english: "did you go",
      headword: "ذهب",
      entry_type: "word" as const,
      transliteration: "dhahabta",
    },
  ],
  translation: "Where did you go?",
  timestamp: "01:05",
  paragraph: 1,
};
Deno.test("canonical output uses source time, sequential paragraphs and exact importer keys, without CEFR", () => {
  const result =
    parseCanonical([{ ...paragraph, paragraph: 3 }], [chunk], 3)[0];
  assertEquals(Object.keys(result), [
    "tokens",
    "timestamp",
    "translation",
    "paragraph",
  ]);
  assertEquals(result.timestamp, "01:05");
  assertEquals(result.paragraph, 3);
  assertEquals(Object.keys(result.tokens[0]), [
    "pos",
    "arabic",
    "english",
    "headword",
    "entry_type",
    "transliteration",
  ]);
  assertEquals([0, 7, 65, 657, 3728].map(timestamp), [
    "00:00",
    "00:07",
    "01:05",
    "10:57",
    "01:02:08",
  ]);
});
Deno.test("unreadable headwords are nullable; incomplete or altered lexical results fail", () => {
  const bad = structuredClone(paragraph);
  bad.tokens[0].headword = "أينOCR�";
  assertEquals(parseCanonical([bad], [chunk])[0].tokens[0].headword, null);
  bad.tokens[0].english = "";
  assertThrows(() => parseCanonical([bad], [chunk]), ProviderError);
  const changed = structuredClone(paragraph);
  changed.tokens.reverse();
  assertThrows(() => parseCanonical([changed], [chunk]), ProviderError);
  assertThrows(() => parseCanonical([], [chunk]), ProviderError);
});
Deno.test("provider chunks are chronological without rewriting millisecond timing or punctuation", () => {
  assertEquals(
    sourceChunks({ content: [chunk, { ...chunk, offset: 0 }] }).map((c) =>
      c.offset
    ),
    [0, 65039],
  );
});
Deno.test("enrichment makes a structured request and strips model-only envelope", async () => {
  const enricher = new CanonicalEnricher(
    { key: "test" },
    (url, init) => {
      assertEquals(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(init!.body as string);
      assertEquals(body.text.format.type, "json_schema");
      assertEquals(body.text.format.strict, true);
      assertEquals(body.store, false);
      assertEquals(body.model, "gpt-6-luna");
      return Promise.resolve(Response.json({
        status: "completed",
        output: [{ type: "reasoning" }, {
          type: "message",
          content: [{
            type: "output_text",
            text: JSON.stringify({ paragraphs: [paragraph] }),
          }],
        }],
      }));
    },
  );
  assertEquals(
    (await enricher.enrich([chunk], 1))[0].translation,
    paragraph.translation,
  );
});
Deno.test("missing configuration, refusals and HTTP errors never produce placeholder transcripts", async () => {
  await assertRejects(
    () => new CanonicalEnricher({}).enrich([chunk], 1),
    ProviderError,
    "enrichment_not_configured",
  );
  for (
    const response of [
      new Response("private upstream error", { status: 401 }),
      Response.json({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output: [],
      }),
      Response.json({
        status: "completed",
        output: [{
          type: "message",
          content: [{ type: "refusal", refusal: "No output" }],
        }],
      }),
      Response.json({
        status: "completed",
        output: [{
          type: "message",
          content: [{ type: "output_text", text: "```json\n[]\n```" }],
        }],
      }),
    ]
  ) {
    await assertRejects(
      () =>
        new CanonicalEnricher(
          { key: "test", model: "test" },
          () => Promise.resolve(response),
        ).enrich([chunk], 1),
      ProviderError,
    );
  }
});
Deno.test("unconfigured enrichment waits with saved raw data and does not exhaust retries", async () => {
  const work: Work = {
    id: "test",
    lease_id: "lease",
    canonical_url: "test",
    raw_transcript: { content: [chunk] },
    provider_job_id: null,
    request_started_at: null,
    attempts: 0,
    provider_metadata: null,
  };
  const writes: Record<string, unknown>[] = [];
  await processWork(work, {
    save: (_item, fields) => {
      writes.push(fields);
      return Promise.resolve();
    },
    index: () => Promise.reject(new ProviderError("enrichment_not_configured")),
  }, {
    metadata: () => Promise.reject("unexpected"),
    request: () => Promise.reject("unexpected"),
    poll: () => Promise.reject("unexpected"),
  });
  assertEquals(writes[0].status, "indexing");
  assertEquals(writes[0].attempts, 0);
  assertEquals(writes[0].error_code, "enrichment_not_configured");
  assertEquals(
    Date.parse(writes[0].next_attempt_at as string) - Date.now() > 290000,
    true,
  );
});

Deno.test("long transcripts resume only unsaved batches and completed work skips enrichment", async () => {
  const chunks = Array.from(
    { length: 26 },
    (_, i) => ({ ...chunk, offset: i * 7000 }),
  );
  const raw = { content: chunks };
  const calls: number[] = [];
  const enricher = {
    enrich: (batch: typeof chunks, first: number) => {
      calls.push(first);
      return Promise.resolve(
        parseCanonical(
          batch.map((c, i) => ({
            ...paragraph,
            timestamp: timestamp(c.offset / 1000),
            paragraph: first + i,
          })),
          batch,
          first,
        ),
      );
    },
  };
  const first = await enrichNextBatch(raw, null, enricher);
  assertEquals(first.paragraphs.length, 20);
  assertEquals(first.complete, false);
  const second = await enrichNextBatch(raw, first.paragraphs, enricher);
  assertEquals(second.complete, true);
  assertEquals(second.paragraphs.map((p) => p.paragraph), Array.from({ length: 26 }, (_, i) => i + 1));
  const retry = await enrichNextBatch(raw, second.paragraphs, enricher);
  assertEquals(retry.changed, false);
  assertEquals(calls, [1, 21]);
});

Deno.test("multiple lexical words cannot masquerade as a word token", () => {
  const combined = {
    ...paragraph,
    tokens: [{ ...paragraph.tokens[0], arabic: chunk.text }],
  };
  assertThrows(() => parseCanonical([combined], [chunk]), ProviderError);
});

Deno.test("manual arrays and automatic output share strict canonical validation", () => {
  assertEquals(
    validateCanonical([paragraph]),
    parseCanonical([paragraph], [chunk]),
  );
  for (
    const gloss of [
      "contextual word",
      " Contextual   Word ",
      "meaning",
      "translation",
      "unknown word",
      "word",
      "N/A",
      "TODO",
      "placeholder",
      "dictionary meaning",
      "mawkib pl. mawākib 2 parade, pageant",
      "v. impf with foll noun",
    ]
  ) {
    const bad = structuredClone(paragraph);
    bad.tokens[0].english = gloss;
    assertThrows(() => validateCanonical([bad]), ProviderError);
  }
  for (const field of ["cefr", "offset", "duration", "content", "confidence"]) {
    assertThrows(
      () => validateCanonical([{ ...paragraph, [field]: "bad" }]),
      ProviderError,
    );
    const bad = structuredClone(paragraph);
    assertThrows(
      () =>
        validateCanonical([{
          ...bad,
          tokens: [{ ...bad.tokens[0], [field]: "bad" }, bad.tokens[1]],
        }]),
      ProviderError,
    );
  }
  for (
    const changed of [
      { ...paragraph, paragraph: 2 },
      { ...paragraph, timestamp: "01:99" },
      { ...paragraph, translation: "" },
      { ...paragraph, timestamp: undefined },
      { ...paragraph, translation: undefined },
    ]
  ) assertThrows(() => validateCanonical([changed]), ProviderError);
  assertThrows(
    () => validateCanonical({ content: [paragraph] }),
    ProviderError,
  );
  assertThrows(
    () => parseCanonical([{ ...paragraph, timestamp: "00:00" }], [chunk]),
    ProviderError,
  );
});

Deno.test("failed semantic enrichment is terminal and cannot publish raw captions", async () => {
  const writes: Record<string, unknown>[] = [];
  let applied = false;
  const work: Work = {
    id: "test",
    lease_id: "lease",
    canonical_url: "test",
    raw_transcript: null,
    provider_job_id: null,
    request_started_at: null,
    attempts: 0,
    provider_metadata: {},
  };
  await processWork(work, {
    save: (_work, fields) => {
      writes.push(fields);
      return Promise.resolve();
    },
    index: async (item) => {
      await enrichNextBatch(item.raw_transcript, null, {
        enrich: () =>
          Promise.resolve([{
            ...paragraph,
            tokens: paragraph.tokens.map((token) => ({
              ...token,
              english: "contextual word",
            })),
          }]),
      });
      applied = true;
    },
  }, {
    metadata: () => Promise.reject("unexpected"),
    poll: () => Promise.reject("unexpected"),
    request: () =>
      Promise.resolve({ kind: "transcript", raw: { content: [chunk] } }),
  });
  assertEquals(applied, false);
  assertEquals(writes.at(-1)?.status, "failed");
  assertEquals(writes.at(-1)?.error_code, "invalid_enrichment");
  assertEquals(
    writes.some((write) =>
      write.status === "ready" || write.canonical_transcript
    ),
    false,
  );
  assertEquals(work.raw_transcript, { content: [chunk] });
});
