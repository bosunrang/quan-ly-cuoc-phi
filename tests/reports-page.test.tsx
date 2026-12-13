import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { reportRepository } from "../src/domain/reports/report.repository";
import { ReportsPage } from "../src/features/reports/ReportsPage";

it("xóa lỗi lọc cũ khi báo cáo chênh lệch tải lại thành công", async () => {
	const report = {
		employees: [{ id: 1, fullName: "Nhân viên A" }],
		items: [],
		summary: {
			entries: 0,
			difference: 0,
			overEntries: 0,
			overAmount: 0,
			underEntries: 0,
			underAmount: 0,
		},
		page: 1,
		pageCount: 1,
		pageSize: 50,
	};
	const load = vi
		.spyOn(reportRepository, "carrierVariance")
		.mockResolvedValueOnce(report)
		.mockRejectedValueOnce(new Error("Lỗi lọc báo cáo"))
		.mockResolvedValue(report);
	const container = document.createElement("div");
	const root = createRoot(container);
	try {
		await act(async () => root.render(<ReportsPage section="carrier" />));
		const filter = container.querySelector("select");
		if (!filter) throw new Error("Thiếu bộ lọc nhân viên");
		const selectEmployee = (value: string) =>
			act(async () => {
				filter.value = value;
				filter.dispatchEvent(new Event("change", { bubbles: true }));
			});
		await selectEmployee("1");
		expect(container.textContent).toContain("Lỗi lọc báo cáo");
		await selectEmployee("");
		expect(load).toHaveBeenCalledTimes(3);
		expect(container.textContent).not.toContain("Lỗi lọc báo cáo");
		expect(container.textContent).toContain("0–0 / 0 phiếu");
	} finally {
		act(() => root.unmount());
		load.mockRestore();
	}
});
