import type { FuelData } from "../../domain/fuel/fuel.repository";
import { formatMoney } from "../../shared/lib/format";

export function hasDistance(km: string | number | undefined) {
	if (km === undefined || (typeof km === "string" && !km.trim())) return false;
	const distance = typeof km === "string" ? Number(km.replace(",", ".")) : km;
	return Number.isFinite(distance) && distance >= 0;
}

export function formatLegFee(km: string | number | undefined, fee?: number) {
	return fee !== undefined && Number.isFinite(fee) && hasDistance(km)
		? formatMoney(fee)
		: "—";
}

export type VehicleType = Exclude<
	FuelData["records"][number]["vehicleType"],
	""
>;
export const vehicleLabels: Record<VehicleType, string> = {
	motorcycle: "Xe máy",
	truck: "Ô tô",
};

// Giữ nguyên địa chỉ đã lưu, chỉ gộp điểm cuối và điểm đầu trùng nhau ở hai chặng liền kề.
export function fuelRouteStops(legs: FuelData["records"][number]["legs"]) {
	const stops: { address: string; nextLeg: number | null }[] = [];
	for (const [index, leg] of legs.entries()) {
		const previous = stops.at(-1);
		if (previous && previous.address.trim() === leg.from.trim()) {
			previous.nextLeg = index;
		} else {
			stops.push({ address: leg.from, nextLeg: index });
		}
		stops.push({ address: leg.to, nextLeg: null });
	}
	return stops;
}

export function pointLabel(index: number): string {
	const letter = String.fromCharCode(65 + (index % 26));
	return index < 26 ? letter : pointLabel(Math.floor(index / 26) - 1) + letter;
}
