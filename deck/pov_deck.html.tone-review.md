Reviewed (UTC): 2026-12-16T19:53:15Z
Document: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Content hash: 7a96e031932c

# Tone review: pov_deck.html

Reviewed: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html on 2026-12-16

```
DOC-TONE-CRITIC REVIEW
File: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Reviewed: 2026-12-16
GRADE: 4.0/5, FAIL, 1 blocker(s)
Companion executive review: REQUIRED, MISSING

Scores
  Structure     4/5
  Readability   4/5
  Client framing 4/5
  Design system 4/5
  Mechanics     4/5

Since the last review (verification round)
  RESOLVED  topic=one-decision field=deck.one_decision.claims.Control.say: now "every claim and log carries an audit trail in Lakebase. The source tables and policy files are governed in Unity Catalog." The Lakebase and Unity Catalog boundary is correct.
  OPEN      topic=phases field=none: notes still say "sizes the value at stake for Health system (provider) at $0.5B to $1B for a $10B-revenue system."
  OPEN (partly) topic=one-decision field=none: "Value, not tokens", "frontier models" and "Spend is tracked by program or workflow" are gone, and Cost now names what the demo ran on ("Lakebase, serverless Postgres, so there is no separate database server to run beside the lakehouse"). The topic still carries four claims about Databricks.
  RESOLVED  topic=one-decision field=deck.one_decision.claims.Choice.v: value is now "Open format", matching "Open Delta tables" and the panel.
  OPEN      topic=live-demo field=acts[6].name, acts[2].name, acts[0].name: "Claim it before the window closes" (33), "Late and incomplete logs" (24), "What can we still save" (22).
  OPEN (partly) topic=big-picture field=deck.big_picture.signal.s, deck.big_picture.stakes.s, deck.big_picture.system.s: stakes shortened and "lost net revenue" is gone, but still over budget: "of credit denied or never claimed last quarter" (46), "Monthly oncology drug wastage, baseline to November" (51), "Each with an in-clinic pharmacy for oncology drugs" (50).
  OPEN      topic=story field=deck.story.cards[0].s, deck.story.cards[2].s, deck.story.cards[4].s: "Riverside and Lakeview, against about 4 days elsewhere" (54), "Estimated from transfers and recovered credits" (46).
  OPEN      topic=close field=deck.close.next_s, next_step: "Your data, recovery by supplier, a first build" (46), and the settled script still says "So here is what we propose: ... We propose a one-day workshop".
  OPEN      topic=one-decision field=deck.four_cs.Context.detail, deck.four_cs.Control.detail: each "In the demo" line still repeats the claim above it, for example "The tables and the supplier policy files are governed in Unity Catalog." then "In the demo. The tables and policy files are governed in Unity Catalog, and ...". The new Cost and Choice panels repeat the same way (new finding below).
  RESOLVED  topic=live-demo field=acts[].surface: scripts now read as speech, for example "in the Expiring Soon dashboard" and "in the Expiring Soon and Log Waste app pages".
  OPEN      topic=deck field=none: still two "Worth confirming" callouts and no "Good to know".
  OPEN      topic=one-decision field=none: notes still say "frames the Health system (provider) decision as: What is the next-best action to prevent disease onset for this patient?"
  OPEN      topic=phases field=none: "Augment, Automate, or re-imagine".
  OPEN      topic=platform field=none: "AI coworkers for every team, and custom agents built on the same data."

Findings (most severe first)
  [blocker] (2026-12-16) topic=phases field=none speaker notes: unsourced internal statistics are blockers, and internal pitch material stays out of a client asset. "The phases come from the FY27 pitch, which sizes the value at stake for Health system (provider) at $0.5B to $1B for a $10B-revenue system." Fix: drop the figure from the notes, or cite a public source. The html-it-exec-buyer-critic must verify any figure that stays.
  [improvement] (2026-12-16) topic=one-decision field=none four cards: at most three claims about Databricks per topic. Context, Control, Cost, and Choice are four. Cost is now bounded to what the demo ran on, which is better. Fix: keep the 4 C's frame if the positioning requires it, but render one card (Cost or Choice) as a quiet, secondary card, or keep Context, Control, and Choice as the three claims and move Cost to the notes.
  [improvement] (2026-12-16) topic=one-decision field=none settled script and caption (hardcoded in build_demo_deck.py, lines 616 and 617): accuracy of our own claims. "four reasons you can trust artificial intelligence (AI) to help with it, each one shown in the demo" overstates Cost and Choice. The room saw claims written to Lakebase, but not that it is serverless, and never saw the Delta format. Fix: "four reasons you can trust artificial intelligence (AI) to help with it, each one behind what you just saw", and drop "each shown in the demo" from the caption. No story field controls this text, so the builder must change.
  [improvement] (2026-12-16) topic=one-decision field=deck.four_cs.Cost.detail, deck.four_cs.Choice.detail new detail panels: cut repetition. "The app's logs, claims, and transfers live in Lakebase, next to the lakehouse tables." then "In the demo. The app writes to Lakebase, serverless Postgres beside the lakehouse"; "The claims, wastage, and inventory tables are Delta tables in Unity Catalog." then "In the demo. The demo's tables are Delta tables in Unity Catalog". Fix: make each "In the demo" line name what the room saw, for example "In the demo: Maya's 8 approved claims landed in Lakebase." For Choice, if the demo never showed it, say "Not shown in the demo." instead.
  [improvement] (2026-12-16) topic=one-decision field=deck.four_cs.Context.detail, deck.four_cs.Control.detail detail panels: cut repetition. Each "In the demo" line repeats the claim above it. Fix: "In the demo: the answer on Vantage denials cited policy rev. 4." and "In the demo: Maya approved 8 claims before they were written."
  [improvement] (2026-12-16) topic=live-demo field=acts[6].name, acts[2].name, acts[0].name Act card titles: card headings run about 20 characters. "Claim it before the window closes" (33), "Late and incomplete logs" (24), "What can we still save" (22). Fix: "Claim in time", "Late logs", "What to save".
  [improvement] (2026-12-16) topic=big-picture field=deck.big_picture.signal.s, deck.big_picture.stakes.s, deck.big_picture.system.s card subtitles: subtitles run about 30 characters. "of credit denied or never claimed last quarter" (46), "Monthly oncology drug wastage, baseline to November" (51), "Each with an in-clinic pharmacy for oncology drugs" (50). Fix: "Credit lost last quarter", "Wastage, baseline to November", "Each with its own pharmacy".
  [improvement] (2026-12-16) topic=story field=deck.story.cards[0].s, deck.story.cards[2].s, deck.story.cards[4].s card subtitles: card budgets. "Riverside and Lakeview, against about 4 days elsewhere" (54) and "Estimated from transfers and recovered credits" (46). Fix: "Two clinics; 4 days elsewhere" and "From transfers and credits".
  [improvement] (2026-12-16) topic=close field=deck.close.next_s, next_step next step card and script: card budgets, and the room hears "propose" twice ("So here is what we propose: ... We propose a one-day workshop"). Fix: next_s "Your data, your recovery rate"; start next_step with "A one-day workshop on your own wastage logs and supplier claims, ending with ...".
  [improvement] (2026-12-16) topic=deck field=none discovery callouts: give and get. The deck carries two "Worth confirming" callouts (one-decision, phases) and no "Good to know". Fix: pair one with a "Good to know" mapping we already know, for example how a wastage log maps to a claim deadline on the form.
  [nit] (2026-12-16) topic=live-demo field=acts[6].surface Act 7 script: "in the App assistant" reads oddly aloud with a capital "App". Fix: "in the app's assistant".
  [nit] (2026-12-16) topic=one-decision field=none speaker notes: "frames the Health system (provider) decision as: What is the next-best action to prevent disease onset for this patient?" does not fit a pharmacy waste demo. Fix: drop the line, or replace it with the deck's own decision.
  [nit] (2026-12-16) topic=phases field=none "Your choice" card: "Augment, Automate, or re-imagine" mixes capitals. Fix: "Augment, automate, or re-imagine".
  [nit] (2026-12-16) topic=platform field=none data-say: "AI coworkers for every team" leans toward hype. Fix: "AI coworkers for your teams, and custom agents built on the same data."

Story checks (GYA)
  Outside-in opening: pass (big-picture opens on the network and its wastage before any product).
  Need before solution: pass (late logs and a shorter filing window appear before the demo).
  Three claims at most per topic: fail on one-decision (four C's). Keep Context, Control, and Choice, or demote one card.
  Insight sourced or asked: pass (figures are labeled illustrative demo data), except the phases notes figure above.
  No executive pay or financial statements: pass.

Verdict
  FAIL. The Control script blocker is fixed, and the Choice and Cost cards now match what the demo ran on. Remove the FY27 pitch figure from the phases notes first; it is the only blocker left. This PASS or FAIL covers tone and design only. No executive-review sidecar exists, so buyer readiness has not been reviewed.

Review saved: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html.tone-review.md
```

## Findings detail

- (2026-12-16) [blocker] topic=phases field=none: internal FY27 pitch figure ($0.5B to $1B) in speaker notes without a source.
- (2026-12-16) [improvement] topic=one-decision field=none: four claims on one topic.
- (2026-12-16) [improvement] topic=one-decision field=none: "each one shown in the demo" overstates Cost and Choice.
- (2026-12-16) [improvement] topic=one-decision field=deck.four_cs.Cost.detail, deck.four_cs.Choice.detail: "In the demo" lines repeat the claims above them.
- (2026-12-16) [improvement] topic=one-decision field=deck.four_cs.Context.detail, deck.four_cs.Control.detail: "In the demo" lines repeat the claims above them.
- (2026-12-16) [improvement] topic=live-demo field=acts[6].name, acts[2].name, acts[0].name: act titles over 20 characters.
- (2026-12-16) [improvement] topic=big-picture field=deck.big_picture.*.s: subtitles over 30 characters.
- (2026-12-16) [improvement] topic=story field=deck.story.cards[].s: cards[0].s and cards[4].s over budget.
- (2026-12-16) [improvement] topic=close field=deck.close.next_s, next_step: subtitle over budget; "propose" twice in the settled script.
- (2026-12-16) [improvement] topic=deck field=none: no "Good to know" callout to balance the two "Worth confirming" callouts.
- (2026-12-16) [nit] topic=live-demo field=acts[6].surface: "in the App assistant" reads oddly aloud.
- (2026-12-16) [nit] topic=one-decision field=none: off-topic "prevent disease onset" decision in notes.
- (2026-12-16) [nit] topic=phases field=none: mixed capitals in "Augment, Automate, or re-imagine".
- (2026-12-16) [nit] topic=platform field=none: "AI coworkers for every team" leans toward hype.
