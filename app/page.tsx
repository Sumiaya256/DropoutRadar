"use client";

// app/page.tsx
// The front door: logged in → your first page; logged out → the login page.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getMe } from "@/lib/auth";
import { homePath } from "@/lib/roles";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    getMe().then((me) => router.replace(me ? homePath(me.role) : "/login"));
  }, [router]);

  return <p className="p-6 opacity-70">Loading…</p>;
}