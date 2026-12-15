// ── Bewegungsgraph aus dem Bewegungsjournal (KAN-277, 15.12.2026) ─────────────────────────────────────────────
//
// Reine Funktionen (isomorph, node:test): Journalzeilen (kellerbuch_buchungen, Bestand „offen“) → Ereignisse der
// Mischungsrechnung (lib/wein/mischungsrechnung.ts). Der Lader steht in blendKomposition.ts.
//
// So bucht die Datenbank (s112_journal_zeilen_*), darauf baut die Übersetzung:
//   • Jede Zeile trägt ihre Quelle (quelle_tabelle, quelle_id) und die Gruppe des Vorgangs (gruppe_id: Umzug-Batch,
//     Verschnitt, Produktion). Ein Übertrag sind die Zeilen einer Gruppe: negative = Quellen, positive = Ziele
//     (UMZUG, FILTRAT, VS_AB/VS_ZU, Produktion AB_VERAR mit Gegencharge / ZU_PROD – das Zusatzvolumen einer Produktion
//     ist eine ZU_PROD-Zeile ohne Gegencharge und verdünnt nur).
//   • Storno und Änderung sind Gegenbuchungen (storno_von_id): Buchung und Gegenbuchung fallen beide weg – wie bisher
//     zählen stornierte Vorgänge nicht.
//   • Zugänge ohne Quell-Charge sind Wurzeln (ERNTE, ZK_TRAUB, ZK_MAISC, ZK_MOST, ZK_FASS, EROEFF); die Herkunft
//     (Ried, Grundstück, Sorte, Lieferant) liefert der Lader aus der Quelle der Zeile.
//   • Der Übertrag bei Eröffnung des Journals (quelle_tabelle journal_eroeffnen) ist kein Zugang: Er setzt den Bestand
//     der Charge auf den Ist-Bestand, die Mischung kommt aus der Vorgeschichte (Entscheidung Jörgen 15.12.2026,
//     Variante A: vor dem Journalbeginn rechnet die bisherige Rechnung aus den Bewegungstabellen).
//   • Mehrmengen ohne Herkunft (INV_PLUS, ZU_BEH) erhöhen den Bestand bei gleicher Mischung; die Umstufung
//     (AB_ABW/ZU_ABW derselben Charge) ist keine Bewegung des Weins.
//   • Alles andere mit negativem Vorzeichen ist ein Abgang (Füllung, Lohnversektung, Fassverkauf, Schwund, Verarbeitung,
//     Inventur-Mindermenge).

import type { Ereignis, HerkunftInfo, HerkunftLiter } from './mischungsrechnung'

/** Journalzeile, wie der Graph sie braucht */
export type JournalZeile = {
  id: string
  beleg_nr: number
  pos: number
  datum: string
  buchungsart_code: string
  weinausbau_id: string | null
  fuellung_id: string | null
  zukauf_posten_id: string | null
  gegen_weinausbau_id: string | null
  menge_liter: number | string
  quelle_tabelle: string | null
  quelle_id: string | null
  gruppe_id: string | null
  storno_von_id: string | null
  erstellt_am: string | null
  rebsorte: string | null
  jahrgang: number | null
}

export const JOURNAL_GRAPH_SPALTEN = 'id, beleg_nr, pos, datum, buchungsart_code, weinausbau_id, fuellung_id, zukauf_posten_id, gegen_weinausbau_id, menge_liter, quelle_tabelle, quelle_id, gruppe_id, storno_von_id, erstellt_am, rebsorte, jahrgang'

/** Übertrag bei Eröffnung des Journals (journal_eroeffnen) */
export const QUELLE_EROEFFNUNG = 'journal_eroeffnen'

const UEBERTRAG = new Set(['UMZUG', 'FILTRAT', 'VS_AB', 'VS_ZU', 'ZU_PROD'])
const PRESSUNG = new Set(['ERNTE', 'ZK_TRAUB', 'ZK_MAISC'])
const ZUKAUF = new Set(['ZK_MOST', 'ZK_FASS'])
const UMSTUFUNG = new Set(['AB_ABW', 'ZU_ABW'])

const UNBEKANNT: HerkunftInfo = {
  typ: 'unbekannt', rebsorte: null, jahrgang: null, weingarten_name: null, gst_nr: null, katastralgemeinde: null,
  ernte_datum: null, kmw: null, zukauf_von: null,
}

const liter = (z: Pick<JournalZeile, 'menge_liter'>): number => {
  const n = typeof z.menge_liter === 'number' ? z.menge_liter : Number(z.menge_liter)
  return Number.isFinite(n) ? n : 0
}

/** Zeilen ohne stornierte Buchungen und ihre Gegenbuchungen, ohne Nullmengen; Reihenfolge Beleg, Position */
export function wirksameZeilen(zeilen: readonly JournalZeile[]): JournalZeile[] {
  const storniert = new Set(zeilen.map(z => z.storno_von_id).filter((x): x is string => !!x))
  return zeilen
    .filter(z => !z.storno_von_id && !storniert.has(z.id) && Math.abs(liter(z)) > 0.0005)
    .sort((a, b) => a.beleg_nr - b.beleg_nr || a.pos - b.pos || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Gehört die Zeile zu einem Übertrag zwischen Chargen? */
export function istUebertragZeile(z: Pick<JournalZeile, 'buchungsart_code' | 'gegen_weinausbau_id'>): boolean {
  return UEBERTRAG.has(z.buchungsart_code) || (z.buchungsart_code === 'AB_VERAR' && !!z.gegen_weinausbau_id)
}

/** Schlüssel des Vorgangs: Zeilen eines Übertrags gehören über Gruppe bzw. Quelle zusammen */
export function gruppenSchluessel(z: Pick<JournalZeile, 'quelle_tabelle' | 'quelle_id' | 'gruppe_id' | 'beleg_nr'>): string {
  return `${z.quelle_tabelle ?? ''}:${z.gruppe_id ?? z.quelle_id ?? `beleg-${z.beleg_nr}`}`
}

/** Ereignis-ID wie im Lader aus den Bewegungstabellen (ku:, ub:, vs:, pd:) – Seiten beziehen sich darauf (z. B. vs:<Verschnitt>) */
function uebertragId(z: JournalZeile): string {
  const g = z.gruppe_id ?? z.quelle_id
  if (z.quelle_tabelle === 'keller_umzuege') return z.gruppe_id && z.gruppe_id !== z.quelle_id ? `ub:${z.gruppe_id}` : `ku:${z.quelle_id ?? z.id}`
  if (z.quelle_tabelle === 'verschneidung_quellen') return `vs:${g ?? z.id}`
  if (z.quelle_tabelle === 'produktionen') return `pd:${g ?? z.id}`
  return `jb:${gruppenSchluessel(z)}`
}

function gruppiere(zeilen: readonly JournalZeile[]): Map<string, JournalZeile[]> {
  const m = new Map<string, JournalZeile[]>()
  for (const z of zeilen) {
    const k = gruppenSchluessel(z)
    const g = m.get(k)
    if (g) g.push(z); else m.set(k, [z])
  }
  return m
}

/**
 * Quell-Chargen der Überträge in bekannte Chargen (ein Schritt rückwärts): alle Chargen mit negativer Zeile in einer
 * Gruppe, die in eine bekannte Charge bucht, und die Gegencharge einer solchen Zugangszeile.
 */
export function vorgaengerChargen(zeilen: readonly JournalZeile[], bekannt: ReadonlySet<string>): string[] {
  const aus = new Set<string>()
  for (const g of gruppiere(wirksameZeilen(zeilen).filter(istUebertragZeile)).values()) {
    const ziele = g.filter(z => liter(z) > 0 && z.weinausbau_id && bekannt.has(z.weinausbau_id))
    if (ziele.length === 0) continue
    for (const z of ziele) if (z.gegen_weinausbau_id) aus.add(z.gegen_weinausbau_id)
    for (const z of g) if (liter(z) < 0 && z.weinausbau_id) aus.add(z.weinausbau_id)
  }
  return [...aus].filter(c => !bekannt.has(c))
}

/**
 * KAN-277 (Rückruf-Liste): ein Schritt vorwärts – Kanten Quell-Charge → Ziel-Charge aller wirksamen Überträge (Umzug,
 * Verschnitt, Produktion) und die Füllungen, in die eine Charge gebucht hat (Füllung, Lohnversektung).
 */
export function vorwaertsKanten(zeilen: readonly JournalZeile[]): { kanten: { von: string; nach: string }[]; fuellungen: { charge: string; fuellungId: string }[] } {
  const wirksam = wirksameZeilen(zeilen)
  const kanten = new Map<string, { von: string; nach: string }>()
  const kante = (von: string | null, nach: string | null) => { if (von && nach && von !== nach) kanten.set(`${von}>${nach}`, { von, nach }) }
  for (const g of gruppiere(wirksam.filter(istUebertragZeile)).values()) {
    const quellen = g.filter(z => liter(z) < 0 && z.weinausbau_id)
    const ziele = g.filter(z => liter(z) > 0 && z.weinausbau_id)
    for (const q of quellen) {
      kante(q.weinausbau_id, q.gegen_weinausbau_id)
      for (const z of ziele) kante(q.weinausbau_id, z.weinausbau_id)
    }
    for (const z of ziele) kante(z.gegen_weinausbau_id, z.weinausbau_id)
  }
  const fuellungen = new Map<string, { charge: string; fuellungId: string }>()
  for (const z of wirksam) {
    if (z.fuellung_id && z.weinausbau_id && liter(z) < 0 && (z.buchungsart_code === 'FUELLUNG' || z.buchungsart_code === 'LNSKT')) {
      fuellungen.set(`${z.weinausbau_id}>${z.fuellung_id}`, { charge: z.weinausbau_id, fuellungId: z.fuellung_id })
    }
  }
  return { kanten: [...kanten.values()], fuellungen: [...fuellungen.values()] }
}

/**
 * Gruppen, deren übrige Zeilen nachzuladen sind: Überträge ohne Gegencharge an der Zeile (Umzug n:m, Zusatzvolumen
 * einer Produktion) – dort stehen die anderen Chargen nur in den Zeilen derselben Gruppe.
 */
export function offeneGruppen(zeilen: readonly JournalZeile[], geladen: ReadonlySet<string>): string[] {
  const aus = new Set<string>()
  for (const z of zeilen) {
    if (z.gruppe_id && !z.gegen_weinausbau_id && istUebertragZeile(z) && !geladen.has(z.gruppe_id)) aus.add(z.gruppe_id)
  }
  return [...aus]
}

/** Erfassungszeit für die Reihenfolge am selben Tag: Zeitpunkt der Journalzeile, bei Gleichstand die Belegnummer */
export function erfasstVon(z: Pick<JournalZeile, 'erstellt_am' | 'beleg_nr'>): string {
  return `${z.erstellt_am ?? '9999'}#${String(z.beleg_nr).padStart(9, '0')}`
}

function zeit(zeilen: readonly JournalZeile[]): { datum: string; erfasst: string } {
  let datum = '', erfasst = ''
  for (const z of zeilen) {
    const d = String(z.datum ?? '').slice(0, 10), e = erfasstVon(z)
    if (!datum || d < datum) datum = d
    if (!erfasst || e < erfasst) erfasst = e
  }
  return { datum, erfasst }
}

function summeJeCharge(zeilen: readonly JournalZeile[]): { charge: string; liter: number }[] {
  const m = new Map<string, number>()
  for (const z of zeilen) if (z.weinausbau_id) m.set(z.weinausbau_id, (m.get(z.weinausbau_id) ?? 0) + Math.abs(liter(z)))
  return [...m.entries()].map(([charge, l]) => ({ charge, liter: l }))
}

/** Rückfall, wenn die Quelle einer Wurzel nicht (mehr) lesbar ist: Sorte und Jahrgang stehen an der Journalzeile */
export function herkunftAusZeile(z: JournalZeile, l: number): HerkunftLiter {
  const typ: HerkunftInfo['typ'] = z.buchungsart_code === 'EROEFF' ? 'eroeffnungsbestand' : z.buchungsart_code === 'ERNTE' ? 'pressung' : 'zukauf'
  return {
    key: `journal:${z.buchungsart_code}:${z.rebsorte ?? '?'}:${z.jahrgang ?? '?'}`, liter: l,
    info: { ...UNBEKANNT, typ, rebsorte: z.rebsorte ?? null, jahrgang: z.jahrgang ?? null },
  }
}

/** Herkunft der Wurzeln – der Lader löst sie aus den Quellen der Zeilen auf; null = Rückfall auf die Journalzeile */
export type WurzelHerkunft = {
  /** Mostzeile einer Pressung (pressung_behaelter): Zeilen ERNTE / ZK_TRAUB / ZK_MAISC derselben Mostzeile */
  pressung(pressungBehaelterId: string, zeilen: readonly JournalZeile[]): HerkunftLiter[] | null
  /** Zukauf Wein/Most in eine Charge */
  zukauf(zeile: JournalZeile, liter: number): HerkunftLiter[] | null
  /** Eröffnungsbestand der Charge (Altsystem) bzw. Ersatz, wenn die Vorgeschichte leer ist */
  eroeffnung(zeile: JournalZeile, liter: number): HerkunftLiter | null
}

/**
 * Journalzeilen → Ereignisse der Mischungsrechnung. Erwartet alle Zeilen (Bestand „offen“) der beteiligten Chargen samt
 * der übrigen Zeilen ihrer Übertrags-Gruppen; fehlt die Gegenseite eines Übertrags, wird er zum Abgang (Ziel nicht
 * geladen: für die Herkunft der bekannten Chargen ohne Belang) bzw. zum Zugang unbekannter Herkunft.
 */
export function journalEreignisse(alleZeilen: readonly JournalZeile[], wurzel: WurzelHerkunft): Ereignis[] {
  const aus: Ereignis[] = []
  const uebertraege: JournalZeile[] = []
  const pressungen = new Map<string, JournalZeile[]>()

  for (const z of wirksameZeilen(alleZeilen)) {
    const c = z.weinausbau_id
    if (!c || UMSTUFUNG.has(z.buchungsart_code)) continue
    if (istUebertragZeile(z)) { uebertraege.push(z); continue }
    const l = liter(z)
    const t = zeit([z])
    if (l < 0) {
      const code = z.buchungsart_code
      const fuellung = code === 'FUELLUNG' || code === 'LNSKT'
      aus.push({
        art: 'abgang', id: `jb:${z.id}`, ...t, charge: c, liter: -l,
        grund: fuellung ? 'fuellung' : code.startsWith('VK_') ? 'verkauf' : 'schwund',
        bezug: fuellung && z.fuellung_id ? `fuellung:${z.fuellung_id}` : null,
      })
    } else if (PRESSUNG.has(z.buchungsart_code) && z.quelle_tabelle === 'pressung_behaelter' && z.quelle_id) {
      const k = `${z.quelle_id}|${c}`
      const g = pressungen.get(k)
      if (g) g.push(z); else pressungen.set(k, [z])
    } else if (PRESSUNG.has(z.buchungsart_code) || ZUKAUF.has(z.buchungsart_code)) {
      aus.push({ art: 'zugang', id: `zk:${z.zukauf_posten_id ?? z.id}`, ...t, charge: c, herkunft: (ZUKAUF.has(z.buchungsart_code) ? wurzel.zukauf(z, l) : null) ?? [herkunftAusZeile(z, l)] })
    } else if (z.buchungsart_code === 'EROEFF' && z.quelle_tabelle === QUELLE_EROEFFNUNG) {
      const ersatz = wurzel.eroeffnung(z, l) ?? herkunftAusZeile(z, l)
      aus.push({ art: 'korrektur', id: `je:${c}`, ...t, charge: c, liter: l, modus: 'soll', ersatz: { key: ersatz.key, info: ersatz.info } })
    } else if (z.buchungsart_code === 'EROEFF') {
      aus.push({ art: 'zugang', id: `eb:${c}`, ...t, charge: c, herkunft: [wurzel.eroeffnung(z, l) ?? herkunftAusZeile(z, l)] })
    } else {
      // Mehrmenge ohne eigene Herkunft (INV_PLUS, ZU_BEH, Rücknahme eines Abgangs von vor dem Journalbeginn)
      aus.push({ art: 'korrektur', id: `jb:${z.id}`, ...t, charge: c, liter: l, modus: 'plus' })
    }
  }

  for (const [k, g] of pressungen) {
    const [pbId, c] = k.split('|')
    aus.push({ art: 'zugang', id: `pb:${pbId}`, ...zeit(g), charge: c, herkunft: wurzel.pressung(pbId, g) ?? g.map(z => herkunftAusZeile(z, liter(z))) })
  }

  for (const g of gruppiere(uebertraege).values()) {
    const id = uebertragId(g[0])
    const t = zeit(g)
    const quellen = summeJeCharge(g.filter(z => liter(z) < 0))
    const ziele = summeJeCharge(g.filter(z => liter(z) > 0))
    if (quellen.length > 0 && ziele.length > 0) {
      const grund = g.some(z => z.buchungsart_code === 'ZU_PROD' || z.buchungsart_code === 'AB_VERAR') ? 'produktion'
        : g.some(z => z.buchungsart_code.startsWith('VS_')) ? 'verschnitt' : 'umzug'
      aus.push({ art: 'uebertrag', id, grund, ...t, quellen, ziele })
    } else if (quellen.length > 0) {
      for (const q of quellen) aus.push({ art: 'abgang', id: `${id}:${q.charge}`, ...t, charge: q.charge, liter: q.liter, grund: 'umzug' })
    } else {
      for (const z of ziele) aus.push({ art: 'zugang', id: `${id}:${z.charge}`, ...t, charge: z.charge, herkunft: [{ key: `unbekannt:${id}`, liter: z.liter, info: UNBEKANNT }] })
    }
  }
  return aus
}
