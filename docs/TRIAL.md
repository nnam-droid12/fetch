# Small learner trial — protocol

Honest, small, and reported as-is. This is a pilot (n≈5), not proof.

## Question
After one session, do learners recall more new words taught by a Fetch mission than words taught by a flashcard session
of the same length?

## Participants
About 5 adult volunteers with no prior study of the target language (Spanish by default), recruited informally.
No personal data is stored beyond a participant code (P1–P5). Volunteers can stop at any time.

## Materials
- Two word sets, 6 words each, each taught by an existing Fetch mission:
  - **Set A** — *taza, libro, mesa, llaves, zapato, levantar* — Fetch mission: "The Breakfast Heist" (demo).
  - **Set B** — *saluda, toca, cabeza, dedos, ojos, brazos* — Fetch mission: Spanish "Warm-up drill" (gestures).
- **Fetch condition:** play that mission once in the app (≈3–5 minutes).
- **Flashcard condition:** `eval/trial.html` → Flashcards, the other set: word + audio + English, self-paced, 5 minutes.

## Procedure (counterbalanced)
| Participant | First | Second |
|---|---|---|
| P1, P3, P5 | Fetch with set A | Flashcards with set B |
| P2, P4 | Flashcards with set A | Fetch with set B |

A 5-minute unrelated break separates the two conditions.

## Measure (next day, ~24 h later)
1. **Listening recall:** `eval/trial.html` → Recall test: each of the 12 words heard once (random order); the
   participant says its meaning in English; the experimenter ticks correct answers. 1 point each.
2. **Action check (optional):** hear 4 short commands with learned words and act them out; scored by the experimenter.

## Analysis
Report every participant's raw scores per condition in a table, plus the mean difference.
With n≈5 we will **not** run significance tests or claim an effect; we'll describe what we saw, including if flashcards did better.

## Data and analysis
`eval/data/trial.csv` with columns `participant,fetch_set,recall_A,recall_B` (scores out of 6). No names, no recordings.
`node eval/trial-analysis.mjs` prints the per-participant table and the mean difference.

Caveats to report with any result: the sets differ in kind (objects vs gestures), so counterbalancing matters;
n≈5 can't separate the method from the participants; the Fetch condition also adds novelty.
