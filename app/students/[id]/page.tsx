// app/students/[id]/page.tsx
// The student page. The id in the address is only known when someone opens it,
// so (with Cache Components on) the part that reads it sits inside <Suspense>.

import { Suspense } from "react";
import { StudentView } from "@/components/student-view";
import { Loading } from "@/components/ui";

// This page loads its data in the browser after login, like the other pages
export const instant = false;

export default function StudentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <StudentView />
    </Suspense>
  );
}
