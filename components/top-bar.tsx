"use client";

// components/top-bar.tsx
// Shows who is logged in, their role and a Log out button on every page.
// It also sends logged-out visitors to the login page. (That is only for convenience:
// the real protection is row-level security in the database.)

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/auth";
import { roleLabel, type Me } from "@/lib/roles";

export function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const found = await getMe();
      if (!active) return;
      setMe(found);
      if (!found && pathname !== "/login") router.replace("/login");
    }

    load();
    // Run again whenever someone logs in or out (also in another tab).
    const { data } = supabase.auth.onAuthStateChange(() => {
      load();
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [pathname, router]);

  async function logOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (pathname === "/login" || !me) return null;

  return (
    <header className="flex items-center justify-between gap-3 border-b border-gray-500/30 px-4 py-2">
      <div>
        <p className="font-semibold">{me.name}</p>
        <p className="text-sm opacity-70">{roleLabel(me)}</p>
      </div>
      <button
        type="button"
        onClick={logOut}
        className="rounded-md border border-gray-400 px-3 py-1 text-sm font-medium"
      >
        Log out
      </button>
    </header>
  );
}