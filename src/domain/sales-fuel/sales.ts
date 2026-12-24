import { segmentKind } from "../../../shared/sales-address.mjs";
import { normalizeText } from "../../shared/lib/text";
import { fuelCost, storedFuelPrice } from "../fuel/fuel.draft";
import type { FuelData, FuelPrice, VehicleType } from "../fuel/fuel.repository";

export type SalesRegion = FuelPrice["region"];
export const regionLabels = { region1: "Vùng 1", region2: "Vùng 2" } as const;
export interface Visit {
	time: string;
	address: string;
	refId?: string;
	skipped?: boolean;
}
export type VisitChange =
	| Pick<Visit, "address" | "refId">
	| { skipped: boolean };
export interface AddressSuggestion {
	address: string;
	refId: string;
}
export interface CrmDay {
	code: string;
	name: string;
	date: string;
	visits: Visit[];
}
export interface Day extends CrmDay {
	vehicle: VehicleType;
	region?: SalesRegion | null;
}
export interface Settings {
	ownCode?: string;
	from?: string;
	to?: string;
	members?: { name: string; code: string }[];
	days?: CrmDay[];
	employees: {
		name?: string;
		code?: string;
		vehicle?: VehicleType;
	}[];
	defaults: Pick<Day, "code" | "name" | "vehicle">[];
	existing: Pick<Day, "code" | "date">[];
	profiles: FuelData["consumptionProfiles"];
	prices: FuelData["prices"];
	configured: boolean;
	priceSyncFailed?: boolean;
}
export interface Result extends Day {
	proofs?: (string | null)[];
	distances: number[];
	manualZeroLegs?: number[];
	distanceKm: number;
	consumptionLiters: number;
	consumptionBaseKm: number;
	fuelPrice: number;
	totalFee: number;
}
export interface Saved extends Result {
	id: number;
	createdAt: string;
}
export const dayKey = (day: Pick<Day, "code" | "date">) =>
	`${day.date}:${day.code}`;

export function initDays(days: CrmDay[], settings: Settings): Day[] {
	return days.map((day) => {
		const latest = settings.defaults.find(
			(item) =>
				item.code === day.code &&
				normalizeText(item.name) === normalizeText(day.name),
		);
		const linked = settings.employees.find((item) => item.code === day.code);
		return {
			...day,
			vehicle: latest?.vehicle ?? linked?.vehicle ?? "motorcycle",
		};
	});
}

export type Distances = Map<string, number | string>;
export function route(day: Day) {
	const points = day.visits.flatMap((v, index) => (v.skipped ? [] : [index]));
	return points.slice(1).map((toIndex, i) => {
		const fromIndex = points[i];
		const from = day.visits[fromIndex].address.trim();
		const to = day.visits[toIndex].address.trim();
		const fromRef = day.visits[fromIndex].refId;
		const toRef = day.visits[toIndex].refId;
		return {
			date: day.date,
			fromIndex,
			toIndex,
			from,
			to,
			fromRef,
			toRef,
			vehicle: day.vehicle,
			key: JSON.stringify([day.vehicle, from, to, fromRef, toRef]),
			kind: segmentKind(from, to, fromRef, toRef),
		};
	});
}
export type Segment = ReturnType<typeof route>[number];
// Km nhập tay gắn với hai lượt check-in gốc, kể cả khi thứ tự chặng thay đổi.
export const legId = (day: Day, leg: Segment) =>
	JSON.stringify([dayKey(day), leg.fromIndex, leg.toIndex, leg.key]);

export function savedInputs(row: Saved) {
	const offset = isLegacyRoute(row) ? 1 : 0;
	const confirmed = new Set(row.manualZeroLegs);
	const inputs = new Map<string, string>();
	for (const [index, leg] of route(row).entries()) {
		const km = row.distances[index + offset];
		// Bản cũ có thể đã tự gán 0 cho hai thông báo lỗi CRM giống nhau.
		if (leg.kind === "unresolved" && km === 0 && !confirmed.has(index))
			continue;
		inputs.set(legId(row, leg), String(km));
	}
	return inputs;
}

function distanceValue(
	leg: Segment,
	input: string | undefined,
	cache: Distances,
) {
	if (leg.kind === "same") return 0;
	if (input !== undefined)
		return input ? Number(input.replace(",", ".")) : undefined;
	return leg.kind === "route" ? cache.get(leg.key) : undefined;
}

export function preview(
	day: Day,
	settings: Settings,
	cache: Distances,
	overrides?: Map<string, string>,
) {
	const region = day.region ?? "region1";
	const fuelPrice = storedFuelPrice(settings.prices, day.date, region);
	const legs = route(day).map((leg) => {
		const id = legId(day, leg);
		const input = overrides?.get(id);
		const value = distanceValue(leg, input, cache);
		return { ...leg, id, input, value };
	});
	const distances = legs.flatMap(({ value }) =>
		typeof value === "number" && Number.isFinite(value) ? [value] : [],
	);
	const complete = distances.length === legs.length;
	const manualZeroLegs = legs.flatMap((leg, index) =>
		leg.kind === "unresolved" && leg.value === 0 ? [index] : [],
	);
	// Cùng quy tắc với máy chủ, tránh làm tròn sai khi cộng các chặng lẻ.
	const hundredths = distances.reduce(
		(sum, km) => sum + Math.round(km * 100),
		0,
	);
	const distanceKm = Math.round(hundredths / 10) / 10;
	const profile = settings.profiles[day.vehicle];
	const missingAddress = legs.some((leg) => leg.kind === "empty");
	const ready = !missingAddress && legs.length > 0 && fuelPrice !== null;
	const result: Result | null =
		ready && complete && fuelPrice !== null
			? {
					code: day.code,
					name: day.name,
					date: day.date,
					vehicle: day.vehicle,
					visits: day.visits,
					region,
					...profile,
					distances,
					...(manualZeroLegs.length ? { manualZeroLegs } : {}),
					distanceKm,
					fuelPrice,
					totalFee: fuelCost(
						distanceKm,
						profile.consumptionLiters,
						profile.consumptionBaseKm,
						fuelPrice,
					),
				}
			: null;
	let status = "Chờ tính";
	if (!legs.length) status = "Cần ít nhất hai điểm check-in";
	else if (missingAddress) status = "Thiếu địa chỉ check-in";
	else if (fuelPrice === null) status = "Thiếu giá E10";
	else if (
		legs.some((leg) => leg.kind === "unresolved" && leg.value === undefined)
	)
		status = settings.ownCode
			? "Cần sửa hoặc bỏ qua điểm thiếu vị trí"
			: "Cần sửa địa chỉ, nhập km hoặc bỏ qua điểm";
	else if (legs.some((leg) => typeof leg.value === "string"))
		status = "Lỗi VietMap";
	else if (complete) status = "Đã tính";
	return { day, legs, ready, result, status, fuelPrice };
}

// Bản sao lưu đời trước có thêm hai chặng ngoài các lượt check-in.
// Giữ nguyên số km lịch sử, chỉ dùng chặng giữa các lượt khi sửa.
export function isLegacyRoute(day: Saved) {
	return day.distances.length === day.visits.length + 1;
}
export function savedStops(day: Saved) {
	const points: (Visit & { pointIndex?: number })[] = isLegacyRoute(day)
		? [
				{ time: "", address: "Điểm đầu (bản cũ)" },
				...day.visits,
				{ time: "", address: "Điểm cuối (bản cũ)" },
			]
		: day.visits.flatMap((visit, pointIndex) =>
				visit.skipped ? [] : [{ ...visit, pointIndex }],
			);
	return points.map((visit, i) => ({
		...visit,
		km: i === 0 ? undefined : day.distances[i - 1],
	}));
}
