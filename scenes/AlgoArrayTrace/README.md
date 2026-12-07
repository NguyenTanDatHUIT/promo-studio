# AlgoArrayTrace

Visualizes 2–10 indexed array elements with proportional value bars, color-coded cell state transitions, animated pointer pills, and step-synced explanations.

## When to use
- Use to trace array-based algorithms step by step (Binary Search, Two Pointers, Sliding Window, QuickSort, MergeSort, Kadane, Prefix Sum).

## Slots & Limits
- `title`: required heading, max 48 graphemes
- `items`: 2–10 items (`label` max 8 graphemes, optional numeric `value`)
- `targetLabel?`: optional target indicator (e.g. `"target = 23"`), max 32 graphemes
- `steps`: 1–8 trace steps (`caption` max 72 graphemes, optional `values[]`, `states[]`, `pointers[]`, `statusBadge?` max 28 graphemes)

## Duration
- `4s – 18s`
