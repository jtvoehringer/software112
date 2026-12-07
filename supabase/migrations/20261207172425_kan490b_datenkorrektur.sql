-- KAN-490 Teil 2 und KAN-491 (07.12.2026): Datenkorrekturen am Bestand – freigegeben von Jörgen nach Vorschau
--
--   1. Segment „Weinhauer“ → „Winzer“ (Kontakte und Firmen; Entscheidung „überall umbenennen“)
--   2. Landesvorwahl, die im Nummernfeld steht („+43 676 …“, „+66818702865“), in das Vorwahlfeld übernehmen –
--      dieselbe Regel wie telefonFelder() in src/lib/crm/telefon.ts (nur bekannte Vorwahlen, längste zuerst)
--   3. Lead-Firmen sind noch keine Kunden: „Kunde“ entfernen, solange es keinen (nicht stornierten) Verkauf gibt
--   4. Kontakte: Geschlecht (Herr/Frau) aus dem Vornamen, nur bei eindeutigem Namen – dieselbe Liste und Regel wie
--      geschlechtAusVorname() in src/lib/crm/anrede.ts; alle anderen bleiben offen (Liste „Anrede fehlt“)
-- Nicht berührt: der Demo-Betrieb Musterhof (der nächtliche Reset legt seine Daten neu an), Kontakte mit gelöschten
-- Personendaten, bereits gesetzte Werte (geschlecht IS NULL). Regelbasiert, keine festen IDs – auf Staging wirkungsgleich.

-- ── 1. Weinhauer → Winzer ────────────────────────────────────────────────────────────────────────────────────────────
UPDATE public.kontakte SET segment = 'winzer' WHERE segment = 'weinhauer' AND anonymisiert_am IS NULL AND tenant_id <> '33333333-3333-4333-8333-333333333333';
UPDATE public.firmen   SET segment = 'winzer' WHERE segment = 'weinhauer' AND tenant_id <> '33333333-3333-4333-8333-333333333333';

-- ── 2. Landesvorwahl aus dem Nummernfeld ─────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE kan490_vorwahl (c text PRIMARY KEY);
INSERT INTO pg_temp.kan490_vorwahl VALUES ('212'),('216'),('230'),('234'),('248'),('254'),('351'),('352'),('353'),('354'),('355'),('356'),('357'),('358'),('359'),('370'),('371'),('372'),('373'),('374'),('375'),('377'),('380'),('381'),('385'),('386'),('387'),('389'),('420'),('421'),('423'),('506'),('507'),('598'),('673'),('852'),('853'),('855'),('856'),('880'),('886'),('960'),('965'),('966'),('968'),('971'),('972'),('973'),('974'),('977'),('994'),('995'),('20'),('27'),('30'),('31'),('32'),('33'),('34'),('36'),('39'),('40'),('41'),('43'),('44'),('45'),('46'),('47'),('48'),('49'),('51'),('52'),('53'),('54'),('55'),('56'),('57'),('58'),('60'),('61'),('62'),('63'),('64'),('65'),('66'),('81'),('82'),('84'),('86'),('90'),('91'),('92'),('94'),('95'),('98'),('1'),('7');

UPDATE public.kontakte t
   SET telefon_vorwahl = '+' || x.m[1],
       telefon = nullif(btrim(regexp_replace(regexp_replace(x.m[2], '^\s*\(\s*0\s*\)\s*', ''), '^[\s0]+', '')), '')
  FROM (SELECT id, regexp_match(regexp_replace(telefon, '^\s*00', '+'), '^\s*\+\s*(' || (SELECT string_agg(c, '|' ORDER BY length(c) DESC, c) FROM pg_temp.kan490_vorwahl) || ')\s*(.*\d.*)$') m
          FROM public.kontakte WHERE telefon ~ '^\s*(\+|00)' AND tenant_id <> '33333333-3333-4333-8333-333333333333' AND anonymisiert_am IS NULL) x
 WHERE t.id = x.id AND x.m IS NOT NULL;
UPDATE public.kontakte t
   SET mobil_vorwahl = '+' || x.m[1],
       mobil = nullif(btrim(regexp_replace(regexp_replace(x.m[2], '^\s*\(\s*0\s*\)\s*', ''), '^[\s0]+', '')), '')
  FROM (SELECT id, regexp_match(regexp_replace(mobil, '^\s*00', '+'), '^\s*\+\s*(' || (SELECT string_agg(c, '|' ORDER BY length(c) DESC, c) FROM pg_temp.kan490_vorwahl) || ')\s*(.*\d.*)$') m
          FROM public.kontakte WHERE mobil ~ '^\s*(\+|00)' AND tenant_id <> '33333333-3333-4333-8333-333333333333' AND anonymisiert_am IS NULL) x
 WHERE t.id = x.id AND x.m IS NOT NULL;
UPDATE public.firmen t
   SET telefon_vorwahl = '+' || x.m[1],
       telefon = nullif(btrim(regexp_replace(regexp_replace(x.m[2], '^\s*\(\s*0\s*\)\s*', ''), '^[\s0]+', '')), '')
  FROM (SELECT id, regexp_match(regexp_replace(telefon, '^\s*00', '+'), '^\s*\+\s*(' || (SELECT string_agg(c, '|' ORDER BY length(c) DESC, c) FROM pg_temp.kan490_vorwahl) || ')\s*(.*\d.*)$') m
          FROM public.firmen WHERE telefon ~ '^\s*(\+|00)' AND tenant_id <> '33333333-3333-4333-8333-333333333333') x
 WHERE t.id = x.id AND x.m IS NOT NULL;
UPDATE public.firmen t
   SET mobil_vorwahl = '+' || x.m[1],
       mobil = nullif(btrim(regexp_replace(regexp_replace(x.m[2], '^\s*\(\s*0\s*\)\s*', ''), '^[\s0]+', '')), '')
  FROM (SELECT id, regexp_match(regexp_replace(mobil, '^\s*00', '+'), '^\s*\+\s*(' || (SELECT string_agg(c, '|' ORDER BY length(c) DESC, c) FROM pg_temp.kan490_vorwahl) || ')\s*(.*\d.*)$') m
          FROM public.firmen WHERE mobil ~ '^\s*(\+|00)' AND tenant_id <> '33333333-3333-4333-8333-333333333333') x
 WHERE t.id = x.id AND x.m IS NOT NULL;

-- ── 3. Lead-Firmen ohne „Kunde“ ──────────────────────────────────────────────────────────────────────────────────────
UPDATE public.firmen f SET ist_kunde = false
 WHERE f.is_lead AND f.ist_kunde AND f.tenant_id <> '33333333-3333-4333-8333-333333333333'
   AND NOT EXISTS (SELECT 1 FROM public.verkaufsposten v WHERE v.firma_id = f.id AND NOT coalesce(v.storniert, false));

-- ── 4. Herr/Frau aus dem Vornamen ────────────────────────────────────────────────────────────────────────────────────
CREATE TEMP TABLE kan491_namen (n text PRIMARY KEY, g text NOT NULL);
INSERT INTO pg_temp.kan491_namen VALUES
    ('adam','m'),('adolf','m'),('adrian','m'),('albert','m'),('albin','m'),('alexander','m'),('alfons','m'),('alfred','m'),('alois','m'),('anton','m'),('armin','m'),('arno','m'),
    ('arnold','m'),('arthur','m'),('august','m'),('axel','m'),('bastian','m'),('ben','m'),('benedikt','m'),('benjamin','m'),('bernd','m'),('bernhard','m'),('bert','m'),('berthold','m'),
    ('bjoern','m'),('bodo','m'),('boris','m'),('bruno','m'),('burkhard','m'),('carl','m'),('carsten','m'),('christian','m'),('christof','m'),('christoph','m'),('christopher','m'),('claus','m'),
    ('clemens','m'),('constantin','m'),('cornelius','m'),('daniel','m'),('david','m'),('dennis','m'),('detlef','m'),('dieter','m'),('dietmar','m'),('dietrich','m'),('dirk','m'),('dominik','m'),
    ('eberhard','m'),('eckhard','m'),('edgar','m'),('edmund','m'),('eduard','m'),('edwin','m'),('egon','m'),('elias','m'),('elmar','m'),('emanuel','m'),('emil','m'),('engelbert','m'),
    ('erhard','m'),('eric','m'),('erich','m'),('erik','m'),('ernst','m'),('erwin','m'),('eugen','m'),('ewald','m'),('fabian','m'),('felix','m'),('ferdinand','m'),('florian','m'),
    ('frank','m'),('franz','m'),('frederik','m'),('fridolin','m'),('friedrich','m'),('fritz','m'),('georg','m'),('gerald','m'),('gerd','m'),('gerhard','m'),('gernot','m'),('gert','m'),
    ('gottfried','m'),('gregor','m'),('guenter','m'),('guenther','m'),('guido','m'),('gunter','m'),('gunther','m'),('gustav','m'),('hannes','m'),('hans','m'),('harald','m'),('hartmut','m'),
    ('heiko','m'),('heinrich','m'),('heinz','m'),('helmut','m'),('helmuth','m'),('henrik','m'),('herbert','m'),('hermann','m'),('herwig','m'),('holger','m'),('horst','m'),('hubert','m'),
    ('hugo','m'),('ingo','m'),('jakob','m'),('jens','m'),('joachim','m'),('jochen','m'),('joerg','m'),('joergen','m'),('johann','m'),('johannes','m'),('jonas','m'),('jonathan','m'),
    ('josef','m'),('joseph','m'),('juergen','m'),('julian','m'),('julius','m'),('karl','m'),('karlheinz','m'),('kaspar','m'),('kevin','m'),('klaus','m'),('klemens','m'),('konrad','m'),
    ('konstantin','m'),('kurt','m'),('lars','m'),('laurenz','m'),('leander','m'),('leo','m'),('leon','m'),('leonhard','m'),('leopold','m'),('lorenz','m'),('lothar','m'),('ludwig','m'),
    ('lukas','m'),('lutz','m'),('manfred','m'),('manuel','m'),('marc','m'),('marcel','m'),('marco','m'),('marcus','m'),('mario','m'),('marius','m'),('markus','m'),('martin','m'),
    ('mathias','m'),('matthias','m'),('max','m'),('maximilian','m'),('michael','m'),('moritz','m'),('niklas','m'),('nikolaus','m'),('norbert','m'),('olaf','m'),('oliver','m'),('oskar','m'),
    ('oswald','m'),('otmar','m'),('othmar','m'),('otto','m'),('pascal','m'),('patrick','m'),('paul','m'),('peter','m'),('philipp','m'),('philip','m'),('rainer','m'),('ralf','m'),
    ('ralph','m'),('raphael','m'),('reinhard','m'),('reinhold','m'),('richard','m'),('robert','m'),('roland','m'),('rolf','m'),('roman','m'),('rudolf','m'),('rupert','m'),('samuel','m'),
    ('sebastian','m'),('siegfried','m'),('sigmund','m'),('simon','m'),('stefan','m'),('steffen','m'),('stephan','m'),('sven','m'),('theodor','m'),('thomas','m'),('thorsten','m'),('tim','m'),
    ('timo','m'),('tobias','m'),('torsten','m'),('udo','m'),('ulrich','m'),('uwe','m'),('valentin','m'),('viktor','m'),('vinzenz','m'),('volker','m'),('walter','m'),('werner','m'),
    ('wilfried','m'),('wilhelm','m'),('willi','m'),('willibald','m'),('wolfgang','m'),('wolfram','m'),('xaver','m'),('andreas','m'),('andre','m'),('anthony','m'),('antonio','m'),('brian','m'),
    ('bryan','m'),('carlos','m'),('charles','m'),('charlie','m'),('colin','m'),('craig','m'),('darren','m'),('dave','m'),('dean','m'),('derek','m'),('diego','m'),('donald','m'),
    ('douglas','m'),('duncan','m'),('edward','m'),('enrico','m'),('ethan','m'),('fernando','m'),('francesco','m'),('francisco','m'),('frederic','m'),('gary','m'),('geoffrey','m'),('george','m'),
    ('giovanni','m'),('giuseppe','m'),('gordon','m'),('graham','m'),('greg','m'),('gregory','m'),('harry','m'),('henry','m'),('howard','m'),('ian','m'),('ivan','m'),('jack','m'),
    ('jacques','m'),('james','m'),('jason','m'),('jeffrey','m'),('jeremy','m'),('jerome','m'),('joao','m'),('joe','m'),('joel','m'),('john','m'),('jon','m'),('jorge','m'),
    ('jose','m'),('juan','m'),('justin','m'),('keith','m'),('kenneth','m'),('laurent','m'),('lorenzo','m'),('louis','m'),('luigi','m'),('luis','m'),('malcolm','m'),('mark','m'),
    ('matteo','m'),('matthew','m'),('maurice','m'),('miguel','m'),('mike','m'),('neil','m'),('nicolas','m'),('nigel','m'),('pablo','m'),('paolo','m'),('pedro','m'),('pierre','m'),
    ('rafael','m'),('raymond','m'),('ricardo','m'),('roberto','m'),('rodrigo','m'),('roger','m'),('ronald','m'),('russell','m'),('ryan','m'),('scott','m'),('sean','m'),('sergio','m'),
    ('stephen','m'),('steve','m'),('steven','m'),('stuart','m'),('terence','m'),('thierry','m'),('timothy','m'),('trevor','m'),('victor','m'),('vincent','m'),('wayne','m'),('william','m'),
    ('xavier','m'),('yves','m'),('istvan','m'),('janos','m'),('laszlo','m'),('zoltan','m'),('gabor','m'),('tamas','m'),('attila','m'),('ferenc','m'),('jiri','m'),('pavel','m'),
    ('petr','m'),('tomas','m'),('vaclav','m'),('zdenek','m'),('milan','m'),('miroslav','m'),('jaroslav','m'),('marek','m'),('piotr','m'),('pawel','m'),('krzysztof','m'),('tomasz','m'),
    ('andrzej','m'),('wojciech','m'),('dragan','m'),('goran','m'),('zoran','m'),('marko','m'),('darko','m'),('igor','m'),('oleg','m'),('sergej','m'),('wladimir','m'),('vladimir','m'),
    ('dimitri','m'),('mehmet','m'),('mustafa','m'),('ahmet','m'),('ali','m'),('hasan','m'),('hussein','m'),('mohammed','m'),('mohamed','m'),('muhammad','m'),('ibrahim','m'),('omar','m'),
    ('yusuf','m'),
    ('adelheid','w'),('agnes','w'),('alexandra','w'),('alice','w'),('alina','w'),('amelie','w'),('angela','w'),('angelika','w'),('anita','w'),('anja','w'),('anke','w'),('anna','w'),
    ('annemarie','w'),('annette','w'),('antonia','w'),('astrid','w'),('barbara','w'),('beate','w'),('beatrix','w'),('bettina','w'),('bianca','w'),('birgit','w'),('brigitta','w'),('brigitte','w'),
    ('britta','w'),('carina','w'),('carmen','w'),('carola','w'),('caroline','w'),('cathrin','w'),('charlotte','w'),('christa','w'),('christiane','w'),('christina','w'),('christine','w'),('claudia','w'),
    ('clara','w'),('cornelia','w'),('dagmar','w'),('daniela','w'),('diana','w'),('doris','w'),('dorothea','w'),('edith','w'),('elfriede','w'),('elisabeth','w'),('elke','w'),('ella','w'),
    ('ellen','w'),('elsa','w'),('else','w'),('emilia','w'),('emma','w'),('erika','w'),('erna','w'),('esther','w'),('eva','w'),('evelyn','w'),('franziska','w'),('frieda','w'),
    ('friederike','w'),('gabriela','w'),('gerda','w'),('gerlinde','w'),('gertrud','w'),('gertrude','w'),('gisela','w'),('gudrun','w'),('hanna','w'),('hannah','w'),('hannelore','w'),('hedwig','w'),
    ('heidemarie','w'),('heidi','w'),('heike','w'),('helene','w'),('helga','w'),('henriette','w'),('hermine','w'),('hilde','w'),('hildegard','w'),('ida','w'),('ilona','w'),('ilse','w'),
    ('ina','w'),('ines','w'),('inge','w'),('ingeborg','w'),('ingrid','w'),('irene','w'),('iris','w'),('irmgard','w'),('isabel','w'),('isabella','w'),('isabelle','w'),('jacqueline','w'),
    ('jana','w'),('jasmin','w'),('jennifer','w'),('jessica','w'),('johanna','w'),('josefine','w'),('judith','w'),('julia','w'),('juliane','w'),('jutta','w'),('karin','w'),('karolina','w'),
    ('katharina','w'),('kathrin','w'),('katja','w'),('katrin','w'),('kerstin','w'),('klara','w'),('kristina','w'),('larissa','w'),('laura','w'),('lea','w'),('lena','w'),('leonie','w'),
    ('liane','w'),('lieselotte','w'),('lina','w'),('linda','w'),('lisa','w'),('lotte','w'),('luise','w'),('lydia','w'),('magdalena','w'),('maja','w'),('manuela','w'),('margarete','w'),
    ('margarethe','w'),('margit','w'),('margot','w'),('margret','w'),('maria','w'),('marianne','w'),('marie','w'),('marina','w'),('marion','w'),('marlene','w'),('marlies','w'),('martha','w'),
    ('martina','w'),('mathilde','w'),('melanie','w'),('michaela','w'),('miriam','w'),('monika','w'),('nadine','w'),('nadja','w'),('natalie','w'),('natascha','w'),('nicole','w'),('nina','w'),
    ('nora','w'),('olga','w'),('ottilie','w'),('patricia','w'),('paula','w'),('petra','w'),('pia','w'),('ramona','w'),('rebecca','w'),('regina','w'),('renate','w'),('rita','w'),
    ('rosa','w'),('rosemarie','w'),('roswitha','w'),('ruth','w'),('sabine','w'),('sabrina','w'),('sandra','w'),('sara','w'),('sarah','w'),('silke','w'),('silvia','w'),('sonja','w'),
    ('sophia','w'),('sophie','w'),('stefanie','w'),('stephanie','w'),('susanne','w'),('svenja','w'),('sylvia','w'),('tamara','w'),('tanja','w'),('theresa','w'),('therese','w'),('theresia','w'),
    ('tina','w'),('ulla','w'),('ulrike','w'),('ursula','w'),('ute','w'),('valentina','w'),('valerie','w'),('vanessa','w'),('vera','w'),('verena','w'),('veronika','w'),('victoria','w'),
    ('viktoria','w'),('viola','w'),('waltraud','w'),('wilma','w'),('yvonne','w'),('abigail','w'),('alison','w'),('amanda','w'),('amy','w'),('ann','w'),('anne','w'),('beatrice','w'),
    ('bridget','w'),('catherine','w'),('celine','w'),('chantal','w'),('chloe','w'),('clare','w'),('claire','w'),('deborah','w'),('denise','w'),('diane','w'),('donna','w'),('dorothy','w'),
    ('eileen','w'),('eleanor','w'),('elena','w'),('elizabeth','w'),('emily','w'),('fiona','w'),('florence','w'),('frances','w'),('francesca','w'),('gillian','w'),('giulia','w'),('grace','w'),
    ('helen','w'),('irina','w'),('jane','w'),('janet','w'),('jeanne','w'),('joanna','w'),('josephine','w'),('joyce','w'),('julie','w'),('karen','w'),('kate','w'),('katherine','w'),
    ('kathleen','w'),('laetitia','w'),('louise','w'),('lucia','w'),('lucy','w'),('lynn','w'),('madeleine','w'),('margaret','w'),('marguerite','w'),('mary','w'),('maureen','w'),('megan','w'),
    ('melissa','w'),('michelle','w'),('monique','w'),('nancy','w'),('natalia','w'),('olivia','w'),('pamela','w'),('paola','w'),('pauline','w'),('rachel','w'),('rosalind','w'),('rose','w'),
    ('sally','w'),('samantha','w'),('sharon','w'),('sheila','w'),('shirley','w'),('sofia','w'),('susan','w'),('sylvie','w'),('teresa','w'),('tracy','w'),('veronica','w'),('virginie','w'),
    ('wendy','w'),('zoe','w'),('agnieszka','w'),('aleksandra','w'),('ewa','w'),('katarzyna','w'),('malgorzata','w'),('magda','w'),('zofia','w'),('jelena','w'),('svetlana','w'),('tatjana','w'),
    ('ludmila','w'),('olena','w'),('oksana','w'),('eszter','w'),('zsuzsanna','w'),('ildiko','w'),('katalin','w'),('erzsebet','w'),('jitka','w'),('hana','w'),('ivana','w'),('lenka','w'),
    ('zuzana','w'),('ayse','w'),('fatma','w'),('emine','w'),('hatice','w'),('zeynep','w'),('elif','w'),('fatima','w'),('aisha','w'),('leila','w');
-- Schreibweisen ohne Umschreibung des Umlauts (wie OHNE_UMLAUT in anrede.ts)
INSERT INTO pg_temp.kan491_namen VALUES ('jurgen','m'),('jorg','m'),('jorgen','m'),('gunter','m'),('gunther','m'),('bjorn','m') ON CONFLICT DO NOTHING;

UPDATE public.kontakte k SET geschlecht = n.g
  FROM (SELECT id, btrim(coalesce(vorname, '')) roh,
               split_part(regexp_replace(translate(replace(replace(replace(replace(lower(btrim(coalesce(vorname, ''))), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
                 'áàâãåéèêëíìîïóòôõúùûçñšžčćřěýł', 'aaaaaeeeeiiiiooooouuucnszccreyl'), '[[:space:]-]+', ' ', 'g'), ' ', 1) erster
          FROM public.kontakte
         WHERE geschlecht IS NULL AND anonymisiert_am IS NULL AND tenant_id <> '33333333-3333-4333-8333-333333333333') x
  JOIN pg_temp.kan491_namen n ON n.n = x.erster
 WHERE k.id = x.id
   AND x.roh <> ''
   AND x.roh !~* '[&/+,;()]|\mund\M|\mand\M|\mu\.|\mfam(ilie)?\M|\mfa\.'
   AND length(x.erster) >= 2 AND position('.' in x.erster) = 0;

DROP TABLE pg_temp.kan490_vorwahl;
DROP TABLE pg_temp.kan491_namen;
