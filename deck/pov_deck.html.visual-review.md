Reviewed (UTC): 2026-12-16T19:53:15Z
Document: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Content hash: 7a96e031932c

# Visual review: pov_deck.html

Reviewed: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html on 2026-12-16

```
html-it-visual-critic review
File: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html
Reviewed: 2026-12-16
Grade: 3.4/5, fail, 3 blockers

Themes and widths checked
  Verification round, from screenshots (no live browser). Re-checked every topic, because prior
  findings carried topic=deck, with extra attention to the changed fields (one-decision Cost, Choice,
  and Control cards, the big-picture stakes card, and the live-demo link labels). Warm 1360x765:
  big-picture, story, live-demo, one-decision, platform, phases, and close settled; live-demo builds 3
  and 4 and one-decision build 4 (half scale); all 4 inspect states on one-decision; the augment
  simulate state on phases. Warm 700 wide: big-picture, story, live-demo, one-decision, phases, close,
  and end settled (every pageHeight equals its shot height, so nothing was left unshot).
  Dark theme: no images; judged from measured contrast only (588 text runs checked in both themes,
  104 skipped). Unchecked: SVG text (the big-picture sparkline labels), toolbar, rail, strip, notes,
  and hint contrast; skipped dimmed, gradient, and background-image text except the warm gradient
  headlines, which the images show as legible.
  Layout check (headless Chrome, deck_qa_driver.mjs): PASS (19 checks).
  Not checked from screenshots: hover and focus styles, whether Enter and Space operate a focused
  control, whether hidden or receded controls can take focus, transitions between states, and the
  print layout.
  Keyboard, reduced motion, print, and no-JavaScript checked
    (Right/Left move the build strip only, Up/Down move the rail, strip dots match builds, Escape ends
    exploration; all 7 controls turn on and off and leave the build unchanged; one active slide, no
    duplicate slide or build ids, all notes matched; 12 external links, none missing target or rel, no
    internal anchors with a new tab; no console messages or blocked requests; reduced-motion and print
    rules present; no <noscript> element, but every slide rule is gated on html.js, so without
    JavaScript the topics fall back to stacked, readable sections.)

Scores
  Spacing and overlap       2/5
  Canvas usage              3/5
  Color continuity          3/5
  Doc links                 5/5
  Interaction and states    4/5

Findings (most severe first)
  [blocker] (2026-12-16) topic=story field=none, 700 wide settled: still open. Each of the five flow
    cards collapses to a short bar and its value and body text spill below it, under the next card
    ("23 days late", "30 days to file", "8 claims, $55K", "Lakebase" sit on the card borders and their
    body lines are hidden). Fix: in the template's narrow-width rule for the flow row, let each
    stacked card grow to its content height, as big-picture, phases, and close do.
  [blocker] (2026-12-16) topic=end field=none, 700 wide settled: still open. The centered lockup is
    wider than the viewport; the final "s" of the word mark is cut at the right edge, with no clear
    space. Fix: cap the end-topic lockup width at narrow widths (for example max-width: 80vw, height
    auto) so it scales down unaltered.
  [blocker] (2026-12-16) topic=one-decision field=none, 1360 settled, all four inspect states: still
    open with the new card text. The detail panel opens over the lower half of the card it explains:
    on Context it covers "Genie Agent over tables and policy files", on Control the whole "Unity
    Catalog, approval before write" line, on Cost it clips the card's lower edge just under
    "Lakebase, serverless Postgres", and on Choice it overlaps the card's lower left corner. Fix:
    anchor the detail panel below the card row, or shrink the spotlighted card's lift, so it never
    overlaps the inspected card.
  [improvement] (2026-12-16) topic=live-demo field=none, 1360 builds 0 to 3 then build 4: still open.
    Row one is drawn about 400 pixels tall while alone, then shrinks to about 150 when Act 5 opens row
    two, so the slide jumps. Fix: have fillBuild reserve the two-row grid from build 0.
  [improvement] (2026-12-16) topic=live-demo field=none, 700 wide settled: still open. Act titles
    break mid-word ("incomplete lo / gs", "window close / s", "leadership se / es") and title sizes
    differ card to card. The new link labels ("Expiring Soon dashboard", "Refund Claims dashboard")
    also wrap to two or three lines in the four narrow columns. Fix: drop to two columns below about
    800 pixels and never shrink a title below whole-word wrapping.
  [improvement] (2026-12-16) topic=platform field=none, contrast: the green layer labels ("Agentic
    data", "Unified governance", "Agentic work", "Agentic apps", 12px) still measure 3.74:1 on the
    mint rows in the warm theme. Fix: use the darker green ink token for small labels on mint.
  [improvement] (2026-12-16) topic=deck field=none, contrast: the 12px kickers (span.k) on the mint
    destination cards ("The stakes", "The outcome", "Act 8", "Choice", "Where it leads", "Next step")
    still measure 4.31 to 4.34:1 warm (3.77:1 on the active phases card) and 3.76 to 3.78:1 dark.
    Fix: darken the kicker ink on mint tints in warm and lighten it in dark until both clear 4.5:1.
  [improvement] (2026-12-16) topic=big-picture field=none, 1360 and 700 settled: new this round. The
    stakes card now reads "$234K of credit denied or never claimed last quarter", a loss, but the
    template paints the last flow card mint, the positive and recommended tint. Fix: let the
    destination card take a neutral or coral tint when the story marks it as a stake rather than an
    outcome.
  [improvement] (2026-12-16) topic=platform field=none: still open. Four rows are mint with solid
    borders and three are plain with dashed borders, with no legend saying what the difference means.
    Fix: add a one-line legend or a small "in this demo" tag on the filled rows.
  [improvement] (2026-12-16) topic=live-demo field=none: still open. Every act metric is green,
    including negative facts ("$135K expiring in 30 days", "78% to 0% Vantage recovery rate", "$55K
    credit at risk this week"). Fix: render the act metric in neutral or bold ink and keep green for
    outcomes.
  [improvement] (2026-12-16) topic=deck field=none, 700 wide: still open. On big-picture, phases, and
    close the stacked cards keep right-pointing arrows floating in the left margin, and card widths
    differ (the third card is wider on close, the second on big-picture), while intro turns them into
    down arrows. Fix: apply intro's down-arrow and equal-width rule to every flow row at narrow
    widths.
  [nit] (2026-12-16) topic=deck field=none, 1360 settled: still open. Big-picture, story, and close
    place one short card row mid-canvas with about 150 to 230 pixels of empty paper above and below;
    the phases and close cards keep their lower half empty. Fix: let the hero zoom (--hz) grow these
    rows a step.
  [nit] (2026-12-16) topic=platform field=products: still open. The Agentic work row spells out
    "artificial intelligence and business intelligence (AI/BI) dashboard", which wraps to two lines
    while every other row is one line. Fix: keep the expansion in the glossary or notes and label the
    link "AI/BI dashboard", as the live-demo acts do.
  [nit] (2026-12-16) topic=phases field=none: still open. The settled state already shows "augment"
    pressed, so the simulate augment state matches the settled view. Fix: start with no phase
    pressed, or accept the first chip as the default.
  [nit] (2026-12-16) topic=deck field=none: still open. On phases (1360 and 700) the phase chips sit
    about 12 pixels above the Worth confirming banner, and on one-decision (700) the banner sits about
    5 pixels under the Choice card. Fix: add the standard row gap above the discovery banner.

  Fixed since the last review
    None. The changed fields render cleanly at 1360: the Context, Control, Cost, and Choice cards
    each fit their text, the stakes card reads in full, and every live-demo link label sits on one or
    two lines inside its card.

Verdict
  Fails on the same three clipped or covered states, all template fixes (field=none) that the story
  changes could not reach. Fix the 700-wide story flow first, then the clipped end lockup and the
  inspect panel that covers its own card.

Review saved: /app/python/source_code/projects/1376bb3d-7e0f-417a-b36b-02c73282a30f/deck/pov_deck.html.visual-review.md
```

## Findings detail

- (2026-12-16) [blocker] topic=story field=none: at 700 wide the five flow cards collapse and each card's body text is hidden under the next card.
- (2026-12-16) [blocker] topic=end field=none: at 700 wide the centered lockup overflows the right edge; the final "s" is clipped.
- (2026-12-16) [blocker] topic=one-decision field=none: the inspect detail panel covers the lower part of the inspected card in all four inspect states.
- (2026-12-16) [improvement] topic=live-demo field=none: row one shrinks when Act 5 starts row two; reserve the two-row grid from build 0.
- (2026-12-16) [improvement] topic=live-demo field=none: at 700 wide act titles break mid-word and link labels wrap; use two columns.
- (2026-12-16) [improvement] topic=platform field=none: green layer labels on mint measure 3.74:1 warm.
- (2026-12-16) [improvement] topic=deck field=none: kickers on mint destination cards measure 4.31 to 4.34:1 warm (3.77:1 on phases) and about 3.78:1 dark.
- (2026-12-16) [improvement] topic=big-picture field=none: the stakes card states a $234K loss on the mint positive tint. New this round.
- (2026-12-16) [improvement] topic=platform field=none: filled versus dashed rows carry no legend.
- (2026-12-16) [improvement] topic=live-demo field=none: green metric lines state negative facts; use neutral ink.
- (2026-12-16) [improvement] topic=deck field=none: at 700 wide big-picture, phases, and close keep right arrows and uneven card widths.
- (2026-12-16) [nit] topic=deck field=none: big-picture, story, close, and phases leave wide empty bands at 1360; grow the hero row.
- (2026-12-16) [nit] topic=platform field=products: the Agentic work row spells out the AI/BI expansion and wraps to two lines; label it "AI/BI dashboard".
- (2026-12-16) [nit] topic=phases field=none: the augment simulate state matches the settled view.
- (2026-12-16) [nit] topic=deck field=none: tight gaps above the Worth confirming banner on phases and one-decision (700).
- Fixed: none this round; the changed story fields render cleanly at 1360.
