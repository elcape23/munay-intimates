export const PICKUP_METHOD = "Retiro de Tienda";
export const QUOTED_DELIVERY_TITLE = "Envío a cotizar";

/** Only store pickup has a known price. All home deliveries are quoted separately. */
export function shippingDetails(method: string | null | undefined) {
  const pickup = method === PICKUP_METHOD;
  return {
    price: pickup ? 0 : null,
    shippingToQuote: !pickup,
    shippingLine: {
      title: pickup ? PICKUP_METHOD : QUOTED_DELIVERY_TITLE,
      // Shopify needs a numeric price. No shipping is collected at checkout.
      price: "0",
    },
  };
}
