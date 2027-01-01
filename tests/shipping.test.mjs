import test from "node:test";
import assert from "node:assert/strict";
import { shippingDetails } from "../src/lib/shipping-rates.ts";
test("Home delivery has no charged shipping and requires a quote", () => {
  assert.deepEqual(shippingDetails("Envío a Domicilio"), {
    price: null, shippingToQuote: true,
    shippingLine: {title:"Envío a cotizar", price:"0"}
  });
});
test("Showroom pickup remains free", () => {
  assert.deepEqual(shippingDetails("Retiro de Tienda"), {
    price:0, shippingToQuote:false,
    shippingLine:{title:"Retiro de Tienda",price:"0"}
  });
});
test("Missing or unrecognized method must not imply free delivery", () => {
  for (const method of [undefined, null, "", "Otro", "Standard", "Premium"])
    assert.equal(shippingDetails(method).shippingToQuote, true);
});
