# Microsoft 365 je Betrieb einrichten (Entra ID und Exchange)

Stand 17.12.2026. Gilt für jeden Betrieb, der Outlook (Postfach, Kalender) mit software:112 verbindet.
Die ausführliche Fassung mit Bildschirmwegen steht im Projektplan
`docs/Projektplan_Mandanten-Onboarding_software112.docx`, Kapitel „Microsoft 365: Anpassungen in Entra ID“.
Diese Datei ist die Kurzfassung zum Abhaken.

## Wer macht was

| Schritt | Wer |
|---|---|
| App-Registrierung, Berechtigungen, Administratorzustimmung | Microsoft-365-Administrator des Betriebs |
| Vollzugriff auf gemeinsame Postfächer (office@ …) | Exchange-Administrator des Betriebs |
| Zugangsdaten und Schalter in der Mandantenverwaltung | Plattform-Admin (Hohenstein Partner) |
| Outlook verbinden, gemeinsame Mailbox eintragen | jede Benutzerin, jeder Benutzer selbst |

## 1. App-Registrierung (einmal je Microsoft-Verzeichnis)

1. entra.microsoft.com › Identität › Anwendungen › App-Registrierungen › Neue Registrierung.
2. Authentifizierung › Plattform „Web“ mit beiden Umleitungs-URIs der Hauptadresse
   (werden in der Mandantenverwaltung unter Microsoft 365 angezeigt):
   `<Hauptadresse>/api/auth/m365/callback` und `<Hauptadresse>/api/auth/m365/user/callback`.
3. Zertifikate & Geheimnisse › neuer geheimer Clientschlüssel (Ablaufdatum notieren).
4. Verzeichnis-ID, Client-ID und Geheimnis an den Plattform-Admin, der sie unter
   Admin › Mandanten › Betrieb › Microsoft 365 einträgt.

Mehrere Betriebe im selben Microsoft-Verzeichnis (z. B. Weingut und GmbH derselben Familie) verwenden
dieselbe App-Registrierung. Die Zugangsdaten werden bei jedem Betrieb eingetragen.

## 2. Berechtigungen (Microsoft Graph, delegiert)

| Berechtigung | Wofür |
|---|---|
| offline_access, Mail.ReadWrite, Mail.Send | eigenes Postfach |
| Mail.ReadWrite.Shared, Mail.Send.Shared | gemeinsame Postfächer (office@ …) |
| Calendars.Read | eigener Outlook-Kalender im CRM, Frei/Belegt der Kollegen |
| Calendars.ReadWrite | Termine aus dem CRM in Outlook anlegen und ändern (auch „privat“) |
| Calendars.Read.Shared | Kalender des gemeinsamen Postfachs (office@ …) im CRM |
| User.Read | empfohlen (Name und Adresse des Kontos) |

Danach immer „Administratorzustimmung für <Betrieb> erteilen“ und prüfen, dass jede Zeile den grünen
Haken „Gewährt für …“ zeigt.

## 3. Schalter „Termine in Outlook anlegen und gemeinsamen Kalender spiegeln“

Erst wenn Calendars.ReadWrite **und** Calendars.Read.Shared in Entra gewährt sind, setzt der Plattform-Admin
in der Mandantenverwaltung den Schalter. Vorher nicht: Mit gesetztem Schalter fordert jede Anmeldung beide
Berechtigungen an, und ohne Zustimmung scheitert die Anmeldung aller Benutzer.

## 4. Gemeinsame Postfächer (office@ …)

1. Exchange Admin Center › Empfänger › Postfächer › gemeinsames Postfach › Stellvertretung:
   „Lesen und verwalten (Vollzugriff)“ und „Senden als“ für jede Person einzeln eintragen.
   Eine Gruppe reicht nicht, Graph wertet nur direkte Berechtigungen aus.
2. Jede Person trägt in software:112 unter Nachrichten › Einstellungen die Adresse als gemeinsame Mailbox ein.

Gespiegelt werden der Posteingang und (seit 17.12.2026) der Kalender des gemeinsamen Postfachs. Der Kalender
erscheint bei jeder Person, die das Postfach eingetragen hat, zusammen mit ihrem eigenen. Er braucht
Calendars.Read.Shared, den Schalter aus Schritt 3 und danach einmal „Trennen und neu verbinden“.
Termine aus dem CRM entstehen weiter im eigenen Kalender der Person, nicht im gemeinsamen.

## 5. Alle Benutzer verbinden neu

Nach jeder Änderung an den Berechtigungen und nach dem Setzen des Schalters: Nachrichten › Einstellungen ›
„Trennen“ und danach „Mit Microsoft verbinden“. Die Zustimmung gilt erst für neu ausgestellte Anmeldungen.
Kolleginnen und Kollegen erscheinen im Kalender erst, wenn sie selbst verbunden sind.

## 6. Probe

- Kalender zeigt eigene Outlook-Termine.
- Neuer Termin: „In Outlook anlegen“ ist wählbar, Kollegen stehen zur Auswahl, Frei/Belegt erscheint.
- Privater Termin erscheint in Outlook als „Privat“.
- Mail an office@ erscheint bei allen, die das Postfach eingetragen haben.
- Termin im Kalender von office@ erscheint im CRM-Kalender (Detail: „Kalender von office@…“).

## Häufige Meldungen

| Meldung | Ursache |
|---|---|
| „Termine in Outlook anlegen ist für diesen Betrieb noch nicht freigeschaltet“ | Schalter aus (Schritt 3) |
| „Keine Kollegin/kein Kollege hat bisher ein Outlook-Konto verbunden“ | Kollegen nicht verbunden, oder vor dem 15.12.2026 verbunden (Adresse fehlte): neu verbinden |
| 403 beim gemeinsamen Postfach | .Shared-Berechtigung fehlt oder Vollzugriff nur über eine Gruppe |
| „Der Kalender von office@… wird noch nicht gespiegelt“ | Verbindung stammt von vor der Freigabe: trennen und neu verbinden |
| „Kein Zugriff auf den Kalender von office@…“ | Vollzugriff in Exchange fehlt (Schritt 4) |
| „Neu verbinden nötig“ | Anmeldung abgelaufen oder Berechtigungen geändert (Schritt 5) |
