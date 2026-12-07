# AlgoDpTable

Visualizes 1D or 2D Dynamic Programming and Hash/Memoization tables with recurrence formula badges, dependency transitions (`source` -> `target`), and step captions.

## When to use
- Use to trace state recurrence tables in Dynamic Programming (Fibonacci, Climbing Stairs, Coin Change, Knapsack, LCS, Edit Distance) or Hash Map lookup states.

## Slots & Limits
- `title`: required heading, max 48 graphemes
- `formula?`: optional recurrence formula (e.g. `"dp[i] = dp[i-1] + dp[i-2]"`), max 64 graphemes
- `colHeaders`: 2–8 column headers, max 8 graphemes each
- `rowHeaders`: 1–6 row headers, max 10 graphemes each
- `steps`: 1–8 trace steps (`caption` max 72 graphemes, `cells` rows x cols matrix of max 8 graphemes, `highlights?` `{ r, c, role?: 'target' | 'source' | 'done' }`)

## Duration
- `4s – 20s`
