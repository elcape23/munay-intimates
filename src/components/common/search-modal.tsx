"use client";

import { Fragment, useEffect, useState, FormEvent, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Dialog, Transition } from "@headlessui/react";
import { Navbar } from "@/components/common/nav-bar";
import { Input } from "@/components/ui/input";
import RelatedProductsCarousel from "@/components/product/related-products-carousel";
import { useUiStore } from "@/store/ui-store";
import type { ShopifyProduct, FeaturedProduct } from "@/lib/shopify";
import { trackClarityEvent } from "@/lib/clarity";
import { formatProductTitle } from "@/lib/utils";
import { fetchJson } from "@/lib/api-client";

export function SearchModal() {
  const { isSearchOpen, closeSearch, openMenu } = useUiStore();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ShopifyProduct[]>([]);
  const [suggestions, setSuggestions] = useState<
    (ShopifyProduct | FeaturedProduct)[]
  >([]);
  const [showInput, setShowInput] = useState(false);
  const lastTrackedQuery = useRef<string | null>(null);

  useEffect(() => {
    if (!isSearchOpen) return;
    if (query.length >= 3 && lastTrackedQuery.current !== query) {
      trackClarityEvent("search_used", { query });
      lastTrackedQuery.current = query;
    }
    const handler = setTimeout(async () => {
      try {
        if (!query) {
          const data = await fetchJson<{
            suggestions?: (ShopifyProduct | FeaturedProduct)[];
          }>("/api/search", { endpointName: "GET /api/search" });
          setSuggestions(data.suggestions ?? []);
          setResults([]);
          return;
        }
        if (query.length < 3) {
          setResults([]);
          return;
        }
        const data = await fetchJson<{
          results?: ShopifyProduct[];
          suggestions?: (ShopifyProduct | FeaturedProduct)[];
        }>(`/api/search?q=${encodeURIComponent(query)}`);
        setResults(data.results ?? []);
        if (data.suggestions) {
          setSuggestions(data.suggestions);
        }
      } catch (error) {
        console.error("[SearchModal] Error fetching search results", error);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [query, isSearchOpen]);

  useEffect(() => {
    if (isSearchOpen) {
      setShowInput(true);
    } else {
      setShowInput(false);
      lastTrackedQuery.current = null;
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (isSearchOpen) {
      setResults([]);
      setQuery("");
      (async () => {
        try {
          const data = await fetchJson<{
            suggestions?: (ShopifyProduct | FeaturedProduct)[];
          }>("/api/search", { endpointName: "GET /api/search" });
          setSuggestions(data.suggestions ?? []);
        } catch (error) {
          console.error("[SearchModal] Error preloading suggestions", error);
        }
      })();
    }
  }, [isSearchOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (query.length < 3) {
      setResults([]);
      setSuggestions([]);
      return;
    }
    try {
      const data = await fetchJson<{
        results?: ShopifyProduct[];
        suggestions?: (ShopifyProduct | FeaturedProduct)[];
      }>(`/api/search?q=${encodeURIComponent(query)}`);
      setResults(data.results ?? []);
      if (data.suggestions) {
        setSuggestions(data.suggestions);
      }
    } catch (error) {
      console.error("[SearchModal] Error submitting search", error);
    }
  };

  const listVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: -10 },
    visible: { opacity: 1, y: 0 },
  };

  return (
    <Transition show={isSearchOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[70]" onClose={closeSearch}>
        <Transition.Child
          as={Fragment}
          enter="transition-opacity ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="transition-opacity ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/50" />
        </Transition.Child>
        <Transition.Child
          as={Fragment}
          enter="transform transition ease-in-out duration-300"
          enterFrom="-translate-x-full"
          enterTo="translate-x-0"
          leave="transform transition ease-in-out duration-300"
          leaveFrom="translate-x-0"
          leaveTo="-translate-x-full"
        >
          <Dialog.Panel className="fixed inset-0 w-screen bg-background-primary-default flex flex-col overflow-y-auto ">
            <Navbar
              alwaysLight
              searchMode
              onNavigate={() => {
                closeSearch();
                openMenu();
              }}
            />
            <div className="pt-20 space-y-4">
              <AnimatePresence>
                {showInput && (
                  <motion.div
                    key="searchInput"
                    className="h-[30vh]"
                    initial={{ opacity: 0, filter: "blur(8px)" }}
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, filter: "blur(8px)" }}
                    transition={{ duration: 1.0 }}
                  >
                    <form onSubmit={handleSubmit} className="page-container flex gap-2">
                      <Input
                        autoFocus
                        placeholder="Que estás buscando?"
                        value={query}
                        className="text-center"
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </form>
                    <motion.div
                      className="w-full space-y-2 text-center mt-2"
                      variants={listVariants}
                      initial="hidden"
                      animate="visible"
                    >
                      {results.map((p) => (
                        <motion.a
                          variants={itemVariants}
                          key={p.id}
                          href={`/products/${p.handle}`}
                          onClick={closeSearch}
                          className="block py-1"
                        >
                          {formatProductTitle(p.title)}{" "}
                        </motion.a>
                      ))}
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
              <AnimatePresence>
                {suggestions.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 300 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 80 }}
                    transition={{ duration: 1.2, ease: "easeOut" }}
                    className="page-container items-start pb-12"
                  >
                    <RelatedProductsCarousel
                      products={suggestions}
                      size="small"
                      onProductClick={closeSearch}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Dialog.Panel>
        </Transition.Child>
      </Dialog>
    </Transition>
  );
}
