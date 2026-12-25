import type { ReactNode } from "react";
import type { StatusTone } from "./StatusPill";

interface StatCardProps {
	icon: ReactNode;
	label: string;
	value: string;
	tone: StatusTone;
	highlight?: boolean;
}

export function StatCard({
	icon,
	label,
	value,
	tone,
	highlight,
}: StatCardProps) {
	return (
		<article data-tone={tone} data-wide={value.length > 10 || undefined}>
			<span className="stat-icon" aria-hidden="true">
				{icon}
			</span>
			<span>{label}</span>
			<strong className={highlight ? "tone-text" : undefined}>{value}</strong>
		</article>
	);
}
