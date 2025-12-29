// frontend/app/projects/[id]/messages/page.tsx

import MessagesClient from "./chat-client";
export const dynamicParams = false;

export function generateStaticParams() {
    return [];
}


export default function ProjectMessagesPage() {
    return <MessagesClient />;
}
