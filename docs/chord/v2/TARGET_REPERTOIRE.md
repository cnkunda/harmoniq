# Chord Model v2 — Target Repertoire (owner-approved proxy list)

**Status:** frozen as the product-frequency proxy (owner: "make up the list
however you want"; Q3).
**Date:** 2026-12-02
**Use:** product-frequency weighting and qualitative validation for Commit 28.
This list is **not** a training corpus and no audio is assumed to be licensed.
Do not download, redistribute, or train on these recordings without the
licence track in `LICENCE_TRACKS.md`.

The list deliberately covers the target styles — blues, soul, rock, indie,
fingerstyle — with a bias toward the three named reference artists (Mayer,
Emmanuel, White). It is 40 songs; the owner may swap titles without breaking
the protocol as long as the quality-family weights below are re-frozen.

## List (40)

| # | Artist | Song | Style | Expected chord vocabulary |
| ---: | --- | --- | --- | --- |
| 1 | John Mayer | Neon | pop/blues | maj/min triads, 7ths, slash |
| 2 | John Mayer | Slow Dancing in a Burning Room | blues/soul | 7ths, 9ths, slash |
| 3 | John Mayer | Gravity | soul/blues | maj7/min7, 9ths, slash |
| 4 | John Mayer | Stop This Train | fingerstyle | maj/min, sus, add9 colour |
| 5 | John Mayer | Daughters | acoustic pop | maj/min, maj7, slash |
| 6 | John Mayer | Who Says | acoustic | maj/min, sus2, maj6 |
| 7 | John Mayer | Belief | rock/soul | min7, 7, slash |
| 8 | John Mayer | Waiting on the World to Change | soul | 7ths, 9ths |
| 9 | John Mayer | Queen of California | folk/rock | maj/min, sus, 7ths |
| 10 | John Mayer | Why Georgia | acoustic | maj/min, sus, maj7 |
| 11 | Tommy Emmanuel | Angelina | fingerstyle | maj/min, maj7, slash |
| 12 | Tommy Emmanuel | Classical Gas | fingerstyle | maj/min, dim, aug, slash |
| 13 | Tommy Emmanuel | Mombasa | fingerstyle/world | min, 7ths, sus |
| 14 | Tommy Emmanuel | Blue Moon | jazz/fingerstyle | maj7/min7, 7, slash |
| 15 | Tommy Emmanuel | Somewhere Over the Rainbow | fingerstyle | maj7/min7, slash |
| 16 | Tommy Emmanuel | The Journey | fingerstyle | maj/min, sus, 7ths |
| 17 | Tommy Emmanuel | Lewis & Clark | fingerstyle | maj/min, 7ths |
| 18 | Tommy Emmanuel | Rails | fingerstyle | maj/min, 7ths |
| 19 | Tommy Emmanuel | Tall Fiddler | fingerstyle | maj/min, 7ths |
| 20 | Jack White | Seven Nation Army | rock | min, power 5, maj |
| 21 | Jack White | Ball and Biscuit | blues/rock | 7ths, power 5, slash |
| 22 | Jack White | Dead Leaves and the Dirty Ground | rock | maj/min, power 5 |
| 23 | Jack White | Fell in Love with a Girl | rock | power 5, maj/min |
| 24 | Jack White | Hotel Yorba | folk/rock | maj/min, 7ths |
| 25 | Jack White | Icky Thump | rock | power 5, min |
| 26 | Jack White | Lazaretto | rock | maj/min, 7ths, power 5 |
| 27 | Jack White | Love Interruption | acoustic | min, maj, slash |
| 28 | Stevie Ray Vaughan | Pride and Joy | blues | 7ths, 9ths, slash |
| 29 | Stevie Ray Vaughan | Texas Flood | slow blues | 7ths, 9ths, slash |
| 30 | Jimi Hendrix | Little Wing | rock/blues | maj/min, 7ths, slash |
| 31 | Jimi Hendrix | Hey Joe | rock | maj/min, 7ths, slash |
| 32 | Eric Clapton | Tears in Heaven | acoustic | maj/min, maj7, slash |
| 33 | Eric Clapton | Layla | rock/blues | min7, 7, slash |
| 34 | Fleetwood Mac | Landslide | fingerstyle | maj/min, sus, slash |
| 35 | Fleetwood Mac | Never Going Back Again | fingerstyle | maj/min, sus |
| 36 | The Beatles | Blackbird | fingerstyle | maj/min, slash |
| 37 | The Beatles | Here Comes the Sun | acoustic pop | maj/min, maj7, sus |
| 38 | Radiohead | Street Spirit (Fade Out) | indie | min, sus, slash |
| 39 | Jeff Buckley | Hallelujah | fingerstyle | maj/min, slash |
| 40 | Bon Iver | Holocene | indie/folk | maj/min, sus, 7ths |

## Frozen quality-family weights

These are the proxy product-frequency weights used by the secondary weighted
view in `V2_EVAL_PROTOCOL.md`. They are derived from the repertoire above and
the WS3 raw-label distribution; they are **not** a claim about any specific
recording.

| Quality | Weight |
| --- | ---: |
| maj | 0.30 |
| min | 0.20 |
| 7 | 0.12 |
| maj7 | 0.07 |
| min7 | 0.10 |
| maj6 | 0.03 |
| min6 | 0.02 |
| sus2 | 0.02 |
| sus4 | 0.02 |
| dim | 0.02 |
| dim7 | 0.02 |
| hdim7 | 0.02 |
| minmaj7 | 0.01 |
| aug | 0.01 |
| N | 0.04 |
| **Total** | **1.00** |

Power `5` is intentionally absent as a class: it is evaluated as its collapsed
`maj` class and separately with the `power` flag (WS3 decision). Extensions
`9/11/13` are evaluated as their collapsed 7th classes with the
`simplified_extension` flag.

The machine-readable copy is
`docs/chord/v2/manifests/product_frequency_weights.json`; the eval harness
loads it for the weighted secondary view.
