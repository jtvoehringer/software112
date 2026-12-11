// ── E-Mail-Ordner und Mehrfachauswahl im Nachrichten-Modul (11.12.2026) ──
// Regeln ohne React, DOM und Netzwerk (testbar mit node:test): Ordnerbaum sortieren und einklappen, Ordnernamen und
// Graph-IDs prüfen, Auswahl mit Strg-/Umschalt-Klick, nächste Nachricht nach dem Entfernen. Verwendet von
// NachrichtenClient/OrdnerLeiste (Browser) und den Routen unter /api/nachrichten (Server).

/** Standardordner von Outlook (Graph „well-known folder names“) – nicht umbenennbar, nicht löschbar */
export const STANDARD_ORDNER = ['inbox', 'sentitems', 'drafts', 'deleteditems', 'junkemail', 'archive', 'outbox'] as const
export type OrdnerArt = typeof STANDARD_ORDNER[number]

export type MailOrdner = {
  id: string
  name: string
  unread: number
  total: number
  parentId?: string | null
  depth?: number
  childCount?: number
  /** Standardordner (Posteingang, Gesendet …) bzw. null = eigener Ordner */
  art?: OrdnerArt | null
}

/** Reihenfolge der Standardordner in der Leiste; eigene Ordner danach alphabetisch */
const ART_RANG: Record<OrdnerArt, number> = { inbox: 0, drafts: 1, sentitems: 2, archive: 3, junkemail: 4, deleteditems: 5, outbox: 6 }
// Rückfall, wenn die Art nicht ermittelt werden konnte (Graph lieferte die Standardordner nicht)
const NAMEN_RANG = ['inbox', 'posteingang', 'drafts', 'entwürfe', 'sent items', 'gesendete elemente', 'archive', 'archiv', 'junk email', 'junk-e-mail', 'deleted items', 'gelöschte elemente']

function rang(f: MailOrdner): number {
  if (f.art) return ART_RANG[f.art]
  const i = NAMEN_RANG.indexOf(f.name.trim().toLowerCase())
  return i === -1 ? 1000 : 100 + i
}

/**
 * Ordner als Baum in Anzeigereihenfolge: oberste Ebene Standardordner zuerst, dann alphabetisch; Unterordner direkt
 * unter ihrem Elternordner, alphabetisch. `depth` wird neu gesetzt. Ordner ohne geladenen Elternordner hängen hinten an.
 */
export function sortiereOrdner<F extends MailOrdner>(liste: readonly F[]): F[] {
  const nachEltern = new Map<string | null, F[]>()
  const ids = new Set(liste.map(f => f.id))
  for (const f of liste) {
    const eltern = f.parentId && ids.has(f.parentId) ? f.parentId : null
    if (!nachEltern.has(eltern)) nachEltern.set(eltern, [])
    nachEltern.get(eltern)!.push(f)
  }
  const alphabetisch = (a: F, b: F) => a.name.localeCompare(b.name, 'de')
  const oben = (a: F, b: F) => rang(a) - rang(b) || alphabetisch(a, b)
  const aus: F[] = []
  const gesehen = new Set<string>()
  const lauf = (eltern: string | null, tiefe: number) => {
    for (const k of [...(nachEltern.get(eltern) ?? [])].sort(eltern === null ? oben : alphabetisch)) {
      if (gesehen.has(k.id)) continue   // Schutz vor Schleifen in fehlerhaften Daten
      gesehen.add(k.id)
      aus.push({ ...k, depth: tiefe })
      if (tiefe < 8) lauf(k.id, tiefe + 1)
    }
  }
  lauf(null, 0)
  for (const f of liste) if (!gesehen.has(f.id)) aus.push({ ...f, depth: 0 })
  return aus
}

/** Sichtbar ist ein Ordner, wenn keiner seiner Vorfahren zugeklappt ist (Liste in Anzeigereihenfolge bleibt erhalten) */
export function sichtbareOrdner<F extends MailOrdner>(liste: readonly F[], zugeklappt: ReadonlySet<string>): F[] {
  const nachId = new Map(liste.map(f => [f.id, f]))
  return liste.filter(f => {
    let e = f.parentId ?? null
    for (let i = 0; e && i < 20; i++) {
      if (zugeklappt.has(e)) return false
      e = nachId.get(e)?.parentId ?? null
    }
    return true
  })
}

/** Ordner selbst und alle seine Unterordner (IDs) */
export function teilbaumIds(liste: readonly MailOrdner[], id: string): Set<string> {
  const aus = new Set<string>([id])
  let gewachsen = true
  while (gewachsen) {
    gewachsen = false
    for (const f of liste) if (f.parentId && aus.has(f.parentId) && !aus.has(f.id)) { aus.add(f.id); gewachsen = true }
  }
  return aus
}

export const MAX_ORDNERNAME = 80

/** Ordnername prüfen: null = in Ordnung, sonst Meldung für das Eingabefeld */
export function ordnerNameFehler(roh: unknown, geschwister: readonly string[] = []): string | null {
  if (typeof roh !== 'string') return 'Bitte einen Ordnernamen eingeben.'
  const name = roh.trim()
  if (!name) return 'Bitte einen Ordnernamen eingeben.'
  if (name.length > MAX_ORDNERNAME) return `Der Ordnername darf höchstens ${MAX_ORDNERNAME} Zeichen lang sein.`
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'Der Ordnername enthält unzulässige Zeichen.'
  if (geschwister.some(g => g.trim().toLowerCase() === name.toLowerCase())) return `Einen Ordner „${name}“ gibt es hier bereits.`
  return null
}

// Graph-IDs sind URL-sicheres Base64 (Buchstaben, Ziffern, „-“, „_“, „=“). Alles andere – vor allem „/“, „?“ und „.“ –
// würde den Pfad der Graph-Anfrage verändern und wird abgelehnt.
const GRAPH_ID = /^[A-Za-z0-9_\-=]{8,1024}$/
export function istGraphId(wert: unknown): wert is string {
  return typeof wert === 'string' && GRAPH_ID.test(wert)
}
/** Zielordner: echte Ordner-ID oder der Name eines Standardordners */
export function istOrdnerZiel(wert: unknown): wert is string {
  return istGraphId(wert) || (typeof wert === 'string' && (STANDARD_ORDNER as readonly string[]).includes(wert))
}

/** Höchstzahl Nachrichten je Sammelaktion (eine Anfrage an die Route) */
export const MAX_STAPEL = 200

/**
 * Nachrichten-IDs einer Anfrage: `ids` (Liste) bzw. `id` (einzeln, bisheriges Format). Doppelte fallen weg.
 * Liefert { fehler }, wenn nichts, zu viel oder eine ungültige ID übergeben wurde – nie eine Teilmenge.
 */
export function idsAus(body: { id?: unknown; ids?: unknown } | null | undefined): { ids: string[] } | { fehler: string } {
  const roh: unknown[] = Array.isArray(body?.ids) ? body!.ids as unknown[] : body?.id != null ? [body.id] : []
  if (roh.length === 0) return { fehler: 'Keine Nachricht angegeben.' }
  if (!roh.every(istGraphId)) return { fehler: 'Ungültige Nachrichten-ID.' }
  const ids = [...new Set(roh as string[])]
  if (ids.length > MAX_STAPEL) return { fehler: `Höchstens ${MAX_STAPEL} Nachrichten auf einmal.` }
  return { ids }
}

// ── Mehrfachauswahl ──

/** Auswahl umschalten (Kästchen, Strg-Klick): liefert eine neue Menge */
export function auswahlUmschalten(auswahl: ReadonlySet<string>, id: string): Set<string> {
  const neu = new Set(auswahl)
  if (neu.has(id)) neu.delete(id); else neu.add(id)
  return neu
}

/**
 * Umschalt-Klick: alle Nachrichten zwischen Anker (zuletzt angeklickt) und Ziel dazunehmen – in Listenreihenfolge,
 * beide Enden eingeschlossen. Ist der Anker nicht mehr in der Liste, wird nur das Ziel gewählt.
 */
export function auswahlBereich(reihenfolge: readonly string[], auswahl: ReadonlySet<string>, anker: string | null, ziel: string): Set<string> {
  const neu = new Set(auswahl)
  const a = anker == null ? -1 : reihenfolge.indexOf(anker)
  const b = reihenfolge.indexOf(ziel)
  if (b === -1) return neu
  if (a === -1) { neu.add(ziel); return neu }
  for (const id of reihenfolge.slice(Math.min(a, b), Math.max(a, b) + 1)) neu.add(id)
  return neu
}

/** Auswahl auf die noch vorhandenen Nachrichten beschränken (nach Neuladen, Verschieben, Löschen) */
export function auswahlBeschraenken(auswahl: ReadonlySet<string>, vorhanden: readonly string[]): Set<string> {
  const da = new Set(vorhanden)
  return new Set([...auswahl].filter(id => da.has(id)))
}

/**
 * Nachricht, die nach dem Entfernen geöffnet wird: die nächste verbleibende unterhalb der geöffneten, sonst die
 * nächste darüber, sonst null. Wird die geöffnete Nachricht gar nicht entfernt, bleibt sie (Rückgabe = `offen`).
 */
export function naechsteNachEntfernen(reihenfolge: readonly string[], entfernt: ReadonlySet<string>, offen: string | null): string | null {
  if (offen != null && !entfernt.has(offen)) return offen
  const start = offen == null ? -1 : reihenfolge.indexOf(offen)
  if (start === -1) return reihenfolge.find(id => !entfernt.has(id)) ?? null
  for (let i = start + 1; i < reihenfolge.length; i++) if (!entfernt.has(reihenfolge[i])) return reihenfolge[i]
  for (let i = start - 1; i >= 0; i--) if (!entfernt.has(reihenfolge[i])) return reihenfolge[i]
  return null
}

/** „1 Nachricht“ / „5 Nachrichten“ */
export function nachrichtenText(n: number): string {
  return n === 1 ? '1 Nachricht' : `${n} Nachrichten`
}
