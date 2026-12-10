"use client";

// Moved: changing your birdie, border and nameplate all lives in the Locker now.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoadingScreen } from "@/components/ui/LoadingScreen";

export default function MovedToLocker() {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/locker${window.location.search}`);
  }, [router]);
  return <LoadingScreen />;
}
