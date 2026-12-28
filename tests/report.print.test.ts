import { describe, expect, it } from "vitest";
import type { PrintableReport } from "../src/domain/reports/report.model";
import { printableReportHtml } from "../src/features/reports/print-report";

it("bản in xăng lặp phần đầu bảng và giữ các chặng trong ngày cùng nhau", () => {
	const rows = Array.from({ length: 17 }, (_, i) => ({
		number: i + 1,
		cells: [
			{
				address: (i === 12 ? "C" : "A") + (i + 1),
				value: "",
				rowSpan: i === 11 ? 2 : 1,
				colSpan: 1,
				align: "center" as const,
				bold: false,
				italic: false,
				color: "",
				border: i >= 10 && i < 14,
			},
		],
	}));
	const html = printableReportHtml({
		type: "sales-fuel",
		sheets: [{ name: "KD01", columnWidths: [8, 15, 30], rows }],
	});
	const page = new DOMParser().parseFromString(html, "text/html");
	expect(page.querySelectorAll("thead tr")).toHaveLength(11);
	expect(
		Array.from(page.querySelectorAll("tbody"), (b) => b.rows.length),
	).toEqual([2, 1, 3]);
	expect(page.querySelector(".totals tr")?.getAttribute("data-row")).toBe("15");
});

describe("bản in bảng kê cước", () => {
	it("giữ cột và vùng gộp từ worksheet Excel", () => {
		const cell = (address: string, value: string, rowSpan = 1) => ({
			address,
			value,
			rowSpan,
			colSpan: 1,
			align: "center",
			bold: false,
			italic: false,
			color: "",
			border: true,
		});
		const columns = "ABCDEFGHIJKLMNOPQRS".split("");
		const excelWidths = columns.map((_, index) =>
			index === 0 ? 5.42578125 : index === 12 ? 4.42578125 : 10,
		);
		const report: PrintableReport = {
			type: "daily",
			sheets: [
				{
					name: "Bảng kê cước",
					columnWidths: excelWidths,
					rows: [
						{
							number: 11,
							cells: columns.map((column) =>
								cell(
									`${column}11`,
									column === "A" ? "STT" : column === "M" ? "Bill" : column,
								),
							),
						},
						{
							number: 12,
							cells: columns.map((column) =>
								cell(
									`${column}12`,
									column === "E"
										? "Nhà xe A"
										: column === "M"
											? "☑"
											: column === "N"
												? "Xe máy"
												: column === "O"
													? "6,8"
													: "",
									["E", "M"].includes(column) ? 2 : 1,
								),
							),
						},
						{
							number: 13,
							cells: columns
								.filter((column) => !["E", "M"].includes(column))
								.map((column) =>
									cell(`${column}13`, column === "O" ? "3,0" : ""),
								),
						},
					],
				},
			],
		};
		const page = new DOMParser().parseFromString(
			printableReportHtml(report),
			"text/html",
		);
		const table = page.querySelector("table");
		expect(table?.querySelectorAll("col")).toHaveLength(19);
		expect(
			page.querySelector('link[href="/report-print.css?v=2"]'),
		).not.toBeNull();
		expect(page.querySelectorAll("style, [style]")).toHaveLength(0);
		const printWidths = Array.from(table?.querySelectorAll("col") ?? []).map(
			(column) => Number.parseFloat(column.getAttribute("width") ?? "0"),
		);
		const excelTotalWidth = excelWidths.reduce((sum, width) => sum + width, 0);
		expect(printWidths[0]).toBeGreaterThan(
			(excelWidths[0] / excelTotalWidth) * 100,
		);
		expect(printWidths[12]).toBeGreaterThan(
			(excelWidths[12] / excelTotalWidth) * 100,
		);
		expect(table?.querySelector('[data-cell="A11"]')?.className).toContain(
			"align-center",
		);
		expect(
			table?.querySelector('[data-cell="E12"]')?.getAttribute("rowspan"),
		).toBe("2");
		expect(
			table?.querySelector('[data-cell="M12"]')?.getAttribute("rowspan"),
		).toBe("2");
		expect(table?.querySelector('[data-cell="N12"]')?.textContent).toBe(
			"Xe máy",
		);
		expect(table?.querySelector('[data-cell="O12"]')?.textContent).toBe("6,8");
		expect(table?.querySelector('[data-cell="O13"]')?.textContent).toBe("3,0");
		expect(table?.querySelectorAll('tr[data-row="13"] td')).toHaveLength(17);
	});
});
