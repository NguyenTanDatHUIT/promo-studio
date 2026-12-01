# StepsHowItWorks

Presents 2–4 sequential steps with bouncing numbered badges and a progressive connecting track, with optional product showcase.

## When to use
- To explain setup, workflow, ordering, or usage steps.

## Slots & Limits
- `title?`: optional heading, max 32 graphemes
- `steps`: 2–4 items (`label` max 28 graphemes, `detail?` max 40 graphemes)
- `productAssetId?` / `productAssetIds?`: optional product image(s)
- `productPlacement?`: `'hero' | 'side' | 'inset' | 'backdrop'` (default `'side'`)
- `productFit?`: `'auto' | 'cutout' | 'photo'`

## Duration
- `4s – 8s`
