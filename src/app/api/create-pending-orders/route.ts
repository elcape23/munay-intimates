import { NextRequest, NextResponse } from "next/server";
import { CASH_DISCOUNT } from "@/lib/constants";
import { getShippingPrice } from "@/lib/shipping-rates";

/**
 * Flujo:
 * 1) Crea Draft Order en Shopify.
 * 2) (Opcional) Holds de inventario.
 * 3) Completa el draft (paymentPending: true) => genera Order.
 * 4) Consulta el total definitivo de la Order (con descuento y envío).
 * 5) Devuelve { id: orderName, total }. El WhatsApp lo envía /api/send-whatsapp.
 */

// ========================
// Config / Helpers
// ========================

const initialApiVersion = process.env.SHOPIFY_API_VERSION || "2025-04";

// ========================
// Handler principal
// ========================

export async function POST(req: NextRequest) {
  // 1) Leer body
  let payload: any;
  try {
    payload = await req.json();
  } catch (error) {
    console.error("[route.ts] ❌ Body inválido", error);
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const {
    cart,
    customerId,
    note = "Pago por transferencia",
    tags = ["transferencia"],
    shippingMethod,
    shippingCost,
    shippingAddress,
  } = payload ?? {};
  console.log("[route.ts] ▶️ Body recibido:", {
    cart: Boolean(cart),
    customerId,
    note,
    tags,
    shippingMethod,
    shippingCost,
    hasShippingAddress: Boolean(shippingAddress),
  });

  if (!customerId) {
    return NextResponse.json(
      { error: "Customer ID is required" },
      { status: 400 }
    );
  }

  // 2) Credenciales Shopify
  const adminToken = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
  const storeDomain =
    process.env.SHOPIFY_STORE_DOMAIN ||
    process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN;

  console.log("[route.ts] 🔐 adminToken presente?:", Boolean(adminToken));
  console.log("[route.ts] 🌐 storeDomain:", storeDomain);

  if (!adminToken || !storeDomain) {
    console.error("[route.ts] ❌ Credenciales Shopify no configuradas");
    return NextResponse.json(
      { error: "Shopify admin credentials not configured" },
      { status: 500 }
    );
  }

  // 3) GraphQL base + lineItems
  const queryDraftCreate = `
    mutation draftOrderCreate($input: DraftOrderInput!) {
      draftOrderCreate(input: $input) {
        draftOrder { id name status }
        userErrors { field message }
      }
    }
  `;

  const lineItems =
    cart?.lines?.edges
      ?.filter((edge: any) => edge?.node?.merchandise?.quantityAvailable !== 0)
      ?.map((edge: any) => ({
        variantId: edge.node.merchandise.id,
        quantity: edge.node.quantity,
      })) ?? [];

  // 🚫 Si no hay ítems, cortar ya
  if (!lineItems.length) {
    return NextResponse.json(
      { error: "Cart sin ítems válidos" },
      { status: 400 }
    );
  }

  // 4) Endpoint API y shipping address
  let apiVersion = initialApiVersion;
  let endpoint = `https://${storeDomain}/admin/api/${apiVersion}/graphql.json`;
  console.log("[route.ts] 🌍 Intentando versión API:", apiVersion);

  let finalShippingAddress: Record<string, string | null> | null =
    shippingAddress || null;

  if (!finalShippingAddress && customerId) {
    const addrQuery = `
      query getCustomer($id: ID!) {
        customer(id: $id) {
          defaultAddress {
            address1
            address2
            city
            province
            provinceCode
            country
            countryCodeV2
            zip
            firstName
            lastName
            phone
          }
        }
      }
    `;
    try {
      const addrRes = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": adminToken,
        },
        body: JSON.stringify({
          query: addrQuery,
          variables: { id: customerId },
        }),
      });
      if (addrRes.ok) {
        const addrJson = await addrRes.json();
        const addr = addrJson.data?.customer?.defaultAddress;
        if (addr) {
          finalShippingAddress = {
            address1: addr.address1,
            address2: addr.address2,
            city: addr.city,
            province: addr.province,
            provinceCode: addr.provinceCode,
            country: addr.country,
            countryCodeV2: addr.countryCodeV2,
            zip: addr.zip,
            firstName: addr.firstName,
            lastName: addr.lastName,
            phone: addr.phone,
          };
        }
        console.log("[route.ts] 🏠 shippingAddress:", finalShippingAddress);
      } else {
        console.warn(
          "[route.ts] ⚠️ No se pudo obtener shippingAddress:",
          addrRes.status
        );
      }
    } catch (e) {
      console.error("[route.ts] ⚠️ Error obteniendo shippingAddress:", e);
    }
  }

  // Si el checkout no pudo informar el costo de envío, se busca acá. Si tampoco
  // aparece, la orden lo deja indicado en vez de figurar como envío gratis.
  let finalShippingCost: number | null = shippingCost ?? null;
  const destinationCountry =
    finalShippingAddress?.countryCode ?? finalShippingAddress?.countryCodeV2;
  if (shippingMethod && finalShippingCost === null && destinationCountry) {
    try {
      finalShippingCost = await getShippingPrice(
        {
          countryCode: destinationCountry,
          provinceCode: finalShippingAddress?.provinceCode,
        },
        lineItems,
        { storeDomain, adminToken, apiVersion }
      );
    } catch (e) {
      console.error("[route.ts] ⚠️ Error obteniendo costo de envío:", e);
    }
  }

  const variablesDraftCreate = {
    input: {
      lineItems,
      note,
      tags,
      // Esta ruta solo crea órdenes en efectivo o transferencia. El descuento se
      // aplica sobre los productos; el envío no se descuenta.
      appliedDiscount: {
        title: `${CASH_DISCOUNT * 100}% OFF efectivo o transferencia`,
        value: CASH_DISCOUNT * 100,
        valueType: "PERCENTAGE",
      },
      ...(customerId ? { customerId } : {}),
      ...(finalShippingAddress
        ? { shippingAddress: finalShippingAddress }
        : {}),
      ...(shippingMethod
        ? {
            shippingLine: {
              title:
                finalShippingCost !== null
                  ? shippingMethod
                  : `${shippingMethod} (costo a confirmar)`,
              price: String(finalShippingCost ?? 0),
            },
          }
        : {}),
    },
  };

  // 5) Crear Draft + fallback a unstable
  try {
    console.log("[route.ts] 📤 Fetch a:", endpoint);
    let response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": adminToken,
      },
      body: JSON.stringify({
        query: queryDraftCreate,
        variables: variablesDraftCreate,
      }),
    });
    console.log("[route.ts] 📥 Status:", response.status);

    if (response.status === 404 && apiVersion !== "unstable") {
      console.warn(
        `[route.ts] ⚠️ ${apiVersion} no soportada, reintentando 'unstable'...`
      );
      apiVersion = "unstable";
      endpoint = `https://${storeDomain}/admin/api/unstable/graphql.json`;
      console.log("[route.ts] 📤 Reintentando:", endpoint);
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": adminToken,
        },
        body: JSON.stringify({
          query: queryDraftCreate,
          variables: variablesDraftCreate,
        }),
      });
      console.log("[route.ts] 📥 Status retry:", response.status);
    }

    if (response.status === 404) {
      console.error("[route.ts] ❌ 404 persistente: dominio o token inválido");
      return NextResponse.json(
        { error: "Invalid store domain or token. Verify credentials." },
        { status: 404 }
      );
    }

    const raw = await response.text();
    console.log("[route.ts] 📋 Cuerpo crudo:", raw);
    let json: any;
    try {
      json = JSON.parse(raw);
    } catch (e) {
      console.error("[route.ts] ⚠️ JSON inválido:", e);
      throw e;
    }

    if (
      !response.ok ||
      json.errors ||
      json.data?.draftOrderCreate?.userErrors?.length
    ) {
      const message =
        json.errors?.[0]?.message ||
        json.data?.draftOrderCreate?.userErrors?.[0]?.message ||
        "Error desconocido";
      console.error("[route.ts] ❌ Error draftOrderCreate:", message);
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const draft = json.data.draftOrderCreate.draftOrder;
    console.log("[route.ts] 🎉 Draft creado:", draft.name);

    // 6) Obtener Location (opcional para holds)
    const locationQuery = `query { shop { primaryLocation { id } } }`;
    const locRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": adminToken,
      },
      body: JSON.stringify({ query: locationQuery }),
    });
    const locJson = await locRes.json();
    const locationId = locJson.data?.shop?.primaryLocation?.id || null;
    console.log("[route.ts] 📦 locationId:", locationId);

    // 7) Holds de inventario (opcional)
    const holdMutation = `
      mutation hold($input: InventoryHoldInput!) {
        inventoryHoldCreate(input: $input) {
          inventoryHold { id }
          userErrors { field message }
        }
      }
    `;
    const holdIds: string[] = [];
    if (locationId) {
      for (const item of lineItems) {
        const holdVars = {
          input: {
            reason: "RESERVE_ON_PURCHASE",
            locationId,
            lines: [{ merchandiseId: item.variantId, quantity: item.quantity }],
          },
        };
        const holdRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Access-Token": adminToken,
          },
          body: JSON.stringify({ query: holdMutation, variables: holdVars }),
        });
        const holdJson = await holdRes.json();
        const hId = holdJson.data?.inventoryHoldCreate?.inventoryHold?.id;
        if (hId) holdIds.push(hId);
        if (
          holdJson.errors ||
          holdJson.data?.inventoryHoldCreate?.userErrors?.length
        ) {
          console.warn(
            "[route.ts] ⚠️ Error creando hold:",
            holdJson.errors || holdJson.data?.inventoryHoldCreate?.userErrors
          );
        }
      }
    }

    if (holdIds.length) {
      const updateMutation = `
        mutation updateDraft($input: DraftOrderInput!) {
          draftOrderUpdate(input: $input) {
            draftOrder { id }
            userErrors { field message }
          }
        }
      `;
      const updateVars = {
        input: {
          id: draft.id,
          metafields: [
            {
              namespace: "inventory",
              key: "hold_ids",
              type: "single_line_text_field",
              value: holdIds.join(","),
            },
          ],
        },
      };
      const updRes = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": adminToken,
        },
        body: JSON.stringify({ query: updateMutation, variables: updateVars }),
      });
      const updJson = await updRes.json();
      if (
        updJson.errors ||
        updJson.data?.draftOrderUpdate?.userErrors?.length
      ) {
        console.warn(
          "[route.ts] ⚠️ Error guardando metafield:",
          updJson.errors || updJson.data?.draftOrderUpdate?.userErrors
        );
      }
    }

    // 8) Completar Draft (crea la orden con paymentPending: true)
    const completeMutation = `
      mutation completeDraft($id: ID!) {
        draftOrderComplete(id: $id, paymentPending: true) {
          draftOrder { order { id name } }
          userErrors { field message }
        }
      }
    `;
    const completeRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": adminToken,
      },
      body: JSON.stringify({
        query: completeMutation,
        variables: { id: draft.id },
      }),
    });
    const completeText = await completeRes.text();
    console.log("[route.ts] 📋 Complete raw:", completeText);

    let completeJson: any;
    try {
      completeJson = JSON.parse(completeText);
    } catch (e) {
      console.error("[route.ts] ⚠️ JSON inválido al completar:", e);
      throw e;
    }

    if (
      !completeRes.ok ||
      completeJson.errors ||
      completeJson.data?.draftOrderComplete?.userErrors?.length
    ) {
      const message =
        completeJson.errors?.[0]?.message ||
        completeJson.data?.draftOrderComplete?.userErrors?.[0]?.message ||
        "Error desconocido";
      console.error("[route.ts] ❌ Error completando draft:", message);
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const draftOrderComplete = completeJson.data?.draftOrderComplete ?? {};
    const draftOrder = draftOrderComplete?.draftOrder ?? null;
    const completedOrder =
      draftOrderComplete?.order ??
      draftOrderComplete?.completedOrder ??
      draftOrder?.order ??
      null;

    const orderGid =
      completedOrder?.id ?? draftOrder?.order?.id ?? draftOrder?.id ?? null;

    let orderName =
      completedOrder?.name ??
      draftOrder?.order?.name ??
      draftOrder?.name ??
      null;

    if (!orderName && typeof orderGid === "string") {
      const gidSegments = orderGid.split("/");
      orderName = gidSegments[gidSegments.length - 1] || orderGid;
    }

    if (!orderName) {
      console.warn("[route.ts] ⚠️ draftOrderComplete sin name legible", {
        draftOrderComplete,
      });
      orderName = "Orden pendiente";
    }

    // 🧾 Traer total definitivo de la orden creada
    const orderQuery = `
      query getOrder($id: ID!) {
        order(id: $id) {
          id
          name
          currentTotalPriceSet { shopMoney { amount currencyCode } }
          totalPriceSet        { shopMoney { amount currencyCode } }
        }
      }
    `;
    const orderRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": adminToken,
      },
      body: JSON.stringify({ query: orderQuery, variables: { id: orderGid } }),
    });

    if (!orderRes.ok) {
      console.warn("[route.ts] ⚠️ getOrder no OK:", orderRes.status);
    }

    let total: number | null = null;
    try {
      const orderJson = await orderRes.json();
      const money =
        orderJson?.data?.order?.currentTotalPriceSet?.shopMoney ||
        orderJson?.data?.order?.totalPriceSet?.shopMoney ||
        null;

      if (money?.amount) {
        total = Number(money.amount);
      }
    } catch (e) {
      console.warn("[route.ts] ⚠️ No se pudo parsear getOrder:", e);
    }

    // 9) Respuesta final al cliente
    return NextResponse.json({ id: orderName, total });
  } catch (err: any) {
    console.error("[route.ts] 💥 Excepción:", err?.message);
    return NextResponse.json(
      { error: err?.message || "Error interno" },
      { status: 500 }
    );
  }
}
