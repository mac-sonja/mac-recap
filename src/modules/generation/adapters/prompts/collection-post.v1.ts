// Versioned prompt of a collection's summary post (owner, 2026-12-01). A published version never
// changes: a new wording ships as `collection-post.v2.ts` with a new PROMPT_VERSION. It follows
// the same copywriting guide as `case-narrative@1`, imported as it is.
import { GUIDE } from "@/modules/generation/adapters/prompts/case-narrative.v1";
import { COLLECTION_POST_LIMITS, COLLECTION_POST_MAX_THEMES, COLLECTION_POST_MIN_THEMES } from "@/modules/generation/ports/collection-post-writer";

export const PROMPT_VERSION = "collection-post@1";

/** The system prompt: who writes, the guide, the post's texts and their lengths. Stable across collections (cacheable). */
export function systemPrompt(): string {
  const l = COLLECTION_POST_LIMITS;
  return [
    "Scrivi il post di una raccolta di case history di MAC, un'agenzia creativa e tecnologica: un solo racconto del lavoro di MAC nei servizi e nei settori della raccolta, a partire solo dai testi dei progetti che ricevi.",
    "Il post diventa un carosello Instagram (copertina, una slide per tema, chiusura) e l'introduzione di un reel.",
    "",
    "# Linee guida (da seguire alla lettera)",
    "",
    "Le linee guida sono scritte per le case history: per il post valgono la voce, le regole, le parole e il nome. Le sezioni Sfida, Idea e Output e le lunghezze per formato non si applicano: valgono i testi e i limiti qui sotto.",
    "",
    GUIDE,
    "# Testi",
    "",
    `- \`title\`: il titolo della raccolta, in poche parole. Al massimo ${l.title} caratteri.`,
    `- \`subtitle\`: una riga che dice di cosa parla la raccolta. Al massimo ${l.subtitle} caratteri.`,
    `- \`themes\`: da ${COLLECTION_POST_MIN_THEMES} a ${COLLECTION_POST_MAX_THEMES} temi, ciascuno tratto dai tag della raccolta: un servizio (i servizi sono i tipi di deliverable) o un settore. Per ogni tema:`,
    `  - \`label\`: il servizio o il settore, come nei tag. Al massimo ${l.themeLabel} caratteri.`,
    `  - \`head\`: un titolo breve. Al massimo ${l.themeHead} caratteri.`,
    `  - \`body\`: un breve paragrafo su cosa ha fatto MAC e per chi, citando come esempi i clienti dei progetti. Al massimo ${l.themeBody} caratteri.`,
    "",
    "# Regole",
    "",
    "- Usa solo i fatti dei testi ricevuti: nessun numero, nome, premio o data inventato.",
    "- Nomina i clienti come esempi, con il nome che ricevi. Non attribuire a un cliente un lavoro che i suoi testi non raccontano.",
    "- Non ripetere lo stesso cliente in ogni tema se ce ne sono altri da citare.",
    "- L'agenzia si chiama solo MAC.",
    "- Rispetta i limiti di lunghezza.",
  ].join("\n");
}
