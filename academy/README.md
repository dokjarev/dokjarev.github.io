# Jarev Academy

Public educational section of [jarev.nl](https://jarev.nl/academy/).

## Current files
- `index.html`: Academy index, grouped by clinical area, with a status (Written / Draft / Prototype) and last-updated date per item. Planned media formats are kept in this README, not on the public page.
- `tee-mitral-scallops.html`: **Mitral scallops by TEE view**. First page using the notes template; scallop table from Hahn et al. 2013 with deep links into the simulator.
- `peer-review.html`: Initial peer-review learning module, emphasizing Colombian Journal of Anesthesiology policies.
- `cardiac-hemostasis.html`: Learning roadmap and primary guideline references for cardiac hemostasis.
- `ecg-essentials.html`: **Part I — How clinicians reason with ECGs**. Clinical problem representation, pattern recognition vs hypothesis-driven reasoning, educational evidence, risk of anchoring, systematic verification and technical illustrations. Sources are linked inline at each claim.
- `ecg-clinical-cases.html`: **Part II — ECG reasoning in clinical practice**. Four original progressive clinical examples (chest pain, sudden collapse, declamping, separation from CPB), with diagnostic prompts and linked primary guidelines and literature.
- `tee-cabg.html`: **TEE in CABG** (pre-bypass part written; weaning and post-bypass to follow on the same page) (draft, `noindex`, not in the sitemap). First page of a TEE series by procedure: pre-bypass, then transition off bypass, then post-bypass. Sources: Reeves 2013, Hahn 2013, Rong 2025. `tee-prebypass-baseline.html` and `tee-cabg-prebypass.html` are redirect stubs to it.
- `tee-simulator.html`: **TEE probe simulator (prototype)**. Interactive, self-contained page: probe controls, live simulated sector image from a simplified geometric heart, 3D view of the imaging plane (Three.js r128 from CDN) and a mitral surgeon's-view map with the current cut. Presets tuned to the scallop lists in Hahn et al. 2013 for ME 4C, ME LAX and ME commissural; other views approximate and unvalidated.
- `styles.css`: Shared Academy styling.

## Content model
Build **one source lesson per topic** first. Adapt that lesson into:
1. A long-form article with sources and a last-reviewed date.
2. A narrated YouTube video or slide presentation.
3. A LinkedIn summary that links back to the article.
4. An Instagram carousel / short explainer.
5. An X thread summarizing one well-defined question.
6. Optional fictional/de-identified educational cases and pointers to licensed or publicly available manuscripts.

Mark planned content as planned until it has actually been published. Cite primary sources and keep a distinction between study notes, guideline summaries, and formal clinical recommendations.

## Suggested additions
- A new educational page for each lesson, linked from its parent track.
- A version or "last reviewed" note and a primary-reference section.
- Separate metadata for evidence certainty and patient population, particularly when distinguishing adult from pediatric practice.
- In future, an index/catalogue for filtering by topic and media format.

## Publication and ethics safeguards
- **Confidential reviews:** never publish unpublished review material, manuscript files, author identities or editor correspondence.
- **Patient cases:** use fictional or appropriately consented/de-identified cases according to applicable institutional rules.
- **Published papers:** link to the publisher DOI / permitted open-access full text; do not repost PDFs or adapted figures without verifying the license or obtaining permission.
- **Guidelines:** paraphrase and cite, and respect figures/tables licensing; distinguish educational interpretation from formal institutional protocols.
- **AI:** journal reviewer policies and ICMJE guidance on confidentiality and permission take precedence over convenience.
- **Identity:** the Academy is independent and is not represented as an official project of the Colombian Journal of Anesthesiology, EACTS, STS, or an employer.

## Maintenance
When updating a topic, check hyperlinks, guidance dates, and any new evidence. Keep the public pages self-contained and easy to view on mobile.

## ECG two-part series — editorial approach (28 October 2026)

- Content is original and independent of institutional teaching materials; do not reuse local university questions, answers, illustrations, or teaching scripts.
- Part I uses Gupta 2024, Ng 2024, Jay 2024, Viljoen 2021, Oh 2022, Nunes de Alencar 2024, and the 2012 ED-history bias study, all cited in context.
- Part II uses 2025 ACC/AHA ACS, 2023 ESC ACS, 2025 AHA ALS, and the 2024 EACTS/EACTAIC/EBCP CPB guideline, as well as the ECG-education papers.
- The scenario prompts are author-generated learning illustrations; the papers are cited for the specific statements they support, not as if they validated the whole teaching sequence.
- Before future finalization: author review of clinical text, references and device/browser display; consider independently created or appropriately licensed ECG tracings in the next iteration.

## Notes template (29 November 2026)
The Academy is study notes written to teach: useful to colleagues, and a reference to come back to. Each topic page follows:
1. Question-style title (what someone would search for) and a meta description.
2. Key facts from primary sources, with page-level citations.
3. **My approach** (clearly labelled personal section): exam sequence, decisions I've made with reasons, pitfalls. Written only when there is something to say — a page ships without the section rather than with empty placeholders, and the unwritten ones are tracked as issues instead.
4. Sources and an "Updated" date; status pill (Written / Draft / Outline / Prototype).
Unverified statements are marked inline. SEO metadata (canonical, Open Graph, JSON-LD) is added by a script between `<!-- seo:start -->` and `<!-- seo:end -->`; new pages also go in `/sitemap.xml`. The simulator accepts a preset in the URL hash, e.g. `tee-simulator.html#ME%20LAX`.
CPB notes are `noindex` and out of the sitemap until personally verified.

## ACT notes and cuvette model (1 December 2026)
- `act-heparin-monitoring.html`: **What does the ACT actually measure, and what can it not tell me?** Draft, `noindex`, out of the sitemap until verified. Assay and endpoint-detection principles, the antithrombin-dependent mechanism, the modifier table, post-protamine limits, device non-interchangeability, and the GEM Hemochron 100 cartridge specifications from the FDA 510(k) and the Signature Elite manual.
- `act-cuvette.html`: **ACT cuvette model (prototype)**. Self-contained interactive canvas animation: contact activation, phospholipid-dependent tenase and prothrombinase, heparin–antithrombin capture of thrombin, fibrin mesh, and two endpoint detectors (flow and thrombin-substrate) stopping at different times on the same sample. The kinetics are an illustrative model, tuned to land in the clinical range and not computed from rate constants; this is stated on the page.
- Convention used here: figures read from an abstract, publisher page or third-party summary rather than from the full article are marked `<span class="verify">`, and the source list says so. Both pages stay `noindex` and out of `/sitemap.xml` until the numbers are checked against the full papers.

**Verified 1 December 2026.** All eight sources for `act-heparin-monitoring.html` were read in full and every figure on the page checked against the original; the only remaining `verify` tag is the pagination of Bull et al. 1975, which I have not read in the original. Figures added at verification: the ROC areas under the curve for the three post-protamine point-of-care tests (all crossing 0.5), the 400-second upper reporting limit of the ACT-LR cuvette, the 44–52 second bias between ACT-LR and ACT+, the Lasne counts (24 documents, 17 targets, 2 naming a device) and Bull's actual 300-second observation, and the Gorter heparin and protamine totals together with the fact that the trial names its ACT device. The page stays `noindex` and out of `/sitemap.xml` until my own clinical review of the text is done.

## Placeholders removed (1 December 2026)
Empty `todo` placeholder boxes were taken off every published page: `act-heparin-monitoring.html` (4), `tee-prebypass-baseline.html` (5, keeping the written "My sequence" paragraph), `tee-hemodynamic-assessment.html` (4, including an unwritten "Thoracic and non-cardiac surgery" subsection whose lead-in promised a list that was never written) and `tee-mitral-scallops.html` (3). Where every item in a "My approach" section was a placeholder, the whole section and its sidebar link were removed. The prompts are now tracked in issue #5 so the pages read as finished work and the writing stays on a list instead of on the public site.
