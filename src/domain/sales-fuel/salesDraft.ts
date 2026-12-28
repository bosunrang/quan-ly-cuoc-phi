import type { VehicleType } from "../fuel/fuel.repository";
import {
	type CrmDay,
	type Day,
	type Distances,
	dayKey,
	preview,
	type SalesRegion,
	type Settings,
	type VisitChange,
} from "./sales";

export interface Draft {
	days: Day[];
	vehicle: VehicleType;
	region: SalesRegion;
	overrides: Map<string, string>;
}

export function summarizeDraft(
	{ days, vehicle, region, overrides }: Draft,
	settings: Settings | null,
	cache: Distances,
	editing: boolean,
) {
	const saved = new Set(settings?.existing.map(dayKey));
	const unsaved = days.filter((d) => editing || !saved.has(dayKey(d)));
	const savedDays = editing ? [] : days.filter((d) => saved.has(dayKey(d)));
	const singleSaved = savedDays.length === 1 ? savedDays[0] : null;
	const skipped = unsaved.filter((day) => day.visits.length < 2);
	const pending = unsaved.filter((day) => day.visits.length >= 2);
	const previews = settings
		? pending.map((d) =>
				preview({ ...d, vehicle, region }, settings, cache, overrides),
			)
		: [];
	const complete = previews.flatMap((p) => (p.result ? [p.result] : []));
	const incomplete = previews.filter((p) => !p.result);
	const canSave = complete.length > 0 && (!editing || incomplete.length === 0);
	const missingPrice = previews.find((p) => p.fuelPrice === null);

	const totalKm = complete.reduce((sum, row) => sum + row.distanceKm, 0);
	const total = complete.reduce((sum, row) => sum + row.totalFee, 0);

	return {
		savedDays,
		singleSaved,
		skipped,
		pending,
		previews,
		complete,
		incomplete,
		canSave,
		missingPrice,
		totalKm,
		total,
		hasDays: days.length > 0,
	};
}

export function changeVisit(
	day: Day,
	index: number,
	change: VisitChange,
	source?: CrmDay,
): Day {
	const visits = [...day.visits];
	const visit = visits[index];
	if ("skipped" in change && change.skipped) {
		if (visits.filter((v) => !v.skipped).length <= 2) return day;
		// Nếu vừa xóa trắng ô nhập thì giữ lại địa chỉ ban đầu để có thể khôi phục.
		if (!visit.address.trim()) {
			visits[index] = source?.visits[index] ?? visit;
		}
	}
	visits[index] = { ...visits[index], ...change };
	return { ...day, visits };
}
