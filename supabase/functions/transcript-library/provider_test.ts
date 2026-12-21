// Mock async interfaces resolve immediately; no real I/O is performed here.
// deno-lint-ignore-file require-await
import {
  parseProviderResult,
  parseYouTubeUrl,
  ProviderError,
  SupadataTranscriptProvider,
} from "./provider.ts";
import { processWork, type Work, type WorkStore } from "./worker.ts";

function assert(value: unknown, message = "assertion failed"): asserts value {
  if (!value) throw new Error(message);
}
const transcript = {
  content: [{ text: "اِسْتَطَاعَ أحمد", offset: 1000, duration: 2000 }],
  lang: "ar",
};
const urls = [
  "https://youtube.com/watch?v=dQw4w9WgXcQ&t=10",
  "https://youtu.be/dQw4w9WgXcQ?si=abc",
  "https://m.youtube.com/shorts/dQw4w9WgXcQ",
  "youtube.com/embed/dQw4w9WgXcQ",
];
Deno.test("YouTube URLs share one canonical ID", () => {
  for (const url of urls) assert(parseYouTubeUrl(url).id === "dQw4w9WgXcQ");
  for (
    const url of [
      "https://youtube.com.evil.org/watch?v=dQw4w9WgXcQ",
      "https://evil.org/dQw4w9WgXcQ",
      "https://youtu.be/short",
      "https://user@youtube.com/watch?v=dQw4w9WgXcQ",
      "ftp://youtube.com/watch?v=dQw4w9WgXcQ",
    ]
  ) {
    let failed = false;
    try {
      parseYouTubeUrl(url);
    } catch {
      failed = true;
    }
    assert(failed);
  }
});
Deno.test("provider parses synchronous, asynchronous and both job result shapes", () => {
  assert(parseProviderResult(transcript).kind === "transcript");
  assert(parseProviderResult({ jobId: "job" }).kind === "pending");
  assert(parseProviderResult({ status: "active" }, "job").kind === "pending");
  assert(
    parseProviderResult({ status: "completed", result: transcript }, "job")
      .kind === "transcript",
  );
  assert(
    parseProviderResult({ status: "completed", ...transcript }, "job").kind ===
      "transcript",
  );
});
Deno.test("malformed responses are rejected", () => {
  for (
    const value of [null, {}, { content: "plain text" }, { content: [] }, {
      content: [{ text: "x", offset: -1, duration: 2 }],
    }, { status: "failed" }]
  ) {
    let failed = false;
    try {
      parseProviderResult(value);
    } catch {
      failed = true;
    }
    assert(failed);
  }
});
Deno.test("HTTP failure and uncertain timeout are classified", async () => {
  for (const status of [401, 404, 429, 500]) {
    const provider = new SupadataTranscriptProvider(
      "test",
      async () => new Response("{}", { status }),
    );
    try {
      await provider.request(urls[0]);
      throw new Error("expected failure");
    } catch (e) {
      assert(e instanceof ProviderError);
      assert(e.uncertain === (status === 500));
    }
  }
  const provider = new SupadataTranscriptProvider(
    "test",
    () => Promise.reject(new Error("timeout")),
  );
  try {
    await provider.request(urls[0]);
    throw new Error("expected failure");
  } catch (e) {
    assert(e instanceof ProviderError && e.uncertain);
  }
});
function fixture(raw: unknown = null, job: string | null = null) {
  const work: Work = {
    id: "video",
    lease_id: "lease",
    canonical_url: urls[0],
    raw_transcript: raw,
    provider_job_id: job,
    request_started_at: null,
    attempts: 0,
    provider_metadata: {},
  };
  const writes: Record<string, unknown>[] = [];
  let requests = 0, polls = 0, indexes = 0;
  const store: WorkStore = {
    async save(_w, fields) {
      writes.push(fields);
    },
    async index() {
      indexes++;
    },
  };
  const provider = {
    async metadata() {
      return {};
    },
    async request() {
      requests++;
      return { kind: "transcript" as const, raw: transcript };
    },
    async poll() {
      polls++;
      return { kind: "transcript" as const, raw: transcript };
    },
  };
  return {
    work,
    writes,
    store,
    provider,
    get requests() {
      return requests;
    },
    get polls() {
      return polls;
    },
    get indexes() {
      return indexes;
    },
  };
}
Deno.test("raw is durably saved before indexing", async () => {
  const f = fixture();
  f.store.index = async () =>
    assert(f.writes.some((w) => w.raw_transcript === transcript));
  await processWork(f.work, f.store, f.provider);
  assert(f.requests === 1);
});
Deno.test("indexing failure and retry do not request transcript again", async () => {
  const f = fixture();
  f.store.index = () => Promise.reject(new Error("index failed"));
  await processWork(f.work, f.store, f.provider);
  assert(
    f.work.raw_transcript === transcript &&
      f.writes.at(-1)?.status === "indexing",
  );
  f.store.index = async () => {};
  await processWork(f.work, f.store, f.provider);
  assert(f.requests === 1);
});
Deno.test("saved raw bypasses provider completely", async () => {
  const f = fixture(transcript);
  await processWork(f.work, f.store, f.provider);
  assert(f.requests === 0 && f.polls === 0 && f.indexes === 1);
});
Deno.test("saved asynchronous job is polled without new paid request", async () => {
  const f = fixture(null, "job");
  await processWork(f.work, f.store, f.provider);
  assert(f.requests === 0 && f.polls === 1);
});
Deno.test("pending response persists job before releasing lease", async () => {
  const f = fixture();
  await processWork(f.work, f.store, {
    ...f.provider,
    async request() {
      return { kind: "pending", jobId: "job" };
    },
  });
  assert(
    f.writes.at(-1)?.provider_job_id === "job" &&
      f.writes.at(-1)?.lease_id === null && f.indexes === 0,
  );
});
Deno.test("ambiguous acquisition is never automatically repeated", async () => {
  const f = fixture();
  f.work.request_started_at = "2026-10-03T00:00:00Z";
  await processWork(f.work, f.store, f.provider);
  assert(
    f.requests === 0 && f.writes.at(-1)?.error_code === "request_uncertain",
  );
});
Deno.test("provider poll failure keeps existing job", async () => {
  const f = fixture(null, "job");
  await processWork(f.work, f.store, {
    ...f.provider,
    poll() {
      throw new ProviderError("provider_timeout");
    },
  });
  assert(
    f.requests === 0 && f.writes.at(-1)?.status === "processing" &&
      !("provider_job_id" in f.writes.at(-1)!),
  );
});
