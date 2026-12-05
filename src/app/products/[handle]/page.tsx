// src/app/products/[handle]/page.tsx

import { getProductByHandle, getRecommendedProducts } from "@/lib/shopify";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product/product-form";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import RelatedProductsCarousel from "@/components/product/related-products-carousel";
import ProductGallery from "@/components/product/product-gallery";
import { getColorStyle } from "@/lib/color-map";
import { Footer } from "@/components/common/footer";
import SlideUpSection from "@/components/common/slide-up-section";
import { ProductAnalytics } from "@/components/product/product-analytics";
import { formatProductTitle } from "@/lib/utils";

// Esta es una página dinámica. Next.js le pasará los 'params' desde la URL.
export default async function ProductDetailPage({
  params,
}: {
  params: { handle: string };
}) {
  // 1️⃣ Trae el producto principal
  const product = await getProductByHandle(params.handle);
  if (!product) notFound();

  // 2️⃣ Averigua el handle de su primera colección (o la que prefieras)
  const firstCollectionHandle = product.collections?.edges?.[0]?.node.handle;

  const relatedProducts = await getRecommendedProducts(product.id, 10);
  const formattedTitle = formatProductTitle(product.title);

  return (
    <SlideUpSection className="grid grid-cols-1 gap-y-6 no-scrollbar mb-24">
      <ProductAnalytics product={product} />
      {/* Columna de la Galería de Imágenes */}
      {/* ▶ Carrusel principal */}
      <ProductGallery
        images={product.images.edges}
        productHandle={product.handle}
      />
      <div className="page-container grid grid-cols-1 gap-y-6">
        {/* Columna de Información y Acciones */}
        <div className="flex flex-col space-y-1">
          <div className="flex items-center justify-between">
            <div className="flex flex-row">
              <h1 className="heading-06-medium text-text-primary-default">
                {formattedTitle}{" "}
              </h1>
              {/* Badge “NEW” si el producto tiene el tag “New” */}
              {product.isNew && (
                <span className="body-02-regular ml-[2px] uppercase text-text-primary-default">
                  NEW
                </span>
              )}
            </div>

            {/* Dot del primer color + “+N” de colores restantes */}
            {(() => {
              const colorOption = product.options.find(
                (opt) => opt.name === "Color"
              );
              const colorValues = colorOption?.values ?? [];
              if (colorValues.length === 0) return null;
              const firstColor = colorValues[0];
              const othersCount = colorValues.length - 1;
              return (
                <div className="ml-4 flex items-center gap-1">
                  <span
                    className="w-5 h-5 rounded-full border"
                    style={getColorStyle(firstColor)}
                  />
                  {othersCount > 0 && (
                    <span className="body-01-regular text-text-primary-default">
                      +{othersCount}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
          {/* ► Título grande */}
          {/* ► Botón de Favoritos */}
          {product.productType && (
            <span className="body-02-medium text-text-secondary-default">
              {product.productType}
            </span>
          )}
          {/* ► Descripción corta (opcional) */}
          <div className="body-02-regular text-text-secondary-default pr-14">
            <div
              lang="es" // indica el idioma para la separación correcta
              style={{ hyphens: "auto", overflowWrap: "break-word" }}
              dangerouslySetInnerHTML={{
                __html: product.descriptionHtml || "",
              }}
            />
          </div>
        </div>

        {/* ► Formulario de selección (color, talle, añadir/comprar) */}
        <div className="bg-background-primary-default">
          <ProductForm product={product} />
        </div>
        {/* ► Secciones desplegables */}
        <div className="flex flex-col gap-4 py-6">
          {/* Acorddion #1 */}
          <div className="justify-between">
            <Accordion type="single" collapsible>
              <AccordionItem value="item-2">
                <AccordionTrigger>Composición, cuidado & origen</AccordionTrigger>
                <AccordionContent>
                  <div className="body-02-regular text-text-secondary-default px-4">
                    {" "}
                    Confeccionadas con materiales seleccionados para brindar
                    suavidad y confort. Se recomienda lavado a mano con agua fría
                    y secado natural. Para pijamas, puede utilizarse lavado en
                    ciclo delicado.{" "}
                  </div>
                </AccordionContent>
              </AccordionItem>
              {/* …más items… */}
            </Accordion>
          </div>
          {/* Acorddion #2 */}
          <div className="justify-between">
            <Accordion type="single" collapsible>
              <AccordionItem value="item-3">
                <AccordionTrigger>
                  Envíos, cambios & devoluciones
                </AccordionTrigger>
                <AccordionContent>
                  <div className="body-02-regular text-text-secondary-default px-4">
                    Realizamos envíos a todo el país. Las devoluciones deben
                    gestionarse dentro de las 24 horas, con costo de envío a cargo
                    del cliente. Los cambios pueden solicitarse hasta 20 días
                    después de la compra, siempre con el producto en perfecto
                    estado y en su packaging original.
                  </div>
                </AccordionContent>
              </AccordionItem>
              {/* …más items… */}
            </Accordion>
          </div>
        </div>
        {/* ► Productos relacionados */}
        <div>
          <RelatedProductsCarousel products={relatedProducts} />
        </div>
        <Footer />
      </div>
    </SlideUpSection>
  );
}
