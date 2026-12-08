# Paper results — commit cb5a0f0, 2026-12-08

Datasets: Tranco 50000 negatives; controlled 903; dnstwist 6449 (dnstwist44/all.csv, 12 dropped as also in Tranco); red-team 2658. 95 % CIs from 1000 bootstrap resamples.

## Head-to-head — controlled positives vs Tranco

| Detector | Recall % | FPR % | FP | Precision % | F1 % |
|---|---|---|---|---|---|
| Unmaskr (warn) | 91.6 [89.7–93.4] | 0.00 [0.00–0.01] | 1 | 99.9 [99.6–100.0] | 95.6 [94.5–96.5] |
| Unmaskr (block) | 30.1 [27.2–33.3] | 0.00 [0.00–0.01] | 1 | 99.6 [98.9–100.0] | 46.3 [42.8–50.0] |
| Unmaskr LR (warn) | 99.7 [99.2–100.0] | 0.34 [0.29–0.39] | 168 | 84.3 [82.3–86.3] | 91.3 [90.1–92.5] |
| Unmaskr LR (block) | 74.0 [71.1–76.7] | 0.11 [0.08–0.14] | 55 | 92.4 [90.4–94.2] | 82.2 [80.1–84.2] |
| Chrome rule (any UI) | 56.7 [53.5–59.9] | 0.05 [0.03–0.07] | 23 | 95.7 [93.9–97.3] | 71.2 [68.5–73.8] |
| Chrome rule (interstitial) | 12.8 [10.9–15.0] | 0.00 [0.00–0.01] | 2 | 98.3 [95.4–100.0] | 22.7 [19.6–26.0] |
| Levenshtein t=1 | 44.1 [41.0–47.4] | 0.38 [0.33–0.44] | 191 | 67.6 [64.3–71.0] | 53.4 [50.3–56.6] |
| Levenshtein t=2 | 55.1 [51.9–58.4] | 2.30 [2.17–2.42] | 1150 | 30.2 [28.6–32.0] | 39.0 [37.0–41.2] |

## Head-to-head — dnstwist positives vs Tranco

| Detector | Recall % | FPR % | FP | Precision % | F1 % |
|---|---|---|---|---|---|
| Unmaskr (warn) | 79.5 [78.5–80.4] | 0.00 [0.00–0.01] | 1 | 100.0 [99.9–100.0] | 88.6 [87.9–89.2] |
| Unmaskr (block) | 6.6 [6.0–7.2] | 0.00 [0.00–0.01] | 1 | 99.8 [99.3–100.0] | 12.4 [11.3–13.5] |
| Unmaskr LR (warn) | 89.7 [88.9–90.3] | 0.34 [0.29–0.39] | 168 | 97.2 [96.8–97.6] | 93.3 [92.8–93.7] |
| Unmaskr LR (block) | 38.3 [37.1–39.6] | 0.11 [0.08–0.14] | 55 | 97.8 [97.2–98.3] | 55.1 [53.9–56.4] |
| Chrome rule (any UI) | 63.9 [62.7–65.1] | 0.05 [0.03–0.07] | 23 | 99.4 [99.2–99.7] | 77.8 [76.9–78.7] |
| Chrome rule (interstitial) | 6.2 [5.6–6.8] | 0.00 [0.00–0.01] | 2 | 99.5 [98.7–100.0] | 11.6 [10.6–12.7] |
| Levenshtein t=1 | 64.8 [63.7–66.0] | 0.38 [0.33–0.44] | 191 | 95.6 [95.0–96.2] | 77.2 [76.4–78.1] |
| Levenshtein t=2 | 72.0 [70.9–73.1] | 2.30 [2.16–2.43] | 1150 | 80.1 [79.2–81.1] | 75.8 [75.0–76.7] |

## Head-to-head — dnstwistNew positives vs Tranco

| Detector | Recall % | FPR % | FP | Precision % | F1 % |
|---|---|---|---|---|---|
| Unmaskr (warn) | 77.3 [76.4–78.3] | 0.00 [0.00–0.01] | 1 | 100.0 [99.9–100.0] | 87.2 [86.6–87.8] |
| Unmaskr (block) | 5.9 [5.3–6.6] | 0.00 [0.00–0.01] | 1 | 99.7 [99.1–100.0] | 11.1 [10.0–12.3] |
| Unmaskr LR (warn) | 89.3 [88.5–90.0] | 0.34 [0.28–0.39] | 168 | 96.9 [96.4–97.4] | 92.9 [92.4–93.4] |
| Unmaskr LR (block) | 38.1 [36.8–39.3] | 0.11 [0.08–0.14] | 55 | 97.6 [96.9–98.2] | 54.8 [53.5–56.1] |
| Chrome rule (any UI) | 63.2 [62.1–64.5] | 0.05 [0.03–0.07] | 23 | 99.4 [99.1–99.6] | 77.3 [76.4–78.3] |
| Chrome rule (interstitial) | 5.6 [5.0–6.2] | 0.00 [0.00–0.01] | 2 | 99.4 [98.4–100.0] | 10.7 [9.6–11.7] |
| Levenshtein t=1 | 65.0 [63.8–66.2] | 0.38 [0.33–0.44] | 191 | 95.2 [94.5–95.9] | 77.3 [76.3–78.2] |
| Levenshtein t=2 | 72.1 [70.9–73.3] | 2.30 [2.17–2.43] | 1150 | 78.5 [77.5–79.5] | 75.2 [74.3–76.1] |

## Head-to-head — redteam positives vs Tranco

| Detector | Recall % | FPR % | FP | Precision % | F1 % |
|---|---|---|---|---|---|
| Unmaskr (warn) | 96.7 [96.0–97.3] | 0.00 [0.00–0.01] | 1 | 100.0 [99.9–100.0] | 98.3 [97.9–98.6] |
| Unmaskr (block) | 29.5 [27.6–31.2] | 0.00 [0.00–0.01] | 1 | 99.9 [99.6–100.0] | 45.5 [43.2–47.6] |
| Unmaskr LR (warn) | 87.3 [86.0–88.5] | 0.34 [0.29–0.39] | 168 | 93.2 [92.3–94.2] | 90.2 [89.3–91.0] |
| Unmaskr LR (block) | 47.5 [45.6–49.6] | 0.11 [0.08–0.14] | 55 | 95.8 [94.7–96.9] | 63.5 [61.7–65.3] |
| Chrome rule (any UI) | 13.6 [12.4–15.0] | 0.05 [0.03–0.07] | 23 | 94.0 [91.5–96.3] | 23.8 [21.9–25.8] |
| Chrome rule (interstitial) | 9.6 [8.5–10.6] | 0.00 [0.00–0.01] | 2 | 99.2 [98.0–100.0] | 17.4 [15.6–19.2] |
| Levenshtein t=1 | 51.4 [49.5–53.3] | 0.38 [0.33–0.44] | 191 | 87.7 [86.1–89.3] | 64.8 [63.1–66.5] |
| Levenshtein t=2 | 51.4 [49.6–53.2] | 2.30 [2.17–2.44] | 1150 | 54.3 [52.6–56.0] | 52.8 [51.2–54.4] |

## Recall by family — controlled

| Family | n | Unmaskr (warn) | Unmaskr (block) | Unmaskr LR (warn) | Chrome rule (any UI) | Chrome rule (interstitial) | Levenshtein t=1 |
|---|---|---|---|---|---|---|---|
| homoglyph | 152 | 100.0 | 99.3 | 100.0 | 94.1 | 76.3 | 42.8 |
| typo | 296 | 83.4 | 0.0 | 99.0 | 80.1 | 0.0 | 64.9 |
| digit-swap | 151 | 82.1 | 0.0 | 100.0 | 39.7 | 0.0 | 43.0 |
| combosquat | 152 | 100.0 | 50.0 | 100.0 | 47.4 | 0.0 | 0.0 |
| tld-swap | 76 | 100.0 | 59.2 | 100.0 | 0.0 | 0.0 | 100.0 |
| subdomain | 76 | 100.0 | 0.0 | 100.0 | 0.0 | 0.0 | 0.0 |

## Recall by family — dnstwist

| Family | n | Unmaskr (warn) | Unmaskr (block) | Unmaskr LR (warn) | Chrome rule (any UI) | Chrome rule (interstitial) | Levenshtein t=1 |
|---|---|---|---|---|---|---|---|
| addition | 701 | 93.0 | 0.0 | 93.0 | 73.3 | 0.0 | 92.9 |
| bitsquatting | 671 | 82.7 | 0.0 | 88.8 | 75.6 | 0.0 | 95.7 |
| dictionary | 1202 | 41.6 | 0.0 | 78.9 | 12.4 | 0.0 | 0.0 |
| homoglyph | 772 | 88.7 | 54.9 | 92.2 | 75.4 | 50.9 | 24.0 |
| hyphenation | 66 | 86.4 | 0.0 | 97.0 | 0.0 | 0.0 | 97.0 |
| insertion | 1183 | 89.6 | 0.0 | 96.6 | 82.8 | 0.0 | 96.9 |
| omission | 286 | 88.1 | 0.0 | 92.0 | 71.0 | 0.0 | 97.6 |
| repetition | 125 | 93.6 | 0.0 | 97.6 | 76.0 | 0.0 | 97.6 |
| replacement | 900 | 85.9 | 0.0 | 92.8 | 77.9 | 0.0 | 95.7 |
| transposition | 208 | 92.3 | 0.0 | 97.6 | 95.2 | 0.0 | 0.0 |
| vowel-swap | 170 | 82.9 | 0.0 | 90.0 | 89.4 | 0.0 | 98.2 |
| subdomain | 93 | 98.9 | 0.0 | 23.7 | 0.0 | 0.0 | 23.7 |
| various | 34 | 38.2 | 0.0 | 94.1 | 8.8 | 8.8 | 11.8 |
| cyrillic | 3 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| plural | 35 | 94.3 | 0.0 | 100.0 | 97.1 | 0.0 | 97.1 |

## Recall by family — dnstwistNew

| Family | n | Unmaskr (warn) | Unmaskr (block) | Unmaskr LR (warn) | Chrome rule (any UI) | Chrome rule (interstitial) | Levenshtein t=1 |
|---|---|---|---|---|---|---|---|
| addition | 650 | 92.5 | 0.0 | 92.5 | 71.8 | 0.0 | 92.3 |
| bitsquatting | 598 | 80.6 | 0.0 | 87.6 | 74.7 | 0.0 | 95.2 |
| dictionary | 1101 | 36.2 | 0.0 | 79.3 | 13.0 | 0.0 | 0.0 |
| homoglyph | 665 | 87.4 | 51.3 | 91.4 | 72.9 | 48.6 | 25.6 |
| hyphenation | 58 | 84.5 | 0.0 | 96.6 | 0.0 | 0.0 | 96.6 |
| insertion | 1107 | 88.9 | 0.0 | 96.4 | 82.5 | 0.0 | 96.7 |
| omission | 241 | 85.9 | 0.0 | 90.5 | 71.4 | 0.0 | 97.1 |
| repetition | 113 | 92.9 | 0.0 | 97.3 | 75.2 | 0.0 | 97.3 |
| replacement | 817 | 84.5 | 0.0 | 92.0 | 77.2 | 0.0 | 95.2 |
| transposition | 181 | 91.2 | 0.0 | 97.2 | 94.5 | 0.0 | 0.0 |
| vowel-swap | 153 | 81.0 | 0.0 | 88.9 | 88.2 | 0.0 | 98.0 |
| subdomain | 78 | 98.7 | 0.0 | 23.1 | 0.0 | 0.0 | 21.8 |
| various | 32 | 34.4 | 0.0 | 93.8 | 9.4 | 9.4 | 12.5 |
| cyrillic | 2 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| plural | 33 | 93.9 | 0.0 | 100.0 | 97.0 | 0.0 | 97.0 |

## Recall by family — redteam

| Family | n | Unmaskr (warn) | Unmaskr (block) | Unmaskr LR (warn) | Chrome rule (any UI) | Chrome rule (interstitial) | Levenshtein t=1 |
|---|---|---|---|---|---|---|---|
| userinfo-trick | 76 | 100.0 | 100.0 | 100.0 | 0.0 | 0.0 | 0.0 |
| domain-as-subdomain | 152 | 100.0 | 100.0 | 100.0 | 94.7 | 94.7 | 0.0 |
| combosquat-com | 1064 | 96.6 | 0.0 | 76.6 | 3.0 | 0.0 | 0.0 |
| brand-on-abused-tld | 760 | 99.5 | 53.3 | 95.9 | 0.0 | 0.0 | 100.0 |
| homoglyph-in-tld | 76 | 100.0 | 100.0 | 59.2 | 71.1 | 71.1 | 100.0 |
| bitsquat | 456 | 89.3 | 0.0 | 94.1 | 16.7 | 0.0 | 100.0 |
| indic-zero | 74 | 100.0 | 100.0 | 100.0 | 75.7 | 75.7 | 100.0 |

## Ablation (Unmaskr rules; recall % or FP count)

| Removed | controlled warn | controlled block | dnstwist warn | dnstwist block | dnstwistNew warn | dnstwistNew block | redteam warn | redteam block | Tranco warn FP | Tranco block FP |
|---|---|---|---|---|---|---|---|---|---|---|
| full | 91.6 | 30.1 | 79.5 | 6.6 | 77.3 | 5.9 | 96.7 | 29.5 | 1 | 1 |
| noSkeleton | 90.6 | 21.6 | 77.1 | 0.0 | 75.4 | 0.0 | 96.3 | 23.8 | 1 | 1 |
| noMixedScript | 91.4 | 28.3 | 79.5 | 6.6 | 77.3 | 5.9 | 96.7 | 29.5 | 1 | 1 |
| uniformCosts | 83.8 | 30.0 | 78.2 | 6.2 | 76.1 | 5.7 | 96.5 | 29.5 | 1 | 1 |
| noTranspose | 86.6 | 30.1 | 77.3 | 6.6 | 75.3 | 5.9 | 96.7 | 29.5 | 1 | 1 |
| noHorspool | 91.5 | 30.1 | 70.5 | 6.6 | 69.1 | 5.9 | 72.6 | 29.5 | 1 | 1 |
| noCorroboration | 91.6 | 30.1 | 89.6 | 6.6 | 88.6 | 5.9 | 98.0 | 29.5 | 1 | 1 |
| noDecoy | 91.6 | 30.1 | 79.5 | 6.6 | 77.3 | 5.9 | 93.8 | 20.9 | 0 | 0 |
| noSecondary | 91.6 | 16.7 | 79.5 | 6.6 | 77.3 | 5.9 | 96.7 | 14.2 | 1 | 1 |
| noGluedStrict | 91.6 | 30.1 | 77.3 | 6.6 | 76.1 | 5.9 | 96.7 | 29.5 | 1 | 1 |
| noPopularityGate | 91.8 | 30.1 | 79.5 | 6.6 | 77.4 | 5.9 | 96.7 | 29.5 | 96 | 1 |
| shortCoreRule | 90.0 | 30.1 | 74.0 | 6.6 | 72.4 | 5.9 | 94.6 | 29.5 | 1 | 1 |
| comboStrictOnly | 91.6 | 30.1 | 75.7 | 6.6 | 73.2 | 5.9 | 86.5 | 29.5 | 1 | 1 |

## LR calibration (held-out 30 %)

Raw (class-weighted LR): Brier 0.0183, ECE 0.0407. Platt-scaled (fit on train split): Brier 0.0106, ECE 0.0061. Base rate 12.82 %, threshold 0.87, held-out real recall 94.9 %, held-out FPR 0.57 %.

| Bin | raw n | raw mean p | raw observed | Platt n | Platt mean p | Platt observed |
|---|---|---|---|---|---|---|
| 0.0–0.1 | 13200 | 0.019 | 0.002 | 14681 | 0.006 | 0.004 |
| 0.1–0.2 | 935 | 0.140 | 0.013 | 181 | 0.142 | 0.072 |
| 0.2–0.3 | 328 | 0.242 | 0.034 | 61 | 0.243 | 0.098 |
| 0.3–0.4 | 187 | 0.350 | 0.048 | 43 | 0.349 | 0.209 |
| 0.4–0.5 | 125 | 0.445 | 0.056 | 32 | 0.443 | 0.188 |
| 0.5–0.6 | 90 | 0.549 | 0.067 | 25 | 0.563 | 0.400 |
| 0.6–0.7 | 57 | 0.649 | 0.105 | 32 | 0.661 | 0.813 |
| 0.7–0.8 | 55 | 0.754 | 0.200 | 69 | 0.754 | 0.884 |
| 0.8–0.9 | 55 | 0.851 | 0.345 | 297 | 0.862 | 0.953 |
| 0.9–1.0 | 2174 | 0.986 | 0.965 | 1785 | 0.971 | 0.971 |

## Latency (ms per verdict, Tranco sweep)

| Detector | mean | p50 | p95 | p99 | max |
|---|---|---|---|---|---|
| unmaskr | 0.456 | 0.432 | 0.789 | 0.980 | 32.97 |
| lr | 0.421 | 0.402 | 0.731 | 0.914 | 27.61 |
| chrome | 0.019 | 0.019 | 0.025 | 0.030 | 0.35 |

## False alarms on held-out sites (Tranco ranks 100,001–1M, below the popularity gate; 180000 never inspected)

- Unmaskr (warn): 161 (0.089 %)
- Unmaskr (block): 1 (0.001 %)
- Unmaskr LR (warn): 230 (0.128 %)
- Unmaskr LR (block): 72 (0.040 %)
- Chrome rule (any UI): 35 (0.019 %)
- Chrome rule (interstitial): 1 (0.001 %)
- Levenshtein t=1: 118 (0.066 %)
- Levenshtein t=2: 1653 (0.918 %)

## Benign controls (IDNs, official + popular domains) flagged

- Unmaskr (warn): 0 / 218
- Unmaskr (block): 0 / 218
- Unmaskr LR (warn): 0 / 218
- Unmaskr LR (block): 0 / 218
- Chrome rule (any UI): 0 / 218
- Chrome rule (interstitial): 0 / 218
- Levenshtein t=1: 0 / 218
- Levenshtein t=2: 0 / 218
