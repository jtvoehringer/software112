// KAN-221 (10.12.2026) – Umzug auf die Produkt-Domain software112.at mit Wildcard-Subdomains je Betrieb
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)
//
// Geprüft: die Adresse der App steht an EINER Stelle (kein fest verdrahteter Host mehr in src/), die
// Microsoft-Anmeldung läuft unter der Basis immer über die Hauptdomain (eine Umleitungs-URI für alle Betriebe, Start
// und Rückkehr leiten sie gleich ab, der Einmal-Wert überlebt den Sprung), die frühere Basis leitet dauerhaft weiter
// (ohne Schleife, ohne fremde Ziele), und die E2E-Sperre kennt alte und neue Produktionsadresse.

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const a = await import('../../src/lib/app/adresse.ts')
const WURZEL = fileURLToPath(new URL('../../', import.meta.url))
const quelle = (p) => readFileSync(join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
const ALT = 'software112.icp-consultants.at'
const NEU = 'software112.at'

describe('appUrl() / betriebUrl() / hauptUrl()', () => {
  test('Umgebung gewinnt, Schrägstrich am Ende fällt weg, leer → Rückfallwert', () => {
    assert.equal(a.appUrl(`https://${NEU}/`), `https://${NEU}`)
    assert.equal(a.appUrl(`https://${NEU}`), `https://${NEU}`)
    assert.equal(a.appUrl(''), a.STANDARD_APP_URL)
    assert.equal(a.appHost(`https://${NEU}/`), NEU)
  })
  test('Betrieb mit Subdomain unter der Basis, sonst die Hauptadresse', () => {
    assert.equal(a.betriebUrl('gebeshuber', NEU, `https://${NEU}`), `https://gebeshuber.${NEU}`)
    assert.equal(a.betriebUrl(null, NEU, `https://${NEU}`), `https://${NEU}`)
    assert.equal(a.betriebUrl('gebeshuber', '', 'http://localhost:3000'), 'http://localhost:3000')
  })
  test('hauptUrl(): Basis der Subdomains, ohne Basis die Hauptadresse', () => {
    assert.equal(a.hauptUrl(NEU, 'https://anders.example'), `https://${NEU}`)
    assert.equal(a.hauptUrl('', 'http://localhost:3000'), 'http://localhost:3000')
  })
})

describe('rueckwegUrsprung(): Microsoft-Rückweg immer über die Hauptdomain', () => {
  test('Hauptdomain und jede Betriebs-Subdomain → dieselbe Adresse (eine Umleitungs-URI in Entra)', () => {
    for (const h of [NEU, `gebeshuber.${NEU}`, `spaetrot.${NEU}`, `Zahel.${NEU}:443`])
      assert.equal(a.rueckwegUrsprung(h, 'https', NEU, `https://${NEU}`), `https://${NEU}`, h)
  })
  test('auch bei http-Weiterleitung des Proxys bleibt es https unter der Basis', () => {
    assert.equal(a.rueckwegUrsprung(`gebeshuber.${NEU}`, 'http', NEU), `https://${NEU}`)
  })
  test('außerhalb der Basis (localhost, Preview, Funktion aus) der Host der Anfrage wie bisher', () => {
    assert.equal(a.rueckwegUrsprung('localhost:3000', 'http', NEU), 'http://localhost:3000')
    assert.equal(a.rueckwegUrsprung('software112-abc.vercel.app', null, NEU), 'https://software112-abc.vercel.app')
    assert.equal(a.rueckwegUrsprung(`gebeshuber.${NEU}`, 'https', ''), `https://gebeshuber.${NEU}`)
    assert.equal(a.rueckwegUrsprung(`${NEU}.evil.com`, 'https', NEU), `https://${NEU}.evil.com`)
  })
  test('ohne Host die Hauptadresse', () => {
    assert.equal(a.rueckwegUrsprung(null, null, NEU, `https://${NEU}`), `https://${NEU}`)
  })
  test('Cookie-Domain nur unter der Basis', () => {
    assert.equal(a.rueckwegCookieDomain(`gebeshuber.${NEU}`, NEU), NEU)
    assert.equal(a.rueckwegCookieDomain(NEU, NEU), NEU)
    assert.equal(a.rueckwegCookieDomain('localhost:3000', NEU), undefined)
    assert.equal(a.rueckwegCookieDomain(`gebeshuber.${NEU}`, ''), undefined)
  })
})

describe('rueckkehrUrsprung(): Rücksprung des Benutzers auf die Adresse seines Betriebs', () => {
  test('unter der Basis der Host der Anfrage (ohne Port, immer https)', () => {
    assert.equal(a.rueckkehrUrsprung(`gebeshuber.${NEU}:443`, NEU, `https://${NEU}`), `https://gebeshuber.${NEU}`)
    assert.equal(a.rueckkehrUrsprung(NEU, NEU, `https://${NEU}`), `https://${NEU}`)
  })
  test('fremder Host aus dem Kopf wird nie zum Ziel – dann die Hauptadresse', () => {
    for (const h of ['evil.com', `${NEU}.evil.com`, 'localhost:3000', null])
      assert.equal(a.rueckkehrUrsprung(h, NEU, `https://${NEU}`), `https://${NEU}`, String(h))
    assert.equal(a.rueckkehrUrsprung(`gebeshuber.${NEU}`, '', 'https://haupt.example'), 'https://haupt.example')
  })
  test('Kundenportal (Stripe) und SumUp-Rücksprung nutzen ihn; der SumUp-Webhook bleibt auf der Hauptadresse', () => {
    assert.match(quelle('src/app/abo/actions.ts'), /const baseUrl = rueckkehrUrsprung\(kopf\.get\('x-forwarded-host'\) \?\? kopf\.get\('host'\)\)\n[\s\S]{0,200}return_url: `\$\{baseUrl\}\/abo`/)
    const q = quelle('src/app/api/sumup/checkout/route.ts')
    assert.match(q, /redirect_url:\s+`\$\{rueckkehrUrsprung\(req\.headers\.get\('x-forwarded-host'\) \?\? req\.headers\.get\('host'\)\)\}\/weinhandel\/verkauf`/)
    assert.match(q, /return_url:\s+sumupWebhookUrl\(baseUrl, /)
  })
})

describe('alteAdresseZiel(): frühere Basis leitet dauerhaft weiter', () => {
  test('Hauptdomain: Pfad und Abfrage bleiben', () => {
    assert.equal(a.alteAdresseZiel(ALT, '/kellerbuch/weinausbau?jahr=2026', ALT, NEU), `https://${NEU}/kellerbuch/weinausbau?jahr=2026`)
    assert.equal(a.alteAdresseZiel(`${ALT.toUpperCase()}:443`, '/', ALT, NEU), `https://${NEU}/`)
  })
  test('Betriebs-Subdomain bleibt, auch reservierte Namen wie staging', () => {
    assert.equal(a.alteAdresseZiel(`spaetrot.${ALT}`, '/dashboard', ALT, NEU), `https://spaetrot.${NEU}/dashboard`)
    assert.equal(a.alteAdresseZiel(`staging.${ALT}`, '/login', ALT, NEU), `https://staging.${NEU}/login`)
  })
  test('gedruckte QR-Codes (Weinpass, E-Label, Behälter) landen auf demselben Pfad', () => {
    assert.equal(a.alteAdresseZiel(ALT, '/w/AB12CD', ALT, NEU), `https://${NEU}/w/AB12CD`)
    assert.equal(a.alteAdresseZiel(`spaetrot.${ALT}`, '/kellerbuch/behaelter/123', ALT, NEU), `https://spaetrot.${NEU}/kellerbuch/behaelter/123`)
  })
  test('neue Adresse, fremde Hosts, verschachtelte Labels → keine Weiterleitung', () => {
    for (const h of [NEU, `gebeshuber.${NEU}`, 'localhost:3000', 'example.com', `a.b.${ALT}`, `${ALT}.evil.com`, `x${ALT}`, `-a.${ALT}`, null, ''])
      assert.equal(a.alteAdresseZiel(h, '/dashboard', ALT, NEU), null, String(h))
  })
  test('ausgeschaltet ohne alte oder neue Basis und bei gleicher Basis (keine Schleife)', () => {
    assert.equal(a.alteAdresseZiel(ALT, '/x', '', NEU), null)
    assert.equal(a.alteAdresseZiel(ALT, '/x', ALT, ''), null)
    assert.equal(a.alteAdresseZiel(ALT, '/x', ALT, ALT), null)
    // neue Basis unter der alten (oder umgekehrt) würde im Kreis leiten
    assert.equal(a.alteAdresseZiel(ALT, '/x', ALT, `neu.${ALT}`), null)
    assert.equal(a.alteAdresseZiel(`neu.${ALT}`, '/x', `neu.${ALT}`, ALT), null)
  })
  test('das Ziel liegt immer unter der neuen Basis – ein Pfad kann den Host nicht ersetzen', () => {
    for (const p of ['//evil.com/x', 'https://evil.com', '@evil.com', '']) {
      const ziel = a.alteAdresseZiel(ALT, p, ALT, NEU)
      assert.equal(new URL(ziel).host, NEU, p)
      assert.equal(ziel, `https://${NEU}/`, p)
    }
  })
  test('alteBasis(): klein, ohne Punkte am Rand, leer = aus', () => {
    assert.equal(a.alteBasis(` .${ALT.toUpperCase()}. `), ALT)
    assert.equal(a.alteBasis(undefined), '')
  })
})

// ── Verdrahtung ─────────────────────────────────────────────────────────────────────────────────────────────────
function dateien(verz, out = []) {
  for (const n of readdirSync(verz)) {
    const p = join(verz, n)
    if (statSync(p).isDirectory()) dateien(p, out)
    else if (/\.(ts|tsx)$/.test(n)) out.push(p)
  }
  return out
}

describe('Verdrahtung', () => {
  test('kein fest verdrahteter Host mehr in src/ – nur die eine Stelle (und Mailadressen)', () => {
    const ERLAUBT = new Set(['src/lib/app/adresse.ts', 'src/lib/tenant/subdomain.ts' /* nur Kommentar zur Herkunft (KAN-31) */])
    const treffer = []
    for (const d of dateien(join(WURZEL, 'src'))) {
      const rel = relative(WURZEL, d).replace(/\\/g, '/')
      if (ERLAUBT.has(rel)) continue
      readFileSync(d, 'utf8').split('\n').forEach((z, i) => {
        // Mailadressen (…@icp-consultants.at) sind kein Host der App
        if (/(?<!@)(?:[a-z0-9-]+\.)*icp-consultants\.at/i.test(z.replace(/[\w.+-]+@icp-consultants\.at/gi, ''))) treffer.push(`${rel}:${i + 1}`)
      })
    }
    assert.deepEqual(treffer, [])
  })
  test('adresse.ts: genau ein Rückfallwert', () => {
    assert.equal((quelle('src/lib/app/adresse.ts').match(/'https:\/\/[^']+'/g) ?? []).length, 1)
  })
  test('Einladung, Newsletter, QR, Benachrichtigung, SumUp, Mandantenverwaltung nutzen appUrl()', () => {
    for (const p of ['src/lib/auth/einladung.ts', 'src/app/newsletter/actions.ts', 'src/lib/qr.ts', 'src/lib/benachrichtigungen/server.ts',
      'src/app/api/sumup/checkout/route.ts', 'src/app/(dashboard)/admin/mandanten/[id]/actions.ts']) {
      const q = quelle(p)
      assert.match(q, /appUrl\(\)/, p)
      assert.doesNotMatch(q, /process\.env\.NEXT_PUBLIC_(APP|BASE)_URL/, p)
    }
    // die Einladungsmail zeigte fest auf die alte Adresse – auch mit gesetzter Variable
    assert.match(quelle('src/lib/auth/einladung.ts'), /EINLADUNG_REDIRECT = `\$\{APP_URL\}\/auth\/invite`/)
  })
  test('Microsoft-Anmeldung: Start und Rückkehr leiten die Umleitungs-URI gleich ab', () => {
    for (const [start, zurueck, pfad] of [
      ['src/app/api/auth/m365/route.ts', 'src/app/api/auth/m365/callback/route.ts', '/api/auth/m365/callback'],
      ['src/app/api/auth/m365/user/route.ts', 'src/app/api/auth/m365/user/callback/route.ts', '/api/auth/m365/user/callback'],
    ]) {
      const muster = "`${rueckwegUrsprung(host, req.headers.get('x-forwarded-proto'))}" + pfad + '`'
      for (const p of [start, zurueck]) {
        const q = quelle(p)
        assert.ok(q.includes(muster), `${p}: Umleitungs-URI über rueckwegUrsprung()`)
        assert.match(q, /const host = req\.headers\.get\('x-forwarded-host'\) \?\? req\.headers\.get\('host'\)\n/, p)
      }
      // Einmal-Wert überlebt den Sprung Subdomain → Hauptdomain, Rückweg auf die Adresse des Betriebs
      assert.match(quelle(start), /setzeNonceCookie\([\s\S]*, nonce, rueckwegCookieDomain\(host\)\)/, start)
      const z = quelle(zurueck)
      assert.match(z, /m365RueckwegZiel\(req, admin, tenantId\)/, zurueck)
      assert.match(z, /loescheNonceCookie\(NextResponse\.redirect\(ziel\(pfad\)\), cookieDomain\)/, zurueck)
      // nach geprüftem State kein Rückweg mehr über den Host der Anfrage
      const nach = z.slice(z.indexOf('const fertig'))
      assert.doesNotMatch(nach, /new URL\([^)]*req\.url\)/, zurueck)
    }
  })
  test('Einmal-Cookie: Domain nur, wenn übergeben – setzen und löschen gleich', () => {
    const q = quelle('src/lib/m365/state.ts')
    assert.equal((q.match(/\.\.\.\(domain \? \{ domain \} : \{\}\)/g) ?? []).length, 2)
  })
  test('Graph-Webhook-Adresse über rueckwegUrsprung()', () => {
    const q = quelle('src/app/api/m365/subscribe/route.ts')
    assert.equal((q.match(/\$\{rueckwegUrsprung\(/g) ?? []).length, 2)
  })
  test('Rückweg: Subdomain des Betriebs aus dem State, Lesefehler wird gemeldet', () => {
    const q = quelle('src/lib/m365/rueckweg.ts')
    assert.match(q, /if \(!tenantId \|\| !hostUnterBasis\(host\)\) return hier/)
    assert.match(q, /\.select\('subdomain'\)\.eq\('id', tenantId\)\.maybeSingle\(\)/)
    assert.match(q, /if \(error\) \{[\s\S]*ereignisMelden/)
  })
  test('Proxy: Weiterleitung der früheren Basis vor allem anderen (kein Supabase-Aufruf, kein Cookie)', () => {
    const q = quelle('src/proxy.ts')
    const i = q.indexOf('alteAdresseZiel(request.headers'), j = q.indexOf('createServerClient(')
    assert.ok(i > 0 && i < j)
    assert.match(q, /if \(alteZiel\) return NextResponse\.redirect\(alteZiel, 308\)/)
    // /api läuft nicht durch den Proxy – Webhooks (Stripe, SumUp, Microsoft) und Cron bleiben unter der alten Adresse erreichbar
    assert.match(q, /\(\?!_next\/static\|[^']*\bapi\/\|/)
  })
  test('E2E-Sperre: alte und neue Produktionsadresse samt Subdomains, Staging ausgenommen', () => {
    const q = quelle('e2e/umgebung.ts')
    assert.match(q, /PRODUKTIONS_DOMAINS = \[PRODUKTIONS_DOMAIN, 'software112\.at'\]/)
    assert.match(q, /STAGING_DOMAINS = \[STAGING_DOMAIN, 'staging\.software112\.at'\]/)
    assert.match(q, /if \(\(STAGING_DOMAINS as readonly string\[\]\)\.includes\(h\)\) return false\n\s*return PRODUKTIONS_DOMAINS\.some\(d => h === d \|\| h\.endsWith\('\.' \+ d\)\)/)
  })
})
