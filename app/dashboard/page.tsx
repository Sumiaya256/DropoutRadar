// app/dashboard/page.tsx
// The page itself is a tiny Server Component, so it can tell Next.js that this page loads
// its data in the browser after login (no instant navigation expected). The screen is in view.tsx.

import { DashboardPage } from "./view";

export const instant = false;

export default function Page() {
  return <DashboardPage />;
}
