// app/lib/config.ts
/**
 * Centralized API configuration for Local, Dev (Railway), and Prod (Railway) environments
 * 
 * Environment Detection:
 * - Local: localhost:3000 → http://localhost:8000
 * - Dev: project-pretzel-dev.up.railway.app → https://project-pretzel-dev.up.railway.app
 * - Prod: project-pretzel-production.up.railway.app → https://project-pretzel-production.up.railway.app
 */

// Get the API base URL based on environment
export function getApiBaseUrl(): string {
    // 1. Check for explicit environment variable (highest priority)
    if (process.env.NEXT_PUBLIC_API_BASE_URL) {
        return process.env.NEXT_PUBLIC_API_BASE_URL;
    }

    // 2. Auto-detect based on window.location (client-side only)
    if (typeof window !== 'undefined') {
        const hostname = window.location.hostname;

        // Local development
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            return 'http://localhost:8000';
        }

        // Railway Dev environment 
        if (hostname.includes('project-pretzel-dev') && hostname.includes('railway.app')) {
            return 'https://project-pretzel-dev.up.railway.app';
        }

        // Railway Production environment
        if (hostname.includes('project-pretzel-production') && hostname.includes('railway.app')) {
            return 'https://project-pretzel-production.up.railway.app';
        }

        // Generic Railway detection (fallback)
        if (hostname.includes('railway.app')) {
            // Check if it's dev
            if (hostname.includes('-dev')) {
                return 'https://project-pretzel-dev.up.railway.app';
            }
            // Default to production
            return 'https://project-pretzel-production.up.railway.app';
        }

        // Vercel deployments
        if (hostname.includes('vercel.app')) {
            // Check for preview/dev deployments
            if (hostname.includes('-dev') || hostname.includes('git-dev')) {
                return 'https://project-pretzel-dev.up.railway.app';
            }
            // Production Vercel deployment
            return 'https://project-pretzel-production.up.railway.app';
        }
    }

    // 3. Default fallback to production
    return 'https://project-pretzel-production.up.railway.app';
}

// Export as a constant that can be imported
export const API_BASE_URL = getApiBaseUrl();

// Helper to check if we're in development
export const isDevelopment =
    process.env.NODE_ENV === 'development' ||
    (typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

// Helper to check if we're in production
export const isProduction = !isDevelopment;

// Helper to check which environment we're in
export function getEnvironment(): 'local' | 'dev' | 'production' {
    if (typeof window !== 'undefined') {
        const hostname = window.location.hostname;

        if (hostname === 'localhost' || hostname === '127.0.0.1') {
            return 'local';
        }

        if (hostname.includes('-dev') || hostname.includes('git-dev') ||
            process.env.NEXT_PUBLIC_ENVIRONMENT === 'dev') {
            return 'dev';
        }
    }

    if (process.env.NEXT_PUBLIC_ENVIRONMENT === 'dev') {
        return 'dev';
    }

    if (process.env.NEXT_PUBLIC_ENVIRONMENT === 'production') {
        return 'production';
    }

    return 'production'; // default
}

export const ENVIRONMENT = getEnvironment();

// Log the configuration (only in development)
if (isDevelopment && typeof window !== 'undefined') {
    console.log('🔧 API Configuration:', {
        environment: ENVIRONMENT,
        apiBaseUrl: API_BASE_URL,
        nodeEnv: process.env.NODE_ENV,
        hostname: window.location.hostname
    });
}