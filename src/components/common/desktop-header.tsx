"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/ui-store";
import { useCartStore } from "@/store/cart-store";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/ui/count-badge";
import { WHATSAPP_URL } from "@/lib/constants";

// Altura hasta donde llegan los links de la columna derecha. Mientras el hero
// del home esté detrás de ellos, se muestran en blanco.
const RAIL_BOTTOM_PX = 280;

/**
 * Marco fijo de desktop (estilo editorial): menú arriba a la izquierda,
 * buscador arriba a la derecha y debajo, en la columna derecha, carrito /
 * sesión / ayuda. En mobile se sigue usando el Navbar.
 */
export function DesktopHeader() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const { toggleMenu, openSearch } = useUiStore();
  const { cart } = useCartStore();
  const { status } = useSession();
  const totalQuantity = cart?.totalQuantity ?? 0;
  const [overHero, setOverHero] = useState(isHome);

  useEffect(() => {
    if (!isHome) {
      setOverHero(false);
      return;
    }
    const update = () => {
      const hero = document.getElementById("hero");
      setOverHero(
        !!hero && hero.getBoundingClientRect().bottom > RAIL_BOTTOM_PX
      );
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isHome]);

  // Todo el marco hereda este color (bordes y líneas usan `currentColor`)
  const color = overHero
    ? "text-text-primary-invert"
    : "text-text-primary-default";

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-0 z-40 hidden lg:block",
        // En el home hay un banner fijo arriba
        isHome ? "top-8" : "top-0",
        color
      )}
    >
      <div className="flex items-start justify-between px-8 pt-8">
        <Button
          variant="nav"
          size="text"
          onClick={toggleMenu}
          aria-label="Abrir menú"
          className="pointer-events-auto h-auto w-16 flex-col items-stretch gap-4 py-2"
          data-clarity-label="Abrir menú"
        >
          <span className="h-px w-full bg-current" />
          <span className="h-px w-full bg-current" />
        </Button>

        <div className="flex flex-col items-end">
          <Button
            variant="nav"
            size="text"
            onClick={openSearch}
            className="pointer-events-auto h-auto w-44 justify-end border-b border-current pb-2"
            data-clarity-label="Abrir buscador"
          >
            Buscar
          </Button>

          <ul className="mt-24 flex flex-col items-end gap-4">
            <li>
              <Button
                asChild
                variant="nav"
                size="text"
                className="pointer-events-auto gap-2"
              >
                <Link
                  href="/cart"
                  aria-label={`Carrito con ${totalQuantity} productos`}
                >
                  Carrito
                  <CountBadge count={totalQuantity} />
                </Link>
              </Button>
            </li>
            <li>
              <Button
                asChild
                variant="nav"
                size="text"
                className="pointer-events-auto"
              >
                <Link href="/account">
                  {status === "authenticated" ? "Mi cuenta" : "Iniciar sesión"}
                </Link>
              </Button>
            </li>
            <li>
              <Button
                asChild
                variant="nav"
                size="text"
                className="pointer-events-auto"
              >
                <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                  Ayuda
                </a>
              </Button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
