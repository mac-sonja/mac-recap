/**
 * The Italian UI dictionary: every string the tool UI shows comes from here.
 * Friendly agency voice: plain verbs, short calls to action, no exclamation marks. Keys are stable; only values change.
 */
export const it = {
  app: {
    name: "MAC Recap",
    /** Shown next to the MAC wordmark in the sidebar. */
    wordmarkSuffix: "RECAP",
  },
  shell: {
    nav: {
      label: "Navigazione principale",
      newCaseStudy: "Nuova case history",
      /** The Editor's sidebar button (owner 2026-12-14). */
      newCollection: "Nuova raccolta",
      home: "Dashboard",
      caseStudies: "Case history",
      clients: "Clienti",
      /** Account/sales/social: the library of approved cases (Story 5.1). */
      library: "Galleria",
      /** Admin: the Organizzazione screen (Story 6.3), right after Clienti. */
      organization: "Organizzazione",
      /** Every role: the collections (Story 5.10a), after the cases and the library. */
      collections: "Raccolte",
      /** After Case in the sidebar: `{n}` cases waiting for a review. */
      toReview: "{n} da approvare",
    },
    userMenu: {
      button: "Il tuo profilo",
      signOut: "Esci",
    },
    /** The appearance switch at the bottom of the sidebar. */
    theme: {
      label: "Aspetto",
      system: "Automatico",
      light: "Chiaro",
      dark: "Scuro",
    },
    noActor:
      "Non riusciamo a riconoscere il tuo profilo. Prova a ricaricare la pagina: se non basta, scrivi a un amministratore.",
  },
  /** The Dashboard (route `/home`). `{name}` is the person's first name. */
  home: {
    greeting: "Ciao, {name}",
    lead: "Ecco a che punto sono i racconti dei vostri progetti.",
    /**
     * The search at the top of the Dashboard: a live list of the cases, clients and raccolte
     * the person can open, each with its type. Enter without a pick opens Case history filtered.
     */
    search: {
      label: "Cerca progetto o cliente",
      placeholder: "Cerca…",
      /** Accessible name of the results list. */
      results: "Risultati della ricerca",
      /** `{query}` is the search text. */
      noResults: "Nessun risultato per “{query}”.",
      /** Announced after typing pauses: `{n}` matches. */
      count: "{n} risultati",
      /** The type shown after each result's title. */
      types: {
        case: "Case history",
        client: "Cliente",
        collection: "Raccolta",
      },
    },
    stats: {
      label: "In sintesi",
      toReview: "Da approvare",
      generating: "In elaborazione",
      drafts: "Bozze aperte",
    },
    review: {
      heading: "Da approvare",
      empty: "Niente da approvare. Goditi il momento.",
      /** Opens the Case table filtered to Da approvare, oldest first. */
      seeAll: "Tutte da approvare",
    },
    drafts: {
      heading: "A metà strada",
      empty: "Nessuna bozza in sospeso.",
    },
    /** One line per case, its latest change; `{name}` is the case name, shown in bold. */
    /**
     * One line per milestone, newest first (owner, 2026-10-21; milestones only 2026-12-02):
     * `{actor}` is who did it, `{name}` the case (in bold).
     */
    activity: {
      heading: "Attività",
      empty: "Ancora nessuna case history. La prima è a un clic.",
      failed: "Non siamo riusciti a caricare le attività. Ricarica la pagina per riprovare.",
      created: "{actor} ha creato {name}.",
      generate: "{actor} ha avviato la bozza di {name}.",
      generated: "La bozza di {name} è pronta da rivedere.",
      generationFailed: "Non siamo riusciti a scrivere la bozza di {name}.",
      approved: "{actor} ha approvato {name}.",
      backToDraft: "{actor} ha riportato {name} in bozza.",
    },
    seeAll: "Vedi tutte",
    start: {
      heading: "Hai chiuso un progetto?",
      body: "Carica il materiale e scrivi due righe: al racconto pensiamo insieme.",
      action: "Inizia ora",
    },
    /** The editor's Dashboard (owner 2026-12-14): totals, its raccolte to approve, and a start on a presentation. */
    editor: {
      lead: "Le case history approvate, i clienti e le raccolte del team.",
      stats: {
        cases: "Case history",
        clients: "Clienti",
        collections: "Raccolte",
      },
      /** Its own raccolte not approved yet; the card shows only while there is one (owner 2026-12-14). */
      review: {
        heading: "A metà strada",
        seeAll: "Tutte le raccolte",
        /** A raccolta's line: `{n}` cases. */
        count: "{n} case",
      },
      start: {
        heading: "Devi presentare a un cliente?",
        body: "Scegli le case giuste e mettile in una raccolta. Crea la tua presentazione, pronta da scaricare.",
        action: "Crea presentazione",
      },
    },
  },
  caseStudies: {
    heading: "Case history",
    lead: "Tutti i progetti che vale la pena raccontare, dalla prima bozza alla versione approvata.",
    table: {
      /** Read by screen readers only. */
      caption: "Elenco delle case history",
      columns: {
        id: "ID",
        name: "Case history",
        client: "Cliente",
        year: "Anno",
        status: "Stato",
        businessLine: "Servizi",
        updated: "Aggiornata",
        /** Read by screen readers only: the column of Scarica, Modifica, Duplica and Rinomina. */
        actions: "Azioni",
        /** Read by screen readers only: the Editor's Scarica column. */
        download: "Scarica",
        /** Read by screen readers only: the tick boxes for a new collection. */
        select: "Seleziona",
      },
      /** An Approvato row's link to the configurator (Story 5.2, with `edit`). */
      edit: "Modifica",
      /** Its accessible name; `{name}` is the case name. */
      editLabel: "Modifica {name}",
      /** Said politely when a click lands on an In elaborazione row, which has nowhere to go. */
      stillGenerating: "Ancora in elaborazione",
    },
    /** **Rinomina**, a row's icon (owner 2026-12-14): the case's name, in a popup. */
    rename: {
      /** The icon's tooltip, and its accessible name with `{name}`, the case name. */
      button: "Rinomina",
      label: "Rinomina {name}",
      title: "Rinomina la case history",
      field: "Nome",
      save: "Salva nome",
      working: "Salvataggio…",
      cancel: "Annulla",
      empty: "Il nome non può essere vuoto.",
      tooLong: "Massimo 120 caratteri.",
      /** The case went In elaborazione meanwhile: it can't be renamed until it is done. */
      stale: "Questa case è in elaborazione: riprova tra poco.",
      failed: "Non siamo riusciti a rinominare la case. Riprova.",
    },
    search: {
      label: "Cerca progetto o cliente",
      placeholder: "Cerca progetto o cliente…",
    },
    /** The status filter (Story 2.17): one segment per status after *Tutti*. */
    filter: {
      label: "Filtra per stato",
      all: "Tutti",
      /** Segment labels, plural, keyed by `CaseStatus`. */
      statuses: {
        draft: "Bozza",
        generating: "In elaborazione",
        in_review: "Da approvare",
        approved: "Approvato",
      },
    },
    /** `{query}` is filled with the search text. */
    noResults: "Nessuna case history per “{query}”.",
    /** No row has the filtered status (and no search text); `{status}` is its label. */
    noResultsStatus: "Nessuna case history in “{status}”.",
    /** The search and a status filter leave no rows; `{query}` is the search text, `{status}` the status label. */
    noResultsQueryStatus: "Nessuna case history per “{query}” in “{status}”.",
    clearSearch: "Azzera i filtri",
    empty: "Qui raccoglierai le storie dei vostri progetti. Parti dal materiale di un lavoro appena chiuso.",
    emptyAction: "Crea la prima",
    /** The Case history page's toolbar action (the sidebar already says *Nuova case history*). */
    add: "Crea case history",
    narrowScreen: "Questa pagina dà il meglio su uno schermo più grande.",
    /** Read by screen readers while the table loads. */
    loading: "Un attimo…",
    /** Duplica on an Approvato row (owner 2026-11-30): a copy icon left of Scarica, then a confirmation popup. */
    /**
     * Approvato → Bozza (owner, 2026-12-10): the Approvato badge opens a short menu, in the list
     * and the configurator; only the status changes. `{name}` is the case name.
     */
    statusMenu: {
      label: "Cambia lo stato di {name}",
      title: "Riportare {name} in bozza?",
      description: "Le pagine restano come sono, cambia solo lo stato. Finché non la approvi di nuovo, non compare in Galleria e nelle raccolte.",
      confirm: "Riporta in bozza",
      working: "Un attimo…",
      cancel: "Annulla",
      notApproved: "Questa case non è più approvata: ricarichiamo la pagina.",
      failed: "Non siamo riusciti a cambiare lo stato. Riprova.",
    },
    duplicate: {
      /** The row's copy icon, read by screen readers and shown on hover; `{name}` is the case name. */
      button: "Duplica {name}",
      title: "Duplicare {name}?",
      description: "Creiamo «Copia di {name}», già approvata, con le stesse pagine e una copia dei file. L’originale non cambia.",
      /** On a Bozza row (owner 2026-12-10), and a Da approvare one: its copy is a Bozza (owner 2026-12-14). */
      draftDescription: "Creiamo «Copia di {name}», in bozza, con le stesse pagine e una copia dei file. L’originale non cambia.",
      confirm: "Duplica",
      working: "Duplicazione…",
      cancel: "Annulla",
      /** Above the table once the copy exists; `{name}` and `{code}` are the copy's. */
      done: "Copia creata: {name} ({code}).",
      notApproved: "Questa case non è più approvata: ricarichiamo la lista.",
      notDraft: "Questa case non è più una bozza: ricarichiamo la lista.",
      /** On a Da approvare row (owner 2026-12-14): it went In elaborazione meanwhile. */
      notInReview: "Questa case non è più da approvare: ricarichiamo la lista.",
      failed: "Non siamo riusciti a duplicare la case. Riprova.",
    },
    /**
     * Deleting a case: a draft from its row or the opened draft (Story 4.1, owner
     * 2026-10-22), an approved case from its page (Story 5.2, owner 2026-10-28). The person
     * types *elimina* first.
     */
    delete: {
      /** The row's bin icon, read by screen readers and shown on hover; `{name}` is the case name. */
      button: "Elimina {name}",
      /** The button bottom left in an opened draft, opposite Avanti. */
      barButton: "Elimina bozza",
      /** The button bottom left of an approved case's page (Owner and Amministratore). */
      approvedButton: "Elimina",
      /** The button at the foot of a Da approvare case's configurator (owner, 2026-12-02). */
      inReviewButton: "Scarta case",
      /** Left of Approva in a Bozza's configurator (owner, 2026-12-11). */
      topButton: "Scarta e elimina",
      /** `{name}` is the case name (the Case list row). */
      title: "Eliminare {name}?",
      /** In an opened draft, whose name may be mid-edit. */
      titleOpen: "Eliminare questa bozza?",
      description: "La bozza sparisce da ogni elenco, insieme al materiale caricato. Non si torna indietro.",
      approvedDescription: "La case history approvata sparisce da ogni elenco, insieme al materiale caricato. Non si torna indietro.",
      /** A Da approvare case, from its configurator (owner 2026-11-30). */
      inReviewDescription: "La case history sparisce da ogni elenco, insieme alle pagine generate e al materiale caricato. Non si torna indietro.",
      /** The word to type, compared trimmed and case-insensitive. */
      word: "elimina",
      confirmLabel: "Per conferma, scrivi “elimina”",
      /** Why Elimina is inactive. */
      confirmReason: "Scrivi “elimina” per attivare il pulsante.",
      cancel: "Annulla",
      confirm: "Elimina",
      /** The case left Bozza since the page loaded (CASE_NOT_DELETABLE). */
      notDraft: "Nel frattempo non è più una bozza, quindi non si può eliminare.",
      /** An approved case changed status since the page loaded (CASE_NOT_DELETABLE). */
      statusChanged: "Nel frattempo il suo stato è cambiato, quindi non si può eliminare.",
      failed: "Non siamo riusciti a eliminarla. Riprova tra poco.",
    },
  },
  /** The fixed business lines (Story 2.17), keyed by `BusinessLine`, in display order. */
  businessLines: {
    branding: "Branding",
    social_media: "Social media",
    video: "Video & Motion",
    web_design: "Web design",
    advertising: "Advertising",
    eventi: "Eventi",
    sviluppo: "Sviluppo",
    campagna_comunicazione: "Campagna di comunicazione",
    editorial_design: "Editorial Design",
    report: "Report",
    ux_ui_design: "UX/UI design",
    app: "App",
    fotografia: "Fotografia",
    packaging_design: "Packaging Design",
  },
  /** The new-case-study wizard (Story 2.5): frame, stepper and step 1 Dettagli (Story 2.17). */
  wizard: {
    eyebrow: "Nuova case history",
    /** Accessible name of the top bar's back arrow. */
    back: "Torna alle case history",
    /** Read by screen readers before the case history code in the top bar. */
    caseId: "ID",
    stepper: {
      label: "Passaggi",
      /** Read by screen readers after a completed step. */
      done: "completato",
      /** Read by screen readers before the name of a step that is a link. */
      goTo: "vai a",
    },
    /** In stepper order: Dettagli, Materiale, Genera (details first again, owner 2026-12-14). */
    steps: {
      details: "Dettagli",
      material: "Materiale",
      generate: "Genera",
    },
    /** A new case's title until Dettagli gives it one: the new-case dialog asks for the client only. */
    untitled: "Nome progetto",
    fields: {
      name: "Nome progetto",
      /** The case history's title (owner, 2026-12-11): first under "Raccontaci il progetto", the intro's large title. */
      title: "Titolo della case history",
      client: "Cliente",
      year: "Anno",
      businessLine: "Servizi",
    },
    /** The Anno field's buttons (owner 2026-12-14: larger than the browser's own arrows). */
    yearStep: { down: "Anno precedente", up: "Anno successivo" },
    /** After a required field's label (case and client wizard step 1, no legend); hidden from screen readers, which read `aria-required`. */
    requiredMark: "*",
    /** The browser tab while the case wizard's Dettagli step is open; `{title}` is the live title. */
    tabTitle: "{title} · {app}",
    /** Asked before leaving step 1 with entries that can't be kept (a new case, or required fields missing). */
    unsavedConfirm: "Quello che hai scritto non è ancora salvato. Vuoi uscire lo stesso?",
    /** Why Avanti is inactive on step 1; `{fields}` names the missing ones. */
    nextReason: "Per andare avanti manca: {fields}.",
    /** Joins the `{fields}` of `nextReason`. */
    listSeparator: ", ",
    /** The step 1 client search's placeholder, shown until something is typed or a client is picked. */
    clientPlaceholder: "Cerca o scegli un cliente",
    /** A step 1 client option (and the search's text once picked): `{name}` and its `{code}`. */
    clientOption: "{name} ({code})",
    /** Step 1 with no clients: replaces the client field; Avanti stays inactive. `{link}` is `noClientsLink`, a link to /clients. */
    noClients: "Non c’è ancora nessun cliente. Aggiungilo dalla {link}.",
    /** Announced to screen readers after typing in the client search pauses: the number of matches. */
    clientCount: "{n} clienti",
    clientCountOne: "1 cliente",
    clientCountNone: "Nessun cliente trovato",
    /** Accessible name of the client search's list of options. */
    clientList: "Clienti",
    /** Under the client search when the typed text matches no client. `{link}` is `noClientsLink`. */
    noClientMatch: "Nessun cliente con questo nome. Aggiungilo dalla {link}.",
    noClientsLink: "pagina Clienti",
    /** `noClientMatch` without its link, where a `newClient` line is already under the search (the new-case dialog). */
    noClientMatchShort: "Nessun cliente con questo nome.",
    /** Always under the new-case dialog's client search (owner, 2026-12-11): the question, then `newClientLink`, a link to /clients. */
    newClient: "Nuovo cliente?",
    newClientLink: "Aggiungilo dalla pagina Clienti",
    errors: {
      name: "Dai un nome al progetto.",
      title: "Dai un titolo alla case history.",
      client: "Scegli per quale cliente è.",
      /** `CLIENT_NOT_FOUND`: the picked client is no longer in the list the page loaded. */
      clientNotFound: "Questo cliente non c’è più. Ricarica la pagina e sceglilo di nuovo.",
      /** `{min}` and `{max}` are filled with the accepted years. */
      year: "Scrivi un anno tra il {min} e il {max}.",
      businessLine: "Scegli un servizio.",
      generic: "Non siamo riusciti a creare la case history. Quello che hai scritto è ancora qui: riprova.",
      /** An existing case's details could not be saved. */
      saveFailed: "Non siamo riusciti a salvare. Quello che hai scritto è ancora qui: riprova.",
      /** `NOT_FOUND` or `STALE_STATUS`: the case was deleted or is no longer a draft. */
      notDraft: "Questa case history non è più una bozza. Torna all’elenco per vederla.",
    },
    next: "Avanti",
    cancel: "Annulla",
    /** The wizard's error boundary: the case could not be loaded. */
    loadFailed: "Non riusciamo ad aprire questa case history. Riprova tra qualche istante.",
    /** Step 1, Material (Story 2.7). */
    material: {
      heading: "Porta qui il materiale del progetto",
      /** Under the heading, as on Racconto. */
      intro: "Foto, video, presentazioni, appunti: tutto quello che hai sul progetto. L’AI parte da qui, insieme a quello che scriverai dopo.",
      drop: {
        /** Followed by the lime `browse` link. */
        lead: "Trascina qui i file o",
        browse: "sfoglia",
        /** `{max}` files, `{size}` MB each. */
        hint: "Fino a {max} file, massimo {size} MB l’uno.",
        /** No file cap (a case): `{size}` MB each. */
        hintSize: "Massimo {size} MB a file.",
        /** Accepted-type chips, in display order. */
        types: {
          pdf: "PDF",
          docx: "DOCX",
          text: "TXT / MD",
          image: "PNG / JPG / WEBP",
          video: "MP4 / MOV",
        },
      },
      list: {
        label: "Materiale",
        /** `{n}` live files of `{max}`. */
        count: "{n} / {max} file",
        /** No file cap: `{n}` live files. */
        countAll: "{n} file",
        favourite: "Preferito",
        /** Accessible name of a row's ✕; `{name}` is the file name. */
        remove: "Rimuovi {name}",
        /** Accessible name of a row's progress bar; `{name}` is the file name. */
        progress: "Caricamento di {name}",
      },
      errors: {
        /** `{size}` is the per-file limit in MB. */
        tooLarge: "Supera i {size} MB, non l’abbiamo caricato.",
        type: "Questo formato non lo leggiamo. Usa immagini, video, testi o PDF.",
        /** `{max}` is the file limit (a client's material). */
        limit: "Hai raggiunto i {max} file. Questo non è stato caricato.",
        rejected: "Il file arrivato non è quello scelto, quindi non l’abbiamo caricato.",
        failed: "Caricamento non riuscito.",
        storage:
          "Il caricamento dei file non è ancora attivo: manca lo spazio di archiviazione. Scrivi a un amministratore.",
        favourite: "Non siamo riusciti a segnare il preferito. Riprova.",
        remove: "Non siamo riusciti a rimuovere il file. Riprova.",
      },
      /** Polite live-region lines; `{name}` is the file name. */
      announce: {
        started: "Caricamento di {name} in corso.",
        done: "{name} caricato.",
        removed: "{name} rimosso.",
        /** `{message}` is the row's error line. */
        error: "{name}: {message}",
      },
      /** Why Avanti is inactive with no file. */
      nextReason: "Aggiungi almeno un file per andare avanti.",
    },
    /** Step 2, Details (Story 2.10). */
    details: {
      heading: "Raccontaci il progetto",
      /** Keyed by the details-form field (`FORM_FIELDS`). */
      labels: {
        context: "Contesto",
        solution: "Soluzione",
      },
      placeholders: {
        title: "Il titolo grande della presentazione, del carosello e del video",
        context: "Da dove siete partiti? Cosa serviva al cliente, e perché?",
        solution: "Cosa avete fatto, e con quale idea?",
      },
      /** `{n}` filled fields of `{total}`. */
      counter: "{n} di {total} compilati",
      errors: {
        saveFailed: "Non salvato. Modifica il testo per riprovare.",
        /** `{max}` is the per-field limit in characters. */
        tooLong: "Al massimo {max} caratteri.",
      },
      /** Polite live-region line when a save fails; `{field}` is the field label, `{message}` its error. */
      announceError: "{field}: {message}",
    },
    /** Step 3, Genera (Story 3.7b): the material summary, the action, the waiting screen and a failed run. */
    generate: {
      /** `{n}` files, `{m}` of `{total}` details (Contesto and Soluzione, like step 2's counter). */
      counter: "{n} file, {m} di {total} dettagli compilati",
      action: "Genera",
      retry: "Riprova",
      /** Why Genera is inactive with no file. */
      noMaterial: "Aggiungi almeno un file per poter generare.",
      /** Polite status line while the request is sent. */
      starting: "Stiamo avviando la generazione.",
      errors: {
        /** Any other failure: nothing was started. */
        generic: "Non siamo riusciti ad avviare la generazione. Riprova tra qualche istante.",
      },
      /** The last generation did not finish; material and details are untouched. */
      failed: "L’ultima generazione non è andata a buon fine. Il materiale e i dettagli sono al sicuro: riprova.",
      /** The screen shown while the case is In elaborazione. */
      waiting: {
        heading: "Stiamo scrivendo la case history",
        body: "Ci vuole un po’. Puoi restare qui o tornare all’elenco: la ritrovi in “Da approvare” appena è pronta.",
      },
    },
  },
  /**
   * Risultati and Testimonial, each in its own card: in the client panel and in the case
   * Details step (owner, 2026-10-22; Story 2.21). Same fields, limits and messages.
   */
  story: {
    /** Risultati in its own card (owner, 2026-10-22): up to 3 rows of label + value, optional. */
    results: {
      title: "Risultati",
      hint: "Fino a 3 numeri. Facoltativo.",
      /** A row's accessible names; `{n}` is the row (1–3). */
      labelName: "Risultato {n}, cosa misuri",
      valueName: "Risultato {n}, numero",
      /** Placeholders by row, as in the mock. */
      placeholders: [
        { label: "Candidature ricevute", value: "+180%" },
        { label: "Visualizzazioni video", value: "2,4M" },
        { label: "Follower su LinkedIn", value: "+35%" },
      ],
      /** Under a row with only one of its two parts: it is not saved. */
      halfRow: "Scrivi sia cosa misuri sia il numero.",
    },
    /** The client's quote in its own card (owner, 2026-10-22), optional. */
    testimonial: {
      title: "Testimonial",
      hint: "Facoltativo.",
      quoteName: "Frase del cliente",
      authorName: "Autore della frase",
      quotePlaceholder: "Una frase del cliente, tra virgolette nel suo stile",
      authorPlaceholder: "Nome Cognome, ruolo",
      /** An author without a quote: it is not saved. */
      missingQuote: "Manca la frase.",
    },
    errors: {
      /** A Risultati or Testimonial save that failed (the autosave error). */
      saveFailed: "Non salvato. Modifica il testo per riprovare.",
      /** `{max}` is the part's limit in characters. */
      tooLong: "Al massimo {max} caratteri.",
    },
  },
  /** The Clients page and a client's page (Story 2.13). Owner/designer only. */
  clients: {
    heading: "Clienti",
    lead: "Le aziende con cui abbiamo lavorato. Apri un cliente per vedere il suo profilo e le sue case history.",
    table: {
      /** Read by screen readers only. */
      caption: "Elenco dei clienti",
      columns: {
        code: "ID",
        name: "Cliente",
        caseCount: "Case history",
      },
    },
    /** A client card's case count. */
    caseCount: "{n} case history",
    caseCountOne: "1 case history",
    /** A client card's profile state: every required field filled, or not yet. */
    complete: "Profilo completo",
    incomplete: "Profilo da completare",
    /** The sort menu of the client cards. */
    sort: {
      label: "Ordina per",
      nameAsc: "Nome, A–Z",
      nameDesc: "Nome, Z–A",
      mostCases: "Più case history",
      code: "Codice",
    },
    search: {
      label: "Cerca per nome o codice",
      placeholder: "Nome o codice",
    },
    /** `{query}` is filled with the search text. */
    noResults: "Nessun cliente per “{query}”.",
    clearSearch: "Azzera la ricerca",
    empty: "Ancora nessun cliente. Aggiungi il primo e partiamo.",
    /** The empty state where clients can't be added: below 1024 px, or without `manage clients`. */
    emptyReadOnly: "Ancora nessun cliente.",
    /** Read by screen readers while the table loads. */
    loading: "Un attimo…",
    add: "Aggiungi cliente",
    /** Picking clients for a new collection: every approved case of each one. */
    select: {
      /** A card's tick box, read by screen readers; `{name}` is the client. */
      card: "Seleziona {name}",
      /** The bar over the cards; `{n}` is how many clients are ticked. */
      count: "{n} clienti selezionati",
      countOne: "1 cliente selezionato",
      create: "Crea raccolta",
      clear: "Annulla selezione",
    },
    edit: "Modifica",
    errors: {
      nameRequired: "Scrivi il nome del cliente.",
      /** `{max}` is the field limit in characters. */
      nameTooLong: "Al massimo {max} caratteri.",
      /** `{max}` is the field limit in characters (description, brief texts). */
      fieldTooLong: "Al massimo {max} caratteri.",
      nameTaken: "C’è già un cliente con questo nome.",
      codeExhausted: "Non riusciamo a creare un codice per questo nome. Prova con un nome diverso.",
      logoType: "Questo formato non va. Usa PNG, JPEG, WebP o SVG.",
      /** `{size}` is the logo limit in MB. */
      logoTooLarge: "Il logo supera i {size} MB.",
      logoEmpty: "Il file è vuoto.",
      /** `{px}` is the minimum short side in pixels. */
      logoTooSmall: "Il logo è troppo piccolo: serve almeno {px} px sul lato corto.",
      logoUnsafe: "Questo SVG contiene script o collegamenti esterni, quindi non possiamo usarlo.",
      logoUnreadable: "Non riusciamo a leggere l’immagine. Prova con un altro file.",
      logoFailed: "Il logo non è stato caricato, il resto è salvato. Premi Salva per riprovare.",
      generic: "Non siamo riusciti a salvare. Riprova.",
    },
    /** A client's page. */
    detail: {
      /** Read by screen readers before the client code. */
      code: "Codice",
      /** The industries' pill list name. */
      industries: "Settore",
      /** The logo's alt text; `{name}` is the client name. */
      logoAlt: "Logo {name}",
      casesHeading: "Le sue case history",
      noCases: "Nessuna case history per questo cliente, per ora.",
      /** The client page's own call to action (the sidebar already says *Nuova case history*). */
      newCase: "Crea nuova case history",
      back: "Clienti",
      /** Before the intro's status badge (Story 3.11): "Introduzione: Da approvare". */
      intro: "Introduzione:",
      /** After the intro's badge (Story 4.11a): opens the intro and outro in the configurator. */
      openIntro: "Apri",
      /** **Apri**'s accessible name; `{status}` is the intro's status. */
      openIntroLabel: "Apri l'introduzione e la chiusura ({status}) nel configuratore",
    },
  },
  /**
   * The client side panel (owner's mock, 2026-10-21): add and edit a client in one
   * sectioned form, over the Clienti list or the client's page.
   */
  clientPanel: {
    addTitle: "Nuovo cliente",
    editTitle: "Modifica cliente",
    /** Under the title of a new client. */
    addNote: "Il codice si genera da solo e non cambia mai.",
    /** Under the title of an existing client; `{code}` is the client code, which never changes. */
    editNote: "Il codice {code} resta lo stesso. Quello che cambi qui si aggiorna in tutte le sue case history.",
    /** The ×'s accessible name. */
    close: "Chiudi",
    cancel: "Annulla",
    /** Closing a client this panel just created whose logo never landed: it is discarded (the logo is required). */
    discardNoLogo: "Il cliente non ha ancora un logo, quindi non viene salvato. Vuoi uscire lo stesso?",
    /** The primary action on a new client. */
    add: "Aggiungi",
    /** The primary action on an existing client. */
    save: "Salva",
    details: {
      labels: {
        name: "Nome",
        industries: "Settore",
        description: "Descrizione",
        logo: "Logo",
        images: "Immagini",
        context: "Contesto",
        solution: "Soluzione",
      },
      namePlaceholder: "Ragione sociale o nome del brand",
      /** Descrizione is optional: it is only context for the AI that writes the case texts (owner, 2026-12-09). */
      descriptionPlaceholder: "Facoltativa. Serve solo come contesto all’AI per scrivere i testi delle case history.",
      /** One-line prompts in the brief textareas, as in the case Details step. */
      placeholders: {
        context: "Da dove siete partiti? Cosa serviva al cliente, e perché?",
        solution: "Cosa avete fatto, e con quale idea?",
      },
      /**
       * Settore (owner, 2026-10-22): one sector, from a shared list anyone may add to.
       * The sector labels come from the database (`client_sector`), not from here.
       */
      sector: {
        /** The add field's accessible name. */
        newName: "Nuovo settore",
        placeholder: "Per esempio: Nautica",
        /** The add button: visible text, then its accessible name (the panel has other Aggiungi). */
        add: "Aggiungi",
        addName: "Aggiungi settore",
        /** `{min}`–`{max}` characters. */
        length: "Da {min} a {max} caratteri.",
        addFailed: "Non siamo riusciti ad aggiungerlo. Riprova.",
        /** Salva or Aggiungi with a sector typed but not added. */
        pending: "Premi Aggiungi per usare questo settore.",
        /** Polite live-region line once a sector is selected from the field; `{label}` is its name. */
        selected: "{label} selezionato.",
      },
      /** `{size}` MB and `{px}` pixels on the short side (PNG, JPEG and WebP only). */
      logoHint: "PNG, JPEG, WebP o SVG fino a {size} MB. Per PNG, JPEG e WebP almeno {px} px sul lato corto.",
      /** Under the logo of a client that has one. */
      logoReplaceHint: "Se lo sostituisci, il vecchio logo viene eliminato.",
      /** Notes on a picked SVG logo (it is accepted all the same). */
      logoNotes: {
        text: "Questo SVG ha testi non trasformati in tracciati: senza il font giusto il logo cambia aspetto.",
        raster: "Questo SVG contiene un’immagine raster, quindi non è del tutto vettoriale.",
      },
      logoChoose: "Carica il logo",
      logoReplace: "Cambia logo",
      /** The logo preview's alt text; `{name}` is the client name. */
      logoAlt: "Logo {name}",
      /** Why Aggiungi or Salva is inactive; `{fields}` lists what is missing. */
      nextReason: "Per andare avanti manca: {fields}.",
      /** Joins the `{fields}` of `nextReason`. */
      listSeparator: ", ",
      errors: {
        /** A field the server found empty or outside the list. */
        required: "Questo campo serve.",
        /** A brief text that could not be saved (also the autosave error). */
        saveFailed: "Non salvato. Modifica il testo per riprovare.",
      },
      /** Polite live-region line when a save fails; `{field}` is the field label, `{message}` its error. */
      announceError: "{field}: {message}",
    },
    /** The image slots (Story 2.16's client material, images only). */
    images: {
      /** `{n}` images of `{max}` slots. */
      counter: "{n} di {max}",
      /** `{min}`–`{max}` images, `{px}` pixels on the short side, `{types}` the formats ("PNG, JPEG o WebP"). */
      hint: "Da {min} a {max}, almeno {px} px sul lato corto. {types}.",
      /** Joins the last two formats in `{types}`. */
      lastSeparator: " o ",
      /** Under a file the client has that is not an image: it holds a slot but is not counted. */
      notCounted: "Non conta come immagine.",
      /** The empty slot's visible label and its accessible name. */
      add: "Aggiungi",
      addLabel: "Aggiungi un’immagine",
      /** `{name}` is the file name. */
      remove: "Rimuovi {name}",
      /** Asked before removing a saved image leaves fewer than `{min}`: the removal is immediate. */
      belowMin: "Con meno di {min} immagini il cliente resta da completare. La togliamo comunque? Non si torna indietro.",
      /** A slot's thumbnail; `{n}` is its position. */
      alt: "Immagine {n}",
      uploading: "Caricamento…",
      /** Polite live-region lines; `{name}` is the file name. */
      announce: {
        done: "{name} caricato.",
        removed: "{name} rimosso.",
        error: "{name}: {message}",
      },
      errors: {
        /** `{types}` lists the formats ("PNG, JPEG o WebP"). */
        type: "Questo formato non va. Usa {types}.",
        empty: "Il file è vuoto, non l’abbiamo aggiunto.",
        /** `{size}` is the per-file limit in MB. */
        tooLarge: "Supera i {size} MB, non l’abbiamo caricata.",
        /** A file over the `{max}` on the server. */
        limit: "Al massimo {max} file.",
        /** More files picked at once than free slots: the extra ones are left out. */
        tooMany: "Al massimo {max} immagini: le altre non le abbiamo aggiunte.",
        /** An image under `{min}` px on the short side or over `{max}` px on a side. */
        pixels: "Le misure non vanno: serve almeno {min} px sul lato corto e al massimo {max} px per lato.",
        rejected: "Il file arrivato non è quello scelto, quindi non l’abbiamo caricato.",
        /** Any other refusal that a retry can't fix. */
        refused: "Questo file non possiamo caricarlo.",
        failed: "Caricamento non riuscito. Salva per riprovare.",
        storage: "Il caricamento dei file non è ancora attivo: manca lo spazio di archiviazione. Scrivi a un amministratore.",
        remove: "Non siamo riusciti a rimuovere l’immagine. Riprova.",
      },
    },
    /** On the client page: opens the client's file in the configurator (Story 4.12a). */
    layout: "Modifica layout",
    /** Why Modifica layout is inactive: the file would be empty (Story 4.12a). */
    layoutReason: "Serve un’introduzione pronta o una case approvata.",
    /** Elimina cliente at the bottom of the edit panel (owner, 2026-10-19). */
    delete: {
      button: "Elimina cliente",
      /** `{name}` is the client name. */
      title: "Eliminare {name}?",
      /** `{n}` is the client's non-deleted case history count (1 or more). */
      withCases: "Con lui spariscono anche le sue {n} case history, approvate comprese. Non si torna indietro.",
      /** With no case histories. */
      noCases: "Il cliente non ha case history. Una volta eliminato non si torna indietro.",
      confirmLabel: "Per conferma, scrivi il nome del cliente",
      cancel: "Annulla",
      confirm: "Elimina",
      /** Why Elimina is inactive. */
      confirmReason: "Scrivi il nome del cliente per attivare Elimina.",
      /** The name changed elsewhere since the page loaded (CLIENT_DELETE_NAME_MISMATCH). */
      nameChanged: "Nel frattempo il nome del cliente è cambiato. Ricarica la pagina e riprova.",
      /** Any other failure, a dropped connection included. */
      failed: "Non siamo riusciti a eliminare il cliente. Riprova.",
    },
  },
  /**
   * Share links (Stories 5.5–5.7, owner 2026-12-15): on an approved case's configurator **Esporta**
   * becomes **Condividi**, a menu with **Scarica** (the export popup) and **Copia link** (a popup with
   * Presentazione and its own Copia link). `page` is the public page `/s/{token}`.
   */
  share: {
    action: "Condividi",
    /** Read by screen readers on the button; `{name}` is the case name. */
    label: "Condividi {name}",
    download: "Scarica",
    copyLink: "Copia link",
    /** The second tab of a row's Condividi popup (owner 2026-12-15); its button stays Copia link. */
    linkTab: "Condividi link",
    /** The popup's title; `{name}` is the case name. */
    title: "Link di {name}",
    /** Who can open it, said plainly above the link (UX-DR22). */
    description: "Chiunque abbia il link vede la presentazione, sempre nella versione approvata. Non può scaricarla.",
    /** Read by screen readers: names the list of formats. */
    formats: "Formati",
    /** On the button for a moment after copying. */
    copied: "Copiato",
    /** Read by screen readers once the link is on the clipboard. */
    copiedStatus: "Link copiato.",
    /** The browser refused the clipboard: the link shows so it can be copied by hand. */
    copyBlocked: "Non siamo riusciti a copiarlo: selezionalo e copialo a mano.",
    /** Under a format with a live link; `{date}` is when it was created. */
    live: "Link attivo dal {date}",
    turnOff: "Disattiva",
    turnOffAsk: "Disattivare il link? Chi lo apre vedrà che non è più disponibile.",
    cancel: "Annulla",
    turnedOff: "Link disattivato. Copia link ne crea uno nuovo.",
    failed: "Non siamo riusciti a creare il link. Riprova.",
    turnOffFailed: "Non siamo riusciti a disattivare il link. Riprova.",
    notApproved: "Questa case non ha una versione approvata da condividere.",
    /** A raccolta's Condividi (owner 2026-12-16). Read by screen readers on the button, and the popup's title; `{name}` is the raccolta. */
    collectionLabel: "Condividi la raccolta {name}",
    /** Who can open a raccolta's link, said plainly above it. */
    collectionDescription: "Chiunque abbia il link vede la presentazione della raccolta, sempre aggiornata alle versioni approvate. Non può scaricarla.",
    /** A raccolta still a draft: only an approved one can be shared. */
    collectionNotApproved: "Approva la raccolta prima di condividerla.",
    close: "Chiudi",
    /** The shared link's page, outside the app. */
    page: {
      /** The tab title when the link doesn't open (also the page's heading). */
      goneTitle: "Questa case non è più disponibile",
      goneBody: "Chiedi a chi te l’ha mandata un nuovo link.",
      /** A raccolta's link that doesn't open any more (owner 2026-12-16). */
      collectionGoneTitle: "Questa raccolta non è più disponibile",
      fullscreen: "Schermo intero",
      exitFullscreen: "Esci dallo schermo intero",
      previous: "Pagina precedente",
      next: "Pagina successiva",
      /** Under the slide: where you are. */
      counter: "{i} di {n}",
      /** Read by screen readers: names the slide area; `{name}` is the case. */
      label: "Presentazione di {name}",
    },
  },
  /**
   * **Scarica** and its format picker, on a client card (the client pack) and on an
   * approved case's row. The file itself comes with Stories 5.3 and 5.9.
   */
  download: {
    action: "Scarica",
    cancel: "Annulla",
    close: "Chiudi",
    /** Read by screen readers on a case row's button; `{name}` is the case name. */
    caseLabel: "Scarica {name}",
    /** The case viewer's one-click icon (owner 2026-12-15): the format in view, no picker. */
    viewerLabel: "Scarica {format}",
    /** Read by screen readers on a client card's button; `{name}` is the client name. */
    packLabel: "Scarica il pack di {name}",
    /** The client page's button, top right (owner 2026-12-14), for every role. */
    packAction: "Scarica le case approvate",
    packTitle: "Pack di {name}",
    /** `{n}` approved cases of the client. */
    packDescription: "Intro e {n} case approvate in un solo file.",
    packDescriptionOne: "Intro e una case approvata in un solo file.",
    /** Story 5.9a: the pack's line when the client's intro isn't approved (no intro in the file). */
    packDescriptionNoIntro: "{n} case approvate in un solo file.",
    packDescriptionNoIntroOne: "Una case approvata in un solo file.",
    /** Story 5.9a: in the pack's dialog when the client's intro isn't approved (each case keeps its own). */
    packIntroNote: "L’introduzione del cliente non è approvata: ogni case tiene la sua intro e la sua chiusura.",
    /** In the pack's dialog: the client has no approved case (`NOT_APPROVED`). */
    packNotApproved: "Questo cliente non ha ancora una case approvata.",
    /** In the pack's dialog: a part of the pack has no pages in this format (`FORMAT_NOT_IN_REVISION`). */
    packFormatMissing: "Una parte del pack non ha pagine in questo formato. Scegline un altro.",
    /** The failure toast on a client's Scarica: names the client, as several toasts may show at once. */
    failedPack: "L’esportazione del pack di {name} non è finita.",
    /** Story 5.10b: a collection's export button and the dialog's confirm. */
    collectionAction: "Esporta",
    /** Read by screen readers on a collection's button; `{name}` is the collection's name. */
    collectionLabel: "Esporta la raccolta {name}",
    /** **Scarica** on a Raccolte row and a collection's detail page (owner 2026-12-14), as on a case. */
    collectionDownloadLabel: "Scarica la raccolta {name}",
    collectionTitle: "Esporta {name}",
    /** `{n}` available cases of the collection. */
    collectionDescription: "{n} case approvate in un solo file.",
    collectionDescriptionOne: "Una case approvata in un solo file.",
    /** In the collection's dialog: `{n}` "Non disponibile" cases are left out of the file. */
    collectionUnavailable: "{n} case non disponibili non saranno incluse.",
    /** In the collection's dialog: no case of the collection is available (`NOT_APPROVED`). */
    collectionNotApproved: "Questa raccolta non ha una case approvata da esportare.",
    /** In the collection's dialog: a part has no pages in this format (`FORMAT_NOT_IN_REVISION`). */
    collectionFormatMissing: "Una parte della raccolta non ha pagine in questo formato. Scegline un altro.",
    /** In the toast while exporting a collection: it changed since the request (`EXPORT_STALE`). */
    collectionStale: "La raccolta è cambiata: esportala di nuovo.",
    /** In the collection's dialog: Carosello alone while the summary post is generating, failed or missing (`POST_NOT_READY`). */
    collectionPostNotReady: "Il post della raccolta non è ancora pronto.",
    /** In the collection's dialog: Carosello was left out of a file with other formats, its post not ready yet. */
    collectionCaroselloLeftOut: "Carosello non incluso: il post della raccolta non è ancora pronto.",
    /** In the collection's dialog: more parts than one file holds (`EXPORT_TOO_LARGE`). */
    collectionTooLarge: "La raccolta è troppo grande per un solo file. Togli qualche case e riprova.",
    /** The failure toast on a collection's Esporta: names the collection. */
    failedCollection: "L’esportazione della raccolta {name} non è finita.",
    /** Owner 2026-12-11 (files made in the browser): a photo's display copy is still being made (`RENDITION_NOT_READY`). */
    renditionsNotReady: "Alcune foto sono ancora in preparazione. Riprova tra un minuto.",
    caseTitle: "Scarica {name}",
    /** Owner 2026-11-30: Esporta in an approved case's configurator; read by screen readers, and the dialog's title. */
    caseExportLabel: "Esporta la case {name}",
    caseExportTitle: "Esporta {name}",
    /** Story 5.4: one format is its own file, two or more come as one ZIP. */
    caseDescription: "Scegli uno o più formati.",
    /** Read by screen readers: names the list of formats. */
    formats: "Formati",
    soon: "In arrivo",
    /** The formats the picker offers today, keyed by `FormatId` (Video is still upcoming). */
    format: {
      presentazione_16_9: { name: "Presentazione", hint: "Per presentazioni e call" },
      carosello_1_1: { name: "Carosello 1080×1080", hint: "Instagram e LinkedIn" },
    },
    /** Formats shown greyed out with *In arrivo*. */
    upcoming: {
      video: "Video 1080×1920",
      linkedinCover: "Cover LinkedIn 1200×675",
      pngPack: "Pack PNG HD + ZIP",
    },
    /** Story 5.3: on the button while the file is made; the person can keep browsing. */
    working: "Preparo il file…",
    /** Read by screen readers once the file is downloading. */
    ready: "Il file è pronto e sta scaricando.",
    /** The toast when the export job failed for good; **Riprova** asks again. */
    failed: "L’esportazione non è finita.",
    /** The same toast on a case's Scarica: names the case, as several toasts may show at once. */
    failedCase: "L’esportazione di {name} non è finita.",
    retry: "Riprova",
    /** In the dialog: the case has no approved version (`NOT_APPROVED`). */
    notApproved: "Questa case non ha ancora una versione approvata. Approvala e poi scaricala.",
    /** In the dialog: the approved version has no pages in this format (`FORMAT_NOT_IN_REVISION`). */
    formatMissing: "La versione approvata non ha pagine in questo formato. Scegline un altro.",
  },
  /** Sign-in, sign-up and passwords (Story 6.1; open sign-up per owner, 2026-10-28). */
  auth: {
    email: "Email",
    password: "Password",
    signIn: {
      title: "Bentornato",
      lead: "Accedi con la tua email e la tua password.",
      submit: "Accedi",
      forgot: "Password dimenticata?",
      noAccount: "Prima volta qui?",
      toSignUp: "Registrati",
      invalidCredentials: "Email o password non corrette. Riprova.",
      notConfirmed: "Conferma prima la tua email: ti abbiamo mandato un link.",
      inactive: "Il tuo account non è attivo. Scrivi a un amministratore.",
      linkInvalid: "Il link è scaduto o è già stato usato. Accedi, oppure chiedi un nuovo link.",
    },
    signUp: {
      title: "Crea il tuo account",
      lead: "Per chi ha un indirizzo @{domain}. Gli altri li aggiunge un amministratore.",
      firstName: "Nome",
      lastName: "Cognome",
      team: "Cosa fai in MAC",
      teamPlaceholder: "Scegli",
      teams: {
        designer: "Designer",
        account: "Account",
        commerciale: "Commerciale",
        altro: "Altro",
      },
      otherTitle: "Il tuo ruolo",
      otherTitlePlaceholder: "Per esempio: video editor",
      designerHint: "Un amministratore approva i designer. Intanto vedi i case approvati.",
      passwordHint: "Almeno {n} caratteri.",
      submit: "Crea account",
      haveAccount: "Hai già un account?",
      toSignIn: "Accedi",
      domainNotAllowed: "Usa il tuo indirizzo @{domain}. Se non ce l'hai, chiedi a un amministratore di aggiungerti.",
      invalid: "Controlla i campi evidenziati.",
      /** `{fields}`: the labels of the fields to fix, e.g. "Cosa fai in MAC, Password". */
      invalidFields: "Da completare: {fields}.",
      sentTitle: "Controlla la posta",
      sent: "Ti abbiamo mandato un link a {email}. Aprilo per confermare l'indirizzo e entrare.",
    },
    forgot: {
      title: "Nuova password",
      lead: "Scrivi la tua email: ti mandiamo un link per sceglierne una nuova.",
      submit: "Invia il link",
      sent: "Se l'indirizzo ha un account, ti è appena arrivato un link. Controlla anche lo spam.",
      back: "Torna all'accesso",
    },
    setPassword: {
      title: "Scegli la password",
      lead: "La userai per accedere a MAC Recap con {email}.",
      submit: "Salva password",
    },
    rateLimited: "Troppi tentativi. Aspetta qualche minuto e riprova.",
    failed: "Non siamo riusciti a completare l'operazione. Riprova tra poco.",
  },
  /** The admin's Organizzazione screen (Story 6.3): people, their Permessi and their Ruolo. */
  users: {
    title: "Organizzazione",
    lead: "Chi entra in MAC Recap e cosa può fare.",
    add: "Aggiungi utente",
    columns: {
      name: "Nome",
      email: "Email",
      /** Free text: what the person does in the team; grants nothing. */
      jobTitle: "Ruolo",
      /** The fixed role (`Role`): what the person can do. */
      role: "Permessi",
      added: "Aggiunto il",
      actions: "Azioni",
    },
    /** Under the name of someone who signed up as designer and waits. */
    designerRequest: "Chiede i permessi Owner",
    approve: "Approva",
    approveLabel: "Dai a {name} i permessi Owner",
    roleLabel: "Permessi di {name}",
    jobTitleLabel: "Ruolo di {name}",
    jobTitlePlaceholder: "Aggiungi ruolo",
    remove: "Rimuovi",
    removeLabel: "Rimuovi {name}",
    you: "tu",
    empty: "Nessun utente, per ora.",
    search: {
      label: "Cerca per nome, email, ruolo o permessi",
      placeholder: "Cerca utente…",
    },
    /** `{query}` is filled with the search text. */
    noResults: "Nessun utente per “{query}”.",
    clearSearch: "Azzera la ricerca",
    addDialog: {
      title: "Aggiungi utente",
      description: "Riceverà un'email per scegliere la password.",
      firstName: "Nome",
      lastName: "Cognome",
      email: "Email",
      jobTitle: "Ruolo",
      jobTitlePlaceholder: "Per esempio: art director",
      role: "Permessi",
      submit: "Invia invito",
      cancel: "Annulla",
      close: "Chiudi",
    },
    removeDialog: {
      title: "Rimuovere {name}?",
      description: "Non potrà più entrare. I suoi case, i link e lo storico restano.",
      confirm: "Rimuovi",
      cancel: "Annulla",
    },
    added: "Invito inviato a {email}.",
    addedNoInvite: "{email} ha già un accesso: può entrare con la sua password o usare Password dimenticata.",
    errors: {
      lastAdmin: "Serve almeno un amministratore. Nomina prima qualcun altro.",
      exists: "Questa email ha già un account.",
      invalid: "Controlla i campi evidenziati.",
      invite: "Abbiamo creato l'utente ma l'email non è partita. Riprova tra poco.",
      failed: "Non siamo riusciti a salvare. Riprova.",
    },
  },
  /**
   * The library of approved cases (Story 5.1): a card grid with the table's search, the
   * Cliente and Anno facets, the active filters and numbered pages of 24.
   */
  library: {
    title: "Galleria",
    lead: "Le case history approvate, pronte da mostrare ai tuoi clienti.",
    search: {
      label: "Cerca progetto o cliente",
      placeholder: "Cerca progetto o cliente…",
    },
    /** The facets: values in one facet add up (OR), facets narrow each other (AND). */
    facets: {
      client: "Cliente",
      year: "Anno",
    },
    /** The active filters above the grid, each removable. */
    active: {
      label: "Filtri attivi",
      /** A chip's remove button, read by screen readers; `{value}` is the client or the year. */
      remove: "Togli {value}",
      /** The search text's chip; `{query}` is the search text. */
      query: "“{query}”",
      clearAll: "Azzera tutto",
    },
    /** Read by screen readers before the grid; `{n}` is how many cases match. */
    count: "{n} case history",
    /** `{query}` is the search text. */
    noResults: "Nessun risultato per “{query}”.",
    /** The facets alone leave nothing. */
    noResultsFilters: "Nessun risultato con questi filtri.",
    clearSearch: "Azzera ricerca e filtri",
    empty: "Ancora nessuna case history approvata.",
    pager: {
      label: "Pagine della galleria",
      previous: "Pagina precedente",
      next: "Pagina successiva",
      /** A page number's accessible name. */
      page: "Pagina {n}",
    },
    /** Read by screen readers while the library loads. */
    loading: "Un attimo…",
    /** Story 5.10a: picking cards for a new collection. */
    select: {
      /** A card's checkbox, read by screen readers; `{name}` is the case. */
      card: "Seleziona {name}",
      /** The bar under the header; `{n}` is how many cards are picked. */
      count: "{n} selezionate",
      countOne: "1 selezionata",
      /** More than a collection holds; `{max}` cases. */
      tooMany: "Una raccolta tiene al massimo {max} case.",
      create: "Crea raccolta",
      clear: "Annulla selezione",
    },
  },
  /** Story 5.10a: collections, named sets of approved cases from any clients, for a pitch. */
  collections: {
    title: "Raccolte",
    lead: "Le case history che hai messo insieme per un pitch, anche di clienti diversi.",
    empty: "Ancora nessuna raccolta. Scegli i tag e ti mostriamo le case che li hanno.",
    emptyAction: "Crea la prima",
    /** The toolbar's call to action, left of the search. */
    add: "Crea raccolta",
    search: {
      label: "Cerca nelle raccolte",
      placeholder: "Cerca per nome, tag o autore",
    },
    table: {
      caption: "Elenco delle raccolte",
      columns: {
        /** Owner 2026-12-14: Bozza (its creator's only) or Approvata, in the first column. */
        status: "Stato",
        name: "Raccolta",
        tags: "Tag",
        cases: "Case",
        updated: "Aggiornata",
        createdBy: "Creata da",
        actions: "Azioni",
      },
    },
    /** A raccolta's status in the list: Bozza until its creator approves it. */
    status: {
      draft: "Bozza",
      approved: "Approvata",
    },
    /** `{n}` cases in the collection. */
    caseCount: "{n} case",
    /** Who created it, when the person is no longer known. */
    unknownCreator: "—",
    /** `{query}` is the search text. */
    noResults: "Nessuna raccolta per “{query}”.",
    clearSearch: "Azzera ricerca",
    /** A row's name link, read by screen readers; `{name}` is the collection. */
    openLabel: "Apri {name}",
    /** A row's and the detail page's **Modifica** (owner 2026-12-14): it opens the collection's editor. */
    edit: "Modifica",
    editLabel: "Modifica {name}",
    /** A collection's detail page (owner 2026-12-14), read-only, as a case's. */
    detail: {
      back: "Torna alle raccolte",
      /** The cases in it, each a link to its own page. */
      casesHeading: "Case history nella raccolta",
      /** Its *Attività* (owner 2026-12-14): `{actor}` who, `{name}` the raccolta (in bold), `{n}` cases. */
      activity: {
        empty: "Ancora nessuna attività.",
        created: "{actor} ha creato {name}.",
        approved: "{actor} ha approvato {name}.",
        itemsAdded: "{actor} ha aggiunto {n} case a {name}.",
        itemsRemoved: "{actor} ha tolto {n} case da {name}.",
        renamed: "{actor} ha rinominato {name}.",
        retagged: "{actor} ha cambiato i tag di {name}.",
        exported: "{actor} ha scaricato {name}.",
      },
      /** A case with no approved revision any more. */
      unavailable: "Non disponibile",
      /** The preview with no page in the format shown (a summary post not ready yet). */
      noPages: "Nessuna pagina in questo formato per ora.",
    },
    rename: {
      button: "Rinomina",
      label: "Rinomina {name}",
      title: "Rinomina la raccolta",
      field: "Nome",
      save: "Salva nome",
      cancel: "Annulla",
      failed: "Non siamo riusciti a rinominarla. Riprova.",
    },
    /** **Duplica**: an exact copy, "{name} (copia)", after a confirmation; `{name}` is the collection. */
    duplicate: {
      button: "Duplica",
      label: "Duplica {name}",
      title: "Duplicare «{name}»?",
      confirm: "Duplica",
      cancel: "Annulla",
      failed: "Non siamo riusciti a duplicarla. Riprova.",
      gone: "La raccolta non esiste più.",
    },
    delete: {
      button: "Elimina",
      label: "Elimina {name}",
      title: "Eliminare {name}?",
      description: "La raccolta sparisce dall’elenco. Le case history restano dove sono.",
      confirm: "Elimina raccolta",
      cancel: "Annulla",
      failed: "Non siamo riusciti a eliminarla. Riprova.",
    },
    /** The name and tags dialog (create, rename, the collection's top bar). */
    form: {
      name: "Nome",
      namePlaceholder: "Per esempio: Pitch moda",
      businessLines: "Servizi",
      industries: "Settori",
      /** The sector list couldn't be read: no industry can be picked. */
      sectorsFailed: "Non siamo riusciti a caricare i settori. Ricarica la pagina e riprova.",
      errors: {
        name: "Dai un nome alla raccolta, fino a 120 caratteri.",
        businessLines: "Scegli almeno un servizio.",
        industries: "Scegli almeno un settore.",
      },
    },
    create: {
      title: "Nuova raccolta",
      /** Step 1 from picked cases (Galleria, Case history, Clienti); `{n}` is how many cases. */
      description: "{n} case, raggruppate per cliente. Dai un nome e scegli i tag.",
      /** Step 1 from Raccolte: the tags pick the cases. */
      descriptionTags: "Dai un nome e scegli i tag: poi ti mostriamo le case che li hanno.",
      /** Step 2. */
      descriptionCases: "Togli le case che non vuoi.",
      /** `{n}` is the step, out of 2. */
      step: "Passo {n} di 2",
      next: "Avanti",
      back: "Indietro",
      /** A case's tick box in step 2, read by screen readers; `{name}` is the case. */
      pick: "Includi {name}",
      /** A client's cases in step 2, read by screen readers; `{client}` is the client. */
      group: "Case di {client}",
      /** How many cases are ticked in step 2. */
      count: "{n} selezionate",
      countOne: "1 selezionata",
      /** Step 2 from tags, when no approved case has them. */
      noMatch: "Nessuna case approvata ha questi tag. Torna indietro e scegline altri.",
      /** Step 2 from picked clients, when none of them has an approved case. */
      noCases: "Questi clienti non hanno case approvate. Torna indietro o scegli altri clienti.",
      save: "Crea",
      cancel: "Annulla",
      notCollectable: "Una delle case non è più approvata. Ricarica la pagina e riprova.",
      failed: "Non siamo riusciti a creare la raccolta. Riprova.",
    },
    /** Read by screen readers while the list loads. */
    loading: "Un attimo…",
    /** A collection changed elsewhere meanwhile: the page has to be read again. */
    stale: "La raccolta è cambiata nel frattempo. Ricarica la pagina e riprova.",
  },
  /**
   * Story 5.10a: one collection, in the configurator's file view, every page read-only for now
   * (B7 makes texts editable). Pagine arranges its cases, grouped by client.
   */
  collection: {
    back: "Torna alle raccolte",
    /** Read before the cases' count in the top bar. */
    count: "{n} case",
    tags: {
      label: "Tag della raccolta",
      edit: "Modifica tag",
      title: "Tag della raccolta",
      save: "Salva tag",
      cancel: "Annulla",
      failed: "Non siamo riusciti a salvare i tag. Riprova.",
    },
    pages: {
      label: "Pagine",
      /** A client's intro and closing rows: they wrap its cases and don't move. */
      intro: "Introduzione",
      closing: "Chiusura",
      locked: "Bloccata: segue le case del cliente",
      /** MAC's own pages around a Presentazione file: they open and close it and don't move. */
      brandIntro: "Apertura MAC",
      brandOutro: "Chiusura MAC",
      brandLocked: "Bloccata: apre e chiude ogni presentazione",
      /** `{code}` and `{n}` pages of a case. */
      casePages: "{code} · {n} pagine",
      casePagesOne: "{code} · 1 pagina",
      /** An intro's or a closing's `{n}` pages. */
      pageCount: "{n} pagine",
      pageCountOne: "1 pagina",
      unavailable: "Non disponibile",
      unavailableNote: "Questa case non ha più una versione approvata.",
      /** Read with a client's group: its name. */
      group: "Cliente {name}",
      /** A row's or a group's menu; `{name}` is the case or the client. */
      menu: "Azioni per {name}",
      moveUp: "Sposta su",
      moveDown: "Sposta giù",
      remove: "Rimuovi dalla raccolta",
      /** Read by screen readers after a move; `{name}`, its place `{n}` of `{total}`. */
      moved: "{name} ora è al posto {n} di {total}.",
      dragHint: "Trascina per spostare, oppure usa il menu.",
      otherGroup: "Una case resta nel gruppo del suo cliente.",
    },
    /** The canvas headings; `{client}` is the client's name. */
    canvas: {
      intro: "Introduzione · {client}",
      closing: "Chiusura · {client}",
      /** MAC's own pages: in a collection only their title "Our projects" can be changed. */
      brandIntro: "Apertura MAC",
      brandOutro: "Chiusura MAC",
      /** `{code}` · `{name}` of a case. */
      case: "{code} · {name}",
      /** The collection's summary post (Video and Carosello). */
      summary: "Post della raccolta",
    },
    /**
     * The collection's summary post (owner, 2026-12-01): Video and Carosello show one AI-written
     * post for the whole collection instead of each case's pages. Presentazione is unchanged.
     */
    post: {
      /** Its part in Pagine. */
      part: "Post della raccolta",
      generating: "Stiamo scrivendo il post della raccolta…",
      failed: "Non siamo riusciti a scrivere il post.",
      retry: "Riprova",
      /** A collection made before posts. */
      missing: "Questa raccolta non ha ancora un post.",
      write: "Scrivi il post",
      /** The collection's cases or tags changed since the post was written. */
      stale: "Il post è stato scritto prima delle ultime modifiche a case o tag della raccolta.",
      regenerate: "Rigenera post",
      regenerateTitle: "Rigenerare il post della raccolta?",
      regenerateDescription: "Scriviamo un nuovo post dalle case e dai tag di adesso. Sostituisce quello di ora e tutte le sue modifiche: testi, pagine nascoste e ordine.",
      regenerateConfirm: "Rigenera",
      cancel: "Annulla",
      requestFailed: "Non siamo riusciti a chiedere un nuovo post. Riprova.",
    },
    remove: {
      title: "Rimuovere {name} dalla raccolta?",
      description: "La case history resta nella Galleria: esce solo da questa raccolta.",
      confirm: "Rimuovi",
      cancel: "Annulla",
      last: "Una raccolta ha almeno una case.",
      failed: "Non siamo riusciti a rimuoverla. Riprova.",
    },
    orderFailed: "Ordine non salvato. Riprova.",
    /** Story 5.11a: the collection's own edits, stored in it only. */
    edits: {
      /** Under a free text with the collection's words. */
      edited: "Modificato in questa raccolta",
      restoreText: "Ripristina testo originale",
      /** The original's words changed since the edit: the collection keeps its own. */
      originalChanged: "Il testo originale è cambiato",
      showOriginal: "Vedi originale",
      hideOriginal: "Nascondi originale",
      useOriginal: "Usa originale",
      originalLabel: "Testo originale",
      /** A text left empty in the original. */
      originalEmpty: "(vuoto)",
      textFailed: "Testo non salvato. Riprova.",
      restoreFailed: "Non siamo riusciti a ripristinare il testo. Riprova.",
      /** `{max}` characters, the document's text limit. */
      textTooLong: "Al massimo {max} caratteri. Il testo non è stato salvato.",
      notEditable: "Questo testo arriva dalla scheda del cliente o della case: qui non si modifica.",
      /**
       * A page row's eye button in Pagine; `{name}` the page. A hidden page leaves the canvas and
       * the file, and stays here, faded.
       */
      hidePage: "Nascondi {name}",
      restorePage: "Mostra {name}",
      hiddenRow: "Nascosta in questa raccolta",
      lastPage: "Una parte tiene almeno una pagina.",
      hideFailed: "Pagina non nascosta. Riprova.",
      showFailed: "Pagina non mostrata. Riprova.",
      /** The toggle that shows a part's pages in Pagine; `{name}` the case, the intro or the closing. */
      pagesOf: "Pagine di {name}",
      /** A page row: its place `{n}` and its `{name}`. */
      pageRow: "{n} · {name}",
    },
    /** The page's changes save by themselves (owner 2026-12-14, as a case's); the questions below show only while a save is still due. */
    save: {
      /** The save state in the top bar. */
      saving: "Salvataggio…",
      savedState: "Salvato",
      unsaved: "Modifiche non salvate",
      saved: "Modifiche salvate.",
      /** Before an action that reads the page again (Aggiungi, Rimuovi, Salva tag, Esporta). */
      askTitle: "Hai modifiche non salvate. Salvarle prima di continuare?",
      saveAndContinue: "Salva e continua",
      cancel: "Annulla",
      /** Leaving the page (the back arrow, a link). */
      leaveTitle: "Hai modifiche non salvate. Uscire senza salvarle?",
      leave: "Esci senza salvare",
    },
    /**
     * **Approva** (owner 2026-12-14): a new collection is its creator's draft until approved, then
     * every person in the workspace sees it.
     */
    approve: {
      button: "Approva",
      /** Shown instead of Approva once it is approved. */
      approved: "Approvata",
      hint: "Finché non la approvi, la vedi solo tu.",
      done: "Raccolta approvata. Ora la vede tutto il team.",
      failed: "Non siamo riusciti ad approvarla. Riprova.",
    },
    /** **Ripristina tutti i testi**: every text back to its original, as an unsaved change. */
    resetTexts: {
      button: "Ripristina tutti i testi",
      title: "Ripristinare tutti i testi?",
      description: "Tutti i testi tornano a quelli originali, in ogni formato. Diventa effettivo quando premi Salva.",
      cancel: "Annulla",
      confirm: "Ripristina",
    },
    add: {
      button: "Aggiungi casi",
      title: "Aggiungi casi",
      description: "Le case approvate che non sono ancora qui. In cima quelle che corrispondono ai tag.",
      search: "Cerca progetto o cliente",
      suggested: "Suggerite dai tag",
      others: "Altre case",
      none: "Tutte le case approvate sono già in questa raccolta.",
      noMatch: "Nessuna case per “{query}”.",
      /** A row's checkbox; `{name}` is the case. */
      pick: "Scegli {name}",
      /** `{n}` cases picked. */
      picked: "{n} scelte",
      pickedOne: "1 scelta",
      confirm: "Aggiungi",
      cancel: "Annulla",
      full: "Una raccolta tiene al massimo 200 case.",
      notCollectable: "Una delle case non è più approvata. Ricarica la pagina e riprova.",
      failed: "Non siamo riusciti ad aggiungerle. Riprova.",
    },
    /** Below 1024 px, as the configurator. */
    narrowScreen: "Questa pagina dà il meglio su uno schermo più grande.",
  },
  /**
   * The owner/designer's switch between the Case history table and the library (Story 5.1),
   * in both pages' headers.
   */
  /** The Editor's tag filters (owner 2026-12-14) on Case history and Raccolte: the raccolte's tags. */
  tagFilters: {
    businessLines: "Servizi",
    industries: "Settori",
    /** The one-row list's name for screen readers (Raccolte, owner 2026-12-15). */
    all: "Filtra per tag",
  },
  caseViews: {
    label: "Vista",
    table: "Tabella",
    library: "Galleria",
  },
  /**
   * The configurator (Story 4.2a, mockup `configurator.html`): top bar, left panel
   * (selection, page tools, theme), canvas and right panel (Pagine, Media).
   */
  configurator: {
    /** Accessible name of the top bar's back arrow. */
    back: "Torna alle case history",
    /** Client mode (Story 4.11a): the back arrow goes to the client page. */
    clientBack: "Torna al cliente",
    /** Client mode (Story 4.11a): the top bar's title; `{name}` is the client's. */
    clientTitle: "{name} · Pagine cliente",
    /** Read by screen readers before the code in the top bar. */
    codeLabel: "ID",
    /** Owner 2026-12-04: the case's name in the top bar, renamed in place (its file name: never a page text). */
    rename: {
      /** The text field's accessible name. */
      label: "Nome della case",
      /** On the name while it can be renamed. */
      hint: "Clic per rinominare",
      empty: "Il nome non può essere vuoto.",
      tooLong: "Massimo 120 caratteri.",
      failed: "Non siamo riusciti a rinominare la case. Riprova.",
    },
    /** Below 1024 px, instead of the frame. */
    narrowScreen: "Il configuratore ha bisogno di uno schermo più grande.",
    /** The format switch, keyed by `FormatId`; the ratio comes from the format registry. */
    formats: {
      label: "Formato",
      presentazione_16_9: "Presentazione",
      carosello_1_1: "Carosello",
      video_9_16: "Video",
    },
    saved: "Salvato",
    /** The top bar's save state while a save runs, and after a failed one (Story 4.3a). */
    saving: "Salvataggio…",
    retrying: "Non salvato. Nuovo tentativo…",
    /** After 3 failed saves in a row, above the canvas until a save goes through. */
    saveBanner: "Le modifiche non si salvano. Tieni aperta questa scheda.",
    undo: "Annulla",
    redo: "Ripeti",
    /** Keyboard hints on undo and redo. */
    undoHint: "Annulla (⌘Z)",
    redoHint: "Ripeti (⇧⌘Z)",
    approve: "Approva",
    /** Approval (Story 4.8, C39): why Approva is off, its dialog, and what can go wrong. */
    approval: {
      /** Approva is off: `{format}` and page `{n}` overflow. */
      overflow: "Testo che non entra: {format}, pagina {n}.",
      /** Approva is off: a file a page shows is gone; `{name}` is its name or `unknownFile`. */
      missing: "File mancante: {name}.",
      unknownFile: "un file",
      /** While the formats not in view are being measured. */
      measuring: "Controllo dei formati in corso.",
      title: "Approvare {name}?",
      description: "Una volta approvata, si può esportare e condividere.",
      confirm: "Approva",
      cancel: "Annulla",
      /** A pending save didn't go through, so nothing was approved. */
      notSaved: "Non abbiamo salvato le ultime modifiche, quindi non abbiamo approvato. Riprova tra poco.",
      /** The server found a format overflowing (the page changed meanwhile). */
      overflowServer: "Un formato ha ancora testo che non entra.",
      /** Someone changed the case meanwhile: the page reloads. */
      stale: "La case è cambiata nel frattempo: la ricarichiamo.",
      failed: "Non siamo riusciti ad approvare. Riprova.",
      /** On Case studies or Da approvare, after the redirect. */
      done: "Approvata. Ora è in galleria.",
    },
    /**
     * Story 4.9: an Approvato case is edited on a copy; the changes go online only with
     * **Salva le modifiche** (was *Aggiorna la versione approvata*, owner 2026-11-30), or are dropped with **Scarta le modifiche**.
     */
    approvedEdit: {
      /** Under the top bar of an approved case or client intro (Story 4.11b). */
      banner: "Approvata. Le modifiche vanno online quando le salvi.",
      update: "Salva le modifiche",
      discard: "Scarta le modifiche",
      discardTitle: "Scartare le modifiche?",
      discardDescription: "Torni alla versione approvata.",
      discardConfirm: "Scarta",
      cancel: "Annulla",
      /** A pending save didn't go through, so nothing was updated. */
      notSaved: "Non abbiamo salvato le ultime modifiche, quindi non sono online. Riprova tra poco.",
      /** After the update: the copy is now what people see. */
      updated: "Modifiche salvate. Ora sono online.",
      updateFailed: "Non siamo riusciti a salvare le modifiche. Riprova.",
      discardFailed: "Non siamo riusciti a scartare le modifiche. Riprova.",
    },
    /** A block whose text no longer fits (Story 4.3a). */
    overflow: "Il testo non entra",
    /** Double-click on a text that can't be edited yet: bound to the client or the case (4.3d), or an approved case (4.9). */
    editSoon: "Questo testo si potrà modificare presto.",
    /**
     * Texts and elements bound to the client or the case (Story 4.3d): typed on the page
     * (name, results, testimonial), or set in the left panel (sector, year, services, logo).
     */
    fields: {
      clientHeading: "Dati del cliente",
      caseHeading: "Dati della case",
      /** Under the client's section: client values are live for every case of the client. */
      clientHint: "Cambia in tutte le case di questo cliente.",
      caseHint: "Cambia in ogni pagina e in ogni formato.",
      sector: "Settore",
      year: "Anno",
      services: "Servizi",
      logo: "Logo",
      replaceLogo: "Sostituisci logo",
      noLogo: "Ancora nessun logo.",
      saving: "Salvataggio…",
      saved: "Salvato",
      /** The last Servizi pill can't be turned off. */
      needService: "Serve almeno un servizio.",
      /** Saving the client needs its logo (`updateClient`). */
      needLogo: "Aggiungi prima il logo del cliente.",
      /** Saving the client needs its sector and description. */
      needClientInfo: "Completa prima il cliente dalla sua scheda.",
      required: "Questo testo non può restare vuoto.",
      /** `{max}` characters at most. */
      tooLong: "Al massimo {max} caratteri.",
      /** `{min}`–`{max}`: the years a case can have. */
      yearRange: "Scrivi un anno tra {min} e {max}.",
      /** A result row the page shows but the case doesn't have. */
      noRow: "Questa riga non c’è tra i risultati della case.",
      authorWithoutQuote: "Prima scrivi la citazione, poi l’autore.",
      /** Anteprima: a click on a client or case field (owner, 2026-11-04). */
      fromEditor: "Modificalo dall’editor.",
      /** A save refused by the server, by code. */
      errors: {
        CLIENT_NAME_TAKEN: "C’è già un cliente con questo nome.",
        CLIENT_FIELD_INVALID: "Questo valore non va bene. Controllalo e riprova.",
        CLIENT_FIELD_TOO_LONG: "Il testo è troppo lungo. Accorcialo e riprova.",
        CLIENT_LOGO_INVALID: "Questo logo non va bene. Prova con un altro file.",
        INVALID_INPUT: "Questo valore non va bene. Controllalo e riprova.",
        STALE_STATUS: "La case non è più da approvare: la ricarichiamo.",
        NOT_FOUND: "Non troviamo più questa case. Ricarica la pagina.",
        CLIENT_NOT_FOUND: "Non troviamo più questo cliente. Ricarica la pagina.",
        FORBIDDEN: "Non puoi fare questa modifica.",
        failed: "Non siamo riusciti a salvare. Riprova.",
      },
    },
    /** The hint on a tool that arrives with a later story. */
    soon: "Arriva presto",
    /** The canvas message when a tool that isn't here yet is pressed. */
    soonMessage: "{tool} arriva presto.",
    /** A case with no revision yet: the template's starter pages, nothing saved. */
    trial: {
      title: "Bozza di prova",
      body: "Sono le pagine di partenza, con le immagini della case e i testi ancora vuoti. Per ora non salviamo nulla.",
    },
    canvas: {
      label: "Pagine",
      /** Above each page and under each Pagine thumbnail: its number only (owner, 2026-12-02). */
      pageLabel: "{n}",
      /** Read with each page's label and thumbnail: its number and name. */
      pageName: "Pagina {n}, {name}",
      empty: "Nessuna pagina in questo formato.",
      /** MAC's own pages around every Presentazione: shown here, never edited (a collection may change their title). */
      brandIntro: "Apertura MAC",
      brandOutro: "Chiusura MAC",
      brandNote: "Pagina fissa di MAC.",
      brandOutroNote: "Pagina fissa di MAC.",
      /** Read on a MAC page: `{name}` the page. */
      brandPage: "{name}, pagina fissa di MAC",
      /** On the selected block. */
      move: "⠿ Sposta",
      /** The grip's hint (Story 4.3e). */
      moveHint: "Trascina su un altro blocco per scambiarli, o su un’altra pagina per spostarlo",
    },
    /** Section labels, keyed by `PageSection`. */
    sections: {
      intro: "Intro",
      output: "Output",
      risultati: "Risultati",
    },
    /** Client mode (Story 4.11a): the messages that name the intro, not a case. */
    clientMode: {
      /** Approva's dialog. */
      approvalDescription: "Una volta approvata, l’introduzione si può usare nei materiali del cliente.",
      /** Someone changed the intro meanwhile (save or approval): the page reloads. */
      stale: "L’introduzione è cambiata nel frattempo: la ricarichiamo.",
      /** A result row the page shows but the client doesn't have. */
      noRow: "Questa riga non c’è tra i risultati del cliente.",
      /** Field saves refused by the server, by code, where the case wording would be wrong. */
      errors: {
        STALE_STATUS: "L’introduzione non è più da approvare: la ricarichiamo.",
        NOT_FOUND: "Non troviamo più questa introduzione. Ricarica la pagina.",
      },
    },
    /** Story 4.12a: the client's whole file (its intro, its approved cases, its closing). */
    file: {
      /** Introduzione and Chiusura while the intro is missing, in Bozza or In elaborazione. */
      introNotReady: "Introduzione non ancora pronta",
      /** A case group's heading: its code and name. */
      caseLabel: "{code} · {name}",
      /** Pagine: the cases' rows. */
      projects: "Progetti del cliente",
      /** A case row's second line. */
      projectPages: "{code} · {n} pagine",
      /** A case edited here whose copy isn't published yet (Story 4.9's model). */
      unpublished: "Modifiche non ancora pubblicate",
      /** The link to that case's own configurator, where Aggiorna and Scarta publish or drop the copy. */
      openCase: "Apri la case",
      /** Deleting a case's page from the file. */
      deleteTitle: "Eliminare la pagina?",
      deleteDescription: "Questa pagina fa parte della case {code} · {name}: eliminandola qui sparisce anche dalla case. Puoi annullare con ⌘Z.",
      deleteConfirm: "Elimina",
      deleteCancel: "Annulla",
      /** Another case's file placed on a case's page: a case holds only its own and the client's files. */
      otherCase: "Questa immagine è di un’altra case",
      /** An edit of a part that can't be edited here (read-only, or not loaded). */
      locked: "Questa parte non si può modificare qui.",
      /** An edit with no part of the file to hold it (no intro ready, no case left). */
      nothingHere: "Qui non c’è ancora nessuna parte del file da modificare.",
      /** + Aggiungi pagina with no part that can take a page. */
      noPartForPage: "Non c’è una parte del file a cui aggiungere la pagina.",
      /** A page, block or element moved from one part of the file into another. */
      otherPart: "Si sposta solo dentro la stessa parte: ogni case e l’introduzione restano a sé.",
      /** One part changed elsewhere meanwhile: only it was read again. */
      partReloaded: "{part} è cambiata nel frattempo: l’abbiamo ricaricata. Il resto è com’era.",
      /** The intro, named in that message. */
      introPart: "L’introduzione",
      /** The case, named in that message. */
      casePart: "La case {code}",
      /** That part could not be read again: the page reloads. */
      reloadFailed: "Non riusciamo a ricaricare questa parte: ricarichiamo la pagina.",
      /** That case left the file (deleted meanwhile). */
      caseGone: "La case {code} non c’è più: l’abbiamo tolta dal file.",
      /** Story 4.12b: a project row's move hint (its `title` and `aria-describedby`), for a role that may reorder. */
      projectMove: "Trascina sopra un’altra case per spostarla, oppure Alt+↑ / Alt+↓.",
      /** Story 4.12b: a case moved in the file's order (announced). */
      projectMoved: "{code} spostata in posizione {n} di {total}",
      /** Story 4.12b: the new order couldn't be saved; the previous one is back. */
      reorderFailed: "Ordine non salvato. Riprova.",
      /** Story 4.12b: the order was refused because a case (or the client) changed meanwhile: the page reloads. */
      orderStale: "Le case del cliente sono cambiate nel frattempo: ricarichiamo la pagina.",
    },
    /** Client mode (Story 4.11a): a client's pages grouped by role. `body` arrives with the client file (4.12). */
    clientSections: {
      intro: "Introduzione",
      body: "Progetti del cliente",
      outro: "Chiusura",
    },
    panels: {
      left: "Proprietà",
      right: "Pagine e media",
      hideLeft: "Nascondi il pannello a sinistra",
      showLeft: "Mostra il pannello a sinistra",
      hideRight: "Nascondi il pannello a destra",
      showRight: "Mostra il pannello a destra",
      hide: "Nascondi pannello",
      show: "Mostra pannello",
    },
    /** The left panel's crumbs above the selection's name. */
    crumbs: {
      page: "Pagina",
      block: "Blocco",
    },
    tools: {
      layout: "Layout",
      /** A layout thumbnail's accessible name. */
      layoutOption: "Layout {name}",
      elements: "Elementi",
      background: "Sfondo",
      backgroundOf: "Sfondo · {what}",
      backgroundPage: "pagina",
      backgroundBlock: "blocco",
      solid: "Tinta unita",
      image: "Immagine",
      /** Sfondo · Immagine (Story 4.5b-2, mockup `bgTools`): the case's images to pick from. */
      backgroundImages: "Immagini della case",
      noBackgroundImages: "Ancora nessuna immagine nei Media della case.",
      removeImage: "Togli immagine",
      /** A selected image's or video's file in the left panel (Story 4.5b, mockup `mediaPicker`). */
      file: {
        replace: "Sostituisci dai Media",
        choose: "Scegli dai Media",
        none: "Nessun file",
        /** The element shows a file the Media no longer lists. */
        gone: "Non più nei Media",
        /** The section heading for a video. */
        video: "Video",
      },
      /** A selected animation's settings (Story 4.5c, mockup `renderBlockProps` anim branch). */
      animation: {
        heading: "Animazione",
        type: "Tipo",
        media: "Media",
        /** `{n}` files in the animation. */
        mediaCount: "{n} file",
        change: "Cambia animazione o media",
        fit: "Adattamento",
        size: "Dimensione",
        /** `{n}` is the size in percent. */
        sizeValue: "{n} %",
      },
      /** A selected image's or video's fit (Story 4.5b-3, mockup `#fit`). */
      fit: {
        heading: "Adattamento",
        fill: "Riempi",
        fit: "Adatta",
        crop: "Ritaglia",
        zoom: "Zoom",
        /** `{n}` is the zoom in percent. */
        zoomValue: "{n} %",
        cropHint: "Trascina l’immagine nel blocco (o usa le frecce) per scegliere cosa si vede.",
        /** The Ritaglia frame on the canvas, focusable: arrow keys move what shows. */
        cropFrame: "Parte visibile: trascina o usa le frecce",
        /** `{x}`, `{y}`: the focal point in percent from the left and the top. */
        cropPosition: "{x} % da sinistra, {y} % dall’alto",
      },
      deletePage: "Elimina pagina",
      /** Moves the page to the next layout with the same number of blocks (Story 4.4a). */
      shuffle: "Mescola",
      /** Sfondo's colour field: its label and accessible name. */
      colour: "Colore",
      colourField: "Colore dello sfondo",
      /** Sfondo's swatches, keyed by colour (C30). */
      swatches: {
        "#ffffff": "Bianco",
        "#ededf0": "Grigio",
        "#012234": "Blu notte",
        "#defe56": "Lime",
        "#2977ff": "Blu",
        transparent: "Trasparente",
      },
    },
    /** The left panel with a text selected (Story 4.3b, C32). */
    text: {
      heading: "Testo · {format}",
      style: "Stile",
      align: "Allinea",
      alignLeft: "Sinistra",
      alignCentre: "Centro",
      alignRight: "Destra",
      colour: "Colore",
      /** The colour field's accessible name. */
      colourField: "Colore del testo",
      /** The swatch, and the field's value, for no colour. */
      transparent: "Trasparente",
      columns: "Colonne",
      /** The columns buttons' accessible names. */
      oneColumn: "Una colonna",
      twoColumns: "Due colonne",
    },
    /** The left panel with a Testi group selected (C30). */
    group: {
      heading: "Allineamento nel blocco",
      top: "In alto",
      centre: "Al centro",
      bottom: "In basso",
      splitOne: "Distanziati: il primo testo in alto, il resto in basso",
      splitMany: "Distanziati: i primi {n} testi in alto, il resto in basso",
    },
    /** Adding, copying and removing elements and blocks (Story 4.3c). */
    edit: {
      needBlock: "Seleziona un blocco, oppure trascina l’elemento dentro un blocco.",
      /** A block already holding the most elements (Story 4.5b). */
      blockFull: "Questo blocco è pieno. Usa un altro blocco.",
      pageFull: "Questa pagina ha già 6 blocchi.",
      copied: "Blocco copiato.",
      cut: "Blocco tagliato.",
      elementRemoved: "Elemento eliminato. ⌘Z per annullare.",
      blockRemoved: "Blocco eliminato. ⌘Z per annullare.",
      removeElement: "Rimuovi elemento",
      removeBlock: "Rimuovi blocco",
      /** In an empty block, in the editor only. */
      emptyBlock: "Trascina qui un elemento",
      /** An element or Elementi button dropped on a page outside every block (Story 4.3e). */
      dropOffBlock: "Trascina l’elemento dentro un blocco.",
      /** A new block's name. */
      newBlock: "Blocco",
      /** A layout with fewer cells than the page's filled blocks (Story 4.4a); `{k}` blocks over. */
      layoutOver: "La pagina ha {k} blocchi in più di questo layout: toglili prima.",
      layoutOverOne: "La pagina ha 1 blocco in più di questo layout: toglilo prima.",
      /** Sfondo's colour field got something that isn't a colour. */
      badColour: "Scrivi un colore come #2977FF.",
      /** Risultati e testimonial on a case with neither (Story 4.4c): nothing to lay out. */
      defaultEmpty: "Questo caso non ha né risultati né testimonianza.",
    },
    /** The words of a text added from Elementi: placeholders to type over. */
    newTexts: {
      title: "Nuovo titolo",
      text: "Scrivi qui il testo.",
      number: "+00%",
      quote: "«La citazione del cliente.»",
      label: "Etichetta",
      /** The title inside a new Testi group. */
      groupTitle: "Titolo",
    },
    /** The Elementi list, in the mockup's order. */
    elements: {
      block: "Blocco",
      group: "Blocco testi",
      title: "Titolo",
      text: "Testo",
      number: "Numero",
      quote: "Citazione",
      label: "Etichetta",
      image: "Immagine",
      video: "Video",
      animation: "Animazione",
      /** Opens the mockup generator (Beta); its Inserisci puts the mockup on the page as an image. */
      mockup: "Mockup",
    },
    /** A selected element's name, keyed by element type (a text shows its style's name). */
    elementTypes: {
      text: "Testo",
      text_group: "Blocco testi",
      row: "Riga",
      image: "Immagine",
      video: "Video",
      animation: "Animazione",
      services: "Servizi",
      logos: "Loghi",
      divider: "Linea",
    },
    tabs: {
      label: "Contenuto del pannello",
      pages: "Pagine",
      media: "Media",
    },
    /** On the Media tab only (owner, 2026-12-02). */
    search: {
      mediaLabel: "Cerca tra i media",
      placeholder: "Cerca",
    },
    /**
     * The Media tab (Story 4.5a, mockup `renderRight`): the case's images and videos, a star
     * per file and the drop zone at its foot.
     */
    media: {
      label: "Media della case",
      /** The client's images and videos, below the case's (Story 4.5c-2): a heading and the list's name. */
      clientGroup: "Del cliente",
      /** Client mode (Story 4.11a): the images and videos of the client's cases, below the client's own. */
      casesGroup: "Dalle sue case",
      empty: "Ancora nessuna immagine o video. Trascinali qui sotto.",
      /** The Sostituisci dialog's list, showing one kind only, when there is none of it. */
      emptyOfKind: {
        image: "Ancora nessuna immagine. Caricane una da Carica.",
        video: "Ancora nessun video. Caricane uno da Carica.",
      },
      /** A double-click on an image or video (owner 2026-12-14): upload a new file, or pick one from the Media. */
      picker: {
        title: { image: "Cambia immagine", video: "Cambia video" },
        lead: "Carica un file nuovo o scegline uno dai Media.",
        tabs: { label: "Da dove", upload: "Carica", media: "Dai Media" },
        cancel: "Annulla",
      },
      /** `{query}` is the search text. */
      noMatch: "Nessun file per “{query}”.",
      /** Read after a file's name when it is on a page of the format in view. */
      onPage: "sulla pagina",
      /** `{length}` is m:ss. */
      videoLength: "video di {length}",
      favourite: {
        add: "Aggiungi ai preferiti",
        remove: "Togli dai preferiti",
      },
      drop: {
        lead: "Trascina qui immagini e video",
        /** The drop zone in Cambia immagine / Cambia video. */
        leadOfKind: { image: "Trascina qui un’immagine", video: "Trascina qui un video" },
        hint: "Finiscono nei Media di questa case.",
        /** Client mode (Story 4.11a): uploads go to the client. */
        clientHint: "Finiscono nei Media di questo cliente.",
        /** After `lead` in the drop zone's accessible name: as a button it opens the file picker. */
        choose: "oppure sceglili dai file",
        /** `{n}` files still uploading. */
        uploading: "Caricamento di {n} file…",
      },
      /** `{n}` files uploaded in one go. */
      uploaded: "{n} file caricati.",
      errors: {
        type: "Qui vanno solo immagini e video.",
      },
      /** A tile's title: a click fills the selected image or adds the file to the selected block, a drag puts it on a page (Story 4.5b). */
      place: "Clic o trascina per metterlo sulla pagina",
      /** A tile dropped on a page outside every block. */
      dropOffBlock: "Trascina il file dentro un blocco.",
      /**
       * The bin on a tile the tab owns (owner 2026-12-04): the file leaves the Media at once, with
       * no undo; asked first only when it is on a page or a client image would go below the minimum.
       */
      remove: {
        /** The bin's accessible name; `{name}` is the file name. */
        label: "Elimina {name}",
        /** The confirm dialog's title. */
        title: "Eliminare {name}?",
        /** The file is on a page of some format: deleting it takes it off there too. */
        onPage: "È usato nelle pagine: lo togliamo anche da lì. Non si può annullare.",
        /** A client image removal leaving fewer than `{min}` (the Clienti wording). */
        belowMin: "Con meno di {min} immagini il cliente resta da completare.",
        /** Closes every confirm that doesn't already say it. */
        noUndo: "Non si può annullare.",
        /** On a page of a part of the client's file that can't be edited here: refused, nothing deleted. */
        locked: "È su una pagina che qui non si può modificare: toglilo prima da lì.",
        confirm: "Elimina",
        cancel: "Annulla",
      },
      /** A save refused for files no longer in the Media (deleted elsewhere); `{name}` is the file's name, or `unknown`. */
      missing: {
        one: "{name} non è più nei Media, quindi non possiamo salvare.",
        many: "{n} file non sono più nei Media, quindi non possiamo salvare.",
        unknown: "Un file",
        remove: "Togli dalla pagina",
        removed: "Tolto dalla pagina.",
      },
    },
    /** Pages (Story 4.13, mockup `addPage`, `deletePage`). */
    pages: {
      add: "+ Aggiungi pagina",
      newPage: "Nuova pagina",
      deleted: "Pagina eliminata. ⌘Z per annullare.",
      /** The bin on a page's label; `{n}` is its number. */
      deleteLabel: "Elimina la pagina {n}",
      /** Beside the bin on a page's label (owner, 2026-12-02). */
      deleteText: "Elimina",
      /** The confirmation when a page is deleted from Pagine's bin. */
      deleteDescription: "La pagina sparisce da questo formato. Puoi annullare con ⌘Z.",
      /** Left of Elimina on a page from a template page: lays it out again as that page, with the generated texts. */
      restore: "Ripristina",
      /** `{n}` is the page's number. */
      restoreLabel: "Ripristina la pagina {n}",
      restored: "Pagina ripristinata. ⌘Z per annullare.",
      /** At the foot of the right panel's Pagine list: does what + Aggiungi pagina does. */
      addSide: "+ Nuova pagina",
      /** Why the intro has no bin and Elimina pagina is inactive on it. */
      introKept: "L’intro non si può eliminare.",
      /** `{n}` is the most pages a format holds. */
      formatFull: "Questo formato ha già {n} pagine.",
    },
    /** The Animazione dialog (Story 4.5c, C35, mockup `#anModal`). */
    animationDialog: {
      title: "Animazione",
      lead: "Scegli come scorrono i media. L’anteprima si adatta a quanti ne carichi.",
      names: {
        carousel_01: "Carousel 01",
        carousel_03: "Carousel 03",
        carousel_04: "Carousel 04",
        wheel_02: "Wheel 02",
      },
      /** The picker's heading. */
      fromMedia: "Dai Media",
      /** `{n}` files chosen. */
      chosenOne: "· 1 scelto",
      chosenMany: "· {n} scelti",
      noMedia: "Ancora nessuna immagine o video nei Media della case. Aggiungili dalla scheda Media.",
      insert: "Inserisci",
      save: "Salva",
      cancel: "Annulla",
      /** Inserisci or Salva, while nothing is chosen. */
      needMedia: "Carica almeno un’immagine o un video",
      /** A picked file's order, for a screen reader: `{name}` and its position `{n}`. */
      picked: "{name}, numero {n}",
    },
    /** The mockup generator (Beta, owner 2026-12-11): a hand holding a phone or a desktop (a laptop photo), a media dragged onto its screen. */
    mockup: {
      title: "Mockup",
      beta: "Beta",
      lead: "Trascina un’immagine o un video sullo schermo e spostalo per inquadrarlo. Inserisci lo mette nella pagina e nei Media.",
      /** The picker's heading and its mockups (also the PNG's name ending, in lower case). */
      device: "Dispositivo",
      devices: { "hand-phone": "Smartphone", laptop: "Desktop" },
      /** The stage, for a screen reader. */
      stage: "Schermo del mockup. Trascina per spostare il media, usa la rotella o + e − per lo zoom, le frecce per muoverlo.",
      fromMedia: "Dai Media",
      fromComputer: "Dal computer",
      chooseFile: "Scegli un file",
      noMedia: "Ancora nessuna immagine o video nei Media della case. Scegline uno dal computer.",
      /** A tile, for a screen reader: `{name}` is the file. */
      place: "Metti {name} sullo schermo",
      zoom: "Zoom",
      /** `{n}` is the zoom in per cent. */
      zoomValue: "{n}%",
      clear: "Svuota",
      cancel: "Annulla",
      download: "Scarica PNG",
      insert: "Inserisci",
      /** A mockup on the page, reopened by a double-click (owner 2026-12-11): its new PNG replaces it. */
      save: "Salva",
      inserting: "Inserimento…",
      saving: "Salvataggio…",
      insertFailed: "Non siamo riusciti a salvare il mockup nei Media. Riprova.",
      /** The case's (20) or client's (3) Media are at their file limit. */
      mediaFull: "I Media sono pieni: elimina un file dalla scheda Media e riprova.",
      downloading: "Un momento…",
      wrongFile: "Questo file non va. Usa un’immagine o un video.",
      loadFailed: "Non siamo riusciti ad aprire il file. Riprova o scegline un altro.",
      exportFailed: "Non siamo riusciti a creare il PNG. Riprova con un file dal computer.",
    },
    view: {
      label: "Vista",
      grid: "Anteprime",
      list: "Elenco",
    },
    /**
     * Anteprima (Story 4.2b, C37): the top bar's eye, the Carosello and Video slideshow
     * and, on Video, Instagram's interface drawn over the page (C34).
     */
    preview: {
      enter: "Anteprima",
      leave: "Torna all’editor",
      previous: "Pagina precedente",
      next: "Pagina successiva",
      /** Under the slideshow. */
      slide: "{i} di {n} · {name}",
      instagram: {
        label: "Anteprima Instagram",
        off: "Nessuna",
        reel: "Reel",
        story: "Storia",
        /** The account shown in the overlay. */
        account: "mac.creativetech",
        /** The account's avatar. */
        avatar: "mac",
        /** The phone's clock in the status bar. */
        clock: "9:41",
        follow: "Segui",
        forYou: "Per te",
        friends: "Amici",
        message: "Invia messaggio…",
        /** How long ago the Story was posted. */
        time: "9 min",
      },
    },
    /** The Video editor's switch that stops the text loop while working on a page. */
    textAnimation: "Animazione testi",
  },
  /**
   * An approved case's read-only detail page (Story 5.2): each format as in the
   * configurator's Anteprima, with **Scarica** and, with `edit`, **Modifica**.
   */
  caseView: {
    /** Accessible name of the top bar's back arrow. */
    back: "Torna alle case history",
    /** Opens the configurator. */
    edit: "Modifica",
    /** The raccolte the case is in that the person can see (owner 2026-12-14), each a link to its page. */
    collections: {
      heading: "Raccolte",
      empty: "Non è in nessuna raccolta.",
    },
    /** *Attività* for this case (Home's sentences, heading and failed line); this is its empty line. */
    activityEmpty: "Ancora nessuna attività.",
    /** The preview panel's toolbar: zoom and full screen (the pager reuses the configurator's slideshow copy). */
    viewer: {
      zoomOut: "Riduci",
      zoomIn: "Ingrandisci",
      /** The middle of the zoom control: the current size, 100% being Adatta. */
      zoom: "{n}%",
      /** Where the slide fits the panel; the % returns to it. */
      fit: "Adatta",
      /** The %'s accessible name. */
      zoomReset: "Zoom {n}%, torna ad Adatta",
      fullscreen: "Schermo intero",
      exitFullscreen: "Esci dallo schermo intero",
    },
  },
  /** The toast anywhere in the app when a draft I started generating is ready (Story 3.8). */
  draftReady: {
    title: "{name} è pronta da rivedere.",
    /** A client's intro and outro (Story 3.11); `{name}` is the client name. Apri opens the client page. */
    introTitle: "L’introduzione di {name} è pronta da rivedere.",
    /** Opens the case in the configurator. */
    open: "Apri",
    /** The toast's close button (icon only; its accessible name). */
    close: "Chiudi notifica",
    /** The toast stack's accessible name. */
    region: "Notifiche",
  },
  /** Case status labels (IR-OP8 interim set), keyed by `CaseStatus`. */
  /** A table row's "⋯" menu (owner 2026-12-14), in Case history and Raccolte; `{name}` is the row's name. */
  rowMenu: {
    label: "Altre azioni per {name}",
  },
  status: {
    draft: "Bozza",
    generating: "In elaborazione",
    in_review: "Da approvare",
    approved: "Approvato",
  },
  /** Permessi labels, keyed by `Role`; `system` is never shown. One word each (owner, 2026-10-28). */
  role: {
    owner_designer: "Owner",
    account_sales_social: "Editor",
    admin: "Amministratore",
  },
} as const;

export type Dictionary = typeof it;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every dot-path key that resolves to a string, e.g. `"shell.nav.caseStudies"`. */
export type MessageKey = Leaves<Dictionary>;

/** Typed accessor: `t("shell.nav.caseStudies")`. An unknown key is a type error. */
export function t(key: MessageKey): string {
  let node: unknown = it;
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`Missing dictionary entry: ${key}`);
  return node;
}

/**
 * Inserts `params` into a dictionary template: `fill(t("caseStudies.noResults"), { query })`.
 * Each `{name}` with a matching param is replaced by its value, verbatim; any other
 * `{…}` is left as is. `t()` stays key-only.
 */
export function fill(template: string, params: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder,
  );
}
