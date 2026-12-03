# Chord Model v2 — Dataset Snapshot

Snapshot hash: `0dfea801c85d3b06904cd8b4cb1f213a3d7a7f3daa8a940bdf5bd5becf202bd1`
Feature version: `cqt144-hop0.1-l1-v1`
Entries: 2379 · Windows: 293,717 · Bytes: 2,462,812,382

## By source

| Source | Files | Windows |
| --- | ---: | ---: |
| egset12 | 12 | 244 |
| guitar_techs | 68 | 1,534 |
| guitarset | 360 | 7,200 |
| idmt_smt_guitar | 129 | 2,631 |
| rwc | 100 | 15,238 |
| slakh_fine | 1710 | 266,870 |

## By licence class

| Class | Files | Windows |
| --- | ---: | ---: |
| clean | 2150 | 275,848 |
| research | 229 | 17,869 |

## By domain

| Domain | Files |
| --- | ---: |
| di | 209 |
| full_mix | 100 |
| mic | 360 |
| synthetic | 1710 |

## Notes

- Features are derived CQT only; no raw audio is included.
- The manifest is content-addressed (sha256 per file + snapshot hash).
- Guitar-TECHS sidecars in the local mirror carry labels but not fine features; they are marked `features_available: false`.
- `slakh_fine` is included only when present and requested.
