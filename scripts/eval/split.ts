// The dev / test wall shared by the benchmark and the trainer. FNV-1a: a fixed,
// content-based split that no later edit can shift.
export const fnv = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
export const bucket = (s: string) => (fnv(s) % 2 === 0 ? 'dev' : 'test')
