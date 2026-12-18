"use client";

// app/view.tsx
// The front door. The shell has already loaded the teacher, so go to their first page.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/app-shell";
import { Loading } from "@/components/ui";
import { homePath } from "@/lib/roles";

export function Home() {
  const router = useRouter();
  const { me } = useSession();

  useEffect(() => {
    router.replace(homePath(me.role));
  }, [router, me.role]);

  return <Loading />;
}
