import { getProductsBySeason } from "@/lib/shopify";
import { ProductGrid } from "@/components/collections/product-grid";
import { Footer } from "@/components/common/footer";
import { EmptyCollection } from "@/components/collections/empty-collection";
import { slugify } from "@/lib/utils";

export default async function SeasonProductsPage({
  params,
}: {
  params: { season: string };
}) {
  const { season } = params;
  const seasonLabels: Record<string, string> = {
    invierno: "Invierno",
    verano: "Verano",
    otono: "Oto\u00f1o",
    primavera: "Primavera",
  };
  const label = seasonLabels[slugify(season)] ?? season;
  const products = await getProductsBySeason(season);
  if (!products.length) {
    return (
      <section className="page-container pt-[60px] lg:pt-[140px] min-h-screen flex flex-col justify-between">
        <EmptyCollection />
        <Footer />
      </section>
    );
  }

  return (
    <section className="page-container pt-[60px] lg:pt-[140px] min-h-screen">
      <ProductGrid title={label} products={products} /> <Footer />
    </section>
  );
}
