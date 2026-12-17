// KAN-185 (Vorgabe Jörgen 08.12.2026): Beim Pilotabschluss wird auch das CRM vollständig entfernt und neu importiert.
// Geprüft wird statisch am Skript: Einordnung der CRM-Tabellen, Reihenfolge (erst die Bewegungsdaten ALLER Betriebe,
// dann das CRM – Spaetrot verweist auf Kontakte/Firmen von Gebeshuber), Vorprüfung auf Verweise dritter Betriebe,
// Nummernkreise (Kundennummern neu) und dass der Export dieselben Tabellen sichert. Der Lauf selbst wird als
// zurückgerollter Probelauf auf Staging geprüft (siehe Ticket).
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = p => readFileSync(path.join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
const pilot = quelle('scripts/pilot-abraeumen.sql')
const exportSql = quelle('scripts/pilot-abraeumen-export.sql')

const CRM_DIREKT = ['kontakte', 'firmen', 'lieferadressen', 'datenschutz_consents', 'crm_dubletten_ignoriert', 'aktivitaeten',
  'aktivitaet_dokumente', 'pipeline_eintraege']
const CRM_KINDER = [['kontakt_firmen', 'kontakte', 'kontakt_id'], ['kontakt_praeferenzen', 'kontakte', 'kontakt_id'],
  ['pipeline_verlauf', 'pipeline_eintraege', 'pipeline_id']]
const stelle = text => {
  const i = pilot.indexOf(text)
  assert.ok(i >= 0, `fehlt im Skript: ${text}`)
  return i
}

describe('KAN-185: CRM wird beim Pilotabschluss abgeräumt', () => {
  test('alle CRM-Tabellen sind als „abräumen“ eingeordnet – genau einmal', () => {
    for (const t of CRM_DIREKT) {
      assert.ok(pilot.includes(`('${t}', 'abräumen', NULL, NULL, 'tenant_id')`), t)
      assert.equal(pilot.split(`('${t}', '`).length - 1, 1, `${t} doppelt eingeordnet`)
    }
    for (const [t, eltern, fk] of CRM_KINDER) {
      assert.ok(pilot.includes(`('${t}', 'abräumen', '${eltern}', '${fk}', 'tenant_id')`), t)
      assert.equal(pilot.split(`('${t}', '`).length - 1, 1, `${t} doppelt eingeordnet`)
    }
  })

  test('Freigabe der CRM-Gemeinschaft, Rabattgruppen und ignorierte Lead-Absender bleiben', () => {
    assert.match(pilot, /\('crm_freigaben', 'bleibt-ungelistet', NULL, NULL, 'eigentuemer_tenant_id'\)/)
    assert.match(pilot, /\('rabattgruppen', 'behalten', NULL, NULL, 'tenant_id'\)/)
    assert.match(pilot, /\('email_lead_ignoriert', 'bleibt-ungelistet', NULL, NULL, 'tenant_id'\)/)
    for (const t of ['crm_freigaben', 'rabattgruppen', 'email_lead_ignoriert']) {
      assert.ok(!pilot.includes(`DELETE FROM public.${t} `), `${t} wird gelöscht`)
    }
  })

  test('CRM erst nach den Bewegungsdaten ALLER Betriebe (eigene Schleifen nach der Hauptschleife)', () => {
    const abschnitt = stelle('-- ── 2b. CRM')
    // letzte Anweisung der Hauptschleife je Betrieb = Nummernkreise; alles davor ist Bewegung
    assert.ok(stelle('DELETE FROM public.transaktionszaehler WHERE tenant_id = v_t;') < abschnitt)
    for (const t of ['verkaufsposten', 'rechnungen', 'auftraege', 'traubenverkauf', 'zukauf_posten', 'exportauftraege', 'bestellungen',
      'ea_transaktionen', 'lohnversektungen', 'verkauf_ki_begriffe', 'psm_lager_bewegungen']) {
      assert.ok(stelle(`DELETE FROM public.${t} `) < abschnitt, `${t} muss vor dem CRM gelöscht sein`)
    }
    for (const t of [...CRM_DIREKT, ...CRM_KINDER.map(k => k[0])]) {
      assert.ok(stelle(`DELETE FROM public.${t} WHERE`) > abschnitt, `${t} gehört in Abschnitt 2b`)
    }
  })

  test('im CRM: Abhängige vor Kontakten, Kontakte vor Firmen – Kinder ohne tenant_id ausdrücklich', () => {
    const kontakte = stelle('DELETE FROM public.kontakte WHERE tenant_id = v_t;')
    const firmen = stelle('DELETE FROM public.firmen WHERE tenant_id = v_t;')
    assert.ok(kontakte < firmen)
    for (const t of ['lieferadressen', 'kontakt_firmen', 'kontakt_praeferenzen', 'datenschutz_consents', 'aktivitaet_dokumente',
      'aktivitaeten', 'pipeline_verlauf', 'pipeline_eintraege', 'crm_dubletten_ignoriert']) {
      assert.ok(stelle(`DELETE FROM public.${t} WHERE`) < kontakte, `${t} vor den Kontakten`)
    }
    assert.ok(stelle('DELETE FROM public.aktivitaet_dokumente WHERE') < stelle('DELETE FROM public.aktivitaeten WHERE'))
    assert.ok(stelle('DELETE FROM public.pipeline_verlauf WHERE') < stelle('DELETE FROM public.pipeline_eintraege WHERE'))
    // Kontakte und Firmen in einem eigenen zweiten Durchgang: zwischen Abhängigen und Kontakten beginnt eine neue Schleife
    const zwischen = pilot.slice(stelle('DELETE FROM public.pipeline_eintraege WHERE'), kontakte)
    assert.match(zwischen, /END LOOP;[\s\S]*FOR v_i IN 1 \.\. array_length\(c_betriebe, 1\) LOOP/)
    // die Wartungs-Kennzeichen werden erst nach dem CRM zurückgesetzt
    assert.ok(stelle("PERFORM set_config('s112.loeschen_erlaubt', '', true);") > firmen)
  })

  test('Vorprüfung: Verweise dritter Betriebe auf Kontakte/Firmen brechen vor dem ersten Löschen ab', () => {
    const pruefung = stelle('Andere Betriebe verweisen auf Kontakte/Firmen der Betriebe (CRM-Gemeinschaft)')
    assert.ok(pruefung < stelle('-- ── 1. Vorher-Kennzahlen'))
    assert.match(pilot, /c\.confrelid IN \('public\.kontakte'::regclass, 'public\.firmen'::regclass\)/)
    assert.match(pilot, /z\.tenant_id = ANY \(\$1\) AND x\.tenant_id <> ALL \(\$1\)/)
  })

  test('Nummernkreise: Kundennummern und Personenkonten neu, Belegnummern mit Jahr auf 1 – gesetzt und geprüft', () => {
    for (const [feld, soll] of [['account_zaehler', 1], ['bmd_debitor_zaehler', 0], ['bmd_kreditor_zaehler', 0], ['angebot_zaehler', 1],
      ['auftrag_zaehler', 1], ['lieferschein_zaehler', 1], ['gutschrift_zaehler', 1], ['storno_zaehler', 1]]) {
      assert.ok(pilot.includes(`${feld} = ${soll}`), `${feld} wird nicht gesetzt`)
      assert.ok(pilot.includes(`('${feld}', e.${feld}::bigint, ${soll}::bigint)`), `${feld} ohne Sollwert in der Prüfung`)
      assert.ok(pilot.includes(`('${feld}', e.${feld}::bigint)`), `${feld} fehlt bei den Nachher-Werten`)
    }
    // die Exportnummer kennt kein Jahr und bleibt (Entscheidung 02.10.2026)
    assert.ok(!/export_zaehler = \d/.test(pilot))
  })

  test('der Probelauf bleibt die Vorgabe', () => {
    assert.match(pilot, /v_probelauf constant boolean := true;/)
  })

  test('Export sichert dieselben CRM-Tabellen (Gesamtabfrage, Kontrolle, je Tabelle)', () => {
    for (const t of [...CRM_DIREKT, ...CRM_KINDER.map(k => k[0])]) {
      assert.equal((exportSql.match(new RegExp(`FROM public\\.${t} `, 'g')) ?? []).length, 3, t)
    }
    assert.match(exportSql, /'account_zaehler', e\.account_zaehler/)
  })
})
