import type { CaseStatus } from "@/shared/case-status";

/**
 * The new-case-study wizard on an existing case (Story 2.17). With no `step`, the
 * page opens the first incomplete step: Dettagli when the business line is missing,
 * else Materiale when there is no file, else Genera. `step` names one explicitly:
 * `&step=1` Dettagli, `&step=2` Materiale (once the business line is set) or
 * `&step=3` Genera (once there is a file too).
 */
export const wizardHref = (id: string, step?: 1 | 2 | 3) =>
  `/case-studies/new?caseId=${encodeURIComponent(id)}${step === undefined ? "" : `&step=${step}`}`;

/** The wizard's step 1 with `clientId` preselected in the client picker (a client's page). */
export const newCaseForClientHref = (clientId: string) => `/case-studies/new?clientId=${encodeURIComponent(clientId)}`;

/** A client's page. */
export const clientHref = (id: string) => `/clients/${encodeURIComponent(id)}`;

/** The Clienti list with the add panel open (**Nuovo cliente**). */
export const newClientPanelHref = () => "/clients?nuovo=1";

/** A client's page with the edit panel open (**Modifica cliente**). */
export const editClientPanelHref = (id: string) => `${clientHref(id)}?modifica=1`;

/** A case's configurator (Story 4.2): only a case in Da approvare or Approvato opens there. */
export const configuratorHref = (id: string) => `/case-studies/${encodeURIComponent(id)}/configurator`;

/**
 * A client's whole file in the configurator (Story 4.12a; the intro and outro since 4.11a): its
 * intro, its approved cases and its closing. With no intro ready and no approved case it goes
 * back to the client page. Opened by the intro badge’s **Apri** and the intro’s ready toast.
 */
export const clientConfiguratorHref = (clientId: string) => `${clientHref(clientId)}/configurator`;

/** A case's read-only detail page (Story 5.2; owner 2026-12-14: any generated case): every role that may `view` it. */
export const caseViewHref = (id: string) => `/case-studies/${encodeURIComponent(id)}`;

/**
 * Where a case opens from a list (owner 2026-12-14): its detail page once it has been
 * generated. A Bozza without pages (still being filled in, before Genera) reopens the wizard
 * (no step, so it picks the first incomplete one); a Bozza with pages (`hasPages`: brought back
 * from Approvato, or a copy of one) opens its detail page; so does an Approvato, for every role,
 * and a Da approvare for a role that may `edit` (the roles that may `view` it). In elaborazione,
 * or Da approvare without `edit`, opens nothing (null).
 */
export const caseHref = (id: string, status: CaseStatus, canEdit: boolean, hasPages = false): string | null =>
  status === "draft"
    ? hasPages
      ? caseViewHref(id)
      : wizardHref(id)
    : status === "approved"
      ? caseViewHref(id)
      : canEdit && status === "in_review"
        ? caseViewHref(id)
        : null;

/** Where **Modifica** goes from a list: a Bozza without pages to the wizard, any other case to its configurator. */
export const caseEditHref = (id: string, status: CaseStatus, hasPages = false): string =>
  status === "draft" && !hasPages ? wizardHref(id) : configuratorHref(id);

/** The Case studies table filtered to one status (`?stato=`), e.g. the To review queue. */
export const caseStudiesHref = (status: CaseStatus) => `/case-studies?stato=${encodeURIComponent(status)}`;

/** The Raccolte list (Story 5.10a): every role. */
export const collectionsHref = () => "/collections";

/** One collection's read-only detail page (owner 2026-12-14), as a case's: every role. */
export const collectionHref = (id: string) => `/collections/${encodeURIComponent(id)}`;

/** One collection (Story 5.10a) in the configurator's file view, to edit it (**Modifica**): every role. */
export const collectionEditHref = (id: string) => `${collectionHref(id)}/configurator`;
