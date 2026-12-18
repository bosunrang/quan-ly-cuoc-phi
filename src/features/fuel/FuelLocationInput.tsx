import { useId, useMemo, useState } from "react";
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
import {
	MobileSearchField,
	useMobileSearch,
} from "../../shared/ui/MobileSearchField";
import { useInputMenuPosition } from "../../shared/ui/useInputMenuPosition";

export function LocationInput({
	value,
	point,
	placeholder,
	locations,
	onChange,
}: {
	value: string;
	point: string;
	placeholder: string;
	locations: FuelData["locations"];
	onChange: (
		value: string,
		allowLegacyRouteMatch?: boolean,
		location?: FuelData["locations"][number],
	) => void;
}) {
	const mobile = useMobileSearch();
	const ariaLabel = `Điểm ${point}`;
	const [open, setOpen] = useState(false);
	const { inputRef, menuRef, position } = useInputMenuPosition(open);
	const menuId = useId();
	const matches = useMemo(() => {
		if (!open) return [];
		return searchFuelLocations(locations, value);
	}, [locations, open, value]);
	const type = (value: string) => {
		const exact = exactFuelLocations(locations, value);
		onChange(
			exact.length === 1 ? locationRouteText(exact[0]) : value,
			exact.length === 1,
			exact.length === 1 ? exact[0] : undefined,
		);
	};
	if (mobile) {
		return (
			<MobileSearchField
				label={point === "A" ? "Điểm đi (A)" : `Điểm đến (${point})`}
				placeholder="Tên hoặc địa chỉ"
				value={value}
				onUseAddress={type}
				onClear={() => onChange("")}
				search={(query) =>
					searchFuelLocations(locations, query).map((item) => ({
						key: `${item.type}-${item.id}`,
						title: item.name,
						description: `${locationType[item.type]} · ${item.deliveryPoint || item.address || "Chưa có địa chỉ"}`,
						select: () => onChange(locationRouteText(item), true, item),
					}))
				}
			/>
		);
	}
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
					if (!value) setOpen(true);
				}}
				onClick={(event) => {
					if (!open) event.currentTarget.select();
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
