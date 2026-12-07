# AlgoGraphTrace

Visualizes directed or undirected graphs and trees with edge weights, arrowheads, distance/level sublabels, and a Queue/Stack/PriorityQueue strip.

## When to use
- Use to trace graph or tree algorithms step by step (BFS, DFS, Dijkstra, Bellman-Ford, Topological Sort, Prim/Kruskal MST).

## Slots & Limits
- `title`: required heading, max 48 graphemes
- `directed`: boolean (default `false`)
- `nodes`: 2–9 nodes (`id` max 8, `label` max 10, `x` 10..90, `y` 12..88, `sublabel?` max 12 graphemes)
- `edges`: 1–16 edges (`from` max 8, `to` max 8, `weight?` max 8 graphemes)
- `auxTitle?`: optional Queue/Stack/Dist strip title, max 20 graphemes
- `steps`: 1–8 trace steps (`caption` max 72 graphemes, `nodeStates?`, `nodeSublabels?`, `activeEdges?`, `auxItems?` up to 8 items of max 14 graphemes)

## Duration
- `4s – 20s`
