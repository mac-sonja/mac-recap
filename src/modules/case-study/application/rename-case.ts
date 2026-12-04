import type { Actor } from "@/modules/access";
import { renameCaseInputSchema, type CaseStudy } from "@/modules/case-study/domain/case-study";
import { parseInput } from "@/modules/case-study/domain/validation";
import type { Result } from "@/shared/result";
import type { CaseStudyRepository } from "@/modules/case-study/ports/case-study-repository";

/**
 * Renames a Da approvare or Approvato case from the configurator's top bar (owner
 * 2026-12-04). The name is the case's "file name" (lists, the header, download file
 * names): no page text, revision or document changes, and an approved case gets no working
 * copy. A changed name writes one `case_renamed` event `{ name }` with the actor, in the
 * same transaction; an unchanged one writes nothing. The caller has already authorized
 * `fill details`. `INVALID_INPUT` (blank or over 120 characters), `NOT_FOUND` and
 * `STALE_STATUS` write nothing.
 */
export function makeRenameCase(cases: CaseStudyRepository) {
  return async function renameCase(actor: Actor, input: unknown): Promise<Result<CaseStudy>> {
    const parsed = parseInput(renameCaseInputSchema, input);
    if (!parsed.ok) return parsed;
    return cases.rename(parsed.value, actor.id);
  };
}
