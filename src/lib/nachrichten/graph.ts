// ── Microsoft-Graph-Aufrufe für Ordner und Sammelaktionen im Postfach (11.12.2026) ──
// Ohne '@/'-Importe und mit austauschbarem fetch (testbar mit node:test). Alle Änderungen passieren direkt im echten
// Postfach und sind damit sofort auch in Outlook sichtbar – software:112 spiegelt nichts in die eigene Datenbank.
//
// Drosselung: Outlook lässt je Postfach höchstens vier gleichzeitige Anfragen einer App zu („MailboxConcurrency“,
// https://learn.microsoft.com/graph/throttling-limits#outlook-service-limits) und antwortet darüber mit 429. Sammel-
// aktionen laufen deshalb mit höchstens PARALLEL Anfragen und wiederholen 429/503/504 nach der Wartezeit aus Retry-After.

// @ts-expect-error TS5097 – Endung nötig: node:test lädt diese Datei ohne Bundler
import { STANDARD_ORDNER, type OrdnerArt } from './ordner.ts'

type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export type GraphUmgebung = {
  /** austauschbar für Tests */
  fetchFn?: typeof fetch
  /** austauschbar für Tests (Standard: echtes Warten) */
  warte?: (ms: number) => Promise<void>
}

export type GraphAntwort = {
  ok: boolean
  status: number
  daten: R | null
  /** Fehlercode von Graph, z. B. ErrorFolderExists */
  code: string | null
  meldung: string | null
}

/** Gleichzeitige Anfragen je Sammelaktion – bewusst unter dem Outlook-Limit von vier (die Seite lädt nebenbei weiter) */
export const PARALLEL = 3
const MAX_WIEDERHOLUNGEN = 3
const MAX_WARTEN_MS = 8_000

const echtesWarten = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** Eine Graph-Anfrage mit Wiederholung bei Drosselung (429) bzw. kurzzeitiger Störung (503/504). Wirft nicht bei HTTP-Fehlern. */
export async function graphAnfrage(
  url: string, token: string, init: { method?: string; body?: unknown } = {}, umg: GraphUmgebung = {},
): Promise<GraphAntwort> {
  const fetchFn = umg.fetchFn ?? fetch
  const warte = umg.warte ?? echtesWarten
  for (let versuch = 0; ; versuch++) {
    const res = await fetchFn(url, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    })
    if ((res.status === 429 || res.status === 503 || res.status === 504) && versuch < MAX_WIEDERHOLUNGEN) {
      const sek = Number(res.headers.get('Retry-After'))
      await warte(Math.min(MAX_WARTEN_MS, Number.isFinite(sek) && sek > 0 ? sek * 1000 : 500 * 2 ** versuch))
      continue
    }
    const daten = res.status === 204 ? null : await res.json().catch(() => null) as R | null
    const fehler = daten?.error as R | undefined
    return {
      ok: res.ok && !fehler,
      status: res.status,
      daten,
      code: typeof fehler?.code === 'string' ? fehler.code : null,
      meldung: typeof fehler?.message === 'string' ? fehler.message : null,
    }
  }
}

/** Lesbare Meldung zu einer fehlgeschlagenen Graph-Antwort */
export function graphFehlerText(a: GraphAntwort): string {
  switch (a.code) {
    case 'ErrorFolderExists': return 'Einen Ordner mit diesem Namen gibt es dort bereits.'
    case 'ErrorItemNotFound': return 'Nicht gefunden – vermutlich wurde der Eintrag inzwischen verschoben oder gelöscht.'
    case 'ErrorAccessDenied': return 'Zugriff verweigert – für dieses Postfach fehlt die Berechtigung.'
    case 'ErrorDeleteDistinguishedFolder':
    case 'ErrorMoveDistinguishedFolder':
    case 'ErrorCannotDeleteObject': return 'Standardordner lassen sich nicht umbenennen, verschieben oder löschen.'
    case 'ErrorQuotaExceeded': return 'Das Postfach ist voll.'
  }
  if (a.status === 429) return 'Microsoft 365 ist gerade überlastet – bitte in einer Minute erneut versuchen.'
  return `Microsoft 365 meldet einen Fehler (${a.status}${a.code ? ' ' + a.code : ''})${a.meldung ? ': ' + a.meldung : ''}`
}

/** Aufgaben mit begrenzter Gleichzeitigkeit abarbeiten; Ergebnisse in der Reihenfolge der Eingabe */
export async function begrenztParallel<T, E>(eingabe: readonly T[], arbeit: (wert: T) => Promise<E>, parallel = PARALLEL): Promise<E[]> {
  const aus = new Array<E>(eingabe.length)
  let naechste = 0
  const laeufer = async () => {
    for (;;) {
      const i = naechste++
      if (i >= eingabe.length) return
      aus[i] = await arbeit(eingabe[i])
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, eingabe.length)) }, laeufer))
  return aus
}

export type StapelErgebnis = {
  /** IDs, bei denen die Aktion geklappt hat */
  erledigt: string[]
  /** IDs, bei denen sie fehlschlug */
  fehlgeschlagen: string[]
  /** Meldung des ersten Fehlers (für die Anzeige) */
  fehler: string | null
}

/** Dieselbe Aktion für viele Nachrichten: je ID eine Graph-Anfrage, gedrosselt; ein Fehler bricht die übrigen nicht ab */
export async function stapelAktion(
  ids: readonly string[], token: string,
  anfrage: (id: string) => { url: string; method: string; body?: unknown },
  umg: GraphUmgebung = {},
): Promise<StapelErgebnis> {
  const antworten = await begrenztParallel(ids, async id => {
    try {
      const a = anfrage(id)
      return await graphAnfrage(a.url, token, { method: a.method, body: a.body }, umg)
    } catch (e) {
      return { ok: false, status: 0, daten: null, code: null, meldung: e instanceof Error ? e.message : String(e) } satisfies GraphAntwort
    }
  })
  const erledigt: string[] = []
  const fehlgeschlagen: string[] = []
  let fehler: string | null = null
  antworten.forEach((a, i) => {
    if (a.ok) erledigt.push(ids[i])
    else { fehlgeschlagen.push(ids[i]); fehler ??= graphFehlerText(a) }
  })
  return { erledigt, fehlgeschlagen, fehler }
}

/** Nachrichten in einen Ordner verschieben (destinationId = Ordner-ID oder Standardordner wie 'deleteditems') */
export function verschiebeNachrichten(base: string, token: string, ids: readonly string[], destinationId: string, umg: GraphUmgebung = {}) {
  return stapelAktion(ids, token, id => ({ url: `${base}/messages/${id}/move`, method: 'POST', body: { destinationId } }), umg)
}

/** Nachrichten als gelesen bzw. ungelesen kennzeichnen */
export function setzeGelesen(base: string, token: string, ids: readonly string[], gelesen: boolean, umg: GraphUmgebung = {}) {
  return stapelAktion(ids, token, id => ({ url: `${base}/messages/${id}`, method: 'PATCH', body: { isRead: gelesen } }), umg)
}

/**
 * IDs der Standardordner des Postfachs (Posteingang, Gesendet …). Graph v1.0 liefert die Art nicht am Ordner selbst,
 * deshalb je Standardordner eine kleine Abfrage. Ein Ordner, den es im Postfach nicht gibt (z. B. Archiv), fehlt einfach.
 */
export async function standardOrdnerIds(base: string, token: string, umg: GraphUmgebung = {}): Promise<Map<string, OrdnerArt>> {
  const antworten = await begrenztParallel([...STANDARD_ORDNER] as OrdnerArt[], async art => {
    try { return { art, a: await graphAnfrage(`${base}/mailFolders/${art}?$select=id`, token, {}, umg) } }
    catch { return { art, a: null } }
  })
  const aus = new Map<string, OrdnerArt>()
  for (const { art, a } of antworten) {
    const id = a?.ok ? a.daten?.id : null
    if (typeof id === 'string') aus.set(id, art)
  }
  return aus
}

const ORDNER_FELDER = '$select=id,displayName,unreadItemCount,totalItemCount,childFolderCount,parentFolderId'

/** Ordner anlegen – auf oberster Ebene oder als Unterordner von `elternId` */
export function ordnerAnlegen(base: string, token: string, name: string, elternId: string | null, umg: GraphUmgebung = {}) {
  const url = elternId ? `${base}/mailFolders/${elternId}/childFolders` : `${base}/mailFolders`
  return graphAnfrage(url, token, { method: 'POST', body: { displayName: name } }, umg)
}

export function ordnerUmbenennen(base: string, token: string, id: string, name: string, umg: GraphUmgebung = {}) {
  return graphAnfrage(`${base}/mailFolders/${id}`, token, { method: 'PATCH', body: { displayName: name } }, umg)
}

/**
 * Ordner löschen = samt Inhalt und Unterordnern nach „Gelöschte Elemente“ verschieben (wie in Outlook; dort
 * wiederherstellbar). Liegt im Papierkorb schon ein gleichnamiger Ordner, wird der Ordner vorher mit Zeitstempel
 * umbenannt (`ersatzName`) und dann verschoben.
 */
export async function ordnerInPapierkorb(base: string, token: string, id: string, ersatzName: string, umg: GraphUmgebung = {}): Promise<GraphAntwort> {
  const verschieben = () => graphAnfrage(`${base}/mailFolders/${id}/move`, token, { method: 'POST', body: { destinationId: 'deleteditems' } }, umg)
  const erste = await verschieben()
  if (erste.ok || erste.code !== 'ErrorFolderExists') return erste
  const umbenannt = await ordnerUmbenennen(base, token, id, ersatzName, umg)
  if (!umbenannt.ok) return umbenannt
  return verschieben()
}

/** Einen Ordner mit seinen Zählern und dem Elternordner laden */
export function ordnerLaden(base: string, token: string, id: string, umg: GraphUmgebung = {}) {
  return graphAnfrage(`${base}/mailFolders/${id}?${ORDNER_FELDER}`, token, {}, umg)
}
