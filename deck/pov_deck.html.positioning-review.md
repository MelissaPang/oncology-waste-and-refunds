Reviewed (UTC): 2026-12-16T19:53:15Z
Document: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Content hash: 7a96e031932c

# Positioning review: pov_deck.html

```
POSITIONING REVIEW
File: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Pack: FY27, last verified 2026-09-30, review by 2026-12-31, fresh
Reviewed: 2026-12-16
SCORE: 4.4/5, FAIL, 0 blockers

Scores
  Narrative fit        4/5
  Pillar mapping       5/5
  Vocabulary currency  5/5
  Vertical fluency     3/5
  Messaging hygiene    5/5

Since the last review
  - [improvement] topic=one-decision field=deck.four_cs.Cost (Cost card claimed model routing and spend tracking with no delivering layer, not shown in demo): resolved. Card now reads "Serverless data layer / Lakebase, serverless Postgres," with "In the demo. The app writes to Lakebase, serverless Postgres beside the lakehouse, with no separate database server to run." Lakebase sits under Agentic data, which maps to Context and Cost (section 4), and the demo showed it.
  - [improvement] topic=phases field=none (generic corporate phase use cases): open. Current words: "Augment artificial intelligence (AI) coworkers and personal agents Moves: speed and time to market." Automate and Re-imagine states are also unchanged ("Moves: operating expense", "Moves: revenue").
  - [nit] topic=one-decision field=deck.one_decision.claims.Choice.v (Choice headline "Right model" did not match open-format detail): resolved. Headline now reads "Open format," label "Open Delta tables," matching section 4 Open infrastructure.
  - [nit] topic=one-decision field=none (vertical FY27 decision quoted in notes next to a pharmacy decision): open. Current words: "Databricks' fiscal year 2027 messaging frames the Health system (provider) decision as: What is the next-best action to prevent disease onset for this patient?"
  - [nit] topic=deck field=none (no explicit shift beat): open. No line names agents moving from answering to acting; Act 7 still shows it.
  - [nit] topic=big-picture field=deck.big_picture.stakes.s (only one Health system (provider) KPI named): open, and regressed. The stakes subline now reads "of credit denied or never claimed last quarter"; the earlier "lost net revenue" tie is gone, so no Health system (provider) KPI from section 5 now appears anywhere in the deck. Raised to improvement below.

What lands
  - Outside-in arc holds: buyer's world first (12 clinics, wastage $90K to $269K, $234K of credit lost), then story, live demo, one decision, platform, phases, and a bounded one-day workshop ask (section 2).
  - All four reasons on the one-decision slide now name the layer that delivers them and say where the demo showed it: Genie Agent over tables and policy files (Context), Unity Catalog plus approval before write (Control), Lakebase serverless Postgres (Cost), open Delta tables (Choice) (section 4).
  - The Control line now splits access correctly in two parts, Unity Catalog for source tables and policy files and an audit trail in Lakebase for writes, matching the slide's own notes.
  - Platform slide uses only current FY27 layer and product names, and lights Lakebase under Agentic data, consistent with the Cost card.
  - Act surfaces are plain and current ("Expiring Soon and Log Waste app pages", "App assistant", Genie Agent, named dashboards).
  - The $650K outcome is labeled "Estimated," and no "replaces" framing appears (section 7).

Findings
  [improvement] topic=big-picture field=deck.big_picture.stakes.s Stakes subline "of credit denied or never claimed last quarter" no longer names a Health system (provider) KPI; with the earlier "lost net revenue" tie removed, none of the four section 5 KPIs (physician burnout, quality and experience, administrative and labor cost, net revenue yield) appears on any slide or in the spoken lines. The deck speaks pharmacy fluently, but not in the vertical's KPI frame. Fix: restore the net revenue yield tie, for example "of credit denied or never claimed last quarter, lost net revenue" (section 5); optionally also tie the drafted claims to administrative and labor cost in deck.one_decision.claims.Control.say.
  [improvement] topic=phases field=none Phases simulate still uses the generic corporate column use cases ("AI coworkers and personal agents," "Moves: speed and time to market," "Moves: operating expense," "Moves: revenue") rather than health system (provider) terms. No story field controls the sim map. Fix: needs a current positioning source; the pack does not carry the Health system (provider) insert's phase-column use cases.
  [nit] topic=one-decision field=none Speaker notes quote the vertical's FY27 decision ("What is the next-best action to prevent disease onset for this patient?") next to a pharmacy operations decision; a presenter may read it aloud. Fix: generator template wording; no story field.
  [nit] topic=deck field=none No explicit "shift" beat (agents moving from answering to acting, section 2). Fix: optional; if added, use the section 7 plain wording: "Agents are moving from answering questions to taking action."

Hand to the exec-buyer critic
  - Lifecycle status of every named product (Genie Agent, Genie Ontology, Agent Bricks, Lakebase, Databricks Apps, AI/BI dashboard, Unity Catalog volumes). Not checked: no web access in this run. Genie Ontology and Agent Bricks appear on the platform slide as unlit layers; confirm each has a public docs page before showing it.
  - The Cost card's claim that Lakebase is serverless Postgres with "no separate database server to run" beside the lakehouse.
  - The Choice card's claim that other engines can read the demo's Delta tables in Unity Catalog.
  - The Control claim that every claim and log carries an audit trail in Lakebase recording who approved it.
  - The Health system (provider) value at stake ($0.5B to $1B for a $10B-revenue system) in the phases notes, and its source.
  - The $650K estimated annual savings on the story slide (labeled estimated; the close notes say to resize it).

Pack findings
  - Pack is fresh (review_by 2026-12-31, today 2026-12-16), but it expires in 15 days; schedule a refresh.
  - Source drift and product lifecycle checks were skipped: no web access in this run, so the pack's source URLs and the Databricks docs pages were not fetched.
  - The pack lacks the Health system (provider) insert's phase-column use cases and peer stories, so vertical phases cannot be localized from the pack alone.

Review saved: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html.positioning-review.md
```
