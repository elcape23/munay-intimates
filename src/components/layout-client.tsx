"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/common/nav-bar";
import { DesktopHeader } from "@/components/common/desktop-header";
import { SideMenu } from "@/components/common/side-menu";
import { SearchModal } from "@/components/common/search-modal";
import { IntroLogo } from "@/components/intro-logo";
import { Toaster } from "@/components/ui/toaster";
import { useIntroStore } from "@/store/intro-store";
import { TopBanner } from "@/components/common/top-banner";
import { Clarity } from "@/components/common/clarity";
import { Toaster as SonnerToaster } from "sonner";

export function LayoutClient({ children }: { children: React.ReactNode }) {
  const [introLoaded, setIntroLoaded] = useState(false);
  const [introShown, setIntroShown] = useState<boolean | null>(null);
  const setIntroDone = useIntroStore((state) => state.setDone);
  const pathname = usePathname();

  useEffect(() => {
    const shown =
      typeof window !== "undefined" &&
      window.localStorage.getItem("introShown") === "true";
    setIntroShown(shown);
    if (shown) {
      setIntroLoaded(true);
      setIntroDone(true);
    }
  }, [setIntroDone]);

  const handleIntroComplete = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("introShown", "true");
    }
    setIntroLoaded(true);
    setIntroDone(true);
  };
  // Ensure product pages always start at the top by disabling
  // the browser's scroll restoration for these routes.
  useEffect(() => {
    if (pathname.startsWith("/products/")) {
      window.history.scrollRestoration = "manual";
      window.scrollTo(0, 0);
    } else {
      window.history.scrollRestoration = "auto";
    }
  }, [pathname]);

  if (introShown === null) return null;

  return (
    <>
      <Clarity />
      {!introShown && <IntroLogo onComplete={handleIntroComplete} />}
      {introLoaded && <TopBanner />}
      {introLoaded && <Navbar />}
      {introLoaded && <DesktopHeader />}
      <SideMenu />
      <SearchModal />
      <main>{children}</main>
      <Toaster />
      <SonnerToaster richColors position="top-center" />
    </>
  );
}
