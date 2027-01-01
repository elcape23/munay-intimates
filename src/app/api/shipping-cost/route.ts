import { NextRequest, NextResponse } from "next/server";
import { shippingDetails } from "@/lib/shipping-rates";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { countryCode, lineItems } = body ?? {};
  if (!countryCode) {
    return NextResponse.json({ error: "countryCode required" }, { status: 400 });
  }
  if (!Array.isArray(lineItems) || !lineItems.length) {
    return NextResponse.json({ error: "lineItems required" }, { status: 400 });
  }
  return NextResponse.json({ price: shippingDetails("Envío a Domicilio").price });
}
