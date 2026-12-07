"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { customerUpdate } from "@/lib/shopify";
import { useAuthStore } from "@/store/auth-store";
import { toast } from "@/hooks/use-toast";

export default function EditNamePage() {
  const router = useRouter();
  const { data: rawSession, update } = useSession();
  const session = rawSession as any;
  const checkAuthStatus = useAuthStore((s) => s.checkAuthStatus);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (session) {
      setFirstName(session.user?.firstName || "");
      setLastName(session.user?.lastName || "");
    }
  }, [session]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user?.shopifyToken) return;

    setIsSaving(true);
    try {
      const result = await customerUpdate(session.user.shopifyToken, {
        firstName,
        lastName,
      });

      if (result.customer) {
        await update?.({
          ...session,
          user: {
            ...session.user,
            firstName,
            lastName,
            name: `${firstName} ${lastName}`.trim(),
          },
        });
        await checkAuthStatus();
        toast({ title: "Nombre actualizado" });
        router.back();
      } else if (result.customerUserErrors?.length) {
        toast({ title: result.customerUserErrors[0].message });
      }
    } catch (error) {
      console.error("Error updating name:", error);
      toast({ title: "No se pudo actualizar el nombre" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="page-container pt-[55px] lg:pt-[140px] space-y-6">
      <div className="flex flex-row items-center w-full justify-between">
        <Button
          onClick={() => router.back()}
          variant="ghost"
          size="icon"
          data-clarity-label="Volver desde edición de nombre"
        >
          {" "}
          <ChevronLeftIcon className="w-6 h-6" />
        </Button>
        <h1 className="body-01-medium ml-2 uppercase">Nombre</h1>
      </div>
      <form onSubmit={handleSubmit} className="space-y-6 pb-6 lg:mx-auto lg:max-w-xl">
        <Input
          placeholder="Nombre"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
        />
        <Input
          placeholder="Apellido"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
        />
      </form>
      <Button
        type="submit"
        className="w-full lg:flex lg:mx-auto lg:max-w-xl"
        disabled={isSaving}
        data-clarity-label="Guardar nombre"
      >
        {" "}
        {isSaving ? "Guardando..." : "Guardar"}
      </Button>
    </div>
  );
}
