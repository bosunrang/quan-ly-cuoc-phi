import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { reportRepository } from "../src/domain/reports/report.repository";
import { ReportsPage } from "../src/features/reports/ReportsPage";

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

it("xóa lỗi lọc cũ khi báo cáo chênh lệch tải lại thành công", async () => {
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
		expect(
			container.querySelector<HTMLButtonElement>(".reports-intro-action")
				?.disabled,
		).toBe(true);
		await selectEmployee("");
		expect(load).toHaveBeenCalledTimes(3);
		expect(container.textContent).not.toContain("Lỗi lọc báo cáo");
		expect(container.textContent).toContain("0–0 / 0 phiếu");
		expect(
			container.querySelector<HTMLButtonElement>(".reports-intro-action")
				?.disabled,
		).toBe(false);
	} finally {
		act(() => root.unmount());
		load.mockRestore();
	}
});

it("tạm ẩn số liệu cũ và khóa xuất Excel cho đến khi trả đúng bộ lọc", async () => {
	let finish!: (result: typeof report) => void;
	const pending = new Promise<typeof report>((resolve) => {
		finish = resolve;
	});
	const load = vi
		.spyOn(reportRepository, "carrierVariance")
		.mockResolvedValueOnce({
			...report,
			summary: { ...report.summary, difference: 50000 },
		})
		.mockReturnValueOnce(pending)
		.mockResolvedValueOnce({
			...report,
			summary: { ...report.summary, difference: 30000 },
		});
	const download = vi
		.spyOn(reportRepository, "exportCarrierVariance")
		.mockRejectedValue(new Error("Lỗi tải tệp"));
	const container = document.createElement("div");
	const root = createRoot(container);
	try {
		await act(async () => root.render(<ReportsPage section="carrier" />));
		const filter = container.querySelector("select");
		const button = container.querySelector<HTMLButtonElement>(
			".reports-intro-action",
		);
		if (!filter || !button)
			throw new Error("Thiếu bộ lọc hoặc nút xuất báo cáo");
		const choose = (value: string) =>
			act(async () => {
				filter.value = value;
				filter.dispatchEvent(new Event("change", { bubbles: true }));
			});
		expect(container.textContent).toContain("50.000 đ");
		await choose("1");
		expect(button.disabled).toBe(true);
		expect(container.textContent).not.toContain("50.000 đ");
		button.click();
		expect(download).not.toHaveBeenCalled();
		await choose("");
		expect(button.disabled).toBe(false);
		await act(async () => finish(report));
		expect(container.textContent).toContain("30.000 đ");
		await act(async () => button.click());
		expect(download).toHaveBeenCalledWith("", "", "");
	} finally {
		act(() => root.unmount());
		load.mockRestore();
		download.mockRestore();
	}
});
