import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCollectionPostContent, collectionPostOutputSchema, createAnthropicCollectionPostWriter } from "@/modules/generation/adapters/anthropic/collection-post-writer";
import { FALLBACK_BETA, NARRATIVE_MODEL } from "@/modules/generation/adapters/anthropic/narrative-generator";
import { GUIDE } from "@/modules/generation/adapters/prompts/case-narrative.v1";
import { PROMPT_VERSION, systemPrompt } from "@/modules/generation/adapters/prompts/collection-post.v1";
import { COLLECTION_POST_LIMITS, type CollectionPostRequest } from "@/modules/generation/ports/collection-post-writer";
import { COLLECTION_TEXT_LIMITS } from "@/modules/rendering";

const SECRET = "Testo riservato del progetto";
const request: CollectionPostRequest = {
  locale: "it",
  collection: { name: "Pitch moda", businessLines: ["Branding"], industries: ["Moda"] },
  cases: [
    { clientName: "Alfa", clientSector: "Moda", businessLines: ["Branding", "Video"], texts: [{ label: "Sfida · Titolo", text: SECRET }] },
    { clientName: "Beta", clientSector: null, businessLines: [], texts: [] },
  ],
};
const parsedOutput = { title: "T", subtitle: "S", themes: [{ label: "Branding", head: "H", body: "B" }] };

function fakeClient(response: Record<string, unknown> | Error) {
  const parse = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}
const reply = (over: Record<string, unknown> = {}) => ({
  model: NARRATIVE_MODEL,
  stop_reason: "end_turn",
  usage: { output_tokens: 300, iterations: null },
  parsed_output: parsedOutput,
  ...over,
});

let logged = "";
beforeEach(() => {
  logged = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    logged += String(chunk);
    return true;
  });
});

describe("Anthropic collection post writer: the request", () => {
  it("one parse call, as the case: the model constant, adaptive thinking, high effort with the zod format, default fallbacks, no tools; text only", async () => {
    const { client, parse } = fakeClient(reply());
    expect(await createAnthropicCollectionPostWriter({ client }).write(request)).toEqual({
      ok: true,
      value: { texts: parsedOutput, model: NARRATIVE_MODEL, fellBack: false, promptVersion: PROMPT_VERSION },
    });
    const params = (parse.mock.calls[0] as unknown as [Record<string, unknown> & { messages: { content: { type: string }[] }[] }])[0];
    expect(params).toMatchObject({ model: "claude-opus-5-5", betas: [FALLBACK_BETA], fallbacks: "default", thinking: { type: "adaptive" }, output_config: { effort: "high" } });
    expect(params).not.toHaveProperty("tools");
    expect(params.messages[0]!.content.map((b) => b.type)).toEqual(["text"]);
  });

  it("the content: the collection's name and tags, then each case's client, sector, services and texts", () => {
    const text = buildCollectionPostContent(request);
    expect(text).toContain("Nome: Pitch moda");
    expect(text).toContain("Servizi (tag): Branding");
    expect(text).toContain("Settori (tag): Moda");
    expect(text).toContain("Cliente: Alfa");
    expect(text).toContain("Settore del cliente: Moda");
    expect(text).toContain("Servizi: Branding, Video");
    expect(text).toContain(`Sfida · Titolo: ${SECRET}`);
    expect(text).toContain("Cliente: Beta");
    expect(text.match(/Settore del cliente/g)).toHaveLength(1);
  });

  it("the output schema: title, subtitle and themes only", () => {
    expect(collectionPostOutputSchema.safeParse(parsedOutput).success).toBe(true);
    expect(collectionPostOutputSchema.safeParse({ title: "T" }).success).toBe(false);
  });
});

describe("Anthropic collection post writer: answers and failures", () => {
  it.each([
    ["refusal", { stop_reason: "refusal" }, "LLM_REFUSAL"],
    ["max_tokens", { stop_reason: "max_tokens" }, "LLM_TRUNCATED"],
    ["no parsed output", { parsed_output: null }, "LLM_OUTPUT_INVALID"],
  ])("%s → %s", async (_name, over, code) => {
    const { client } = fakeClient(reply(over));
    expect(await createAnthropicCollectionPostWriter({ client }).write(request)).toMatchObject({ ok: false, error: { code } });
  });

  it("maps a thrown call like the case writer, and logs no case text", async () => {
    const { client } = fakeClient(new Error(SECRET));
    expect((await createAnthropicCollectionPostWriter({ client }).write(request)).ok).toBe(false);
    const { client: ok } = fakeClient(reply());
    await createAnthropicCollectionPostWriter({ client: ok }).write(request);
    expect(logged).not.toContain(SECRET);
  });
});

describe("collection-post@1, the prompt", () => {
  it("follows the copywriting guide, in Italian, naming the agency MAC, with the template's length budgets", () => {
    const prompt = systemPrompt();
    expect(PROMPT_VERSION).toBe("collection-post@1");
    expect(prompt).toContain(GUIDE);
    expect(prompt).toContain("solo MAC");
    expect(prompt).toContain(`Al massimo ${COLLECTION_TEXT_LIMITS.title} caratteri`);
    expect(prompt).toContain(`Al massimo ${COLLECTION_POST_LIMITS.themeBody} caratteri`);
    expect(prompt).toContain("da 2 a 3 temi");
  });
});
