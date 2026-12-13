export type ImportRowStatus = "ready" | "update" | "duplicate" | "skipped";
export type ImportFilter = "all" | Exclude<ImportRowStatus, "update">;
export type ImportCounts = Record<ImportFilter, number>;

// Dừng ngay khi đủ số dòng để hiển thị. Dòng cập nhật cũng sẽ được ghi khi xác nhận.
export function previewRows<T extends { status: ImportRowStatus }>(
	rows: readonly T[],
	filter: ImportFilter,
	limit: number,
): T[] {
	if (filter === "all") return rows.slice(0, limit);
	const result: T[] = [];
	for (const row of rows) {
		if (result.length >= limit) break;
		if (
			row.status === filter ||
			(filter === "ready" && row.status === "update")
		)
			result.push(row);
	}
	return result;
}
