import { describe, expect, it } from "vitest";
import { fuelRouteStops, pointLabel } from "../src/features/fuel/fuelRoute";

describe("Ký hiệu và lộ trình tính xăng", () => {
	it("giữ thứ tự sau điểm Z đến hết chặng thứ 50", () => {
		expect([0, 1, 25, 26, 27, 50].map(pointLabel)).toEqual([
			"A",
			"B",
			"Z",
			"AA",
			"AB",
			"AY",
		]);
	});
	it("gộp điểm nối và giữ nguyên lượt quay lại", () => {
		expect(
			fuelRouteStops([
				{ from: "Kho", to: "Trạm", km: 5 },
				{ from: "Trạm ", to: "Kho", km: 6 },
			]),
		).toEqual([
			{ address: "Kho", nextLeg: 0 },
			{ address: "Trạm", nextLeg: 1 },
			{ address: "Kho", nextLeg: null },
		]);
	});
	it("không nối hai điểm khác nhau trong lịch sử cũ", () => {
		expect(
			fuelRouteStops([
				{ from: "A", to: "B", km: 2 },
				{ from: "C", to: "D", km: 3 },
			]),
		).toEqual([
			{ address: "A", nextLeg: 0 },
			{ address: "B", nextLeg: null },
			{ address: "C", nextLeg: 1 },
			{ address: "D", nextLeg: null },
		]);
	});
});
