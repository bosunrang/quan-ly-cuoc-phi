import { formatMoney } from "../../shared/lib/format";
import type { FuelData, FuelPrice } from "./fuel.repository";

type ExtraCost = { id: string; name: string; amount: number };
export type Leg = {
	id: string;
	destination: string;
	toCustomerId?: number;
	toCarrierId?: number;
	km: string;
	source?: string;
	extraCosts: ExtraCost[];
};
const newLegId = () =>
	typeof globalThis.crypto?.randomUUID === "function"
		? globalThis.crypto.randomUUID()
		: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
export const newLeg = (): Leg => ({
	id: newLegId(),
	destination: "",
	km: "",
	extraCosts: [],
});
export const newExtraCost = (): ExtraCost => ({
	id: newLegId(),
	name: "",
	amount: 0,
});
export const DEFAULT_FUEL_TYPE = "Xăng E10";
export const E5_FUEL_TYPE = "Xăng E5 RON 92";
export const DEFAULT_REGION = "region1" as const;
export const MAX_ROUTE_LEGS = 50;
export const decimal = (value: string) => Number(value.replace(",", ".")) || 0;
export type FuelRecord = FuelData["records"][number];

export function legsForRecord(record: FuelRecord): Leg[] {
	const recordLegs = record.legs ?? [];
	return recordLegs.length
		? recordLegs.map((leg, legIndex) => ({
				id: newLegId(),
				destination: leg.to,
				toCustomerId: leg.toCustomerId,
				toCarrierId: leg.toCarrierId,
				km: String(leg.km),
				extraCosts: record.extraCosts
					.filter((item) => (item.legIndex ?? 0) === legIndex)
					.map((item) => ({ ...item, id: newLegId() })),
			}))
		: [newLeg()];
}

export function fuelCost(
	km: number,
	consumption: number,
	baseKm: number,
	price: number,
) {
	return Math.round((km * consumption * price) / (baseKm || 1));
}

// Tiền mỗi chặng là phần tăng của tổng đã làm tròn. Chặng cuối khớp
// với số tiền xăng đã chốt, kể cả khi xem lại bản ghi cũ.
export function fuelLegCosts(
	legs: readonly { km: number }[],
	consumption: number,
	baseKm: number,
	price: number,
	fuelTotal: number,
) {
	const totalKm = legs.reduce((sum, leg) => sum + leg.km, 0);
	// Nếu bản cũ chốt theo cách tính khác, phân bổ theo tỷ lệ km của từng chặng.
	const useSavedTotal =
		totalKm > 0 && fuelCost(totalKm, consumption, baseKm, price) !== fuelTotal;
	let distance = 0;
	let allocated = 0;
	return legs.map(({ km }, index) => {
		distance += km;
		const cumulative =
			index === legs.length - 1
				? fuelTotal
				: useSavedTotal
					? Math.round((distance / totalKm) * fuelTotal)
					: fuelCost(distance, consumption, baseKm, price);
		const amount = cumulative - allocated;
		allocated = cumulative;
		return amount;
	});
}

export function routeSummary(legs: Leg[], origin: string) {
	const routeLegs = legs.map((leg, index) => ({
		from: index ? legs[index - 1].destination : origin,
		to: leg.destination,
		km: decimal(leg.km),
		...(leg.toCustomerId ? { toCustomerId: leg.toCustomerId } : {}),
		...(leg.toCarrierId ? { toCarrierId: leg.toCarrierId } : {}),
	}));
	const incompleteRouteLeg = routeLegs.find(
		(leg) => !leg.from.trim() || !leg.to.trim() || leg.km <= 0,
	);
	const totalKm = routeLegs.reduce((sum, leg) => sum + leg.km, 0);
	const extraCostTotal = legs.reduce(
		(sum, leg) =>
			sum + leg.extraCosts.reduce((legSum, item) => legSum + item.amount, 0),
		0,
	);
	return { routeLegs, incompleteRouteLeg, totalKm, extraCostTotal };
}

export function storedFuelPrice(prices: FuelPrice[], date: string) {
	const stored = prices.find(
		(item) =>
			item.fuelType === DEFAULT_FUEL_TYPE &&
			item.region === DEFAULT_REGION &&
			item.effectiveDate <= date,
	);
	return stored ? formatMoney(stored.price) : "";
}
