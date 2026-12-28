-- The predefined categories.
--
-- They are a migration and not a seed script on purpose. A migration runs once per
-- database, so a category that the user deletes or renames never comes back with a later
-- deployment. Never edit this file, and never add a script that inserts them again.
INSERT INTO "category" ("id", "name", "normalized_name", "position") VALUES
  (gen_random_uuid(), 'Śniadania', 'śniadania', 0),
  (gen_random_uuid(), 'Zupy', 'zupy', 1),
  (gen_random_uuid(), 'Dania główne', 'dania główne', 2),
  (gen_random_uuid(), 'Dania mięsne', 'dania mięsne', 3),
  (gen_random_uuid(), 'Dania rybne', 'dania rybne', 4),
  (gen_random_uuid(), 'Dania wegetariańskie', 'dania wegetariańskie', 5),
  (gen_random_uuid(), 'Dania jednogarnkowe', 'dania jednogarnkowe', 6),
  (gen_random_uuid(), 'Sałatki i surówki', 'sałatki i surówki', 7),
  (gen_random_uuid(), 'Przekąski', 'przekąski', 8),
  (gen_random_uuid(), 'Dodatki', 'dodatki', 9),
  (gen_random_uuid(), 'Sosy i dipy', 'sosy i dipy', 10),
  (gen_random_uuid(), 'Makarony', 'makarony', 11),
  (gen_random_uuid(), 'Pierogi i kluski', 'pierogi i kluski', 12),
  (gen_random_uuid(), 'Naleśniki i placki', 'naleśniki i placki', 13),
  (gen_random_uuid(), 'Ciasta', 'ciasta', 14),
  (gen_random_uuid(), 'Ciasteczka', 'ciasteczka', 15),
  (gen_random_uuid(), 'Desery', 'desery', 16),
  (gen_random_uuid(), 'Pieczywo', 'pieczywo', 17),
  (gen_random_uuid(), 'Przetwory', 'przetwory', 18),
  (gen_random_uuid(), 'Napoje', 'napoje', 19),
  (gen_random_uuid(), 'Kolacje', 'kolacje', 20),
  (gen_random_uuid(), 'Inne', 'inne', 21);
