import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportRepository } from "../src/domain/reports/report.repository";
import { api } from "../src/shared/api/client";

vi.mock("../src/shared/api/client", () => ({
	api: vi.fn(async () => ({})),
}));

const mockedApi = vi.mocked(api);

describe("bộ lọc xuất báo cáo", () => {
	beforeEach(() => mockedApi.mockClear());

	it("giữ đúng kỳ và mã CRM khi xem, in và xuất xăng kinh doanh", async () => {
		const filters = {
			from: "2026-11-01",
			to: "2026-11-30",
			type: "sales-fuel",
			code: "KD+1",
		} as const;
		await reportRepository.salesFuel(filters.from, filters.to, filters.code, 2);
		await reportRepository.export(filters);
		await reportRepository.print(filters);
		const urls = mockedApi.mock.calls.map(
			([, path]) => new URL(path, "http://localhost"),
		);
		expect(urls[0]?.searchParams.get("page")).toBe("2");
		for (const url of urls) {
			expect(url.searchParams.get("code")).toBe(filters.code);
			expect(url.searchParams.get("from")).toBe(filters.from);
			expect(url.searchParams.get("to")).toBe(filters.to);
		}
		for (const url of urls.slice(1))
			expect(url.searchParams.get("type")).toBe(filters.type);
	});

	it("Excel và PDF gửi cùng ngày và nhân viên lên máy chủ", async () => {
		const filters = {
			from: "2026-10-01",
			to: "2026-10-03",
			employeeId: "12",
			type: "daily" as const,
		};
		await reportRepository.export(filters);
		await reportRepository.print(filters);

		const [excelCall, printCall] = mockedApi.mock.calls;
		expect(excelCall?.[1]).toMatch(/^\/api\/reports\/export\?/);
		expect(printCall?.[1]).toMatch(/^\/api\/reports\/print\?/);
		expect(excelCall?.[1].split("?")[1]).toBe(printCall?.[1].split("?")[1]);
		expect(new URLSearchParams(excelCall?.[1].split("?")[1])).toEqual(
			new URLSearchParams({
				from: filters.from,
				to: filters.to,
				type: filters.type,
				employeeId: filters.employeeId,
			}),
		);
	});
});
