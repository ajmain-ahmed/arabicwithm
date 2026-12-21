// deno-lint-ignore-file require-await
import {
  pairTranslation,
  processTranslation,
  type TranslationStore,
  type TranslationWork,
} from "./translation.ts";
import { ProviderError, SupadataTranscriptProvider } from "./provider.ts";
const assert = (v: unknown) => {
  if (!v) throw new Error("assertion failed");
};
const segments = [{
  id: 7,
  start_seconds: 10,
  end_seconds: 12,
  original_text: "مرحبا",
  english_text: null,
}, {
  id: 8,
  start_seconds: 12,
  end_seconds: 15,
  original_text: "أهلا",
  english_text: null,
}];
const raw = {
  lang: "en",
  content: [{ text: "Welcome", offset: 12000, duration: 3000 }, {
    text: "Hello",
    offset: 10000,
    duration: 2000,
  }],
};
Deno.test("out-of-order English pairs by actual intervals and stable IDs", () => {
  const pairs = pairTranslation(segments, raw);
  assert(
    pairs.length === 2 && pairs[0].id === 7 && pairs[0].english === "Hello" &&
      pairs[1].english === "Welcome",
  );
  assert(
    pairTranslation(
      [{ ...segments[0], english_text: "Existing" }, segments[1]],
      raw,
    ).length === 1,
  );
});
Deno.test("coarse, ambiguous or incomplete translation never fabricates alignment", () => {
  assert(
    pairTranslation(segments, {
      lang: "en",
      content: [{ text: "Hello Welcome", offset: 10000, duration: 5000 }],
    }).length === 0,
  );
  assert(
    pairTranslation([segments[0], { ...segments[0], id: 9 }], raw).length === 0,
  );
  assert(
    pairTranslation(segments, {
      lang: "en",
      content: [{ text: "Partial", offset: 10500, duration: 500 }],
    }).length === 0,
  );
  const split = {
    lang: "en",
    content: [{ text: "Hello", offset: 10000, duration: 1000 }, {
      text: "there",
      offset: 11000,
      duration: 1000,
    }],
  };
  assert(pairTranslation(segments, split)[0].english === "Hello there");
});
function fixture(rawTranslation: typeof raw | null = null) {
  const work: TranslationWork = {
    transcript_id: "video",
    lease_id: "lease",
    request_started_at: null,
    raw_translation: rawTranslation,
    attempts: 0,
  };
  const saved: Record<string, unknown>[] = [];
  let applied = 0, requested = 0;
  const store: TranslationStore = {
    async save(_, f) {
      saved.push(f);
    },
    async apply(_, p) {
      assert(p[0].id === 7);
      applied++;
    },
  };
  const provider = {
    async translate() {
      requested++;
      return raw;
    },
  };
  return {
    work,
    saved,
    store,
    provider,
    counts: () => ({ applied, requested }),
  };
}
Deno.test("translation saved before apply; retries reuse durable result", async () => {
  const f = fixture();
  await processTranslation(f.work, "url", segments, f.store, f.provider);
  assert(
    f.saved[0].request_started_at && f.saved[1].raw_translation &&
      f.counts().requested === 1 && f.counts().applied === 1,
  );
  const retry = fixture(raw);
  await processTranslation(
    retry.work,
    "url",
    segments,
    retry.store,
    retry.provider,
  );
  assert(retry.counts().requested === 0 && retry.counts().applied === 1);
});
Deno.test("uncertain requests and unavailable plans do not repeatedly charge", async () => {
  const f = fixture();
  f.work.request_started_at = "2026-01-01";
  await processTranslation(f.work, "url", segments, f.store, f.provider);
  assert(
    f.counts().requested === 0 && f.saved.at(-1)?.status === "unavailable",
  );
  const g = fixture();
  await processTranslation(g.work, "url", segments, g.store, {
    async translate() {
      throw new ProviderError("provider_upgrade_required");
    },
  });
  assert(
    g.saved.at(-1)?.error_code === "provider_upgrade_required" &&
      g.saved.at(-1)?.status === "unavailable",
  );
});
Deno.test("Supadata uses translation endpoint; Arabic extraction is never called", async () => {
  let path = "";
  const p = new SupadataTranscriptProvider("server-only", async (url) => {
    path = String(url);
    return new Response(JSON.stringify(raw));
  });
  await p.translate("https://youtu.be/Dgj9fQYbCZY");
  assert(
    path.includes("/youtube/transcript/translate?") &&
      path.includes("lang=en") && path.includes("text=false"),
  );
});
