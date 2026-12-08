import type { HighlighterCore, ThemedToken } from "shiki/core";
import { bundledLanguages, bundledLanguagesInfo } from "shiki/langs";

export type Token = { content: string; style: string };

const grammars = bundledLanguages as Record<string, () => Promise<unknown>>;
const ids = new Set(bundledLanguagesInfo.map((l) => l.id));
const aliases = new Map(bundledLanguagesInfo.flatMap((l) => (l.aliases ?? []).map((a) => [a, l.id] as const)));

// Shiki's id for a fence info string ("js", "Python {.x}", "sh"), or null when it has no grammar.
export function langId(info: string): string | null {
  const name = info.trim().split(/[\s{]/)[0].toLowerCase();
  return ids.has(name) ? name : (aliases.get(name) ?? null);
}

let core: HighlighterCore | null = null;
let starting: Promise<HighlighterCore> | null = null;
const loading = new Map<string, Promise<void>>();

const start = () =>
  (starting ??= Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
    import("shiki/themes/github-light.mjs"),
    import("shiki/themes/github-dark.mjs"),
  ]).then(async ([{ createHighlighterCore }, { createJavaScriptRegexEngine }, light, dark]) =>
    (core = await createHighlighterCore({ themes: [light.default, dark.default], langs: [], engine: createJavaScriptRegexEngine() })),
  ));

// Resolves once the grammar is usable; then tokens() answers synchronously.
export function load(id: string): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    p = start()
      .then(async (h) => h.loadLanguage((await grammars[id]()) as never))
      .catch((e) => console.error(`highlight ${id}:`, e));
    loading.set(id, p);
  }
  return p;
}

const cache = new Map<string, Token[][]>();
const style = (t: ThemedToken) =>
  Object.entries(t.htmlStyle ?? {})
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

// Token lines with light and dark colours as CSS variables, or null until the grammar is loaded.
export function tokens(code: string, id: string): Token[][] | null {
  if (!core || !core.getLoadedLanguages().includes(id)) return null;
  const key = `${id}\n${code}`;
  let t = cache.get(key);
  if (!t) {
    t = core
      .codeToTokens(code, { lang: id, themes: { light: "github-light", dark: "github-dark" }, defaultColor: false })
      .tokens.map((line) => line.map((tok) => ({ content: tok.content, style: style(tok) })));
    if (cache.size > 500) cache.clear();
    cache.set(key, t);
  }
  return t;
}
