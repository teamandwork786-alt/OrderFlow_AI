# plan.md history

`plan.md` is the team's living master plan. Its full history is kept in Git; this folder adds a readable snapshot after each slice integrated into local main.

## How to retrieve any version

- Every committed version: `git log --follow --format='%h %ad %s' --date=iso-strict -- plan.md`
- One version as text: `git show <commit>:plan.md`
- The version right after a slice was integrated: `git show integrated-<slice>:plan.md` (for example `git show integrated-S1C:plan.md`)
- The version before any delivered slice: `git show pre-delivery-main:plan.md`
- Differences between two versions: `git diff <commit-a> <commit-b> -- plan.md`
- Snapshot files in this folder: `plan-after-<slice>.md`, copied from `main` right after the slice's merge commit (identical to `git show integrated-<slice>:plan.md`)

## Rules followed during the integration

- Each delivered slice changes `plan.md` only in its header version line and by appending one change-log row (section 11) marked "awaiting review" (approved by the user with restrictions; see `docs/evidence/integration/prompts/03-decisions-after-1B-merge.txt`).
- Sections 9 and 10 (human sign-offs and decisions) are not changed by the agent; the automated Gate 3 check compares them with `pre-delivery-main` for every slice.

## Index of snapshots

| Snapshot | Merge commit | plan.md blob |
|---|---|---|
| `plan-after-S1C.md` | `539a918` (`integrated-S1C`) | `0c25dd35311a1bef3e3ffaf521b44144bf767233` (v03.3) |
| `plan-after-S1D.md` | `7cd936b` (`integrated-S1D`) | `c4f9fdad63a789bd481f747fa9fa4c7ecde54ddd` (v03.3) |
| `plan-after-S1E.md` | `38d064c` (`integrated-S1E`) | `95b277801db9ba74d4a7e96d106febec91dfa2d9` (v03.3) |
| `plan-after-S1F.md` | `964f64f` (`integrated-S1F`) | `faf41703e555711d855a9c29b0759f23c7c6d574` (v03.3) |
| `plan-after-S2A.md` | `c3ff711` (`integrated-S2A`) | `f10317c8142953a10ac6ff2bf8e08703619b978f` (v03.3) |
| `plan-after-S2B.md` | `7324608` (`integrated-S2B`) | `05a24fcd2ee5b477a1bbba249552067da8aa9048` (v03.3) |
| `plan-after-S2C.md` | `b74fabb` (merge; tag `integrated-S2C` is on `65f9b63`, same plan.md) | `7c7886953b575654ceb39c00a125d11bb7f2e734` (v03.3) |
| `plan-after-S3.md` | `57694ce` (`integrated-S3`) | `a38d09af07507380c87639613dfef438c052107c` (v03.3) |
| `plan-after-S4A.md` | `d42c680` (`integrated-S4A`) | `7cde4eab79dee35648343db3b17a5743a9b309b9` (v03.3) |
| `plan-after-S4B.md` | `4af9745` (`integrated-S4B`) | `c867d31c3e133533bddaa6f501ee9e2d96ca4be5` (v03.3) |
| `plan-after-S5A.md` | `75e8c4c` (`integrated-S5A`) | `af9971d41ddb71bef91ffefa1aee1d9e81553f9c` (v03.3) |
| `plan-after-S5B.md` | `5e819ff` (`integrated-S5B`) | `fe78205a829467ece2718d3058f0274ddff0c8d1` (v03.3) |
| `plan-after-S5C.md` | `575ab1e` (`integrated-S5C`) | `41570c98393d4d40482cb1d3d67e4ed6dff35e39` (v03.3) |

## Reconstruction check (2026-11-29T08:25+05:00)

- `git log --follow -- plan.md` lists 21 commits on `main`; 13 of them are the delivered slice implementation commits (`30e6889` S1C to `90a20e7` S5C).
- Each snapshot `plan-after-<slice>.md` is byte-identical to `git show integrated-<slice>:plan.md` (checked with `cmp` for all 13).
- `integrated-S2C` is on `65f9b63`, the evidence commit right after the S2C merge `b74fabb`; `plan.md` is identical in both.
- Final version: v03.3 (header changed once, by S1C, from v03.1); 13 change-log rows dated 28 Nov 2026, one per delivered slice, each "awaiting review". Sections 9 and 10 are unchanged since `pre-delivery-main`.
