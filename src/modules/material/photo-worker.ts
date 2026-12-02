// Web-side entry for photo previews (2026-12-02, owner decision): on Vercel there is no
// always-on worker, so the web app makes image renditions itself, through the same
// `rendition` handler as the worker, wired to sharp only. Only src/server/photo-jobs.ts
// imports this file (AD-10 amended; test/web-imports.test.ts). It never reaches ffmpeg
// or child_process: videos stay with the worker (`worker.ts`), and the web app's claim
// (`jobs_claim_image_renditions`) never hands it a video's job.
import * as caseStudy from "@/modules/case-study";
import type { JobHandler } from "@/modules/jobs";
import { assetKey, clientAssetKey, clientRenditionKey, renditionKey } from "@/modules/material/adapters/asset-key";
import { createSharpImageProcessor } from "@/modules/material/adapters/sharp/image-processor";
import { createSupabaseAssetRepository } from "@/modules/material/adapters/supabase/asset-repository";
import { createSupabaseObjectStorage } from "@/modules/material/adapters/supabase/object-storage";
import {
  createSupabaseClientRenditionRepository,
  createSupabaseRenditionRepository,
} from "@/modules/material/adapters/supabase/rendition-repository";
import type { ClientMediaFile } from "@/modules/material/application/client-renditions";
import { makeRenditionHandler, routeRenditionJobs } from "@/modules/material/application/make-renditions";
import type { VideoProcessor } from "@/modules/material/ports/media-processing";
import { err } from "@/shared/result";

/** VIDEO_NOT_HERE: a video's rendition reached the web app; it needs the worker's ffmpeg. */
export const VIDEO_NOT_HERE = "VIDEO_NOT_HERE";

/**
 * Never used by a correct claim. If a video's job ever reached it, the job is retried
 * (`retryable` stays true) so a worker can still make it.
 */
const noVideo: VideoProcessor = {
  open: async () => err({ code: VIDEO_NOT_HERE, message: "Video renditions are made by the worker only." }),
};

/** The `rendition` handler for images, case and client files alike, wired to Supabase and sharp. */
export function photoRenditionHandler(): JobHandler {
  const common = { storage: createSupabaseObjectStorage(), image: createSharpImageProcessor(), video: noVideo };
  const cases = makeRenditionHandler({
    assets: createSupabaseAssetRepository(),
    renditions: createSupabaseRenditionRepository(),
    keys: {
      original: (asset) => assetKey(asset.caseId, asset.id, asset.contentType),
      rendition: (asset, hash, ext) => renditionKey(asset.caseId, asset.id, hash, ext),
    },
    ...common,
  });
  const client = makeRenditionHandler<ClientMediaFile>({
    assets: { getById: (id) => caseStudy.getClientAsset(id) },
    renditions: createSupabaseClientRenditionRepository(),
    keys: {
      original: (file) => clientAssetKey(file.clientId, file.id, file.contentType),
      rendition: (file, hash, ext) => clientRenditionKey(file.clientId, file.id, hash, ext),
    },
    logIds: (file) => ({ clientId: file.clientId }),
    ...common,
  });
  return routeRenditionJobs(cases, client);
}
