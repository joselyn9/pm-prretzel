// frontend/app/invite/[token]/page.tsx
import InviteClient from "./invite-client";

export const dynamicParams = false;
export const dynamic = "force-static";
export const revalidate = false;

export function generateStaticParams() {
    return [];
}

export default function InvitePage() {
    return <InviteClient />;
}
