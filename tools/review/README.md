# Question reviewer — Jarev browser tool

**URL:** https://jarev.nl/tools/review/ (old address `/tools/edaic/` redirects here) (`noindex`, not in the sitemap, not linked from the site)

Personal spaced-repetition reviewer for practice questions, organised in decks (e.g. *EDAIC Part I*, *TEE*, *ECG*) with topics inside each deck. For EDAIC the topic carries the paper, e.g. `A · Pharmacology`. The page itself holds no questions and no data: it reads and writes two files in a **private** GitHub repository (default `dokjarev/dokjarev.tools`, formerly `question-bank`) with a fine-grained personal access token that is stored only in the browser (`localStorage`) and sent only to `api.github.com` (enforced by the page's Content Security Policy).

## Files in the private repo
- `questions.json` — `{ "schema": 1, "questions": [...] }`. Each question: `id`, `type` (`mtf` multiple true/false or `sba` single best answer), `deck`, `topic`, `stem`, `items[]` (`text`, `answer` true/false, `explanation`), `explanation`, `source`, `created`, `updated`, optional `suspended`.
- `log.jsonl` — append-only, one review per line: `rid`, `qid`, `ts` (ISO 8601 with local offset), `type`, `deck`, `topic`, `given` (per statement `T`/`F`/`-`, or chosen option index), `correct` (per statement true/false/null; one value for SBA), `score`, `max`, `grade` (`again`/`hard`/`good`/`easy`), `ms` (time to answer).

Scheduling (SM-2 variant, day-based) is **recomputed from the log** and never stored, so the log is the single source of truth and the data can later move to another backend (e.g. Firebase or per-user Google Drive) without conversion.

## Behaviour
- Reviews are queued on the device first and then committed to `log.jsonl` (one commit per answer). On a sha conflict the file is re-read and the write retried; unsaved reviews survive reloads and are retried when the page is visible/online again.
- New questions per day are capped (setting, default 15).
- Statement order is shuffled on each review (setting; per-question "Keep statement order" opt-out). The log stores `order` (display position → original statement index); `given`/`correct` are always in original statement order.
- Bulk import (Add tab → "Import many questions"): numbered questions with A–E statements, e.g. text copied from a PDF of sample questions; answers left empty, such questions are marked "Needs answers" and stay out of review until every statement has T or F. Optional `copyright` field (shown as "© holder") marks questions that are not the user's own.
- Suggested grade from the score: 100% → Good, ≥80% → Hard, lower → Again; the user can override.

## Setup (once)
1. Create a private repo (e.g. `question-bank`) with a README.
2. Create a fine-grained token: only that repo, *Contents: Read and write*, expiry ≤ 1 year.
3. Paste the token in Settings on each device.

## Content rule
The question bank lives only in the private repo. If the tool is ever opened to other users, only self-written (or clearly own-words) questions may be shared.

## Validation
Tested in headless Chrome (390 px viewport) against a mocked GitHub API: connect, paste-and-fill, add MTF and SBA questions, review, log write, sha-conflict retry, stats and bank views, UTF-8 round trip. Not yet tested against the real GitHub API.

## Design
Same design language as the RV screening app: indigo header, Figtree (SIL OFL 1.1, self-hosted in `fonts/`, licence in `fonts/OFL.txt`), automatic light/dark mode with a manual choice in Settings.
