// src/components/ui/count-badge.tsx

import { cn } from "@/lib/utils";

interface CountBadgeProps {
  count: number;
  className?: string;
}

/**
 * Contador en caja abierta arriba (estilo editorial), p. ej. "CARRITO [2]".
 * El color del borde y del texto se hereda; se puede cambiar con `className`.
 */
export function CountBadge({ count, className }: CountBadgeProps) {
  return (
    <span
      className={cn(
        "min-w-[18px] border-x border-b border-current px-1 text-center leading-none body-03-regular",
        className
      )}
    >
      {count}
    </span>
  );
}
