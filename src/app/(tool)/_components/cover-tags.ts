/** The tags over a Galleria cover (owner 2026-12-14): a dark fade under solid, high-contrast pills. */
// `z-10` keeps the pills above the slide (its own layers stay inside `CoverArt`'s `isolate`): solid, never see-through.
export const COVER_TAGS = "pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap gap-1 bg-gradient-to-t from-scrim/75 via-scrim/35 to-transparent p-3 pt-10";
export const COVER_TAG = "inline-flex items-center rounded-full bg-surface-raised px-2 py-0.5 font-label text-xs font-medium text-foreground-strong shadow-control";
