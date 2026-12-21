// src/lib/shopify.ts

import { gql } from "graphql-request";
import { slugify } from "./utils";

// --- Configuración ---
const rawStoreDomain =
  process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN ??
  "munayintimates.myshopify.com";
// Permite que la variable de entorno incluya accidentalmente el protocolo
// y lo normaliza a solo el dominio para evitar URLs "https://https://...".
const storeDomain = rawStoreDomain.replace(/^https?:\/\//, "");
const storefrontAccessToken =
  process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN;
const rawAppUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_VERCEL_URL ||
  process.env.VERCEL_URL ||
  "http://localhost:3000";
const rawPublicAppUrl = process.env.NEXT_PUBLIC_APP_URL;

// Garantiza que haya un protocolo para evitar errores al usar la URL.
const appUrl = rawAppUrl.startsWith("http")
  ? rawAppUrl
  : `https://${rawAppUrl}`;
const appHostname = (() => {
  try {
    return new URL(appUrl).hostname;
  } catch {
    return null;
  }
})();
const publicAppHostname = (() => {
  if (!rawPublicAppUrl) return null;
  try {
    const normalized = rawPublicAppUrl.startsWith("http")
      ? rawPublicAppUrl
      : `https://${rawPublicAppUrl}`;
    return new URL(normalized).hostname;
  } catch {
    console.warn(
      "⚠️ NEXT_PUBLIC_APP_URL parece no ser una URL válida. Se omitirá en la normalización del checkout."
    );
    return null;
  }
})();
if (rawStoreDomain.startsWith("http")) {
  console.warn(
    `⚠️ NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN debería ser solo el dominio (ej. "mi-tienda.myshopify.com"). Se usará "${storeDomain}".`
  );
}
if (storeDomain?.includes("vercel.app")) {
  throw new Error(
    `⚠️ NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN está mal configurada (“${storeDomain}”). Debe ser TU-TIENDA.myshopify.com, no tu dominio de aplicación.`
  );
}

if (!storeDomain || !storefrontAccessToken || !appUrl) {
  throw new Error(
    "Las variables de entorno de Shopify (dominio, token y URL de la app) no están configuradas."
  );
}

const shopifyApiEndpoint = `https://${storeDomain}/api/2024-04/graphql.json`;

const defaultRevalidate = 60; // seconds

const SHOPIFY_ERROR_FALLBACK =
  "Tuvimos un inconveniente al comunicarnos con Shopify. Intentá nuevamente en unos minutos.";

function extractShopifyErrorMessage(raw: unknown): string {
  if (!raw) return "";
  if (typeof raw === "string") return raw;
  if (raw instanceof Error && raw.message) return raw.message;
  if (typeof raw === "object" && "message" in raw) {
    const maybeMessage = (raw as { message?: unknown }).message;
    if (typeof maybeMessage === "string") {
      return maybeMessage;
    }
  }
  try {
    return JSON.stringify(raw);
  } catch {
    return String(raw);
  }
}

function normalizeShopifyErrorMessage(raw: unknown): string {
  const extracted = extractShopifyErrorMessage(raw);
  const message = extracted.replace(/^Shopify GraphQL failed:\s*/i, "").trim();
  if (!message) return SHOPIFY_ERROR_FALLBACK;

  const lowerMessage = message.toLowerCase();
  if (
    lowerMessage.includes("se superó el límite de creación de pedidos") ||
    lowerMessage.includes("checkout creation limit") ||
    lowerMessage.includes("order creation limit") ||
    (lowerMessage.includes("checkout creation") &&
      (lowerMessage.includes("limit") || lowerMessage.includes("thrott")))
  ) {
    return "Se alcanzó el límite de creación de pedidos en Shopify. Esperá unos minutos e intentá nuevamente.";
  }

  return message;
}

function buildShopifyError(raw: unknown): Error {
  const normalizedMessage = normalizeShopifyErrorMessage(raw);
  const error = new Error(normalizedMessage || SHOPIFY_ERROR_FALLBACK);
  const original = extractShopifyErrorMessage(raw);
  if (original && original !== normalizedMessage) {
    (error as any).details = original;
  }
  return error;
}

const normalizeHostnameForComparison = (value: string | null | undefined) => {
  if (!value) return null;
  return value.replace(/^www\./i, "").toLowerCase();
};

export function getCheckoutRedirectUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;

  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) return null;

  const tryBuildUrl = (value: string, base?: string): URL | null => {
    try {
      return base ? new URL(value, base) : new URL(value);
    } catch {
      return null;
    }
  };

  let finalUrl: URL | null = tryBuildUrl(trimmedUrl);

  if (!finalUrl && trimmedUrl.startsWith("//")) {
    finalUrl = tryBuildUrl(`https:${trimmedUrl}`);
  }

  if (!finalUrl && trimmedUrl.startsWith("/")) {
    finalUrl = tryBuildUrl(trimmedUrl, `https://${storeDomain}`);
  }

  if (!finalUrl) {
    finalUrl = tryBuildUrl(`https://${trimmedUrl}`);
  }

  if (!finalUrl) {
    return null;
  }

  const currentHostname =
    typeof window !== "undefined" && window.location
      ? window.location.hostname
      : null;

  const redirectHostname = normalizeHostnameForComparison(finalUrl.hostname);
  const currentNormalized = normalizeHostnameForComparison(currentHostname);
  const publicNormalized = normalizeHostnameForComparison(publicAppHostname);
  const appNormalized = normalizeHostnameForComparison(appHostname);

  if (
    (currentNormalized && redirectHostname === currentNormalized) ||
    (publicNormalized && redirectHostname === publicNormalized) ||
    (appNormalized && redirectHostname === appNormalized)
  ) {
    finalUrl.protocol = "https:";
    finalUrl.hostname = storeDomain;
    finalUrl.port = "";
  }

  return finalUrl.toString();
}

// --- Definiciones de Tipos de Datos (Completas) ---
export type ShopifyImage = { url: string; altText: string | null };
export type ShopifyPrice = { amount: string; currencyCode: string };
export type ShopifyProductVariant = {
  id: string;
  title: string;
  sku?: string | null;
  availableForSale: boolean;
  quantityAvailable?: number | null;
  price: ShopifyPrice;
  compareAtPrice?: ShopifyPrice;
  selectedOptions?: { name: string; value: string }[];
};
export type ShopifyProductOption = {
  id: string;
  name: string;
  values: string[];
};
export type ShopifyMetafield = {
  key: string;
  value: string;
  reference?: {
    fields: { key: string; value: string }[];
  };
};
export type ShopifyProduct = {
  id: string;
  title: string;
  productType?: string | null;
  handle: string;
  tags: string[];
  availableForSale: boolean;
  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string | null;
  descriptionHtml?: string;
  priceRange: {
    minVariantPrice: ShopifyPrice;
    maxVariantPrice: ShopifyPrice;
  };
  isNew: boolean;
  images: { edges: { node: ShopifyImage }[] };
  options: ShopifyProductOption[];
  variants?: { edges: { node: ShopifyProductVariant }[] };
  color?: ShopifyMetafield | null;
  talle?: ShopifyMetafield | null;
  estacion?: ShopifyMetafield | null;
  genero?: ShopifyMetafield | null;
  material?: ShopifyMetafield | null;
  categoria?: ShopifyMetafield | null;
  collections?: {
    edges: { node: { id: string; title: string; handle: string } }[];
  };
};
export type ShopifyCartLine = {
  id: string;
  quantity: number;
  cost: { totalAmount: ShopifyPrice };
  merchandise: {
    id: string;
    sku?: string | null;
    title: string;
    selectedOptions: { name: string; value: string }[];
    price: ShopifyPrice;
    compareAtPrice?: ShopifyPrice;
    quantityAvailable?: number;
    product: { title: string; handle: string; tags: string[] };
    image: ShopifyImage;
  };
};
export type ShopifyCart = {
  id: string;
  checkoutUrl: string;
  cost: { subtotalAmount: ShopifyPrice; totalAmount: ShopifyPrice };
  lines: { edges: { node: ShopifyCartLine }[] };
  totalQuantity: number;
};
export type Customer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
};
export type CustomerAddress = {
  id: string;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  countryCode?: string | null;
  provinceCode?: string | null;
  zip?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  formatted?: string[] | null;
};
export type CustomerAccessToken = { accessToken: string; expiresAt: string };
export type CustomerUserError = {
  code: string;
  field: string[];
  message: string;
};
export type OrderLineItem = {
  title: string;
  quantity: number;
  variant: {
    title: string;
    image: { url: string; altText: string | null };
    selectedOptions: { name: string; value: string }[];
  } | null;
};
export type ShopifyOrder = {
  id: string;
  orderNumber: number;
  processedAt: string;
  financialStatus: string;
  fulfillmentStatus: string;
  canceledAt?: string | null;
  shippingAddress?: {
    address1?: string | null;
  } | null;
  totalPrice: ShopifyPrice;
  lineItems: { edges: { node: OrderLineItem }[] };
};
export type ShopifyCollection = {
  id: string;
  title: string;
  handle: string;
  products: {
    edges: { node: ShopifyProduct; cursor?: string }[];
    pageInfo?: { hasNextPage: boolean; endCursor: string | null };
  };
};

// Tipos para las respuestas de la API
type GetProductsResponse = { products: { edges: { node: ShopifyProduct }[] } };
type GetProductByHandleResponse = { product: ShopifyProduct };
type GetCollectionsResponse = {
  collections: { edges: { node: ShopifyCollection }[] };
};
type GetCollectionByHandleResponse = { collection: ShopifyCollection };
type CreateCartResponse = { cartCreate: { cart: ShopifyCart } };
type AddToCartResponse = { cartLinesAdd: { cart: ShopifyCart } };
type RemoveFromCartResponse = { cartLinesRemove: { cart: ShopifyCart } };
type UpdateCartResponse = { cartLinesUpdate: { cart: ShopifyCart } };
type GetCartResponse = { cart: ShopifyCart };

// --- Función Principal de Peticiones ---
export async function shopifyFetch<T>({
  query,
  variables,
  revalidate = defaultRevalidate,
  cache = "force-cache",
}: {
  query: string;
  variables?: Record<string, any>;
  revalidate?: number | null;
  cache?: RequestCache;
}): Promise<T> {
  const fetchOptions: RequestInit & { next?: { revalidate: number } } = {
    method: "POST",
    headers: {
      "X-Shopify-Storefront-Access-Token": storefrontAccessToken as string,
      "Content-Type": "application/json",
      Origin: appUrl,
    },
    body: JSON.stringify({ query, variables }),
  };

  if (revalidate != null) {
    fetchOptions.next = { revalidate };
  } else if (cache) {
    fetchOptions.cache = cache;
  }

  try {
    const res = await fetch(shopifyApiEndpoint, fetchOptions);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(
        `HTTP ${res.status} ${res.statusText}: ${text.slice(0, 100)}`
      );
    }
    const json = await res.json();

    if (json.errors) {
      console.error("🚨 Shopify error:", json.errors);
      const message = Array.isArray(json.errors)
        ? json.errors.map((e: any) => e.message).join("; ")
        : "Unknown error";
      throw buildShopifyError(message);
    }

    return json.data as T;
  } catch (error: any) {
    console.error("🚨 Shopify fetch error:", error);
    throw buildShopifyError(error);
  }
}

// --- Funciones de Navegación / Menú ---

export type ShopifyMenuItem = {
  id: string;
  title: string;
  url: string; // ↘️  la convertimos a path relativo
  section: "categories" | "new" | "collections";
  isNew: boolean;
};

/**
 * Devuelve los ítems del menú “main-menu” definidos en tu tienda Shopify.
 *  - Usa dos metafields opcionales:
 *      • custom.section  → "categories" | "new" | "collections"
 *      • custom.is_new   → "true" / "false"  (muestra badge NEW)
 */
export async function getMenu(
  handle: string = "main-menu"
): Promise<ShopifyMenuItem[]> {
  const MENU_QUERY = gql`
    query Menu($handle: String!) {
      menu(handle: $handle) {
        items {
          id
          title
          url # ← ej. https://tu-tienda/...
          section: metafield(namespace: "custom", key: "section") {
            value
          }
          isNew: metafield(namespace: "custom", key: "is_new") {
            value
          }
        }
      }
    }
  `;

  const data = await shopifyFetch<{
    menu: { items: any[] } | null;
  }>({ query: MENU_QUERY, variables: { handle } });

  if (!data.menu?.items) return [];

  return data.menu.items.map((item) => ({
    id: item.id,
    title: item.title,
    // quitamos el dominio para obtener path relativo
    url: item.url.replace(/^https?:\/\/[^/]/, ""),
    section: (item.section?.value as any) ?? "categories",
    isNew: item.isNew?.value === "true",
  }));
}

// --- Hero de la Home (metaobject “hero_slide”) ---

export type HeroSlide = {
  id: string;
  image: { mobile: string; desktop: string };
  title: string;
  subtitle: string;
  ButtonText: string;
  href?: string;
};

/** Handles de los campos del metaobject definido en Shopify admin */
const HERO_SLIDE_TYPE = "hero_slides";
const HERO_SLIDE_FIELDS = {
  title: "title",
  subtitle: "subtitle",
  buttonText: "button_text",
  link: "link",
  imageMobile: "image_mobile",
  imageDesktop: "image_desktop",
  order: "order",
};

/**
 * Devuelve los slides del hero cargados como metaobjects en Shopify.
 *  - Requiere “Storefront API access” activado en la definición.
 *  - Si falta la imagen mobile se usa la desktop (y viceversa).
 */
export async function getHeroSlides(): Promise<HeroSlide[]> {
  const QUERY = gql`
    query HeroSlides($type: String!) {
      metaobjects(type: $type, first: 20) {
        nodes {
          id
          fields {
            key
            value
            reference {
              ... on MediaImage {
                image {
                  url
                }
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyFetch<{
    metaobjects: {
      nodes: {
        id: string;
        fields: {
          key: string;
          value: string | null;
          reference: { image?: { url: string } } | null;
        }[];
      }[];
    };
  }>({ query: QUERY, variables: { type: HERO_SLIDE_TYPE } });

  const slides = data.metaobjects.nodes.map((node) => {
    const field = (key: string) => node.fields.find((f) => f.key === key);
    const text = (key: string) => field(key)?.value ?? "";
    const image = (key: string) => field(key)?.reference?.image?.url ?? "";

    const mobile = image(HERO_SLIDE_FIELDS.imageMobile);
    const desktop = image(HERO_SLIDE_FIELDS.imageDesktop);

    return {
      order: Number(text(HERO_SLIDE_FIELDS.order)) || 0,
      slide: {
        id: node.id,
        image: { mobile: mobile || desktop, desktop: desktop || mobile },
        title: text(HERO_SLIDE_FIELDS.title),
        subtitle: text(HERO_SLIDE_FIELDS.subtitle),
        ButtonText: text(HERO_SLIDE_FIELDS.buttonText),
        // links al propio sitio → path relativo (tolera "http:/" mal tipeado)
        href:
          text(HERO_SLIDE_FIELDS.link).replace(
            /^https?:\/+(?:www\.|shop\.)?munayintimates\.com\.ar/i,
            ""
          ) || undefined,
      },
    };
  });

  return slides
    .filter(({ slide }) => slide.image.mobile)
    .sort((a, b) => a.order - b.order)
    .map(({ slide }) => slide);
}

// ➊ Reusa el tipo que ya definiste
export interface FeaturedProduct {
  id: string;
  title: string;
  handle: string;
  price: string;
  compareAtPrice?: string;
  imageSrc: string;
  altText?: string;
  colorVariants: string[];
  isNew?: boolean;
  availableForSale?: boolean;
}

interface NewProductsResponse {
  products: {
    edges: Array<{
      node: {
        id: string;
        title: string;
        handle: string;
        images: { edges: Array<{ node: { url: string; altText: string } }> };
        options: Array<{ name: string; values: string[] }>;
        color: ShopifyMetafield | null;
        createdAt: string;
        availableForSale: boolean;
        variants: {
          edges: Array<{
            node: {
              selectedOptions: Array<{ name: string; value: string }>;
              price: { amount: string };
              compareAtPrice: { amount: string };
            };
          }>;
        };
      };
    }>;
  };
}

export async function getNewProducts(
  num: number = 12
): Promise<FeaturedProduct[]> {
  const QUERY = /* GraphQL */ `
    query Newest($num: Int!) {
      products(first: $num, sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            title
            handle
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            options(first: 10) {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            createdAt
            availableForSale
            variants(first: 10) {
              edges {
                node {
                  selectedOptions {
                    name
                    value
                  }
                  price {
                    amount
                  }
                  compareAtPrice {
                    amount
                  }
                }
              }
            }
          }
        }
      }
    }
  `;

  const { products } = await shopifyFetch<NewProductsResponse>({
    query: QUERY,
    variables: { num },
  });

  return products.edges.map(({ node }) => {
    const img = node.images.edges[0]?.node;
    const v = node.variants.edges[0]?.node;
    const priceNum = Number(v?.price?.amount ?? 0);
    const cmpNum = Number(v?.compareAtPrice?.amount ?? 0); // ----- Extraer variantes de color -----
    const options = node.options;
    let colorVariants: string[] = [];

    const explicitColor = options.find(
      (opt) => opt.name.toLowerCase() === "color"
    );
    if (explicitColor?.values?.length) {
      colorVariants = explicitColor.values;
    } else if (
      options.length === 1 &&
      options[0].values.length > 0 &&
      options[0].values[0].toLowerCase() !== "default title"
    ) {
      colorVariants = options[0].values;
    } else {
      colorVariants = node.variants.edges
        .flatMap((edge) => edge.node.selectedOptions ?? [])
        .filter((sel): sel is { name: string; value: string } => !!sel)
        .filter((sel) => sel.name.toLowerCase() !== "title")
        .map((sel) => sel.value);
    }

    colorVariants = Array.from(
      new Set(
        colorVariants.filter(
          (val) => val && val.toLowerCase() !== "default title"
        )
      )
    );

    const colorFields = node.color?.reference?.fields;
    if (colorFields) {
      const hexField = colorFields.find(
        (f) =>
          f.key === "hex" || (f.key === "value" && f.value?.startsWith("#"))
      );
      const nameField = colorFields.find((f) => f.key === "name");

      if (colorVariants.length === 0) {
        if (hexField?.value) {
          colorVariants = [hexField.value];
        } else if (nameField?.value) {
          colorVariants = [nameField.value];
        }
      } else if (colorVariants.length === 1 && hexField?.value) {
        colorVariants = [hexField.value];
      }
    }

    const createdMs = new Date(node.createdAt).getTime();
    const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;
    const isNew = Date.now() - createdMs < TWO_WEEKS_MS;

    return {
      id: node.id,
      title: node.title,
      handle: node.handle,
      imageSrc: img?.url ?? "/placeholder.png",
      altText: img?.altText ?? node.title,
      price: Math.round(priceNum).toLocaleString("es-AR", {
        useGrouping: true,
      }),
      compareAtPrice:
        cmpNum > priceNum
          ? Math.round(cmpNum).toLocaleString("es-AR", {
              useGrouping: true,
            })
          : undefined,
      colorVariants,
      isNew,
      availableForSale: node.availableForSale,
    };
  });
}

// --- Funciones de Catálogo ---
export async function getProducts(
  count: number = 10
): Promise<ShopifyProduct[]> {
  const query = gql`
    query GetProducts($first: Int!) {
      products(first: $first, sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            title
            handle
            availableForSale
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<GetProductsResponse>({
    query,
    variables: { first: count },
  });
  return response.products.edges.map((edge) => edge.node);
}

// --- Búsqueda de productos ------------------------------------------------
export async function searchProducts(
  queryString: string,
  first: number = 10
): Promise<ShopifyProduct[]> {
  const SEARCH_QUERY = gql`
    query SearchProducts($query: String!, $first: Int!) {
      products(first: $first, query: $query, sortKey: BEST_SELLING) {
        edges {
          node {
            id
            title
            handle
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
          }
        }
      }
    }
  `;

  const response = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({ query: SEARCH_QUERY, variables: { query: queryString, first } });

  return response.products.edges.map((edge) => edge.node);
}

// ➍ Tipo de respuesta para los productos en oferta

interface SaleResponse {
  products: {
    edges: Array<{
      node: {
        id: string;
        title: string;
        handle: string;
        images: { edges: Array<{ node: { url: string; altText: string } }> };
        variants: {
          edges: Array<{
            node: {
              selectedOptions: Array<{ name: string; value: string }>;
              price: { amount: string };
              compareAtPrice: { amount: string };
            };
          }>;
        };
        options: Array<{ name: string; values: string[] }>;
        color: ShopifyMetafield | null;
        createdAt: string;
        updatedAt: string;
        availableForSale: boolean;
      };
    }>;
  };
}

export async function getSaleProducts(
  num: number = 12,
  fetchCount: number = 50
): Promise<FeaturedProduct[]> {
  const QUERY = /* GraphQL */ `
    query Sale($first: Int!) {
      products(first: $first) {
        edges {
          node {
            id
            title
            handle
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            variants(first: 10) {
              edges {
                node {
                  selectedOptions {
                    name
                    value
                  }
                  price {
                    amount
                  }
                  compareAtPrice {
                    amount
                  }
                }
              }
            }
            options(first: 10) {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            createdAt
            updatedAt
            availableForSale
          }
        }
      }
    }
  `;

  // 1) Petición a Shopify
  const { products } = await shopifyFetch<SaleResponse>({
    query: QUERY,
    variables: { first: fetchCount },
  });

  // 2) Mapea y calcula el descuento
  const itemsWithDiscount = products.edges.map(({ node }) => {
    const img = node.images.edges[0]?.node;
    const variant = node.variants.edges[0]?.node;
    const priceNum = Number(variant?.price?.amount ?? 0);
    const cmpNum = Number(variant?.compareAtPrice?.amount ?? 0);
    const discount = cmpNum > priceNum ? (cmpNum - priceNum) / cmpNum : 0;

    // 1) Intento por opcion “Color”
    const colorOption = node.options.find(
      (opt) => opt.name.toLowerCase() === "color"
    );
    let colorVariants =
      Array.isArray(colorOption?.values) && colorOption.values.length
        ? colorOption.values
        : [];

    // 2) Fallback: si no hay en options, miro sólo las selectedOptions “color”
    if (colorVariants.length === 0) {
      colorVariants = node.variants.edges
        .flatMap((edge) => edge.node.selectedOptions ?? [])
        .filter((sel): sel is { name: string; value: string } => !!sel)
        .filter((sel) => sel.name.toLowerCase() === "color")
        .map((sel) => sel.value);
    }

    // 3) Fallback final: si sigue vacío, tomo **todos** los selectedOptions
    if (colorVariants.length === 0) {
      colorVariants = node.variants.edges
        .flatMap((edge) => edge.node.selectedOptions ?? [])
        .filter((sel): sel is { name: string; value: string } => !!sel)
        .map((sel) => sel.value);
    }

    const colorFields = node.color?.reference?.fields;
    if (colorFields) {
      const hexField = colorFields.find(
        (f) =>
          f.key === "hex" || (f.key === "value" && f.value?.startsWith("#"))
      );
      const nameField = colorFields.find((f) => f.key === "name");

      if (colorVariants.length === 0) {
        if (hexField?.value) {
          colorVariants = [hexField.value];
        } else if (nameField?.value) {
          colorVariants = [nameField.value];
        }
      } else if (colorVariants.length === 1 && hexField?.value) {
        colorVariants = [hexField.value];
      }
    }

    const saleMs = new Date(node.updatedAt || node.createdAt).getTime();
    const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14; // milisegundos en dos semanas
    const isNew = Date.now() - saleMs < TWO_WEEKS_MS;

    return {
      id: node.id,
      title: node.title,
      handle: node.handle,
      imageSrc: img?.url ?? "/placeholder.png",
      altText: img?.altText ?? node.title,
      price: Math.round(priceNum).toLocaleString("es-AR", {
        useGrouping: true,
      }),
      compareAtPrice:
        cmpNum > priceNum
          ? Math.round(cmpNum).toLocaleString("es-AR", {
              useGrouping: true,
            })
          : undefined,
      colorVariants, // ← aquí van los colores
      discount, // para filtrar
      isNew, // para destacar productos nuevos
      availableForSale: node.availableForSale,
    };
  });

  // 3) Filtra sólo ofertas y corta al top N
  const onlyOnSale = itemsWithDiscount.filter((p) => p.discount > 0);
  const topSale = onlyOnSale.slice(0, num);
  return topSale.map(({ discount, ...rest }) => rest);
}

export async function getSaleProductsFull(
  num: number = 60,
  fetchCount: number = 250
): Promise<ShopifyProduct[]> {
  const query = gql`
    query SaleProducts($first: Int!) {
      products(first: $first) {
        edges {
          node {
            id
            title
            handle
            tags
            availableForSale
            createdAt
            updatedAt
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            options {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            talle: metafield(namespace: "custom", key: "talle") {
              key
              value
            }
            estacion: metafield(namespace: "custom", key: "season") {
              key
              value
            }
            genero: metafield(namespace: "custom", key: "genero") {
              key
              value
            }
            material: metafield(namespace: "custom", key: "material") {
              key
              value
            }
            categoria: metafield(namespace: "custom", key: "categoria") {
              key
              value
            }
            variants(first: 1) {
              edges {
                node {
                  price {
                    amount
                    currencyCode
                  }
                  compareAtPrice {
                    amount
                    currencyCode
                  }
                }
              }
            }
            collections(first: 10) {
              edges {
                node {
                  id
                  title
                  handle
                }
              }
            }
          }
        }
      }
    }
  `;

  const { products } = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({ query, variables: { first: fetchCount } });

  const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;

  const sale = products.edges
    .map((edge) => edge.node)
    .filter((p) => {
      const variant = p.variants?.edges?.[0]?.node;
      const price = variant ? Number(variant.price.amount) : 0;
      const cmp = variant?.compareAtPrice
        ? Number(variant.compareAtPrice.amount)
        : 0;
      return cmp > price;
    })
    .slice(0, num)
    .map((p) => {
      const saleMs = p.updatedAt
        ? Date.parse(p.updatedAt)
        : Date.parse(p.createdAt ?? "");
      const isNewByDate = saleMs && Date.now() - saleMs < TWO_WEEKS_MS;
      const hasNewTag = p.tags?.some((t) => t.toLowerCase() === "new");
      return { ...p, isNew: Boolean(isNewByDate || hasNewTag) };
    });

  return sale;
}

export async function getProductByHandle(
  handle: string
): Promise<ShopifyProduct | null> {
  const query = gql`
    query GetProductByHandle($handle: String!) {
      product(handle: $handle) {
        id
        title
        tags
        productType
        handle
        descriptionHtml
        createdAt
        options {
          id
          name
          values
        }
        color: metafield(
          namespace: "shopify.metaobject_reference"
          key: "color"
        ) {
          reference {
            ... on Metaobject {
              fields {
                key
                value
              }
            }
          }
        }
        talle: metafield(namespace: "custom", key: "talle") {
          key
          value
        }
        estacion: metafield(namespace: "custom", key: "season") {
          key
          value
        }
        genero: metafield(namespace: "custom", key: "genero") {
          key
          value
        }
        material: metafield(namespace: "custom", key: "material") {
          key
          value
        }
        categoria: metafield(namespace: "custom", key: "categoria") {
          key
          value
        }
        priceRange {
          minVariantPrice {
            amount
            currencyCode
          }
        }
        images(first: 10) {
          edges {
            node {
              url
              altText
            }
          }
        }
        variants(first: 100) {
          edges {
            node {
              id
              title
              sku
              availableForSale
              quantityAvailable
              selectedOptions {
                name
                value
              }
              price {
                amount
                currencyCode
              }
              compareAtPrice {
                amount
                currencyCode
              }
            }
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<{ product: ShopifyProduct }>({
    query,
    variables: { handle },
  });
  const product = response.product;
  if (!response.product) return null;
  const p = response.product;
  // fecha en ms, o 0 si no existe
  const createdMs = p.createdAt ? Date.parse(p.createdAt) : 0;
  const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;
  // (1) nace hace <30 días  (2) o viene con tag “new”
  const isNewByDate = Boolean(
    createdMs && Date.now() - createdMs < TWO_WEEKS_MS
  );
  const hasNewTag = p.tags?.some((t) => t.toLowerCase() === "new");
  return { ...p, isNew: isNewByDate || hasNewTag };
}

export async function getProductsByHandles(
  handles: string[]
): Promise<ShopifyProduct[]> {
  if (!handles || handles.length === 0) {
    return [];
  }
  const queryFilter = handles
    .map((handle) => `handle:'${handle}'`)
    .join(" OR ");
  const query = gql`
        query GetProductsByHandles($query: String!) {
            products(first: ${handles.length}, query: $query) {
                edges {
                    node {
                        id, title, handle, availableForSale,
                        priceRange { minVariantPrice { amount, currencyCode } },
                        images(first: 1) { edges { node { url, altText } } }
                    }
                }
            }
        }
    `;
  const response = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({ query, variables: { query: queryFilter } });
  return handles
    .map((handle) => {
      return response.products.edges.find((edge) => edge.node.handle === handle)
        ?.node;
    })
    .filter(Boolean) as ShopifyProduct[];
}

// --- Obtiene productos recientes completos ---
export async function getNewestProducts(
  first: number = 250
): Promise<ShopifyProduct[]> {
  const query = gql`
    query GetNewestProducts($first: Int!) {
      products(first: $first, sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            title
            handle
            tags
            availableForSale
            createdAt
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            options {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            talle: metafield(namespace: "custom", key: "talle") {
              key
              value
            }
            estacion: metafield(namespace: "custom", key: "season") {
              key
              value
            }
            genero: metafield(namespace: "custom", key: "genero") {
              key
              value
            }
            material: metafield(namespace: "custom", key: "material") {
              key
              value
            }
            categoria: metafield(namespace: "custom", key: "categoria") {
              key
              value
            }
            variants(first: 1) {
              edges {
                node {
                  price {
                    amount
                    currencyCode
                  }
                  compareAtPrice {
                    amount
                    currencyCode
                  }
                }
              }
            }
            collections(first: 10) {
              edges {
                node {
                  id
                  title
                  handle
                }
              }
            }
          }
        }
      }
    }
  `;

  const response = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({ query, variables: { first } });

  const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;

  return response.products.edges
    .map((edge) => edge.node)
    .filter((p) => {
      const createdMs = p.createdAt ? Date.parse(p.createdAt) : 0;
      const byDate = createdMs && Date.now() - createdMs < TWO_WEEKS_MS;
      const hasNewTag = p.tags?.some((t) => t.toLowerCase() === "new");
      return Boolean(byDate || hasNewTag);
    });
}

/**
 * Devuelve hasta `limit` productos recomendados por Shopify
 * basados en el producto dado.
 */
export async function getRecommendedProducts(
  productId: string,
  limit: number = 4
): Promise<ShopifyProduct[]> {
  const query = gql`
    query GetRecommendations($productId: ID!) {
      productRecommendations(productId: $productId) {
        id
        title
        handle
        tags
        availableForSale
        createdAt
        variants(first: 10) {
          edges {
            node {
              selectedOptions {
                name
                value
              }
              price {
                amount
              }
              compareAtPrice {
                amount
              }
            }
          }
        }
        priceRange {
          minVariantPrice {
            amount
            currencyCode
          }
          maxVariantPrice {
            amount
            currencyCode
          }
        }
        images(first: 1) {
          edges {
            node {
              url
              altText
            }
          }
        }
        options {
          id
          name
          values
        }
      }
    }
  `;
  // shopifyFetch viene de la configuración inicial de GraphQLClient :contentReference[oaicite:1]{index=1}
  const data = await shopifyFetch<{ productRecommendations: ShopifyProduct[] }>(
    {
      query,
      variables: { productId },
    }
  );
  // la API devuelve todos, aquí cortamos a `limit` y calculamos flag NEW
  const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;
  return data.productRecommendations.slice(0, limit).map((p) => {
    const createdMs = p.createdAt ? Date.parse(p.createdAt) : 0;
    const isNewByDate = createdMs && Date.now() - createdMs < TWO_WEEKS_MS;
    const hasNewTag = p.tags?.some((t) => t.toLowerCase() === "new");
    return { ...p, isNew: Boolean(isNewByDate || hasNewTag) };
  });
}

// --- Funciones de Navegación desde Colecciones ---

export type NavSection = "categories" | "new" | "collections";

export interface NavItem {
  id: string;
  title: string;
  url: string;
  section: NavSection;
  isNew: boolean;
}

export async function getCollectionsForMenu(): Promise<NavItem[]> {
  const QUERY = /* GraphQL */ `
    query AllCollections($num: Int!) {
      collections(first: $num) {
        edges {
          node {
            id
            title
            handle

            # alias para evitar conflicto
            isNewMetafield: metafield(namespace: "custom", key: "is_new") {
              value
            }
            seasonMetafield: metafield(namespace: "custom", key: "season") {
              value
            }

            products(first: 1, sortKey: CREATED, reverse: true) {
              edges {
                node {
                  createdAt
                  tags
                }
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyFetch<{
    collections: { edges: any[] };
  }>({ query: QUERY, variables: { num: 250 } });

  const THIRTY_DAYS = 1000 * 60 * 60 * 24 * 30;

  return data.collections.edges.map(({ node }) => {
    /* --- metafields leídos mediante alias --- */
    const isNewMeta = node.isNewMetafield?.value === "true";
    const season = node.seasonMetafield?.value?.toLowerCase(); // invierno, verano…

    /* --- heurística adicional por fecha o tag --- */
    const newestProduct = node.products.edges[0]?.node;
    const TWO_WEEKS_MS = 1000 * 60 * 60 * 24 * 14;
    const recentlyAdded =
      newestProduct &&
      Date.now() - Date.parse(newestProduct.createdAt) < TWO_WEEKS_MS;
    const hasNewTag = newestProduct?.tags?.includes("new");

    /* --- decide la sección --- */
    const section: NavSection = season
      ? "collections" // tiene metafield season → pestaña Colecciones
      : isNewMeta || hasNewTag || recentlyAdded
      ? "new" // flag metafield o heurística NEW
      : "categories"; // caso por defecto

    return {
      id: node.id,
      title: node.title.toUpperCase(),
      url: `/collections/${node.handle}`,
      section,
      isNew: section === "new", // badge NEW solo en pestaña New
    };
  });
}

// --- Funciones para Colecciones ---
export async function getCollections(): Promise<ShopifyCollection[]> {
  const query = gql`
    query GetCollections {
      collections(first: 100) {
        edges {
          node {
            id
            title
            handle
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<GetCollectionsResponse>({ query });
  return response.collections.edges.map((edge) => edge.node);
}

export async function getCollectionsBySeason(
  season: string
): Promise<ShopifyCollection[]> {
  const query = gql`
    query GetCollectionsBySeason($query: String!) {
      collections(first: 100, query: $query) {
        edges {
          node {
            id
            title
            handle
          }
        }
      }
    }
  `;

  // collections are tagged with the "season" metafield under the
  // `custom` namespace so the query must match that key
  let normalizedSeason = slugify(season);
  // Shopify almacena la estación "otoño" con tilde, por lo que la consulta
  // debe respetar ese valor exacto
  if (normalizedSeason === "otono") {
    normalizedSeason = "oto\u00f1o"; // "otoño"
  }
  const seasonQuery = `metafield:custom.season:'${normalizedSeason}'`;
  const response = await shopifyFetch<GetCollectionsResponse>({
    query,
    variables: { query: seasonQuery },
  });
  return response.collections.edges.map((edge) => edge.node);
}

export async function getProductsBySeason(
  season: string,
  first: number = 250
): Promise<ShopifyProduct[]> {
  const query = gql`
    query GetProductsBySeason($first: Int!, $query: String!) {
      products(
        first: $first
        sortKey: CREATED_AT
        reverse: true
        query: $query
      ) {
        edges {
          node {
            id
            title
            handle
            tags
            availableForSale
            createdAt
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            options {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            talle: metafield(namespace: "custom", key: "talle") {
              key
              value
            }
            estacion: metafield(namespace: "custom", key: "season") {
              key
              value
            }
            genero: metafield(namespace: "custom", key: "genero") {
              key
              value
            }
            material: metafield(namespace: "custom", key: "material") {
              key
              value
            }
            categoria: metafield(namespace: "custom", key: "categoria") {
              key
              value
            }
            variants(first: 1) {
              edges {
                node {
                  price {
                    amount
                    currencyCode
                  }
                  compareAtPrice {
                    amount
                    currencyCode
                  }
                }
              }
            }
            collections(first: 10) {
              edges {
                node {
                  id
                  title
                  handle
                }
              }
            }
          }
        }
      }
    }
  `;

  // collections are tagged with the "season" metafield under the
  // `custom` namespace. Build the query accordingly.
  let normalizedSeason = slugify(season);
  // "otoño" se almacena con tilde en Shopify, ajustar en la consulta
  if (normalizedSeason === "otono") {
    normalizedSeason = "oto\u00f1o";
  }
  const seasonQuery = `metafield:custom.season:'${normalizedSeason}'`;
  const response = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({
    query,
    variables: { first, query: seasonQuery },
  });

  return response.products.edges.map((edge) => edge.node);
}

export async function getNewestProductsFull(
  first: number = 60
): Promise<ShopifyProduct[]> {
  const query = gql`
    query GetNewestProducts($first: Int!) {
      products(first: $first, sortKey: CREATED_AT, reverse: true) {
        edges {
          node {
            id
            title
            handle
            tags
            createdAt
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            options {
              name
              values
            }
            color: metafield(
              namespace: "shopify.metaobject_reference"
              key: "color"
            ) {
              reference {
                ... on Metaobject {
                  fields {
                    key
                    value
                  }
                }
              }
            }
            talle: metafield(namespace: "custom", key: "talle") {
              key
              value
            }
            estacion: metafield(namespace: "custom", key: "season") {
              key
              value
            }
            genero: metafield(namespace: "custom", key: "genero") {
              key
              value
            }
            material: metafield(namespace: "custom", key: "material") {
              key
              value
            }
            categoria: metafield(namespace: "custom", key: "categoria") {
              key
              value
            }
            variants(first: 1) {
              edges {
                node {
                  price {
                    amount
                    currencyCode
                  }
                  compareAtPrice {
                    amount
                    currencyCode
                  }
                }
              }
            }
            collections(first: 10) {
              edges {
                node {
                  id
                  title
                  handle
                }
              }
            }
          }
        }
      }
    }
  `;

  const response = await shopifyFetch<{
    products: { edges: { node: ShopifyProduct }[] };
  }>({ query, variables: { first } });

  return response.products.edges.map((edge) => edge.node);
}

export async function getCollectionByHandle(
  handle: string,
  first: number = 16,
  cursor?: string | null,
  variantLimit: number = 10
): Promise<ShopifyCollection | null> {
  const query = gql`
    query GetCollectionByHandle(
      $handle: String!
      $first: Int!
      $cursor: String
      $variantLimit: Int!
    ) {
      collection(handle: $handle) {
        id
        title
        handle
        products(first: $first, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          edges {
            cursor
            node {
              id
              title
              handle
              tags
              availableForSale
              createdAt
              priceRange {
                minVariantPrice {
                  amount
                  currencyCode
                }
              }
              images(first: 1) {
                edges {
                  node {
                    url
                    altText
                  }
                }
              }
              options {
                name
                values
              }
              color: metafield(
                namespace: "shopify.metaobject_reference"
                key: "color"
              ) {
                reference {
                  ... on Metaobject {
                    fields {
                      key
                      value
                    }
                  }
                }
              }
              talle: metafield(namespace: "custom", key: "talle") {
                key
                value
              }
              estacion: metafield(namespace: "custom", key: "season") {
                key
                value
              }
              genero: metafield(namespace: "custom", key: "genero") {
                key
                value
              }
              material: metafield(namespace: "custom", key: "material") {
                key
                value
              }
              categoria: metafield(namespace: "custom", key: "categoria") {
                key
                value
              }
              variants(first: $variantLimit) {
                edges {
                  node {
                    availableForSale
                    quantityAvailable
                    selectedOptions {
                      name
                      value
                    }
                    price {
                      amount
                      currencyCode
                    }
                    compareAtPrice {
                      amount
                      currencyCode
                    }
                  }
                }
              }
              collections(first: 10) {
                edges {
                  node {
                    id
                    title
                    handle
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  try {
    const response = await shopifyFetch<GetCollectionByHandleResponse>({
      query,
      variables: { handle, first, cursor, variantLimit },
    });
    return response.collection;
  } catch (error) {
    console.error(
      `No se pudo obtener la colección con el handle: ${handle}`,
      error
    );
    return null;
  }
}

/**
 * Devuelve los tags de todos los productos de una colección (sin importar la
 * paginación de la grilla), para armar los chips de filtros completos desde
 * el primer render.
 */
export async function getCollectionProductTags(
  handle: string
): Promise<string[]> {
  const query = gql`
    query GetCollectionProductTags($handle: String!, $cursor: String) {
      collection(handle: $handle) {
        products(first: 250, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            tags
          }
        }
      }
    }
  `;
  const tags = new Set<string>();
  let cursor: string | null = null;
  try {
    // Máximo 4 páginas (1000 productos) para acotar el costo
    for (let page = 0; page < 4; page++) {
      const response: {
        collection: {
          products: {
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
            nodes: { tags: string[] }[];
          };
        } | null;
      } = await shopifyFetch({ query, variables: { handle, cursor } });
      const products = response.collection?.products;
      if (!products) break;
      products.nodes.forEach((node) => node.tags?.forEach((t) => tags.add(t)));
      if (!products.pageInfo.hasNextPage) break;
      cursor = products.pageInfo.endCursor;
    }
  } catch (error) {
    console.error(
      `No se pudieron obtener los tags de la colección: ${handle}`,
      error
    );
  }
  return Array.from(tags);
}

// --- Funciones de Carrito ---
export async function createCart(): Promise<ShopifyCart> {
  const query = gql`
    mutation cartCreate($input: CartInput) {
      cartCreate(input: $input) {
        cart {
          id
          checkoutUrl
          totalQuantity
        }
      }
    }
  `;
  const response = await shopifyFetch<CreateCartResponse>({
    query,
    variables: { input: {} },
  });
  return response.cartCreate.cart;
}

type CartBuyerIdentityUpdateResponse = {
  cartBuyerIdentityUpdate: { cart: ShopifyCart };
};

export async function updateCartBuyerIdentity(
  cartId: string,
  customerAccessToken: string
): Promise<ShopifyCart> {
  const query = gql`
    mutation cartBuyerIdentityUpdate(
      $cartId: ID!
      $buyerIdentity: CartBuyerIdentityInput!
    ) {
      cartBuyerIdentityUpdate(cartId: $cartId, buyerIdentity: $buyerIdentity) {
        cart {
          id
          checkoutUrl
          totalQuantity
        }
      }
    }
  `;

  const response = await shopifyFetch<CartBuyerIdentityUpdateResponse>({
    query,
    variables: {
      cartId,
      buyerIdentity: { customerAccessToken },
    },
  });

  return response.cartBuyerIdentityUpdate.cart;
}

export async function addToCart(
  cartId: string,
  merchandiseId: string,
  quantity: number
): Promise<ShopifyCart> {
  const query = gql`
    mutation cartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
      cartLinesAdd(cartId: $cartId, lines: $lines) {
        cart {
          id
          checkoutUrl
          totalQuantity
          lines(first: 100) {
            edges {
              node {
                id
                quantity
                cost {
                  totalAmount {
                    amount
                    currencyCode
                  }
                }
                merchandise {
                  ... on ProductVariant {
                    id
                    title
                    sku
                    quantityAvailable
                    selectedOptions {
                      name
                      value
                    }
                    price {
                      amount
                      currencyCode
                    }
                    compareAtPrice {
                      amount
                      currencyCode
                    }
                    product {
                      title
                      handle
                      tags
                    }
                    image {
                      url
                      altText
                    }
                  }
                }
              }
            }
          }
          cost {
            totalAmount {
              amount
              currencyCode
            }
            subtotalAmount {
              amount
              currencyCode
            }
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<AddToCartResponse>({
    query,
    variables: { cartId, lines: [{ merchandiseId, quantity }] },
  });
  return response.cartLinesAdd.cart;
}

export async function getCart(cartId: string): Promise<ShopifyCart | null> {
  const query = gql`
    query getCart($cartId: ID!) {
      cart(id: $cartId) {
        id
        checkoutUrl
        totalQuantity
        cost {
          subtotalAmount {
            amount
            currencyCode
          }
          totalAmount {
            amount
            currencyCode
          }
        }
        lines(first: 100) {
          edges {
            node {
              id
              quantity
              cost {
                totalAmount {
                  amount
                  currencyCode
                }
              }
              merchandise {
                ... on ProductVariant {
                  id
                  title
                  sku
                  quantityAvailable
                  selectedOptions {
                    name
                    value
                  }
                  price {
                    amount
                    currencyCode
                  }
                  compareAtPrice {
                    amount
                    currencyCode
                  }
                  product {
                    title
                    handle
                    tags
                  }
                  image {
                    url
                    altText
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  try {
    const response = await shopifyFetch<GetCartResponse>({
      query,
      variables: { cartId },
    });
    return response.cart;
  } catch (e) {
    return null;
  }
}

export async function removeFromCart(
  cartId: string,
  lineIds: string[]
): Promise<ShopifyCart> {
  const query = gql`
    mutation cartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
      cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
        cart {
          id
          checkoutUrl
          totalQuantity
          lines(first: 100) {
            edges {
              node {
                id
                quantity
                cost {
                  totalAmount {
                    amount
                    currencyCode
                  }
                }
                merchandise {
                  ... on ProductVariant {
                    id
                    title
                    sku
                    quantityAvailable
                    selectedOptions {
                      name
                      value
                    }
                    price {
                      amount
                      currencyCode
                    }
                    compareAtPrice {
                      amount
                      currencyCode
                    }
                    product {
                      title
                      handle
                      tags
                    }
                    image {
                      url
                      altText
                    }
                  }
                }
              }
            }
          }
          cost {
            totalAmount {
              amount
              currencyCode
            }
            subtotalAmount {
              amount
              currencyCode
            }
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<RemoveFromCartResponse>({
    query,
    variables: { cartId, lineIds },
  });
  return response.cartLinesRemove.cart;
}

export async function updateCartItemQuantity(
  cartId: string,
  lineId: string,
  quantity: number
): Promise<ShopifyCart> {
  const query = gql`
    mutation cartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
      cartLinesUpdate(cartId: $cartId, lines: $lines) {
        cart {
          id
          checkoutUrl
          totalQuantity
          lines(first: 100) {
            edges {
              node {
                id
                quantity
                cost {
                  totalAmount {
                    amount
                    currencyCode
                  }
                }
                merchandise {
                  ... on ProductVariant {
                    id
                    title
                    sku
                    quantityAvailable
                    selectedOptions {
                      name
                      value
                    }
                    price {
                      amount
                      currencyCode
                    }
                    compareAtPrice {
                      amount
                      currencyCode
                    }
                    product {
                      title
                      handle
                      tags
                    }
                    image {
                      url
                      altText
                    }
                  }
                }
              }
            }
          }
          cost {
            totalAmount {
              amount
              currencyCode
            }
            subtotalAmount {
              amount
              currencyCode
            }
          }
        }
      }
    }
  `;
  const response = await shopifyFetch<UpdateCartResponse>({
    query,
    variables: { cartId, lines: [{ id: lineId, quantity }] },
  });
  return response.cartLinesUpdate.cart;
}

// --- Funciones para Cuentas de Cliente ---
export async function customerCreate(
  input: any
): Promise<{ customer?: Customer; customerUserErrors: CustomerUserError[] }> {
  const query = gql`
    mutation customerCreate($input: CustomerCreateInput!) {
      customerCreate(input: $input) {
        customer {
          id
          firstName
          lastName
          email
          phone
        }
        customerUserErrors {
          code
          field
          message
        }
      }
    }
  `;
  const response = await shopifyFetch<{ customerCreate: any }>({
    query,
    variables: { input },
  });
  return response.customerCreate;
}
export async function customerAccessTokenCreate(input: any): Promise<{
  customerAccessToken?: CustomerAccessToken;
  customerUserErrors: CustomerUserError[];
}> {
  const query = gql`
    mutation customerAccessTokenCreate(
      $input: CustomerAccessTokenCreateInput!
    ) {
      customerAccessTokenCreate(input: $input) {
        customerAccessToken {
          accessToken
          expiresAt
        }
        customerUserErrors {
          code
          field
          message
        }
      }
    }
  `;
  const response = await shopifyFetch<{ customerAccessTokenCreate: any }>({
    query,
    variables: { input },
  });
  return response.customerAccessTokenCreate;
}
export async function customerAccessTokenDelete(
  customerAccessToken: string
): Promise<{ deletedAccessToken?: string; userErrors: CustomerUserError[] }> {
  const query = gql`
    mutation customerAccessTokenDelete($customerAccessToken: String!) {
      customerAccessTokenDelete(customerAccessToken: $customerAccessToken) {
        deletedAccessToken
        userErrors {
          field
          message
        }
      }
    }
  `;
  const response = await shopifyFetch<{ customerAccessTokenDelete: any }>({
    query,
    variables: { customerAccessToken },
  });
  return response.customerAccessTokenDelete;
}
export async function getCustomer(
  customerAccessToken: string
): Promise<Customer | null> {
  const query = gql`
    query getCustomer($customerAccessToken: String!) {
      customer(customerAccessToken: $customerAccessToken) {
        id
        firstName
        lastName
        email
        phone
      }
    }
  `;
  try {
    const response = await shopifyFetch<{ customer: Customer | null }>({
      query,
      variables: { customerAccessToken },
    });
    return response.customer;
  } catch (e) {
    return null;
  }
}

export async function customerUpdate(
  customerAccessToken: string,
  customer: Partial<Customer>
): Promise<{ customer?: Customer; customerUserErrors: CustomerUserError[] }> {
  const query = gql`
    mutation customerUpdate(
      $customerAccessToken: String!
      $customer: CustomerUpdateInput!
    ) {
      customerUpdate(
        customerAccessToken: $customerAccessToken
        customer: $customer
      ) {
        customer {
          id
          firstName
          lastName
          email
          phone
        }
        customerUserErrors {
          code
          field
          message
        }
      }
    }
  `;
  const response = await shopifyFetch<{ customerUpdate: any }>({
    query,
    variables: { customerAccessToken, customer },
  });
  return response.customerUpdate;
}

export async function getCustomerOrders(
  customerAccessToken: string
): Promise<ShopifyOrder[]> {
  const query = gql`
    query getCustomerOrders($customerAccessToken: String!) {
      customer(customerAccessToken: $customerAccessToken) {
        orders(first: 20, sortKey: PROCESSED_AT, reverse: true) {
          edges {
            node {
              id
              orderNumber
              processedAt
              financialStatus
              fulfillmentStatus
              canceledAt
              shippingAddress {
                address1
              }
              totalPrice {
                amount
                currencyCode
              }
              lineItems(first: 5) {
                edges {
                  node {
                    title
                    quantity
                    variant {
                      title
                      image {
                        url
                        altText
                      }
                      selectedOptions {
                        name
                        value
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  try {
    const response = await shopifyFetch<{
      customer: { orders: { edges: { node: ShopifyOrder }[] } } | null;
    }>({ query, variables: { customerAccessToken } });
    if (!response.customer) {
      return [];
    }
    return response.customer.orders.edges.map((edge) => edge.node);
  } catch (e) {
    return [];
  }
}

export async function getCustomerAddresses(
  customerAccessToken: string
): Promise<{ addresses: CustomerAddress[]; defaultAddressId: string | null }> {
  const query = gql`
    query getCustomerAddresses($customerAccessToken: String!) {
      customer(customerAccessToken: $customerAccessToken) {
        defaultAddress {
          id
        }
        addresses(first: 20) {
          edges {
            node {
              id
              address1
              address2
              city
              province
              provinceCode
              country
              countryCode: countryCodeV2
              zip
              firstName
              lastName
              phone
              formatted
            }
          }
        }
      }
    }
  `;

  try {
    const response = await shopifyFetch<{
      customer: {
        defaultAddress: { id: string } | null;
        addresses: { edges: { node: CustomerAddress }[] };
      } | null;
    }>({ query, variables: { customerAccessToken } });

    if (!response.customer) {
      return { addresses: [], defaultAddressId: null };
    }

    return {
      addresses: response.customer.addresses.edges.map((edge) => edge.node),
      defaultAddressId: response.customer.defaultAddress?.id || null,
    };
  } catch (e) {
    return { addresses: [], defaultAddressId: null };
  }
}

export async function customerAddressCreate(
  customerAccessToken: string,
  address: {
    address1?: string;
    address2?: string;
    city?: string;
    province?: string;
    country?: string;
    zip?: string;
    firstName?: string;
    lastName?: string;
  }
): Promise<string | null> {
  const query = gql`
    mutation customerAddressCreate(
      $customerAccessToken: String!
      $address: MailingAddressInput!
    ) {
      customerAddressCreate(
        customerAccessToken: $customerAccessToken
        address: $address
      ) {
        customerAddress {
          id
        }
        customerUserErrors {
          message
        }
      }
    }
  `;

  try {
    const response = await shopifyFetch<{
      customerAddressCreate: {
        customerAddress?: { id: string };
        customerUserErrors: { message: string }[];
      };
    }>({ query, variables: { customerAccessToken, address } });

    return response.customerAddressCreate.customerAddress?.id || null;
  } catch (e) {
    return null;
  }
}

export async function customerDefaultAddressUpdate(
  customerAccessToken: string,
  addressId: string
): Promise<boolean> {
  const query = gql`
    mutation customerDefaultAddressUpdate(
      $customerAccessToken: String!
      $addressId: ID!
    ) {
      customerDefaultAddressUpdate(
        customerAccessToken: $customerAccessToken
        addressId: $addressId
      ) {
        customer {
          id
        }
        customerUserErrors {
          message
        }
      }
    }
  `;

  try {
    const response = await shopifyFetch<{
      customerDefaultAddressUpdate: {
        customer?: { id: string } | null;
        customerUserErrors: { message: string }[];
      };
    }>({ query, variables: { customerAccessToken, addressId } });

    return !!response.customerDefaultAddressUpdate.customer;
  } catch (e) {
    return false;
  }
}

// --- Utilidad para el menú -----------------------------------------------
/**
 * Indica si existen productos en oferta marcados como "NEW".
 * Se consulta usando `getSaleProductsFull` y devuelve `true` cuando se
 * encuentra al menos un producto con el flag `isNew`.
 */
export async function hasNewSaleProducts(
  first: number = 250,
  fetchCount: number = 250
): Promise<boolean> {
  try {
    const products = await getSaleProductsFull(first, fetchCount);
    return products.some((p) => p.isNew);
  } catch (e) {
    return false;
  }
}
