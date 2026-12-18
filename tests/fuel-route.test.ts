import { describe, expect, it } from "vitest";
import {
	reusableDistance,
	withRecalculatedLeg,
} from "../src/domain/fuel/fuel.distance";
import {
	fuelCost,
	fuelLegCosts,
	newLeg,
	routeSummary,
} from "../src/domain/fuel/fuel.draft";
import {
	formatLegFee,
	fuelRouteStops,
	pointLabel,
} from "../src/features/fuel/fuelRoute";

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

describe("Tính tiền và dùng lại quãng đường", () => {
	it("phân biệt chặng chưa tính với chặng có tiền xăng bằng 0", () => {
		expect(formatLegFee("", 0)).toBe("—");
		expect(formatLegFee("  ", 0)).toBe("—");
		expect(formatLegFee("abc", 0)).toBe("—");
		expect(formatLegFee(undefined, 0)).toBe("—");
		expect(formatLegFee(5, undefined)).toBe("—");
		expect(formatLegFee("5", 0)).toBe("0");
		expect(formatLegFee(0, 0)).toBe("0");
		expect(formatLegFee("2,5", 1250)).toBe("1.250");
		expect(formatLegFee(2.5, 1250)).toBe("1.250");
	});

	it("làm tròn một lần trên tổng km và tách riêng chi phí khác", () => {
		const { routeLegs, totalKm, extraCostTotal } = routeSummary(
			[
				{ ...newLeg(), destination: "Trạm", km: "38", toCustomerId: 8 },
				{
					...newLeg(),
					destination: "Kho",
					km: "38",
					extraCosts: [{ id: "1", name: "Gửi xe", amount: 5000 }],
				},
			],
			"Kho",
		);
		expect(routeLegs).toEqual([
			{ from: "Kho", to: "Trạm", km: 38, toCustomerId: 8 },
			{ from: "Trạm", to: "Kho", km: 38 },
		]);
		expect(extraCostTotal).toBe(5000);
		const total = fuelCost(totalKm, 1, 40, 24910);
		expect(total).toBe(47329);
		expect(fuelLegCosts(routeLegs, 1, 40, 24910, total)).toEqual([
			23665, 23664,
		]);
		expect(fuelLegCosts(routeLegs, 7.5, 100, 0, 0)).toEqual([0, 0]);
	});

	it("không cộng dồn sai số trên 50 chặng lẻ và giữ tổng lịch sử", () => {
		const legs = Array.from({ length: 50 }, () => ({ km: 0.2 }));
		const km = legs.reduce((sum, leg) => sum + leg.km, 0);
		const total = fuelCost(km, 7.5, 100, 24910);
		for (const saved of [total, total - 1, total + 1]) {
			const fees = fuelLegCosts(legs, 7.5, 100, 24910, saved);
			expect(fees.reduce((sum, value) => sum + value, 0)).toBe(saved);
			expect(
				fees.every((fee) => fee === 373 || fee === 374 || fee === 375),
			).toBe(true);
		}
	});

	it("đổi điểm A chỉ bỏ km của chặng đầu và tra lại cả chiều ngược", () => {
		const legs = [
			{ ...newLeg(), destination: "B", km: "15" },
			{ ...newLeg(), destination: "C", km: "6,5" },
		];
		const changed = withRecalculatedLeg([], legs, 0, "D");
		expect(changed[0].km).toBe("");
		expect(changed[1]).toBe(legs[1]);
		expect(routeSummary(changed, "D").incompleteRouteLeg?.from).toBe("D");
		const distances = [{ id: 1, from: "B", to: "D", km: 9 }];
		const restored = withRecalculatedLeg(distances, legs, 0, "D");
		expect(routeSummary(restored, "D").totalKm).toBe(15.5);
		expect(legs[0].km).toBe("15");
	});

	it("ưu tiên quãng đường vừa nhập cho lượt về trước dữ liệu đã lưu", () => {
		const distances = [{ id: 1, from: "B", to: "A", km: 10 }];
		const legs = [{ ...newLeg(), destination: "B", km: "12" }];
		expect(reusableDistance(distances, legs, "A", "B", "A")?.km).toBe("12");
	});

	it("ưu tiên đúng địa chỉ điểm B dù có tuyến rút gọn được lưu gần đây hơn", () => {
		const address = "Từ Mỗ, Cầu Giấy, Hà Nội";
		const destination = `Bến giao hàng, ${address}`;
		const distances = [
			{ id: 2, from: "Kho", to: address, km: 8 },
			{ id: 1, from: "Kho", to: destination, km: 15 },
		];
		expect(
			reusableDistance(distances, [], "Kho", "Kho", destination, true)?.km,
		).toBe("15");
		expect(
			reusableDistance(
				distances.slice(0, 1),
				[],
				"Kho",
				"Kho",
				destination,
				true,
			)?.km,
		).toBe("8");
	});
});
