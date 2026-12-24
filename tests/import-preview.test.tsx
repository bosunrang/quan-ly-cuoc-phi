import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CustomerImportDialog } from "../src/features/customers/components/CustomerImportDialog";
import { previewRows } from "../src/shared/lib/importPreview";
import {
	ImportPreviewLimit,
	ImportRowReason,
	ImportSummary,
} from "../src/shared/ui/ImportSummary";

describe("Xem trước file nhập", () => {
	it.each([
		["ready", "success"],
		["duplicate", "warning"],
		["skipped", "neutral"],
		["update", "info"],
	] as const)("dùng màu trạng thái %s cho lý do", (status, tone) => {
		const html = renderToStaticMarkup(
			<ImportRowReason status={status}>Giải thích</ImportRowReason>,
		);
		expect(html).toContain(`data-tone="${tone}"`);
	});

	it("đếm cả khách hàng cập nhật trong số dòng sẵn sàng", () => {
		const html = renderToStaticMarkup(
			<CustomerImportDialog
				fileName="kh.xlsx"
				preview={{
					totalRows: 3,
					readyCount: 1,
					updateCount: 2,
					duplicateCount: 0,
					skippedCount: 0,
					rows: [],
				}}
				onConfirm={async () => {}}
				onClose={() => {}}
			/>,
		);
		const root = document.createElement("div");
		root.innerHTML = html;
		expect(
			root.querySelector(".import-summary .is-ready strong")?.textContent,
		).toBe("3");
		expect(root.querySelector("button[type=submit]")?.textContent).toContain(
			"3 khách hàng",
		);
		expect(root.querySelector(".import-summary button")).toBeNull();
	});
	it("ẩn giới hạn khi đã hiện đủ dòng, giữ tổng xử lý khi lọc", () => {
		expect(
			renderToStaticMarkup(
				<ImportPreviewLimit visible={5} total={5} ready={3} />,
			),
		).toBe("");
		const result = renderToStaticMarkup(
			<ImportPreviewLimit visible={100} total={120} ready={241} filtered />,
		);
		expect(result).toContain("100/120 dòng trong nhóm này");
		expect(result).toContain("241 dòng sẵn sàng");
	});
	it("giữ nguyên thứ tự khi lọc và giới hạn kết quả", () => {
		const rows = [
			{ status: "skipped" },
			{ status: "update" },
			{ status: "duplicate" },
			{ status: "ready" },
		] as const;
		expect(previewRows(rows, "ready", 2)).toEqual([rows[1], rows[3]]);
		expect(previewRows(rows, "all", 2)).toEqual(rows.slice(0, 2));
		expect(previewRows(rows, "duplicate", 100)).toEqual([rows[2]]);
		expect(previewRows(rows, "skipped", 100)).toEqual([rows[0]]);
	});
	it("dừng đọc khi đủ số dòng xem trước", () => {
		const rows = [{ status: "ready" as const }, getRemaining()];
		function getRemaining() {
			return {
				get status(): "ready" {
					throw Error("Đã đọc quá giới hạn");
				},
			};
		}
		expect(previewRows(rows, "ready", 1)).toHaveLength(1);
	});
	it("chỉ bật nút lọc trên màn hình có hỗ trợ lọc", () => {
		const container = document.createElement("div"),
			root = createRoot(container),
			onFilter = vi.fn();
		try {
			act(() =>
				root.render(
					<ImportSummary
						counts={{ all: 10, ready: 8, duplicate: 2, skipped: 0 }}
						filter="ready"
						onFilter={onFilter}
					/>,
				),
			);
			expect(
				container.querySelector("button[aria-pressed=true]")?.textContent,
			).toContain("Sẵn sàng");
			act(() =>
				container.querySelector<HTMLButtonElement>(".is-duplicate")?.click(),
			);
			expect(onFilter).toHaveBeenCalledWith("duplicate");
		} finally {
			act(() => root.unmount());
		}
	});
});
