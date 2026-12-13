import { describe, expect, it } from "vitest";
import { formatPercent, localIsoDate } from "../src/shared/lib/format";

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
