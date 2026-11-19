# Small learner trial — protocol

Honest, small, and reported as-is. This is a pilot (n≈5), not proof.

## Question
After one session, do learners recall more new words taught by a Fetch mission than words taught by a flashcard session
of the same length?

## Participants
About 5 adult volunteers with no prior study of the target language (Spanish by default), recruited informally.
No personal data is stored beyond a participant code (P1–P5). Volunteers can stop at any time.

## Materials
- Two matched word sets (A and B), 6 concrete action words/objects each, chosen from the Fetch demo inventory
  (e.g. *taza, libro, llaves, zapato, mesa, levantar*), balanced for length and frequency (`data/lexicon/es.txt`).
- **Fetch condition:** one generated mission using set A or B (≈5 minutes).
- **Flashcard condition:** the same words as audio + picture + English flashcards, self-paced, 5 minutes.

## Procedure (counterbalanced)
| Participant | First | Second |
|---|---|---|
| P1, P3, P5 | Fetch with set A | Flashcards with set B |
| P2, P4 | Flashcards with set A | Fetch with set B |

A 5-minute unrelated break separates the two conditions.

## Measure (next day, ~24 h later)
1. **Listening recall:** hear each of the 12 words once (TTS, random order); write or say its meaning in English. 1 point each.
2. **Action check (optional):** hear 4 short commands with learned words and act them out; scored by the experimenter.

## Analysis
Report every participant's raw scores per condition in a table, plus the mean difference.
With n≈5 we will **not** run significance tests or claim an effect; we'll describe what we saw, including if flashcards did better.

## Data
`eval/data/trial.csv` (participant code, condition order, set, scores). No names, no recordings.
