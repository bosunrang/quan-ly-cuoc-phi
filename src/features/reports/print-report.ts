import type { PrintableReport } from "../../domain/reports/report.model";

function escapeHtml(value: string | number): string {
	return String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

// Dòng có viền đầu tiên là tiêu đề cột. STT gộp cho biết số chặng cùng ngày.
function salesTableRows(
	sheet: PrintableReport["sheets"][number],
	rows: string[],
) {
	let index = sheet.rows.findIndex((row) => row.cells[0]?.border) + 1;
	const groups = [`<thead>${rows.slice(0, index).join("")}</thead>`];
	while (index < rows.length) {
		const first = sheet.rows[index]?.cells[0];
		if (!first?.border) break;
		const end = index + Math.max(1, first.rowSpan);
		groups.push(`<tbody>${rows.slice(index, end).join("")}</tbody>`);
		index = end;
	}
	groups.push(`<tbody class="totals">${rows.slice(index).join("")}</tbody>`);
	return groups.join("");
}

export function printableReportHtml(report: PrintableReport): string {
	const sales = report.type === "sales-fuel";
	const title = sales ? "Bảng kê xăng kinh doanh" : "Bảng kê cước gửi hàng";
	const sheets = report.sheets
		.map((sheet) => {
			// Chỉ nới trên bản in: giữ nguyên độ rộng cột của workbook Excel.
			const printWidths = sheet.columnWidths.map((width, index) =>
				sheet.columnWidths.length >= 18
					? index === 0
						? Math.max(width, 9)
						: index === 12
							? Math.max(width, 8.5)
							: width
					: width,
			);
			const totalWidth = printWidths.reduce((sum, width) => sum + width, 0);
			const columns = printWidths
				.map(
					(width) =>
						`<col width="${((width / totalWidth) * 100).toFixed(4)}%">`,
				)
				.join("");
			const rows = sheet.rows.map((row) => {
				const cells = row.cells
					.map((cell) => {
						const classes = [
							cell.border ? "bordered" : "",
							cell.bold ? "bold" : "",
							cell.italic ? "italic" : "",
							["left", "center", "right"].includes(cell.align)
								? `align-${cell.align}`
								: "align-left",
							cell.color.toUpperCase() === "FF0000"
								? "color-red"
								: cell.color.toUpperCase() === "00682F"
									? "color-green"
									: "",
							cell.address.startsWith("M") && cell.value.includes("☑")
								? "bill"
								: "",
						]
							.filter(Boolean)
							.join(" ");
						return `<td data-cell="${escapeHtml(cell.address)}" rowspan="${cell.rowSpan}" colspan="${cell.colSpan}" class="${classes}">${escapeHtml(cell.value)}</td>`;
					})
					.join("");
				return `<tr data-row="${row.number}">${cells}</tr>`;
			});
			const density = sales
				? "sales-fuel"
				: sheet.columnWidths.length >= 18
					? "daily"
					: "compact";
			const content = sales
				? salesTableRows(sheet, rows)
				: `<tbody>${rows.join("")}</tbody>`;
			return `<section class="sheet ${density}"><table><colgroup>${columns}</colgroup>${content}</table></section>`;
		})
		.join("");
	return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/report-print.css?v=${sales ? 4 : 2}"></head><body>${sheets}</body></html>`;
}
