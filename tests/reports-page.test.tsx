import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { reportRepository } from "../src/domain/reports/report.repository";
import { ReportsPage } from "../src/features/reports/ReportsPage";

import { formatVariance, varianceTone } from "../src/shared/lib/variance";

it.each([
	[8000, "danger", "+8.000"],
	[-5000, "success", "-5.000"],
	[0, "neutral", "0"],
] as const)("giữ dấu và màu chênh lệch %i", (diff, tone, label) => {
	expect(varianceTone(diff)).toBe(tone);
	expect(formatVariance(diff)).toBe(label);
});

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

it("bảng chênh lệch đặt quy cách sau khách hàng và giữ đúng các cột tiền", async () => {
	const load = vi.spyOn(reportRepository, "carrierVariance").mockResolvedValue({
		...report,
		items: [
			{
				id: 1,
				entryDate: "2026-08-03",
				employeeName: "Nhân viên A",
				carrier: "Nhà xe A",
				customer: "Khách hàng A",
				spec: "Thùng nhỏ",
				standardFee: 50000,
				actualFee: 60000,
				difference: 10000,
				varianceNote: "Phụ phí",
			},
		],
		summary: { ...report.summary, entries: 1, difference: 10000 },
	});
	const container = document.createElement("div");
	const root = createRoot(container);
	try {
		await act(async () => root.render(<ReportsPage section="carrier" />));
		const cells = (selector: string) =>
			Array.from(
				container.querySelectorAll(selector),
				(cell) => cell.textContent,
			);
		expect(container.querySelectorAll("colgroup col")).toHaveLength(9);
		expect(cells("thead th").slice(3)).toEqual([
			"Khách hàng",
			"Quy cách",
			"Giá thiết lập",
			"Giá nhập",
			"Chênh lệch",
			"Ghi chú",
		]);
		expect(cells("tbody td").slice(3)).toEqual([
			"Khách hàng A",
			"Thùng nhỏ",
			"50.000",
			"60.000",
			"+10.000",
			"Phụ phí",
		]);
	} finally {
		act(() => root.unmount());
		load.mockRestore();
	}
});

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
		const netAmount = () =>
			container.querySelector(".stat-overview article:last-child strong")
				?.textContent;
		expect(netAmount()).toBe("+50.000");
		expect(
			container
				.querySelector(".stat-overview article:last-child")
				?.getAttribute("data-tone"),
		).toBe("danger");
		await choose("1");
		expect(button.disabled).toBe(true);
		expect(netAmount()).toBe("—");
		button.click();
		expect(download).not.toHaveBeenCalled();
		await choose("");
		expect(button.disabled).toBe(false);
		await act(async () => finish(report));
		expect(netAmount()).toBe("+30.000");
		await act(async () => button.click());
		expect(download).toHaveBeenCalledWith("", "", "");
	} finally {
		act(() => root.unmount());
		load.mockRestore();
		download.mockRestore();
	}
});
