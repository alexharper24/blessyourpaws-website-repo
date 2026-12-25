-- 2026-12-25. Breeds become the editor's fifth file (docs/editor-v2-build.md, step 2).
--
-- The CHECK on records.file cannot be altered, so the table is rebuilt with every row as it is.
-- Then the breeds go in, each litter names its breed by slug, and each parent says whether they
-- are active and whether they are an outside stud. Bip Finch is, as his story on the site says.
-- json_set appends new keys at the END of the doc, which is where data/adults.json has them.
--
-- Every write is guarded, so a second run changes nothing. The site's generator reads a breed by
-- name or slug and treats the parent fields as optional, so it builds before and after this.
DROP TABLE IF EXISTS records_new;
CREATE TABLE records_new (
  file        TEXT NOT NULL CHECK (file IN ('puppies','litters','adults','reviews','breeds')),
  key         TEXT NOT NULL,
  doc         TEXT NOT NULL,
  sort_order  INTEGER NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT NOT NULL,
  PRIMARY KEY (file, key)
);
INSERT INTO records_new (file, key, doc, sort_order, version, updated_at, updated_by)
SELECT file, key, doc, sort_order, version, updated_at, updated_by FROM records;
DROP TABLE records;
ALTER TABLE records_new RENAME TO records;

INSERT OR IGNORE INTO records (file, key, doc, sort_order, version, updated_at, updated_by)
VALUES ('breeds', 'munchkin-bernedoodle', '{"slug":"munchkin-bernedoodle","name":"Munchkin Bernedoodle","plural":"Munchkin Bernedoodles","status":"active","mix":["Mini Multi Gen Bernedoodle","Cavalier King Charles Spaniel"],"price":2060,"cash_price":2000,"deposit":500,"kit":["Vaccination and health record","Examination by our vet","Microchipped","Signed health guarantee","Small bag of the food they know","Collar and leash","A blanket","Toys"],"intro":"A small, sweet Bernedoodle and Cavalier cross.","photo":"eden-01","contact":"hope","page":"puppies","guides":{"about":"what-is-a-munchkin-bernedoodle","size":"munchkin-bernedoodle-size","compare":"munchkin-vs-mini-bernedoodle","colors":"bernedoodle-colors","shedding":"bernedoodle-shedding","temperament":"bernedoodle-lifespan-temperament","price":"munchkin-bernedoodle-price"}}', 0, 1, '2026-12-25T15:17:08Z', 'migration');
INSERT OR IGNORE INTO records (file, key, doc, sort_order, version, updated_at, updated_by)
VALUES ('breeds', 'havapoo', '{"slug":"havapoo","name":"Havapoo","plural":"Havapoos","status":"hidden","mix":["Havanese","Miniature Poodle"],"price":null,"cash_price":null,"deposit":null,"kit":[],"intro":"","photo":null,"contact":null,"page":null,"guides":{}}', 1, 1, '2026-12-25T15:17:08Z', 'migration');
INSERT OR IGNORE INTO records (file, key, doc, sort_order, version, updated_at, updated_by)
VALUES ('breeds', 'doberman-pinscher', '{"slug":"doberman-pinscher","name":"Doberman Pinscher","plural":"Doberman Pinschers","status":"hidden","mix":[],"price":2200,"cash_price":null,"deposit":500,"kit":["AKC registration","One year genetic health guarantee","Vaccination and health record","Vet exam and report","Microchipped","Tail docked","Dew claws removed","Small bag of food","A toy","A blanket"],"intro":"Loyal Dobermans from our health-tested dam Mira.","photo":"griffin-01","contact":"joy","page":"dobermans","guides":{}}', 2, 1, '2026-12-25T15:17:08Z', 'migration');

UPDATE records SET doc = json_set(doc, '$.breed', 'munchkin-bernedoodle'),
       version = version + 1, updated_at = '2026-12-25T15:17:08Z', updated_by = 'migration'
 WHERE file = 'litters' AND json_extract(doc, '$.breed') = 'Munchkin Bernedoodle';

UPDATE records SET doc = json_set(doc, '$.status', 'active', '$.outside_stud', json(CASE key WHEN 'bip-finch' THEN 'true' ELSE 'false' END)),
       version = version + 1, updated_at = '2026-12-25T15:17:08Z', updated_by = 'migration'
 WHERE file = 'adults' AND json_extract(doc, '$.status') IS NULL;

INSERT INTO audit (file, key, action, detail, actor, created_at)
SELECT NULL, NULL, 'migration', '002-breeds: breeds table rows, litter breed by slug, parent status and outside stud', 'migration', '2026-12-25T15:17:08Z'
 WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action = 'migration' AND detail = '002-breeds: breeds table rows, litter breed by slug, parent status and outside stud');
