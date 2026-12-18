const DEFAULT_RATE_NAME = "standard";

// Solo calcula: no guarda ningún draft. Se usa en lugar de `shipping_zones.json`,
// que devuelve vacías las tarifas de los perfiles de envío, y de
// `deliveryProfiles`, que requiere el scope `read_shipping`.
const SHIPPING_RATES_MUTATION = `
  mutation shippingRates($input: DraftOrderInput!) {
    draftOrderCalculate(input: $input) {
      calculatedDraftOrder {
        availableShippingRates { title price { amount } }
      }
      userErrors { field message }
    }
  }
`;

export interface ShippingLineItem {
  variantId: string;
  quantity: number;
}

interface ShippingDestination {
  countryCode: string;
  provinceCode?: string | null;
}

interface ShopifyAdminConfig {
  storeDomain: string;
  adminToken: string;
  apiVersion: string;
}

/**
 * Devuelve el precio de la tarifa "Standard" de Shopify para el destino y los
 * productos (o la más barata si no existe), o null si no hay ninguna.
 */
export async function getShippingPrice(
  { countryCode, provinceCode }: ShippingDestination,
  lineItems: ShippingLineItem[],
  { storeDomain, adminToken, apiVersion }: ShopifyAdminConfig
): Promise<number | null> {
  const res = await fetch(
    `https://${storeDomain}/admin/api/${apiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": adminToken,
      },
      body: JSON.stringify({
        query: SHIPPING_RATES_MUTATION,
        variables: {
          input: {
            lineItems,
            shippingAddress: {
              countryCode,
              ...(provinceCode ? { provinceCode } : {}),
            },
          },
        },
      }),
      cache: "no-store",
    }
  );
  if (!res.ok) throw new Error(`Shopify error (${res.status})`);

  const json: any = await res.json();
  const result = json.data?.draftOrderCalculate;
  const message =
    json.errors?.[0]?.message || result?.userErrors?.[0]?.message;
  if (message) throw new Error(message);

  const rates: { title: string; price: number }[] = (
    result?.calculatedDraftOrder?.availableShippingRates ?? []
  )
    .map((rate: any) => ({
      title: String(rate.title).trim().toLowerCase(),
      price: parseFloat(rate.price.amount),
    }))
    .sort((a: { price: number }, b: { price: number }) => a.price - b.price);

  const rate = rates.find((r) => r.title === DEFAULT_RATE_NAME) ?? rates[0];
  return rate?.price ?? null;
}
