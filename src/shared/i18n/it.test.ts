import { describe, expect, it as test } from "vitest";
import { fill, it, t } from "./it";

describe("Italian dictionary", () => {
  test("resolves dot-path keys", () => {
    expect(t("shell.nav.caseStudies")).toBe("Case history");
    expect(t("status.in_review")).toBe("Da approvare");
  });

  test("throws on a path that is not a string", () => {
    // @ts-expect-error -- not a leaf key
    expect(() => t("shell.nav")).toThrow(/Missing dictionary entry/);
  });

  test("uses no exclamation marks", () => {
    expect(JSON.stringify(it)).not.toContain("!");
  });
});

describe("fill", () => {
  test("inserts params into a dictionary template", () => {
    expect(fill(t("caseStudies.noResults"), { query: "Città" })).toBe("Nessuna case history per “Città”.");
  });

  test("inserts values verbatim, including replacement patterns and braces", () => {
    expect(fill("a {query} b", { query: "$& $1 {query}" })).toBe("a $& $1 {query} b");
    expect(fill("{n} di 3", { n: 2 })).toBe("2 di 3");
  });

  test("leaves placeholders without a param untouched", () => {
    expect(fill("{query} {other}", { query: "x" })).toBe("x {other}");
  });
});

describe("case studies table copy", () => {
  test("has the approved strings", () => {
    expect(Object.values(it.caseStudies.table.columns)).toEqual(["ID", "Case history", "Cliente", "Anno", "Stato", "Servizi", "Aggiornata", "Azioni", "Scarica", "Seleziona"]);
    expect(fill(t("caseStudies.delete.title"), { name: "Rebrand" })).toBe("Eliminare Rebrand?");
    expect(t("caseStudies.delete.confirm")).toBe("Elimina");
    expect(t("caseStudies.delete.barButton")).toBe("Elimina bozza");
    expect(t("caseStudies.delete.approvedButton")).toBe("Elimina");
    expect(t("caseStudies.delete.approvedDescription")).toBe(
      "La case history approvata sparisce da ogni elenco, insieme al materiale caricato. Non si torna indietro.",
    );
    expect(t("caseStudies.delete.statusChanged")).toBe("Nel frattempo il suo stato è cambiato, quindi non si può eliminare.");
    expect(t("caseStudies.delete.word")).toBe("elimina");
    expect(t("caseStudies.search.label")).toBe("Cerca progetto o cliente");
    expect(t("caseStudies.search.placeholder")).toBe("Cerca progetto o cliente…");
    expect(t("caseStudies.filter.all")).toBe("Tutti");
    expect(Object.values(it.caseStudies.filter.statuses)).toEqual(["Bozza", "In elaborazione", "Da approvare", "Approvato"]);
    expect(fill(t("caseStudies.noResultsStatus"), { status: "Da approvare" })).toBe("Nessuna case history in “Da approvare”.");
    expect(fill(t("caseStudies.noResultsQueryStatus"), { query: "lum", status: "Da approvare" })).toBe("Nessuna case history per “lum” in “Da approvare”.");
    expect(t("caseStudies.clearSearch")).toBe("Azzera i filtri");
    expect(t("caseStudies.empty")).toBe(
      "Qui raccoglierai le storie dei vostri progetti. Parti dal materiale di un lavoro appena chiuso.",
    );
    expect(t("caseStudies.emptyAction")).toBe("Crea la prima");
    expect(t("caseStudies.narrowScreen")).toBe("Questa pagina dà il meglio su uno schermo più grande.");
    expect(t("caseStudies.table.caption")).toBe("Elenco delle case history");
    expect(t("caseStudies.loading")).toBe("Un attimo…");
  });
});

describe("library copy (Story 5.1)", () => {
  test("has the approved strings", () => {
    expect(t("library.title")).toBe("Galleria");
    expect("soon" in it.library).toBe(false);
    expect(t("library.search.label")).toBe(t("caseStudies.search.label"));
    expect(t("library.search.placeholder")).toBe(t("caseStudies.search.placeholder"));
    expect(Object.values(it.library.facets)).toEqual(["Cliente", "Anno"]);
    expect(t("library.active.clearAll")).toBe("Azzera tutto");
    expect(fill(t("library.active.remove"), { value: "Lumen Srl" })).toBe("Togli Lumen Srl");
    expect(fill(t("library.active.query"), { query: "lum" })).toBe("“lum”");
    expect(fill(t("library.noResults"), { query: "lum" })).toBe("Nessun risultato per “lum”.");
    expect(t("library.noResultsFilters")).toBe("Nessun risultato con questi filtri.");
    expect(t("library.clearSearch")).toBe("Azzera ricerca e filtri");
    expect(t("library.empty")).toBe("Ancora nessuna case history approvata.");
    expect(fill(t("library.pager.page"), { n: 2 })).toBe("Pagina 2");
    expect(t("library.pager.previous")).toBe("Pagina precedente");
    expect(t("library.pager.next")).toBe("Pagina successiva");
    expect(Object.values(it.caseViews)).toEqual(["Vista", "Tabella", "Galleria"]);
  });
});

describe("clients copy", () => {
  test("has the approved strings", () => {
    expect(t("shell.nav.clients")).toBe("Clienti");
    expect(t("clients.heading")).toBe("Clienti");
    expect(Object.values(it.clients.table.columns)).toEqual(["ID", "Cliente", "Case history"]);
    expect(t("clients.add")).toBe("Aggiungi cliente");
    expect(t("clients.edit")).toBe("Modifica");
    expect(t("clients.empty")).toBe("Ancora nessun cliente. Aggiungi il primo e partiamo.");
    expect(t("clients.errors.nameTaken")).toBe("C’è già un cliente con questo nome.");
    expect(t("clients.detail.industries")).toBe("Settore");
    expect(t("clients.detail.noCases")).toBe("Nessuna case history per questo cliente, per ora.");
  });
});

describe("client panel copy", () => {
  test("has the approved strings", () => {
    expect(t("clientPanel.addTitle")).toBe("Nuovo cliente");
    expect(t("clientPanel.editTitle")).toBe("Modifica cliente");
    expect(t("clientPanel.addNote")).toBe("Il codice si genera da solo e non cambia mai.");
    expect(fill(t("clientPanel.editNote"), { code: "LUM" })).toBe(
      "Il codice LUM resta lo stesso. Quello che cambi qui si aggiorna in tutte le sue case history.",
    );
    expect(Object.values(it.clientPanel.details.labels)).toEqual([
      "Nome",
      "Settore",
      "Descrizione",
      "Logo",
      "Immagini",
      "Contesto",
      "Soluzione",
    ]);
    expect(t("story.results.title")).toBe("Risultati");
    expect(t("story.results.hint")).toBe("Fino a 3 numeri. Facoltativo.");
    expect(it.story.results.placeholders).toEqual([
      { label: "Candidature ricevute", value: "+180%" },
      { label: "Visualizzazioni video", value: "2,4M" },
      { label: "Follower su LinkedIn", value: "+35%" },
    ]);
    expect(t("story.results.halfRow")).toBe("Scrivi sia cosa misuri sia il numero.");
    expect(t("story.testimonial.title")).toBe("Testimonial");
    expect(t("story.testimonial.hint")).toBe("Facoltativo.");
    expect(t("story.testimonial.quotePlaceholder")).toBe("Una frase del cliente, tra virgolette nel suo stile");
    expect(t("story.testimonial.authorPlaceholder")).toBe("Nome Cognome, ruolo");
    expect(t("story.testimonial.missingQuote")).toBe("Manca la frase.");
    expect(t("clientPanel.details.sector.placeholder")).toBe("Per esempio: Nautica");
    expect(t("clientPanel.details.sector.add")).toBe("Aggiungi");
    expect(t("clientPanel.details.sector.addFailed")).toBe("Non siamo riusciti ad aggiungerlo. Riprova.");
    expect(JSON.stringify(it)).not.toContain("Puoi sceglierne più di uno.");
    expect(t("clientPanel.details.namePlaceholder")).toBe("Ragione sociale o nome del brand");
    expect(t("clientPanel.details.descriptionPlaceholder")).toBe("Facoltativa. Serve solo come contesto all’AI per scrivere i testi delle case history.");
    expect(t("clientPanel.details.logoReplaceHint")).toBe("Se lo sostituisci, il vecchio logo viene eliminato.");
    expect(Object.values(it.clientPanel.details.placeholders).every((line) => line.length > 0 && !line.includes("\n"))).toBe(true);
    expect(fill(t("clientPanel.images.counter"), { n: 2, max: 3 })).toBe("2 di 3");
    expect(fill(t("clientPanel.images.hint"), { min: 2, max: 3, px: 1600, types: "PNG, JPEG o WebP" })).toBe(
      "Da 2 a 3, almeno 1600 px sul lato corto. PNG, JPEG o WebP.",
    );
    expect(fill(t("clientPanel.images.errors.limit"), { max: 3 })).toBe("Al massimo 3 file.");
    expect(fill(t("clientPanel.images.errors.pixels"), { min: 1600, max: 8000 })).toContain("1600 px sul lato corto");
    expect(t("clientPanel.layout")).toBe("Modifica layout");
    expect(t("clientPanel.layoutReason")).toBe("Serve un’introduzione pronta o una case approvata.");
    expect(fill(t("clientPanel.details.nextReason"), { fields: "Settore, Logo" })).toBe("Per andare avanti manca: Settore, Logo.");
  });
});

describe("wizard copy", () => {
  test("has the approved strings", () => {
    expect(t("wizard.eyebrow")).toBe("Nuova case history");
    expect(t("wizard.back")).toBe("Torna alle case history");
    expect(Object.values(it.wizard.steps)).toEqual(["Dettagli", "Materiale", "Genera"]);
    expect(Object.values(it.wizard.fields)).toEqual(["Nome progetto", "Titolo della case history", "Cliente", "Anno", "Servizi"]);
    expect(t("wizard.errors.businessLine")).toBe("Scegli un servizio.");
    expect(t("wizard.unsavedConfirm")).toBe("Quello che hai scritto non è ancora salvato. Vuoi uscire lo stesso?");
    expect(fill(t("wizard.nextReason"), { fields: "Titolo della case history, Servizi" })).toBe("Per andare avanti manca: Titolo della case history, Servizi.");
    expect("locales" in it.wizard).toBe(false);
    expect("locale" in it.wizard.errors).toBe(false);
    expect(t("wizard.requiredMark")).toBe("*");
    expect(fill(t("wizard.tabTitle"), { title: "Rebranding Lumen", app: "MAC Recap" })).toBe("Rebranding Lumen · MAC Recap");
    expect(fill(t("wizard.noClientMatch"), { link: t("wizard.noClientsLink") })).toBe("Nessun cliente con questo nome. Aggiungilo dalla pagina Clienti.");
    expect(t("wizard.next")).toBe("Avanti");
    expect(t("wizard.errors.name")).toBe("Dai un nome al progetto.");
    expect(t("wizard.errors.title")).toBe("Dai un titolo alla case history.");
    expect(t("wizard.errors.client")).toBe("Scegli per quale cliente è.");
    expect(fill(t("wizard.clientOption"), { name: "Lumen Srl", code: "LUM" })).toBe("Lumen Srl (LUM)");
    expect(fill(t("wizard.noClients"), { link: t("wizard.noClientsLink") })).toBe("Non c’è ancora nessun cliente. Aggiungilo dalla pagina Clienti.");
    expect(t("wizard.clientPlaceholder")).toBe("Cerca o scegli un cliente");
    expect(t("wizard.errors.clientNotFound")).toMatch(/^Questo cliente non c’è più\. Ricarica la pagina/);
    expect(fill(t("wizard.errors.year"), { min: 1900, max: 2100 })).toBe("Scrivi un anno tra il 1900 e il 2100.");
    expect(t("wizard.errors.generic")).toMatch(/^Non siamo riusciti a creare la case history\./);
    expect(t("wizard.stepper.goTo")).toBe("vai a");
    expect(t("wizard.loadFailed")).toBe("Non riusciamo ad aprire questa case history. Riprova tra qualche istante.");
  });

  test("names each missing required field", () => {
    expect(t("wizard.errors.name")).toContain("nome");
    expect(t("wizard.errors.title")).toContain("titolo");
    expect(t("wizard.errors.client")).toContain("cliente");
  });
});

describe("business line copy", () => {
  test("has the owner's labels in display order", () => {
    expect(Object.keys(it.businessLines)).toEqual(["branding", "social_media", "video", "web_design", "advertising", "eventi", "sviluppo", "campagna_comunicazione", "editorial_design", "report", "ux_ui_design", "app", "fotografia", "packaging_design"]);
    expect(Object.values(it.businessLines)).toEqual(["Branding", "Social media", "Video & Motion", "Web design", "Advertising", "Eventi", "Sviluppo", "Campagna di comunicazione", "Editorial Design", "Report", "UX/UI design", "App", "Fotografia", "Packaging Design"]);
  });
});

describe("material step copy", () => {
  const m = it.wizard.material;

  test("has the mockup strings", () => {
    expect(t("wizard.material.heading")).toBe("Porta qui il materiale del progetto");
    expect(t("wizard.material.drop.lead")).toBe("Trascina qui i file o");
    expect(t("wizard.material.drop.browse")).toBe("sfoglia");
    expect(fill(t("wizard.material.drop.hint"), { max: 20, size: 50 })).toBe("Fino a 20 file, massimo 50 MB l’uno.");
    expect(Object.values(m.drop.types)).toEqual(["PDF", "DOCX", "TXT / MD", "PNG / JPG / WEBP", "MP4 / MOV"]);
    expect(t("wizard.material.list.label")).toBe("Materiale");
    expect(fill(t("wizard.material.list.count"), { n: 4, max: 20 })).toBe("4 / 20 file");
    expect(t("wizard.material.list.favourite")).toBe("Preferito");
    expect(fill(t("wizard.material.list.remove"), { name: "a.pdf" })).toBe("Rimuovi a.pdf");
    expect(t("wizard.material.nextReason")).toBe("Aggiungi almeno un file per andare avanti.");
  });

  test("has the rejection and failure lines", () => {
    expect(fill(t("wizard.material.errors.tooLarge"), { size: 50 })).toBe("Supera i 50 MB, non l’abbiamo caricato.");
    expect(t("wizard.material.errors.type")).toBe(
      "Questo formato non lo leggiamo. Usa immagini, video, testi o PDF.",
    );
    expect(fill(t("wizard.material.errors.limit"), { max: 20 })).toBe("Hai raggiunto i 20 file. Questo non è stato caricato.");
    expect(t("wizard.material.errors.failed")).toBe("Caricamento non riuscito.");
    expect(t("wizard.material.errors.storage")).not.toBe("");
    expect(t("wizard.material.errors.rejected")).not.toBe("");
  });
});

describe("wizard details copy", () => {
  test("has the approved strings", () => {
    expect(t("wizard.details.heading")).toBe("Raccontaci il progetto");
    expect(it.wizard.details.labels).toEqual({ context: "Contesto", solution: "Soluzione" });
    expect(it.wizard.details.placeholders).toEqual({
      title: "Il titolo grande della presentazione, del carosello e del video",
      context: "Da dove siete partiti? Cosa serviva al cliente, e perché?",
      solution: "Cosa avete fatto, e con quale idea?",
    });
    // Risultati and Testimonial share the client panel's copy (Story 2.21).
    expect(t("story.errors.saveFailed")).toBe("Non salvato. Modifica il testo per riprovare.");
    expect(fill(t("story.errors.tooLong"), { max: 20 })).toBe("Al massimo 20 caratteri.");
    expect(fill(t("wizard.details.counter"), { n: 2, total: 2 })).toBe("2 di 2 compilati");
    expect(t("wizard.details.errors.saveFailed")).toBe("Non salvato. Modifica il testo per riprovare.");
    expect(fill(t("wizard.details.errors.tooLong"), { max: 5000 })).toBe("Al massimo 5000 caratteri.");
  });
});

describe("wizard generate copy", () => {
  test("has the approved strings", () => {
    expect("generatePlaceholder" in it.wizard).toBe(false);
    expect(fill(t("wizard.generate.counter"), { n: 3, m: 1, total: 2 })).toBe("3 file, 1 di 2 dettagli compilati");
    expect(t("wizard.generate.action")).toBe("Genera");
    expect(t("wizard.generate.retry")).toBe("Riprova");
    expect(t("wizard.generate.noMaterial")).toBe("Aggiungi almeno un file per poter generare.");
    expect(t("wizard.generate.waiting.heading")).toBe("Stiamo scrivendo la case history");
    expect(t("wizard.generate.failed")).toMatch(/^L’ultima generazione non è andata a buon fine\./);
    expect(t("caseStudies.table.stillGenerating")).toBe("Ancora in elaborazione");
  });

  test("the new calls to action are at most three words", () => {
    for (const label of [it.wizard.generate.action, it.wizard.generate.retry]) {
      expect(label.split(/\s+/).length, label).toBeLessThanOrEqual(3);
    }
  });
});

describe("voice", () => {
  /** Every call to action people press: short, and no two the same on the shell. */
  const actions = [
    it.shell.nav.newCaseStudy,
    it.caseStudies.emptyAction,
    it.caseStudies.add,
    it.clients.add,
    it.clients.edit,
    it.clients.detail.newCase,
    it.home.start.action,
    it.home.seeAll,
    it.wizard.next,
    it.clientPanel.add,
    it.clientPanel.save,
    it.clientPanel.layout,
    it.clientPanel.delete.button,
    it.caseStudies.delete.barButton,
    it.caseStudies.delete.approvedButton,
    it.configurator.approvedEdit.update,
    it.configurator.approvedEdit.discard,
  ];

  test("calls to action are at most three words", () => {
    // owner wording, 2026-10-21: the client page's button keeps its four words.
    const allowedLonger = new Set<string>([it.clients.detail.newCase]);
    for (const label of actions) {
      if (allowedLonger.has(label)) continue;
      expect(label.split(/\s+/).length, label).toBeLessThanOrEqual(3);
    }
  });

  test("calls to action never repeat", () => {
    expect(new Set(actions).size).toBe(actions.length);
  });

  test("the Home greets by name", () => {
    expect(fill(t("home.greeting"), { name: "Sonja" })).toBe("Ciao, Sonja");
  });

  test("names the appearance choices", () => {
    expect([it.shell.theme.system, it.shell.theme.light, it.shell.theme.dark]).toEqual(["Automatico", "Chiaro", "Scuro"]);
  });
});

describe("configurator copy", () => {
  test("has the approved strings", () => {
    expect(t("configurator.back")).toBe("Torna alle case history");
    expect(t("configurator.narrowScreen")).toBe("Il configuratore ha bisogno di uno schermo più grande.");
    expect([it.configurator.formats.presentazione_16_9, it.configurator.formats.carosello_1_1, it.configurator.formats.video_9_16]).toEqual([
      "Presentazione",
      "Carosello",
      "Video",
    ]);
    expect([t("configurator.saved"), t("configurator.undo"), t("configurator.redo"), t("configurator.approve")]).toEqual([
      "Salvato",
      "Annulla",
      "Ripeti",
      "Approva",
    ]);
    expect(t("configurator.soon")).toBe("Arriva presto");
    expect([t("configurator.saving"), t("configurator.retrying"), t("configurator.saveBanner")]).toEqual([
      "Salvataggio…",
      "Non salvato. Nuovo tentativo…",
      "Le modifiche non si salvano. Tieni aperta questa scheda.",
    ]);
    expect([t("configurator.undoHint"), t("configurator.redoHint")]).toEqual(["Annulla (⌘Z)", "Ripeti (⇧⌘Z)"]);
    expect(t("configurator.overflow")).toBe("Il testo non entra");
    expect(t("configurator.editSoon")).toBe("Questo testo si potrà modificare presto.");
    // Story 4.9: an approved case's copy.
    expect(t("configurator.approvedEdit.banner")).toBe("Approvata. Le modifiche vanno online quando le salvi.");
    expect([t("configurator.approvedEdit.update"), t("configurator.approvedEdit.discard")]).toEqual(["Salva le modifiche", "Scarta le modifiche"]);
    expect([t("configurator.approvedEdit.discardTitle"), t("configurator.approvedEdit.discardDescription")]).toEqual([
      "Scartare le modifiche?",
      "Torni alla versione approvata.",
    ]);
    expect([t("configurator.approvedEdit.discardConfirm"), t("configurator.approvedEdit.cancel")]).toEqual(["Scarta", "Annulla"]);
    expect(t("configurator.approvedEdit.notSaved")).toBe("Non abbiamo salvato le ultime modifiche, quindi non sono online. Riprova tra poco.");
    expect(t("configurator.approvedEdit.updated")).toBe("Modifiche salvate. Ora sono online.");
    expect([t("configurator.approvedEdit.updateFailed"), t("configurator.approvedEdit.discardFailed")]).toEqual([
      "Non siamo riusciti a salvare le modifiche. Riprova.",
      "Non siamo riusciti a scartare le modifiche. Riprova.",
    ]);
    // Owner 2026-11-30: Esporta in an approved case's configurator.
    expect([t("download.caseExportLabel"), t("download.caseExportTitle")]).toEqual(["Esporta la case {name}", "Esporta {name}"]);
    // Story 4.11b: Salva on an approved intro names the client's materials, not the case page.
    expect([t("configurator.fields.clientHeading"), t("configurator.fields.caseHeading"), t("configurator.fields.replaceLogo")]).toEqual([
      "Dati del cliente",
      "Dati della case",
      "Sostituisci logo",
    ]);
    expect(t("configurator.fields.needService")).toBe("Serve almeno un servizio.");
    expect(t("configurator.fields.needLogo")).toBe("Aggiungi prima il logo del cliente.");
    expect(t("configurator.fields.fromEditor")).toBe("Modificalo dall’editor.");
    expect(fill(t("configurator.fields.yearRange"), { min: 1900, max: 2100 })).toBe("Scrivi un anno tra 1900 e 2100.");
    expect(t("configurator.fields.errors.CLIENT_NAME_TAKEN")).toBe("C’è già un cliente con questo nome.");
    expect(fill(t("configurator.text.heading"), { format: "Carosello" })).toBe("Testo · Carosello");
    expect([t("configurator.text.style"), t("configurator.text.align"), t("configurator.text.colour"), t("configurator.text.columns")]).toEqual([
      "Stile",
      "Allinea",
      "Colore",
      "Colonne",
    ]);
    expect([t("configurator.text.alignLeft"), t("configurator.text.alignCentre"), t("configurator.text.alignRight")]).toEqual(["Sinistra", "Centro", "Destra"]);
    expect([t("configurator.text.transparent"), t("configurator.text.oneColumn"), t("configurator.text.twoColumns")]).toEqual([
      "Trasparente",
      "Una colonna",
      "Due colonne",
    ]);
    expect([t("configurator.group.heading"), t("configurator.group.top"), t("configurator.group.centre"), t("configurator.group.bottom")]).toEqual([
      "Allineamento nel blocco",
      "In alto",
      "Al centro",
      "In basso",
    ]);
    expect(t("configurator.group.splitOne")).toBe("Distanziati: il primo testo in alto, il resto in basso");
    expect(fill(t("configurator.group.splitMany"), { n: 2 })).toBe("Distanziati: i primi 2 testi in alto, il resto in basso");
    expect(fill(t("configurator.soonMessage"), { tool: "Layout" })).toBe("Layout arriva presto.");
    expect(Object.values(it.configurator.edit)).toEqual([
      "Seleziona un blocco, oppure trascina l’elemento dentro un blocco.",
      "Questo blocco è pieno. Usa un altro blocco.",
      "Questa pagina ha già 6 blocchi.",
      "Blocco copiato.",
      "Blocco tagliato.",
      "Elemento eliminato. ⌘Z per annullare.",
      "Blocco eliminato. ⌘Z per annullare.",
      "Rimuovi elemento",
      "Rimuovi blocco",
      "Trascina qui un elemento",
      "Trascina l’elemento dentro un blocco.",
      "Blocco",
      "La pagina ha {k} blocchi in più di questo layout: toglili prima.",
      "La pagina ha 1 blocco in più di questo layout: toglilo prima.",
      "Scrivi un colore come #2977FF.",
      "Questo caso non ha né risultati né testimonianza.",
    ]);
    expect(Object.values(it.configurator.newTexts)).toEqual(["Nuovo titolo", "Scrivi qui il testo.", "+00%", "«La citazione del cliente.»", "Etichetta", "Titolo"]);
    expect(t("configurator.trial.title")).toBe("Bozza di prova");
    // Owner, 2026-12-02: a page's label is its number only.
    expect(fill(t("configurator.canvas.pageLabel"), { n: 2 })).toBe("2");
    expect([t("configurator.canvas.brandNote"), t("configurator.canvas.brandOutroNote")]).toEqual(["Pagina fissa di MAC.", "Pagina fissa di MAC."]);
    expect([t("configurator.pages.restore"), t("configurator.pages.deleteText"), t("configurator.pages.addSide")]).toEqual(["Ripristina", "Elimina", "+ Nuova pagina"]);
    expect([t("configurator.elements.group"), t("configurator.elementTypes.text_group")]).toEqual(["Blocco testi", "Blocco testi"]);
    expect(t("caseStudies.delete.inReviewButton")).toBe("Scarta case");
    expect(t("configurator.canvas.move")).toBe("⠿ Sposta");
    // Story 4.5c-2: the client's images and videos in a case's Media tab.
    expect(t("configurator.media.clientGroup")).toBe("Del cliente");
    expect(t("configurator.canvas.moveHint")).toBe("Trascina su un altro blocco per scambiarli, o su un’altra pagina per spostarlo");
    expect(Object.values(it.configurator.sections)).toEqual(["Intro", "Output", "Risultati"]);
    expect([
      t("configurator.tools.layout"),
      t("configurator.tools.elements"),
      t("configurator.tools.background"),
      t("configurator.tools.deletePage"),
    ]).toEqual(["Layout", "Elementi", "Sfondo", "Elimina pagina"]);
    expect([t("configurator.tools.shuffle"), t("configurator.tools.colour"), t("configurator.tools.colourField")]).toEqual(["Mescola", "Colore", "Colore dello sfondo"]);
    expect(it.configurator.tools.swatches).toEqual({
      "#ffffff": "Bianco",
      "#ededf0": "Grigio",
      "#012234": "Blu notte",
      "#defe56": "Lime",
      "#2977ff": "Blu",
      transparent: "Trasparente",
    });
    expect(Object.values(it.configurator.elements)).toEqual([
      "Blocco",
      "Blocco testi",
      "Titolo",
      "Testo",
      "Numero",
      "Citazione",
      "Etichetta",
      "Immagine",
      "Video",
      "Animazione",
      "Mockup",
    ]);
    expect([t("configurator.tabs.pages"), t("configurator.tabs.media"), t("configurator.search.placeholder")]).toEqual(["Pagine", "Media", "Cerca"]);
    expect([t("configurator.panels.hideLeft"), t("configurator.panels.showLeft")]).toEqual([
      "Nascondi il pannello a sinistra",
      "Mostra il pannello a sinistra",
    ]);
  });

  test("has the Anteprima, Instagram and Animazione testi strings", () => {
    expect([t("configurator.preview.enter"), t("configurator.preview.leave")]).toEqual(["Anteprima", "Torna all’editor"]);
    expect([t("configurator.preview.previous"), t("configurator.preview.next")]).toEqual(["Pagina precedente", "Pagina successiva"]);
    expect(fill(t("configurator.preview.slide"), { i: 3, n: 7, name: "La sfida" })).toBe("3 di 7 · La sfida");
    expect(it.configurator.preview.instagram).toEqual({
      label: "Anteprima Instagram",
      off: "Nessuna",
      reel: "Reel",
      story: "Storia",
      account: "mac.creativetech",
      avatar: "mac",
      clock: "9:41",
      follow: "Segui",
      forYou: "Per te",
      friends: "Amici",
      message: "Invia messaggio…",
      time: "9 min",
    });
    expect(t("configurator.textAnimation")).toBe("Animazione testi");
  });
});

describe("draft ready toast copy (Story 3.8)", () => {
  test("has the approved strings", () => {
    expect(fill(t("draftReady.title"), { name: "Rebrand Lumen" })).toBe("Rebrand Lumen è pronta da rivedere.");
    expect(t("draftReady.open")).toBe("Apri");
    expect(t("draftReady.close")).toBe("Chiudi notifica");
    expect(t("draftReady.region")).toBe("Notifiche");
  });

  test("its call to action is at most three words", () => {
    expect(it.draftReady.open.split(/\s+/).length).toBeLessThanOrEqual(3);
  });
});

describe("case view copy", () => {
  test("has the approved strings", () => {
    expect(t("caseView.back")).toBe("Torna alle case history");
    expect(t("caseView.edit")).toBe("Modifica");
    expect(t("caseView.collections.heading")).toBe("Raccolte");
    expect(t("caseView.collections.empty")).toBe("Non è in nessuna raccolta.");
    expect(t("caseStudies.table.edit")).toBe("Modifica");
    expect(fill(t("caseStudies.table.editLabel"), { name: "Rebrand" })).toBe("Modifica Rebrand");
  });
});

describe("collections copy (Story 5.10a)", () => {
  test("has the spec's strings", () => {
    expect(t("shell.nav.collections")).toBe("Raccolte");
    expect(t("collections.title")).toBe("Raccolte");
    expect(t("library.select.create")).toBe("Crea raccolta");
    expect(fill(t("library.select.count"), { n: 3 })).toBe("3 selezionate");
    expect(t("collection.pages.moveUp")).toBe("Sposta su");
    expect(t("collection.pages.moveDown")).toBe("Sposta giù");
    expect(t("collection.pages.remove")).toBe("Rimuovi dalla raccolta");
    expect(t("collection.pages.unavailable")).toBe("Non disponibile");
    expect(t("collection.orderFailed")).toBe("Ordine non salvato. Riprova.");
    expect(t("collection.remove.last")).toBe("Una raccolta ha almeno una case.");
    expect(t("collection.add.button")).toBe("Aggiungi casi");
    expect(t("collection.add.confirm")).toBe("Aggiungi");
  });

  test("its calls to action are at most three words", () => {
    for (const label of [it.library.select.create, it.library.select.clear, it.collections.emptyAction, it.collection.add.button, it.collection.tags.edit, it.collections.delete.confirm, it.collections.add, it.collections.clearSearch, it.collections.create.next, it.collections.create.back, it.clients.select.create, it.clients.select.clear]) {
      expect(label.split(/\s+/).length, label).toBeLessThanOrEqual(3);
    }
  });
});
