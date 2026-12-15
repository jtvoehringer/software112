// Blend-Protokoll: Herkunfts-Zusammensetzung einer Weinausbau-Charge (oder einer Füllung) bis zu den
// ursprünglichen Pressungen (Ried/GST/Rebsorte), Zukäufen oder Eröffnungsbeständen.
//
// KAN-76 (29.09.2026): Die Anteile rechnet der Kern lib/wein/mischungsrechnung.ts zeitrichtig – alle Bewegungen
// chronologisch, Abgänge anteilig, Umzüge (auch n:m, auch über Zwischenchargen) und Verschnitte mit der
// Mischung der Quelle im Moment der Bewegung. Vorher wurden alle Zugänge ohne Datum und ohne Abgänge summiert
// und Umzüge gar nicht verfolgt („Herkunft unbekannt“, 99,0 / 1,0 % statt 91,2 / 8,8 %).
//
// Dieser Lader holt die Bewegungen: beginnend bei den gefragten Chargen rückwärts über Umzüge und Verschnitte,
// bis alle vorgelagerten Chargen bekannt sind (Bewegungsgraph); je Charge alle Zu- und Abgänge. Nur eigener
// Betrieb (tenant_id), Tabellen ohne tenant_id über ihr Elternteil gefiltert. Chips „Besteht aus“,
// Blend-Protokoll (Seite und CSV) und Rückverfolgung nutzen dieselben Funktionen.
// UAT 23.10.2026: auch über Produktionen (KAN-118, produktionen/produktion_eingaenge) – sonst meldete der Abgleich der
// Herkunftskarte (KAN-192) jeden Zugang durch Produktion als Abweichung.
//
// KAN-277 (15.12.2026): Mit eröffnetem Bewegungsjournal (tenant_einstellungen.journal_ab) kommen die Bewegungen aus dem
// Journal (kellerbuch_buchungen, Übersetzung in journalGraph.ts) – damit zählen auch Lohnversektung, Verarbeitung,
// Inventurdifferenzen und Zugänge durch Behandlung. Die Zeit vor dem Journalbeginn rechnet weiter der Lader aus den
// Bewegungstabellen (ladeBewegungsgraphTabellen; Entscheidung Jörgen 15.12.2026, Variante A): Seine Ereignisse von vor
// der Eröffnung laufen mit, der Übertrag der Eröffnung setzt den Bestand der Charge bei gleicher Mischung auf den
// Ist-Bestand. Ohne Journal bleibt alles beim Lader aus den Tabellen.

/* eslint-disable @typescript-eslint/no-explicit-any -- Projektkonvention (supabase.from('…') as any), siehe CLAUDE.md */
import { momentaufnahmeAnwenden } from '../stammdaten/momentaufnahme'
import { alle, inBloecken } from '@/lib/supabase/alle'
import { ohneStornierteVerschnitte } from '@/lib/kellerbuch/stornoFilter'
import {
  zusammensetzung, zusammensetzungEntnahme, type Ereignis, type Herkunftsanteil, type HerkunftInfo, type HerkunftLiter,
  type Zusammensetzung,
} from './mischungsrechnung'
import { AktionsFehler } from '@/lib/fehler'
import {
  JOURNAL_GRAPH_SPALTEN, QUELLE_EROEFFNUNG, journalEreignisse, offeneGruppen, vorgaengerChargen, wirksameZeilen,
  type JournalZeile,
} from './journalGraph'

type R = Record<string, any>

/** Herkunftsanteil einer Charge bzw. Füllung (mit Litern bezogen auf die Bezugsmenge) */
export type KompositionUrsprung = Herkunftsanteil

/** KAN-77: Zusammensetzung samt Chargen des Bewegungsgraphen (Charge bzw. Füllungs-Chargen und alle Vorgänger) –
 *  für die Verschnitt- und Umzugsschritte im Blend-Protokoll */
export type ZusammensetzungMitGraph = Zusammensetzung & { chargenIds: string[] }

/** Höchstzahl vorgelagerter Chargen – Schutz gegen entartete Daten */
const MAX_CHARGEN = 500

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}
function tagVon(v: unknown): string {
  return typeof v === 'string' ? v.slice(0, 10) : ''
}
function ts(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null
}

async function liste(query: any, was: string): Promise<R[]> {
  const { data, error } = await alle<R>(query)
  if (error) throw new AktionsFehler(`Blend-Protokoll: ${was} konnte nicht geladen werden (${error.message ?? 'unbekannter Fehler'})`)
  return data
}

function info(p: Partial<HerkunftInfo> & { typ: HerkunftInfo['typ'] }): HerkunftInfo {
  return {
    rebsorte: null, jahrgang: null, weingarten_name: null, gst_nr: null, katastralgemeinde: null,
    ernte_datum: null, kmw: null, zukauf_von: null, ...p,
  }
}

/** KAN-131: Mostgewicht einer Quelle (Charge, Traubenzeile, Zukauf) – Messwert und Einheit wie gespeichert */
function mg(z: R): Pick<HerkunftInfo, 'kmw' | 'oechsle' | 'mostgewicht_einheit'> {
  return {
    kmw: z.kmw != null ? num(z.kmw) : null,
    oechsle: z.oechsle != null ? num(z.oechsle) : null,
    mostgewicht_einheit: (z.mostgewicht_einheit as string | null | undefined) ?? null,
  }
}

function lieferant(z: R): string | null {
  momentaufnahmeAnwenden(z, ['lieferant_firma', 'lieferant_kontakt'])   // KAN-150 F1c: Lieferant wie beim Zukauf
  const f = (z.lieferant_firma as R | null)?.name ?? null
  const k = z.lieferant_kontakt as R | null
  const kn = k ? [k.vorname, k.nachname].filter(Boolean).join(' ') : ''
  return f ?? (kn || null)
}

/** Eine Traubenzeile einer Pressung im Graphen (pressung_weingaerten samt Pressung) mit ihrem Herkunftsschlüssel */
export type GraphLesezeile = { key: string; zeile: R; pressung: R; weinausbauId: string }

export type Bewegungsgraph = { ereignisse: Ereignis[]; chargen: Map<string, R>; warnungen: string[]; lesezeilen: GraphLesezeile[] }

const WA_SPALTEN = 'id, name, rebsorte, jahrgang, menge_liter, ist_eroeffnungsbestand, anfangsbestand_liter, storniert_am, created_at, kmw, oechsle, mostgewicht_einheit'
const PB_SPALTEN = `id, menge_liter, weinausbau_id,
          pressung:pressung_id(id, datum, erstellt_am, tenant_id, jahrgang_id, lese_id, storniert_am, jahrgang:jahrgang_id(jahrgang),
            pressung_weingaerten(id, trauben_kg, rebsorte, ernte_datum, kmw, oechsle, mostgewicht_einheit, zukauf_posten_id, weingarten_id, grundstueck_id, storniert_am,
              weingarten:weingarten_id(id, name, ama_feldnummer, lage:lage_id(amtliche_ried)), grundstueck:grundstueck_id(gst_nr, katastralgemeinde, ama_feldnummer)))`
const ZK_SPALTEN = 'id, datum, erstellt_am, menge, rebsorte, jahrgang, kmw, oechsle, mostgewicht_einheit, ziel_weinausbau_id, partner_daten, lieferant_firma:firmen!lieferant_firma_id(name), lieferant_kontakt:kontakte!lieferant_kontakt_id(vorname, nachname)'

/** Eröffnungsbestand einer Charge (Altsystem): Sorte, Jahrgang und Mostgewicht der Charge */
function herkunftEroeffnung(c: R, l: number): HerkunftLiter {
  return { key: `eb:${c.id}`, liter: l, info: info({ typ: 'eroeffnungsbestand', rebsorte: c.rebsorte ?? null, jahrgang: c.jahrgang ?? null, ...mg(c) }) }
}

/** Mostzeile einer Pressung (pressung_behaelter samt Pressung): `liter` nach kg auf die Traubenzeilen; merkt die Lesezeilen */
function herkunftPressung(b: R, liter: number, lesezeilen: Map<string, GraphLesezeile>): HerkunftLiter[] {
  const p = b.pressung as R
  const zeilen = (p.pressung_weingaerten ?? []) as R[]
  const jahrgang = (p.jahrgang as R | null)?.jahrgang != null ? Number((p.jahrgang as R).jahrgang) : null
  const kgGesamt = zeilen.reduce((s, z) => s + num(z.trauben_kg), 0)
  if (zeilen.length === 0) return [{ key: `pressung-unbekannt:${p.id}`, liter, info: info({ typ: 'pressung', jahrgang }) }]
  return zeilen.map(z => {
    const anteil = kgGesamt > 0 ? num(z.trauben_kg) / kgGesamt : 1 / zeilen.length
    const w = z.weingarten as R | null, g = z.grundstueck as R | null
    const jg = jahrgang ?? (z.ernte_datum ? Number(String(z.ernte_datum).slice(0, 4)) : null)
    if (z.id && !lesezeilen.has(String(z.id))) {
      lesezeilen.set(String(z.id), {
        key: z.zukauf_posten_id ? `zukauf-trauben:${z.zukauf_posten_id}` : `pressung:${w?.name ?? '?'}:${g?.gst_nr ?? '?'}:${z.rebsorte ?? '?'}:${jg ?? '?'}`,
        zeile: z, pressung: p, weinausbauId: b.weinausbau_id,
      })
    }
    if (z.zukauf_posten_id) {
      return { key: `zukauf-trauben:${z.zukauf_posten_id}`, liter: liter * anteil,
        info: info({ typ: 'zukauf', rebsorte: z.rebsorte ?? null, jahrgang: jg, ernte_datum: z.ernte_datum ?? null, zukauf_von: 'Trauben-Zukauf', ...mg(z) }) }
    }
    return {
      key: `pressung:${w?.name ?? '?'}:${g?.gst_nr ?? '?'}:${z.rebsorte ?? '?'}:${jg ?? '?'}`,
      liter: liter * anteil,
      info: info({
        typ: 'pressung', rebsorte: z.rebsorte ?? null, jahrgang: jg, weingarten_name: w?.name ?? null,
        ried: ((w?.lage as R | null)?.amtliche_ried as string | null | undefined) ?? null,
        gst_nr: g?.gst_nr ?? null, katastralgemeinde: g?.katastralgemeinde ?? null,
        ...(w?.ama_feldnummer || g?.ama_feldnummer ? { feldstueck: (w?.ama_feldnummer as string | null) ?? null, schlag: (g?.ama_feldnummer as string | null) ?? null } : {}),   // KAN-46
        ernte_datum: z.ernte_datum ?? null, ...mg(z),
      }),
    }
  })
}

/** Zukauf Wein/Most (zukauf_posten) in eine Charge */
function herkunftZukauf(z: R, l: number): HerkunftLiter[] {
  const von = lieferant(z)
  return [{ key: `zukauf:${von ?? '?'}:${z.rebsorte ?? '?'}:${z.jahrgang ?? '?'}`, liter: l,
    info: info({ typ: 'zukauf', rebsorte: z.rebsorte ?? null, jahrgang: z.jahrgang ?? null, ernte_datum: z.datum ?? null, zukauf_von: von, ...mg(z) }) }]
}

/**
 * Bewegungen der Chargen `startIds` und ihrer Vorgänger – mit eröffnetem Bewegungsjournal aus dem Journal (KAN-277),
 * sonst aus den Bewegungstabellen.
 */
export async function ladeBewegungsgraph(supabase: any, tenantId: string, startIds: readonly string[]): Promise<Bewegungsgraph> {
  const { data, error } = await (supabase.from('tenant_einstellungen') as any).select('journal_ab').eq('tenant_id', tenantId).maybeSingle()
  if (error) throw new AktionsFehler(`Blend-Protokoll: Journalbeginn konnte nicht geladen werden (${error.message ?? 'unbekannter Fehler'})`)
  const journalAb = tagVon((data as R | null)?.journal_ab)
  return journalAb ? ladeBewegungsgraphJournal(supabase, tenantId, startIds, journalAb) : ladeBewegungsgraphTabellen(supabase, tenantId, startIds)
}

const zeitpunkt = (v: string | null | undefined): number => (v ? Date.parse(v) : NaN)

/**
 * KAN-277: Bewegungsgraph aus dem Bewegungsjournal. Rückwärts von den Startchargen über die Überträge des Journals; die
 * Herkunft der Wurzeln (Lese, Zukauf, Eröffnungsbestand) kommt aus der Quelle der Journalzeile. Chargen von vor der
 * Eröffnung des Journals bringen ihre Vorgeschichte aus den Bewegungstabellen mit.
 */
export async function ladeBewegungsgraphJournal(supabase: any, tenantId: string, startIds: readonly string[], journalAb: string): Promise<Bewegungsgraph> {
  const chargen = new Map<string, R>()
  const warnungen: string[] = []
  const lesezeilen = new Map<string, GraphLesezeile>()
  const zeilen = new Map<string, JournalZeile>()
  const gruppenGeladen = new Set<string>()
  const bekannt = new Set<string>(startIds)
  const inBl = async (ids: readonly string[], abfrage: (b: string[]) => any, was: string): Promise<R[]> => {
    const { data, error } = await inBloecken<R>([...ids], b => alle<R>(abfrage(b)))
    if (error) throw new AktionsFehler(`Blend-Protokoll: ${was} konnte nicht geladen werden (${error.message ?? 'unbekannter Fehler'})`)
    return data
  }
  const journal = () => (supabase.from('kellerbuch_buchungen') as any).select(JOURNAL_GRAPH_SPALTEN).eq('tenant_id', tenantId).eq('bestand', 'offen')

  let frontier = [...bekannt]
  while (frontier.length > 0) {
    const ids = frontier
    const [wa, jz] = await Promise.all([
      inBl(ids, b => (supabase.from('weinausbau') as any).select(WA_SPALTEN).eq('tenant_id', tenantId).in('id', b).order('id'), 'Chargen'),
      inBl(ids, b => journal().in('weinausbau_id', b).order('id'), 'Bewegungsjournal'),
    ])
    for (const c of wa) chargen.set(c.id, c)
    for (const z of jz) zeilen.set(z.id, z as JournalZeile)
    // Umzug n:m, Zusatzvolumen einer Produktion: die übrigen Zeilen der Gruppe
    const gruppen = offeneGruppen(jz as JournalZeile[], gruppenGeladen)
    if (gruppen.length > 0) {
      for (const g of gruppen) gruppenGeladen.add(g)
      for (const z of await inBl(gruppen, b => journal().in('gruppe_id', b).order('id'), 'Bewegungsjournal')) zeilen.set(z.id, z as JournalZeile)
    }
    frontier = []
    for (const c of vorgaengerChargen([...zeilen.values()], bekannt)) {
      if (bekannt.size >= MAX_CHARGEN) break
      bekannt.add(c); frontier.push(c)
    }
  }
  if (bekannt.size >= MAX_CHARGEN) warnungen.push(`Mehr als ${MAX_CHARGEN} vorgelagerte Chargen – die Herkunft ist nur teilweise aufgelöst.`)

  // Wurzeln: Mostzeilen der Pressungen und Zukäufe, auf die das Journal verweist
  const wirksam = wirksameZeilen([...zeilen.values()])
  const pbIds = [...new Set(wirksam.filter(z => z.quelle_tabelle === 'pressung_behaelter' && z.quelle_id).map(z => z.quelle_id as string))]
  const zkIds = [...new Set(wirksam.filter(z => z.zukauf_posten_id && (z.buchungsart_code === 'ZK_MOST' || z.buchungsart_code === 'ZK_FASS')).map(z => z.zukauf_posten_id as string))]
  const [pb, zk, eroeffnung] = await Promise.all([
    // pressung_behaelter ohne tenant_id – Mandant über die Pressung
    inBl(pbIds, b => (supabase.from('pressung_behaelter') as any).select(PB_SPALTEN).in('id', b).is('storniert_am', null).order('id'), 'Pressungen'),   // KAN-148 C1c: stornierte Mostzeilen sind keine Herkunft
    inBl(zkIds, b => (supabase.from('zukauf_posten') as any).select(ZK_SPALTEN).eq('tenant_id', tenantId).in('id', b).order('id'), 'Zukäufe'),
    // Zeitpunkt der Eröffnung des Journals (journal_eroeffnen): davor liegt die Vorgeschichte
    liste(journal().eq('quelle_tabelle', QUELLE_EROEFFNUNG).order('erstellt_am').order('id').limit(1), 'Bewegungsjournal'),
  ])
  const pbMap = new Map(pb.filter(b => (b.pressung as R | null)?.tenant_id === tenantId).map(b => [String(b.id), b]))
  const zkMap = new Map(zk.map(z => [String(z.id), z]))
  // Ohne Eröffnung ist das Journal rückbefüllt (oder der Betrieb hat leer begonnen): Die Zeilen der ersten Buchung tragen
  // alle denselben Zeitpunkt und keine Uhrzeit des Vorgangs – ihre Reihenfolge am selben Tag kennen nur die Tabellen.
  // Bis einschließlich dieses Zeitpunkts gelten deshalb die Bewegungstabellen, erst danach das Journal.
  const rueckbefuellt = eroeffnung.length === 0
  const erste = rueckbefuellt ? await liste(journal().order('erstellt_am').order('id').limit(1), 'Bewegungsjournal') : eroeffnung
  const eroeffnetAm = (erste[0]?.erstellt_am as string | null | undefined) ?? null
  const vorGrenze = (v: string | null | undefined): boolean => {
    const t = zeitpunkt(v), g = zeitpunkt(eroeffnetAm)
    return rueckbefuellt ? t <= g : t < g
  }

  // Vorgeschichte (Variante A): Chargen, die es vor der Eröffnung schon gab, mit ihren Bewegungen aus den Tabellen
  const vorIds = [...chargen.values()]
    .filter(c => (eroeffnetAm && c.created_at ? vorGrenze(c.created_at) : tagVon(c.created_at) < journalAb))
    .map(c => String(c.id))
  const vorher: Ereignis[] = []
  if (vorIds.length > 0) {
    const v = await ladeBewegungsgraphTabellen(supabase, tenantId, vorIds)
    for (const [id, c] of v.chargen) if (!chargen.has(id)) chargen.set(id, c)
    for (const l of v.lesezeilen) if (l.zeile.id && !lesezeilen.has(String(l.zeile.id))) lesezeilen.set(String(l.zeile.id), l)
    warnungen.push(...v.warnungen.filter(w => !warnungen.includes(w)))
    for (const e of v.ereignisse) {
      // nur, was vor der Eröffnung erfasst wurde – alles danach steht im Journal
      const davor = eroeffnetAm && e.erfasst ? vorGrenze(e.erfasst) : e.datum < journalAb
      if (!davor) continue
      // vor den Übertrag der Eröffnung einreihen (der steht am Journalbeginn)
      vorher.push(e.datum >= journalAb && !rueckbefuellt ? { ...e, datum: journalAb, erfasst: e.erfasst && eroeffnetAm && e.erfasst < eroeffnetAm ? e.erfasst : '' } : e)
    }
  }

  // rückbefüllt: Storno-Paare zuerst auflösen, dann nur, was nach der Rückbefüllung gebucht wurde
  const journalZeilen = rueckbefuellt && eroeffnetAm ? wirksam.filter(z => zeitpunkt(z.erstellt_am) > zeitpunkt(eroeffnetAm)) : [...zeilen.values()]
  const ausJournal = journalEreignisse(journalZeilen, {
    pressung: (id, g) => {
      const b = pbMap.get(id)
      return b ? herkunftPressung(b, g.reduce((s, z) => s + num(z.menge_liter), 0), lesezeilen) : null
    },
    zukauf: (z, l) => {
      const zp = z.zukauf_posten_id ? zkMap.get(z.zukauf_posten_id) : undefined
      return zp ? herkunftZukauf(zp, l) : null
    },
    eroeffnung: (z, l) => {
      const c = z.weinausbau_id ? chargen.get(z.weinausbau_id) : undefined
      return c ? herkunftEroeffnung(c, l) : null
    },
  })
  // Eine Buchung von vor der Eröffnung, die danach geändert wurde, steht in beiden Quellen – IDs eindeutig halten.
  // Rückbefüllt führt die Tabelle den geänderten Stand schon, die Journalzeilen dazu wären doppelt.
  const ids = new Set(vorher.map(e => e.id))
  const ereignisse = [...vorher, ...ausJournal.filter(e => !rueckbefuellt || !ids.has(e.id)).map(e => (ids.has(e.id) ? { ...e, id: `${e.id}:journal` } : e))]
  return { ereignisse, chargen, warnungen, lesezeilen: [...lesezeilen.values()] }
}

/**
 * Alle Bewegungen der Chargen `startIds` und ihrer Vorgänger (rückwärts über Umzug und Verschnitt) aus den
 * Bewegungstabellen – Betriebe ohne Journal, Vorgeschichte vor dem Journalbeginn und Abgleich der Herkunftskarte.
 * Ereignis-IDs sind je Quelle eindeutig (Tabelle:ID), damit mehrfach gefundene Bewegungen nur einmal zählen.
 */
export async function ladeBewegungsgraphTabellen(supabase: any, tenantId: string, startIds: readonly string[]): Promise<Bewegungsgraph> {
  const ereignisse = new Map<string, Ereignis>()
  const chargen = new Map<string, R>()
  const warnungen: string[] = []
  const lesezeilen = new Map<string, GraphLesezeile>()
  const bekannt = new Set<string>(startIds)
  let frontier = [...new Set(startIds)]
  const neu = (id: string | null | undefined) => {
    if (!id || bekannt.has(id)) return
    if (bekannt.size >= MAX_CHARGEN) return
    bekannt.add(id); naechste.push(id)
  }
  let naechste: string[] = []

  while (frontier.length > 0) {
    naechste = []
    const ids = frontier
    const [wa, pb, zk, kuVon, kuNach, vsZiel, vsQuelle, fc, fu, vk, pdZiel, pdQuelle] = await Promise.all([
      liste((supabase.from('weinausbau') as any)
        .select('id, name, rebsorte, jahrgang, menge_liter, ist_eroeffnungsbestand, anfangsbestand_liter, storniert_am, created_at, kmw, oechsle, mostgewicht_einheit')
        .eq('tenant_id', tenantId).in('id', ids).order('id'), 'Chargen'),
      // pressung_behaelter ohne tenant_id – Mandant über die Pressung
      liste((supabase.from('pressung_behaelter') as any)
        .select(`id, menge_liter, weinausbau_id,
          pressung:pressung_id(id, datum, erstellt_am, tenant_id, jahrgang_id, lese_id, storniert_am, jahrgang:jahrgang_id(jahrgang),
            pressung_weingaerten(id, trauben_kg, rebsorte, ernte_datum, kmw, oechsle, mostgewicht_einheit, zukauf_posten_id, weingarten_id, grundstueck_id, storniert_am,
              weingarten:weingarten_id(id, name, ama_feldnummer, lage:lage_id(amtliche_ried)), grundstueck:grundstueck_id(gst_nr, katastralgemeinde, ama_feldnummer)))`)
        .in('weinausbau_id', ids).is('storniert_am', null).order('id'), 'Pressungen'),   // KAN-148 C1c: stornierte Pressungszeilen sind keine Herkunft
      liste((supabase.from('zukauf_posten') as any)
        .select('id, datum, erstellt_am, menge, rebsorte, jahrgang, kmw, oechsle, mostgewicht_einheit, ziel_weinausbau_id, partner_daten, lieferant_firma:firmen!lieferant_firma_id(name), lieferant_kontakt:kontakte!lieferant_kontakt_id(vorname, nachname)')
        .eq('tenant_id', tenantId).in('ziel_weinausbau_id', ids).eq('aktiv', true).in('art', ['wein', 'most']).order('id'), 'Zukäufe'),
      liste((supabase.from('keller_umzuege') as any)
        .select('id, datum, erstellt_am, menge_liter, brutto_liter, schwund_liter, umzug_typ, zeilen_typ, umzug_batch_id, von_weinausbau_id, nach_weinausbau_id')
        .is('storniert_am', null)   // KAN-145: stornierte Buchungen zählen nicht
        .eq('tenant_id', tenantId).in('von_weinausbau_id', ids).order('id'), 'Umzüge'),
      liste((supabase.from('keller_umzuege') as any)
        .select('id, datum, erstellt_am, menge_liter, brutto_liter, schwund_liter, umzug_typ, zeilen_typ, umzug_batch_id, von_weinausbau_id, nach_weinausbau_id')
        .is('storniert_am', null)   // KAN-145: stornierte Buchungen zählen nicht
        .eq('tenant_id', tenantId).in('nach_weinausbau_id', ids).order('id'), 'Umzüge'),
      liste((supabase.from('verschneidungen') as any)
        .select('id, datum, created_at, ziel_weinausbau_id, quellen:verschneidung_quellen(id, quell_weinausbau_id, menge_liter)')
        .is('storniert_am', null)   // KAN-145: stornierte Buchungen zählen nicht
        .eq('tenant_id', tenantId).in('ziel_weinausbau_id', ids).order('id'), 'Verschnitte'),
      // verschneidung_quellen ohne tenant_id – Mandant über die Verschneidung
      liste((supabase.from('verschneidung_quellen') as any)
        .select('id, verschneidung:verschneidung_id(id, datum, created_at, tenant_id, storniert_am, ziel_weinausbau_id, quellen:verschneidung_quellen(id, quell_weinausbau_id, menge_liter))')
        .in('quell_weinausbau_id', ids).order('id'), 'Verschnitte'),   // KAN-145: Quellen stornierter Verschnitte zählen nicht
      liste((supabase.from('fuellung_chargen') as any)
        .select('id, fuellung_id, weinausbau_id, anteil_liter, fuellung:fuellung_id(id, datum, erstellt_am, aktiv)')
        .eq('tenant_id', tenantId).in('weinausbau_id', ids).order('id'), 'Füllungen'),
      liste((supabase.from('fuellungen') as any)
        .select('id, datum, erstellt_am, weinausbau_id, menge_liter_gefuellt, anzahl_flaschen, flaschengroesse_ml')
        .eq('tenant_id', tenantId).in('weinausbau_id', ids).eq('aktiv', true).order('id'), 'Füllungen'),
      liste((supabase.from('verkauf_positionen') as any)
        .select('id, menge, weinausbau_id, erstellt_am, verkaufsposten:verkaufsposten_id(datum, storniert, erstellt_am)')
        .eq('tenant_id', tenantId).in('weinausbau_id', ids).eq('typ', 'tank').order('id'), 'Tankverkäufe'),
      // UAT 23.10.2026: Produktion (KAN-118) als Ziel bzw. Quelle – nur gebuchte, nicht stornierte
      liste((supabase.from('produktionen') as any)
        .select('id, datum, erstellt_am, ziel_weinausbau_id, ziel_menge, eingaenge:produktion_eingaenge(id, art, weinausbau_id, menge)')
        .eq('tenant_id', tenantId).in('ziel_weinausbau_id', ids).eq('gebucht', true).is('storniert_am', null).order('id'), 'Produktionen'),
      liste((supabase.from('produktion_eingaenge') as any)
        .select('id, produktion:produktion_id(id, tenant_id, datum, erstellt_am, ziel_weinausbau_id, ziel_menge, gebucht, storniert_am, eingaenge:produktion_eingaenge(id, art, weinausbau_id, menge))')
        .eq('tenant_id', tenantId).in('weinausbau_id', ids).eq('art', 'wein').order('id'), 'Produktionen'),
    ])

    // Chargen, Eröffnungsbestand
    for (const c of wa) {
      chargen.set(c.id, c)
      if (!c.ist_eroeffnungsbestand || c.storniert_am) continue   // KAN-145: stornierter Eröffnungsbestand zählt nicht
      const l = num(c.anfangsbestand_liter) || num(c.menge_liter)
      if (l <= 0) continue
      ereignisse.set(`eb:${c.id}`, {
        art: 'zugang', id: `eb:${c.id}`, datum: '', erfasst: ts(c.created_at), charge: c.id,
        herkunft: [herkunftEroeffnung(c, l)],
      })
    }

    // Pressungen: Liter des Behälters nach kg auf die Traubenzeilen
    for (const b of pb) {
      const p = b.pressung as R | null
      if (!p || p.tenant_id !== tenantId || !b.weinausbau_id) continue
      const liter = num(b.menge_liter)
      if (liter <= 0) continue
      ereignisse.set(`pb:${b.id}`, { art: 'zugang', id: `pb:${b.id}`, datum: tagVon(p.datum), erfasst: ts(p.erstellt_am), charge: b.weinausbau_id, herkunft: herkunftPressung(b, liter, lesezeilen) })
    }

    // Zukauf (Wein/Most)
    for (const z of zk) {
      const l = num(z.menge)
      if (l <= 0) continue
      ereignisse.set(`zk:${z.id}`, { art: 'zugang', id: `zk:${z.id}`, datum: tagVon(z.datum), erfasst: ts(z.erstellt_am), charge: z.ziel_weinausbau_id, herkunft: herkunftZukauf(z, l) })
    }

    // Umzüge: n:m-Batches gesammelt, Einzelzeilen direkt; Schwund als Abgang
    const kuAlle = new Map<string, R>()
    for (const u of [...kuVon, ...kuNach]) kuAlle.set(u.id, u)
    const batchIds = [...new Set([...kuAlle.values()].filter(u => u.umzug_batch_id).map(u => u.umzug_batch_id as string))]
      .filter(b => !ereignisse.has(`ub:${b}`))
    if (batchIds.length > 0) {
      const batchZeilen = await liste((supabase.from('keller_umzuege') as any)
        .select('id, datum, erstellt_am, menge_liter, brutto_liter, schwund_liter, umzug_typ, zeilen_typ, umzug_batch_id, von_weinausbau_id, nach_weinausbau_id')
        .is('storniert_am', null)   // KAN-145: stornierte Buchungen zählen nicht
        .eq('tenant_id', tenantId).in('umzug_batch_id', batchIds).order('id'), 'Umzüge')
      for (const z of batchZeilen) kuAlle.set(z.id, z)
    }
    const batches = new Map<string, R[]>()
    for (const u of kuAlle.values()) {
      if (u.umzug_batch_id) { (batches.get(u.umzug_batch_id) ?? batches.set(u.umzug_batch_id, []).get(u.umzug_batch_id)!).push(u); continue }
      const id = `ku:${u.id}`
      if (ereignisse.has(id)) continue
      const brutto = u.brutto_liter != null ? num(u.brutto_liter) : null
      const menge = num(u.menge_liter), schwund = num(u.schwund_liter)
      const abgang = brutto || menge
      if (u.umzug_typ === 'schwund' || !u.nach_weinausbau_id) {
        if (u.von_weinausbau_id && abgang > 0) {
          ereignisse.set(id, { art: 'abgang', id, datum: tagVon(u.datum), erfasst: ts(u.erstellt_am), charge: u.von_weinausbau_id, liter: abgang, grund: u.umzug_typ === 'schwund' ? 'schwund' : 'umzug' })
        }
        continue
      }
      const zugang = brutto != null ? menge : Math.max(0, menge - schwund)
      ereignisse.set(id, {
        art: 'uebertrag', id, grund: 'umzug', datum: tagVon(u.datum), erfasst: ts(u.erstellt_am),
        quellen: u.von_weinausbau_id ? [{ charge: u.von_weinausbau_id, liter: abgang }] : [],
        ziele: [{ charge: u.nach_weinausbau_id, liter: zugang }],
      })
      if (bekannt.has(u.nach_weinausbau_id)) neu(u.von_weinausbau_id)
    }
    for (const [batch, zeilen] of batches) {
      const id = `ub:${batch}`
      if (ereignisse.has(id)) continue
      const quellen = zeilen.filter(z => z.zeilen_typ === 'quelle' && z.von_weinausbau_id)
      const ziele = zeilen.filter(z => z.zeilen_typ === 'ziel' && z.nach_weinausbau_id)
      const erste = [...zeilen].sort((a, b) => String(a.erstellt_am ?? '').localeCompare(String(b.erstellt_am ?? '')))[0]
      ereignisse.set(id, {
        art: 'uebertrag', id, grund: 'umzug', datum: tagVon(erste?.datum), erfasst: ts(erste?.erstellt_am),
        quellen: quellen.map(q => ({ charge: q.von_weinausbau_id, liter: num(q.menge_liter) })),
        ziele: ziele.map(z => ({ charge: z.nach_weinausbau_id, liter: num(z.menge_liter) })),
      })
      if (ziele.some(z => bekannt.has(z.nach_weinausbau_id))) for (const q of quellen) neu(q.von_weinausbau_id)
    }

    // Verschnitte (als Ziel und als Quelle)
    const vsAlle = new Map<string, R>()
    for (const v of vsZiel) vsAlle.set(v.id, v)
    for (const q of ohneStornierteVerschnitte(vsQuelle)) {   // KAN-145
      const v = q.verschneidung as R | null
      if (v && v.tenant_id === tenantId) vsAlle.set(v.id, v)
    }
    for (const v of vsAlle.values()) {
      const id = `vs:${v.id}`
      const quellen = ((v.quellen ?? []) as R[]).filter(q => q.quell_weinausbau_id && num(q.menge_liter) > 0)
      if (!ereignisse.has(id)) {
        const gesamt = quellen.reduce((s, q) => s + num(q.menge_liter), 0)
        ereignisse.set(id, {
          art: 'uebertrag', id, grund: 'verschnitt', datum: tagVon(v.datum), erfasst: ts(v.created_at),
          quellen: quellen.map(q => ({ charge: q.quell_weinausbau_id, liter: num(q.menge_liter) })),
          ziele: v.ziel_weinausbau_id ? [{ charge: v.ziel_weinausbau_id, liter: gesamt }] : [],
        })
      }
      if (bekannt.has(v.ziel_weinausbau_id)) for (const q of quellen) neu(q.quell_weinausbau_id)
    }

    // Produktion: Wein der Quellen → neue Charge mit der Zielmenge (Wasser, Saft, Aroma verdünnen die Mischung)
    const pdAlle = new Map<string, R>()
    for (const p of pdZiel) pdAlle.set(p.id, p)
    for (const q of pdQuelle) {
      const p = q.produktion as R | null
      if (p && p.tenant_id === tenantId && p.gebucht && !p.storniert_am) pdAlle.set(p.id, p)   // stornierte zählen nicht
    }
    for (const p of pdAlle.values()) {
      const id = `pd:${p.id}`
      const quellen = ((p.eingaenge ?? []) as R[]).filter(e => e.art === 'wein' && e.weinausbau_id && num(e.menge) > 0)
      if (!ereignisse.has(id)) {
        ereignisse.set(id, {
          art: 'uebertrag', id, grund: 'produktion', datum: tagVon(p.datum), erfasst: ts(p.erstellt_am),
          quellen: quellen.map(e => ({ charge: e.weinausbau_id, liter: num(e.menge) })),
          ziele: p.ziel_weinausbau_id ? [{ charge: p.ziel_weinausbau_id, liter: num(p.ziel_menge) }] : [],
        })
      }
      if (bekannt.has(p.ziel_weinausbau_id)) for (const e of quellen) neu(e.weinausbau_id)
    }

    // Füllungen: je Charge über fuellung_chargen; alte Direkt-Füllungen ohne fuellung_chargen über weinausbau_id
    const mitChargen = new Set<string>()
    for (const r of fc) {
      const f = r.fuellung as R | null
      if (!f || f.aktiv === false) continue
      mitChargen.add(r.fuellung_id)
      const l = num(r.anteil_liter)
      if (l <= 0) continue
      ereignisse.set(`fc:${r.id}`, { art: 'abgang', id: `fc:${r.id}`, datum: tagVon(f.datum), erfasst: ts(f.erstellt_am), charge: r.weinausbau_id, liter: l, grund: 'fuellung', bezug: `fuellung:${r.fuellung_id}` })
    }
    const direkt = fu.filter(f => !mitChargen.has(f.id))
    if (direkt.length > 0) {
      // alle-ausnahme: Füllungen im Herkunftsgraph einer Charge, wenige
      const weitere = await liste((supabase.from('fuellung_chargen') as any)
        .select('fuellung_id').eq('tenant_id', tenantId).in('fuellung_id', direkt.map(f => f.id)).order('fuellung_id'), 'Füllungen')
      const hatZeilen = new Set(weitere.map(w => w.fuellung_id as string))
      for (const f of direkt) {
        if (hatZeilen.has(f.id)) continue
        const l = num(f.menge_liter_gefuellt) || (num(f.anzahl_flaschen) * num(f.flaschengroesse_ml) / 1000)
        if (l <= 0) continue
        ereignisse.set(`fu:${f.id}`, { art: 'abgang', id: `fu:${f.id}`, datum: tagVon(f.datum), erfasst: ts(f.erstellt_am), charge: f.weinausbau_id, liter: l, grund: 'fuellung', bezug: `fuellung:${f.id}` })
      }
    }

    // Tankverkauf (stornierte Verkäufe zählen nicht)
    for (const v of vk) {
      const vp = v.verkaufsposten as R | null
      if (!vp || vp.storniert) continue
      const l = num(v.menge)
      if (l <= 0) continue
      ereignisse.set(`vk:${v.id}`, { art: 'abgang', id: `vk:${v.id}`, datum: tagVon(vp.datum), erfasst: ts(vp.erstellt_am ?? v.erstellt_am), charge: v.weinausbau_id, liter: l, grund: 'verkauf' })
    }

    frontier = naechste
  }
  if (bekannt.size >= MAX_CHARGEN) warnungen.push(`Mehr als ${MAX_CHARGEN} vorgelagerte Chargen – die Herkunft ist nur teilweise aufgelöst.`)
  return { ereignisse: [...ereignisse.values()], chargen, warnungen, lesezeilen: [...lesezeilen.values()] }
}

/**
 * Zusammensetzung einer Charge zum Stichtag (ohne: heute). Heute wird mit dem gebuchten Bestand verglichen
 * (Warnung bei Abweichung, Anteile auf den gebuchten Bestand bezogen – Entscheidung Jörgen 29.09.2026).
 */
export async function ladeZusammensetzungCharge(
  supabase: any, tenantId: string, weinausbauId: string, stichtag: string | null = null,
): Promise<ZusammensetzungMitGraph> {
  const g = await ladeBewegungsgraph(supabase, tenantId, [weinausbauId])
  const c = g.chargen.get(weinausbauId)
  if (!c) return { anteile: [], warnungen: [], saldoLiter: 0, chargenIds: [] }
  const z = zusammensetzung(g.ereignisse, weinausbauId, {
    stichtag, gebuchterBestand: stichtag ? null : num(c.menge_liter), name: c.name ?? null,
  })
  return { ...z, warnungen: [...g.warnungen, ...z.warnungen], chargenIds: [...g.chargen.keys()] }
}

/** Zusammensetzung einer Füllung = was bei der Abfüllung aus ihren Chargen entnommen wurde */
export async function ladeZusammensetzungFuellung(supabase: any, tenantId: string, fuellungId: string): Promise<ZusammensetzungMitGraph> {
  const [fc, f] = await Promise.all([
    liste((supabase.from('fuellung_chargen') as any)
      .select('weinausbau_id').eq('tenant_id', tenantId).eq('fuellung_id', fuellungId).order('weinausbau_id'), 'Füllungen'),
    (supabase.from('fuellungen') as any).select('weinausbau_id').eq('tenant_id', tenantId).eq('id', fuellungId).maybeSingle(),
  ])
  const ids = [...new Set([...fc.map(r => r.weinausbau_id as string), (f.data as R | null)?.weinausbau_id as string | undefined].filter((x): x is string => !!x))]
  if (ids.length === 0) return { anteile: [], warnungen: [], saldoLiter: 0, chargenIds: [] }
  const g = await ladeBewegungsgraph(supabase, tenantId, ids)
  const z = zusammensetzungEntnahme(g.ereignisse, `fuellung:${fuellungId}`)
  const warnungen = [...g.warnungen]
  if (z.anteile.length === 0) warnungen.push('Die Füllung ist keiner Charge mit Bestand zugeordnet – Herkunft nicht ermittelbar.')
  return { ...z, warnungen, chargenIds: [...g.chargen.keys()] }
}

/**
 * Traubenzeilen (Lesezeilen), aus denen eine Charge bzw. Füllung stammt – Einstieg der Rieden-Rückverfolgung
 * (KAN-108). Charge: alle Lesezeilen der Charge und ihrer Vorgänger (über Umzüge und Verschnitte) – auch
 * bereits abgefüllte Anteile, lieber eine Lese zu viel als eine zu wenig. Füllung: nur die Lesezeilen, deren
 * Herkunft laut Mischungsrechnung in der Abfüllung steckt (Anteil > 0). null = Charge/Füllung nicht gefunden.
 */
export async function ladeHerkunftLesezeilen(
  supabase: any, tenantId: string, art: 'charge' | 'fuellung', id: string,
): Promise<{ lesezeilen: GraphLesezeile[]; anteilJeKey: Map<string, number>; warnungen: string[]; chargen: Map<string, R> } | null> {
  if (art === 'charge') {
    const g = await ladeBewegungsgraph(supabase, tenantId, [id])
    if (!g.chargen.has(id)) return null
    return { lesezeilen: g.lesezeilen, anteilJeKey: new Map(), warnungen: g.warnungen, chargen: g.chargen }
  }
  const [fc, f] = await Promise.all([
    liste((supabase.from('fuellung_chargen') as any)
      .select('weinausbau_id').eq('tenant_id', tenantId).eq('fuellung_id', id).order('weinausbau_id'), 'Füllungen'),
    (supabase.from('fuellungen') as any).select('id, weinausbau_id').eq('tenant_id', tenantId).eq('id', id).maybeSingle(),
  ])
  if (!(f.data as R | null)) return null
  const ids = [...new Set([...fc.map(r => r.weinausbau_id as string), (f.data as R).weinausbau_id as string | undefined].filter((x): x is string => !!x))]
  if (ids.length === 0) return { lesezeilen: [], anteilJeKey: new Map(), chargen: new Map(), warnungen: ['Die Füllung ist keiner Charge zugeordnet – Rückverfolgung nur bis zur Abfüllung.'] }
  const g = await ladeBewegungsgraph(supabase, tenantId, ids)
  const z = zusammensetzungEntnahme(g.ereignisse, `fuellung:${id}`)
  const anteilJeKey = new Map(z.anteile.filter(a => a.liter > 0 || a.anteil_pct > 0).map(a => [a.key, a.anteil_pct]))
  // ohne auswertbare Entnahme (z. B. Füllung ohne Liter): alle Lesezeilen der Chargen
  const lesezeilen = anteilJeKey.size > 0 ? g.lesezeilen.filter(l => anteilJeKey.has(l.key)) : g.lesezeilen
  return { lesezeilen, anteilJeKey, warnungen: [...g.warnungen, ...z.warnungen], chargen: g.chargen }
}

/** Kompatibel zu früheren Aufrufen: nur die Anteile einer Charge (heute) */
export async function resolveBlendKomposition(supabase: any, weinausbauId: string, tenantId: string | null): Promise<KompositionUrsprung[]> {
  if (!tenantId) return []
  return (await ladeZusammensetzungCharge(supabase, tenantId, weinausbauId)).anteile
}

/** Kompatibel zu früheren Aufrufen: nur die Anteile einer Füllung */
export async function resolveBlendKompositionFuellung(supabase: any, fuellungId: string, tenantId: string | null): Promise<KompositionUrsprung[]> {
  if (!tenantId) return []
  return (await ladeZusammensetzungFuellung(supabase, tenantId, fuellungId)).anteile
}
