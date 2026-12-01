import { macCaseV1 } from "@/modules/rendering/templates/mac-case/v1";
import { defaultPages, starterPages } from "@/modules/rendering/templates/mac-collection/v1/pages";
import type { TemplateVersion } from "@/modules/rendering/templates/types";

export { MAX_THEMES, TEXT_LIMITS } from "@/modules/rendering/templates/mac-collection/v1/pages";

/**
 * A collection's summary post, version 1 (owner, 2026-12-01): Carosello cover, themes and
 * closing; Video intro. Its own default pages; mac-case@1's renderers, layouts and text styles.
 * Published: the files of this folder never change (their hashes are tested); a change is a new
 * version folder.
 */
export const macCollectionV1: TemplateVersion = Object.freeze({
  ref: "mac-collection@1",
  kind: "collection_post",
  layouts: macCaseV1.layouts,
  defaultPages,
  starterPages,
  textStyles: macCaseV1.textStyles,
  render: macCaseV1.render,
});
