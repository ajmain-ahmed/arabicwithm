import {
  getYouTubeVideoMetadata,
  parseYouTubeDuration,
  YouTubeMetadataError,
  type YouTubeMetadataErrorCode,
} from "./youtube.ts";

const id = "Q6T2XDjqgGY";
function assert(value: unknown): asserts value {
  if (!value) throw new Error("assertion failed");
}
function item(overrides: Record<string, unknown> = {}) {
  return {
    id,
    snippet: { title: "Arabic video", channelTitle: "Channel" },
    contentDetails: { duration: "PT5M30S", contentRating: { ytRating: "ytUnspecified" } },
    status: { privacyStatus: "public", uploadStatus: "processed", liveBroadcastContent: "none" },
    ...overrides,
  };
}
function response(body: unknown, status = 200) {
  return Response.json(body, { status });
}
async function expectError(code: YouTubeMetadataErrorCode, body: unknown) {
  try {
    await getYouTubeVideoMetadata(id, "fixture-key", () => Promise.resolve(response(body)));
    throw new Error("Expected metadata rejection");
  } catch (error) {
    assert(error instanceof YouTubeMetadataError && error.code === code);
  }
}

Deno.test("YouTube ISO durations include days and weeks and reject live/zero values", () => {
  assert(parseYouTubeDuration("PT5M30S") === 330);
  assert(parseYouTubeDuration("PT1H2M3.5S") === 3724);
  assert(parseYouTubeDuration("PT1H") === 3600);
  assert(parseYouTubeDuration("P1DT1H") === null);
  assert(parseYouTubeDuration("P1W") === null);
  assert(parseYouTubeDuration("PT0S") === null);
  assert(parseYouTubeDuration("not-a-duration") === null);
});

Deno.test("YouTube metadata returns exact duration and safe provider metadata", async () => {
  const result = await getYouTubeVideoMetadata(id, "fixture-key", (input) => {
    assert(String(input).includes("part=contentDetails%2Cstatus%2Csnippet"));
    assert(String(input).includes(`id=${id}`));
    return Promise.resolve(response({ items: [item()] }));
  });
  assert(result.durationSeconds === 330);
  assert(result.providerMetadata.title === "Arabic video");
  assert(result.providerMetadata.media.duration === 330);
  assert(!JSON.stringify(result).includes("fixture-key"));
});

Deno.test("YouTube metadata rejects unavailable, restricted and live videos before Gemini", async () => {
  await expectError("video_unavailable", { items: [] });
  await expectError("video_private", { items: [item({ status: { privacyStatus: "private", uploadStatus: "processed", liveBroadcastContent: "none" } })] });
  await expectError("video_unlisted", { items: [item({ status: { privacyStatus: "unlisted", uploadStatus: "processed", liveBroadcastContent: "none" } })] });
  await expectError("video_live", { items: [item({ status: { privacyStatus: "public", uploadStatus: "processed", liveBroadcastContent: "live" } })] });
  await expectError("video_live", { items: [item({ status: { privacyStatus: "public", uploadStatus: "processed", liveBroadcastContent: "upcoming" } })] });
  await expectError("video_age_restricted", { items: [item({ contentDetails: { duration: "PT1M", contentRating: { ytRating: "ytAgeRestricted" } } })] });
  await expectError("video_duration_invalid", { items: [item({ contentDetails: { duration: "PT0S", contentRating: {} } })] });
});

Deno.test("YouTube metadata requires configuration and a usable response", async () => {
  try {
    await getYouTubeVideoMetadata(id, "");
    throw new Error("Expected configuration rejection");
  } catch (error) {
    assert(error instanceof YouTubeMetadataError && error.code === "youtube_metadata_not_configured");
  }
  await expectError("youtube_metadata_unavailable", { error: { code: 403, message: "Denied" } });
});
