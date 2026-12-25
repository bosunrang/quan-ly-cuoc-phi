import { normalizeText } from "../../shared/lib/text";
export interface CrmRow {
	code: string;
	name: string;
	date: string;
	time: string;
	address: string;
	activity: string;
	checkoutAt: string;
	checkoutAddress: string;
}
function checkIn(value: unknown) {
	// read-excel-file biểu diễn đồng hồ Excel bằng UTC, không đổi sang giờ máy.
	if (value instanceof Date && Number.isFinite(value.getTime()))
		return {
			date: value.toISOString().slice(0, 10),
			time: value.toISOString().slice(11, 19),
		};
	const m = String(value)
		.trim()
		.match(
			/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/,
		);
	if (!m || Number(m[4]) > 23) return null;
	const date = [m[3], m[2].padStart(2, "0"), m[1].padStart(2, "0")].join("-");
	const test = new Date(`${date}T00:00:00Z`);
	if (
		!Number.isFinite(test.getTime()) ||
		test.toISOString().slice(0, 10) !== date
	)
		return null;
	return { date, time: [m[4].padStart(2, "0"), m[5], m[6] ?? "00"].join(":") };
}

export function parseCrmRows(rows: unknown[][]) {
	const header = rows.findIndex((row) =>
		row.some((cell) => normalizeText(cell) === "nguoi thuc hien"),
	);
	const labels = (rows[header] ?? []).map(normalizeText);
	const [person, when, where] = [
		"nguoi thuc hien",
		"thoi gian check in",
		"dia chi check in",
	].map((label) => labels.indexOf(label));
	if (Math.min(person, when, where) < 0)
		throw new Error(
			"File CRM cần có các cột Người thực hiện, Thời gian check in và Địa chỉ check in.",
		);
	const visits: (CrmRow & { rowNumber: number })[] = [];
	const activity = labels.indexOf("ten hoat dong"),
		checkout = labels.indexOf("thoi gian check out"),
		location = labels.indexOf("dia chi check out");
	const names = new Map<string, string>();
	rows.slice(header + 1).forEach((row, i) => {
		const label = String(row[person] ?? "").trim();
		if (
			row.every((cell) => cell == null || cell === "") ||
			(!row[when] && !row[where] && /^tong( |$)/.test(normalizeText(label)))
		)
			return;
		const match = /^(.+?)\s*\(([^()]+)\)$/.exec(label);
		const name = match?.[1].trim();
		const code = match?.[2].trim().toUpperCase();
		const stamp = checkIn(row[when]);
		const address = String(row[where] ?? "").trim();
		const number = header + i + 2;
		// Giữ cả lượt thiếu địa chỉ để tính xăng có thể dùng check-out hoặc sửa tay.
		if (!code || !name || !stamp || address.length > 500)
			throw new Error(
				`Kiểm tra dòng ${number} trong Excel. Cần tên kèm (mã nhân viên), giờ check-in hợp lệ và địa chỉ tối đa 500 ký tự.`,
			);
		if (names.has(code) && names.get(code) !== name)
			throw new Error(`Dòng ${number} có mã nhân viên trùng với người khác.`);
		names.set(code, name);

		const out = checkIn(row[checkout]);
		visits.push({
			...stamp,
			code,
			name,
			address,
			rowNumber: number,
			activity: String(row[activity] ?? "").trim(),
			checkoutAt: out ? out.date + " " + out.time : "",
			checkoutAddress: String(row[location] ?? "").trim(),
		});
	});
	if (!visits.length) throw new Error("Không có lượt check-in trong file.");
	return visits;
}
