// Mock HTTP only; no provider credentials or billable calls.
// deno-lint-ignore-file require-await
import { GladiaTranscriptProvider, normaliseGladia } from "./gladia.ts";
import { ProviderError } from "./provider.ts";
import { processWork, type Work, type WorkStore } from "./worker.ts";

function assert(value: unknown): void {
  if (!value) throw new Error("assertion failed");
}
const jobId = "12345678-1234-1234-1234-123456789012";
const url = "https://youtu.be/GladiaTest1";
const utterance = (text: string, start: number, language = "ar") => ({
  text,
  start,
  end: start + 2.5,
  language,
  channel: 0,
  confidence: 0.9,
  words: [],
});
const response = () => ({
  id: jobId,
  status: "done",
  result: {
    metadata: {
      audio_duration: 20,
      transcription_time: 3,
      billing_time: 20,
      number_of_distinct_channels: 1,
    },
    transcription: {
      utterances: [
        utterance("العربية جميلة", 10),
        utterance("تعلم العربية", 1.2),
      ],
    },
    translation: {
      success: true,
      error: null,
      is_empty: false,
      exec_time: 1,
      results: [{
        languages: ["en"],
        error: null,
        utterances: [
          utterance("Learn Arabic", 1.2, "en"),
          utterance("Arabic is beautiful", 10, "en"),
        ],
      }],
    },
  },
});
const work = (): Work => ({
  id: "video",
  lease_id: "lease",
  canonical_url: url,
  raw_transcript: null,
  provider_job_id: null,
  request_started_at: null,
  attempts: 0,
  provider_metadata: {},
  provider: "gladia",
});
function store() {
  const writes: Record<string, unknown>[] = [];
  let indexed = 0;
  const value: WorkStore = {
    async save(_work, fields) {
      writes.push(fields);
    },
    async index() {
      indexed++;
    },
  };
  return {
    value,
    writes,
    get indexed() {
      return indexed;
    },
  };
}

Deno.test("Gladia normalises seconds and pairs English by boundaries, not response order", () => {
  const raw = normaliseGladia(response());
  assert(raw.content[0].offset === 10000 && raw.content[0].duration === 2500);
  assert(
    raw.content[0].english === "Arabic is beautiful" &&
      raw.content[1].english === "Learn Arabic",
  );
  assert(
    raw.audio_duration_seconds === 20 && raw.provider_response !== undefined,
  );
});
Deno.test("Gladia never guesses English for changed or ambiguous utterance boundaries", () => {
  const input = response();
  input.result.translation.results[0].utterances[0].end = 8;
  input.result.translation.results[0].utterances.push(
    utterance("Duplicate", 10, "en"),
  );
  assert(normaliseGladia(input).content.every((c) => c.english === undefined));
});
Deno.test("Gladia addon failure preserves Arabic without an automatic paid translation fallback", () => {
  const input = response();
  input.result.translation.success = false;
  const raw = normaliseGladia(input);
  assert(
    raw.content.length === 2 &&
      raw.content.every((c) => c.english === undefined),
  );
});
Deno.test("Gladia rejects malformed timing, non-Arabic and empty transcription", () => {
  for (
    const mutate of [
      (x: ReturnType<typeof response>) => {
        x.result.transcription.utterances[0].start = NaN;
      },
      (x: ReturnType<typeof response>) => {
        x.result.transcription.utterances[0].end = -1;
      },
      (x: ReturnType<typeof response>) => {
        x.result.transcription.utterances[0].language = "en";
      },
      (x: ReturnType<typeof response>) => {
        x.result.transcription.utterances = [];
      },
    ]
  ) {
    const input = response();
    mutate(input);
    try {
      normaliseGladia(input);
      throw new Error("expected rejection");
    } catch (error) {
      assert(error instanceof ProviderError && error.terminal);
    }
  }
});
Deno.test("Gladia creates one async Arabic plus English job and polls fixed official endpoint", async () => {
  let posts = 0;
  let gets = 0;
  let permits = 0;
  const provider = new GladiaTranscriptProvider("", async () => {
    permits++;
    return true;
  }, async (input, init) => {
    if (init?.method === "POST") {
      assert(init.redirect === "error");
      posts++;
      assert(String(input) === "https://api.gladia.io/v2/pre-recorded");
      const payload = JSON.parse(String(init.body));
      assert(
        payload.audio_url === "https://www.youtube.com/watch?v=GladiaTest1",
      );
      assert(
        payload.language_config.languages[0] === "ar" &&
          payload.translation_config.target_languages[0] === "en",
      );
      assert(
        payload.translation_config.match_original_utterances === true &&
          payload.translation_config.model === "base",
      );
      assert(
        payload.diarization === false && payload.callback === false &&
          !payload.audio_to_llm && !payload.summarization,
      );
      return Response.json({
        id: jobId,
        result_url: "https://untrusted.invalid/credentials",
      }, { status: 201 });
    }
    gets++;
    assert(String(input) === `https://api.gladia.io/v2/pre-recorded/${jobId}`);
    return Response.json(
      gets === 1 ? { id: jobId, status: "processing" } : response(),
    );
  });
  assert((await provider.request(url)).kind === "pending");
  assert((await provider.poll(jobId)).kind === "pending");
  assert((await provider.poll(jobId)).kind === "transcript");
  assert(posts === 1 && gets === 2 && permits === 1);
});
Deno.test("Gladia paid acquisition is blocked before HTTP when database denies permission", async () => {
  let calls = 0;
  const provider = new GladiaTranscriptProvider(
    "",
    async () => false,
    async () => {
      calls++;
      return Response.json({});
    },
  );
  const s = store();
  await processWork(work(), s.value, provider);
  assert(
    calls === 0 && s.writes.at(-1)?.status === "failed" &&
      s.writes.at(-1)?.error_code === "gladia_experiment_locked",
  );
});
Deno.test("Gladia uncertain acceptance never causes a second POST", async () => {
  let calls = 0;
  const provider = new GladiaTranscriptProvider(
    "",
    async () => true,
    async () => {
      calls++;
      throw new Error("network lost");
    },
  );
  const s = store();
  const item = work();
  await processWork(item, s.value, provider);
  assert(
    s.writes.at(-1)?.error_code === "request_uncertain" &&
      s.writes.at(-1)?.status === "failed",
  );
  item.request_started_at = new Date().toISOString();
  await processWork(item, s.value, provider);
  assert(calls === 1);
});
Deno.test("Gladia saved job retries GET, persists raw before index and saved raw avoids HTTP", async () => {
  let calls = 0;
  const provider = new GladiaTranscriptProvider("", async () => {
    throw new Error("must not acquire");
  }, async (_input, init) => {
    calls++;
    assert(init?.method === "GET");
    return calls === 1
      ? new Response("", { status: 503 })
      : Response.json(response());
  });
  const item = work();
  item.provider_job_id = jobId;
  item.request_started_at = new Date().toISOString();
  const s = store();
  await processWork(item, s.value, provider);
  assert(s.writes.at(-1)?.status === "processing");
  await processWork(item, s.value, provider);
  assert(s.writes.at(-1)?.raw_transcript && s.indexed === 1);
  await processWork(item, s.value, provider);
  assert(calls === 2 && s.indexed === 2);
});
Deno.test("Gladia polls stop after job age bound or terminal provider error", async () => {
  let calls = 0;
  const provider = new GladiaTranscriptProvider(
    "",
    async () => true,
    async () => {
      calls++;
      return Response.json({ id: jobId, status: "error" });
    },
  );
  const item = work();
  item.provider_job_id = jobId;
  item.request_started_at = new Date(Date.now() - 31 * 60 * 1000).toISOString();
  const s = store();
  await processWork(item, s.value, provider);
  assert(calls === 0 && s.writes.at(-1)?.error_code === "provider_job_expired");
  item.request_started_at = new Date().toISOString();
  await processWork(item, s.value, provider);
  assert(
    s.writes.at(-1)?.status === "failed" &&
      s.writes.at(-1)?.error_code === "transcript_unavailable",
  );
});
Deno.test("Gladia refuses arbitrary poll identifiers and malformed accepted IDs", async () => {
  let calls = 0;
  const provider = new GladiaTranscriptProvider(
    "",
    async () => true,
    async () => {
      calls++;
      return Response.json({ id: "bad" });
    },
  );
  try {
    await provider.poll("../credentials");
    throw new Error("expected rejection");
  } catch (error) {
    assert(error instanceof ProviderError);
  }
  assert(calls === 0);
  try {
    await provider.request(url);
    throw new Error("expected rejection");
  } catch (error) {
    assert(error instanceof ProviderError && error.uncertain);
  }
});
