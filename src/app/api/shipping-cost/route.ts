import { NextRequest, NextResponse } from "next/server";
import { getShippingPrice } from "@/lib/shipping-rates";

const apiVersion = process.env.SHOPIFY_API_VERSION || "2025-04";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch (error) {
    console.error("[shipping-cost] Invalid JSON body", error);
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { countryCode, provinceCode, lineItems } = body ?? {};
  if (!countryCode) {
    return NextResponse.json(
      { error: "countryCode required" },
      { status: 400 }
    );
  }

  if (!Array.isArray(lineItems) || !lineItems.length) {
    return NextResponse.json({ error: "lineItems required" }, { status: 400 });
  }

  const adminToken = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
  const storeDomain =
    process.env.SHOPIFY_STORE_DOMAIN ||
    process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN;

  if (!adminToken || !storeDomain) {
    return NextResponse.json(
      { error: "Shopify admin credentials not configured" },
      { status: 500 }
    );
  }

  try {
    const price = await getShippingPrice(
      { countryCode, provinceCode },
      lineItems.map((item: any) => ({
        variantId: String(item?.variantId),
        quantity: Number(item?.quantity),
      })),
      { storeDomain, adminToken, apiVersion }
    );
    if (price === null) {
      console.warn("[shipping-cost] Sin tarifa para el destino", {
        countryCode,
        provinceCode,
      });
    }
    return NextResponse.json({ price });
  } catch (e: any) {
    console.error("[shipping-cost] Unexpected error", e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
