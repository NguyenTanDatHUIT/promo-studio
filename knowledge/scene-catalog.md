# Scene Catalog (`knowledge/scene-catalog.md`)

> Auto-generated from `scenes/*/schema.ts` and `scenes/*/README.md` by `scripts/gen-scene-catalog.ts`. Do not edit by hand.

Total scenes: **12**

| ID | Tên | Khi nào dùng | Thời lượng (s) | Điều kiện dữ kiện | Giới hạn slot (graphemes) |
|---|---|---|---:|---|---|
| `HookTitle` | Hook Title | Luôn là cảnh đầu tiên để nêu vấn đề hoặc lợi ích nổi bật nhất. | 2–4s | Không bắt buộc | `headline`: 48, `headlineMaxWords`: 8, `kicker`: 28 |
| `ProblemPain` | Problem Pain | Ngay sau HookTitle khi cần chỉ ra bất tiện mà khách hàng đang gặp. | 3–6s | Không bắt buộc | `title`: 40, `point`: 36, `maxPoints`: 3 |
| `ProductHero` | Product Hero | Khi ra mắt sản phẩm chính ở đoạn giải pháp. | 3–6s | Không bắt buộc | `productName`: 28, `tagline`: 44, `badge`: 16 |
| `FeatureTriplet` | Feature Triplet | Khi liệt kê lợi ích hoặc tính năng chính một cách súc tích. | 4–7s | Không bắt buộc | `title`: 32, `itemLabel`: 24, `itemDetail`: 40, `minItems`: 2, `maxItems`: 3 |
| `BeforeAfter` | Before / After | Chỉ dùng khi người dùng cung cấp hai ảnh thật hoặc hai trạng thái thật. | 3–6s | two_real_states_or_images | `beforeLabel`: 16, `afterLabel`: 16, `caption`: 40 |
| `ScreenshotShowcase` | Screenshot Showcase | Khi cần trình diễn giao diện trang đích, báo giá hoặc ứng dụng. | 4–7s | Không bắt buộc | `caption`: 44 |
| `StatCounter` | Stat Counter | Use only when a verified number exists in project facts. | 3–5s | stat | `value`: 10, `suffix`: 8, `label`: 40 |
| `Testimonial` | Testimonial | Use only when the user provided a real testimonial and permission to show it. | 4–7s | testimonial | `quote`: 120, `author`: 32, `role`: 32 |
| `PricingOffer` | Pricing & Offer | Use only when offer.price or discount exists in verified facts. Never invent prices or fake countdowns. | 3–6s | offer.price | `price`: 16, `oldPrice`: 16, `discountBadge`: 12, `note`: 40, `includeItem`: 28 |
| `StepsHowItWorks` | Steps How It Works | Use to explain installation, ordering, onboarding, or how the product works. | 4–8s | Không bắt buộc | `title`: 32, `label`: 28, `detail`: 40 |
| `LogoReveal` | Logo Reveal | Use as an opening brand sting or closing brand lockup when a logo asset exists. | 2–4s | brand.logo | `tagline`: 44 |
| `CtaEndcard` | CTA Endcard | Always use as the final scene of the video. | 3–6s | Không bắt buộc | `cta`: 32, `contact`: 40, `badge`: 16 |

## HookTitle (Hook Title)
- **Mục đích:** Mở đầu gây chú ý trong 2-4 giây đầu tiên.
- **Khi nào dùng:** Luôn là cảnh đầu tiên để nêu vấn đề hoặc lợi ích nổi bật nhất.
- **Thời lượng:** 2–4s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `headline`: 48, `headlineMaxWords`: 8, `kicker`: 28
- **Ghi chú:** **Mục đích:** Mở đầu gây chú ý trong 2–4 giây đầu.

## ProblemPain (Problem Pain)
- **Mục đích:** Nêu 1–3 nỗi đau thường gặp để tạo đồng cảm.
- **Khi nào dùng:** Ngay sau HookTitle khi cần chỉ ra bất tiện mà khách hàng đang gặp.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `title`: 40, `point`: 36, `maxPoints`: 3
- **Ghi chú:** **Mục đích:** Gợi sự đồng cảm nhẹ nhàng với 1–3 vấn đề thực tế của người xem.

## ProductHero (Product Hero)
- **Mục đích:** Giới thiệu sản phẩm nổi bật với ảnh lớn và thông điệp ngắn.
- **Khi nào dùng:** Khi ra mắt sản phẩm chính ở đoạn giải pháp.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `productName`: 28, `tagline`: 44, `badge`: 16
- **Ghi chú:** **Mục đích:** Giới thiệu sản phẩm nổi bật với ảnh lớn (ưu tiên nền trong suốt) và tagline ngắn.

## FeatureTriplet (Feature Triplet)
- **Mục đích:** Trình bày 2–3 điểm nổi bật của sản phẩm kèm biểu tượng.
- **Khi nào dùng:** Khi liệt kê lợi ích hoặc tính năng chính một cách súc tích.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `title`: 32, `itemLabel`: 24, `itemDetail`: 40, `minItems`: 2, `maxItems`: 3
- **Ghi chú:** **Mục đích:** Trình bày 2–3 tính năng hoặc lợi ích nổi bật nhất kèm icon.

## BeforeAfter (Before / After)
- **Mục đích:** So sánh trực quan hai trạng thái trước và sau khi dùng sản phẩm.
- **Khi nào dùng:** Chỉ dùng khi người dùng cung cấp hai ảnh thật hoặc hai trạng thái thật.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** two_real_states_or_images
- **Slots:** `beforeLabel`: 16, `afterLabel`: 16, `caption`: 40
- **Ghi chú:** **Mục đích:** Quét thanh trượt từ trái sang phải để so sánh trực quan trước / sau.

## ScreenshotShowcase (Screenshot Showcase)
- **Mục đích:** Hiển thị ảnh chụp trang web hoặc ứng dụng trong khung thiết bị cuộn nhẹ.
- **Khi nào dùng:** Khi cần trình diễn giao diện trang đích, báo giá hoặc ứng dụng.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `caption`: 44
- **Ghi chú:** **Mục đích:** Hiển thị ảnh chụp trang web/ứng dụng trong khung `browser`, `phone`, hoặc `none` với cuộn nhẹ và vùng nhấn mạnh.

## StatCounter (Stat Counter)
- **Mục đích:** Highlight one verified metric or milestone with an animated count-up.
- **Khi nào dùng:** Use only when a verified number exists in project facts.
- **Thời lượng:** 3–5s
- **Điều kiện dữ kiện:** stat
- **Slots:** `value`: 10, `suffix`: 8, `label`: 40
- **Ghi chú:** Animated locale-aware metric counter (`vi`: `12.500`, `en`: `12,500`).

## Testimonial (Testimonial)
- **Mục đích:** Display a verified customer quote with attribution.
- **Khi nào dùng:** Use only when the user provided a real testimonial and permission to show it.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** testimonial
- **Slots:** `quote`: 120, `author`: 32, `role`: 32
- **Ghi chú:** Customer quote card with decorative quote mark and optional avatar.

## PricingOffer (Pricing & Offer)
- **Mục đích:** Show verified product price, original price strike-through, discount badge, and key perks.
- **Khi nào dùng:** Use only when offer.price or discount exists in verified facts. Never invent prices or fake countdowns.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** offer.price
- **Slots:** `price`: 16, `oldPrice`: 16, `discountBadge`: 12, `note`: 40, `includeItem`: 28
- **Ghi chú:** Displays verified price, optional strike-through original price, discount badge, up to 3 included perks, and validity note. No fake countdown timers.

## StepsHowItWorks (Steps How It Works)
- **Mục đích:** Explain a 2–4 step process clearly with numbered badges and a progress connector.
- **Khi nào dùng:** Use to explain installation, ordering, onboarding, or how the product works.
- **Thời lượng:** 4–8s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `title`: 32, `label`: 28, `detail`: 40
- **Ghi chú:** Presents 2–4 sequential steps with bouncing numbered badges and a progressive connecting track.

## LogoReveal (Logo Reveal)
- **Mục đích:** Showcase the brand logo with a radial glow and optional tagline.
- **Khi nào dùng:** Use as an opening brand sting or closing brand lockup when a logo asset exists.
- **Thời lượng:** 2–4s
- **Điều kiện dữ kiện:** brand.logo
- **Slots:** `tagline`: 44
- **Ghi chú:** Centered brand logo reveal with radial glow ring and optional tagline.

## CtaEndcard (CTA Endcard)
- **Mục đích:** Closing call-to-action card with contact info, optional logo, badge, and QR code.
- **Khi nào dùng:** Always use as the final scene of the video.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Slots:** `cta`: 32, `contact`: 40, `badge`: 16
- **Ghi chú:** Final call-to-action scene with pulsing CTA button, contact line, optional brand logo, badge, and QR code.
