import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { callFailure, FALLBACK_BETA, MAX_TOKENS, NARRATIVE_MODEL, servedByFallback } from "@/modules/generation/adapters/anthropic/narrative-generator";
import { PROMPT_VERSION, systemPrompt } from "@/modules/generation/adapters/prompts/collection-post.v1";
import type { CollectionPostRequest, CollectionPostWriter } from "@/modules/generation/ports/collection-post-writer";
import { log } from "@/shared/log";
import { err, ok } from "@/shared/result";

/** The post's texts only: no layout, image or file (images are chosen in code). Lengths and theme count are checked by the text source. */
export const collectionPostOutputSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  themes: z.array(z.object({ label: z.string(), head: z.string(), body: z.string() })),
});

/** The user turn: the collection's name and tags, then each case's client, sector, services and texts, as labelled lines. */
export function buildCollectionPostContent(request: CollectionPostRequest): string {
  const { collection, cases } = request;
  const list = (values: readonly string[]) => (values.length === 0 ? "—" : values.join(", "));
  const lines = [
    "# Raccolta",
    `Nome: ${collection.name}`,
    `Servizi (tag): ${list(collection.businessLines)}`,
    `Settori (tag): ${list(collection.industries)}`,
    "",
  ];
  cases.forEach((c, i) => {
    lines.push(`# Progetto ${i + 1}`, `Cliente: ${c.clientName}`);
    if (c.clientSector !== null && c.clientSector.trim() !== "") lines.push(`Settore del cliente: ${c.clientSector}`);
    lines.push(`Servizi: ${list(c.businessLines)}`);
    for (const t of c.texts) lines.push(`${t.label}: ${t.text}`);
    lines.push("");
  });
  lines.push(`Scrivi il post in italiano (${request.locale}), seguendo le linee guida e i limiti di lunghezza.`);
  return lines.join("\n");
}

/**
 * The Anthropic collection post writer: as the narrative generator, one `beta.messages.parse`
 * call with the zod output schema, the same model, adaptive thinking at high effort, server-side
 * refusal fallbacks, no tools and no Files API. Text only is sent. Logs only codes, the model and
 * sizes, never prompt, case text or answer.
 */
export function createAnthropicCollectionPostWriter({ apiKey, client }: { apiKey?: string; client?: Anthropic } = {}): CollectionPostWriter {
  const anthropic = client ?? new Anthropic({ apiKey, maxRetries: 2 });
  return {
    async write(request) {
      let response;
      try {
        response = await anthropic.beta.messages.parse({
          model: NARRATIVE_MODEL,
          max_tokens: MAX_TOKENS,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          thinking: { type: "adaptive" },
          output_config: { effort: "high", format: betaZodOutputFormat(collectionPostOutputSchema) },
          system: [{ type: "text", text: systemPrompt(), cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: [{ type: "text", text: buildCollectionPostContent(request) }] }],
        });
      } catch (error) {
        return callFailure(error, "collection post");
      }
      const fellBack = servedByFallback(response.usage);
      log.info(`collection post call done: ${response.model}, fell back ${fellBack}, stop ${response.stop_reason}, ${response.usage.output_tokens} output tokens`);
      if (response.stop_reason === "refusal") return err({ code: "LLM_REFUSAL", message: "The AI declined to write this collection's post." });
      if (response.stop_reason === "max_tokens") return err({ code: "LLM_TRUNCATED", message: "The AI answer was cut off." });
      const parsed = response.parsed_output;
      if (parsed === null || parsed === undefined) return err({ code: "LLM_OUTPUT_INVALID", message: "The AI answer did not match the schema." });
      return ok({ texts: { title: parsed.title, subtitle: parsed.subtitle, themes: parsed.themes }, model: response.model, fellBack, promptVersion: PROMPT_VERSION });
    },
  };
}
