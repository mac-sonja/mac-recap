// Versioned prompt of the case narrative: `case-narrative@1` as it is, plus one rule (owner,
// 2026-12-09): the client's Descrizione is optional and is only context about who the client is,
// to be used when writing the case texts. A published version never changes: a new wording ships
// as `case-narrative.v3.ts` with a new PROMPT_VERSION.
import { systemPrompt as systemPromptV1 } from "@/modules/generation/adapters/prompts/case-narrative.v1";

export { FORMAT_TEXT_BUDGETS, GUIDE } from "@/modules/generation/adapters/prompts/case-narrative.v1";

export const PROMPT_VERSION = "case-narrative@2";

/** What the case writer must do with the client's description (it may be empty). */
export const CLIENT_DESCRIPTION_RULE =
  "- La `description` della scheda cliente dice chi è il cliente e cosa fa: usala come contesto per scrivere i testi della case (soprattutto la Sfida: da dove partiva il cliente), senza copiarla parola per parola. Può essere vuota: allora basati sul resto del materiale.";

/** The system prompt: `case-narrative@1`'s, its Fonti section ending with the description rule. */
export function systemPrompt(): string {
  return `${systemPromptV1()}\n${CLIENT_DESCRIPTION_RULE}`;
}
