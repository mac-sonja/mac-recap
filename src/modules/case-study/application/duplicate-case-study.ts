import { z } from "zod";
import type { Actor } from "@/modules/access";
import type { CaseStudy } from "@/modules/case-study/domain/case-study";
import { parseInput } from "@/modules/case-study/domain/validation";
import type { CaseStudyRepository } from "@/modules/case-study/ports/case-study-repository";
import type { Result } from "@/shared/result";

const duplicateInputSchema = z.object({
  caseId: z.uuid("Required."),
  newCaseId: z.uuid("Required."),
  files: z.array(
    z.object({
      from: z.uuid(),
      to: z.uuid(),
      s3Key: z.string().min(1),
      renditions: z.array(z.object({ specHash: z.string().regex(/^[0-9a-f]{16}$/), path: z.string().min(1) })),
    }),
  ),
});

/**
 * Duplica (owner 2026-11-30): input `{ caseId, newCaseId, files }`, `files` being the case's
 * files already copied in storage under `newCaseId` (material's `copyCaseFiles`). Creates
 * "Copia di {name}", Approvato, with its own number and code, its details, those files and the
 * source's approved revision pointing at them, with a `case_created` event, in one transaction.
 * A draft's copy is a draft (owner 2026-12-10), and so is a Da approvare's, with its pages as
 * a working head (owner 2026-12-14).
 * The caller has already authorized `create case`. Errors: `INVALID_INPUT`, `NOT_FOUND`,
 * `CASE_NOT_DUPLICABLE` (In elaborazione), `CLIENT_NOT_FOUND`, `ASSET_NOT_FOUND`,
 * `CASE_STUDY_WRITE_FAILED`; nothing is written on any of them.
 */
export function makeDuplicateCaseStudy(cases: CaseStudyRepository) {
  return async function duplicateCaseStudy(actor: Actor, input: unknown): Promise<Result<CaseStudy>> {
    const parsed = parseInput(duplicateInputSchema, input);
    if (!parsed.ok) return parsed;
    const { caseId, newCaseId, files } = parsed.value;
    return cases.duplicate(caseId, newCaseId, files, actor.id);
  };
}
