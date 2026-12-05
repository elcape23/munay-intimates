// src/components/home/ProductCarousel.tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ProductCard,
  ProductCardProps,
} from "@/components/common/product-card";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";

interface Props {
  title: string;
  data: ProductCardProps[]; // reutilizamos la misma interfaz
}

export function ProductCarousel({ title, data }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  const handleScroll = (direction: "left" | "right") => {
    const container = containerRef.current;
    if (!container) return;

    const scrollAmount = container.clientWidth;
    container.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  };

  // 1️⃣ Auto‐centra al mount y en cambios de tamaño
  const alignFirstItem = useCallback(() => {
    const c = containerRef.current;
    if (!c) return;
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      c.scrollTo({ left: 0, behavior: "auto" });
      c.style.removeProperty("--carousel-scroll-padding-left");
      c.style.removeProperty("--carousel-scroll-padding-right");
      return;
    }

    const firstItem = c.querySelector<HTMLElement>("[data-carousel-item]");
    if (!firstItem) return;

    const containerRect = c.getBoundingClientRect();
    const itemRect = firstItem.getBoundingClientRect();
    const styles = window.getComputedStyle(c);

    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const halfDiff = Math.max((containerRect.width - itemRect.width) / 2, 0);

    const extraLeft = Math.max(halfDiff - paddingLeft, 0);
    const extraRight = Math.max(halfDiff - paddingRight, 0);

    c.style.setProperty(
      "--carousel-scroll-padding-left",
      `${paddingLeft + extraLeft}px`
    );
    c.style.setProperty(
      "--carousel-scroll-padding-right",
      `${paddingRight + extraRight}px`
    );

    const targetScroll = firstItem.offsetLeft - extraLeft;
    c.scrollTo({
      left: Math.max(targetScroll, 0),
      behavior: "auto",
    });
  }, [data]);

  useEffect(() => {
    alignFirstItem();

    window.addEventListener("resize", alignFirstItem);
    return () => {
      window.removeEventListener("resize", alignFirstItem);
    };
  }, [alignFirstItem]); // vuelve a centrar si cambian los datos
  // 2️⃣ Detecta cuando el carrusel entra en la vista
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );

    const current = sectionRef.current;
    if (current) observer.observe(current);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <motion.section
      ref={sectionRef}
      className="page-container max-lg:px-0 mt-6"
      initial={{ opacity: 0, y: 50 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.6, ease: "easeOut" }}
    >
      <div className="flex items-center justify-between pl-6 lg:pl-0 mb-3">
        <h2 className="heading-06-medium text-left">{title}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleScroll("left")}
            aria-label="Desplazar carrusel a la izquierda"
            className="inline-flex h-10 w-10 items-center justify-center text-icon-primary-default transition-colors hover:bg-background-fill-neutral-hover focus:outline-none focus:ring-2 focus:ring-border-primary-default/60 focus:ring-offset-2"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => handleScroll("right")}
            aria-label="Desplazar carrusel a la derecha"
            className="inline-flex h-10 w-10 items-center justify-center text-icon-primary-default transition-colors hover:bg-background-fill-neutral-hover focus:outline-none focus:ring-2 focus:ring-border-primary-default/60 focus:ring-offset-2"
          >
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        </div>
      </div>{" "}
      <div className="relative">
        <div
          ref={containerRef}
          className="
            flex overflow-x-auto overflow-y-hidden
            scroll-smooth snap-x snap-mandatory no-scrollbar
            gap-2 lg:gap-4 justify-center lg:justify-start
              px-6 lg:px-0
          "
          style={{
            scrollPaddingLeft: "var(--carousel-scroll-padding-left, 1.5rem)",
            scrollPaddingRight: "var(--carousel-scroll-padding-right, 1.5rem)",
          }}
        >
          {data.map((item) => (
            <div
              key={item.id}
              className="
                flex-shrink-0 snap-center
                     w-[70vw] max-w-[320px]
                sm:w-72 sm:max-w-none
                lg:w-auto
                lg:basis-[calc((100%-3rem)/4)]
                lg:max-w-[calc((100%-3rem)/4)]
              "
              data-carousel-item
            >
              {" "}
              <ProductCard {...item} />
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
