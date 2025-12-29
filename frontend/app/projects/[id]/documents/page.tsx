// frontend/app/projects/[id]/documents/page.tsx

import ProjectDocumentsClient from "./projectDocumentsClient";

export const dynamicParams = false;

export function generateStaticParams() {
    // Demo/static build: generate zero project document pages
    return [];
}

export default function ProjectDocumentsPage() {
    return <ProjectDocumentsClient />;
}
