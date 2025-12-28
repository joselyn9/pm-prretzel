"use client";

type ProjectRoleBadgeProps = {
    roleKey?: string | null;
    className?: string;
};

const ROLE_LABELS: Record<string, string> = {
    PROJECT_OWNER: "Owner",
    PROJECT_CO_OWNER: "Co-Owner",
    PROJECT_TEAM_MEMBER: "Team member",
};

export function ProjectRoleBadge({ roleKey, className = "" }: ProjectRoleBadgeProps) {
    if (!roleKey) return null;

    const key = roleKey.toUpperCase();
    const label = ROLE_LABELS[key];
    if (!label) return null;

    let baseClasses =
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]";
    let variantClasses = "";

    switch (key) {
        case "PROJECT_OWNER":
            variantClasses =
                "bg-[#FFC857] text-[#141B41] shadow-sm dark:bg-[#FFC857] dark:text-[#141B41]";
            break;
        case "PROJECT_CO_OWNER":
            variantClasses =
                "border border-[#177E89] text-[#177E89] bg-white dark:bg-[#141B41] dark:border-[#FFC857] dark:text-[#FFC857]";
            break;
        case "PROJECT_TEAM_MEMBER":
        default:
            variantClasses =
                "bg-[#E2D7C8]/70 text-[#452103] dark:bg-[#141B41] dark:text-slate-300";
            break;
    }

    return (
        <span className={`${baseClasses} ${variantClasses} ${className}`}>
            {label}
        </span>
    );
}
