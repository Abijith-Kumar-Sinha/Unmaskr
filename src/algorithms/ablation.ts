// Ablation switches for the paper's evaluation (scripts/eval/paper.ts).
// All false in the shipped extension — nothing in src/ext ever sets them.
// Each switch removes exactly one component so its contribution can be measured.
export const ABLATE = {
  noSkeleton: false, // compare raw labels: no UTS #39 folding (mixed-script check kept)
  noMixedScript: false, // drop the mixed-script homoglyph test
  uniformCosts: false, // every substitution costs 1 (plain Damerau–Levenshtein)
  noTranspose: false, // Levenshtein: an adjacent swap costs 2, not 1
  noHorspool: false, // no embedded-brand search
  noCorroboration: false, // embedded brand flags without lure / TLD / homoglyph evidence
  noDecoy: false, // no userinfo / brand-domain-as-subdomain signal
  noSecondary: false, // no suspicious-TLD or lure-word weight
  noGluedStrict: false, // regulated brand glued to a word (onlinehdfcbank.com) needs corroboration again
  noPopularityGate: false, // name-similarity checks also run on top-100k sites
  shortCoreRule: false, // experiment: short names need a disguise-type edit or corroboration
  noHosting: false, // free hosts (vercel.app, github.io) are not corroborating evidence
  noTokenFuzzy: false, // typos are only looked for in the whole label, not in its words
  noGluedGlobal: false, // a global brand glued to a neutral word (amazon699.net) needs corroboration
  noEstablished: false, // ignore the list of long-standing companion sites (src/data/established.ts)
  comboStrictOnly: false, // brand-as-a-word warns only for banks / payments / government (v0.3 rule)
}
export type AblationKey = keyof typeof ABLATE
export function resetAblation() {
  for (const k of Object.keys(ABLATE) as AblationKey[]) ABLATE[k] = false
}
