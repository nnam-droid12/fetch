# Prompts

Versioned prompt sources. Every `.prompt` file is a Firebase AI Logic **server prompt template** (template
ID = file name), deployed with `node web/scripts/deploy-templates.mjs`; the app reads the ID from Remote
Config, so a prompt changes without an app release and never ships in the app bundle.

| Template | Stage | Inputs |
|---|---|---|
| `fetch-mission-v1-2-0` | Writing a mission (cloud) | inventory, theme, cast, level, missed words, validator feedback |
| `fetch-tiebreak-v1-0-0` | Final-step double-check (cloud only) | question, one JPEG frame |
| `fetch-transcribe-v1-0-0` | Speech to text when there's no on-device recognizer (cloud only) | language, one WAV |

Templates can't run on the device, so the hybrid stages keep their prompts in code: `inventory-v1.md`
(room photos: cloud first, Gemini Nano offline) and the frame-check, hint, speaking and debrief prompts in
`web/src/ai/` and `android/.../ai/`. The offline mission writer renders `fetch-mission-v1-2-0.prompt`
locally so both writers use the same prompt.
