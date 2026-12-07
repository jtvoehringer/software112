// KAN-491 (07.12.2026): Kontakte – Herr/Frau, per Du und Anrede für den Newsletter.
// Entscheidungen Jörgen: männlich/weiblich reicht (kein Gendern); per Sie „Sehr geehrter Herr … / Sehr geehrte Frau …“,
// per Du das Feld „Anrede“ bzw. „Lieber/Liebe Vorname“; KEINE Ersatzanrede („Guten Tag“ ist ausgeschlossen) – wo das
// Geschlecht nicht feststeht, wird der Kontakt zur Überarbeitung vorgelegt (Kontaktliste, Morgenbericht). Das Geschlecht
// wird nur bei eindeutigem Vornamen vorbelegt.
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ANREDE_MAX, GESCHLECHT_OPTS, SPRACHE_OPTS, anredeAusFormular, anredeFehlt, anredeVon, geschlechtAus, geschlechtAusVorname, spracheAus,
} from '../../src/lib/crm/anrede.ts'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = p => readFileSync(path.join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
function migration(name) {
  const dir = path.join(WURZEL, 'supabase', 'migrations')
  const datei = readdirSync(dir).find(d => d.endsWith(`_${name}.sql`))
  if (datei) return quelle(path.join('supabase', 'migrations', datei))
  const entwurf = path.join('supabase', 'entwurf', `${name}.sql`)
  assert.ok(existsSync(path.join(WURZEL, entwurf)), `Migration ${name} fehlt in supabase/migrations`)
  return quelle(entwurf)
}

describe('KAN-491: Geschlecht aus dem Vornamen – nur wenn eindeutig', () => {
  test('gängige Namen, auch mit Umlaut, Akzent und Doppelnamen', () => {
    for (const n of ['Robert', 'Johannes', 'Jörgen', 'Jürgen', 'Jurgen', 'Juergen', 'Björn', 'Hans-Peter', 'Karl Heinz', 'José', 'João', 'FERDINAND', ' paul ', 'Bruno']) {
      assert.equal(geschlechtAusVorname(n), 'm', n)
    }
    for (const n of ['Karin', 'Anna Maria', 'Eva-Maria', 'Zoë', 'Renate', 'SABINE', 'Hélène'.replace('Hélène', 'Helene'), 'Maria']) {
      assert.equal(geschlechtAusVorname(n), 'w', n)
    }
  })
  test('zweite Liste (freigegeben 07.12.2026): weitere eindeutige Namen, Uneindeutiges bleibt offen', () => {
    for (const n of ['René', 'Heimo', 'Sepp', 'Rüdiger', 'Zbigniew', 'Hiroshi']) assert.equal(geschlechtAusVorname(n), 'm', n)
    for (const n of ['Sigrid', 'Anneliese', 'Gabi', 'Bärbel', 'Krystyna', 'Akiko']) assert.equal(geschlechtAusVorname(n), 'w', n)
    for (const n of ['Andrea', 'Gabriele', 'Jan', 'Kim', 'Kai', 'Toni', 'Mag', 'Ing']) assert.equal(geschlechtAusVorname(n), null, n)
  })
  test('unsichere Namen bleiben offen – nie raten', () => {
    for (const n of ['Andrea', 'Nicola', 'Kim', 'Sascha', 'Toni', 'Simone', 'Gabriele', 'Jan', 'Robin', 'Dominique', 'Jean', 'Alex', 'Chris', 'Kai', 'Luca', 'Xiaoming', 'Somchai']) {
      assert.equal(geschlechtAusVorname(n), null, n)
    }
  })
  test('ohne Vorname, Initialen, mehrere Personen: offen', () => {
    for (const n of [null, undefined, '', '  ', 'J.', 'H', 'Hans & Maria', 'Hans und Maria', 'Hans/Maria', 'Hans + Maria', 'Fam.', 'Familie', 'Fa. Huber', 'Peter, Paul', 'Maria (Büro)']) {
      assert.equal(geschlechtAusVorname(n), null, String(n))
    }
  })
  test('die Namenslisten überschneiden sich nicht und enthalten nur Kleinbuchstaben ohne Umlaute', () => {
    const s = quelle('src/lib/crm/anrede.ts')
    const block = name => s.slice(s.indexOf(`const ${name} = \``) + name.length + 10, s.indexOf('`\n', s.indexOf(`const ${name} = \``) + name.length + 10)).split(/\s+/).filter(Boolean)
    const m = block('MAENNLICH'), w = block('WEIBLICH')
    assert.ok(m.length >= 300 && w.length >= 300, `${m.length}/${w.length}`)
    const doppelt = m.filter(n => w.includes(n))
    assert.deepEqual(doppelt, [], 'in beiden Listen')
    for (const n of [...m, ...w]) assert.match(n, /^[a-z]+$/, n)
    for (const n of ['andrea', 'nicola', 'kim', 'sascha', 'toni', 'simone', 'gabriele', 'jan', 'robin', 'jean', 'joan', 'carol']) {
      assert.ok(!m.includes(n) && !w.includes(n), `${n} ist nicht eindeutig`)
    }
  })
})

describe('KAN-491: die Anrede', () => {
  test('per Sie: Sehr geehrter Herr / Sehr geehrte Frau, mit vorgestelltem Titel; das Anredefeld zählt nicht', () => {
    assert.equal(anredeVon({ geschlecht: 'm', nachname: 'Huber' }), 'Sehr geehrter Herr Huber')
    assert.equal(anredeVon({ geschlecht: 'w', nachname: 'Huber', titel: 'Dr.' }), 'Sehr geehrte Frau Dr. Huber')
    assert.equal(anredeVon({ geschlecht: 'm', per_du: false, anrede: 'Lieber Robert', vorname: 'Robert', nachname: 'Huber' }), 'Sehr geehrter Herr Huber')
  })
  test('per Du: das Anredefeld, sonst Lieber/Liebe Vorname', () => {
    assert.equal(anredeVon({ geschlecht: 'm', per_du: true, anrede: 'Lieber Robert', vorname: 'Robert', nachname: 'Huber' }), 'Lieber Robert')
    assert.equal(anredeVon({ geschlecht: 'm', per_du: true, vorname: 'Robert', nachname: 'Huber' }), 'Lieber Robert')
    assert.equal(anredeVon({ geschlecht: 'w', per_du: true, anrede: '  ', vorname: 'Karin', nachname: 'Huber' }), 'Liebe Karin')
    assert.equal(anredeVon({ geschlecht: null, per_du: true, anrede: 'Servus Robert', nachname: 'Huber' }), 'Servus Robert', 'eigene Anrede braucht kein Geschlecht')
  })
  test('Englisch (Entscheidung 07.12.2026): Dear Mr/Ms mit Titel; per Du „Dear Vorname“ ohne Geschlecht', () => {
    assert.equal(anredeVon({ sprache: 'en', geschlecht: 'm', nachname: 'Smith' }), 'Dear Mr Smith')
    assert.equal(anredeVon({ sprache: 'en', geschlecht: 'w', nachname: 'Smith', titel: 'Dr.' }), 'Dear Ms Dr. Smith')
    assert.equal(anredeVon({ sprache: 'en', nachname: 'Smith', vorname: 'Kim' }), null, 'per Sie ohne Geschlecht: zu überarbeiten')
    assert.equal(anredeVon({ sprache: 'en', per_du: true, vorname: 'Kim', nachname: 'Lee' }), 'Dear Kim')
    assert.equal(anredeVon({ sprache: 'en', per_du: true, anrede: 'Hi Kim', vorname: 'Kim' }), 'Hi Kim')
    assert.equal(anredeVon({ sprache: 'en', per_du: true, nachname: 'Lee' }), null)
    assert.equal(anredeVon({ sprache: 'de', geschlecht: 'm', nachname: 'Huber' }), 'Sehr geehrter Herr Huber')
    assert.equal(anredeVon({ sprache: 'fr', geschlecht: 'm', nachname: 'Huber' }), 'Sehr geehrter Herr Huber', 'unbekannte Sprache = Deutsch')
    assert.deepEqual(spracheAus(''), { wert: 'de', fehler: null })
    assert.deepEqual(spracheAus('en'), { wert: 'en', fehler: null })
    assert.ok(spracheAus('fr').fehler)
    assert.deepEqual(SPRACHE_OPTS.map(s => s.value), ['de', 'en'])
    const a = quelle('src/app/(dashboard)/crm/actions.ts')
    assert.ok(a.includes("if (formData.has('sprache')) {"), 'nur wenn das Formular die Sprache sendet')
    assert.ok(quelle('src/app/(dashboard)/crm/kontakte/KontakteClient.tsx').includes('<select id="kontakt-sprache" name="sprache" value={sprache}'))
  })
  test('Brevo: Anrede als Attribut ANREDE, leer wenn sie fehlt; Ablehnung des Attributs verhindert den Eintrag nicht', () => {
    const b = quelle('src/lib/newsletter/anredeBrevo.ts')
    assert.ok(b.includes("export const BREVO_ANREDE = 'ANREDE'"))
    assert.ok(b.includes("return { [BREVO_ANREDE]: anredeVon(k) ?? '' }"), 'kein Ersatztext')
    assert.match(b, /catch \{\s+await upsertContact\(basis\)\s+return \{ ohneAnrede: true \}/, 'zweiter Versuch ohne Attribut')
    assert.ok(b.includes('if (!k?.email || !k.newsletter_bestaetigt || k.anonymisiert_am) return'), 'nur bestätigte Newsletter-Kontakte')
    assert.ok(b.includes('if (!betrieb?.aktiv || !betrieb.zugang) return'), 'nur mit eigenem Brevo-Konto des Betriebs')
    const n = quelle('src/app/newsletter/actions.ts')
    assert.ok(n.includes('await brevoKontaktMitAnrede({ zugang: betrieb.zugang, email: kontakt.email, kontakt, listIds: liste ? [liste] : [] })'))
    assert.ok(n.includes('newsletter_bestaetigt, geschlecht, per_du, anrede, titel, sprache'))
    assert.ok(quelle('src/app/(dashboard)/crm/actions.ts').includes('await anredeNachBrevo(tenantId, id)'))
  })
  test('keine Ersatzanrede: ohne Geschlecht (und ohne eigene Anrede) gibt es keine – der Kontakt ist zu überarbeiten', () => {
    assert.equal(anredeVon({ nachname: 'Huber', vorname: 'Andrea' }), null)
    assert.equal(anredeVon({ geschlecht: 'd', nachname: 'Huber' }), null, 'nur m/w')
    assert.equal(anredeVon({ per_du: true, vorname: 'Kim', nachname: 'Lee' }), null)
    assert.equal(anredeVon({ geschlecht: 'm', per_du: true, vorname: null, nachname: 'Huber' }), null, 'per Du ohne Vorname und ohne Anrede')
    assert.equal(anredeVon(null), null)
    assert.equal(anredeFehlt({ nachname: 'Huber' }), true)
    assert.equal(anredeFehlt({ geschlecht: 'w', nachname: 'Huber' }), false)
    const s = quelle('src/lib/crm/anrede.ts').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(s, /Guten Tag|Damen und Herren|Hallo /, 'keine Ersatzform im Code')
  })
  test('Eingaben: Herr/Frau nur m/w, Anrede getrimmt und höchstens 80 Zeichen', () => {
    assert.deepEqual(GESCHLECHT_OPTS.map(o => `${o.value}=${o.label}`), ['m=Herr', 'w=Frau'])
    assert.deepEqual(geschlechtAus('m'), { wert: 'm', fehler: null })
    assert.deepEqual(geschlechtAus(''), { wert: null, fehler: null })
    assert.deepEqual(geschlechtAus(null), { wert: null, fehler: null })
    assert.match(geschlechtAus('d').fehler, /Herr.*Frau/)
    assert.deepEqual(anredeAusFormular('  Lieber   Robert '), { wert: 'Lieber Robert', fehler: null })
    assert.deepEqual(anredeAusFormular(''), { wert: null, fehler: null })
    assert.equal(ANREDE_MAX, 80)
    assert.match(anredeAusFormular('x'.repeat(81)).fehler, /höchstens 80 Zeichen/)
  })
})

describe('KAN-491: Speichern, Liste, Morgenbericht', () => {
  const a = quelle('src/app/(dashboard)/crm/actions.ts')
  test('Formular-Schreibwege: nur gesendete Felder; bei per Sie wird die Anrede geleert', () => {
    assert.equal(a.split('...kontaktAnrede(formData),').length - 1, 2, 'anlegen und ändern')
    assert.match(a, /erg\.anrede = erg\.per_du \? a\.wert : null/)
    assert.match(a, /if \(formData\.has\('geschlecht'\)\) \{/)
    assert.match(a, /if \(formData\.has\('per_du'\)\) \{/)
  })
  test('ohne Formular (Visitenkarte, Lead aus E-Mail, Import): Geschlecht nur bei eindeutigem Vornamen', () => {
    assert.ok(a.includes('geschlecht: geschlechtAusVorname(kontakt.vorname),'))
    assert.ok(a.includes('geschlecht: geschlechtAusVorname(d.vorname),'))
    assert.ok(quelle('src/app/api/import/route.ts').includes('geschlecht: geschlechtAusVorname(vorname),'))
  })
  test('Bearbeiten verliert die neuen Felder nicht: Liste und Detailseite laden sie', () => {
    const l = quelle('src/lib/crm/liste.ts')
    assert.match(l, /KONTAKT_SPALTEN = '[^']*titel_nachgestellt, geschlecht, per_du, anrede, sprache'/)
    for (const f of ['geschlecht:', 'per_du:', 'anrede:', 'titel:', 'sprache:']) assert.ok(l.slice(l.indexOf('export function kontaktAusZeile'), l.indexOf('export type ListenFilter')).includes(f), f)
  })
  test('Formular: Vorschlag aus dem Vornamen überschreibt eine eigene Wahl nie; Vorschau bzw. Hinweis „Anrede fehlt“', () => {
    const k = quelle('src/app/(dashboard)/crm/kontakte/KontakteClient.tsx')
    assert.match(k, /if \(geschlecht\) return\s+const g = geschlechtAusVorname\(vornameVal\)/)
    assert.ok(k.includes('<select id="kontakt-geschlecht" name="geschlecht" value={geschlecht}'))
    assert.ok(k.includes('<input type="hidden" name="per_du" value={String(perDu)} />'))
    assert.ok(k.includes('name="anrede" value={anredeVal}'))
    assert.ok(k.includes('maxLength={ANREDE_MAX}'))
    assert.ok(k.includes('Anrede fehlt – bitte „Herr“ oder „Frau“ wählen'))
  })
  test('Listenfilter ?anrede=fehlt nur für Kontakte; dieselbe Abfrage für Liste und Morgenbericht', async () => {
    const { register } = await import('node:module')
    register('./ernte.aufloesung.mjs', import.meta.url)
    const { filterAusParams, paramsAusFilter, anredeFehltFilter, ANREDE_FEHLT_PFAD } = await import('../../src/lib/crm/liste.ts')
    assert.equal(filterAusParams({ anrede: 'fehlt' }, 'kontakt').anredeFehlt, true)
    assert.equal(filterAusParams({ anrede: 'fehlt' }, 'firma').anredeFehlt, false)
    assert.equal(filterAusParams({ anrede: 'x' }, 'kontakt').anredeFehlt, false)
    assert.equal(paramsAusFilter(filterAusParams({ anrede: 'fehlt' }, 'kontakt')), '?anrede=fehlt')
    assert.equal(ANREDE_FEHLT_PFAD, '/crm/kontakte?anrede=fehlt')
    const aufrufe = []
    const q = { is: (...x) => { aufrufe.push(['is', ...x]); return q }, or: (...x) => { aufrufe.push(['or', ...x]); return q } }
    assert.equal(anredeFehltFilter(q), q)
    assert.deepEqual(aufrufe, [
      ['is', 'anonymisiert_am', null],
      ['or', 'and(geschlecht.is.null,or(per_du.eq.false,anrede.is.null),or(sprache.is.null,sprache.neq.en,per_du.eq.false)),and(per_du.eq.true,anrede.is.null,vorname.is.null)'],
    ])
    const l = quelle('src/lib/crm/liste.ts')
    assert.ok(l.includes('if (f.anredeFehlt) q = anredeFehltFilter(q)'))
    assert.ok(quelle('src/app/(dashboard)/crm/kontakte/KontakteClient.tsx').includes('checked={filter.anredeFehlt} onChange={() => setzeFilter({ anredeFehlt: !filter.anredeFehlt })}'))
  })
  test('die Filterregel entspricht anredeVon() === null', () => {
    // dieselbe Logik wie der or()-Filter, in JS nachgebildet
    const filter = k => (k.geschlecht == null && (!k.per_du || k.anrede == null) && (k.sprache == null || k.sprache !== 'en' || !k.per_du))
      || (k.per_du === true && k.anrede == null && k.vorname == null)
    for (const sprache of [null, 'de', 'en']) for (const geschlecht of [null, 'm', 'w']) for (const per_du of [false, true]) for (const anrede of [null, 'Lieber Robert']) for (const vorname of [null, 'Robert']) {
      const k = { geschlecht, per_du, anrede, vorname, nachname: 'Huber', sprache }
      assert.equal(filter(k), anredeFehlt(k), JSON.stringify(k))
    }
  })
  test('Morgenbericht: Hinweis mit Anzahl und Sprung in die gefilterte Liste; Lesefehler wird ausgewertet', () => {
    const m = quelle('src/lib/morgenbericht/pruefungen.ts')
    assert.ok(m.includes("anredeFehltFilter(ctx.tf(ctx.q('kontakte').select('id', { count: 'exact', head: true }).eq('aktiv', true))),"))
    assert.ok(m.includes("key: 'crm:anrede', bereich: 'CRM', stufe: 'info',"))
    assert.ok(m.includes('href: ANREDE_FEHLT_PFAD,'))
    assert.equal(m.split('?? pressungenErr ?? ohneAnredeErr)').length - 1, 2)
  })
  test('CSV der Kontakte: Herr/Frau, per Du, Anrede hinten angehängt', async () => {
    const d = quelle('src/lib/export/datenexporte.ts')
    const spalten = d.slice(d.indexOf('export const SPALTEN_KONTAKTE'), d.indexOf('export function kontaktExportZeile'))
    const koepfe = [...spalten.matchAll(/kopf: '([^']+)'/g)].map(x => x[1])
    assert.deepEqual(koepfe.slice(-5), ['Position', 'Quelle', 'Herr/Frau', 'per Du', 'Anrede'])
    assert.ok(quelle('src/app/api/export/kontakte/route.ts').includes('position, quelle, geschlecht, per_du, anrede'))
  })
})

describe('KAN-491: Migration', () => {
  const sql = migration('kan491a_kontakt_anrede')
  const code = sql.replace(/^\s*--.*$/gm, '')
  test('drei Spalten mit Grenzen; keine Datenänderung am Bestand', () => {
    assert.match(code, /ADD COLUMN geschlecht text,\s+ADD COLUMN per_du boolean NOT NULL DEFAULT false,\s+ADD COLUMN anrede text;/)
    assert.ok(code.includes("CHECK (geschlecht IS NULL OR geschlecht IN ('m', 'w'))"))
    assert.ok(code.includes('CHECK (anrede IS NULL OR char_length(anrede) BETWEEN 1 AND 80)'))
    assert.doesNotMatch(code, /\b(UPDATE public\.|DELETE FROM|INSERT INTO)/)
    const schema = JSON.parse(quelle('scripts/schema.json'))
    for (const c of ['geschlecht', 'per_du', 'anrede']) assert.ok(schema.kontakte.includes(c), c)
  })
  test('mit den Personendaten gehen auch Geschlecht, per Du und Anrede (Trigger); Funktion nicht für API-Rollen', () => {
    assert.match(code, /CREATE TRIGGER b_anrede_leeren BEFORE UPDATE OF anonymisiert_am ON public\.kontakte\s+FOR EACH ROW WHEN \(NEW\.anonymisiert_am IS NOT NULL AND OLD\.anonymisiert_am IS NULL\)/)
    assert.ok(code.includes('REVOKE EXECUTE ON FUNCTION public.s112_kontakt_anrede_leeren() FROM PUBLIC, anon, authenticated;'))
    assert.ok(code.includes('SET search_path = public'))
    assert.doesNotMatch(code, /SECURITY DEFINER/)
  })
})
