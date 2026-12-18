"use client";

import { useCartStore } from "@/store/cart-store";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  ChevronLeftIcon,
  CurrencyDollarIcon,
  BuildingLibraryIcon,
  CreditCardIcon,
} from "@heroicons/react/24/outline";
import OrderSummary from "@/components/checkout/order-summary";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useAuthStore } from "@/store/auth-store";
import {
  CustomerAddress,
  getCheckoutRedirectUrl,
  getCustomerAddresses,
  updateCartBuyerIdentity,
} from "@/lib/shopify";
import { DeliveryDateModal } from "@/components/checkout/delivery-date-modal";
import { AddressSelectionModal } from "@/components/checkout/address-selection-modal";
import { trackClarityEvent } from "@/lib/clarity";
import { fetchJson } from "@/lib/api-client";

export default function CheckoutOptionsPage() {
  const { cart, isLoading } = useCartStore();
  const router = useRouter();
  const [selectedMethod, setSelectedMethod] = useState<string | null>(null);
  const { customerAccessToken } = useAuthStore();
  const [defaultAddress, setDefaultAddress] = useState<CustomerAddress | null>(
    null
  );
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);

  const [shippingCost, setShippingCost] = useState<number | null>(null);
  const [shippingMethod, setShippingMethod] =
    useState<string>("Envío a Domicilio");
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [isDeliveryModalOpen, setIsDeliveryModalOpen] = useState(false);
  const [deliveryDateLabel, setDeliveryDateLabel] = useState("Mañana");
  const [deliveryTime, setDeliveryTime] = useState("10hs a 13hs");
  useEffect(() => {
    const fetchAddress = async () => {
      if (!customerAccessToken) return;
      const { addresses, defaultAddressId } = await getCustomerAddresses(
        customerAccessToken.accessToken
      );
      const uniqueAddresses = Array.from(
        new Map(addresses.map((addr) => [addr.id, addr])).values()
      );
      const chosen =
        uniqueAddresses.find((addr) => addr.id === defaultAddressId) ||
        uniqueAddresses[0] ||
        null;
      setAddresses(uniqueAddresses);
      setDefaultAddress(chosen);
    };
    fetchAddress();
  }, [customerAccessToken]);

  useEffect(() => {
    let cancelled = false;
    const fetchShipping = async () => {
      setShippingCost(null);
      const lineItems = (cart?.lines.edges ?? [])
        .filter(({ node }) => node.merchandise.quantityAvailable !== 0)
        .map(({ node }) => ({
          variantId: node.merchandise.id,
          quantity: node.quantity,
        }));
      if (!defaultAddress || !lineItems.length) return;
      try {
        const json = await fetchJson<{ price: number | null }>(
          "/api/shipping-cost",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              countryCode: defaultAddress.countryCode,
              provinceCode: defaultAddress.provinceCode,
              lineItems,
            }),
            endpointName: "POST /api/shipping-cost",
          }
        );
        if (!cancelled && typeof json.price === "number") {
          setShippingCost(json.price);
        }
      } catch (e) {
        console.error("[CheckoutOptions] Error fetching shipping cost", e);
      }
    };
    fetchShipping();
    return () => {
      cancelled = true;
    };
  }, [defaultAddress, cart]);

  const addressString = defaultAddress
    ? defaultAddress.formatted?.join(", ") ||
      [
        defaultAddress.address1,
        defaultAddress.city,
        defaultAddress.province,
        defaultAddress.zip,
      ]
        .filter(Boolean)
        .join(", ")
    : "Sin dirección";

  if (isLoading && !cart) {
    return <div className="text-center p-12">Cargando...</div>;
  }

  if (!cart) {
    return <div className="text-center p-12">Tu carrito está vacío.</div>;
  }

  const handleOther = (method: string) => {
    setSelectedMethod(method);
  };

  const handleCard = () => {
    setSelectedMethod("Tarjeta de crédito");
  };

  const handleContinue = async () => {
    if (!selectedMethod || !cart) return;
    trackClarityEvent("payment_attempted", {
      method: selectedMethod,
      total: parseFloat(cart.cost.totalAmount.amount),
      shipping_method: shippingMethod,
    });
    if (typeof window !== "undefined") {
      const cost = shippingMethod === "Retiro de Tienda" ? 0 : shippingCost;
      sessionStorage.setItem("shippingMethod", shippingMethod);
      sessionStorage.setItem("shippingCost", cost != null ? String(cost) : "");
      sessionStorage.setItem("deliveryDate", deliveryDateLabel);
      sessionStorage.setItem("deliveryTime", deliveryTime);
      if (defaultAddress) {
        const addressForOrder = {
          address1: defaultAddress.address1,
          address2: defaultAddress.address2,
          city: defaultAddress.city,
          province: defaultAddress.province,
          provinceCode: defaultAddress.provinceCode,
          country: defaultAddress.country,
          countryCode: defaultAddress.countryCode,
          zip: defaultAddress.zip,
          firstName: defaultAddress.firstName,
          lastName: defaultAddress.lastName,
          phone: defaultAddress.phone,
        };
        sessionStorage.setItem(
          "defaultAddress",
          JSON.stringify(addressForOrder)
        );
      } else {
        sessionStorage.removeItem("defaultAddress");
      }
    }
    if (selectedMethod === "Tarjeta de crédito") {
      // `router.push` trataría esta URL externa como una ruta interna de
      // Next.js y provocaría un 404. Usamos `window.location.assign` para
      // redirigir al checkout de Shopify correctamente.
      let checkoutUrl = cart.checkoutUrl;
      if (customerAccessToken) {
        try {
          const updatedCart = await updateCartBuyerIdentity(
            cart.id,
            customerAccessToken.accessToken
          );
          checkoutUrl = updatedCart.checkoutUrl;
        } catch (e) {
          console.error(e);
        }
      }
      const redirectUrl = getCheckoutRedirectUrl(checkoutUrl);
      if (!redirectUrl) {
        console.error(
          "No se pudo determinar una URL de checkout válida para el carrito actualizado."
        );
        return;
      }
      window.location.assign(redirectUrl);
    } else if (selectedMethod === "Efectivo") {
      router.push("/checkout/cash");
    } else if (selectedMethod === "Transferencia") {
      router.push("/checkout/transfer");
    } else {
      alert(
        `Seleccionaste ${selectedMethod}. Nos pondremos en contacto para finalizar tu compra.`
      );
    }
  };

  const effectiveShippingCost =
    shippingMethod === "Retiro de Tienda" ? 0 : shippingCost;

  return (
    <section className="page-container pt-[55px] lg:pt-[140px] min-h-[calc(100vh-55px)] flex flex-col justify-between">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Button
            onClick={() => router.back()}
            variant="ghost"
            size="icon"
            data-clarity-label="Volver desde checkout"
          >
            {" "}
            <ChevronLeftIcon className="w-6 h-6" />
          </Button>
          <h1 className="body-01-medium">CHECKOUT</h1>
        </div>
        <Accordion
          type="multiple"
          defaultValue={["payment", "shipping-method", "shipping"]}
          className="mx-auto w-full lg:max-w-2xl space-y-6"
        >
          <AccordionItem value="payment">
            <AccordionTrigger>Seleccionar método de pago</AccordionTrigger>
            <AccordionContent>
              <div className="p-4 space-y-4">
                <div className="grid grid-cols-2 flex-rows-2 gap-4">
                  <Button
                    onClick={() => handleOther("Efectivo")}
                    variant="outline"
                    size="lg"
                    className={cn(
                      "body-02-semibold flex flex-col items-start text-left space-y-1 p-4 pb-6",
                      selectedMethod === "Efectivo" &&
                        "ring-[1px] ring-offset-[0px] ring-border-primary-default"
                    )}
                    data-clarity-label="Seleccionar pago en efectivo"
                  >
                    <div className="flex items-center justify-between w-full">
                      <CurrencyDollarIcon className="h-6 w-6" />
                      <span className="rounded border border-warning-default bg-background-fill-warning-default px-2 py-1 body-03-semibold text-text-primary-invert">
                        25% OFF
                      </span>
                    </div>{" "}
                    Efectivo
                  </Button>
                  <Button
                    onClick={() => handleOther("Transferencia")}
                    variant="outline"
                    size="lg"
                    className={cn(
                      "body-02-semibold flex flex-col items-start text-left space-y-1 p-4 pb-6",
                      selectedMethod === "Transferencia" &&
                        "ring-[1px] ring-offset-[0px] ring-border-primary-default"
                    )}
                    data-clarity-label="Seleccionar pago por transferencia"
                  >
                    <div className="flex items-center justify-between w-full">
                      <BuildingLibraryIcon className="h-6 w-6" />
                      <span className="rounded border border-warning-default bg-background-fill-warning-default px-2 py-1 body-03-semibold text-text-primary-invert">
                        25% OFF
                      </span>
                    </div>{" "}
                    Transferencia
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={handleCard}
                    className={cn(
                      "body-02-semibold flex flex-col items-start text-left space-y-1 p-4 pb-6",
                      selectedMethod === "Tarjeta de crédito" &&
                        "ring-[1px] ring-offset-[0px] ring-border-primary-default"
                    )}
                    data-clarity-label="Seleccionar pago con tarjeta"
                  >
                    <CreditCardIcon className="h-6 w-6" />
                    Tarjeta de crédito
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="shipping-method">
            <AccordionTrigger>Método de envío</AccordionTrigger>
            <AccordionContent>
              <div className="p-4">
                <RadioGroup
                  value={shippingMethod}
                  onValueChange={setShippingMethod}
                  className="space-y-4"
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem
                      value="Envío a Domicilio"
                      id="envio-domicilio"
                      className="h-4 w-4 border-border-primary-default text-primary"
                    />
                    <label
                      htmlFor="envio-domicilio"
                      className="body-02-regular"
                    >
                      Envío a Domicilio
                    </label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem
                      value="Retiro de Tienda"
                      id="retiro-tienda"
                      className="h-4 w-4 border-border-primary-default text-primary"
                    />
                    <label htmlFor="retiro-tienda" className="body-02-regular">
                      Retiro de Tienda
                    </label>
                  </div>
                </RadioGroup>
              </div>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="shipping">
            <AccordionTrigger>Detalles de envío</AccordionTrigger>
            <AccordionContent>
              <div className="p-4 space-y-6">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="body-01-semibold">Dirección</p>
                    <Button
                      variant="link"
                      size="text"
                      onClick={() => setIsAddressModalOpen(true)}
                      data-clarity-label="Cambiar dirección de envío"
                    >
                      {" "}
                      Cambiar
                    </Button>
                  </div>
                  <p className="body-02-regular text-text-secondary-default pr-20">
                    {shippingMethod === "Retiro de Tienda"
                      ? "Retiro de Tienda"
                      : addressString}{" "}
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="body-01-semibold">Fecha de envío</p>
                    <Button
                      variant="link"
                      size="text"
                      onClick={() => setIsDeliveryModalOpen(true)}
                      data-clarity-label="Cambiar fecha de envío"
                    >
                      {" "}
                      Cambiar
                    </Button>
                  </div>
                  <p className="body-02-regular text-text-secondary-default">
                    {deliveryDateLabel} - {deliveryTime}{" "}
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="body-01-semibold">Instrucciones de envío</p>
                    <Button
                      variant="link"
                      size="text"
                      onClick={() => {}}
                      data-clarity-label="Cambiar instrucciones de envío"
                    >
                      {" "}
                      Cambiar
                    </Button>
                  </div>
                  <p className="body-02-regular text-text-secondary-default">
                    Detalles
                  </p>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <div className="mx-auto w-full lg:max-w-2xl">
          <OrderSummary
            cart={cart}
            paymentMethod={selectedMethod}
            shippingCost={effectiveShippingCost}
          />
        </div>
      </div>
      <div className="mx-auto w-full lg:max-w-2xl mt-6">
        <Button
          onClick={handleContinue}
          size="lg"
          disabled={!selectedMethod}
          className="w-full mb-10"
          data-clarity-label="Continuar con el checkout"
        >
          Continuar
        </Button>
      </div>
      <DeliveryDateModal
        open={isDeliveryModalOpen}
        onClose={() => setIsDeliveryModalOpen(false)}
        onConfirm={(date, time) => {
          setDeliveryDateLabel(date);
          setDeliveryTime(time);
        }}
      />
      <AddressSelectionModal
        open={isAddressModalOpen}
        addresses={addresses}
        selectedAddressId={defaultAddress?.id || null}
        onClose={() => setIsAddressModalOpen(false)}
        onConfirm={(addressId) => {
          const selected = addresses.find((addr) => addr.id === addressId);
          if (selected) {
            setDefaultAddress(selected);
          }
          setIsAddressModalOpen(false);
        }}
      />
    </section>
  );
}
