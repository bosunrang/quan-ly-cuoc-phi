import { describe, expect, it } from "vitest";
import {
	formatPercent,
	localIsoDate,
	monthStartIso,
} from "../src/shared/lib/format";

describe("localIsoDate", () => {
	it("giữ ngày theo múi giờ cục bộ thay vì đổi sang UTC", () => {
		expect(localIsoDate(new Date(2026, 1, 3, 0, 30))).toBe("2026-02-03");
	});
});

describe("formatPercent", () => {
	it("dùng dấu phẩy thập phân và luôn một chữ số lẻ", () => {
		expect(formatPercent(0)).toBe("0,0%");
		expect(formatPercent(12.345)).toBe("12,3%");
		expect(formatPercent(100)).toBe("100,0%");
		expect(formatPercent(Number.NaN)).toBe("0,0%");
	});
});

describe("monthStartIso", () => {
	it("lấy ngày 1 của tháng theo múi giờ cục bộ", () => {
		expect(monthStartIso(new Date(2026, 11, 13, 23, 59))).toBe("2026-12-01");
		expect(monthStartIso(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
	});
});
