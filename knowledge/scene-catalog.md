# Scene Catalog (`knowledge/scene-catalog.md`)

> Auto-generated from `scenes/*/schema.ts` and `scenes/*/README.md` by `scripts/gen-scene-catalog.ts`. Do not edit by hand.

Total scenes: **18**

## Shared Product Stage Props (`scenes/_shared/product-stage`)
- `productAssetId`: ID ảnh sản phẩm chính (chuỗi).
- `productAssetIds`: mảng 1–6 ID ảnh sản phẩm (tự chuyển mờ chéo theo thời lượng cảnh).
- `productPlacement`: `'hero' | 'side' | 'inset' | 'backdrop'` (vị trí và tỷ lệ khung ảnh sản phẩm).
- `productFit`: `'auto' | 'cutout' | 'photo'` (`auto` tự nhận diện PNG nền trong suốt vs ảnh chụp có nền; ảnh `< 800px` dùng khung viền mềm và giới hạn phóng `<= 1.6x`).

| ID | Tên | Khi nào dùng | Thời lượng (s) | Điều kiện dữ kiện | Ảnh sản phẩm | Giới hạn slot (graphemes) |
|---|---|---|---:|---|---|---|
| `HookTitle` | Hook Title | Luôn là cảnh đầu tiên để nêu vấn đề hoặc lợi ích nổi bật nhất. | 2–4s | Không bắt buộc | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `hero`) | `headline`: 48, `headlineMaxWords`: 8, `kicker`: 28 |
| `ProblemPain` | Problem Pain | Ngay sau HookTitle khi cần chỉ ra bất tiện mà khách hàng đang gặp. | 3–6s | Không bắt buộc | Có: `inset`, `side`, `hero`, `backdrop` (mặc định `inset`) | `title`: 40, `point`: 36, `maxPoints`: 3 |
| `ProductHero` | Product Hero | Khi ra mắt sản phẩm chính ở đoạn giải pháp. | 3–6s | Không bắt buộc | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `hero`) | `productName`: 28, `tagline`: 44, `badge`: 16 |
| `FeatureTriplet` | Feature Triplet | Khi liệt kê lợi ích hoặc tính năng chính một cách súc tích. | 4–7s | Không bắt buộc | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `side`) | `title`: 32, `itemLabel`: 24, `itemDetail`: 40, `minItems`: 2, `maxItems`: 3 |
| `BeforeAfter` | Before / After | Chỉ dùng khi người dùng cung cấp hai ảnh thật hoặc hai trạng thái thật. | 3–6s | two_real_states_or_images | Không (asset riêng) | `beforeLabel`: 16, `afterLabel`: 16, `caption`: 40 |
| `ScreenshotShowcase` | Screenshot Showcase | Khi cần trình diễn giao diện trang đích, báo giá hoặc ứng dụng. | 4–7s | Không bắt buộc | Không (asset riêng) | `caption`: 44 |
| `StatCounter` | Stat Counter | Use only when a verified number exists in project facts. | 3–5s | stat | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `side`) | `value`: 10, `suffix`: 8, `label`: 40 |
| `Testimonial` | Testimonial | Use only when the user provided a real testimonial and permission to show it. | 4–7s | testimonial | Không (asset riêng) | `quote`: 120, `author`: 32, `role`: 32 |
| `PricingOffer` | Pricing & Offer | Use only when offer.price or discount exists in verified facts. Never invent prices or fake countdowns. | 3–6s | offer.price | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `side`) | `price`: 16, `oldPrice`: 16, `discountBadge`: 12, `note`: 40, `includeItem`: 28 |
| `StepsHowItWorks` | Steps How It Works | Use to explain installation, ordering, onboarding, or how the product works. | 4–8s | Không bắt buộc | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `side`) | `title`: 32, `label`: 28, `detail`: 40 |
| `LogoReveal` | Logo Reveal | Use as an opening brand sting or closing brand lockup when a logo asset exists. | 2–4s | brand.logo | Không (asset riêng) | `tagline`: 44 |
| `CtaEndcard` | CTA Endcard | Always use as the final scene of the video. | 3–6s | Không bắt buộc | Có: `hero`, `side`, `inset`, `backdrop` (mặc định `side`) | `cta`: 32, `contact`: 40, `badge`: 16 |
| `AlgoConceptIntro` | Algorithm Concept Intro | Use as the opening scene or concept overview of an algorithm teaching video. | 3–8s | Không bắt buộc | Không (asset riêng) | `title`: 56, `subtitle`: 90, `categoryBadge`: 28, `inputExample`: 48, `outputExample`: 48, `goalNote`: 64 |
| `AlgoArrayTrace` | Algorithm Array Trace | Use for Binary Search, Two Pointers, Sliding Window, Sorting (QuickSort, MergeSort, BubbleSort), or prefix arrays. | 4–18s | Không bắt buộc | Không (asset riêng) | `title`: 48, `itemLabel`: 8, `targetLabel`: 32, `stepCaption`: 72, `pointerName`: 10, `statusBadge`: 28 |
| `AlgoCodeTrace` | Algorithm Code Trace | Use to connect visual algorithm intuition to clean Python, TypeScript, C++, Java, or pseudocode implementation. | 4–20s | Không bắt buộc | Không (asset riêng) | `title`: 48, `codeLine`: 64, `stepNote`: 72, `varName`: 16, `varValue`: 24 |
| `AlgoGraphTrace` | Algorithm Graph Trace | Use for BFS, DFS, Dijkstra, Bellman-Ford, Topological Sort, Minimum Spanning Tree, or Binary Tree traversals. | 4–20s | Không bắt buộc | Không (asset riêng) | `title`: 48, `nodeId`: 8, `nodeLabel`: 10, `nodeSublabel`: 12, `edgeWeight`: 8, `auxTitle`: 20, `auxItem`: 14, `stepCaption`: 72 |
| `AlgoDpTable` | Algorithm DP & Hash Table | Use for Fibonacci, Climbing Stairs, Coin Change, Knapsack, LCS, Edit Distance, or Hash Map state tables. | 4–20s | Không bắt buộc | Không (asset riêng) | `title`: 48, `formula`: 64, `colHeader`: 8, `rowHeader`: 10, `cellValue`: 8, `stepCaption`: 72 |
| `AlgoComplexitySummary` | Algorithm Complexity Summary | Use as the closing summary scene of an algorithm teaching video to consolidate Big-O performance and real-world caveats. | 4–12s | Không bắt buộc | Không (asset riêng) | `title`: 48, `algorithmName`: 36, `timeComplexity`: 24, `spaceComplexity`: 24, `takeaway`: 64 |

## HookTitle (Hook Title)
- **Mục đích:** Mở đầu gây chú ý trong 2-4 giây đầu tiên.
- **Khi nào dùng:** Luôn là cảnh đầu tiên để nêu vấn đề hoặc lợi ích nổi bật nhất.
- **Thời lượng:** 2–4s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit`, `assetId` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `hero`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — Khi có ảnh sản phẩm: nửa trên (9:16) hoặc bên phải (16:9) hiển thị sản phẩm, tiêu đề gọn bên dưới/trái.
- **Slots:** `headline`: 48, `headlineMaxWords`: 8, `kicker`: 28
- **Ghi chú:** **Mục đích:** Mở đầu gây chú ý trong 2–4 giây đầu.

## ProblemPain (Problem Pain)
- **Mục đích:** Nêu 1–3 nỗi đau thường gặp để tạo đồng cảm.
- **Khi nào dùng:** Ngay sau HookTitle khi cần chỉ ra bất tiện mà khách hàng đang gặp.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `inset`, `side`, `hero`, `backdrop`, mặc định `inset`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — Có thể đặt ảnh sản phẩm làm nền mờ (backdrop) hoặc góc giải pháp (inset/side) cuối cảnh.
- **Slots:** `title`: 40, `point`: 36, `maxPoints`: 3
- **Ghi chú:** **Mục đích:** Gợi sự đồng cảm nhẹ nhàng với 1–3 vấn đề thực tế của người xem.

## ProductHero (Product Hero)
- **Mục đích:** Giới thiệu sản phẩm nổi bật với ảnh lớn và thông điệp ngắn.
- **Khi nào dùng:** Khi ra mắt sản phẩm chính ở đoạn giải pháp.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit`, `assetId` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `hero`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — 9:16: vùng ảnh ≥ 45% chiều cao (tránh đáy 380px và phụ đề 62–80%); 16:9: ≥ 50% chiều rộng.
- **Slots:** `productName`: 28, `tagline`: 44, `badge`: 16
- **Ghi chú:** **Mục đích:** Giới thiệu sản phẩm nổi bật với ảnh lớn (tự nhận diện cutout/ảnh chụp) và tagline ngắn.

## FeatureTriplet (Feature Triplet)
- **Mục đích:** Trình bày 2–3 điểm nổi bật của sản phẩm kèm biểu tượng.
- **Khi nào dùng:** Khi liệt kê lợi ích hoặc tính năng chính một cách súc tích.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `side`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — 9:16: ảnh sản phẩm phía trên, 2–3 thẻ tính năng bên dưới; 16:9: ảnh bên trái, thẻ tính năng bên phải.
- **Slots:** `title`: 32, `itemLabel`: 24, `itemDetail`: 40, `minItems`: 2, `maxItems`: 3
- **Ghi chú:** **Mục đích:** Trình bày 2–3 tính năng hoặc lợi ích nổi bật nhất kèm icon.

## BeforeAfter (Before / After)
- **Mục đích:** So sánh trực quan hai trạng thái trước và sau khi dùng sản phẩm.
- **Khi nào dùng:** Chỉ dùng khi người dùng cung cấp hai ảnh thật hoặc hai trạng thái thật.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** two_real_states_or_images
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `beforeLabel`: 16, `afterLabel`: 16, `caption`: 40
- **Ghi chú:** **Mục đích:** Quét thanh trượt từ trái sang phải để so sánh trực quan trước / sau.

## ScreenshotShowcase (Screenshot Showcase)
- **Mục đích:** Hiển thị ảnh chụp trang web hoặc ứng dụng trong khung thiết bị cuộn nhẹ.
- **Khi nào dùng:** Khi cần trình diễn giao diện trang đích, báo giá hoặc ứng dụng.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `caption`: 44
- **Ghi chú:** **Mục đích:** Hiển thị ảnh chụp trang web/ứng dụng trong khung `browser`, `phone`, hoặc `none` với cuộn nhẹ và vùng nhấn mạnh.

## StatCounter (Stat Counter)
- **Mục đích:** Highlight one verified metric or milestone with an animated count-up.
- **Khi nào dùng:** Use only when a verified number exists in project facts.
- **Thời lượng:** 3–5s
- **Điều kiện dữ kiện:** stat
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `side`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — Hiển thị sản phẩm bên cạnh (16:9) hoặc phía trên/dưới thẻ số liệu (9:16).
- **Slots:** `value`: 10, `suffix`: 8, `label`: 40
- **Ghi chú:** Animated locale-aware metric counter (`vi`: `12.500`, `en`: `12,500`), with optional product showcase.

## Testimonial (Testimonial)
- **Mục đích:** Display a verified customer quote with attribution.
- **Khi nào dùng:** Use only when the user provided a real testimonial and permission to show it.
- **Thời lượng:** 4–7s
- **Điều kiện dữ kiện:** testimonial
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `quote`: 120, `author`: 32, `role`: 32
- **Ghi chú:** Customer quote card with decorative quote mark and optional avatar.

## PricingOffer (Pricing & Offer)
- **Mục đích:** Show verified product price, original price strike-through, discount badge, and key perks.
- **Khi nào dùng:** Use only when offer.price or discount exists in verified facts. Never invent prices or fake countdowns.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** offer.price
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `side`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — Hiển thị sản phẩm cạnh bảng giá (16:9) hoặc phía trên bảng giá (9:16).
- **Slots:** `price`: 16, `oldPrice`: 16, `discountBadge`: 12, `note`: 40, `includeItem`: 28
- **Ghi chú:** Displays verified price, optional strike-through original price, discount badge, up to 3 included perks, validity note, and optional product showcase. No fake countdown timers.

## StepsHowItWorks (Steps How It Works)
- **Mục đích:** Explain a 2–4 step process clearly with numbered badges and a progress connector.
- **Khi nào dùng:** Use to explain installation, ordering, onboarding, or how the product works.
- **Thời lượng:** 4–8s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `side`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — 9:16: ảnh sản phẩm ở nửa trên, các bước phía dưới; 16:9: ảnh bên trái, các bước bên phải.
- **Slots:** `title`: 32, `label`: 28, `detail`: 40
- **Ghi chú:** Presents 2–4 sequential steps with bouncing numbered badges and a progressive connecting track, with optional product showcase.

## LogoReveal (Logo Reveal)
- **Mục đích:** Showcase the brand logo with a radial glow and optional tagline.
- **Khi nào dùng:** Use as an opening brand sting or closing brand lockup when a logo asset exists.
- **Thời lượng:** 2–4s
- **Điều kiện dữ kiện:** brand.logo
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `tagline`: 44
- **Ghi chú:** Centered brand logo reveal with radial glow ring and optional tagline.

## CtaEndcard (CTA Endcard)
- **Mục đích:** Closing call-to-action card with contact info, optional logo, badge, QR code, and product visual.
- **Khi nào dùng:** Always use as the final scene of the video.
- **Thời lượng:** 3–6s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Props: `productAssetId`, `productAssetIds`, `productPlacement`, `productFit` | Placement: `hero`, `side`, `inset`, `backdrop`, mặc định `side`; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`) — Hiển thị ảnh sản phẩm cùng nút CTA, logo và thông tin liên hệ.
- **Slots:** `cta`: 32, `contact`: 40, `badge`: 16
- **Ghi chú:** Final call-to-action scene with pulsing CTA button, contact line, optional brand logo, badge, QR code, and optional product showcase.

## AlgoConceptIntro (Algorithm Concept Intro)
- **Mục đích:** Introduce an IT algorithm problem statement, category badge, and Input -> Algorithm -> Output contract.
- **Khi nào dùng:** Use as the opening scene or concept overview of an algorithm teaching video.
- **Thời lượng:** 3–8s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 56, `subtitle`: 90, `categoryBadge`: 28, `inputExample`: 48, `outputExample`: 48, `goalNote`: 64
- **Ghi chú:** Introduces an IT algorithm or data-structure topic with a category badge, editorial title, problem subtitle, and an animated Input -> Algorithm -> Output specification card.

## AlgoArrayTrace (Algorithm Array Trace)
- **Mục đích:** Visualize indexed array cells, proportional value bars, pointer movements, and cell state transitions step by step.
- **Khi nào dùng:** Use for Binary Search, Two Pointers, Sliding Window, Sorting (QuickSort, MergeSort, BubbleSort), or prefix arrays.
- **Thời lượng:** 4–18s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 48, `itemLabel`: 8, `targetLabel`: 32, `stepCaption`: 72, `pointerName`: 10, `statusBadge`: 28
- **Ghi chú:** Visualizes 2–10 indexed array elements with proportional value bars, color-coded cell state transitions, animated pointer pills, and step-synced explanations.

## AlgoCodeTrace (Algorithm Code Trace)
- **Mục đích:** Step through syntax-highlighted source code with animated active-line highlights and live Watch Variables.
- **Khi nào dùng:** Use to connect visual algorithm intuition to clean Python, TypeScript, C++, Java, or pseudocode implementation.
- **Thời lượng:** 4–20s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 48, `codeLine`: 64, `stepNote`: 72, `varName`: 16, `varValue`: 24
- **Ghi chú:** Displays a sleek syntax-highlighted IDE window (Python, JavaScript, TypeScript, C++, Java, or Pseudocode) with animated active-line highlights, live Watch Variables, and step explanations.

## AlgoGraphTrace (Algorithm Graph Trace)
- **Mục đích:** Visualize directed or undirected graph/tree traversals, edge weights, node distances, and Queue/Stack frontier state.
- **Khi nào dùng:** Use for BFS, DFS, Dijkstra, Bellman-Ford, Topological Sort, Minimum Spanning Tree, or Binary Tree traversals.
- **Thời lượng:** 4–20s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 48, `nodeId`: 8, `nodeLabel`: 10, `nodeSublabel`: 12, `edgeWeight`: 8, `auxTitle`: 20, `auxItem`: 14, `stepCaption`: 72
- **Ghi chú:** Visualizes directed or undirected graphs and trees with edge weights, arrowheads, distance/level sublabels, and a Queue/Stack/PriorityQueue strip.

## AlgoDpTable (Algorithm DP & Hash Table)
- **Mục đích:** Visualize 1D/2D Dynamic Programming or Hash tables with recurrence formula, source-to-target transitions, and cell states.
- **Khi nào dùng:** Use for Fibonacci, Climbing Stairs, Coin Change, Knapsack, LCS, Edit Distance, or Hash Map state tables.
- **Thời lượng:** 4–20s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 48, `formula`: 64, `colHeader`: 8, `rowHeader`: 10, `cellValue`: 8, `stepCaption`: 72
- **Ghi chú:** Visualizes 1D or 2D Dynamic Programming and Hash/Memoization tables with recurrence formula badges, dependency transitions (`source` -> `target`), and step captions.

## AlgoComplexitySummary (Algorithm Complexity Summary)
- **Mục đích:** Summarize Time & Space Big-O complexity with animated growth curves and practical engineering takeaways.
- **Khi nào dùng:** Use as the closing summary scene of an algorithm teaching video to consolidate Big-O performance and real-world caveats.
- **Thời lượng:** 4–12s
- **Điều kiện dữ kiện:** Không bắt buộc
- **Ảnh sản phẩm:** Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).
- **Slots:** `title`: 48, `algorithmName`: 36, `timeComplexity`: 24, `spaceComplexity`: 24, `takeaway`: 64
- **Ghi chú:** Summarizes Time and Space Big-O complexity with metric cards, an animated Big-O growth comparison plot, and 2–4 concise engineering takeaways.
