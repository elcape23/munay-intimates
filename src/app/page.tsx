// app/page.tsx
import { HeroSection } from "@/components/home/hero-section";
import { ExploreSection } from "@/components/home/explore-section";
import { ProductCarousel } from "@/components/home/product-carousel";
import { NoClipSection } from "@/components/home/noclip-section";
import { Footer } from "@/components/common/footer";
import { CookieBanner } from "@/components/common/cookie-banner";
import {
  getSaleProducts,
  getNewProducts,
  getHeroSlides,
  FeaturedProduct,
  HeroSlide,
} from "@/lib/shopify";

export default async function HomePage() {
  // 1) Traemos los productos en oferta y los más nuevos en paralelo
  const [newest, sale]: [FeaturedProduct[], FeaturedProduct[]] =
    await Promise.all([getNewProducts(5), getSaleProducts(5, 50)]);

  // Si Shopify falla, el hero usa sus slides por defecto
  const heroSlides: HeroSlide[] = await getHeroSlides().catch(() => []);

  // 2) Filtramos los productos sin stock
  const newestInStock = newest.filter((p) => p.availableForSale !== false);
  const saleInStock = sale.filter((p) => p.availableForSale !== false);

  // 3) Combinamos los productos en oferta con los más nuevos, evitando duplicados
  const saleIds = new Set(saleInStock.map((p) => p.id));
  const combined: FeaturedProduct[] = [
    ...newestInStock.filter((p) => !saleIds.has(p.id)),
    ...saleInStock,
  ];

  return (
    <section>
      {/* Hero carousel */}
      <HeroSection slides={heroSlides} />

      {/* Carrusel de Ofertas + Nuevos */}
      <ProductCarousel title="Destacados" data={combined} />

      {/* Sección “Sin clip” */}
      <NoClipSection
        images={[
          "/images/noclip/noclip-2.webp",
          "/images/noclip/noclip-1.webp",
          "/images/noclip/noclip-4.webp",
        ]}
        href="/collections/season/invierno"
      />

      <ExploreSection
        title="Animate a explorar lo desconocido"
        product={{
          id: "1",
          title: "Producto Destacado",
          handle: "producto-destacado",
          imageSrc: "/images/products/product-1.png",
          altText: "Producto Destacado",
          price: "49.99",
        }}
      />
      <footer className="page-container">
        <Footer />
      </footer>
      <CookieBanner />
    </section>
  );
}
