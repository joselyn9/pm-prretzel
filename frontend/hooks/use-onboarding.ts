import { useState, useEffect } from "react";
import { getCurrentUser, fetchMyProjects } from "@/app/lib/apiClient";

export function useOnboarding() {
    const [shouldShowOnboarding, setShouldShowOnboarding] = useState(false);
    const [user, setUser] = useState<any | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function checkOnboarding() {
            try {
                const currentUser = await getCurrentUser();
                setUser(currentUser);

                const projects = await fetchMyProjects();
                const hasSeenOnboarding = localStorage.getItem("hasSeenOnboarding") === "true";

                if (projects.length === 0 && !hasSeenOnboarding) {
                    setShouldShowOnboarding(true);
                }
            } catch (error) {
                console.error("Error checking onboarding:", error);
            } finally {
                setIsLoading(false);
            }
        }

        checkOnboarding();
    }, []);

    return { shouldShowOnboarding, user, isLoading, setShouldShowOnboarding };
}

export function markOnboardingAsSeen() {
    localStorage.setItem("hasSeenOnboarding", "true");
}