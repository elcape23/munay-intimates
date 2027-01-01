"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth-store";
import { useCartStore } from "@/store/cart-store";
import LoginForm from "@/components/account/login-form";
import { Button } from "@/components/ui/button";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faWhatsapp } from "@fortawesome/free-brands-svg-icons";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { trackPurchase } from "@/lib/analytics";
import { trackClarityEvent } from "@/lib/clarity";
import { fetchJson } from "@/lib/api-client";
import { WHATSAPP_URL } from "@/lib/constants";

export default function CheckoutTransferPage() {
  const router = useRouter();
  const { isLoggedIn, customer } = useAuthStore();
  const { cart, clearCart } = useCartStore();
  const createdRef = useRef(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [shippingToQuote, setShippingToQuote] = useState(false);
  const [orderTotal, setOrderTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const createOrder = async () => {
      if (
        !isLoggedIn ||
        !customer ||
        !cart ||
        orderId ||
        loading ||
        createdRef.current
      )
        return;
      createdRef.current = true;
      setLoading(true);
      try {
        const shippingMethod =
          typeof window !== "undefined"
            ? sessionStorage.getItem("shippingMethod")
            : null;
        const shippingCostStr =
          typeof window !== "undefined"
            ? sessionStorage.getItem("shippingCost")
            : null;
        const shippingCost = shippingCostStr
          ? parseFloat(shippingCostStr)
          : undefined;
        const shippingAddressStr =
          typeof window !== "undefined"
            ? sessionStorage.getItem("defaultAddress")
            : null;
        const shippingAddress = shippingAddressStr
          ? JSON.parse(shippingAddressStr)
          : undefined;
        const deliveryDate =
          typeof window !== "undefined"
            ? sessionStorage.getItem("deliveryDate")
            : null;
        const deliveryTime =
          typeof window !== "undefined"
            ? sessionStorage.getItem("deliveryTime")
            : null;
        const noteParts = ["Pago por transferencia"];
        if (deliveryDate) noteParts.push(`Fecha: ${deliveryDate}`);
        if (deliveryTime) noteParts.push(`Horario: ${deliveryTime}`);
        const note = noteParts.join(" - ");
        const data = await fetchJson<{ id: string; total: number | null; shippingToQuote?: boolean }>(
          "/api/create-pending-orders",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cart,
              customerId: customer?.id,
              note,
              tags: ["transferencia"],
              shippingMethod,
              shippingCost,
              shippingAddress,
            }),
            endpointName: "POST /api/create-pending-orders",
            expectedKeys: ["id"],
          }
        );
        setOrderId(data.id);
        setShippingToQuote(Boolean(data.shippingToQuote));
        setOrderTotal(data.total);
        const phone = customer.phone || shippingAddress?.phone;
        if (phone) {
          void fetchJson("/api/send-whatsapp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              phone,
              orderId: data.id,
              paymentMethod: "transferencia",
              name: customer.firstName,
              orderTotal: data.shippingToQuote && data.total != null
                ? `${new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(data.total)} (envío a cotizar)`
                : data.total ?? "a confirmar",
            }),
            endpointName: "POST /api/send-whatsapp",
          }).catch((error) => {
            console.error("[CheckoutTransfer] Error sending WhatsApp", error);
          });
        }
        if (cart) {
          const items = cart.lines.edges.map(({ node }) => ({
            item_name: node.merchandise.product.title,
            item_id: node.merchandise.sku || node.merchandise.id,
            price: parseFloat(node.merchandise.price.amount),
            quantity: node.quantity,
          }));
          trackPurchase(
            data.id,
            parseFloat(cart.cost.totalAmount.amount),
            cart.cost.totalAmount.currencyCode,
            items
          );
          trackClarityEvent("purchase_completed", {
            order_id: data.id,
            value: parseFloat(cart.cost.totalAmount.amount),
            currency: cart.cost.totalAmount.currencyCode,
            payment_method: "Transferencia",
          });
        }
        clearCart();
      } catch (e) {
        console.error("[CheckoutTransfer] Error creating order", e);
        setError(e instanceof Error ? e.message : "No se pudo crear la orden.");
      } finally {
        setLoading(false);
      }
    };
    createOrder();
  }, [isLoggedIn, cart, customer]);
  if (!isLoggedIn) {
    return (
      <section className="page-container pt-[55px] lg:pt-[140px]">
        <h1 className="body-01-medium mb-6">Inicia sesión o crea una cuenta</h1>
        <div className="lg:mx-auto lg:max-w-md">
          <LoginForm
            redirectOnSuccess={false}
            registerReturnUrl="/checkout/transfer"
          />
        </div>
      </section>
    );
  }

  return (
    <section className="page-container pt-[55px] lg:pt-[140px] min-h-[100vh] mb-12 flex flex-col justify-between">
      <div
        className={`flex flex-col gap-3 text-left ${
          loading
            ? "items-center justify-center flex-1"
            : "items-start justify-start mt-14"
        }`}
      >
        {" "}
        {orderId ? (
          <>
            <CheckCircleIcon className="w-6 h-6 text-icon-success-default" />
            <div>
              <h1 className="heading-06-regular text-text-primary-default">
                Tu orden está pendiente
              </h1>
              <p className="body-01-regular text-text-secondary-default">
                Número de orden: {orderId}
              </p>
              <p className="body-01-semibold text-text-primary-default">
                {shippingToQuote ? "Total de prendas: " : "Total a transferir: "}
                {orderTotal !== null
                  ? new Intl.NumberFormat("es-AR", {
                      style: "currency",
                      currency: "ARS",
                    }).format(orderTotal)
                  : "a confirmar"}
              </p>
            </div>
            {shippingToQuote && <p>Envío a cotizar: el costo se coordina y se abona aparte.</p>}
            <div className="body-01-regular text-text-primary-default space-y-1 my-4">
              <p className="body-01-regular text-text-primary-default underline">
                Datos para transferencia
              </p>
              <p className="body-01-regular text-text-primary-default">
                CBU: 0000184305000019699878
                <br />
                Alias: munay.munay1
                <br /> Nombre: Solana Manso
                <br />
                CUIT: 27-36583799-1
              </p>
            </div>
            <p className="body-01-regular text-text-primary-default">
              Cuando realices la transferencia por favor compartinos el
              comprobante para enviarte el pedido.
            </p>
          </>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center space-y-2">
            <LoadingSpinner />
            <p className="body-01-regular">Generando orden...</p>
          </div>
        ) : (
          <p className="body-01-regular">{error}</p>
        )}
      </div>
      <div className="mb-16 space-y-2">
        <Button
          asChild
          variant="primary"
          size="lg"
          className="w-full"
          data-clarity-label="Compartir comprobante por WhatsApp"
        >
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2"
          >
            <FontAwesomeIcon icon={faWhatsapp} className="w-6 h-6" />
            Compartir Comprobante
          </a>
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => router.push("/")}
          data-clarity-label="Volver a comprar"
        >
          Seguir Comprando
        </Button>
      </div>
    </section>
  );
}
