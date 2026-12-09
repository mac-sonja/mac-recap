import type { CaseEvent } from "@/modules/case-study/domain/case-event";
import type {
  CaseStudy,
  CreateCaseStudyInput,
  DeletableStatus,
  ListedCaseStudy,
  ListScope,
  RenameCaseInput,
  UpdateCaseFieldsInput,
  UpdateCaseStudyDetailsInput,
} from "@/modules/case-study/domain/case-study";
import type { ReadyDraft } from "@/modules/case-study/domain/ready-draft";
import type { TransitionEvent } from "@/modules/case-study/domain/transition";
import type { CaseStatus } from "@/shared/case-status";
import type { Result } from "@/shared/result";

export interface NewCaseEvent {
  caseId: string;
  actorId: string;
  type: string;
  revisionId: string | null;
  data: CaseEvent["data"];
}

/** Reads and writes `case_study` and `case_event`. Implemented by `adapters/supabase/case-study-repository.ts`. */
export interface CaseStudyRepository {
  /** Inserts the case and its `case_created` event atomically; `err` only when the write fails. */
  create(input: CreateCaseStudyInput, actorId: string): Promise<Result<CaseStudy>>;
  /**
   * Saves a draft's name, year, locale and business line, with a `case_details_updated`
   * event when something changed, atomically. A year change takes the next number for
   * (client, new year) and a new code; the old number is never reused. `err NOT_FOUND` (unknown or soft-deleted),
   * `err STALE_STATUS` (no longer a draft), otherwise `err` only when the write fails.
   * Nothing is written on any `err`.
   */
  updateDetails(input: UpdateCaseStudyDetailsInput, actorId: string): Promise<Result<CaseStudy>>;
  /**
   * Saves a Da approvare case's year and business lines (Story 4.3d), with a
   * `case_details_updated` event `{ year, businessLines }` when something changed,
   * atomically. The code and number never change. `err NOT_FOUND` (unknown or
   * soft-deleted), `err STALE_STATUS` (not `in_review`), `err INVALID_INPUT` (no business
   * line), otherwise `err` only when the write fails. Nothing is written on any `err`.
   */
  updateFields(input: UpdateCaseFieldsInput, actorId: string): Promise<Result<CaseStudy>>;
  /**
   * Renames a Da approvare or Approvato case (owner 2026-12-04), with a `case_renamed` event
   * `{ name }` when the name changed, atomically. Nothing else changes (code, revisions, the
   * approved version). `err NOT_FOUND` (unknown or soft-deleted), `err STALE_STATUS` (any
   * other status), `err INVALID_INPUT` (blank or over 120 characters), otherwise `err` only
   * when the write fails. Nothing is written on any `err`.
   */
  rename(input: RenameCaseInput, actorId: string): Promise<Result<CaseStudy>>;
  /** `ok(null)` when no non-deleted case has this id; `err` only when the lookup itself fails. */
  findById(id: string): Promise<Result<CaseStudy | null>>;
  /**
   * Every non-deleted case within `scope` (only `scope.status` when given), newest
   * `updated_at` first, each Da approvare case with the time it entered that status;
   * `err` only when a read fails or a row fails validation.
   */
  list(scope: ListScope): Promise<Result<ListedCaseStudy[]>>;
  /** Appends one event; `ok(null)` when no case has `caseId`; `err REVISION_NOT_FOUND` for an unknown `revisionId`; otherwise `err` only when the write fails. */
  appendEvent(event: NewCaseEvent): Promise<Result<CaseEvent | null>>;
  /**
   * Compare-and-set: moves a non-deleted case from `from` to `to` and appends its
   * `transition` event `{ event, from, to }` atomically. `err NOT_FOUND` (unknown or
   * soft-deleted), `err STALE_STATUS` (status is no longer `from`), otherwise `err`
   * only when the write fails. Nothing is written on any `err`.
   */
  transition(change: StatusChange): Promise<Result<CaseStudy>>;
  /**
   * Soft-deletes a non-deleted case in `status` (`deleted_at`) and appends its `case_deleted`
   * event (reason `{status}_deleted`) atomically. `err NOT_FOUND` (unknown or already
   * deleted), `err CASE_NOT_DELETABLE` (the case is no longer in `status`), otherwise `err`
   * only when the write fails. Nothing is written on any `err`; no row or object is ever removed.
   */
  softDelete(caseId: string, status: DeletableStatus, actorId: string): Promise<Result<void>>;
  /**
   * Duplica (owner 2026-11-30): copies approved case `caseId` as `newCaseId` ("Copia di
   * {name}", Approvato, next number and code) with its details, the copied files `files` and
   * its approved revision remapped to them, in one transaction (`duplicate_case_study`).
   * `err NOT_FOUND`, `CASE_NOT_DUPLICABLE`, `CLIENT_NOT_FOUND`, `ASSET_NOT_FOUND`, otherwise
   * `err CASE_STUDY_WRITE_FAILED`; nothing is written on any `err`.
   */
  duplicate(caseId: string, newCaseId: string, files: readonly DuplicatedFile[], actorId: string): Promise<Result<CaseStudy>>;
  /**
   * Story 3.8: the cases Da approvare, not deleted, with a `generation_succeeded`
   * transition strictly after `since` that follows their latest `generate`, made by
   * `actorId` (the worker writes `generation_succeeded` as the system actor, so "mine"
   * comes from `generate`). Reads only the actor's latest presses (bounded by time and
   * count). One entry per case, `readyAt` its newest such transition, oldest first. `err`
   * only when a read fails.
   */
  listReadyDrafts(actorId: string, since: string): Promise<Result<ReadyDraft[]>>;
}

export interface StatusChange {
  caseId: string;
  event: TransitionEvent;
  from: CaseStatus;
  to: CaseStatus;
  actorId: string;
}

/** One file already copied in storage for a duplicate: its source id, new id and new keys. */
export interface DuplicatedFile {
  from: string;
  to: string;
  s3Key: string;
  renditions: { specHash: string; path: string }[];
}
