"use client";

import { usePathname } from "next/navigation";
import NavShell from "./nav-shell";

interface AuthWrapperProps {
    children: React.ReactNode;
}

export default function AuthWrapper({ children }: AuthWrapperProps) {
    const pathname = usePathname();
    
    // Remove trailing slash for comparison
    const normalizedPath = pathname.endsWith('/') && pathname !== '/' 
        ? pathname.slice(0, -1) 
        : pathname;
    
    const publicRoutes = ["/", "/login", "/register"];
    const isPublic = publicRoutes.includes(normalizedPath);
    
    console.log("🔍 AuthWrapper:", { pathname, normalizedPath, isPublic });
    
    if (isPublic) {
        console.log("✅ NO NavShell");
        return <>{children}</>;
    }
    
    console.log("🔒 WITH NavShell");
    return <NavShell>{children}</NavShell>;
}