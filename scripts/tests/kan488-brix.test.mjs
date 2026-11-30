// KAN-488 Teil 1 (30.11.2026): Brix als dritte gemessene Einheit des Mostgewichts – Rechenkern und Migration.
// Entscheidung Jörgen 30.11.2026 (Quelle im Ticket): °Oe = 4,25 × Brix. °KMW folgt daraus wie bei jeder Öchsle-Messung
// (BKI-Formel, Variante B); die Stufe kommt weiter nur aus °KMW. Die Brix-Spalte trägt nur Messwerte.
// Gleichlauf mit der Datenbank: dieselben Prüfsummen wie DB-Test 99_brix (s112_oechsle_aus_brix, s112_brix_aus_oechsle).
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BRIX_MAX, BRIX_STELLEN, BRIX_ZEICHEN, OECHSLE_JE_BRIX, OECHSLE_MAX, ausBrix, ausMessung, brixAusOechsle, formatBrix, oechsleAusBrix, parseBrix,
} from '../../src/lib/wein/mostgewicht.ts'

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
const md5 = t => createHash('md5').update(t, 'utf8').digest('hex')

describe('KAN-488: Umrechnung Brix ↔ °Oe ↔ °KMW', () => {
  test('°Oe = 4,25 × Brix, kaufmännisch auf 0,1; °KMW daraus wie bei einer Öchsle-Messung', () => {
    assert.equal(OECHSLE_JE_BRIX, 4.25)
    assert.deepEqual(ausBrix(20), { brix: 20, oechsle: 85, kmw: 17.28 })
    assert.deepEqual(ausBrix(20.1), { brix: 20.1, oechsle: 85.4, kmw: 17.36 })   // 85,425 → 85,4
    assert.deepEqual(ausBrix(0.2), { brix: 0.2, oechsle: 0.9, kmw: 0.2 })         // 0,85 → 0,9 (halbe aufwärts)
    assert.deepEqual(ausBrix(80), { brix: 80, oechsle: 340, kmw: 58.38 })
    // 0 °Oe ergibt nach Variante B 0,01 °KMW (größter Wert, dessen °Oe gerundet 0,0 nicht übersteigt) – wie ausMessung(0, 'oechsle')
    assert.deepEqual(ausBrix(0), { brix: 0, oechsle: 0, kmw: ausMessung(0, 'oechsle').kmw })
    assert.equal(ausBrix(null), null)
    assert.equal(ausBrix(undefined), null)
    // dieselbe °KMW wie eine Öchsle-Messung mit demselben °Oe – die Stufe hängt nur an °KMW
    for (const b of [14.5, 17, 19.6, 20, 21.2, 25, 30]) assert.equal(ausBrix(b).kmw, ausMessung(ausBrix(b).oechsle, 'oechsle').kmw, String(b))
  })
  test('Brix aus °Oe (umgerechnet): °Oe ÷ 4,25 auf 0,1', () => {
    assert.equal(brixAusOechsle(83.5), 19.6)   // 17,00 °KMW
    assert.equal(brixAusOechsle(85), 20)
    assert.equal(brixAusOechsle(0), 0)
    assert.equal(oechsleAusBrix(17), 72.3)     // 72,25 → 72,3
  })
  test('ein Brix-Messwert lässt sich aus seinem °Oe exakt zurückrechnen (0–80 °Bx)', () => {
    for (let t = 0; t <= BRIX_MAX * 10; t++) {
      const m = ausBrix(t / 10)
      assert.equal(brixAusOechsle(m.oechsle), t / 10, String(t / 10))
      assert.ok(m.oechsle <= OECHSLE_MAX)
    }
  })
  test('Gleichlauf mit der Datenbank: Prüfsummen wie in SQL (DB-Test 99_brix)', () => {
    // md5(string_agg(brix::numeric(4,1) || ';' || s112_oechsle_aus_brix(brix)::numeric(5,1) || ';' || s112_kmw_aus_oechsle(…)::numeric(5,2) || E'\n')) – 0,0 bis 80,0
    let a = ''
    for (let n = 0; n <= 800; n++) { const x = ausBrix(n / 10); a += `${x.brix.toFixed(1)};${x.oechsle.toFixed(1)};${x.kmw.toFixed(2)}\n` }
    assert.equal(md5(a), 'd92b7f7188f8cbdd96c8b458e3bb9d15')
    // md5(string_agg(oe::numeric(5,1) || ';' || s112_brix_aus_oechsle(oe)::numeric(4,1) || E'\n')) – 0,0 bis 350,0
    let b = ''
    for (let n = 0; n <= 3500; n++) b += `${(n / 10).toFixed(1)};${brixAusOechsle(n / 10).toFixed(1)}\n`
    assert.equal(md5(b), 'f94e3aa5bb696806fe54e1efc102c36f')
  })
  test('ungültige Werte werfen – nie still eine Zahl', () => {
    for (const w of [-0.1, 80.1, NaN, Infinity, '20']) assert.throws(() => ausBrix(w), RangeError, String(w))
    assert.throws(() => oechsleAusBrix(-1), RangeError)
    assert.throws(() => brixAusOechsle(NaN), RangeError)
    assert.deepEqual(ausBrix(80.04), { brix: 80, oechsle: 340, kmw: 58.38 }, 'gerundet 80,0 liegt im Bereich')
  })
})

describe('KAN-488: Eingabe und Anzeige', () => {
  test('Komma oder Punkt, höchstens eine Nachkommastelle, 0–80 °Bx', () => {
    assert.equal(BRIX_STELLEN, 1)
    assert.equal(BRIX_ZEICHEN, '°Bx')
    assert.deepEqual(parseBrix('20,5'), { ok: true, wert: 20.5 })
    assert.deepEqual(parseBrix('20.50'), { ok: true, wert: 20.5 })
    assert.deepEqual(parseBrix(' 80 '), { ok: true, wert: 80 })
    assert.deepEqual(parseBrix(''), { ok: true, wert: null })
    assert.deepEqual(parseBrix(null), { ok: true, wert: null })
    assert.match(parseBrix('20,55').fehler, /höchstens einer Nachkommastelle/)
    assert.match(parseBrix('80,1').fehler, /zwischen 0 und 80 °Bx/)
    assert.match(parseBrix('-3').fehler, /nicht negativ/)
    for (const t of ['abc', '1e2', '20 Bx', ',', '2,0,1']) assert.match(parseBrix(t).fehler, /als Zahl in °Bx/, t)
  })
  test('Anzeige mit genau einer Nachkommastelle und Dezimalkomma', () => {
    assert.equal(formatBrix(20), '20,0')
    assert.equal(formatBrix(19.55), '19,6')
  })
})

describe('KAN-488: Migration', () => {
  const sql = migration('kan488a_brix')
  test('Umrechnung in SQL wie im Rechenkern; nicht für PUBLIC/anon', () => {
    assert.ok(sql.includes('THEN round(round(p_brix, 1) * 4.25, 1)'))
    assert.ok(sql.includes('THEN round(round(p_oechsle, 1) / 4.25, 1)'))
    for (const f of ['s112_oechsle_aus_brix', 's112_brix_aus_oechsle']) {
      assert.ok(sql.includes(`REVOKE EXECUTE ON FUNCTION public.${f}(numeric) FROM PUBLIC, anon;`), f)
      assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${f}(numeric) TO authenticated, service_role;`), f)
    }
  })
  test('Einheit brix in allen 12 CHECKs, Brix-Spalte mit Bereich an den 8 Tabellen mit Abgleich', () => {
    assert.ok(sql.includes("IF v_n <> 12 THEN"))
    const tabellen = ['ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten']
    assert.ok(sql.includes(`FOREACH t IN ARRAY ARRAY[${tabellen.map(t => `'${t}'`).join(', ')}] LOOP`))
    assert.ok(sql.includes("CHECK (brix IS NULL OR (mostgewicht_einheit = ''brix'' AND brix >= 0 AND brix <= 80))"))
    const schema = JSON.parse(quelle('scripts/schema.json'))
    for (const t of tabellen) assert.ok(schema[t].includes('brix'), `scripts/schema.json: ${t}.brix`)
  })
  test('Abgleich: Brix gemessen → °Oe → °KMW; sonst bleibt die Brix-Spalte leer; kein Nachrechnen des Bestands', () => {
    const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.s112_mostgewicht_abgleichen()'), sql.indexOf('-- ── 5.'))
    assert.ok(fn.includes("v_oe  := CASE WHEN v_bx BETWEEN 0 AND 80 THEN public.s112_oechsle_aus_brix(v_bx) END;"))
    assert.ok(fn.includes('v_kmw := CASE WHEN v_oe IS NOT NULL THEN public.s112_kmw_aus_oechsle(v_oe) END;'))
    assert.ok(fn.includes("v_bx := public.s112_brix_aus_oechsle(v_oe);"), 'Kopie mit Einheit brix ohne Messwert')
    assert.equal(fn.split('v_bx  := NULL;').length - 1, 2, 'bei °KMW- und °Oe-Messung leer')
    assert.doesNotMatch(fn, /SECURITY DEFINER/, 'läuft mit den Rechten des Schreibenden wie bisher')
    assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\bUPDATE public\.\w+ SET brix\b/, 'der Bestand wird nicht angefasst')
    assert.ok(sql.includes("mostgewicht_einheit, brix ON public.%I"))
  })
})
