# AlgoCodeTrace

Displays a sleek syntax-highlighted IDE window (Python, JavaScript, TypeScript, C++, Java, or Pseudocode) with animated active-line highlights, live Watch Variables, and step explanations.

## When to use
- Use to walk through key lines of an algorithm's implementation while inspecting live variable mutations.

## Slots & Limits
- `title`: required heading, max 48 graphemes
- `language`: `'python' | 'javascript' | 'typescript' | 'cpp' | 'java' | 'pseudo'` (default `'python'`)
- `codeLines`: 3–14 lines, max 64 graphemes per line
- `steps`: 1–8 execution steps (`activeLines` 1-based line numbers, `note` max 72 graphemes, `vars?` up to 5 `{ name: max 16, value: max 24 }`)

## Duration
- `4s – 20s`
