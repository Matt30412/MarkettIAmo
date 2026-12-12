-- Dati iniziali: area pilota Monte di Procida / Bacoli (raggio ~10 km).
-- Fonte: docs/analisi-area-monte-di-procida-bacoli.md. Coordinate da OpenStreetMap
-- (© OpenStreetMap contributors, licenza ODbL) e indirizzi da elenchi pubblici.
-- Solo catene con volantino digitale; gli indipendenti restano fuori dall'MVP.
-- Nessun prezzo qui: le offerte arrivano solo dalla pipeline, con il link alla fonte.

insert into public.catene (id, nome, sito, pagina_volantini) values
  ('conad',   'Conad',            'https://www.conad.it',   'https://www.conad.it/ricerca-negozi'),
  ('deco',    'Decò',             null,                     null),
  ('crai',    'Crai',             'https://crai.it',        'https://crai.it/negozi-e-volantini'),
  ('despar',  'Despar (Vibian)',  'https://www.despar.it',  null),
  ('md',      'MD',               'https://www.mdspa.it',   'https://www.mdspa.it/volantino'),
  ('dok',     'DOK',              null,                     null),
  ('sisa',    'Sisa',             null,                     null),
  ('sigma',   'Sigma',            null,                     null),
  ('famila',  'Famila',           null,                     null),
  ('ete',     'Etè',              null,                     null),
  ('ennesi',  'Ennesi',           null,                     null),
  ('sole365', 'Sole 365',         'https://www.sole365.it', null);

-- Crai e Conad fanno il volantino per singolo negozio: una zona per negozio, creata dal connettore.
-- MD, Decò e Despar per area: per ora una zona unica "Campi Flegrei".
insert into public.zone_volantino (catena_id, nome) values
  ('md', 'Campi Flegrei'), ('deco', 'Campi Flegrei'), ('despar', 'Campi Flegrei'),
  ('dok', 'Campi Flegrei'), ('sisa', 'Campi Flegrei'), ('sigma', 'Campi Flegrei'),
  ('famila', 'Campi Flegrei'), ('ete', 'Campi Flegrei'), ('ennesi', 'Campi Flegrei'),
  ('sole365', 'Campi Flegrei');

with dati (catena_id, nome, indirizzo, comune, lat, lng, fonte, id_esterno) as (values
  -- Entro 3 km
  ('crai',   'Crai Extra F.lli Scotto', 'Via Cappella 581',            'Monte di Procida', 40.80616, 14.05395, 'sito_catena',   'crai-6240'),
  ('md',     'MD Cappella',             null,                          'Monte di Procida', 40.80292, 14.05872, 'openstreetmap', 'osm-md-cappella'),
  ('deco',   'Decò Bacoli',             'Via Mercato di Sabato 318',   'Bacoli',           40.80442, 14.05840, 'openstreetmap', 'osm-deco-mercato-sabato'),
  ('despar', 'Despar Vibian Olimpico',  'Viale Olimpico 61',           'Bacoli',           40.79771, 14.06498, 'openstreetmap', 'osm-vibian-olimpico'),
  ('crai',   'Crai Lungolago',          'Via Lungolago 58',            'Bacoli',           40.79638, 14.07365, 'openstreetmap', 'osm-crai-lungolago'),
  ('crai',   'Cuor di Crai Fusaro',     'Via Ottaviano Augusto 59',    'Bacoli',           40.81793, 14.06168, 'openstreetmap', 'osm-crai-fusaro'),
  ('despar', 'Despar Vibian Miseno',    'Via Miseno 16',               'Bacoli',           40.79284, 14.07832, 'openstreetmap', 'osm-vibian-miseno'),
  ('despar', 'Despar Vibian Roma',      'Via Roma 148-150',            'Bacoli',           40.80174, 14.07967, 'openstreetmap', 'osm-vibian-roma'),
  -- 3-7 km
  ('despar', 'Vibian Cuma',             'Via Cuma 119',                'Bacoli',           40.83134, 14.05477, 'openstreetmap', 'osm-vibian-cuma'),
  ('deco',   'Decò Virgilio',           'Via Virgilio 2',              'Pozzuoli',         40.83282, 14.09417, 'openstreetmap', 'osm-deco-virgilio'),
  ('md',     'MD Licola',               null,                          'Pozzuoli',         40.84592, 14.07205, 'openstreetmap', 'osm-md-licola'),
  ('sisa',   'Sisa Arco Felice',        null,                          'Pozzuoli',         40.84178, 14.09100, 'openstreetmap', 'osm-sisa-arcofelice'),
  ('dok',    'DOK Domitiana',           'Via Domitiana 90',            'Pozzuoli',         40.84012, 14.09437, 'openstreetmap', 'osm-dok-domitiana'),
  ('md',     'MD Arco Felice',          null,                          'Pozzuoli',         40.84482, 14.09002, 'openstreetmap', 'osm-md-arcofelice'),
  ('despar', 'Vibian Licola',           'Via Cuma-Licola',             'Pozzuoli',         40.85445, 14.06178, 'openstreetmap', 'osm-vibian-licola'),
  ('deco',   'Decò De Fraja',           'Via Giovanni de Fraja 12',    'Pozzuoli',         40.82324, 14.12116, 'openstreetmap', 'osm-deco-defraja'),
  ('conad',  'Conad Pozzuoli 1',        null,                          'Pozzuoli',         40.83008, 14.11965, 'openstreetmap', 'osm-conad-1'),
  ('conad',  'Conad Pozzuoli 2',        null,                          'Pozzuoli',         40.83579, 14.11597, 'openstreetmap', 'osm-conad-2'),
  -- 7-10 km
  ('dok',    'DOK Pozzuoli',            null,                          'Pozzuoli',         40.82991, 14.12169, 'openstreetmap', 'osm-dok-pozzuoli'),
  ('conad',  'TS Conad',                'Via Vecchia San Gennaro 38',  'Pozzuoli',         40.82444, 14.12670, 'openstreetmap', 'osm-conad-sangennaro'),
  ('conad',  'Conad Corso Umberto',     'Corso Umberto I 153/A',       'Pozzuoli',         40.82138, 14.13304, 'openstreetmap', 'osm-conad-umberto'),
  ('md',     'MD Monterusciello',       'Via Ottone Rosai',            'Pozzuoli',         40.86129, 14.08333, 'openstreetmap', 'osm-md-rosai'),
  ('sisa',   'Sisa Monterusciello',     'Via Giuseppe Pagano',         'Pozzuoli',         40.86492, 14.07467, 'openstreetmap', 'osm-sisa-pagano'),
  ('sigma',  'Sigma Licola',            null,                          'Pozzuoli',         40.86922, 14.06143, 'openstreetmap', 'osm-sigma-licola'),
  ('deco',   'Decò Monterusciello',     null,                          'Pozzuoli',         40.87233, 14.09733, 'openstreetmap', 'osm-deco-monterusciello'),
  ('md',     'MD Pozzuoli nord',        null,                          'Pozzuoli',         40.87560, 14.09050, 'openstreetmap', 'osm-md-nord'),
  ('md',     'MD Pozzuoli est',         null,                          'Pozzuoli',         40.86188, 14.12245, 'openstreetmap', 'osm-md-est'),
  ('conad',  'Conad San Nullo',         'Via San Nullo 181',           'Giugliano in Campania', 40.88236, 14.07824, 'openstreetmap', 'osm-conad-sannullo')
)
insert into public.negozi (catena_id, zona_volantino_id, nome, indirizzo, comune, posizione, fonte_anagrafica, id_esterno)
select d.catena_id, z.id, d.nome, d.indirizzo, d.comune,
       st_setsrid(st_makepoint(d.lng, d.lat), 4326)::geography, d.fonte, d.id_esterno
from dati d
left join public.zone_volantino z on z.catena_id = d.catena_id and z.nome = 'Campi Flegrei';

insert into public.gruppi (nome, unita) values
  ('Pasta di semola', 'kg'), ('Passata di pomodoro', 'kg'), ('Latte intero', 'l'),
  ('Olio extravergine', 'l'), ('Caffè macinato', 'kg'), ('Tonno all''olio', 'kg'),
  ('Mozzarella', 'kg'), ('Uova', 'pz'), ('Biscotti frollini', 'kg'), ('Acqua minerale', 'l');
