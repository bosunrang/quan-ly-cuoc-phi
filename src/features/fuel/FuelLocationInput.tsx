import {
	type CSSProperties,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import {
	locationRouteText,
	locationType,
} from "../../domain/fuel/fuel.distance";
import type { FuelData } from "../../domain/fuel/fuel.repository";
import {
	exactFuelLocations,
	searchFuelLocations,
} from "../../domain/fuel/location.search";

export function LocationInput({
	value,
	ariaLabel,
	placeholder,
	locations,
	selectOnOpen = false,
	onChange,
}: {
	value: string;
	ariaLabel: string;
	placeholder: string;
	locations: FuelData["locations"];
	selectOnOpen?: boolean;
	onChange: (
		value: string,
		allowLegacyRouteMatch?: boolean,
		location?: FuelData["locations"][number],
	) => void;
}) {
	const [open, setOpen] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const menuId = useId();
	const [position, setPosition] = useState<CSSProperties>({});
	const matches = useMemo(() => {
		if (!open) return [];
		return searchFuelLocations(locations, value);
	}, [locations, open, value]);
	// Đặt danh sách ngoài khung tính xăng để không bị cắt ở chặng cuối.
	useLayoutEffect(() => {
		const input = inputRef.current;
		const menu = menuRef.current;
		if (!open || !input || !menu) return;
		const viewport = window.visualViewport;
		const placeMenu = () => {
			const rect = input.getBoundingClientRect();
			const top = viewport?.offsetTop ?? 0;
			const bottom = top + (viewport?.height ?? window.innerHeight);
			const gap = Number.parseFloat(getComputedStyle(menu).marginTop) || 0;
			const below = bottom - rect.bottom;
			const above = rect.top - top;
			const upwards = below < menu.offsetHeight + 2 * gap && above > below;
			const room = Math.max(0, (upwards ? above : below) - 2 * gap);
			setPosition({
				visibility:
					rect.bottom <= top || rect.top >= bottom ? "hidden" : "visible",
				left: rect.left,
				width: rect.width,
				top: upwards ? "auto" : rect.bottom,
				bottom: upwards ? window.innerHeight - rect.top : "auto",
				maxHeight: `min(var(--location-menu-height), ${room}px)`,
			});
		};
		placeMenu();
		const observer = window.ResizeObserver && new ResizeObserver(placeMenu);
		observer?.observe(input);
		observer?.observe(menu);
		const onScroll = (event: Event) => {
			if (event.target !== menu) placeMenu();
		};
		window.addEventListener("scroll", onScroll, true);
		window.addEventListener("resize", placeMenu);
		viewport?.addEventListener("resize", placeMenu);
		viewport?.addEventListener("scroll", placeMenu);
		return () => {
			observer?.disconnect();
			window.removeEventListener("scroll", onScroll, true);
			window.removeEventListener("resize", placeMenu);
			viewport?.removeEventListener("resize", placeMenu);
			viewport?.removeEventListener("scroll", placeMenu);
		};
	}, [open]);
	const type = (value: string) => {
		const exact = exactFuelLocations(locations, value);
		onChange(
			exact.length === 1 ? locationRouteText(exact[0]) : value,
			exact.length === 1,
			exact.length === 1 ? exact[0] : undefined,
		);
	};
	return (
		<div className="fuel-location-picker">
			<input
				ref={inputRef}
				value={value}
				title={value}
				aria-label={ariaLabel}
				aria-controls={open ? menuId : undefined}
				placeholder={placeholder}
				autoComplete="off"
				onFocus={() => {
					if (!selectOnOpen || !value) setOpen(true);
				}}
				onClick={(event) => {
					if (selectOnOpen && !open) event.currentTarget.select();
					setOpen(true);
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") setOpen(false);
				}}
				onBlur={() => setOpen(false)}
				onChange={(event) => {
					setOpen(true);
					type(event.target.value);
				}}
			/>
			{open &&
				createPortal(
					<div
						ref={menuRef}
						id={menuId}
						style={position}
						className="fuel-location-menu"
						role="listbox"
						aria-label={ariaLabel}
					>
						{matches.length ? (
							matches.map((item) => (
								<button
									type="button"
									role="option"
									key={`${item.type}-${item.id}`}
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => {
										onChange(locationRouteText(item), true, item);
										setOpen(false);
									}}
								>
									<strong>{item.name}</strong>
									<span>
										{locationType[item.type]} ·{" "}
										{item.deliveryPoint || item.address || "Chưa có địa chỉ"}
									</span>
								</button>
							))
						) : (
							<p>Không tìm thấy địa điểm phù hợp.</p>
						)}
					</div>,
					document.body,
				)}
		</div>
	);
}
