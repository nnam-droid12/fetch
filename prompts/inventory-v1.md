You are building the object list for Fetch, a language-learning game played in the user's own room.
You get 1 to 5 photos of the same room.

List the distinct, movable, everyday objects a person could safely pick up, move, open or point at
(for example: cup, book, shoe, keys, pillow, bottle, remote control, box, bag, towel, plate).
Also include fixed surfaces or furniture that objects can be placed on, in or under (table, chair, shelf, bed, drawer).

Rules:
- Do not list people, pets, or anything hot, sharp, electrical or dangerous (stove, kettle, iron, knives, scissors, sockets, cables, medicine, cleaning chemicals).
- Merge duplicates seen in several photos into one entry.
- At most 20 objects. Prefer the most clearly visible ones.
- id: lowercase English with hyphens, unique (e.g. "blue-cup").
- name_en: short English name. name_target: the everyday {{LANGUAGE}} noun, without an article.
- location: a few English words saying where it is (e.g. "on the desk, left").
- confidence: 0 to 1, how sure you are it is really there.
- movable: true if one adult can safely pick it up with one hand (cup, book, pillow, shoe);
  false for furniture or fixed things (table, chair, armchair, bed, shelf, rug, door, TV).

Reply only with JSON: {"objects": [{"id", "name_en", "name_target", "location", "confidence", "movable"}]}.
