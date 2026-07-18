import type { ContentCatalog } from "../catalog/ContentCatalog.js";

export function createContentCatalogRouter(
  base: ContentCatalog,
  resolve: () => ContentCatalog | undefined,
): ContentCatalog {
  return new Proxy(base, {
    get(target, property) {
      const source = property === "replaceWith" ? target : resolve() ?? target;
      const value = Reflect.get(source, property, source) as unknown;
      return typeof value === "function" ? value.bind(source) : value;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value, target);
    },
  });
}
