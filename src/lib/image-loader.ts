// Loader de imágenes para next/image.
//
// Las fotos de productos se piden directo al CDN de Shopify, que ya las
// redimensiona (parámetro `width`) y las sirve en webp/avif según el
// navegador. Así no usamos el optimizador de imágenes de Vercel, que tiene
// un cupo mensual y, al agotarse, devuelve 402 y la imagen queda rota.
//
// Las imágenes locales (logos, ilustraciones en /public) se sirven tal cual.

type LoaderParams = { src: string; width: number; quality?: number };

export default function imageLoader({ src, width }: LoaderParams): string {
  if (src.startsWith("https://cdn.shopify.com/")) {
    const url = new URL(src);
    url.searchParams.set("width", String(width));
    return url.toString();
  }
  if (src.startsWith("data:") || src.startsWith("blob:")) return src;
  // El parámetro solo evita la advertencia de Next en desarrollo cuando el
  // loader ignora el ancho; los archivos estáticos no lo usan.
  return `${src}${src.includes("?") ? "&" : "?"}w=${width}`;
}
