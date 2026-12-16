import type {
  Client,
  ClientBrief,
  ClientBriefField,
  ClientInfo,
  ClientRef,
  ClientResult,
  CaseClientInfo,
  StoredClientSummary,
  LogoContentType,
} from "@/modules/case-study/domain/case-study";
import type { ClientAsset, ClientMaterialContentType, StoredClientAsset } from "@/modules/case-study/domain/client-material";
import type { LogoFit } from "@/shared/logo-fit";
import type { Result } from "@/shared/result";

/** A `client_logo` row as the module sees it. A replaced or removed logo's row is deleted. */
export interface ClientLogo {
  id: string;
  clientId: string;
  contentType: LogoContentType;
  sizeBytes: number;
  /** The measured drawing (balanced logos, 2026-12-16); absent when not measured. */
  fit?: LogoFit;
}

/** A client's current logo still to measure (the backfill). */
export interface LogoToMeasure {
  id: string;
  clientId: string;
  clientName: string;
  contentType: LogoContentType;
}

/** A confirmed logo to record: its object is already stored and checked. */
export interface NewClientLogo {
  id: string;
  clientId: string;
  contentType: LogoContentType;
  sizeBytes: number;
  createdBy: string;
  /** Its measured drawing, when the measure worked. */
  fit?: LogoFit | null;
}

/** A confirmed client file to record: its object is already stored and checked. The position is chosen in SQL. */
export interface NewClientAsset {
  id: string;
  clientId: string;
  /** Trimmed, 1–255 characters. */
  fileName: string;
  contentType: ClientMaterialContentType;
  sizeBytes: number;
  /** Set for images only. */
  width: number | null;
  height: number | null;
  createdBy: string;
}

/** Every field of a client after an edit (the code never changes). The logo is required. */
export interface ClientUpdate extends ClientInfo {
  id: string;
  name: string;
  logoId: string;
}

/**
 * Reads and writes `client`, `client_logo`, `client_brief` and `client_asset`. Implemented by
 * `adapters/supabase/client-repository.ts`. A client is deleted only softly, with its
 * cases (`deleteClient`, owner 2026-10-19); every read and write here ignores a deleted
 * client.
 */
export interface ClientRepository {
  /** Every client (`{ id, name, code }`), ordered by name; `err` only when the read fails or a row fails validation. */
  list(): Promise<Result<ClientRef[]>>;
  /**
   * Every client with the number of its non-deleted case studies and whether every
   * required field is filled (`isClientComplete`), with its current logo's id and type
   * (null when it has none), ordered by name; `err` only when the read fails or a row
   * fails validation.
   */
  listWithCaseCounts(): Promise<Result<StoredClientSummary[]>>;
  /** `ok(null)` when no non-deleted client has this id; `err` only when the lookup itself fails. */
  findById(id: string): Promise<Result<Client | null>>;
  /**
   * Adds a client through `create_client`, which assigns the code (AD-21).
   * `err CLIENT_NAME_TAKEN` / `CLIENT_CODE_EXHAUSTED` / `CLIENT_FIELD_INVALID` /
   * `CLIENT_FIELD_TOO_LONG`, otherwise `err` only when the write fails. Nothing is
   * written on any `err`.
   */
  create(name: string, info: ClientInfo, actorId: string): Promise<Result<Client>>;
  /**
   * Edits a client through `update_client`; the code never changes.
   * `err CLIENT_NOT_FOUND` / `CLIENT_NAME_TAKEN` / `CLIENT_LOGO_INVALID` /
   * `CLIENT_FIELD_INVALID` / `CLIENT_FIELD_TOO_LONG`, otherwise `err` only when the write fails. Nothing is
   * written on any `err`.
   */
  update(input: ClientUpdate, actorId: string): Promise<Result<Client>>;
  /**
   * Soft-deletes a client and every one of its non-deleted cases through
   * `delete_client`, with one `case_deleted` case event per case, and returns the number of
   * cases deleted. `err CLIENT_NOT_FOUND` (unknown or already deleted) /
   * `CLIENT_DELETE_NAME_MISMATCH`, otherwise `err` only when the write fails. Nothing
   * is written on any `err`.
   */
  deleteClient(clientId: string, confirmName: string, actorId: string): Promise<Result<number>>;
  /** The client's brief; `""` for each field when it has no row. `err` only when the lookup fails. */
  findBrief(clientId: string): Promise<Result<ClientBrief>>;
  /**
   * Saves one brief field through `save_client_brief_field` and returns the field's
   * previous text. `err CLIENT_NOT_FOUND` / `UNKNOWN_FIELD` / `CLIENT_FIELD_TOO_LONG`,
   * otherwise `err` only when the write fails. Nothing is written on any `err`.
   */
  saveBriefField(clientId: string, field: ClientBriefField, text: string, actorId: string): Promise<Result<string>>;
  /**
   * Replaces the client's results through `save_client_results` (the row is created on
   * the first change); `ok(true)` when something changed. `err CLIENT_NOT_FOUND` /
   * `CLIENT_FIELD_INVALID`, otherwise `err` only when the write fails. Nothing is written on any `err`.
   */
  saveResults(clientId: string, results: readonly ClientResult[], actorId: string): Promise<Result<boolean>>;
  /**
   * Replaces the client's testimonial through `save_client_testimonial`; `ok(true)` when
   * something changed. `err CLIENT_NOT_FOUND` / `CLIENT_FIELD_INVALID` /
   * `CLIENT_FIELD_TOO_LONG`, otherwise `err` only when the write fails. Nothing is written on any `err`.
   */
  saveTestimonial(clientId: string, quote: string, author: string, actorId: string): Promise<Result<boolean>>;
  /** `ok(null)` when no logo row has this id; `err` only when the lookup fails. */
  findLogo(id: string): Promise<Result<ClientLogo | null>>;
  /**
   * Deletes one `client_logo` row through `delete_client_logo`, only when no client
   * points at it: `err CLIENT_LOGO_IN_USE` otherwise. `ok(false)` when no row has
   * this id; `err` when the write fails.
   */
  deleteLogo(id: string): Promise<Result<boolean>>;
  /** Inserts one `client_logo` row (the path is built by the adapter). `err` when the write fails. */
  insertLogo(logo: NewClientLogo): Promise<Result<ClientLogo>>;
  /** Stores a logo's measured drawing; `ok(false)` when no row has this id. `err` when the write fails. */
  saveLogoFit(id: string, fit: LogoFit): Promise<Result<boolean>>;
  /**
   * The current logos of live clients that are not measured with the current algorithm
   * (`all`: every current logo), oldest first. `err` only when the read fails.
   */
  listLogosToMeasure(options: { all: boolean }): Promise<Result<LogoToMeasure[]>>;
  /**
   * The client's files, in position order, without removed ones (Story 4.5c-2: a removed
   * file is soft-deleted and counts as gone everywhere, the media guardrail and approval
   * included); `err` only when the read fails or a row fails validation.
   */
  listAssets(clientId: string): Promise<Result<ClientAsset[]>>;
  /**
   * One client file by id, removed or not (`deletedAt` set when it or its client is
   * deleted); `ok(null)` when no row has this id. For the rendition worker. `err` only
   * when the read fails or the row fails validation.
   */
  findAsset(id: string): Promise<Result<StoredClientAsset | null>>;
  /**
   * One page of the non-deleted images and videos of non-deleted clients, by id: at most
   * `limit` files with an id after `afterId` (from the start when null). Dev tooling only
   * (the renditions backfill). `err CLIENT_LOOKUP_FAILED`.
   */
  listLiveMediaPage(afterId: string | null, limit: number): Promise<Result<ClientAsset[]>>;
  /**
   * Records one client file through `insert_client_asset`, which takes the lowest
   * free position (1–3). `err CLIENT_MATERIAL_LIMIT` (3 files already) /
   * `CLIENT_NOT_FOUND` / `ASSET_ALREADY_CONFIRMED`, otherwise `err` only when the
   * write fails. Nothing is written on any `err`.
   */
  insertAsset(asset: NewClientAsset): Promise<Result<ClientAsset>>;
  /**
   * Soft-deletes one `client_asset` row (of `clientId`, for the log) through
   * `delete_client_asset`, freeing its position; the object stays. `ok(false)` when no
   * non-deleted row has this id, `err CLIENT_NOT_FOUND` when its client is deleted.
   */
  deleteAsset(id: string, clientId: string): Promise<Result<boolean>>;
  /**
   * The client's current info for a non-deleted case (live: AD-22 as amended
   * 2026-10-16). `ok(null)` when no
   * non-deleted case has this id; `err` only when the lookup fails.
   */
  findClientInfoByCaseId(caseId: string): Promise<Result<CaseClientInfo | null>>;
}
