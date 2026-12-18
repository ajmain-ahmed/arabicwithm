import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "arabicwithm",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-12",
    // SSR requests exceeded the implicit 10ms allowance in production telemetry.
    // Make the standard HTTP CPU budget explicit; this does not change the plan.
    limits: { cpuMs: 30_000 },
    /* Keep the site off workers.dev: the *.workers.dev hostname is not on our
       zone, so zone-level WAF/bot/rate rules do not apply there — scrapers
       could bypass them entirely. */
    workersDev: false,
    // Required to attribute CPU/resource failures to the Learn route. Do not
    // retain URL query strings (auth callbacks can contain one-time tokens).
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: true, persist: true },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      VINEXT_KV_CACHE: bindings.kv(),
    },
  }),
});
