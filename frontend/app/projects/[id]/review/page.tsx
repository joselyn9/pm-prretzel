// frontend/app/projects/[id]/review/page.tsx
import ReviewClient from "./review-client";
export const dynamicParams = false;

export function generateStaticParams() {
    return [];
}


export default function ProjectIntakeReviewPage() {
    return <ReviewClient />;
}
