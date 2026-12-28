import { api } from "../../shared/api/client";
import type {
	AddressSuggestion,
	Result,
	Saved,
	Segment,
	Settings,
} from "./sales";

export interface HistoryPage {
	items: Saved[];
	members: Pick<Saved, "code" | "name">[];
	count: number;
	page: number;
	pageSize: number;
}

interface Estimate {
	km: number;
	proof?: string;
}

function requestLeg({
	from,
	to,
	fromRef,
	toRef,
	vehicle,
	date,
	fromIndex,
	toIndex,
}: Segment) {
	return { from, to, fromRef, toRef, vehicle, date, fromIndex, toIndex };
}

export const salesRepository = {
	settings: (from: string, to: string, code: string) =>
		api<Settings>(
			"GET",
			"/api/sales-fuel?" +
				new URLSearchParams({ from, to, code, backgroundPrices: "1" }),
		),
	update: (row: Saved, result: Result) =>
		api<{ saved: number }>("PATCH", "/api/sales-fuel/" + row.id, {
			...result,
			createdAt: row.createdAt,
		}),
	suggest: (text: string) =>
		api<AddressSuggestion[]>("POST", "/api/sales-fuel/suggestions", { text }),
	known: (legs: Segment[], signal: AbortSignal) =>
		api<(Estimate | null)[]>(
			"POST",
			"/api/sales-fuel/known-distances",
			{ legs: legs.map(requestLeg) },
			{ signal },
		),
	estimate: (leg: Segment, forceRefresh = false) =>
		api<Estimate>(
			"POST",
			"/api/sales-fuel/distance",
			{ ...requestLeg(leg), forceRefresh },
			{ timeoutMs: 50_000 },
		),
	save: (rows: Result[]) =>
		api<{ saved: number }>("POST", "/api/sales-fuel", { rows }),
	savedOn: (code: string, date: string) =>
		api<Saved>(
			"GET",
			"/api/sales-fuel/history?" + new URLSearchParams({ code, date }),
		),
	history: (page: number, code: string, range: { from: string; to: string }) =>
		api<HistoryPage>(
			"GET",
			"/api/sales-fuel/history?" +
				new URLSearchParams({ page: String(page), code, ...range }),
		),
	remove: (row: Saved) =>
		api(
			"DELETE",
			`/api/sales-fuel/${row.id}?createdAt=${encodeURIComponent(row.createdAt)}`,
		),
};
