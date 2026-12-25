import { api } from "../../shared/api/client";
import { pageCache } from "../../shared/lib/pageCache";
export interface FuelPrice {
	id: number;
	effectiveDate: string;
	fuelType: string;
	region: "region1" | "region2";
	price: number;
	source: string;
}
export interface FuelRates {
	prices: FuelPrice[];
	priceSyncFailed?: boolean;
	priceSyncPending?: boolean;
}
export interface FuelData extends FuelRates {
	catalogVersion?: string;
	employees: Array<{ id: number; name: string }>;
	currentEmployee: { id: number; name: string } | null;
	locations: Array<{
		id: number;
		name: string;
		address: string;
		deliveryPoint: string;
		type: "customer" | "carrier" | "employee";
	}>;
	distances: Array<{ id: number; from: string; to: string; km: number }>;
	records: Array<{
		id: number;
		updatedAt: string;
		entryDate: string;
		periodFrom: string;
		periodTo: string;
		employeeId: number | null;
		employeeName: string | null;
		distanceKm: number;
		consumptionLiters: number;
		consumptionBaseKm: number;
		vehicleType: "motorcycle" | "truck" | "";
		fuelType: string;
		region: string;
		fuelPrice: number;
		totalFee: number;
		extraCosts: Array<{ name: string; amount: number; legIndex?: number }>;
		status: "active" | "voided";
		voidReason: string;
		finalizedAt: string | null;
		legs: Array<{
			from: string;
			to: string;
			km: number;
			toCustomerId?: number;
			toCarrierId?: number;
		}>;
		canEdit: boolean;
		canDelete: boolean;
	}>;
	recordsTotal: number;
	fuelTypes: string[];
	consumptionProfiles: Record<
		"motorcycle" | "truck",
		{ consumptionLiters: number; consumptionBaseKm: number }
	>;
	isAdmin: boolean;
}
/** Một trang lịch sử kỳ tính xăng. */
export type FuelHistory = Pick<FuelData, "records" | "recordsTotal">;

export interface FuelHistoryParams {
	limit?: number;
	offset?: number;
	employeeId?: string;
	from?: string;
	to?: string;
}

function historySearch(params?: FuelHistoryParams): string {
	const search = new URLSearchParams();
	if (params?.limit) search.set("limit", String(params.limit));
	if (params?.offset) search.set("offset", String(params.offset));
	if (params?.employeeId) search.set("employeeId", params.employeeId);
	if (params?.from) search.set("from", params.from);
	if (params?.to) search.set("to", params.to);
	return search.size ? `?${search}` : "";
}

type FuelVersion = Pick<FuelData["records"][number], "id" | "updatedAt">;
type SavedFuelRecord = FuelVersion & { totalFee: number };

export const fuelRepository = {
	syncedPrices(page: "fuel" | "sales-fuel", signal: AbortSignal) {
		return api<FuelRates>("GET", `/api/${page}/price-sync`, undefined, {
			signal,
		});
	},
	/** Danh mục (địa điểm, giá, quãng đường…) kèm trang lịch sử đầu tiên. */
	async list(params?: FuelHistoryParams): Promise<FuelData> {
		type Catalog = Pick<FuelData, "catalogVersion" | "locations" | "distances">;
		const cache = pageCache();
		const known = cache.get("fuel-catalog") as Catalog | undefined;
		const query = new URLSearchParams(historySearch(params));
		query.set("backgroundPrices", "1");
		if (known?.catalogVersion)
			query.set("catalogVersion", known.catalogVersion);
		const data = await api<FuelData>("GET", `/api/fuel?${query}`);
		if (
			known &&
			data.catalogVersion &&
			data.catalogVersion === known.catalogVersion
		)
			return { ...data, ...known };
		if (data.catalogVersion) {
			const { catalogVersion, locations, distances } = data;
			cache.set("fuel-catalog", { catalogVersion, locations, distances });
		}
		return data;
	},
	/** Chỉ trang lịch sử: dùng khi chuyển trang hoặc lọc nhân viên. */
	history: (params?: FuelHistoryParams): Promise<FuelHistory> =>
		api("GET", `/api/fuel/records${historySearch(params)}`),
	online: (): Promise<{
		priceDate: string;
		source: string;
		items: Array<{ name: string; region1: number; region2: number }>;
	}> => api("GET", "/api/fuel/online"),
	estimateRoute: (
		from: string,
		to: string,
		forceRefresh = false,
	): Promise<{ km: number; source: string; estimated: boolean }> =>
		api(
			"POST",
			"/api/fuel/route-estimate",
			{ from, to, forceRefresh },
			{ timeoutMs: 30_000 },
		),
	savePrice: (input: Omit<FuelPrice, "id">): Promise<FuelPrice> =>
		api("POST", "/api/fuel/prices", input),
	saveConsumption: (input: {
		vehicleType: "motorcycle" | "truck";
		consumptionLiters: number;
		consumptionBaseKm: number;
	}): Promise<FuelData["consumptionProfiles"]> =>
		api("PATCH", "/api/fuel/consumption", input),
	saveRecord: (input: Record<string, unknown>): Promise<SavedFuelRecord> =>
		api("POST", "/api/fuel/records", input),
	updateRecord: (
		record: FuelVersion,
		input: Record<string, unknown>,
	): Promise<SavedFuelRecord> =>
		api("PATCH", `/api/fuel/records/${record.id}`, {
			...input,
			updatedAt: record.updatedAt,
		}),
	deleteRecord: (record: FuelVersion): Promise<{ ok: true }> => {
		const query = new URLSearchParams({ updatedAt: record.updatedAt });
		return api("DELETE", `/api/fuel/records/${record.id}?${query}`);
	},
};

export type VehicleType = Exclude<
	FuelData["records"][number]["vehicleType"],
	""
>;
