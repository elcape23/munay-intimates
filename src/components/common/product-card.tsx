// src/components/common/ProductCard.tsx
"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { FavoriteButton } from "./favorite-button";
import { COLOR_MAP, getColorStyle } from "@/lib/color-map";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatProductTitle } from "@/lib/utils";
import { CASH_DISCOUNT } from "@/lib/constants";

export interface ProductCardProps {
  id: string;
  title: string;
  handle: string;
  imageSrc: string;
  altText?: string;
  price: string; // e.g. "24.99"
  compareAtPrice?: string; // e.g. "29.99"
  isNew?: boolean; // marca NEW
  availableForSale?: boolean; // controla badge SIN STOCK
  colorVariants?: string[]; // lista de colores (hex o clases Tailwind)
  size?: "default" | "small";
  /** If true, image adapts to parent width */
  fill?: boolean;
  onImageLoad?: () => void;
  onClick?: () => void;
}

function parsePrice(value: string): number {
  if (!value) return 0;
  const cleaned = value.replace(/[^0-9,.-]/g, "");
  const normalized = cleaned.replace(/\./g, "").replace(/,/g, ".");
  const num = parseFloat(normalized);
  return isNaN(num) ? 0 : num;
}

export function ProductCard({
  title,
  handle,
  imageSrc,
  altText,
  price,
  compareAtPrice,
  isNew = false,
  availableForSale = true,
  colorVariants = [],
  size = "default",
  fill = false,
  onImageLoad,
  onClick,
}: ProductCardProps) {
  const formattedTitle = formatProductTitle(title);
  const [loaded, setLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const shouldUseFill = fill || size === "default";
  const imageClassName = cn(
    "object-cover w-full rounded-[2px] group-hover:scale-105 transition-transform duration-300 transition-opacity pointer-events-none",
    shouldUseFill ? "h-full" : "h-auto",
    loaded ? "opacity-100" : "opacity-0"
  );

  const hasNotifiedParentRef = useRef(false);

  const handleImageLoaded = useCallback(() => {
    setLoaded(true);
  }, []);

  useEffect(() => {
    setLoaded(false);
    hasNotifiedParentRef.current = false;
  }, [imageSrc]);
  useEffect(() => {
    if (loaded && !hasNotifiedParentRef.current) {
      hasNotifiedParentRef.current = true;
      onImageLoad?.();
    }
  }, [loaded, onImageLoad]);
  useEffect(() => {
    const img = imageRef.current;
    if (img?.complete && !loaded) {
      handleImageLoaded();
    }
  }, [imageSrc, loaded, handleImageLoaded]); // calcula % de descuento redondeado
  const priceNum = parsePrice(price);
  const compareNum = parsePrice(compareAtPrice ?? "");
  const isOnSale = Boolean(compareAtPrice) && compareNum > priceNum;
  const discountPercent = isOnSale
    ? Math.min(99, Math.round((1 - priceNum / compareNum) * 100))
    : 0;
  // Precio en efectivo o transferencia: se calcula sobre el precio actual
  // (ya rebajado si el producto está en oferta), no sobre el original
  const cashPrice = Math.round(priceNum * (1 - CASH_DISCOUNT)).toLocaleString(
    "es-AR",
    { useGrouping: true, maximumFractionDigits: 0 }
  );

  return (
    <div className="relative">
      {" "}
      <Link
        href={`/products/${handle}`}
        className={`flex flex-col bg-transparent ${
          size === "small" ? "h-[315px]" : "h-auto"
        } overflow-hidden hover:transition-shadow duration-300`}
        data-clarity-label={formattedTitle}
        onClick={onClick}
      >
        {/* Imagen */}
        <div className="relative w-full overflow-hidden aspect-[220/328] pointer-events-none">
          {!loaded && (
            <Skeleton className="absolute inset-0 z-10 h-full w-full transition-opacity duration-600 pointer-events-none" />
          )}
          {!loaded && (
            <Skeleton className="absolute bottom-3 left-3 z-10 h-6 w-14 pointer-events-none" />
          )}
          {shouldUseFill ? (
            <Image
              src={imageSrc}
              alt={altText ?? formattedTitle}
              fill
              sizes="(min-width:1024px) 25vw, (min-width:768px) 33vw, 50vw"
              ref={imageRef}
              className={imageClassName}
              priority
              onLoad={handleImageLoaded}
              onError={handleImageLoaded}
            />
          ) : (
            <Image
              src={imageSrc}
              alt={altText ?? title}
              width={220}
              height={328}
              ref={imageRef}
              className={imageClassName}
              priority
              onLoad={handleImageLoaded}
              onError={handleImageLoaded}
            />
          )}{" "}
          {loaded && !availableForSale && (
            <div className="absolute inset-0 z-10 bg-white/70 pointer-events-none" />
          )}
          {/* Badge Oferta, NEW o SIN STOCK */}
          {loaded &&
            (!availableForSale ? (
              <div className="absolute bottom-3 left-3 z-20 px-3 py-1.5 bg-background-fill-neutral-default body-02-semibold text-text-primary-invert pointer-events-none">
                SIN STOCK
              </div>
            ) : isOnSale ? (
              <div className="absolute bottom-3 left-3 z-20 p-1 bg-background-fill-danger-default body-02-semibold text-text-primary-invert pointer-events-none">
                {discountPercent}%
              </div>
            ) : isNew ? (
              <div className="absolute bottom-3 left-3 z-20 px-3 py-1.5 bg-background-fill-neutral-default body-02-semibold text-text-primary-invert pointer-events-none">
                NEW
              </div>
            ) : null)}
        </div>

        {/* Detalle */}
        <div className={`py-2 space-y-2 ${size === "small" ? "pl-4" : ""}`}>
          {!loaded ? (
            <>
              <Skeleton className="h-4 w-3/4" />
              <div className="flex items-center gap-1">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-4 w-4 rounded-full" />
                ))}
              </div>
              <Skeleton className="h-4 w-1/2" />
            </>
          ) : (
            <>
              {/* Título */}
              <h3 className="body-01-medium text-text-primary-default truncate whitespace-nowrap">
                {formattedTitle}{" "}
              </h3>
              {colorVariants.length > 0 && (
                <div className="flex items-center">
                  {colorVariants.map((color, i) => {
                    const trimmedColor = color.trim();
                    const normalizedColor = trimmedColor.toLowerCase();
                    const resolvedColorValue = trimmedColor.startsWith("#")
                      ? trimmedColor
                      : COLOR_MAP[trimmedColor] ?? trimmedColor;
                    const resolvedColor = resolvedColorValue
                      .toString()
                      .toLowerCase();
                    const isWhite =
                      normalizedColor === "blanco" ||
                      resolvedColor === "#ffffff" ||
                      resolvedColor === "#fff" ||
                      resolvedColor === "white";
                    const isMulticolor = normalizedColor === "multicolor";
                    const style = isMulticolor
                      ? getColorStyle("Multicolor")
                      : trimmedColor.startsWith("#")
                      ? { backgroundColor: trimmedColor }
                      : COLOR_MAP[trimmedColor]
                      ? { backgroundColor: COLOR_MAP[trimmedColor] }
                      : { backgroundColor: "#cccccc" };
                    return (
                      <span
                        key={i}
                        className={`h-4 w-4 m-[2px] rounded-full ${
                          isWhite && !isMulticolor
                            ? "border border-border-secondary-default"
                            : ""
                        }`}
                        style={style}
                        title={color}
                      />
                    );
                  })}
                </div>
              )}{" "}
              {/* Precios */}
              <div className="flex items-baseline space-x-2">
                {compareAtPrice && (
                  <span className="body-01-regular line-through decoration-border-danger-hover decoration-[2px] text-text-secondary-default">
                    ${compareAtPrice}
                  </span>
                )}
                <span className="body-01-medium text-text-primary-default">
                  ${price}
                </span>
              </div>
              {/* Precio efectivo o transferencia */}
              {priceNum > 0 && (
                <div className="flex flex-col items-start gap-1">
                  <span className="bg-background-fill-danger-default px-1 body-01-medium text-text-primary-invert">
                    ${cashPrice}
                  </span>
                  <span className="body-02-regular text-text-danger-default">
                    Efectivo o Transf.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </Link>
      {/* Icono Favorito separado del enlace para evitar propagación */}
      <div className="absolute top-2 right-2 z-10">
        {loaded ? (
          <FavoriteButton productHandle={handle} />
        ) : (
          <Skeleton className="h-6 w-6 rounded-full" />
        )}{" "}
      </div>{" "}
    </div>
  );
}
