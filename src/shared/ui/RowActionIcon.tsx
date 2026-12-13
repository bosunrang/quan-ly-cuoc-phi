const paths = {
	edit: (
		<>
			<path d="M12 20h9" />
			<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
		</>
	),
	delete: (
		<>
			<path d="M3 6h18" />
			<path d="M8 6V4h8v2" />
			<path d="M19 6l-1 14H6L5 6" />
			<path d="M10 11v5M14 11v5" />
		</>
	),
	lock: (
		<>
			<rect x="4.5" y="10.5" width="15" height="11" rx="3" />
			<path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
			<circle cx="12" cy="16" r="1.35" fill="currentColor" stroke="none" />
		</>
	),
	unlock: (
		<>
			<rect x="4.5" y="10.5" width="15" height="11" rx="3" />
			<path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0" />
			<circle cx="12" cy="16" r="1.35" fill="currentColor" stroke="none" />
		</>
	),
};

export function RowActionIcon({ kind }: { kind: keyof typeof paths }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{paths[kind]}
		</svg>
	);
}
