import { api } from "../../shared/api/client";
import type { CrmRow } from "./workbook";
export interface CrmFilters {
	search: string;
	code: string;
	from: string;
	to: string;
	page: number;
}
export interface CrmList {
	items: (CrmRow & { id: number })[];
	members: { name: string; code: string }[];
	count: number;
	page: number;
	pageSize: number;
	lastImport: { fileName: string; importedAt: string } | null;
}
export type CrmPreview = {
	fileName: string;
	rows: (CrmRow & { rowNumber: number; status: "ready" | "duplicate" })[];
};
export const crmRepository = {
	list: ({ page, ...filters }: CrmFilters) =>
		api<CrmList>(
			"GET",
			"/api/crm?" + new URLSearchParams({ ...filters, page: String(page) }),
		),
	async preview(
		fileName: string,
		rows: (CrmRow & { rowNumber: number })[],
		signal?: AbortSignal,
	): Promise<CrmPreview> {
		const { statuses } = await api<{ statuses: ("ready" | "duplicate")[] }>(
			"POST",
			"/api/crm/preview",
			{ rows },
			{ signal },
		);
		return {
			fileName,
			rows: rows.map((row, i) => ({ ...row, status: statuses[i] })),
		};
	},
	import: (preview: CrmPreview) =>
		api<{ added: number; duplicates: number }>(
			"POST",
			"/api/crm/import",
			preview,
		),
};
