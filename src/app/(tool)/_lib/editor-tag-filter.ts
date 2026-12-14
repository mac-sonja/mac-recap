import * as caseStudy from "@/modules/case-study";
import type { ListedCaseStudy } from "@/modules/case-study";
import { log } from "@/shared/log";

// Server only: what the Editor's tag filters need (owner 2026-12-14).

/** Each sector's label by its key; none when the list can't be read (logged): keys show instead. */
export async function sectorLabels(): Promise<Record<string, string>> {
  const sectors = await caseStudy.listClientSectors();
  if (!sectors.ok || !Array.isArray(sectors.value)) {
    log.warn(`tag filter without sector labels: ${sectors.ok ? "malformed" : sectors.error.code}`);
    return {};
  }
  return Object.fromEntries(sectors.value.map((s) => [s.key, s.label]));
}

/**
 * Each case's industry (its client's sector key) by case id, and the sector labels. Without the
 * industries the cases filter by their services only (logged).
 */
export async function editorTagFilter(cases: readonly ListedCaseStudy[]): Promise<{ industryOf: Record<string, string | null>; sectorLabels: Record<string, string> }> {
  const [industries, labels] = await Promise.all([caseStudy.listClientIndustries(), sectorLabels()]);
  if (!industries.ok) log.warn(`tag filter without industries: ${industries.error.code}`);
  const byClient: Readonly<Record<string, string | null>> = industries.ok && industries.value !== null && typeof industries.value === "object" ? industries.value : {};
  return { industryOf: Object.fromEntries(cases.map((c) => [c.id, byClient[c.client.id] ?? null])), sectorLabels: labels };
}
