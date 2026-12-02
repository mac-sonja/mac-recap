import * as caseStudy from "@/modules/case-study";
import type { ListedCaseStudy } from "@/modules/case-study";
import { log } from "@/shared/log";
import { ok, type Result } from "@/shared/result";
import type { CreateCandidate } from "../_components/create-steps";

// Server only: the approved cases a collection can hold, as **Crea raccolta** (Raccolte, Galleria,
// Clienti) and **Aggiungi casi** list them. The caller has authorized `manage collections`.

/** A listed case as a candidate; `industries` maps a client id to its sector key. */
export const candidateOf = (c: ListedCaseStudy, industries: Readonly<Record<string, string | null>>): CreateCandidate => ({
  id: c.id,
  name: c.name,
  code: c.code,
  clientId: c.client.id,
  clientName: c.client.name,
  clientCode: c.client.code,
  businessLines: c.businessLines,
  industry: industries[c.client.id] ?? null,
  approvedAt: c.approvedAt,
  updatedAt: c.updatedAt,
});

/**
 * Every approved, non-deleted case, each with its client's industry (for the tag match). A
 * failed industry read lists them without it (logged); a failed case list is an error. `listed`
 * reuses a list the caller already read (any scope that holds every approved case).
 */
export async function approvedCandidates(listed?: readonly ListedCaseStudy[]): Promise<Result<CreateCandidate[]>> {
  const [approved, industries] = await Promise.all([
    listed === undefined ? caseStudy.list({ status: "approved" }) : Promise.resolve(ok([...listed])),
    caseStudy.listClientIndustries(),
  ]);
  if (!approved.ok) return approved;
  if (!industries.ok) log.warn(`collection candidates without industries: ${industries.error.code}`);
  const known = industries.ok ? industries.value : {};
  return ok(approved.value.filter((c) => c.status === "approved").map((c) => candidateOf(c, known)));
}
