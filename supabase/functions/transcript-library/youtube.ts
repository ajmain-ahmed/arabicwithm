export type YouTubeMetadataErrorCode =
  | "youtube_metadata_not_configured"
  | "youtube_metadata_unavailable"
  | "video_unavailable"
  | "video_private"
  | "video_unlisted"
  | "video_age_restricted"
  | "video_live"
  | "video_duration_invalid";

export class YouTubeMetadataError extends Error {
  constructor(public code: YouTubeMetadataErrorCode) {
    super(code);
  }
}

export interface YouTubeVideoMetadata {
  id: string;
  durationSeconds: number;
  providerMetadata: {
    title: string;
    author: { displayName: string };
    media: { duration: number; thumbnailUrl: string };
    youtube: {
      privacyStatus: string;
      uploadStatus: string;
      liveBroadcastContent: string;
      checkedAt: string;
    };
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function parseYouTubeDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(
    /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/,
  );
  if (!match || !match.slice(1).some(Boolean)) return null;
  const seconds = Number(match[1] ?? 0) * 604800 + Number(match[2] ?? 0) * 86400 +
    Number(match[3] ?? 0) * 3600 + Number(match[4] ?? 0) * 60 + Number(match[5] ?? 0);
  return Number.isSafeInteger(Math.round(seconds)) && seconds > 0 && seconds <= 43200
    ? Math.round(seconds)
    : null;
}

export async function getYouTubeVideoMetadata(
  id: string,
  key: string,
  fetcher: typeof fetch = fetch,
  baseUrl = "https://www.googleapis.com",
): Promise<YouTubeVideoMetadata> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
    throw new YouTubeMetadataError("video_unavailable");
  }
  if (!key.trim()) throw new YouTubeMetadataError("youtube_metadata_not_configured");
  const params = new URLSearchParams({
    part: "contentDetails,status,snippet",
    id,
    key: key.trim(),
  });
  let response: Response;
  try {
    response = await fetcher(`${baseUrl.replace(/\/$/, "")}/youtube/v3/videos?${params}`, {
      signal: AbortSignal.timeout(8000),
      redirect: "error",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new YouTubeMetadataError("youtube_metadata_unavailable");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new YouTubeMetadataError("youtube_metadata_unavailable");
  }
  let value: unknown;
  try {
    const text = await response.text();
    if (text.length > 262144) throw new Error("response_limit");
    value = JSON.parse(text);
  } catch {
    throw new YouTubeMetadataError("youtube_metadata_unavailable");
  }
  if (!object(value) || !Array.isArray(value.items)) {
    throw new YouTubeMetadataError("youtube_metadata_unavailable");
  }
  const item = value.items.find((candidate) => object(candidate) && candidate.id === id);
  if (!object(item)) throw new YouTubeMetadataError("video_unavailable");
  const status = object(item.status) ? item.status : {};
  const details = object(item.contentDetails) ? item.contentDetails : {};
  const snippet = object(item.snippet) ? item.snippet : {};
  if (status.privacyStatus === "private") throw new YouTubeMetadataError("video_private");
  if (status.privacyStatus === "unlisted") throw new YouTubeMetadataError("video_unlisted");
  if (status.privacyStatus !== "public" || !["uploaded", "processed"].includes(String(status.uploadStatus))) {
    throw new YouTubeMetadataError("video_unavailable");
  }
  if (["live", "upcoming"].includes(String(status.liveBroadcastContent))) {
    throw new YouTubeMetadataError("video_live");
  }
  if (object(details.contentRating) && details.contentRating.ytRating === "ytAgeRestricted") {
    throw new YouTubeMetadataError("video_age_restricted");
  }
  const durationSeconds = parseYouTubeDuration(details.duration);
  if (durationSeconds === null) throw new YouTubeMetadataError("video_duration_invalid");
  return {
    id,
    durationSeconds,
    providerMetadata: {
      title: typeof snippet.title === "string" && snippet.title.trim()
        ? snippet.title.trim().slice(0, 300)
        : `YouTube · ${id}`,
      author: {
        displayName: typeof snippet.channelTitle === "string" ? snippet.channelTitle.trim().slice(0, 300) : "",
      },
      media: {
        duration: durationSeconds,
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      },
      youtube: {
        privacyStatus: String(status.privacyStatus),
        uploadStatus: String(status.uploadStatus),
        liveBroadcastContent: String(status.liveBroadcastContent),
        checkedAt: new Date().toISOString(),
      },
    },
  };
}
