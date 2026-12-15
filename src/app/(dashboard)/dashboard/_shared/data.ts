// ── Datenzugriff der Dashboard-Sichten (Server-only) ─────────────────────────
// Bündelt die Abfragen, die mehrere Sichten teilen (Übersicht greift auf
// Keller-, Verkaufs-, Weingarten- und Fristen-Kennzahlen zu). Alle Abfragen
// sind explizit auf den aktiven Betrieb gefiltert (tf) – zusätzlich zu RLS,
// siehe Kommentar in lib/auth/roles.ts (Mehrfach-Mitgliedschaft).

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { alle, inBloecken } from '@/lib/supabase/alle'
import { wienJetzt, lokalerTag, tageSeit, tageZwischen } from '@/lib/datum/wien'
import { getCurrentMembership, type UserRole } from '@/lib/auth/roles'
import { lesbareBereiche, type Lesebereich } from '@/lib/auth/lesebereiche'
import type { Charge, Frist, FristStatus } from './types'
import { periodeVorBeginn } from '@/lib/ea/betriebsbeginn'
import { afaBuchungsStatus } from '@/lib/ea/anlagen'
import { ladeMandantMitglieder } from '@/lib/aufgaben/mitglieder'
import { neuesteAmaVersion } from '@/lib/behoerden/amaMeldung'
import { BEHANDLUNG_RIEDEN_SELECT, riedText } from '@/lib/behandlungen/rieden'
import { qualitaetAnzeigeOderNull } from '@/lib/wein/qualitaet'
import { fristAus, psmErfassungFrist, PSM_FRIST_STANDARD_H, type PsmErfassungZeile } from '@/lib/behandlungen/erfassungsfrist'
import { geladen } from '@/lib/supabase/geladen'
import { ladeExportRegistrierungen } from '@/lib/export/registrierungenLaden'
import { registrierungFristen } from '@/lib/export/registrierungen'
import { ladeOffenePostenListe, ladeRechnungenOhneBmdExport, offenePostenSumme, type OffenerPosten } from '@/lib/verkauf/umsatz'

// Sweep 87 (KAN-279): jede Abfrage über geladen() – ein Lesefehler zeigt die Fehlergrenze des Dashboards statt falscher
// Kennzahlen (Bestand, Kapazität, Fläche) oder fehlender Fristen (UVA, AfA, Erntemeldung). Ausnahme: offene Posten melden
// den Fehler selbst in der Karte (KAN-158).

const fmtEurKurz = (n: number) => `€ ${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export { STATUS_LABEL } from './types'
export type { Charge, Frist, FristStatus } from './types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type R = Record<string, any>

export type Ctx = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any
  tenantId: string | null
  tenantName: string | null
  userId: string | null
  role: UserRole
  /** lesbareBereiche(membership) (KAN-456): Widgets und Schnellzugriffe nur für diese Bereiche */
  lesbar: Lesebereich[]
  heute: Date
  heuteStr: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  q: (table: string) => any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tf: (query: any) => any
}

/** 'JJJJ-MM-TT' aus den lokalen Feldern (KAN-158: nicht über toISOString – lokal gebildete Daten wie
 *  new Date(j, m, 15) wurden auf einem Rechner in Wien sonst zum 14.) */
export function toDateStr(d: Date) {
  return lokalerTag(d)
}
export function startOfWeek(d: Date) {
  const day = d.getDay()
  const diff = (day === 0 ? -6 : 1) - day
  const s = new Date(d); s.setDate(d.getDate() + diff); s.setHours(0, 0, 0, 0)
  return s
}

export async function getCtx(): Promise<Ctx> {
  const supabase = await createSupabaseServerClient()
  const membership = await getCurrentMembership()
  const tenantId = membership?.tenantId ?? null
  const { data: { user } } = await supabase.auth.getUser()
  let tenantName: string | null = null
  if (tenantId) {
    const t = geladen(await (supabase.from('tenants') as any).select('name').eq('id', tenantId).maybeSingle(), 'Betrieb')
    tenantName = (t as R | null)?.name ?? null
  }
  // KAN-158: Wiener Wandzeit – Tages-, Monats- und Jahreswechsel sowie die Begrüßung nach Wiener Uhr (Vercel läuft in UTC)
  const heute = wienJetzt()
  const q = (table: string) => (supabase.from(table) as any)
  const tf = (query: any) => tenantId ? query.eq('tenant_id', tenantId) : query // eslint-disable-line @typescript-eslint/no-explicit-any
  return { supabase, tenantId, tenantName, userId: user?.id ?? null, role: membership?.role ?? null, lesbar: lesbareBereiche(membership), heute, heuteStr: toDateStr(heute), q, tf }
}

// ── Verkauf ──────────────────────────────────────────────────────────────────

/**
 * Offene Posten für Dashboard, Finanzübersicht und Morgenbericht – über ladeOffenePostenListe (lib/verkauf/umsatz):
 * nur Rechnungen, offener Betrag nach Teilzahlungen, überfällig ab der Fälligkeit nach Kundenziel (KAN-346/374;
 * vorher Lieferscheine, Brutto ohne Zahlungen und „überfällig“ ab 30 Tagen nach dem Belegdatum).
 */
export async function ladeOffenePosten(ctx: Ctx) {
  const { data, error } = ctx.tenantId
    ? await ladeOffenePostenListe(ctx.supabase, ctx.tenantId, ctx.heuteStr)
    : { data: [] as OffenerPosten[], error: null }
  const liste = data.filter(p => !p.bezahlt)
  const summe = offenePostenSumme(liste)
  return {
    liste,
    summe: summe.summe,
    anzahl: summe.anzahl,
    ueberfaellig: summe.ueberfaellig,
    ueberfaelligSumme: summe.ueberfaelligSumme,
    /** Ø Rechnungsalter (Tage seit Rechnungsdatum) – nicht der Verzug */
    avgAlterTage: summe.avgAlterTage,
    /** KAN-158: Datenbankfehler – Summen sind dann unvollständig */
    fehler: error ? String((error as R).message ?? error) : null,
  }
}

// ── Kellerbuch ───────────────────────────────────────────────────────────────

/** Regel "Messung fällig": Charge in Gärung ohne Analyse seit X Tagen – Fallback,
 *  je Betrieb einstellbar in "Mein Betrieb" (tenant_einstellungen.gaerung_messintervall_tage, Migration 179) */
export const GAERUNG_MESSINTERVALL_TAGE = 3

export async function ladeKeller(ctx: Ctx, messintervallTage: number = GAERUNG_MESSINTERVALL_TAGE) {
  const [behaelterRes, chargenRes, fuellstandRes] = await Promise.all([
    // Sweep 93 (KAN-288): vollständig über alle() – PostgREST kappt sonst still bei 1.000 Zeilen (Kapazität, Bestand)
    alle<R>(ctx.tf(ctx.q('behaelter').select('id, name, typ, volumen_liter, aktiv')).order('id')),
    alle<R>(ctx.tf(ctx.q('weinausbau')
      .select('id, name, jahrgang, rebsorte, weinart, menge_liter, status, aktiv, behaelter_id, ist_eroeffnungsbestand, qualitaetsstufe, zusatzbezeichnung, erzeugnis, notizen')
      .neq('status', 'abgeschlossen'))
      .order('jahrgang', { ascending: false }).order('name').order('id')),
    ctx.tf(ctx.q('v_behaelter_fuellstand').select('behaelter_id, liter_aktuell')),
  ])
  const behaelterRaw = geladen(behaelterRes, 'Gebinde')
  const chargenRaw = geladen(chargenRes, 'Chargen')
  const fuellstandRaw = geladen(fuellstandRes, 'Füllstände')
  const behaelter = ((behaelterRaw ?? []) as R[])
  const behaelterMap = new Map(behaelter.map(b => [b.id, b]))
  const fuellstand = new Map<string, number>()
  for (const f of (fuellstandRaw ?? []) as R[]) fuellstand.set(f.behaelter_id, parseFloat(f.liter_aktuell) || 0)

  const chargenBasis = ((chargenRaw ?? []) as R[]).filter(c => !c.ist_eroeffnungsbestand && c.aktiv !== false)
  const ids = chargenBasis.map(c => c.id)

  // inBloecken (05.10.2026): Gebeshuber hat 172 Behälter – ab ≈ 350 IDs scheitert die URL. Gebraucht wird nur der
  // jeweils neueste Eintrag je Charge bzw. Behälter; alle Zeilen eines Schlüssels liegen im selben Block.
  const [analysenRes, massnahmenRes] = await Promise.all([
    inBloecken(ids, b => ctx.tf(ctx.q('weinanalysen').select('weinausbau_id, analyse_datum, alkohol_vol, restzucker_gl, freie_so2_mgl, gesamtsaeure_gl, kmw, oechsle, mostgewicht_einheit').in('weinausbau_id', b).is('storniert_am', null).order('analyse_datum', { ascending: false }).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(500))),
    // KAN-475: je Charge (nicht je Gebinde – dort stand sonst die Maßnahme einer früheren Charge)
    inBloecken(ids, b => ctx.tf(ctx.q('keller_behandlungen').select('weinausbau_id, datum, typ_name_snapshot, menge, einheit').in('weinausbau_id', b).is('storniert_am', null).order('datum', { ascending: false }).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(500))),
  ])
  const analysenRaw = geladen(analysenRes, 'Analysen')
  const massnahmenRaw = geladen(massnahmenRes, 'Kellerbehandlungen')
  const letzteAnalyse = new Map<string, R>()
  for (const a of (analysenRaw ?? []) as R[]) if (!letzteAnalyse.has(a.weinausbau_id)) letzteAnalyse.set(a.weinausbau_id, a)
  const letzteMassnahme = new Map<string, R>()
  for (const m of (massnahmenRaw ?? []) as R[]) if (!letzteMassnahme.has(m.weinausbau_id)) letzteMassnahme.set(m.weinausbau_id, m)

  const chargen: Charge[] = chargenBasis.map(c => {
    const a = letzteAnalyse.get(c.id) ?? null
    const m = letzteMassnahme.get(c.id) ?? null
    const tage = a ? tageSeit(a.analyse_datum, ctx.heute) : null   // Sweep 101: Kalendertage statt Millisekunden
    return {
      id: c.id, name: c.name, jahrgang: c.jahrgang ?? null, rebsorte: c.rebsorte ?? null, weinart: c.weinart ?? null,
      status: c.status, menge_liter: Number(c.menge_liter) || 0,
      behaelter: c.behaelter_id ? (behaelterMap.get(c.behaelter_id)?.name ?? null) : null, behaelter_id: c.behaelter_id ?? null,
      qualitaetsstufe: qualitaetAnzeigeOderNull(c), notizen: c.notizen ?? null,   // KAN-186: Anzeige samt Zusatz/Erzeugnis
      letzteAnalyse: a ? { datum: a.analyse_datum, alkohol_vol: a.alkohol_vol, restzucker_gl: a.restzucker_gl, freie_so2_mgl: a.freie_so2_mgl, gesamtsaeure_gl: a.gesamtsaeure_gl, kmw: a.kmw ?? null, oechsle: a.oechsle ?? null, mostgewicht_einheit: a.mostgewicht_einheit ?? null } : null,
      letzteMassnahme: m ? { datum: m.datum, typ: m.typ_name_snapshot ?? null, menge: m.menge, einheit: m.einheit } : null,
      messungFaellig: c.status === 'gaerung' && (tage === null || tage >= messintervallTage),
      tageSeitMessung: tage,
    }
  })

  const aktiveBehaelter = behaelter.filter(b => b.aktiv !== false)
  const gesamtLiter = Array.from(fuellstand.values()).filter(v => v > 0).reduce((s, v) => s + v, 0)
  const jahr = ctx.heute.getFullYear()
  const jungweinLiter = chargen.filter(c => c.jahrgang === jahr).reduce((s, c) => s + c.menge_liter, 0)
  const kapazitaet = aktiveBehaelter.reduce((s, b) => s + (Number(b.volumen_liter) || 0), 0)

  return {
    chargen,
    gesamtLiter, jungweinLiter, kapazitaet,
    behaelterGesamt: aktiveBehaelter.length,
    behaelterBelegt: aktiveBehaelter.filter(b => (fuellstand.get(b.id) ?? 0) > 0).length,
    gaerungen: chargen.filter(c => c.status === 'gaerung').length,
    messungFaellig: chargen.filter(c => c.messungFaellig).length,
    fuellfertig: chargen.filter(c => c.status === 'abfuellung').length,
  }
}

// ── Flaschenlager ────────────────────────────────────────────────────────────

export async function ladeFlaschenlager(ctx: Ctx) {
  const wochenStart = toDateStr(startOfWeek(ctx.heute))
  // Sweep 93 (KAN-288): vollständig über alle() – PostgREST kappt sonst still bei 1.000 Zeilen (Flaschenbestand)
  const data = geladen(await alle<R>(ctx.tf(ctx.q('fuellungen').select('id, rebsorte, datum, anzahl_flaschen, bestand_flaschen, aktiv').eq('aktiv', true)).order('id')), 'Füllungen')
  const rows = (data ?? []) as R[]
  const bestand = rows.reduce((s, f) => s + (Number(f.bestand_flaschen) || 0), 0)
  const abgefuelltWoche = rows.filter(f => f.datum >= wochenStart).reduce((s, f) => s + (Number(f.anzahl_flaschen) || 0), 0)
  const nachRebsorte = new Map<string, number>()
  for (const f of rows) {
    const k = (f.rebsorte ?? 'Ohne Rebsorte') as string
    nachRebsorte.set(k, (nachRebsorte.get(k) ?? 0) + (Number(f.bestand_flaschen) || 0))
  }
  return {
    bestand, abgefuelltWoche,
    nachRebsorte: Array.from(nachRebsorte.entries()).map(([rebsorte, flaschen]) => ({ rebsorte, flaschen })).filter(x => x.flaschen > 0).sort((a, b) => b.flaschen - a.flaschen),
  }
}

// ── Weingarten ───────────────────────────────────────────────────────────────

export async function ladeWeingarten(ctx: Ctx) {
  const jahr = ctx.heute.getFullYear()
  const [wRes, gRes, bRes] = await Promise.all([
    ctx.tf(ctx.q('weingarten').select('id, name, ried, rebsorte, weinart, flaeche_ha, bewirtschaftung, aktiv, ama_feldnummer, codes, interne_bezeichnung, zentrum_lat, zentrum_lon').eq('aktiv', true).order('name')),
    // KAN-150 F1: nur heute bewirtschaftete Grundstücke
    // Sweep 93 (KAN-288): vollständig über alle() – PostgREST kappt sonst still bei 1.000 Zeilen (Fläche)
    alle<R>(ctx.tf(ctx.q('grundstuecke').select('id, weingarten_id, flaeche_ha, ama_feldnummer').eq('aktiv', true)).order('id')),
    // KAN-121 (01.10.2026): Ried auch über die Grundstücke der Maßnahme (App-Maßnahmen haben kein weingarten_id)
    // Sweep 93 (KAN-288): Maßnahmen der Saison werden gezählt – vorher .limit(500), über 500 stand still 500
    alle<R>(ctx.tf(ctx.q('behandlungen').select(`id, datum, ernte_fruehesteins, ${BEHANDLUNG_RIEDEN_SELECT}`).is('storniert_am', null).gte('datum', `${jahr}-01-01`)).order('datum', { ascending: false }).order('id')),
  ])
  const rieden = ((geladen(wRes, 'Rieden') ?? []) as R[])
  const grundstuecke = ((geladen(gRes, 'Grundstücke') ?? []) as R[])
  const behandlungen = ((geladen(bRes, 'Maßnahmen') ?? []) as R[])
  const gstProRied = new Map<string, R[]>()
  for (const g of grundstuecke) {
    const arr = gstProRied.get(g.weingarten_id) ?? []; arr.push(g); gstProRied.set(g.weingarten_id, arr)
  }
  // Fläche je Ried wie auf der Rieden-Seite (weingarten/page.tsx): Summe der
  // Grundstücke, falls welche erfasst sind, sonst die Fläche am Weingarten selbst.
  // (Bugfix 27.8.2026: Übersicht zeigte 0,00 ha, weil nur weingarten.flaeche_ha gelesen wurde.)
  const riedenListe = rieden.map(w => {
    const gst = gstProRied.get(w.id) ?? []
    const gstHa = gst.reduce((s, g) => s + (Number(g.flaeche_ha) || 0), 0)
    const fs = Array.from(new Set([w.ama_feldnummer, ...gst.map(g => g.ama_feldnummer)].filter(Boolean))) as string[]
    return {
      id: w.id as string, name: w.name as string, ried: (w.ried ?? null) as string | null, rebsorte: (w.rebsorte ?? null) as string | null,
      flaeche_ha: gst.length > 0 ? gstHa : (Number(w.flaeche_ha) || 0), gstCount: gst.length, amaFs: fs,
      lat: w.zentrum_lat != null ? Number(w.zentrum_lat) : null, lon: w.zentrum_lon != null ? Number(w.zentrum_lon) : null,
      codes: (Array.isArray(w.codes) ? w.codes : (w.codes ? String(w.codes).split(/[,;\s]+/).filter(Boolean) : [])) as string[],
    }
  })
  const wartefristen = behandlungen
    .filter(b => b.ernte_fruehesteins && b.ernte_fruehesteins >= ctx.heuteStr)
    .map(b => ({ id: b.id as string, datum: b.datum as string, freiAb: b.ernte_fruehesteins as string, ried: riedText(b) }))
    .sort((a, b) => a.freiAb.localeCompare(b.freiAb))
  return {
    rieden: riedenListe,
    grundstueckeCount: grundstuecke.length,
    flaecheHa: riedenListe.reduce((s, r) => s + r.flaeche_ha, 0),
    behandlungenSaison: behandlungen.length,
    wartefristen,
  }
}

// ── Fristen (betriebseigene + aus Fachtabellen abgeleitete) ──────────────────

/** Vorwarnung "fällig" X Tage vor Termin – Fallback, je Betrieb einstellbar (tenant_einstellungen.fristen_vorwarnung_tage) */
export const FAELLIG_TAGE = 30

function statusAus(faelligAm: string | null, erledigt: boolean, heuteStr: string, vorwarnungTage: number = FAELLIG_TAGE): FristStatus {
  if (erledigt) return 'erledigt'
  if (!faelligAm) return 'offen'
  if (faelligAm < heuteStr) return 'ueberfaellig'
  const tage = tageZwischen(heuteStr, faelligAm)
  return tage <= vorwarnungTage ? 'faellig' : 'offen'
}

/** UVA-Perioden: Fälligkeit 15. des zweitfolgenden Monats nach Periodenende */
function uvaPerioden(zeitraum: 'monatlich' | 'quartalsweise', heute: Date) {
  const out: { jahr: number; zeitraum: string; label: string; faelligAm: string }[] = []
  const y = heute.getFullYear(), m = heute.getMonth() // 0-basiert
  if (zeitraum === 'monatlich') {
    for (let i = 12; i >= 1; i--) {
      const d = new Date(y, m - i, 1)
      const due = new Date(d.getFullYear(), d.getMonth() + 2, 15)
      out.push({ jahr: d.getFullYear(), zeitraum: String(d.getMonth() + 1).padStart(2, '0'), label: d.toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna', month: 'long', year: 'numeric' }), faelligAm: toDateStr(due) })
    }
  } else {
    for (let i = 4; i >= 1; i--) {
      const qStart = new Date(y, Math.floor(m / 3) * 3 - i * 3, 1)
      const qi = Math.floor(qStart.getMonth() / 3) + 1
      const due = new Date(qStart.getFullYear(), qStart.getMonth() + 3 + 1, 15)
      out.push({ jahr: qStart.getFullYear(), zeitraum: `Q${qi}`, label: `Q${qi} ${qStart.getFullYear()}`, faelligAm: toDateStr(due) })
    }
  }
  return out
}

/** Erster/letzter Tag einer UVA-Periode ('01'..'12' oder 'Q1'..'Q4') */
function periodeGrenzen(jahr: number, zeitraum: string): [string, string] {
  if (zeitraum.startsWith('Q')) {
    const q = Number(zeitraum.slice(1))
    return [toDateStr(new Date(jahr, (q - 1) * 3, 1)), toDateStr(new Date(jahr, q * 3, 0))]
  }
  const m = Number(zeitraum)
  return [toDateStr(new Date(jahr, m - 1, 1)), toDateStr(new Date(jahr, m, 0))]
}

export async function ladeFristen(ctx: Ctx, opts: { modulEa: boolean; uvaZeitraum: 'monatlich' | 'quartalsweise'; vorwarnungTage?: number; betriebsbeginn?: string | null; doppik?: boolean; psmFristH?: number }) {
  const jahr = ctx.heute.getFullYear()
  const vt = opts.vorwarnungTage ?? FAELLIG_TAGE
  const doppik = !!opts.modulEa && !!opts.doppik
  const seit = toDateStr(new Date(ctx.heute.getFullYear() - 1, ctx.heute.getMonth(), 1))
  const [eigeneRes, uvaRes, jgRes, dacRes, wfRes, offenVpRes, offenEaRes] = await Promise.all([
    ctx.tf(ctx.q('fristen').select('id, bezeichnung, beschreibung, kategorie, faellig_am, wiederholung, href, status, erledigt_am').order('faellig_am').order('erstellt_am').order('id')),
    opts.modulEa && !doppik ? ctx.tf(ctx.q('ea_uva').select('jahr, zeitraum, gesperrt, gesperrt_am')) : Promise.resolve({ data: [], error: null }),
    ctx.tf(ctx.q('weinjahrgaenge').select('id, jahrgang, ama_gemeldet, ama_meldedatum, ama_erntemeldungen(status, eingereicht_am, version)').eq('jahrgang', jahr).limit(1)),
    ctx.tf(ctx.q('dac_antrag').select('id, bezeichnung, status, eingereicht_am').eq('aktiv', true).is('storniert_am', null).in('status', ['entwurf', 'eingereicht', 'in_pruefung']).order('created_at', { ascending: false }).limit(20)),
    ctx.tf(ctx.q('behandlungen').select('id, ernte_fruehesteins').is('storniert_am', null).gte('ernte_fruehesteins', ctx.heuteStr).order('ernte_fruehesteins').order('created_at').order('id').limit(50)),
    // Doppik (Migration 197): noch nicht an BMD übergebene Belege der letzten 12 Monate
    // Sweep 93 (KAN-288): nicht übergebene Belege werden je Periode gezählt – vollständig statt .limit(1000)
    // KAN-375: Rechnungen ohne BMD-Übergabe nach Rechnungsdatum – dieselbe Zählung wie die Finanzübersicht
    // (rechnungenOhneBmdExport); vorher Lieferscheine ohne bmd_export_id, auch nicht berechnete
    doppik && ctx.tenantId ? ladeRechnungenOhneBmdExport(ctx.supabase, ctx.tenantId, seit, ctx.heuteStr) : Promise.resolve({ data: [], error: null }),
    // storno-sichtbar: BMD-Übergabe überträgt Stornos und Gegenbuchungen bewusst mit (KAN-149)
    doppik ? alle<R>(ctx.tf(ctx.q('ea_transaktionen').select('id, datum').eq('typ', 'ausgabe').is('bmd_export_id', null).gte('datum', seit)).order('id')) : Promise.resolve({ data: [], error: null }),
  ])
  const eigeneRaw = geladen(eigeneRes, 'Fristen')
  const uvaRaw = geladen(uvaRes, 'UVA-Perioden')
  const jgRaw = geladen(jgRes, 'Jahrgang')
  const dacRaw = geladen(dacRes, 'Prüfnummernanträge')
  const wfRaw = geladen(wfRes, 'Wartefristen')
  const offenVpRaw = geladen(offenVpRes, 'Rechnungen ohne BMD-Übergabe')
  const offenEaRaw = geladen(offenEaRes, 'Ausgaben ohne BMD-Übergabe')

  const fristen: Frist[] = []

  // Betriebseigene Fristen (Tabelle) – jährliche Wiederholung: erledigte des
  // Vorjahres werden nicht angezeigt, offene bleiben stehen bis erledigt.
  for (const f of (eigeneRaw ?? []) as R[]) {
    const st = statusAus(f.faellig_am, f.status === 'erledigt', ctx.heuteStr, vt)
    fristen.push({
      key: `f:${f.id}`, id: f.id, bezeichnung: f.bezeichnung, hinweis: f.beschreibung ?? '', kategorie: f.kategorie,
      faelligAm: f.faellig_am, status: st,
      statusText: st === 'erledigt' ? `erledigt ${f.erledigt_am ? new Date(f.erledigt_am).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : ''}`.trim() : `bis ${new Date(f.faellig_am).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
      href: f.href ?? undefined, quelle: 'betrieb',
    })
  }

  // Doppik beim Steuerberater (Migration 197): statt "UVA fällig" zählt hier,
  // ob alle Belege der Periode an BMD übergeben sind - die UVA meldet die
  // Kanzlei. Fälligkeit: 10. des Folgemonats nach Periodenende (damit die
  // Kanzlei die Buchungen vor dem UVA-Termin am 15. des zweitfolgenden Monats hat).
  if (doppik) {
    const offen = [...((offenVpRaw ?? []) as R[]), ...((offenEaRaw ?? []) as R[])].map(r => String(r.datum ?? '').slice(0, 10)).filter(Boolean)
    const perioden = uvaPerioden(opts.uvaZeitraum, ctx.heute)
    for (const p of perioden) {
      if (periodeVorBeginn(p.jahr, p.zeitraum, opts.betriebsbeginn)) continue
      const [von, bis] = periodeGrenzen(p.jahr, p.zeitraum)
      if (bis >= ctx.heuteStr) continue // Periode läuft noch
      const anzahl = offen.filter(d => d >= von && d <= bis).length
      const faelligAm = toDateStr(new Date(new Date(bis).getFullYear(), new Date(bis).getMonth() + 1, 10))
      const st = statusAus(faelligAm, anzahl === 0, ctx.heuteStr, vt)
      if (anzahl === 0 && st === 'erledigt' && p !== perioden[perioden.length - 1]) continue
      fristen.push({
        key: `bmd:${p.jahr}:${p.zeitraum}`, bezeichnung: `BMD-Übergabe ${p.label}`, kategorie: 'steuer',
        hinweis: 'Belege an den Steuerberater (BMD NTCS) übergeben', faelligAm, status: st,
        statusText: anzahl === 0 ? 'alle Belege übergeben' : `${anzahl} ${anzahl === 1 ? 'Beleg' : 'Belege'} noch nicht übergeben · bis ${new Date(faelligAm).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
        href: '/controlling/bmd', quelle: 'system',
      })
    }
  }

  // AfA des Vorjahres buchen (Migration 200, nur E&A in software:112): sobald
  // das Jahr vorbei ist und das Anlagenverzeichnis AfA für das Vorjahr vorsieht,
  // die noch nicht (vollständig) gebucht ist. Fällig mit dem Jahresabschluss
  // (Stichtag 30.4. – vor der Steuererklärung), bis dahin als offener Punkt.
  if (opts.modulEa && !doppik) {
    const vj = jahr - 1
    const [anlRes, afaRes] = await Promise.all([
      ctx.tf(ctx.q('ea_anlagen').select('id, name, gruppe, konto_nr, anschaffung_am, ak_netto, nutzungsdauer_jahre, methode, degressiv_satz, restwert, abgang_am, veraeusserungserloes').lte('anschaffung_am', `${vj}-12-31`)),
      // Sweep 93 (KAN-288): AfA-Buchungen vollständig
      alle<R>(ctx.tf(ctx.q('ea_transaktionen').select('id, anlage_id, betrag_netto, datum, is_locked').not('anlage_id', 'is', null).is('storniert_am', null).is('storno_von_id', null).gte('datum', `${vj}-01-01`).lte('datum', `${vj}-12-31`)).order('id')),
    ])
    const anlRaw = geladen(anlRes, 'Anlagen')
    const afaRaw = geladen(afaRes, 'AfA-Buchungen')
    const anl = ((anlRaw ?? []) as R[]).map(a => ({
      id: a.id, name: a.name, gruppe: a.gruppe ?? null, konto_nr: a.konto_nr == null ? null : Number(a.konto_nr),
      anschaffung_am: String(a.anschaffung_am).slice(0, 10), ak_netto: Number(a.ak_netto), nutzungsdauer_jahre: Number(a.nutzungsdauer_jahre),
      methode: a.methode, degressiv_satz: a.degressiv_satz == null ? null : Number(a.degressiv_satz), restwert: Number(a.restwert ?? 0),
      abgang_am: a.abgang_am ? String(a.abgang_am).slice(0, 10) : null, veraeusserungserloes: a.veraeusserungserloes == null ? null : Number(a.veraeusserungserloes),
    }))
    if (anl.length > 0) {
      const st = afaBuchungsStatus(anl, vj, ((afaRaw ?? []) as R[]).map(b => ({ id: b.id, anlage_id: b.anlage_id, betrag_netto: Number(b.betrag_netto), datum: String(b.datum).slice(0, 10), is_locked: !!b.is_locked })))
      if (st.zeilen.length > 0) {
        const faelligAm = `${jahr}-04-30`
        const status = statusAus(faelligAm, st.komplett, ctx.heuteStr, vt)
        fristen.push({
          key: `afa:${vj}`, bezeichnung: `AfA ${vj} buchen`, kategorie: 'steuer',
          hinweis: `Abschreibung lt. Anlagenverzeichnis ${fmtEurKurz(st.soll)} als Betriebsausgabe per 31.12.${vj}`, faelligAm, status,
          statusText: st.komplett ? `gebucht · ${fmtEurKurz(st.ist)}` : `${st.offen} ${st.offen === 1 ? 'Position' : 'Positionen'} offen · bis ${new Date(faelligAm).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
          href: `/buchhaltung/anlagen?jahr=${vj}`, quelle: 'system',
        })
      }
    }
  }

  // UVA (nur mit E&A-Modul in software:112): Perioden der letzten 12 Monate,
  // nicht übermittelte als fällig/überfällig, die zuletzt übermittelte als erledigt.
  if (opts.modulEa && !doppik) {
    const uva = (uvaRaw ?? []) as R[]
    const perioden = uvaPerioden(opts.uvaZeitraum, ctx.heute)
    let letzteErledigt: Frist | null = null
    for (const p of perioden) {
      // Betriebsbeginn (Migration 180): Perioden davor existieren fachlich nicht
      if (periodeVorBeginn(p.jahr, p.zeitraum, opts.betriebsbeginn)) continue
      const row = uva.find(u => Number(u.jahr) === p.jahr && u.zeitraum === p.zeitraum)
      const erledigt = !!row?.gesperrt
      const st = statusAus(p.faelligAm, erledigt, ctx.heuteStr, vt)
      const eintrag: Frist = {
        key: `uva:${p.jahr}:${p.zeitraum}`, bezeichnung: `UVA ${p.label}`, kategorie: 'steuer',
        hinweis: 'Aus E/A-Rechnung · Kennzahlen für FinanzOnline (Druck & CSV)', faelligAm: p.faelligAm, status: st,
        statusText: erledigt ? `übermittelt ${row?.gesperrt_am ? new Date(row.gesperrt_am).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : ''}`.trim() : `bis ${new Date(p.faelligAm).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
        href: '/buchhaltung/uva', quelle: 'system',
      }
      if (erledigt) letzteErledigt = eintrag
      else if (st !== 'offen' || p.faelligAm <= toDateStr(new Date(ctx.heute.getTime() + 60 * 86400000))) fristen.push(eintrag)
    }
    if (letzteErledigt) fristen.push(letzteErledigt)
  }

  // Erntemeldung des laufenden Jahrgangs: Stichtag 30.11., Abgabe bis 15.12. (KAN-37 Punkt 6, 02.10.2026 –
  // vorher nur die Abgabe; bis zum Stichtag müssen Lese und Pressungen vollständig erfasst sein)
  {
    const jg = ((jgRaw ?? []) as R[])[0]
    // KAN-148 C2: mehrere Versionen (Korrekturmeldungen) – Status der neuesten; gemeldet, sobald eine eingereicht ist
    const amVersionen = (Array.isArray(jg?.ama_erntemeldungen) ? jg.ama_erntemeldungen : jg?.ama_erntemeldungen ? [jg.ama_erntemeldungen] : []) as R[]
    const am = neuesteAmaVersion(amVersionen)
    const eingereicht = !!jg?.ama_gemeldet || amVersionen.some(v => ['eingereicht', 'bestaetigt'].includes(v.status))
    const faelligAm = `${jahr}-12-15`
    const stichtag = `${jahr}-11-30`
    const st = statusAus(faelligAm, eingereicht, ctx.heuteStr, vt)
    // Stichtag als eigene Frist: erledigt, sobald gemeldet oder der Stichtag vorbei ist (danach zählt die Abgabe)
    fristen.push({
      key: `ernte-stichtag:${jahr}`, bezeichnung: `Erntemeldung ${jahr} – Stichtag`, kategorie: 'weinrecht',
      hinweis: 'Lese, Pressungen und Traubenverkäufe bis zum Stichtag vollständig erfassen – daraus entsteht die Erntemeldung',
      faelligAm: stichtag, status: statusAus(stichtag, eingereicht || stichtag < ctx.heuteStr, ctx.heuteStr, vt),
      statusText: `Stichtag ${new Date(stichtag).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
      href: jg ? `/erntemeldung/${jg.id}` : '/erntemeldung', quelle: 'system',
    })
    fristen.push({
      key: `ernte:${jahr}`, bezeichnung: `Erntemeldung ${jahr}`, kategorie: 'weinrecht',
      hinweis: jg ? (eingereicht ? 'Über eAMA gemeldet' : `Stichtag 30.11. · Abgabe bis 15.12. · Entwurf entsteht aus den Pressungen · Status ${am?.status ?? 'entwurf'}`) : `Jahrgang ${jahr} noch nicht angelegt`,
      faelligAm, status: st,
      statusText: eingereicht ? `gemeldet ${jg?.ama_meldedatum ? new Date(jg.ama_meldedatum).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : ''}`.trim() : `bis ${new Date(faelligAm).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}`,
      href: jg ? `/erntemeldung/${jg.id}` : '/erntemeldung', quelle: 'system',
    })
  }

  // Prüfnummernanträge (vor Vermarktung)
  for (const d of (dacRaw ?? []) as R[]) {
    const eingereicht = d.status !== 'entwurf'
    fristen.push({
      key: `dac:${d.id}`, bezeichnung: `Prüfnummernantrag ${d.bezeichnung}`, kategorie: 'weinrecht',
      hinweis: eingereicht ? 'Eingereicht · Bescheid ausständig' : 'Vor Vermarktung einreichen · Antrag aus Charge befüllt',
      faelligAm: null, status: eingereicht ? 'laufend' : 'offen',
      statusText: eingereicht ? `eingereicht ${d.eingereicht_am ? new Date(d.eingereicht_am).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : ''}`.trim() : 'Entwurf',
      href: `/dac/${d.id}`, quelle: 'system',
    })
  }

  // Wartefristen Pflanzenschutz (laufend)
  {
    const wf = (wfRaw ?? []) as R[]
    fristen.push({
      key: 'wartefristen', bezeichnung: 'Wartefristen Pflanzenschutz', kategorie: 'weinrecht',
      hinweis: 'Frühester Lesetermin je Behandlung (Wartezeit des Mittels)',
      faelligAm: wf[0]?.ernte_fruehesteins ?? null, status: 'laufend',
      statusText: wf.length ? `${wf.length} aktiv · frei ab ${new Date(wf[0].ernte_fruehesteins).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}` : 'keine aktiven Wartefristen',
      href: '/behandlungen', quelle: 'system',
    })
  }

  // KAN-87: Erfassungsfrist der Pflanzenschutz- und Düngeaufzeichnung – Ampel der Saison und Zahl der Nacherfassungen
  {
    // Betriebsfilter (tf) erst nach dem select – vorher hat der Abfrage-Builder kein .eq (Hotfix 05.10.2026)
    const psmRaw = geladen(await alle<R>(ctx.tf(ctx.q('behandlungen')
      .select('id, datum, datum_bis, created_at').or('psm_id.not.is.null,art.eq.duengung').is('storniert_am', null))
      .gte('datum', `${jahr}-01-01`).lte('datum', `${jahr}-12-31`).order('id')), 'Pflanzenschutz-Aufzeichnungen')
    fristen.push({ ...psmErfassungFrist((psmRaw ?? []) as unknown as PsmErfassungZeile[], opts.psmFristH, jahr), href: '/behandlungen', quelle: 'system' })
  }

  const rang: Record<FristStatus, number> = { ueberfaellig: 0, faellig: 1, offen: 2, laufend: 3, erledigt: 4 }
  // KAN-437 Teil 2: Export-Registrierungen (FDA, GACC, MFDS …), die abgelaufen sind oder binnen 90 Tagen ablaufen
  if (ctx.tenantId) {
    for (const f of registrierungFristen(await ladeExportRegistrierungen(ctx.supabase, ctx.tenantId), ctx.heuteStr)) {
      fristen.push({ key: f.key, bezeichnung: f.bezeichnung, hinweis: f.hinweis, kategorie: 'betrieb', faelligAm: f.faelligAm,
        status: f.status, statusText: f.statusText, href: '/weinexport/registrierungen', quelle: 'system' })
    }
  }

  fristen.sort((a, b) => rang[a.status] - rang[b.status] || (a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999'))
  return fristen
}

// ── Termine / Aktivitäten ────────────────────────────────────────────────────

export async function ladeNaechsteTermine(ctx: Ctx, limit = 5) {
  const data = geladen(await ctx.tf(ctx.q('aktivitaeten')
    .select('id, art, betreff, datum, erledigt, kontakt:kontakte!kontakt_id(vorname, nachname), firma:firmen(name)')
    .eq('erledigt', false).gte('datum', ctx.heuteStr)
    .not('art', 'in', '(verkauf,notiz,email)')
    .order('datum', { ascending: true }).order('uhrzeit_von', { ascending: true, nullsFirst: true }).order('erstellt_am').order('id').limit(limit)), 'Termine')
  return ((data ?? []) as R[]).map(a => ({
    id: a.id as string, betreff: (a.betreff || a.art) as string, datum: a.datum as string,
    wer: a.kontakt ? [a.kontakt.vorname, a.kontakt.nachname].filter(Boolean).join(' ') : (a.firma?.name ?? '') as string,
  }))
}

// ── Aufgaben & Termine: „Meine“ (mir zugewiesen oder für alle) vs. „Betrieb“ ─
// Migration 224 (Aufgabenzuordnung, 22.9.2026). Offene Aktivitäten (Aufgabe,
// Besuch, Telefonat …) ab überfällig bis in `tage` Tagen; private Einträge
// anderer Nutzer bleiben außen vor.

export type AufgabeTermin = {
  id: string; betreff: string; datum: string; art: string; istAufgabe: boolean
  wer: string; verantwortlich: string; verantwortlichId: string | null; fuerAlle: boolean; ueberfaellig: boolean; ganztags: boolean; uhrzeit: string | null
  privat: boolean   // eigener privater Termin (fremde private sind schon ausgefiltert) → Schloss
}

export async function ladeAufgabenTermine(ctx: Ctx, tage = 30, limit = 60): Promise<{ meine: AufgabeTermin[]; betrieb: AufgabeTermin[] }> {
  if (!ctx.tenantId) return { meine: [], betrieb: [] }
  const bis = new Date(ctx.heute); bis.setDate(bis.getDate() + tage)
  const bisStr = bis.toISOString().slice(0, 10)
  const [aktRes, mitglieder] = await Promise.all([
    // alle-ausnahme: offene Aufgaben bis zum Stichtag, die ältesten (überfälligen) zuerst – Anzeige, keine Summe
    ctx.tf(ctx.q('aktivitaeten')
      .select('id, art, betreff, datum, ganztags, uhrzeit_von, verantwortlich_id, fuer_alle, ist_privat, erstellt_von, kontakt:kontakte!kontakt_id(vorname, nachname), firma:firmen(name)')
      .eq('erledigt', false).not('datum', 'is', null).lte('datum', bisStr)
      .not('art', 'in', '(verkauf,notiz,email)')
      .order('datum', { ascending: true }).order('uhrzeit_von', { ascending: true, nullsFirst: true }).order('erstellt_am').order('id').limit(limit * 3)),
    ladeMandantMitglieder(ctx.tenantId),
  ])
  const data = geladen(aktRes, 'Aufgaben und Termine')
  const namen = new Map(mitglieder.map(m => [m.id, m.name]))
  const alle = ((data ?? []) as R[])
    .filter(a => !a.ist_privat || a.erstellt_von === ctx.userId)
    // Vergangene Termine (kein Aufgabe-Typ) sind vorbei – nur Aufgaben bleiben als überfällig stehen
    .filter(a => a.art === 'aufgabe' || (a.datum as string) >= ctx.heuteStr)
    .map<AufgabeTermin>(a => ({
      id: a.id, betreff: (a.betreff || a.art) as string, datum: a.datum as string, art: a.art as string, istAufgabe: a.art === 'aufgabe',
      wer: a.kontakt ? [a.kontakt.vorname, a.kontakt.nachname].filter(Boolean).join(' ') : ((a.firma?.name ?? '') as string),
      verantwortlich: a.fuer_alle ? 'Alle' : a.verantwortlich_id ? (namen.get(a.verantwortlich_id) ?? 'Unbekannt') : 'Betrieb',
      verantwortlichId: (a.verantwortlich_id as string | null) ?? null,
      fuerAlle: !!a.fuer_alle, ueberfaellig: (a.datum as string) < ctx.heuteStr,
      ganztags: (a.ganztags as boolean) ?? true, uhrzeit: a.uhrzeit_von ? String(a.uhrzeit_von).slice(0, 5) : null,
      privat: a.ist_privat === true,
    }))
  const meine = alle.filter(a => a.fuerAlle || (!!ctx.userId && a.verantwortlichId === ctx.userId)).slice(0, limit)
  const meineIds = new Set(meine.map(m => m.id))
  const betrieb = alle.filter(a => !meineIds.has(a.id)).slice(0, limit)
  return { meine, betrieb }
}

// ── Tenant-Einstellungen, die die Sichten brauchen ───────────────────────────

export async function ladeEinstellungen(ctx: Ctx) {
  if (!ctx.tenantId) return { modulEa: false, doppik: false, uvaZeitraum: 'quartalsweise' as const, bawbKennung: false, assistentAktiv: false, m365Aktiv: false, messintervallTage: GAERUNG_MESSINTERVALL_TAGE, vorwarnungTage: FAELLIG_TAGE, betriebsbeginn: null as string | null, morgenberichtAktiv: false, wetterAktiv: false, wetterAbwaschMm: 25, wetterIntervallTage: 14, modulWeingarten: false, psmFristH: PSM_FRIST_STANDARD_H }
  const data = geladen(await ctx.q('tenant_einstellungen')
    .select('modul_ea, buchhaltungsart, ea_uva_zeitraum, bawb_kennung, assistent_aktiv, m365_modul_aktiv, gaerung_messintervall_tage, fristen_vorwarnung_tage, ea_betriebsbeginn, morgenbericht_aktiv, wetter_aktiv, wetter_abwasch_mm, wetter_intervall_tage, modul_weingarten, psm_erfassungsfrist_h')
    .eq('tenant_id', ctx.tenantId).maybeSingle(), 'Einstellungen')
  const d = (data ?? {}) as R
  return {
    modulEa: !!d.modul_ea,
    // Migration 197: doppelte Buchhaltung beim Steuerberater (BMD) statt E&A hier
    doppik: d.buchhaltungsart === 'doppik',
    uvaZeitraum: (d.ea_uva_zeitraum === 'monatlich' ? 'monatlich' : 'quartalsweise') as 'monatlich' | 'quartalsweise',
    bawbKennung: !!d.bawb_kennung,
    assistentAktiv: !!d.assistent_aktiv,
    m365Aktiv: !!d.m365_modul_aktiv,
    // Dashboard-Regeln je Betrieb (Migration 179), Fallback = Konstanten oben
    messintervallTage: Number(d.gaerung_messintervall_tage) > 0 ? Number(d.gaerung_messintervall_tage) : GAERUNG_MESSINTERVALL_TAGE,
    vorwarnungTage:    Number(d.fristen_vorwarnung_tage)    > 0 ? Number(d.fristen_vorwarnung_tage)    : FAELLIG_TAGE,
    // Betriebsbeginn E&A (Migration 180) – UVA-Perioden davor nicht als offen zeigen
    betriebsbeginn:    (d.ea_betriebsbeginn ?? null) as string | null,
    // Morgenbericht & Wetter (Migration 201)
    morgenberichtAktiv: d.morgenbericht_aktiv !== false,
    wetterAktiv: d.wetter_aktiv !== false,
    wetterAbwaschMm: Number(d.wetter_abwasch_mm) > 0 ? Number(d.wetter_abwasch_mm) : 25,
    wetterIntervallTage: Number(d.wetter_intervall_tage) > 0 ? Number(d.wetter_intervall_tage) : 14,
    modulWeingarten: d.modul_weingarten !== false,
    // KAN-87: Erfassungsfrist Pflanzenschutz (h)
    psmFristH: fristAus(d.psm_erfassungsfrist_h),
  }
}
