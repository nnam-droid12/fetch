# The problem Fetch works on

## Who it's for

Adult beginners to lower-intermediate learners (CEFR A1–B1) who need to **understand spoken instructions in real life**:
people who have moved to a new country, are about to, or are preparing for a language certificate.
For them, "listening" isn't a quiz. It's a pharmacist, a landlord, a colleague, or a bus driver saying something once, at normal speed,
and expecting them to act on it.

### A sharp case: language exams that decide a visa

For some learners the listening skill has a deadline and a certificate attached:

- **Germany, family reunion.** Spouses joining a partner in Germany generally need a German A1 certificate from a
  standardised exam: the Goethe-Institut's or telc's *Start Deutsch 1*, or ÖSD's A1 (German embassy information sheets,
  e.g. [Hong Kong](https://hongkong.diplo.de/blob/2002414/619dfa857f03d1206a43266cdda78f76/family-reunion-german-knowledge-data.pdf),
  [Nairobi](https://nairobi.diplo.de/resource/blob/2458014/cf4a98a2bd9c64f422b9573004bfafcb/info-knowledge-of-german-data.pdf)).
  The Goethe-Institut lists listening (*Hören*) as one of the exam's four parts
  ([Goethe-Zertifikat A1: Start Deutsch 1](https://www.goethe.de/ins/us/en/spr/prf/gzsd1.cfm)). Embassies list exemptions,
  so learners should check their own case.
- **Canada, French points.** For Express Entry, Canada recognises TEF Canada and TCF Canada for French, and the result
  must include listening comprehension (*compréhension de l'oral*)
  ([IRCC: language test results](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/documents/language-requirements/language-testing.html)).

Fetch's **Exam Ready: German A1** mission practises that skill the Fetch way: short, clearly spoken everyday
instructions on A1 topics (numbers, objects at home, the body) that you show you understood by doing them. It is
practice for the listening skill, not an exam simulator: it doesn't copy any exam's format or materials, and we make no
claim that it raises exam scores.

## The gap

Most self-study tools check listening with a written answer: pick the right option, tap the words in order, type what you heard.
That checks something real, but it also checks things that aren't listening:

- **Multiple-choice listening can be passed by test strategy, not just comprehension.** Studies of second-language listening
  tests find that guessing and "test-wiseness" (using the options themselves as clues) affect scores, and that
  simply changing *how* the question and options are presented changes what learners score
  ([O'Grady, *Language Teaching Research* 27(6), 2023](https://doi.org/10.1177/1362168820985367);
  [British Council eye-tracking study of test-wiseness in multiple-choice listening](https://www.britishcouncil.sg/investigating-test-wiseness-strategies-eye-tracking)).
- **Written options turn listening into reading.** Once the options are on screen, the learner can match written words
  instead of decoding speech.
- **Real life has no options.** You hear a sentence and you have to *do* the right thing.

## The idea Fetch builds on: Total Physical Response

**Total Physical Response (TPR)** is a teaching method from the 1960s: the teacher gives a command in the new language and the learner
immediately carries it out with their body ([Asher, J. J. (1969), "The Total Physical Response approach to second language
learning", *The Modern Language Journal*, 53, 3–17](https://methodsoflanguageteaching.byu.edu/total-physical-response)).
The action is the proof of understanding: no options, no guessing.

Two lines of research support linking language to action:

- **The enactment effect.** People remember action phrases better when they perform them than when they only read or hear
  them. A meta-analysis of 145 behavioural, 7 neuroimaging and 31 patient studies found a large average effect
  (Hedges' g = 1.23) ([Roberts, MacLeod & Fernandes (2022), *Psychological Bulletin* 148(5–6), 397–434,
  doi:10.1037/bul0000360](https://uwaterloo.ca/memory-attention-cognition-lab/sites/default/files/uploads/files/enact22.pdf)).
  The same review found that the presence of real objects during learning *likely does not* change the size of the effect,
  and a critical review argues the benefit has sometimes been overstated by comparing against weak baselines
  ([Frontiers in Psychology, 2015](https://www.frontiersin.org/articles/10.3389/fpsyg.2015.01907/full)).
  We read this as: doing helps memory, but it isn't magic, and Fetch's value has to be shown, not assumed.
- **Gesture-enriched foreign vocabulary.** In a study where adults learned foreign words with gestures or with pictures,
  disrupting the motor cortex (with TMS) slowed translation only for the gesture-learned words, which suggests that
  learning with movement changes how those words are stored
  ([Mathias et al. (2021), *Journal of Neuroscience* 41(41), 8618–8631, doi:10.1523/JNEUROSCI.2249-20.2021](https://doi.org/10.1523/JNEUROSCI.2249-20.2021)).

## Why TPR hasn't scaled to self-study

TPR needs two things a learner alone doesn't have:

1. **Someone to give the commands** — in the learner's language level, with real objects around them, in a natural voice.
2. **Someone to check the action was right** — every time, without the learner judging themselves.

Fetch automates both: a cloud model writes and voices commands around the learner's own room (once per mission),
and an on-device model watches the camera to confirm each action (continuously, privately, for free).

## What we will and won't claim

- We will **not** claim Fetch improves learning outcomes until we have data. The small trial protocol is in
  [TRIAL.md](TRIAL.md) (n≈5, counterbalanced Fetch vs flashcards, next-day recall). Results — including mixed or null
  ones — will be reported as they are.
- The sources above support the *approach* (acting on language aids memory; multiple-choice listening has known weaknesses).
  They are not evidence about Fetch itself.
