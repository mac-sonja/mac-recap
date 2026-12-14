import { redirect } from "next/navigation";
import { libraryHref, parseLibraryState, type SearchParams } from "./_lib/library-data";

/**
 * The old Galleria address (Story 5.1): since owner 2026-12-14 the Galleria is a view of Case
 * history (`/case-studies?view=gallery`), so this sends there with its search and filters.
 */
export default async function LibraryPage({ searchParams }: { searchParams?: Promise<SearchParams> } = {}) {
  redirect(libraryHref(parseLibraryState(await searchParams)));
}
