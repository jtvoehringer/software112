# Betrieb je Tab über Subdomains einschalten (KAN-31)

Stand 06.10.2026. Der Code ist ausgeliefert und **ohne** die Umgebungsvariable `NEXT_PUBLIC_S112_SUBDOMAIN_BASIS` wirkungslos. Die App verhält sich dann exakt wie vorher. Eingeschaltet wird **nach der Zahel-Präsentation** (Entscheidung Jörgen, 06.10.2026).

Ziel: Hauptdomain und Betriebs-Subdomains laufen parallel im selben Browser, jeder Tab mit seinem eigenen Betrieb. Eine einzige Anmeldung (inkl. 2FA) reicht für alle.

## 1. Subdomains je Betrieb festlegen (Plattform-Admin)

`/admin/mandanten/<Betrieb>` → Reiter **Betrieb** → **Subdomain (Betrieb je Tab)**.

Vorschlag Jörgen (06.10.2026): **Weingut Johannes Gebeshuber bleibt auf der Hauptdomain** (keine Subdomain), **Spaetrot Gebeshuber GmbH** bekommt eine eigene Subdomain:

| Betrieb | Subdomain | Adresse |
|---|---|---|
| Weingut Johannes Gebeshuber | – (Hauptdomain) | `software112.icp-consultants.at` |
| Spaetrot Gebeshuber GmbH | `spaetrot` | `spaetrot.software112.icp-consultants.at` |
| Weingut Musterhof (Demo) | optional `musterhof` | |
| Sandbox | optional `sandbox` | |

So verhält sich die Betriebswahl:

- **Auf der Hauptdomain** gilt der Betrieb aus dem Betriebs-Cookie, wie heute.
- **Betrieb mit Subdomain wählen** (z. B. Spaetrot auf der Hauptdomain): Es geht auf die Subdomain, das Cookie der Hauptdomain bleibt unverändert. Ein offener Gebeshuber-Tab zeigt auch nach dem Neuladen Gebeshuber.
- **Betrieb ohne Subdomain wählen**, aus einem Subdomain-Tab: Es geht zurück auf die Hauptdomain, mit diesem Betrieb.

Erlaubt sind Kleinbuchstaben, Ziffern und Bindestrich (2–40 Zeichen). Reserviert sind `www, app, api, admin, auth, login, mail, smtp, staging, static, status, preview`. Gedruckte QR-Codes (KAN-116) enthalten später die Subdomain, deshalb nach dem Einschalten nicht mehr ändern.

## 2. DNS (world4you, Zone icp-consultants.at)

Je Subdomain ein CNAME auf Vercel. Das geht ohne Umzug der Nameserver:

```
spaetrot.software112     CNAME   cname.vercel-dns.com.
```

Optional `musterhof.software112` und `sandbox.software112` ebenso.

**Wildcard statt einzelner Subdomains (getestet 06.10.2026):**

- **Die Unterzone geht nicht.** Vercel nimmt `software112.icp-consultants.at` nicht als eigene DNS-Zone an („invalid domain name“, nur ganze Domains). **Keine NS-Delegation von `software112` bei world4you eintragen**, sie würde die App lahmlegen.
- **Die Wildcard ist angelegt, aber ohne Zertifikat.** `*.software112.icp-consultants.at` steht im Projekt. Ein Zertifikat gäbe es erst, wenn die ganze Domain `icp-consultants.at` (mit Website und E-Mail von IC&P) auf Vercel-Nameservern liefe.
- **Grenze der einzelnen Subdomains:** Jede braucht ein eigenes Zertifikat. Let's Encrypt erlaubt rund 50 neue je Woche für `icp-consultants.at`, neue Betriebe also gestaffelt einrichten (höchstens rund 40 je Woche).

**Entscheidung Jörgen (06.10.2026):**

- **Bis nach der Zahel-Präsentation:** einzelne Subdomains wie oben.
- **Danach:** eine eigene Produkt-Domain (z. B. `software112.at`) vollständig über Vercel-DNS.
  - Nameserver auf `ns1/ns2.vercel-dns.com`, dazu die Wildcard `*.software112.at`.
  - Basis in software:112 umstellen, alte Adressen dauerhaft weiterleiten.
  - Danach je Betrieb nur noch das Feld in der Mandantenverwaltung.

## 3. Vercel (Projekt software112)

- Settings → Domains → je Subdomain hinzufügen (`spaetrot.software112.icp-consultants.at` …). Vercel stellt die Zertifikate selbst aus, sobald der CNAME auflöst.
- Settings → Environment Variables → **Production**: `NEXT_PUBLIC_S112_SUBDOMAIN_BASIS = software112.icp-consultants.at`.
- Danach **Redeploy**: Die Variable ist `NEXT_PUBLIC_…` und wird beim Build eingebaut.

## 4. Supabase Auth (Produktion)

Authentication → URL Configuration → **Redirect URLs** ergänzen:

```
https://*.software112.icp-consultants.at/**
```

Das gilt für Einladung, Passwort-Reset und `/auth/callback`. Die Site URL bleibt die Hauptdomain.

## 5. Was beim Einschalten passiert

- **Anmelde-Cookie:** Es heißt dann `sb-s112-auth` und gilt für die Hauptdomain und alle Subdomains. **Alle Benutzer melden sich einmal neu an**, weil die alten, nur für einen Host gesetzten Cookies ignoriert werden. Am besten Gebeshuber vorher informieren.
- **Betriebs-Cookie:** Es gilt dann ebenfalls für die ganze Basis (neuer Name `s112_aktiver_betrieb`). Jeder wählt seinen Betrieb nach der Neuanmeldung einmal neu.
- **Auf einer Subdomain** gilt nur dieser Betrieb. Wer dort keine aktive Mitgliedschaft hat, landet bei der Betriebswahl auf der Hauptdomain; einen stillen Rückfall in einen anderen Betrieb gibt es nicht.
- **Vercel-Previews** (`*.vercel.app`) bleiben unverändert (keine gemeinsamen Cookies).

## 6. Abnahme

1. In Tab 1 `software112.icp-consultants.at` öffnen, anmelden (inkl. 2FA) und Weingut Johannes Gebeshuber wählen.
2. In Tab 2 `spaetrot.software112.icp-consultants.at` öffnen: Man ist ohne neue Anmeldung angemeldet und sieht Spaetrot.
3. In beiden Tabs gleichzeitig einen Verkauf anlegen. Jeder bekommt die Rechnungsnummer seines Betriebs; Lager und E&A stimmen je Betrieb.
4. Tab 1 neu laden: Er zeigt weiterhin Gebeshuber, und der Betriebs-Wächter sperrt nicht.
5. In Tab 1 über die Betriebswahl Spaetrot wählen → es geht auf `spaetrot.…`. Ein weiterer Tab auf der Hauptdomain zeigt danach weiterhin Gebeshuber.

## Zurück

Umgebungsvariable entfernen und neu deployen. Danach melden sich alle wieder einmal neu an und wählen ihren Betrieb; die Subdomains zeigen dann wie die Hauptdomain den Betrieb aus dem Cookie.

## 7. Umzug auf die Produkt-Domain `software112.at` (KAN-221)

Stand 10.12.2026: vorbereitet, **noch nicht umgestellt**. Reihenfolge laut Entscheidung Jörgen (10.12.2026): zuerst das Vercel-Projekt ins Team der OG übertragen (KAN-445), dann die Domain zuordnen. Beim Transfer bleibt die Stammdomain sonst im alten Team.

Adressen nach dem Umzug (Jörgen, 10.12.2026):

| Betrieb | Adresse |
|---|---|
| Anmeldung, Registrierung, Betriebswahl | `software112.at` |
| Weingut Johannes Gebeshuber | `gebeshuber.software112.at` |
| Spaetrot Gebeshuber GmbH | `spaetrot.software112.at` |
| Weingut Richard Zahel (neu) | `zahel.software112.at` |
| Staging | `staging.software112.at` |

### Was der Code dafür braucht

Die Adresse steht an einer Stelle (`src/lib/app/adresse.ts`). Umgestellt wird nur die Umgebung in Vercel (Production), danach Redeploy:

| Variable | Wert | Wirkung |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://software112.at` | Links in Mails (Einladung, Passwort, Benachrichtigung, Newsletter), Rückwege von Stripe und SumUp, QR-Codes |
| `NEXT_PUBLIC_S112_SUBDOMAIN_BASIS` | `software112.at` | Betriebs-Subdomains und gemeinsames Anmelde-Cookie |
| `S112_ALTE_BASIS` | `software112.icp-consultants.at` | Seiten der alten Adresse leiten dauerhaft (308) weiter: Pfad, Abfrage und Subdomain bleiben |
| `NEXT_PUBLIC_BASE_URL` | entfällt | nur noch Rückfall, wenn `NEXT_PUBLIC_APP_URL` fehlt |

- **Weiterleitung:** Sie greift nur für Seiten. `/api` läuft nicht durch den Proxy. Webhooks (Stripe, SumUp, Microsoft) und Cron antworten deshalb weiter unter der alten Adresse, bis sie umgestellt sind. Gedruckte QR-Codes mit der alten Adresse (Weinpass, Behälter) bleiben gültig.
- **Microsoft 365:** Die Anmeldung läuft unter der Basis immer über die Hauptdomain, auch wenn sie auf einer Betriebs-Subdomain gestartet wurde. Entra erlaubt keine Wildcard-Umleitungs-URIs. Je App-Registrierung genügen deshalb zwei Einträge: `https://software112.at/api/auth/m365/callback` und `https://software112.at/api/auth/m365/user/callback`. Die Mandantenverwaltung zeigt die gültigen Adressen an.
- **Alte Domains** bleiben am Projekt, solange die Weiterleitung gebraucht wird. Erst danach die einzelnen CNAMEs bei World4You und die Vercel-Domains abbauen.

### Ablauf der Umstellung

1. Staging: `staging.software112.at` zuordnen, Supabase-Staging (Site URL, Redirect-URLs), E2E und `npm run test:db`.
2. Vercel Production: `software112.at` und `*.software112.at` zuordnen, Wildcard-Zertifikat abwarten und prüfen.
3. Supabase Auth Produktion: Site URL `https://software112.at`, Redirect-URLs `https://software112.at/**` und `https://*.software112.at/**` ergänzen. Die alten Einträge bleiben vorerst. E-Mail-Vorlagen auf feste Adressen prüfen.
4. Variablen wie oben setzen, Redeploy.
5. Subdomain `gebeshuber` am Weingut Johannes Gebeshuber eintragen (Mandantenverwaltung).
6. Stripe: neuen Webhook-Endpunkt `https://software112.at/api/stripe/webhook` zusätzlich anlegen, `STRIPE_WEBHOOK_SECRET` umstellen, alten Endpunkt erst nach einem bestätigten Ereignis entfernen.
7. Microsoft 365 (nur Gebeshuber): Der Betrieb ergänzt die zwei Umleitungs-URIs in Entra. Danach die Abos der Postfächer erneuern (`/api/m365/subscribe`), damit Microsoft an die neue Adresse meldet.
8. Monitor (`docs/Verfuegbarkeit_Monitor.md`), Stripe-Doku und E2E-Adressen nachziehen.

**Rückweg:** Variablen auf die alten Werte, Redeploy. Die alten Domains bleiben bis zur Abnahme unverändert am Projekt.

**Was die Benutzer merken:** Alle melden sich einmal neu an (neue Cookie-Domain) und wählen ihren Betrieb einmal neu. Lesezeichen und installierte Apps (PWA) mit der alten Adresse landen über die Weiterleitung am Ziel. Die App am Handy am besten von der neuen Adresse neu installieren.
