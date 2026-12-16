"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { collectionEditHref } from "@/app/_lib/routes";
import { createCollection } from "@/app/(tool)/collections/actions";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { invalidFields, ITEMS_MAX, NameField, refusedFields, TagsFields, type CollectionField, type TagOptions, type TagsValue } from "./collection-fields";
import { stepGroups, type CreateSource } from "./create-steps";

export interface CreateCollectionDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * Where the cases come from: every approved case, which step 1's tags filter (Raccolte); or
   * the cases already picked, in the order they were picked (Galleria, Clienti).
   */
  source: CreateSource;
  options: TagOptions;
}

type Step = "details" | "cases";

/**
 * **Crea raccolta**'s dialog, in two steps (owner 2026-12-01).
 * 1. The name and the tags (at least one business line; industries are optional). **Avanti** checks them.
 * 2. The cases, all ticked, under their client's name: from tags, the approved cases matching one
 *    of them (`matchesTags`), clients A→Z and each client's cases newest first; from picked
 *    cases, their order, each client's cases where its first one was. Cases can only be
 *    unticked here. **Indietro** goes back with everything kept.
 * **Crea** saves the ticked cases in the order shown, then opens the collection. A field the
 * save refuses takes you back to step 1 with its error; other refusals say what to do.
 */
export function CreateCollectionDialog({ open, onClose, source, options }: CreateCollectionDialogProps) {
  const copy = it.collections.create;
  const router = useRouter();
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [tags, setTags] = useState<TagsValue>({
    businessLines: [],
    industries: [],
  });
  /** Unticked, not ticked: every case starts ticked, whatever the tags bring in. */
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<CollectionField[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // Moving between steps takes focus to the new step's first field (the button pressed is gone).
  useEffect(() => {
    if (!moved.current) return;
    // An empty step 2 has no field: its message takes focus.
    body.current?.querySelector<HTMLElement>("input, button, [data-step-message]")?.focus();
  }, [step]);

  const groups = useMemo(() => (step === "cases" ? stepGroups(source, tags) : []), [step, source, tags]);
  const ticked = groups.flatMap((g) => g.cases.filter((c) => !unticked.has(c.id)).map((c) => c.id));
  const tooMany = ticked.length > ITEMS_MAX;

  const close = () => {
    if (pending) return;
    setErrors([]);
    setFailure(null);
    onClose();
  };

  const next = () => {
    const wrong = invalidFields({ name, ...tags });
    setErrors(wrong);
    setFailure(null);
    if (wrong.length > 0) return;
    moved.current = true;
    setStep("cases");
  };

  const back = () => {
    if (pending) return;
    setFailure(null);
    moved.current = true;
    setStep("details");
  };

  const toggle = (id: string) => {
    const nextSet = new Set(unticked);
    if (nextSet.has(id)) nextSet.delete(id);
    else nextSet.add(id);
    setUnticked(nextSet);
    setFailure(null);
  };

  const submit = async () => {
    if (pending || ticked.length === 0) return;
    if (tooMany) {
      setFailure(fill(it.library.select.tooMany, { max: ITEMS_MAX }));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const result = await createCollection({ name, ...tags, caseIds: ticked });
      if (result.ok) {
        // Stays pending while the browser opens the collection.
        router.push(collectionEditHref(result.value.collectionId));
        return;
      }
      const fields = refusedFields(result.error.fields);
      if (result.error.code === "INVALID_INPUT" && fields.length > 0) {
        setErrors(fields);
        moved.current = true;
        setStep("details");
      } else if (result.error.code === "INVALID_INPUT" && result.error.fields?.includes("caseIds")) setFailure(fill(it.library.select.tooMany, { max: ITEMS_MAX }));
      else setFailure(result.error.code === "CASE_NOT_COLLECTABLE" ? copy.notCollectable : copy.failed);
    } catch {
      setFailure(copy.failed);
    }
    setPending(false);
  };

  const description = step === "cases" ? copy.descriptionCases : source.kind === "tags" ? copy.descriptionTags : fill(copy.description, { n: source.cases.length });
  const empty = step === "cases" && groups.length === 0;
  const count = ticked.length === 1 ? copy.countOne : fill(copy.count, { n: ticked.length });

  return (
    <Dialog
      open={open}
      onClose={close}
      wide
      title={copy.title}
      description={description}
      actions={
        step === "details" ? (
          <>
            <span className="mr-auto self-center font-label text-[13px] text-foreground-muted">{fill(copy.step, { n: 1 })}</span>
            <button type="button" onClick={close} className={SECONDARY_ACTION}>
              {copy.cancel}
            </button>
            <button type="button" onClick={next} className={PRIMARY_ACTION}>
              {copy.next}
            </button>
          </>
        ) : (
          <>
            <span aria-live="polite" className="mr-auto self-center font-label text-[13px] text-foreground-muted tabular-nums">
              {empty ? fill(copy.step, { n: 2 }) : count}
            </span>
            <button type="button" onClick={back} className={SECONDARY_ACTION}>
              {copy.back}
            </button>
            {!empty && (
              <button
                type="button"
                aria-disabled={pending || ticked.length === 0 || undefined}
                onClick={() => void submit()}
                className={cn(PRIMARY_ACTION, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
              >
                {copy.save}
              </button>
            )}
          </>
        )
      }
    >
      <div ref={body}>
        {step === "details" ? (
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              next();
            }}
          >
            <NameField value={name} onChange={setName} error={errors.includes("name")} />
            <TagsFields value={tags} onChange={setTags} options={options} errors={errors} />
          </form>
        ) : empty ? (
          <p role="status" tabIndex={-1} data-step-message="" className="font-body text-sm text-foreground outline-none">
            {source.kind === "tags" ? copy.noMatch : copy.noCases}
          </p>
        ) : (
          <div className="flex max-h-[min(420px,50dvh)] flex-col gap-4 overflow-y-auto">
            {groups.map((group) => (
              <section key={group.clientId} data-create-group={group.clientId} aria-label={fill(copy.group, { client: group.clientName })} className="flex flex-col gap-1.5">
                <h3 className="font-label text-[11.5px] font-semibold tracking-[0.06em] text-foreground-muted uppercase">{group.clientName}</h3>
                <ul className="flex flex-col">
                  {group.cases.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-hover">
                        <input
                          type="checkbox"
                          data-create-case={c.id}
                          checked={!unticked.has(c.id)}
                          disabled={pending}
                          onChange={() => toggle(c.id)}
                          aria-label={fill(copy.pick, { name: c.name })}
                          className="size-4 shrink-0 accent-primary"
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-body text-sm font-medium text-foreground-strong">{c.name}</span>
                          <span className="truncate font-mono text-xs text-foreground-muted">{c.code}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {step === "cases" && (
          <p role="alert" className="mt-3 font-body text-sm text-danger empty:hidden">
            {failure ?? (tooMany ? fill(it.library.select.tooMany, { max: ITEMS_MAX }) : "")}
          </p>
        )}
      </div>
    </Dialog>
  );
}
