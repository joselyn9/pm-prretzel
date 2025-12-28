// frontend/app/projects/[id]/documents/page.tsx

import ProjectDocumentsClient from "./projectDocumentsClient";

type PageProps = {
    // Next 15 can provide params as a Promise in server routes
    params: Promise<{ id: string }>;
};

export default async function ProjectDocumentsPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    return <ProjectDocumentsClient projectId={id} />;
}
