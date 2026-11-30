# StatCounter

Animated locale-aware metric counter (`vi`: `12.500`, `en`: `12,500`).

## When to use
- Only when the input `facts` contain a verified numeric metric.

## Slots & Limits
- `value`: number or string, max 10 graphemes
- `suffix?`: optional unit (`+`, `%`, `x`), max 8 graphemes
- `label`: metric description, max 40 graphemes
- `from?`: optional starting value (defaults to `0`)

## Duration
- `3s – 5s`
