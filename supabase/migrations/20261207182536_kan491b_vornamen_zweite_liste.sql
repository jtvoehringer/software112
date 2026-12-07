-- KAN-491 (07.12.2026): Herr/Frau aus dem Vornamen – zweite Liste
--
-- 339 männliche und 266 weibliche Vornamen, eingestuft von Claude, freigegeben von Jörgen („Vornamen-Liste: OK,
-- Vorschläge übernehmen“). Dieselbe Regel wie geschlechtAusVorname() in src/lib/crm/anrede.ts und wie Abschnitt 4 der
-- Migration kan490b_datenkorrektur; die Namen stehen seither auch in den Listen im Code. Nur wo noch nichts gesetzt ist
-- (geschlecht IS NULL); nicht berührt: der Demo-Betrieb Musterhof und Kontakte mit gelöschten Personendaten.

CREATE TEMP TABLE kan491_namen (n text PRIMARY KEY, g text NOT NULL);
INSERT INTO pg_temp.kan491_namen VALUES
    ('aaron','m'),('achim','m'),('adriaan','m'),('adriano','m'),('adrien','m'),('alan','m'),('alban','m'),('alberto','m'),('albrecht','m'),('aldo','m'),('aleksandar','m'),('aleksandr','m'),
    ('alessandro','m'),('alexey','m'),('alfredo','m'),('aloys','m'),('alwin','m'),('ambrosius','m'),('andor','m'),('andras','m'),('andrei','m'),('andrej','m'),('andrew','m'),('andrey','m'),
    ('arne','m'),('arnulf','m'),('arpad','m'),('artur','m'),('arun','m'),('bart','m'),('benedetto','m'),('benno','m'),('bernard','m'),('bernulf','m'),('bill','m'),('billy','m'),
    ('bogdan','m'),('borislav','m'),('brad','m'),('bram','m'),('branislav','m'),('bruce','m'),('calvin','m'),('carlheinz','m'),('carlo','m'),('cesare','m'),('christophe','m'),('claudio','m'),
    ('claudius','m'),('cliff','m'),('clinton','m'),('csaba','m'),('csongor','m'),('damian','m'),('damien','m'),('damir','m'),('dan','m'),('dariusz','m'),('darrel','m'),('davor','m'),
    ('denis','m'),('deryck','m'),('dierk','m'),('diethard','m'),('dimitar','m'),('dimitry','m'),('dino','m'),('dmytro','m'),('domenico','m'),('dominic','m'),('don','m'),('dorian','m'),
    ('doug','m'),('dustin','m'),('eberhardt','m'),('eckhardt','m'),('ed','m'),('eddy','m'),('edi','m'),('edouard','m'),('ekkehard','m'),('elio','m'),('elmer','m'),('emilio','m'),
    ('emmanuel','m'),('emmerich','m'),('ennio','m'),('enno','m'),('enzo','m'),('erkan','m'),('ernest','m'),('erwann','m'),('eugene','m'),('eyvind','m'),('fabio','m'),('filippo','m'),
    ('finn','m'),('flavio','m'),('florent','m'),('franco','m'),('francois','m'),('franklin','m'),('fred','m'),('frederick','m'),('fredi','m'),('gabe','m'),('gabriel','m'),('ganesh','m'),
    ('georgi','m'),('gerard','m'),('gerfried','m'),('gerhart','m'),('gerold','m'),('geza','m'),('gianni','m'),('giorgio','m'),('giorgos','m'),('goswin','m'),('gregg','m'),('grigory','m'),
    ('grzegorz','m'),('gunnar','m'),('guntram','m'),('gustaaf','m'),('guy','m'),('hanns','m'),('hansgeorg','m'),('hansi','m'),('hansjoerg','m'),('hansruedi','m'),('hardy','m'),('harold','m'),
    ('harro','m'),('hartmuth','m'),('heimo','m'),('hein','m'),('heiner','m'),('heino','m'),('hellmut','m'),('helwig','m'),('henk','m'),('henning','m'),('henri','m'),('heribert','m'),
    ('herman','m'),('herward','m'),('hideo','m'),('hidetoshi','m'),('hiroshi','m'),('hubertus','m'),('ilija','m'),('ingomar','m'),('jacek','m'),('jagdish','m'),('janusz','m'),('jaroslaw','m'),
    ('jasper','m'),('jef','m'),('jeff','m'),('jeffery','m'),('jeremias','m'),('jerry','m'),('jerzy','m'),('jim','m'),('joey','m'),('johan','m'),('josh','m'),('jost','m'),
    ('juerg','m'),('juha','m'),('jukka','m'),('julio','m'),('jure','m'),('karel','m'),('karim','m'),('karoly','m'),('karsten','m'),('kazuyoshi','m'),('kelvin','m'),('kenji','m'),
    ('kenny','m'),('khaled','m'),('kirill','m'),('kirk','m'),('knut','m'),('ladislaus','m'),('lawrence','m'),('lennart','m'),('leonard','m'),('leonidas','m'),('lester','m'),('leszek','m'),
    ('levi','m'),('liam','m'),('lubos','m'),('lucas','m'),('ludovic','m'),('luitpold','m'),('lukasz','m'),('luke','m'),('maarten','m'),('magnus','m'),('marcin','m'),('marinus','m'),
    ('mariusz','m'),('martino','m'),('mateusz','m'),('matt','m'),('matthieu','m'),('matthijs','m'),('mattias','m'),('maxim','m'),('meinhard','m'),('meinrad','m'),('melvyn','m'),('michal','m'),
    ('michel','m'),('mikhail','m'),('milton','m'),('mircea','m'),('mirko','m'),('nelson','m'),('nick','m'),('nikolas','m'),('nils','m'),('noah','m'),('ole','m'),('olivier','m'),
    ('ortwin','m'),('osamu','m'),('oswin','m'),('patrik','m'),('pepe','m'),('per','m'),('petrus','m'),('phil','m'),('philippe','m'),('radu','m'),('rafal','m'),('raimund','m'),
    ('rajeev','m'),('rakesh','m'),('randolf','m'),('rasmus','m'),('raymund','m'),('reimar','m'),('reimund','m'),('reiner','m'),('reinier','m'),('rene','m'),('rick','m'),('rigobert','m'),
    ('rinaldo','m'),('ron','m'),('ronny','m'),('rudi','m'),('rudy','m'),('ruediger','m'),('rufus','m'),('ryszard','m'),('salvatore','m'),('samir','m'),('sandro','m'),('sanjay','m'),
    ('satoshi','m'),('saturnin','m'),('sebastien','m'),('sepp','m'),('serge','m'),('sergey','m'),('severin','m'),('severino','m'),('shawn','m'),('sieghard','m'),('siegmund','m'),('sigfried','m'),
    ('sigurd','m'),('silvan','m'),('silvester','m'),('soenke','m'),('spencer','m'),('stan','m'),('stepan','m'),('stephane','m'),('stylianos','m'),('swen','m'),('takashi','m'),('tatsuo','m'),
    ('ted','m'),('theo','m'),('theodore','m'),('thilo','m'),('thore','m'),('tibor','m'),('till','m'),('tilo','m'),('tino','m'),('todd','m'),('tolga','m'),('tom','m'),
    ('tomislav','m'),('tommaso','m'),('tommy','m'),('tony','m'),('toshiyuki','m'),('tsuyoshi','m'),('tyler','m'),('ueli','m'),('uldis','m'),('ulf','m'),('urs','m'),('vasyl','m'),
    ('veit','m'),('vikram','m'),('vito','m'),('vitus','m'),('vladislav','m'),('vojtech','m'),('waldemar','m'),('walther','m'),('wendelin','m'),('wieslaw','m'),('wilfred','m'),('will','m'),
    ('willem','m'),('willy','m'),('winfried','m'),('wladislaw','m'),('wlodzimierz','m'),('wolf','m'),('wulf','m'),('yohan','m'),('yoshio','m'),('yuri','m'),('yutaka','m'),('zbigniew','m'),
    ('zenon','m'),('zivojin','m'),('zsolt','m'),
    ('abelina','w'),('adele','w'),('adeline','w'),('aileen','w'),('akiko','w'),('aldona','w'),('alessandra','w'),('alexandria','w'),('anca','w'),('aneliese','w'),('anett','w'),('anette','w'),
    ('angelina','w'),('anissa','w'),('annabella','w'),('anneliese','w'),('anni','w'),('annie','w'),('annika','w'),('anny','w'),('antje','w'),('audrey','w'),('aurelia','w'),('aurelie','w'),
    ('ava','w'),('aylin','w'),('baerbel','w'),('bea','w'),('belinda','w'),('bernadette','w'),('berta','w'),('betty','w'),('beverley','w'),('beverly','w'),('brenda','w'),('brunhilde','w'),
    ('cajsa','w'),('carla','w'),('carlota','w'),('carmelita','w'),('carolin','w'),('carolina','w'),('carrie','w'),('cassandra','w'),('catherina','w'),('cathy','w'),('catrin','w'),('cecile','w'),
    ('cecilia','w'),('chiara','w'),('christel','w'),('christl','w'),('christy','w'),('cindy','w'),('constanza','w'),('corina','w'),('cosima','w'),('cristina','w'),('cynthia','w'),('daisy','w'),
    ('daria','w'),('darya','w'),('dilek','w'),('dora','w'),('doreen','w'),('dorli','w'),('dorothee','w'),('edelgard','w'),('edeltraud','w'),('edit','w'),('edna','w'),('eleni','w'),
    ('eleonore','w'),('elfi','w'),('elin','w'),('elizabeta','w'),('ellena','w'),('elvira','w'),('elyse','w'),('emilie','w'),('emmi','w'),('enikoe','w'),('erica','w'),('erin','w'),
    ('ernestine','w'),('evangeline','w'),('evelin','w'),('eveline','w'),('evelyne','w'),('fanny','w'),('faye','w'),('felicia','w'),('felicitas','w'),('filomena','w'),('florentine','w'),('francoise','w'),
    ('franka','w'),('gabi','w'),('gabriella','w'),('gaby','w'),('galina','w'),('genowefa','w'),('georgeta','w'),('georgia','w'),('gerta','w'),('gerti','w'),('gertraud','w'),('gilda','w'),
    ('gina','w'),('giuliana','w'),('gloria','w'),('grazyna','w'),('grete','w'),('greti','w'),('gundi','w'),('gunilla','w'),('hadwig','w'),('heather','w'),('heide','w'),('helena','w'),
    ('hella','w'),('helma','w'),('herma','w'),('herta','w'),('hertha','w'),('hilda','w'),('ilka','w'),('ilze','w'),('inger','w'),('irena','w'),('irma','w'),('irmi','w'),
    ('irmingard','w'),('irmtraud','w'),('isabell','w'),('isolde','w'),('ivona','w'),('ivy','w'),('izabela','w'),('jacklyn','w'),('jade','w'),('janice','w'),('janina','w'),('janine','w'),
    ('jaqueline','w'),('jasmine','w'),('jeanette','w'),('jeannette','w'),('jeannie','w'),('jenny','w'),('joelle','w'),('jolanta','w'),('judit','w'),('juliana','w'),('juliette','w'),('june','w'),
    ('kara','w'),('karina','w'),('karla','w'),('karyn','w'),('katarina','w'),('kathi','w'),('kendra','w'),('kimberly','w'),('kirsten','w'),('kirstin','w'),('kitty','w'),('klaudia','w'),
    ('krista','w'),('kristen','w'),('kristin','w'),('krystina','w'),('krystyna','w'),('ksenia','w'),('laureen','w'),('leena','w'),('liana','w'),('lilli','w'),('lorena','w'),('ludmilla','w'),
    ('luzia','w'),('madeline','w'),('magdalene','w'),('maggie','w'),('mandy','w'),('margaretha','w'),('margarita','w'),('margreth','w'),('mariella','w'),('marietta','w'),('marija','w'),('marilen','w'),
    ('maryna','w'),('maya','w'),('melisa','w'),('melitta','w'),('mia','w'),('mila','w'),('milica','w'),('mina','w'),('mirela','w'),('mirijam','w'),('mirjam','w'),('mirka','w'),
    ('monica','w'),('natalija','w'),('nathalie','w'),('norma','w'),('pascaline','w'),('patrizia','w'),('pavla','w'),('phyllis','w'),('piroska','w'),('prisca','w'),('regine','w'),('rena','w'),
    ('renata','w'),('renee','w'),('ricarda','w'),('richarda','w'),('romana','w'),('rosana','w'),('rosemary','w'),('sabina','w'),('sandrine','w'),('sanela','w'),('sayumi','w'),('shirin','w'),
    ('sibylle','w'),('sieglinde','w'),('siegrid','w'),('sigrid','w'),('sigrun','w'),('silja','w'),('silvie','w'),('silvija','w'),('siobhan','w'),('sissi','w'),('sissy','w'),('sonia','w'),
    ('soraya','w'),('steffi','w'),('susanna','w'),('susi','w'),('sybille','w'),('szilvia','w'),('tara','w'),('thekla','w'),('theres','w'),('tineke','w'),('traude','w'),('trixie','w'),
    ('tzvetana','w'),('ulrica','w'),('ursi','w'),('uschi','w'),('uta','w'),('violet','w'),('visnja','w'),('wakako','w'),('wera','w'),('yana','w'),('yasmin','w'),('zita','w'),
    ('zsuzsanne','w'),('zumreta','w');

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

DROP TABLE pg_temp.kan491_namen;
