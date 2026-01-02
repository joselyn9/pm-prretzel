"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getToken } from "@/app/lib/apiClient";
import LandingPage from "@/components/landing-page";

export default function HomePage() {
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    // Check if user is already authenticated
    const token = getToken();

    if (token) {
      // Redirect to projects page if authenticated
      router.push("/projects");
    } else {
      setIsChecking(false);
    }
  }, [router]);
  if (isChecking) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0A1128] via-[#141B41] to-[#1C2541] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-[#FFC857] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Show landing page for unauthenticated users
  return <LandingPage />;
}