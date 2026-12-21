import type { ShopifyCollection } from "./shopify";

/** Assemble an entire collection before applying any client-side filter. */
export async function collectCollectionPages(
  loadPage: (cursor?: string) => Promise<ShopifyCollection | null>
): Promise<ShopifyCollection | null> {
  const firstPage = await loadPage();
  if (!firstPage) return null;

  const products = new Map(
    firstPage.products.edges.map((edge) => [edge.node.id, edge])
  );
  const seenCursors = new Set<string>();
  let next = firstPage.products.pageInfo;

  while (next?.hasNextPage) {
    const cursor = next.endCursor;
    if (!cursor || seenCursors.has(cursor)) {
      throw new Error("Invalid collection pagination cursor");
    }
    seenCursors.add(cursor);
    const page = await loadPage(cursor);
    if (!page || page.id !== firstPage.id || !page.products.pageInfo) {
      throw new Error("Unable to load the complete collection");
    }
    for (const edge of page.products.edges) {
      products.set(edge.node.id, edge);
    }
    next = page.products.pageInfo;
  }

  return {
    ...firstPage,
    products: { edges: Array.from(products.values()), pageInfo: next },
  };
}
