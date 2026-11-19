# Lexicon

`es.txt`, `fr.txt`, `de.txt`: the 6,000 most frequent words per language, one per line, most frequent first.

Source: [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords), `content/2018/<lang>/<lang>_50k.txt`
(word frequencies from the OpenSubtitles 2018 corpus), MIT License, Copyright (c) 2016 Hermit Dave.
We keep only the word column of the first 6,000 lines.

Used by the mission validator (`web/src/mission/level.ts`) as a rough level proxy: a word ranked within the
level's cutoff counts as "on level". Subtitle frequency is noisy for household nouns (e.g. Spanish "zapato" is
rank 4,628), so object names and the mission's declared new words are exempt from the check.
