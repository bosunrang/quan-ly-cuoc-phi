interface BrandMarkProps {
	logo: string | null;
	alt: string;
}

export function BrandMark({ logo, alt }: BrandMarkProps) {
	return (
		<div className="brand-mark">
			{logo ? (
				<img src={logo === "/icon.png" ? "/icon-192.png" : logo} alt={alt} />
			) : (
				<span>CP</span>
			)}
		</div>
	);
}
