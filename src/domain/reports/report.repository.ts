import { api } from "../../shared/api/client";
import type {
	CarrierVarianceReport,
	PrintableReport,
	ReportData,
	ReportExport,
	SalesFuelReport,
} from "./report.model";

export type EmployeeReportFilters =
	| {
			from: string;
			to: string;
			employeeId?: string;
			type: "daily";
	  }
	| { from: string; to: string; type: "sales-fuel"; code: string };

function employeeReportQuery(filters: EmployeeReportFilters): URLSearchParams {
	const query = new URLSearchParams({
		from: filters.from,
		to: filters.to,
		type: filters.type,
	});
	if (filters.type === "sales-fuel") query.set("code", filters.code);
	else if (filters.employeeId) query.set("employeeId", filters.employeeId);
	return query;
}

function carrierVarianceQuery(from: string, to: string, employeeId: string) {
	const query = new URLSearchParams({ employeeId });
	if (from || to) {
		query.set("from", from);
		query.set("to", to);
	} else {
		// Không chọn ngày: xem toàn bộ lịch sử.
		query.set("all", "1");
	}
	return query;
}

export const reportRepository = {
	salesFuel(
		from: string,
		to: string,
		code: string,
		page: number,
	): Promise<SalesFuelReport> {
		const query = new URLSearchParams({ from, to, code, page: String(page) });
		return api("GET", `/api/reports/sales-fuel?${query}`);
	},
	list: (): Promise<ReportData> => api("GET", "/api/reports"),
	carrierVariance: (
		from: string,
		to: string,
		employeeId = "",
		page = 1,
	): Promise<CarrierVarianceReport> => {
		const query = carrierVarianceQuery(from, to, employeeId);
		query.set("page", String(page));
		return api("GET", `/api/reports/carrier-variance?${query}`);
	},
	exportCarrierVariance: (
		from: string,
		to: string,
		employeeId = "",
	): Promise<ReportExport> => {
		const query = carrierVarianceQuery(from, to, employeeId);
		return api(
			"GET",
			`/api/reports/carrier-variance/export?${query}`,
			undefined,
			{ timeoutMs: 120_000 },
		);
	},
	export(filters: EmployeeReportFilters): Promise<ReportExport> {
		const query = employeeReportQuery(filters);
		return api("GET", `/api/reports/export?${query}`, undefined, {
			timeoutMs: 120_000,
		});
	},
	print(filters: EmployeeReportFilters): Promise<PrintableReport> {
		const query = employeeReportQuery(filters);
		return api("GET", `/api/reports/print?${query}`, undefined, {
			timeoutMs: 120_000,
		});
	},
};
