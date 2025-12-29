// app/projects/[id]/page.tsx
import ProjectPageClient from "./project-page-client";

export const dynamicParams = false;

export function generateStaticParams() {
    // Static export demo: build zero project detail pages at build time.
    return [];
}

export default function ProjectPage() {
    return <ProjectPageClient />;
}