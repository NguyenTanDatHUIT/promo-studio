# PricingOffer

Displays verified price, optional strike-through original price, discount badge, up to 3 included perks, validity note, and optional product showcase. No fake countdown timers.

## When to use
- Only when verified `offer.price` or discount facts exist.

## Slots & Limits
- `price`: main price string, max 16 graphemes
- `oldPrice?`: original price, max 16 graphemes
- `discountBadge?`: discount pill, max 12 graphemes
- `note?`: offer note or validity date, max 40 graphemes
- `includes?`: up to 3 items, max 28 graphemes each
- `productAssetId?` / `productAssetIds?`: optional product image(s)
- `productPlacement?`: `'hero' | 'side' | 'inset' | 'backdrop'` (default `'side'`)
- `productFit?`: `'auto' | 'cutout' | 'photo'`

## Duration
- `3s – 6s`
