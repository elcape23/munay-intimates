const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(
  path.join(__dirname, "../src/lib/collection-pages.ts"),
  "utf8"
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const helper = {};
new Function("exports", compiled)(helper);
const { collectCollectionPages } = helper;

function product(name, type, availableForSale = true) {
  return { node: { id: name, title: name, tags: [`Subcategoría: ${type}`], availableForSale } };
}

function page(edges, endCursor = null) {
  return {
    id: "conjuntos",
    products: { edges, pageInfo: { hasNextPage: endCursor !== null, endCursor } },
  };
}

test("includes matches for every cup type regardless of their page or stock", async () => {
  const requests = [];
  const pages = {
    first: page([product("Encanto", "Taza Soft"), product("Valen", "Sin Taza")], "second"),
    second: page([product("Nina", "Taza Soft"), product("París", "Sin Taza")], "last"),
    last: page([
      product("Nina", "Taza Soft"),
      product("Sol", "Sin Taza"),
      product("Moscú", "Arco & Tela", false),
      product("Marbella", "Push Up"),
    ]),
  };
  const collection = await collectCollectionPages(async (cursor = "first") => {
    requests.push(cursor);
    return pages[cursor];
  });
  assert.deepEqual(requests, ["first", "second", "last"]);
  const items = collection.products.edges.map(({ node }) => node);
  for (const [type, names] of [
    ["Taza Soft", ["Encanto", "Nina"]],
    ["Sin Taza", ["Valen", "París", "Sol"]],
    ["Arco & Tela", ["Moscú"]],
    ["Push Up", ["Marbella"]],
  ]) {
    assert.deepEqual(items.filter((p) => p.tags.includes(`Subcategoría: ${type}`)).map((p) => p.title), names);
  }
  assert.equal(items.find((p) => p.title === "Moscú").availableForSale, false);
  assert.equal(collection.products.pageInfo.hasNextPage, false);
});

test("does not return a partial list when a later page fails", async () => {
  await assert.rejects(collectCollectionPages(async (cursor) => cursor ? null : page([], "second")), /complete collection/);
});

test("rejects a repeated cursor instead of looping", async () => {
  await assert.rejects(collectCollectionPages(async () => page([], "second")), /pagination cursor/);
});
