import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { MEMBERSHIP_ENABLED } from '../_shared/membership.ts';
import {
  parseYouTubeUrl,
  ProviderError,
  SupadataTranscriptProvider,
} from "./provider.ts";
import { processWork, usageFields, type Work, type WorkStore } from "./worker.ts";
import { GladiaTranscriptProvider } from "./gladia.ts";
import { CanonicalEnricher, enrichNextBatch } from "./canonical.ts";
import {
  DEFAULT_GEMINI_TRANSCRIPT_MODEL,
  GEMINI_TRANSCRIPT_PROMPT_VERSION,
  type GeminiAcquisitionState,
  GeminiApi,
  GeminiCanonicalEnricher,
  geminiFailure,
  GeminiTranscriptProvider,
} from "./gemini.ts";
import {
  processTranslation,
  type TranslationSegment,
  type TranslationStore,
  type TranslationWork,
} from "./translation.ts";

import { guestToken, isGuestBearer, privateHash, statusIds } from "./guest.ts";
import { handleGrammarAnalysis } from "./grammar-analysis.ts";
import { getYouTubeVideoMetadata, YouTubeMetadataError } from "./youtube.ts";

declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const publicColumns =
  "id,youtube_id,canonical_url,title,channel,thumbnail,duration_seconds,status,error_code";

async function providerKey(admin: SupabaseClient) {
  const environmentKey = Deno.env.get("SUPADATA_API_KEY");
  if (environmentKey) return environmentKey;
  const { data, error } = await admin.rpc("transcript_provider_key");
  if (error) throw new Error("provider_configuration_unavailable");
  return typeof data === "string" && data ? data : undefined;
}

Deno.serve(async (request) => {
  if (new URL(request.url).pathname.endsWith("/grammar-analysis")) {
    return handleGrammarAnalysis(request, {
      token: Deno.env.get("CONTENT_ANALYSIS_TOKEN"),
      openAIKey: Deno.env.get("OPENAI_API_KEY"),
      model: Deno.env.get("CONTENT_ANALYSIS_MODEL"),
    });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: cors });
  }
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  try {
    if (Number(request.headers.get("content-length") ?? 0) > 4096) {
      return json({ error: "invalid_request" }, 400);
    }
    const text = await request.text();
    if (text.length > 4096) return json({ error: "invalid_request" }, 400);
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "invalid_request" }, 400);
    }
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    if (body.action === "work" || body.action === "diagnose") {
      const token = request.headers.get("x-transcript-worker");
      if (!token) return json({ error: "unauthorised" }, 401);
      const { data: allowed, error } = await admin.rpc(
        "transcript_worker_authorised",
        { p_token: token },
      );
      if (error || allowed !== true) {
        return json({ error: "unauthorised" }, 401);
      }
      const enrichmentUrl = Deno.env.get("AWM_ENRICHMENT_WORKER_URL") ??
        "https://www.arabicwithm.com/api/admin/content-enrichment/work";
      if (enrichmentUrl?.startsWith("https://")) {
        EdgeRuntime.waitUntil(
          fetch(enrichmentUrl, {
            method: "POST",
            headers: { "x-transcript-worker": token },
            signal: AbortSignal.timeout(60000),
            redirect: "error",
          }).then((response) => {
            if (!response.ok) {
              console.warn(
                "Content enrichment dispatch failed",
                response.status,
              );
            }
          }).catch(() =>
            console.warn("Content enrichment dispatch unavailable")
          ),
        );
      }
      if (body.action === "diagnose") {
        if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
          return json({ error: "invalid_request" }, 400);
        }
        const { data: item, error: readError } = await admin.from(
          "youtube_transcripts",
        )
          .select(
            "id,provider,status,provider_job_id,generation_model,provider_metadata",
          )
          .eq("id", body.id).single();
        if (
          readError || item.provider !== "gemini" || !item.provider_job_id ||
          item.status !== "failed"
        ) return json({ error: "invalid_request" }, 400);
        const key = Deno.env.get("GEMINI_API_KEY") ?? "";
        const api = new GeminiApi({ key, model: item.generation_model });
        let diagnostic: Record<string, unknown> | undefined;
        try {
          const result = await api.call(undefined, item.provider_job_id);
          diagnostic =
            geminiFailure(result, api.model, "transcription", 200, key)
              .diagnostic;
        } catch (failure) {
          if (failure instanceof ProviderError) diagnostic = failure.diagnostic;
        }
        if (!diagnostic) return json({ error: "diagnostic_unavailable" }, 502);
        const { error: saveError } = await admin.from("youtube_transcripts")
          .update({
            provider_metadata: {
              ...(item.provider_metadata ?? {}),
              failure: diagnostic,
            },
            error_code: diagnostic.category,
          }).eq("id", item.id).eq("provider_job_id", item.provider_job_id).eq(
            "status",
            "failed",
          );
        if (saveError) throw saveError;
        return json({ diagnostic });
      }
      let processed = 0;
      const drainUntil = Date.now() + 45000;
      for (; processed < 6;) {
        const { data, error: claimError } = await admin.rpc(
          "claim_transcript_work",
        );
        if (claimError) throw claimError;
        const work = data?.[0] as Work | undefined;
        if (!work) {
          const { data: jobs, error: translationError } = await admin.rpc(
            "claim_transcript_translation",
          );
          if (translationError) throw translationError;
          const job = jobs?.[0] as TranslationWork | undefined;
          if (!job) return json({ accepted: true, processed });
          const key = await providerKey(admin);
          const translationStore: TranslationStore = {
            async save(item, fields) {
              const { error } = await admin.rpc("save_transcript_translation", {
                p_id: item.transcript_id,
                p_lease: item.lease_id,
                p_fields: fields,
              });
              if (error) throw new Error("translation_persistence_failed");
            },
            async apply(item, pairs) {
              const { error } = await admin.rpc(
                "apply_transcript_translation",
                {
                  p_id: item.transcript_id,
                  p_lease: item.lease_id,
                  p_pairs: pairs,
                },
              );
              if (error) throw new Error("translation_persistence_failed");
            },
          };
          if (!key && !job.raw_translation) {
            await translationStore.save(job, {
              status: "queued",
              error_code: "provider_not_configured",
              release: true,
              next_attempt_at: new Date(Date.now() + 300000).toISOString(),
            });
            return json({ accepted: true });
          }
          const { data: video, error: videoError } = await admin.from(
            "youtube_transcripts",
          )
            .select("canonical_url").eq("id", job.transcript_id).single();
          if (videoError) throw videoError;
          const segments: TranslationSegment[] = [];
          // Supabase caps one response at 1,000 rows; page the saved source.
          for (let offset = 0;; offset += 1000) {
            const { data: page, error } = await admin.from(
              "transcript_segments",
            )
              .select("id,start_seconds,end_seconds,original_text,english_text")
              .eq("transcript_id", job.transcript_id).order("position", {
                ascending: true,
              }).range(offset, offset + 999);
            if (error) throw error;
            segments.push(...page);
            if (page.length < 1000) break;
          }
          await processTranslation(
            job,
            video.canonical_url,
            segments,
            translationStore,
            new SupadataTranscriptProvider(key ?? ""),
          );
          return json({ accepted: true });
        }
        if (work.provider === "gemini" && work.created_by) {
        const { data: premium, error: premiumError } = await admin.rpc(
          "account_has_premium",
          { p_user_id: work.created_by },
        );
        if (premiumError) throw premiumError;
        work.maximum_duration_seconds = !MEMBERSHIP_ENABLED || premium === true ? 720 : 300;
        work.duration_error_code = !MEMBERSHIP_ENABLED || premium === true
          ? "premium_duration_limit"
          : "free_duration_limit";
      }
      const store: WorkStore = {
          async save(item, fields) {
            const { data, error } = await admin.from("youtube_transcripts")
              .update({ ...fields, updated_at: new Date().toISOString() })
              .eq("id", item.id).eq("lease_id", item.lease_id).select("id");
            if (error || !data?.length) throw new Error("persistence_failed");
          },
          async index(item) {
            if (item.provider !== "gemini" && item.website_generation) {
              const { error } = await admin.rpc("index_youtube_transcript", {
                p_id: item.id,
                p_lease: item.lease_id,
              });
              if (error) {
                if (
                  /invalid_timing|malformed_transcript|arabic_unavailable|translated_source_changed/
                    .test(error.message)
                ) {
                  throw new ProviderError(error.message, false, true);
                }
                throw new Error("indexing_failed");
              }
              return;
            }
            const enricher = item.provider === "gemini"
              ? new GeminiCanonicalEnricher({
                key: Deno.env.get("GEMINI_API_KEY") ?? "",
                model: item.generation_model ??
                  Deno.env.get("GEMINI_TRANSCRIPT_MODEL"),
              })
              : new CanonicalEnricher({
                key: Deno.env.get("OPENAI_API_KEY"),
                model: "gpt-6-luna",
              });
            const { paragraphs: canonical, complete, changed, usageEvents } =
              await enrichNextBatch(
                item.raw_transcript,
                item.canonical_transcript,
                enricher,
              );
            if (changed || usageEvents.length) {
              // One bounded batch per lease. Persist completed enrichment before
              // rescheduling, so long videos/retries do not regenerate saved work.
              await store.save(item, {
                ...(changed ? { canonical_transcript: canonical } : {}),
                attempts: 0,
                error_code: null,
                provider_metadata: usageFields(
                  item.provider_metadata as Record<string, unknown> ?? {},
                  { usage_events: usageEvents },
                  item.duration_seconds,
                ),
              });
              item.canonical_transcript = canonical;
            }
            if (!complete) {
              await store.save(item, {
                status: "indexing",
                lease_id: null,
                lease_until: null,
                next_attempt_at: new Date(Date.now() + 1000).toISOString(),
              });
              return;
            }
            const { error } = await admin.rpc("apply_canonical_transcript", {
              p_id: item.id,
              p_lease: item.lease_id,
              p_canonical: canonical,
            });
            if (error) throw new Error("indexing_failed");
          },
        };
        const key = work.provider === "gemini"
          ? Deno.env.get("GEMINI_API_KEY")
          : work.provider === "gladia"
          ? Deno.env.get("GLADIA_API_KEY")
          : await providerKey(admin);
        if (!key && !work.raw_transcript) {
          await store.save(work, {
            status: "queued",
            error_code: "provider_not_configured",
            next_attempt_at: new Date(Date.now() + 300000).toISOString(),
            lease_id: null,
            lease_until: null,
          });
          return json({ accepted: true });
        }
        if (
          work.provider &&
          !["supadata", "gladia", "gemini"].includes(work.provider)
        ) {
          await store.save(work, {
            status: "failed",
            error_code: "unsupported_provider",
            lease_id: null,
            lease_until: null,
          });
          return json({ accepted: true });
        }
        // Persist the selected model before acquisition so later workers keep it.
        if (work.provider === "gemini" && !work.generation_model) {
          work.generation_model =
            Deno.env.get("GEMINI_TRANSCRIPT_MODEL")?.trim() ||
            DEFAULT_GEMINI_TRANSCRIPT_MODEL;
          await store.save(work, {
            generation_model: work.generation_model,
            prompt_version: GEMINI_TRANSCRIPT_PROMPT_VERSION,
          });
        }
        const acquisition =
          (work.provider_metadata as Record<string, unknown> ?? {})
            .gemini_acquisition as GeminiAcquisitionState | undefined;
        const provider = work.provider === "gemini"
          ? new GeminiTranscriptProvider({
            key: key ?? "",
            model: work.generation_model,
            youtubeId: parseYouTubeUrl(work.canonical_url).id,
            duration: work.duration_seconds ?? undefined,
            previousChunks: acquisition?.chunks ?? [],
            clipStartMs: acquisition?.next_start_ms ?? 0,
            youtubeKey: Deno.env.get("YOUTUBE_DATA_API_KEY") ?? "",
            youtubeBaseUrl: Deno.env.get("YOUTUBE_DATA_API_BASE_URL") ?? "https://www.googleapis.com",
          })
          : work.provider === "gladia"
          ? new GladiaTranscriptProvider(key ?? "", async () => {
            const { data, error } = await admin.rpc(
              "authorise_gladia_acquisition",
              { p_id: work.id, p_lease: work.lease_id },
            );
            if (error) {
              throw new ProviderError("gladia_experiment_locked", false, true);
            }
            return data === true;
          })
          : new SupadataTranscriptProvider(key ?? "");
        await processWork(work, store, provider);
        processed++;
        if (Date.now() >= drainUntil) break;
      }
      return json({ accepted: true, processed });
    }
    const bearer = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)
      ?.[1];
    let userId: string | null = null;
    if (!isGuestBearer(bearer, Deno.env.get("SUPABASE_ANON_KEY"))) {
      const { data: { user }, error: authError } = await admin.auth.getUser(
        bearer,
      );
      if (authError || !user) return json({ error: "unauthorised" }, 401);
      userId = user.is_anonymous ? null : user.id;
    }
    const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (body.action === "diagnostic") {
      if (!userId) return json({ error: "unauthorised" }, 401);
      const { data: role } = await admin.from("account_roles").select("role")
        .eq("user_id", userId).maybeSingle();
      if (role?.role !== "admin") return json({ error: "forbidden" }, 403);
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) {
        return json({ error: "invalid_request" }, 400);
      }
      const { data, error } = await admin.from("youtube_transcripts").select(
        "provider_metadata",
      ).eq("id", body.id).single();
      if (error) throw error;
      return json({ diagnostic: data.provider_metadata?.failure ?? null });
    }
    if (body.action === "status") {
      const { data, error } = await admin.rpc("guest_transcript_status", {
        p_capability_hash: await privateHash(guestToken(body), secret),
        p_ids: statusIds(body),
      });
      if (error) throw error;
      return json({ videos: data });
    }
    if (
      body.action !== "submit" || typeof body.url !== "string" ||
      body.url.length > 2048
    ) {
      return json({ error: "invalid_request" }, 400);
    }
    const video = parseYouTubeUrl(body.url);
    // Platform forwarding is a secondary throttle only: the transactional global
    // new-job cap still bounds provider cost if forwarding headers are spoofed.
    const address =
      request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ??
        "unknown";
    const importMetadata = userId
      ? await getYouTubeVideoMetadata(
        video.id,
        Deno.env.get("YOUTUBE_DATA_API_KEY") ?? "",
        fetch,
        Deno.env.get("YOUTUBE_DATA_API_BASE_URL") ?? "https://www.googleapis.com",
      )
      : undefined;
    const { data: id, error } = userId
      ? await admin.rpc("register_gemini_youtube_transcript", {
        p_user: userId,
        p_youtube_id: video.id,
        p_source_url: body.url.trim(),
        p_duration_seconds: importMetadata!.durationSeconds,
        p_metadata: importMetadata!.providerMetadata,
      })
      : await admin.rpc("register_guest_transcript", {
        p_subject: await privateHash(`ip:${address}`, secret),
        p_capability_hash: await privateHash(guestToken(body), secret),
        p_youtube_id: video.id,
      });
    if (error) {
      if (/retry_not_supported/.test(error.message)) {
        return json({ error: "retry_not_supported" }, 409);
      }
      if (/premium_required/.test(error.message)) {
        return json({ error: "premium_required" }, 403);
      }
      if (/rate_limit|daily_limit/.test(error.message)) {
        return json({ error: "rate_limit" }, 429);
      }
      if (/transcript_private/.test(error.message)) {
        return json({ error: "transcript_private" }, 409);
      }
      if (/concurrent_import/.test(error.message)) {
        return json({ error: "concurrent_import" }, 429);
      }
      throw error;
    }
    const { data, error: readError } = await admin.from("youtube_transcripts")
      .select(`${publicColumns},provider`).eq("id", id).single();
    if (readError) throw readError;
    const { provider, ...videoData } = data;
    const configured = data.status !== "queued" ||
      Boolean(
        provider === "gemini"
          ? Deno.env.get("GEMINI_API_KEY")
          : provider === "gladia"
          ? Deno.env.get("GLADIA_API_KEY")
          : await providerKey(admin),
      );
    return json({
      video: !configured
        ? { ...videoData, error_code: "provider_not_configured" }
        : videoData,
    });
  } catch (error) {
    const code = error instanceof YouTubeMetadataError
      ? error.code
      : error instanceof ProviderError
      ? error.code
      : error instanceof Error && error.message === "invalid_request"
      ? "invalid_request"
      : "request_failed";
    return json(
      { error: code },
      code === "invalid_url" || code === "invalid_request" ||
        code.startsWith("video_") || error instanceof SyntaxError
        ? 400
        : ["youtube_metadata_unavailable", "youtube_metadata_not_configured"].includes(code)
        ? 503
        : 500,
    );
  }
});
