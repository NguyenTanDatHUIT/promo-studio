# AlgoComplexitySummary

Summarizes Time and Space Big-O complexity with metric cards, an animated Big-O growth comparison plot, and 2–4 concise engineering takeaways.

## When to use
- Use as the closing summary scene of an algorithm teaching video to consolidate Big-O performance, prerequisites, and production trade-offs.

## Slots & Limits
- `title`: required heading, max 48 graphemes
- `algorithmName`: required algorithm badge, max 36 graphemes
- `timeComplexity`: required Big-O time notation (e.g. `"O(log n)"`), max 24 graphemes
- `spaceComplexity`: required Big-O space notation (e.g. `"O(1)"`), max 24 graphemes
- `curveHighlight`: `'O(1)' | 'O(log n)' | 'O(n)' | 'O(n log n)' | 'O(n^2)'` (default `'O(log n)'`)
- `takeaways`: 2–4 bullet takeaways, max 64 graphemes each

## Duration
- `4s – 12s`
