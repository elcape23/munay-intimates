// src/components/collections/ProductGrid.tsx

"use client";

import { useState, useMemo, useEffect, useRef, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { ShopifyProduct, ShopifyMetafield } from "@/lib/shopify";
import { ChevronLeftIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/ui/count-badge";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCard } from "@/components/common/product-card";
import {
  extractColorVariants,
  sortProductsByAvailability,
} from "@/lib/product-helpers";
import { COLOR_MAP, getColorStyle } from "@/lib/color-map";
import { slugify } from "@/lib/utils";
import { trackClarityEvent } from "@/lib/clarity";
import { useRouter } from "next/navigation";
import { useCollectionStore } from "@/store/collection-store";
import { fetchJson } from "@/lib/api-client";

type ProductWithDynamicMetafields = ShopifyProduct & {
  [key: string]: ShopifyMetafield | any;
};

const SEASONS = ["invierno", "verano", "otono", "primavera"];
const SIZE_ORDER = ["s", "m", "l", "xl", "tu"];

const formatSizeLabel = (value: string) => {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return normalized === "talla unica" || normalized === "talle unico"
    ? "TU"
    : value;
};

type ProductGridProps = {
  title: string;
  products: ShopifyProduct[];
  pageInfo?: { hasNextPage: boolean; endCursor: string | null };
  handle?: string;
  /** Tags de todos los productos de la colección, para los chips de filtros */
  filterTags?: string[];
  completeCollection?: boolean;
};

export function ProductGrid({
  title,
  products,
  pageInfo,
  handle,
  filterTags,
  completeCollection = false,
}: ProductGridProps) {
  const [items, setItems] = useState<ShopifyProduct[]>(() =>
    sortProductsByAvailability(products)
  );
  const [pagination, setPagination] = useState(pageInfo);
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [sortMethod, setSortMethod] = useState("default");
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  // Columnas de la grilla en desktop (selector "Vista")
  const [desktopColumns, setDesktopColumns] = useState<2 | 4>(4);
  const [priceFilterRange, setPriceFilterRange] = useState<[number, number]>([
    0, 0,
  ]);
  const [minPriceFilter, maxPriceFilter] = priceFilterRange;
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const hasMoreProducts = Boolean(pagination?.hasNextPage);
  const shouldDeferSoldOut = hasMoreProducts || loadingMore;
  const [imagesLoaded, setImagesLoaded] = useState(0);
  const [gridLoaded, setGridLoaded] = useState(false);
  const router = useRouter();
  const collectionStore = useCollectionStore();
  const showSeasonFilters = title.trim().toLowerCase() === "pijamas";

  // Restore state when navigating back
  useEffect(() => {
    if (!handle) return;
    const saved = collectionStore.get(handle);
    if (saved) {
      // Conjuntos already has a complete, server-provided snapshot.
      if (!completeCollection) {
        setItems(sortProductsByAvailability(saved.items));
        setPagination(saved.pageInfo);
      }
      setTimeout(() => {
        window.scrollTo(0, saved.scrollY);
      }, 0);
    }
  }, [handle, completeCollection]);

  // Save state on unmount
  useEffect(() => {
    return () => {
      if (!handle) return;
      collectionStore.save(handle, {
        items,
        pageInfo: pagination,
        scrollY: window.scrollY,
      });
    };
  }, [handle, items, pagination]);

  useEffect(() => {
    if (isFilterModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isFilterModalOpen]);

  // Lógica corregida para procesar tags y metacampos
  const { primaryFilterGroup, modalFilterGroups, minPrice, maxPrice } =
    useMemo(() => {
      const primary: Record<string, Set<string>> = {};
      const modal: Record<string, Set<string>> = {};
      const prices: number[] = [];
      const seasonSet: Set<string> = showSeasonFilters
        ? new Set(SEASONS)
        : new Set();
      const isWinterSummerTag = (tag: string) => {
        const [group, value] = tag.split(":").map((p) =>
          p
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
        );
        if (!group || !value) return false;
        if (group === "subcategoria" || group === "subcategory") {
          return value === "invierno" || value === "verano";
        }
        return false;
      };
      // 1. Filtros principales (chips) a partir de los tags
      const addPrimaryTag = (tag: string) => {
        const parts = tag.split(":");
        if (
          parts.length === 2 &&
          ["subcategoría", "subcategoria", "subcategory"].includes(
            parts[0].trim().toLowerCase()
          )
        ) {
          if (!showSeasonFilters && isWinterSummerTag(tag)) {
            return;
          }
          const groupName = parts[0].trim();
          if (!primary[groupName]) {
            primary[groupName] = new Set();
          }
          primary[groupName].add(tag);
        }
      };
      // Tags de toda la colección: los chips aparecen completos aunque la
      // grilla todavía no haya cargado todas las páginas de productos
      filterTags?.forEach(addPrimaryTag);
      items.forEach((product) => {
        product.tags?.forEach(addPrimaryTag);

        // 2. Procesa el metacampo o la opción de producto para Color
        const groupNameColor = "Color";
        if (!modal[groupNameColor]) modal[groupNameColor] = new Set();
        if (product.color?.reference?.fields) {
          const hexField = product.color.reference.fields.find(
            (f) => f.key === "hex"
          );
          const nameField = product.color.reference.fields.find(
            (f) => f.key === "name" || f.key === "value"
          );
          const colorValue = hexField?.value || nameField?.value;
          if (colorValue) {
            modal[groupNameColor].add(`${groupNameColor}:${colorValue}`);
          }
        }

        const colorOption = product.options?.find(
          (opt) => opt.name.toLowerCase() === "color"
        );
        if (colorOption) {
          colorOption.values.forEach((val) =>
            modal[groupNameColor].add(`${groupNameColor}:${val}`)
          );
        }

        const priceAmount = Number.parseFloat(
          product.priceRange?.minVariantPrice?.amount ?? ""
        );

        if (Number.isFinite(priceAmount)) {
          prices.push(priceAmount);
        }
        if (showSeasonFilters) {
          const seasonValue = product.estacion?.value?.toLowerCase();
          if (seasonValue) {
            seasonSet.add(slugify(seasonValue));
          }
        }

        // 3. Procesa metacampos personalizados
        const customMetafields = [
          product.talle,
          product.genero,
          product.material,
          product.categoria,
        ];
        customMetafields.forEach((metafield) => {
          if (metafield?.key && metafield?.value) {
            const key = metafield.key.toLowerCase();
            if (key === "talle" || key === "talla") {
              if (!modal["Talle"]) modal["Talle"] = new Set();
              metafield.value.split(",").forEach((val) => {
                const trimmed = val.trim();
                if (trimmed) {
                  modal["Talle"].add(`Talle:${trimmed}`);
                }
              });
            } else {
              const groupName =
                metafield.key.charAt(0).toUpperCase() + metafield.key.slice(1);
              if (!modal[groupName]) {
                modal[groupName] = new Set();
              }
              if (
                "talle" === metafield.key.toLowerCase() ||
                "talla" === metafield.key.toLowerCase()
              ) {
                metafield.value
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean)
                  .forEach((val) => {
                    modal[groupName].add(`${groupName}:${val}`);
                  });
              } else {
                modal[groupName].add(`${groupName}:${metafield.value}`);
              }
            }
          }
        });
        const sizeOption = product.options?.find((opt) =>
          ["talle", "talla", "size"].includes(opt.name.toLowerCase())
        );
        if (sizeOption) {
          if (!modal["Talle"]) modal["Talle"] = new Set();
          sizeOption.values.forEach((val) =>
            modal["Talle"].add(`Talle:${val}`)
          );
        }
      });

      const collectionGroup = "Estación";
      if (showSeasonFilters && seasonSet.size > 0) {
        if (!modal[collectionGroup]) modal[collectionGroup] = new Set();
        seasonSet.forEach((season) => {
          modal[collectionGroup].add(`${collectionGroup}:${season}`);
        });
      }

      const primaryResult: Record<string, string[]> = {};
      for (const groupName in primary) {
        primaryResult[groupName] = Array.from(primary[groupName]).sort();
      }
      const modalResult: Record<string, string[]> = {};
      for (const groupName in modal) {
        const values = Array.from(modal[groupName]);
        if (groupName === "Talle") {
          values.sort((a, b) => {
            const labelA = a.split(":")[1].trim();
            const labelB = b.split(":")[1].trim();
            const normA = labelA.toLowerCase();
            const normB = labelB.toLowerCase();
            const indexA = SIZE_ORDER.indexOf(normA);
            const indexB = SIZE_ORDER.indexOf(normB);
            if (indexA !== -1 && indexB !== -1) return indexA - indexB;
            if (indexA !== -1) return -1;
            if (indexB !== -1) return 1;
            return normA.localeCompare(normB, undefined, {
              numeric: true,
              sensitivity: "base",
            });
          });
        } else {
          values.sort();
        }
        modalResult[groupName] = values;
      }

      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
      const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;

      return {
        primaryFilterGroup: primaryResult,
        modalFilterGroups: modalResult,
        minPrice,
        maxPrice,
      };
    }, [items, showSeasonFilters, filterTags]);
  const safeMinPrice = Number.isFinite(minPrice) ? minPrice : 0;
  const safeMaxPrice = Number.isFinite(maxPrice) ? maxPrice : safeMinPrice;
  useEffect(() => {
    setPriceFilterRange((prevRange) => {
      if (prevRange[0] === safeMinPrice && prevRange[1] === safeMaxPrice) {
        return prevRange;
      }
      return [safeMinPrice, safeMaxPrice];
    });
  }, [safeMinPrice, safeMaxPrice]);

  useEffect(() => {
    if (!pagination?.hasNextPage || !handle) return;
    const target = loadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && !loadingMore) {
          setLoadingMore(true);
          fetchJson<{
            products: ShopifyProduct[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          }>(`/api/collections/${handle}?cursor=${pagination.endCursor}`, {
            endpointName: "GET /api/collections",
            expectedKeys: ["products", "pageInfo"],
          })
            .then((data) => {
              setItems((prev) =>
                sortProductsByAvailability([...prev, ...data.products])
              );
              setPagination(data.pageInfo);
            })
            .catch((error) => {
              console.error("[ProductGrid] Error loading more products", error);
            })
            .finally(() => setLoadingMore(false));
        }
      },
      { rootMargin: "100px" }
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [pagination, loadingMore, handle]);

  const handleFilterToggle = (tag: string) => {
    setActiveFilters((prev) => {
      const isActive = prev.includes(tag);
      trackClarityEvent("filter_applied", {
        filter: tag,
        action: isActive ? "removed" : "applied",
      });
      return isActive ? prev.filter((t) => t !== tag) : [...prev, tag];
    });
  };

  const activeSeason = useMemo(() => {
    if (!showSeasonFilters) return "";
    const col = activeFilters.find((f) => f.startsWith("Estación:"));
    return col ? col.split(":")[1].trim() : "";
  }, [activeFilters, showSeasonFilters]);

  const handleSeasonChange = (value: string) => {
    if (!showSeasonFilters) return;
    const prefix = "Estación:";
    const season = value === "all" ? "" : value;
    setActiveFilters((prev) => {
      const other = prev.filter((f) => !f.startsWith(prefix));
      const next = season ? [...other, `${prefix}${season}`] : other;
      trackClarityEvent("filter_applied", {
        filter: season ? `${prefix}${season}` : `${prefix}all`,
        action: season ? "applied" : "removed",
      });
      return next;
    });
  };

  const filteredAndSortedProducts = useMemo(() => {
    const isFiltering =
      activeFilters.length > 0 ||
      minPriceFilter !== minPrice ||
      maxPriceFilter !== maxPrice;

    let filtered = [...items];

    if (isFiltering) {
      const availableProducts = filtered.filter(
        (product) => product.availableForSale
      );
      if (!completeCollection && availableProducts.length > 0) {
        filtered = availableProducts;
      }

      const activeGroups: Record<string, string[]> = {};
      activeFilters.forEach((filter) => {
        const key = filter.split(":")[0].trim();
        if (!activeGroups[key]) {
          activeGroups[key] = [];
        }
        activeGroups[key].push(filter);
      });

      filtered = filtered.filter((product) => {
        const price = parseFloat(product.priceRange.minVariantPrice.amount);
        if (price < minPriceFilter || price > maxPriceFilter) return false;

        if (activeSeason) {
          const season = slugify(product.estacion?.value || "");
          if (season !== activeSeason) return false;
        }

        return Object.entries(activeGroups).every(
          ([groupKey, groupFilters]) => {
            return groupFilters.some((filterValue) => {
              const value = filterValue.split(":")[1].trim();
              // Filtra por tag (Subcategoría)
              if (product.tags?.includes(filterValue)) return true;

              // Filtra por metacampos
              const key = groupKey.toLowerCase();
              if (key === "color") {
                const matchesMetafield = product.color?.reference?.fields.some(
                  (f) =>
                    (f.key === "hex" && f.value === value) ||
                    (f.key === "name" && f.value === value) ||
                    (f.key === "value" && f.value === value)
                );

                const colorOption = product.options?.find(
                  (o) => o.name.toLowerCase() === "color"
                );
                const matchesOption = colorOption?.values.some(
                  (v) => v.trim() === value
                );

                const matchesVariant = product.variants?.edges.some((edge) =>
                  edge.node.selectedOptions?.some(
                    (sel) =>
                      sel.name.toLowerCase() === "color" && sel.value === value
                  )
                );

                if (matchesMetafield || matchesOption || matchesVariant) {
                  return true;
                }
              }

              if (["talle", "talla", "size"].includes(key)) {
                const hasVariantWithStock =
                  product.variants?.edges.some((edge) => {
                    const matchesSize = edge.node.selectedOptions?.some(
                      (sel) =>
                        ["talle", "talla", "size"].includes(
                          sel.name.toLowerCase()
                        ) && sel.value.trim() === value
                    );
                    const hasStock =
                      edge.node.availableForSale &&
                      (edge.node.quantityAvailable == null ||
                        edge.node.quantityAvailable > 0);
                    return matchesSize && hasStock;
                  }) ?? false;

                if (hasVariantWithStock) {
                  return true;
                }

                return false;
              }

              const dynamicProduct = product as ProductWithDynamicMetafields;
              if (dynamicProduct[key] && dynamicProduct[key].value === value) {
                return true;
              }

              return false;
            });
          }
        );
      });
    } else {
      const availableProducts = filtered.filter(
        (product) => product.availableForSale
      );
      const soldOutProducts = filtered.filter(
        (product) => !product.availableForSale
      );

      if (shouldDeferSoldOut && availableProducts.length > 0) {
        filtered = availableProducts;
      } else {
        filtered = [...availableProducts, ...soldOutProducts];
      }
    }

    switch (sortMethod) {
      case "price-asc":
        filtered.sort(
          (a, b) =>
            parseFloat(a.priceRange.minVariantPrice.amount) -
            parseFloat(b.priceRange.minVariantPrice.amount)
        );
        break;
      case "price-desc":
        filtered.sort(
          (a, b) =>
            parseFloat(b.priceRange.minVariantPrice.amount) -
            parseFloat(a.priceRange.minVariantPrice.amount)
        );
        break;
      default:
        break;
    }
    return filtered;
  }, [
    items,
    activeFilters,
    sortMethod,
    minPriceFilter,
    maxPriceFilter,
    activeSeason,
    minPrice,
    maxPrice,
    shouldDeferSoldOut,
    completeCollection,
  ]);

  const visibleProductCount = filteredAndSortedProducts.length;

  const eagerImageCount = completeCollection ? Math.min(4, visibleProductCount) : visibleProductCount;

  useEffect(() => {
    if (gridLoaded) return;
    if (imagesLoaded >= eagerImageCount) {
      setGridLoaded(true);
    }
  }, [gridLoaded, imagesLoaded, eagerImageCount]);

  const activeFilterCount = activeFilters.length;
  const primaryGroupCount = Object.keys(primaryFilterGroup).length;

  return (
    <div className="relative">
      <div
        className={`fixed inset-0 z-50 flex justify-center items-end lg:items-stretch lg:justify-end ${
          isFilterModalOpen ? "" : "pointer-events-none"
        }`}
      >
        <div
          onClick={() => setIsFilterModalOpen(false)}
          className={`fixed inset-0 bg-black lg:bg-transparent transition-opacity duration-300 ${
            isFilterModalOpen ? "opacity-50" : "opacity-0"
          }`}
        />
        <div
          className={`relative py-10 px-6 bg-background-primary-default space-y-10 w-full transition-transform duration-300 transform lg:flex lg:h-full lg:w-[460px] lg:flex-col lg:space-y-0 lg:gap-10 lg:px-8 lg:py-8 lg:shadow-[-1px_0_0_0_rgba(0,0,0,0.08)] ${
            isFilterModalOpen
              ? "translate-y-0 lg:translate-x-0"
              : "translate-y-full lg:translate-y-0 lg:translate-x-full"
          }`}
        >
          <div className="flex justify-between items-center lg:justify-end">
            <Button
              onClick={() => setActiveFilters([])}
              className="body-02-regular text-text-secondary-default uppercase hover:underline lg:hidden"
              variant="ghost"
              size="text"
              data-clarity-label="Limpiar filtros"
            >
              Limpiar filtros
            </Button>
            <Button
              onClick={() => setIsFilterModalOpen(false)}
              variant="ghost"
              size="icon"
              data-clarity-label="Cerrar filtros"
            >
              <XMarkIcon className="h-6 w-6" />
            </Button>
          </div>
          {/* En desktop scrollea todo el contenido (incluido Precio) */}
          <div className="space-y-10 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div className="space-y-10 max-h-[60vh] overflow-y-auto lg:max-h-none lg:overflow-visible">
            {/* Chips de categoría (los mismos que arriba de la grilla) */}
            {Object.entries(primaryFilterGroup).map(([groupName, tags]) => (
              <div
                key={groupName}
                className="space-y-3 lg:flex lg:flex-row lg:items-start lg:gap-6 lg:space-y-0"
              >
                <h3 className="body-02-regular uppercase text-text-primary-default lg:w-32 lg:shrink-0">
                  <SectionNumber n={1} />
                  Categoría
                </h3>
                <DesktopOptionList
                  options={tags.map((tag) => ({
                    key: tag,
                    label: tag.split(":")[1].trim(),
                  }))}
                  isActive={(key) => activeFilters.includes(key)}
                  onToggle={handleFilterToggle}
                />
                <div className="flex flex-wrap gap-2 lg:hidden">
                  {tags.map((tag) => (
                    <Button
                      key={tag}
                      onClick={() => handleFilterToggle(tag)}
                      className={`px-3 py-1 border rounded-full transition-colors ${
                        activeFilters.includes(tag)
                          ? "body-02-semibold text-text-primary-default border-border-primary-default"
                          : "body-02-regular text-text-secondary-default border-border-secondary-default"
                      }`}
                      variant="outline"
                      size="lg"
                      data-clarity-label={`Filtrar por ${tag.split(":")[1].trim()}`}
                    >
                      {tag.split(":")[1].trim()}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
            {Object.keys(modalFilterGroups).length > 0 ? (
              Object.entries(modalFilterGroups).map(([groupName, values], i) => (
                <div
                  key={groupName}
                  className={`space-y-2 flex flex-row justify-between items-center gap-20 lg:items-start lg:justify-start lg:gap-6 lg:space-y-0 ${
                    groupName === "Estación" ? "lg:hidden" : ""
                  }`}
                >
                  <h3 className="body-02-regular uppercase text-text-primary-default lg:w-32 lg:shrink-0">
                    <SectionNumber n={i + 1 + primaryGroupCount} />
                    {groupName}
                  </h3>
                  <DesktopOptionList
                    options={values.map((filterString) => {
                      const value = filterString.split(":")[1].trim();
                      if (groupName === "Color") {
                        return {
                          key: filterString,
                          label: colorName(value),
                          swatch: value.startsWith("#")
                            ? { backgroundColor: value }
                            : getColorStyle(value),
                        };
                      }
                      return {
                        key: filterString,
                        label:
                          groupName === "Talle"
                            ? formatSizeLabel(value)
                            : value,
                      };
                    })}
                    isActive={(key) =>
                      groupName === "Estación" && showSeasonFilters
                        ? activeSeason === key.split(":")[1].trim()
                        : activeFilters.includes(key)
                    }
                    onToggle={(key) => {
                      if (groupName === "Estación" && showSeasonFilters) {
                        const season = key.split(":")[1].trim();
                        handleSeasonChange(
                          activeSeason === season ? "" : season
                        );
                      } else {
                        handleFilterToggle(key);
                      }
                    }}
                    limit={groupName === "Color" ? 10 : undefined}
                  />
                  <div
                    className={`lg:hidden ${
                      groupName === "Estación" ? "w-full" : ""
                    }`}
                  >
                  {groupName === "Color" ? (
                    <div className="flex flex-wrap gap-2 pr-[2px]">
                      {values.map((filterString) => {
                        const value = filterString.split(":")[1].trim();
                        const active = activeFilters.includes(filterString);
                        const bgColor = value.startsWith("#")
                          ? value
                          : COLOR_MAP[value] ?? "#cccccc";
                        return (
                          <Button
                            key={filterString}
                            onClick={() => handleFilterToggle(filterString)}
                            aria-label={value}
                            className={`h-6 w-6 items-start rounded-full border ${
                              active
                                ? "ring-[1.5px] ring-offset-[0.5px] ring-border-primary-default"
                                : "border-border-secondary-default"
                            }`}
                            style={{ backgroundColor: bgColor }}
                            variant="ghost"
                            size="icon"
                            data-clarity-label={`Filtrar por color ${value}`}
                          />
                        );
                      })}
                    </div>
                  ) : groupName === "Talle" ? (
                    (() => {
                      const numericValues = values.filter((f) => {
                        const v = f.split(":")[1].trim();
                        return /^\d+$/.test(v);
                      });
                      const letterValues = values.filter((f) => {
                        const v = f.split(":")[1].trim();
                        return !/^\d+$/.test(v);
                      });
                      const renderButtons = (vals: string[]) =>
                        vals.map((filterString) => {
                          const value = filterString.split(":")[1].trim();
                          const label = formatSizeLabel(value);
                          const active = activeFilters.includes(filterString);
                          return (
                            <Button
                              key={filterString}
                              onClick={() => handleFilterToggle(filterString)}
                              aria-label={label}
                              className={`h-6 w-6 flex items-start body-02-regular ${
                                active
                                  ? "text-text-primary-default border-b-[2px] border-border-primary-default"
                                  : "body-02-medium text-text-secondary-default border-b-[2px] border-transparent"
                              }`}
                              variant="ghost"
                              size="text"
                              data-clarity-label={`Filtrar por talle ${label}`}
                            >
                              {label}{" "}
                            </Button>
                          );
                        });
                      return (
                        <div className="flex flex-col gap-2">
                          {numericValues.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {renderButtons(numericValues)}
                            </div>
                          )}
                          {letterValues.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {renderButtons(letterValues)}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : groupName === "Estación" && showSeasonFilters ? (
                    <Select
                      value={activeSeason || "all"}
                      onValueChange={(val) =>
                        handleSeasonChange(val === "all" ? "" : val)
                      }
                    >
                      <SelectTrigger className="w-full items-start">
                        <SelectValue placeholder="Todas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas</SelectItem>
                        {values.map((filterString) => {
                          const value = filterString.split(":")[1].trim();
                          return (
                            <SelectItem key={filterString} value={value}>
                              {value}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="flex flex-wrap gap-2 ">
                      {values.map((filterString) => (
                        <Button
                          key={filterString}
                          onClick={() => handleFilterToggle(filterString)}
                          className={`border rounded-full body-02-medium transition-colors ${
                            activeFilters.includes(filterString)
                              ? "text-text-primary-default border-border-secondary-default"
                              : "text-text-secondary-default border-border-secondary-default hover:bg-gray-100"
                          }`}
                          variant="ghost"
                          size="icon"
                          data-clarity-label={`Filtrar por ${filterString
                            .split(":")[1]
                            .trim()}`}
                        >
                          {filterString.split(":")[1].trim()}
                        </Button>
                      ))}
                    </div>
                  )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-gray-500">No hay filtros disponibles.</p>
            )}
          </div>
          <div className="flex flex-row gap-20 lg:gap-6">
            <h3 className="body-02-regular uppercase text-text-primary-default lg:w-32 lg:shrink-0">
              <SectionNumber
                n={
                  primaryGroupCount +
                  Object.keys(modalFilterGroups).filter(
                    (g) => g !== "Estación"
                  ).length +
                  1
                }
              />
              Precio
            </h3>
            <div className="flex flex-col gap-2 w-full">
              <Slider
                min={minPrice}
                max={maxPrice}
                step={1}
                value={priceFilterRange}
                onValueChange={(val) => {
                  if (!Array.isArray(val) || val.length < 2) {
                    return;
                  }
                  const [min, max] = val as number[];
                  setPriceFilterRange((prevRange) => {
                    if (prevRange[0] === min && prevRange[1] === max) {
                      return prevRange;
                    }
                    return [min, max];
                  });
                }}
              />
              <div className="flex justify-between body-03-regular pt-2">
                <span>
                  $
                  {minPriceFilter.toLocaleString("es-AR", {
                    useGrouping: true,
                    maximumFractionDigits: 0,
                  })}
                </span>
                <span>
                  $
                  {maxPriceFilter.toLocaleString("es-AR", {
                    useGrouping: true,
                    maximumFractionDigits: 0,
                  })}
                </span>
              </div>
            </div>
          </div>
          </div>
          <div className="flex justify-between items-center pt-10 lg:!mt-auto lg:flex-col lg:gap-3 lg:pt-0">
            <Button
              onClick={() => setIsFilterModalOpen(false)}
              className="w-full hover:bg-background-fill-neutral-hover transition-colors"
              variant="outline"
              size="lg"
              data-clarity-label="Aplicar filtros"
            >
              Ver {filteredAndSortedProducts.length} productos
            </Button>
            {activeFilterCount > 0 && (
              <Button
                onClick={() => setActiveFilters([])}
                className="hidden w-full uppercase transition-opacity hover:opacity-60 lg:flex"
                variant="ghost"
                size="lg"
                data-clarity-label="Limpiar filtros"
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        </div>
      </div>
      {/* --- Columna izquierda (solo desktop) --- */}
      <aside className="fixed bottom-8 left-8 top-[189px] z-30 hidden w-[calc(var(--rail)-48px)] flex-col justify-between lg:flex">
        <div className="space-y-8">
          <h1 className="body-02-semibold uppercase tracking-wide text-text-primary-default">
            {title}
          </h1>
          <Button
            variant="nav"
            size="text"
            onClick={() => setIsFilterModalOpen(true)}
            className="gap-2 text-text-primary-default"
            data-clarity-label="Abrir filtros (desktop)"
          >
            Filtros
            {activeFilterCount > 0 && <CountBadge count={activeFilterCount} />}
          </Button>
        </div>
        <div className="space-y-3">
          <p className="body-02-regular uppercase tracking-wide text-text-primary-default">
            Vista
          </p>
          <div className="flex gap-4">
            {([2, 4] as const).map((cols) => (
              <Button
                key={cols}
                variant="nav"
                size="text"
                onClick={() => setDesktopColumns(cols)}
                aria-pressed={desktopColumns === cols}
                aria-label={`Ver ${cols} productos por fila`}
                className={
                  desktopColumns === cols
                    ? "text-text-primary-default underline underline-offset-4"
                    : "text-text-secondary-default"
                }
              >
                {cols}
              </Button>
            ))}
          </div>
        </div>
      </aside>
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      >
        {/* Título renderizado aquí (en desktop va en la columna izquierda) */}
        <div className="flex flex-row justify-between lg:hidden">
          <div className="flex flex-row items-center gap-2">
            {gridLoaded ? (
              <>
                <Button
                  onClick={() => router.back()}
                  aria-label="Volver atrás"
                  variant="ghost"
                  size="icon"
                  data-clarity-label="Volver desde colecciones"
                >
                  <ChevronLeftIcon className="h-6 w-6 text-icon-primary-default" />
                </Button>
                <h1 className="body-01-medium uppercase tracking-tight text-text-primary-default">
                  {title}
                </h1>
              </>
            ) : (
              <>
                <Skeleton className="h-6 w-6" />
                <Skeleton className="h-6 w-32" />
              </>
            )}
          </div>
          <div className="items-center flex">
            {gridLoaded ? (
              <Button
                onClick={() => setIsFilterModalOpen(true)}
                className="flex items-center gap-1 body-02-regular uppercase text-text-primary-default hover:bg-gray-50"
                variant="ghost"
                size="text"
                data-clarity-label="Abrir filtros"
              >
                {activeFilterCount > 0 && (
                  <span className="ml-1 bg-background-fill-neutral-default body-03-semibold text-text-primary-invert rounded-full h-4 w-4 flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
                <span>Filtrar</span>
              </Button>
            ) : (
              <Skeleton className="h-6 w-16" />
            )}
          </div>
        </div>

        {/* --- Barra de Filtros y Ordenamiento --- */}
        <div className="space-y-4 lg:hidden">
          {Object.entries(primaryFilterGroup).map(([groupName, tags]) => (
            <div key={groupName}>
              <div className="flex flex-nowrap gap-2 mt-5 overflow-x-auto no-scrollbar">
                {(() => {
                  const orderedTags = [...tags];
                  activeFilters.forEach((f) => {
                    const idx = orderedTags.indexOf(f);
                    if (idx > -1) {
                      orderedTags.splice(idx, 1);
                      orderedTags.unshift(f);
                    }
                  });
                  return orderedTags.map((tag) => (
                    <Button
                      key={tag}
                      onClick={() => handleFilterToggle(tag)}
                      className={`px-3 py-1 border rounded-full  transition-colors ${
                        activeFilters.includes(tag)
                          ? "body-02-semibold text-text-primary-default border-border-primary-default"
                          : "body-02-regular text-text-secondary-default border-border-secondary-default hover:"
                      }`}
                      variant="outline"
                      size="lg"
                      data-clarity-label={`Filtrar por ${tag
                        .split(":")[1]
                        .trim()}`}
                    >
                      {tag.split(":")[1].trim()}
                    </Button>
                  ));
                })()}
              </div>
            </div>
          ))}
        </div>

        {/* --- Grilla de Productos --- */}
        <div
          className={`-mx-6 lg:mx-0 my-6 lg:mt-0 h-full grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-x-2 gap-y-5 ${
            desktopColumns === 2 ? "lg:grid-cols-2" : "lg:grid-cols-4"
          }`}
        >
          {filteredAndSortedProducts.map((product, index) => (
            <div key={product.handle} className="h-full [&>div>a>div]:px-4">
              <ProductCard
                key={product.handle}
                id={product.id}
                title={product.title}
                handle={product.handle}
                imageSrc={
                  product.images.edges[0]?.node.url || "/placeholder.png"
                }
                altText={product.images.edges[0]?.node.altText ?? undefined}
                price={parseFloat(
                  product.priceRange.minVariantPrice.amount
                ).toLocaleString("es-AR", {
                  useGrouping: true,
                  maximumFractionDigits: 0,
                })}
                compareAtPrice={(() => {
                  const cmp =
                    product.variants?.edges[0]?.node.compareAtPrice?.amount ??
                    null;
                  if (!cmp) return undefined;
                  return parseFloat(cmp).toLocaleString("es-AR", {
                    useGrouping: true,
                    maximumFractionDigits: 0,
                  });
                })()}
                colorVariants={extractColorVariants(product)}
                isNew={(() => {
                  const thirtyDays = 1000 * 60 * 60 * 24 * 30;
                  const byDate = product.createdAt
                    ? Date.now() - Date.parse(product.createdAt) < thirtyDays
                    : false;
                  const byTag = product.tags?.includes("new");
                  return Boolean(byDate || byTag);
                })()}
                availableForSale={product.availableForSale}
                fill
                priorityImage={!completeCollection || index < 4}
                onImageLoad={() => setImagesLoaded((c) => c + 1)}
              />
            </div>
          ))}
        </div>
        {pagination?.hasNextPage && (
          <div ref={loadMoreRef} className="flex justify-center mt-6">
            {loadingMore && (
              <p className="body-02-regular text-text-secondary-default">
                Cargando...
              </p>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}

/** Numeración de secciones del panel de filtros en desktop: "|01|" */
function SectionNumber({ n }: { n: number }) {
  return (
    <span className="mr-2 hidden tracking-wide text-text-secondary-default lg:inline">
      |{String(n).padStart(2, "0")}|
    </span>
  );
}

/** Nombre a mostrar de un color: los hex se traducen con COLOR_MAP */
function colorName(value: string): string {
  if (!value.startsWith("#")) return value;
  const match = Object.entries(COLOR_MAP).find(
    ([, hex]) => hex.toLowerCase().slice(0, 7) === value.toLowerCase().slice(0, 7)
  );
  return match ? match[0] : value;
}

type DesktopOption = {
  key: string;
  label: string;
  swatch?: CSSProperties;
};

/**
 * Opciones de un filtro en el panel de desktop: una por línea. Con `limit`,
 * muestra las primeras y un botón "Ver más" para el resto.
 */
function DesktopOptionList({
  options,
  isActive,
  onToggle,
  limit,
}: {
  options: DesktopOption[];
  isActive: (key: string) => boolean;
  onToggle: (key: string) => void;
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible =
    limit && !expanded ? options.slice(0, limit) : options;
  return (
    <ul className="hidden flex-col items-start gap-3 lg:flex">
      {visible.map((option) => {
        const active = isActive(option.key);
        return (
          <li key={option.key}>
            <button
              type="button"
              onClick={() => onToggle(option.key)}
              aria-pressed={active}
              className={`flex items-center gap-3 body-02-regular uppercase transition-colors ${
                active
                  ? "text-text-primary-default underline underline-offset-4"
                  : "text-text-secondary-default hover:text-text-primary-default"
              }`}
              data-clarity-label={`Filtrar por ${option.label}`}
            >
              {option.swatch && (
                <span
                  className="h-3 w-3 shrink-0 border border-border-secondary-default"
                  style={option.swatch}
                />
              )}
              {option.label}
            </button>
          </li>
        );
      })}
      {limit && options.length > limit && (
        <li>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="body-02-regular uppercase text-text-primary-default underline-offset-4 hover:underline"
            data-clarity-label={expanded ? "Ver menos colores" : "Ver más colores"}
          >
            {expanded ? "Ver menos" : "Ver más"}
          </button>
        </li>
      )}
    </ul>
  );
}
