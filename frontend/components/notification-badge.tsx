// components/notification-badge.tsx

type Props = {
    count: number | undefined;
};

export function NotificationBadge({ count }: Props) {
    if (!count || count < 1) return null;  // 🔥 <-- Hide badge when count is 0 or missing

    return (
        <span
            className="
                absolute -top-1 -right-1
                h-4 min-w-4 px-1
                flex items-center justify-center
                rounded-full text-[10px] font-semibold
                bg-[#FFC857] text-white
            "
        >
            {count}
        </span>
    );
}

