// deno-lint-ignore-file require-await
import {
  GeminiApi,
  GeminiCanonicalEnricher,
  geminiFailure,
  GeminiTranscriptProvider,
  interactionJson,
  validateGeminiTranscript,
} from "./gemini.ts";
import { ProviderError } from "./provider.ts";
import { processWork, type Work } from "./worker.ts";

function assert(value: unknown): asserts value {
  if (!value) throw new Error("assertion failed");
}
function rejects(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (e) {
    assert(e instanceof ProviderError && e.code === code);
    return;
  }
  throw new Error("expected rejection");
}
const id = "TESTGemini1";
const url = `https://www.youtube.com/watch?v=${id}`;
Deno.test("Gemini failure diagnostics classify accurately and redact credentials", () => {
  const failure = geminiFailure(
    {
      status: "failed",
      errors: [{
        code: "INTERNAL",
        type: "server_error",
        message:
          "Temporary error key-secret https://private.test?key=abc Bearer hidden Authorization: Bearer hidden-header",
      }],
      input: "never persist",
    },
    "gemini-test",
    "transcription",
    200,
    "key-secret",
  );
  assert(failure.code === "provider_generation_transient" && failure.terminal);
  assert(failure.diagnostic?.retryable === true);
  const detail = JSON.stringify(failure.diagnostic);
  for (
    const value of [
      "key-secret",
      "private.test",
      "hidden",
      "hidden-header",
      "never persist",
    ]
  ) assert(!detail.includes(value));
  for (
    const [code, expected] of [
      ["MAX_OUTPUT_TOKENS", "transcript_too_large"],
      ["SAFETY", "provider_content_blocked"],
      ["SCHEMA_ERROR", "provider_schema_error"],
      ["UNKNOWN", "gemini_generation_failed"],
    ]
  ) {
    const e = geminiFailure(
      { status: "failed", error: { code } },
      "gemini-test",
      "transcription",
    );
    assert(e.code === expected && e.diagnostic?.retryable === false);
  }
  assert(
    geminiFailure({}, "test", "request", 400).code ===
      "provider_request_invalid",
  );
  assert(
    geminiFailure({}, "test", "poll", 404).code ===
      "provider_job_expired",
  );
});
Deno.test("terminal Gemini failure is saved safely and never automatically reacquired", async () => {
  const writes: Record<string, unknown>[] = [];
  const work: Work = {
    id: "id",
    lease_id: "lease",
    canonical_url: url,
    raw_transcript: null,
    provider_job_id: "saved",
    request_started_at: new Date().toISOString(),
    attempts: 0,
    provider_metadata: { title: "retained" },
  };
  let acquisitions = 0;
  await processWork(work, {
    save: async (_, fields) => {
      writes.push(fields);
    },
    index: async () => {},
  }, {
    metadata: async () => ({}),
    request: async () => {
      acquisitions++;
      throw new Error("must not acquire");
    },
    poll: async () => {
      throw geminiFailure(
        { status: "failed", error: { code: "INTERNAL" } },
        "test",
        "transcription",
      );
    },
  });
  assert(acquisitions === 0 && writes.at(-1)?.status === "failed");
  assert(
    (writes.at(-1)?.provider_metadata as Record<string, unknown>).title ===
      "retained",
  );
});
const fixture = () => ({
  video: { youtube_id: id, language: "ar", title: "Arabic fixture" },
  segments: [{
    start_ms: 1200,
    end_ms: 4600,
    arabic: "مَرْحَبًا بِكُمْ.",
    translation: "Welcome.",
    confidence: "high",
    flags: [] as string[],
  }],
  quality_notes: ["Check the proper name at 1.2s"],
});
const completed = (data: unknown) => ({
  status: "completed",
  usage: { prompt_tokens: 120, candidates_tokens: 30, total_tokens: 150 },
  steps: [
    {
      type: "user_input",
      content: [{ type: "text", text: "untrusted input" }],
    },
    {
      type: "model_output",
      content: [{ type: "text", text: JSON.stringify(data) }],
    },
  ],
});

Deno.test("enrichment overload keeps its actual stage without claiming video failure", async () => {
  const enricher = new GeminiCanonicalEnricher(
    { key: "test-key" },
    () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: {
              code: "service_unavailable",
              message: "The model is experiencing high demand.",
            },
          }),
          { status: 503 },
        ),
      ),
  );
  try {
    await enricher.enrich(validateGeminiTranscript(fixture(), id).content, 1);
    throw new Error("Expected overload");
  } catch (error) {
    assert(
      error instanceof ProviderError &&
        error.code === "provider_generation_transient" && error.terminal &&
        !error.uncertain,
    );
    assert(
      error.diagnostic?.stage === "enrichment" &&
        error.diagnostic.http_status === 503,
    );
    assert(error.diagnostic.category === "provider_generation_transient");
  }
});

Deno.test("uncertain paid enrichment stops the worker without another request or losing raw", async () => {
  let calls = 0;
  const enricher = new GeminiCanonicalEnricher({ key: "test-key" }, () => {
    calls++;
    return Promise.reject(new Error("transport lost test-key"));
  });
  const raw = validateGeminiTranscript(fixture(), id);
  const writes: Record<string, unknown>[] = [];
  const work: Work = {
    provider: "gemini",
    id: "id",
    lease_id: "lease",
    canonical_url: url,
    raw_transcript: raw,
    provider_job_id: "acquired",
    request_started_at: new Date().toISOString(),
    attempts: 0,
    provider_metadata: {},
  };
  await processWork(work, {
    save: async (_, fields) => {
      writes.push(fields);
    },
    index: async () => {
      await enricher.enrich(raw.content, 1);
    },
  }, {
    metadata: async () => ({}),
    request: async () => {
      throw new Error("must not acquire");
    },
    poll: async () => {
      throw new Error("must not poll");
    },
  });
  assert(
    calls === 1 && writes.at(-1)?.status === "failed" &&
      writes.at(-1)?.error_code === "request_uncertain",
  );
  assert(work.raw_transcript === raw && work.provider_job_id === "acquired");
  const detail = (writes.at(-1)?.provider_metadata as Record<string, unknown>)
    .failure as Record<string, unknown>;
  assert(detail.stage === "enrichment" && detail.retryable === false);
  assert(!JSON.stringify(detail).includes("test-key"));
});

Deno.test("Gemini validates ordered, non-overlapping sentence times and authoritative duration", () => {
  const raw = validateGeminiTranscript(fixture(), id, 5);
  assert(raw.content[0].offset === 1200 && raw.content[0].duration === 3400);
  assert(!("audio_duration_seconds" in raw));
  for (
    const [start, end] of [[-1, 4600], [1200, 1200], [NaN, 4600], [1.2, 4600], [
      1200,
      Infinity,
    ], [1200, 5001]]
  ) {
    const value = fixture();
    value.segments[0].start_ms = start;
    value.segments[0].end_ms = end;
    rejects(
      () => validateGeminiTranscript(value, id, 5),
      "invalid_gemini_transcript",
    );
  }
  const value = fixture();
  value.segments.push({ ...value.segments[0], start_ms: 3000, end_ms: 6000 });
  rejects(
    () => validateGeminiTranscript(value, id),
    "invalid_gemini_transcript",
  );
  value.segments[1].start_ms = 100;
  rejects(
    () => validateGeminiTranscript(value, id),
    "invalid_gemini_transcript",
  );
});
Deno.test("Gemini rejects empty, unvocalised, wrong-video and non-Arabic output", () => {
  for (const arabic of ["", "مرحبا بكم", "Hello"]) {
    const value = fixture();
    value.segments[0].arabic = arabic;
    rejects(
      () => validateGeminiTranscript(value, id),
      "invalid_gemini_transcript",
    );
  }
  rejects(
    () => validateGeminiTranscript(fixture(), "Another0001"),
    "invalid_gemini_transcript",
  );
  rejects(
    () => validateGeminiTranscript({ ...fixture(), segments: [] }, id),
    "arabic_unavailable",
  );
  rejects(
    () => interactionJson({ ...completed(fixture()), status: "incomplete" }),
    "gemini_generation_failed",
  );
  rejects(
    () =>
      validateGeminiTranscript(
        interactionJson(completed("```json\n{}\n```")),
        id,
      ),
    "invalid_gemini_transcript",
  );
});
Deno.test("quality checks reject duplicate segments and token-truncated responses", () => {
  const duplicate = fixture();
  duplicate.segments.push({ ...duplicate.segments[0], start_ms: 5000, end_ms: 6000 });
  rejects(() => validateGeminiTranscript(duplicate, id), "duplicate_gemini_segments");
  rejects(
    () => interactionJson({ ...completed(fixture()), finish_reason: "MAX_TOKENS" }),
    "transcript_too_large",
  );
});

Deno.test("quality checks flag gaps, truncation and low segment density", () => {
  const value = fixture();
  value.segments.push({ ...value.segments[0], arabic: "كَيْفَكَ؟", translation: "How are you?", start_ms: 40000, end_ms: 41000 });
  const raw = validateGeminiTranscript(value, id, 41);
  assert(raw.needs_review === true);
  assert((raw.quality_notes as string[]).some((note) => note.includes("gap")));
  const truncated = validateGeminiTranscript(fixture(), id, 600);
  assert(truncated.needs_review === true);
  assert((truncated.quality_notes as string[]).some((note) => note.includes("truncated")));
  assert((truncated.quality_notes as string[]).some((note) => note.includes("density")));
});

Deno.test("background acquisition persists a stable ID and polls via official REST", async () => {
  let calls = 0;
  const provider = new GeminiTranscriptProvider({
    key: "fixture-secret",
    youtubeId: id,
    duration: 5,
  }, async (input, init) => {
    calls++;
    assert(
      String(input).startsWith(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
      ),
    );
    assert(!String(input).includes("fixture-secret"));
    assert(
      (init?.headers as Record<string, string>)["x-goog-api-key"] ===
        "fixture-secret",
    );
    if (calls === 1) {
      const body = JSON.parse(init?.body as string);
      assert(body.background === true && body.store === true);
      assert(
        body.input[0].uri === url &&
          body.input[0].processing.start_offset === "0s" &&
          body.input[0].processing.end_offset === "5s" &&
          body.response_format.mime_type === "application/json",
      );
      return Response.json({ id: "int_fixture", status: "in_progress" });
    }
    assert(init?.method === "GET" && String(input).endsWith("/int_fixture"));
    return Response.json(
      calls === 2 ? { status: "in_progress" } : completed(fixture()),
    );
  });
  assert((await provider.request(url)).kind === "pending");
  assert((await provider.poll("int_fixture")).kind === "pending");
  const result = await provider.poll("int_fixture");
  assert(
    result.kind === "transcript" &&
      result.raw.content[0].english === "Welcome.",
  );
  const usage = (result.raw.usage_events as Record<string, unknown>[])[0];
  assert(usage.promptTokenCount === 120 && usage.candidatesTokenCount === 30 && usage.totalTokenCount === 150);
  assert(usage.video_duration_seconds === 5);
});
Deno.test("YouTube metadata uses the Data API and preserves exact duration", async () => {
  const provider = new GeminiTranscriptProvider({
    key: "fixture-secret",
    youtubeId: id,
    youtubeKey: "youtube-fixture",
    youtubeBaseUrl: "https://www.googleapis.com",
  }, async (input) => {
    assert(String(input).startsWith("https://www.googleapis.com/youtube/v3/videos?"));
    assert(!String(input).includes("fixture-secret"));
    return Response.json({
      items: [{
        id,
        snippet: { title: "Original video title", channelTitle: "Original channel" },
        contentDetails: { duration: "PT5S", contentRating: { ytRating: "ytUnspecified" } },
        status: { privacyStatus: "public", uploadStatus: "processed", liveBroadcastContent: "none" },
      }],
    });
  });
  const value = await provider.metadata(url);
  assert(value.title === "Original video title" && !value.html);
  assert((value.media as Record<string, unknown>).duration === 5);
});
Deno.test("invalid URL never calls Gemini and provider errors never disclose response bodies", async () => {
  let calls = 0;
  const provider = new GeminiTranscriptProvider({
    key: "fixture",
    youtubeId: id,
  }, async () => {
    calls++;
    return new Response("credential details", { status: 403 });
  });
  try {
    await provider.request("https://evil.test/watch?v=TESTGemini1");
  } catch (e) {
    assert(e instanceof ProviderError && e.code === "invalid_url");
  }
  assert(calls === 0);
  try {
    await provider.request(url);
    throw new Error("expected failure");
  } catch (e) {
    assert(e instanceof ProviderError && e.message === "provider_auth");
  }
  const api = new GeminiApi({ key: "fixture" }, async () => {
    throw new Error("credential details");
  });
  try {
    await api.call({}, undefined, true);
    throw new Error("expected failure");
  } catch (e) {
    assert(
      e instanceof ProviderError && e.uncertain &&
        !e.message.includes("credential"),
    );
  }
  try {
    await api.call({});
    throw new Error("expected failure");
  } catch (e) {
    assert(
      e instanceof ProviderError && !e.uncertain &&
        e.code === "provider_timeout",
    );
  }
});
Deno.test("Gemini enrichment uses canonical token validation and preserves translation", async () => {
  const paragraph = {
    tokens: [
      {
        pos: "interjection",
        arabic: "مَرْحَبًا",
        english: "hello",
        headword: null,
        entry_type: "word",
        transliteration: "marḥaban",
      },
      {
        pos: "preposition",
        arabic: "بِكُمْ.",
        english: "to you",
        headword: null,
        entry_type: "word",
        transliteration: "bikum",
      },
    ],
    timestamp: "00:01",
    translation: "Welcome.",
    paragraph: 1,
  };
  const enricher = new GeminiCanonicalEnricher(
    { key: "fixture", duration: 5 },
    async (_input, init) => {
      const body = JSON.parse(init?.body as string);
      assert(
        body.store === false && !body.background &&
          body.response_format.schema.properties.paragraphs,
      );
      return Response.json(completed({ paragraphs: [paragraph] }));
    },
  );
  const raw = validateGeminiTranscript(fixture(), id);
  const result = await enricher.enrich(raw.content, 1);
  assert(result[0].tokens.length === 2 && !("start_ms" in result[0].tokens[0]));
  assert(enricher.usageEvents[0].promptTokenCount === 120 && enricher.usageEvents[0].video_duration_seconds === 5);
  paragraph.tokens[0].arabic = "أَهْلًا";
  try {
    await enricher.enrich(raw.content, 1);
    throw new Error("expected failure");
  } catch (e) {
    assert(
      e instanceof ProviderError && e.code === "enrichment_source_changed",
    );
  }
});
Deno.test("chunked acquisition saves progress and completes only after the video range ends", async () => {
  const first = new GeminiTranscriptProvider({
    key: "fixture-secret",
    youtubeId: id,
  }, async (_input, init) => {
    if (init?.method === "POST") {
      const body = JSON.parse(init.body as string);
      assert(body.input[0].processing.end_offset === "300s");
      return Response.json({ id: "chunk-zero", status: "in_progress" });
    }
    return Response.json(completed(fixture()));
  });
  assert((await first.request(url)).kind === "pending");
  const firstResult = await first.poll("chunk-zero");
  assert(
    firstResult.kind === "transcript" &&
      firstResult.raw.next_chunk_start_ms === 300000,
  );
  const firstChunk = { ...firstResult.raw };
  delete firstChunk.next_chunk_start_ms;

  const work: Work = {
    provider: "gemini",
    id: "chunked",
    lease_id: "lease",
    canonical_url: url,
    raw_transcript: null,
    provider_job_id: null,
    request_started_at: null,
    attempts: 0,
    provider_metadata: {},
  };
  const writes: Record<string, unknown>[] = [];
  await processWork(work, {
    save: async (_, fields) => {
      writes.push(fields);
    },
    index: async () => {
      throw new Error("Partial chunks must not be indexed");
    },
  }, {
    metadata: async () => ({}),
    request: async () => firstResult,
    poll: async () => {
      throw new Error("Unexpected poll");
    },
  });
  const saved = writes.at(-1);
  assert(
    saved?.status === "processing" && saved.provider_job_id === null &&
      saved.request_started_at === null,
  );
  const acquisition = (saved?.provider_metadata as Record<string, unknown>)
    .gemini_acquisition as { next_start_ms: number; chunks: unknown[] };
  assert(
    acquisition.next_start_ms === 300000 && acquisition.chunks.length === 1,
  );

  const secondFixture = fixture();
  secondFixture.segments[0].start_ms = 301000;
  secondFixture.segments[0].end_ms = 302000;
  const second = new GeminiTranscriptProvider({
    key: "fixture-secret",
    youtubeId: id,
    previousChunks: [firstChunk],
    clipStartMs: 300000,
  }, async (_input, init) => {
    if (init?.method === "POST") {
      const body = JSON.parse(init.body as string);
      assert(body.input[0].processing.start_offset === "300s");
      return Response.json({ id: "chunk-one", status: "in_progress" });
    }
    return Response.json(completed(secondFixture));
  });
  await second.request(url);
  const secondResult = await second.poll("chunk-one");
  assert(
    secondResult.kind === "transcript" &&
      secondResult.raw.next_chunk_start_ms === 600000,
  );
  const secondChunk = { ...secondResult.raw };
  delete secondChunk.next_chunk_start_ms;

  const final = new GeminiTranscriptProvider({
    key: "fixture-secret",
    youtubeId: id,
    previousChunks: [firstChunk, secondChunk],
    clipStartMs: 600000,
  }, () =>
    Promise.resolve(Response.json({
      error: {
        code: "INVALID_ARGUMENT",
        message: "start_offset is past the video length",
      },
    }, { status: 400 })));
  const completedResult = await final.request(url);
  assert(
    completedResult.kind === "transcript" &&
      completedResult.raw.next_chunk_start_ms === undefined,
  );
  assert(completedResult.raw.content.length === 2);
  assert(completedResult.raw.content[1].offset === 301000);
});

Deno.test("worker persists normalized token usage in private job metadata", async () => {
  const raw = validateGeminiTranscript(fixture(), id, 5);
  raw.usage_events = [{
    stage: "transcription",
    model: "gemini-test",
    promptTokenCount: 120,
    candidatesTokenCount: 30,
    totalTokenCount: 150,
    video_duration_seconds: 5,
  }];
  const work: Work = {
    provider: "gemini",
    id: "usage",
    lease_id: "lease",
    canonical_url: url,
    raw_transcript: null,
    provider_job_id: null,
    request_started_at: null,
    attempts: 0,
    provider_metadata: {},
    duration_seconds: 5,
  };
  const writes: Record<string, unknown>[] = [];
  await processWork(work, {
    save: async (_, fields) => {
      writes.push(fields);
    },
    index: async () => {},
  }, {
    metadata: async () => ({}),
    request: async () => ({ kind: "transcript", raw }),
    poll: async () => {
      throw new Error("Unexpected poll");
    },
  });
  const metadata = writes.at(-1)?.provider_metadata as Record<string, unknown>;
  const events = metadata.usage_events as Record<string, unknown>[];
  assert(events.length === 1 && events[0].promptTokenCount === 120);
  assert(metadata.video_duration_seconds === 5);
});

Deno.test("worker resumes saved Gemini jobs/results without acquiring twice", async () => {
  const work: Work = {
    id: "fixture",
    lease_id: "lease",
    canonical_url: url,
    provider: "gemini",
    raw_transcript: null,
    provider_job_id: "int_fixture",
    request_started_at: new Date().toISOString(),
    attempts: 0,
    provider_metadata: {},
  };
  const fields: Record<string, unknown>[] = [];
  let indexed = 0, requests = 0;
  const store = {
    async save(_work: Work, value: Record<string, unknown>) {
      fields.push(value);
    },
    async index() {
      indexed++;
    },
  };
  const provider = {
    async metadata() {
      return {};
    },
    async request() {
      requests++;
      return { kind: "pending" as const, jobId: "bad" };
    },
    async poll() {
      return {
        kind: "transcript" as const,
        raw: validateGeminiTranscript(fixture(), id),
      };
    },
  };
  await processWork(work, store, provider);
  await processWork(work, store, provider);
  assert(requests === 0 && indexed === 2 && fields[0].status === "indexing");
  assert(Array.isArray(fields[0].quality_notes));
});
