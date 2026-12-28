import { describe, expect, it } from "vitest";
import { parseCrmRows } from "../src/domain/crm/workbook";
import {
	initDays,
	preview,
	route,
	type Settings,
	savedInputs,
	savedStops,
} from "../src/domain/sales-fuel/sales";
import {
	distanceIssues,
	distanceTasks,
} from "../src/domain/sales-fuel/salesDistances";

const header = [
	"Người thực hiện",
	"Thời gian check in",
	"Địa chỉ check in",
	"Địa chỉ check out",
	"Quãng đường di chuyển (km)",
];
const settings: Settings = {
	defaults: [],
	employees: [],
	configured: true,
	existing: [],
	prices: [
		{
			id: 1,
			effectiveDate: "2026-12-17",
			fuelType: "Xăng E10",
			region: "region1",
			price: 20000,
			source: "test",
		},
	],
	profiles: {
		motorcycle: { consumptionLiters: 1, consumptionBaseKm: 40 },
		truck: { consumptionLiters: 7.5, consumptionBaseKm: 100 },
	},
};
const rows = [
	["Báo cáo"],
	header,
	["Lê An (NV1)", "17/12/2026 10:00", "B", "C", 850],
	["Mai An (NV2)", "17/12/2026 07:00:00", "D", "E", 400],
	["Lê An (NV1)", new Date("2026-12-17T08:00:00Z"), "A", "B", 400],
	["Lê An (NV1)", "18/12/2026 08:00", "C"],
	["Tổng cộng", null, null, null, 1650],
];
function sampleDays() {
	const [second, other, first, next] = parseCrmRows(rows);
	return [
		{ ...first, visits: [first, second] },
		{ ...other, visits: [other] },
		{ ...next, visits: [next] },
	];
}
describe("xăng kinh doanh", () => {
	it("không dùng mốc giá 0, làm tròn tổng km sau khi cộng các chặng", () => {
		const [day] = initDays(sampleDays(), settings);
		day.visits.push({ time: "12:00:00", address: "C" });
		const cache = new Map(
			route(day).map((leg, i) => [leg.key, i === 0 ? 0.1 : 0.35]),
		);
		expect(preview(day, settings, cache).result).toMatchObject({
			distanceKm: 0.5,
			totalFee: 250,
		});
		expect(
			preview(
				day,
				{ ...settings, prices: [{ ...settings.prices[0], price: 0 }] },
				cache,
			).result,
		).toBeNull();
	});
	it("chỉ áp dụng đúng vùng E10 có hiệu lực tại ngày đi", () => {
		const [day] = initDays(sampleDays(), settings);
		const cache = new Map([[route(day)[0].key, 10]]);
		const trip = { ...day, region: "region2" as const };
		const priced: Settings = {
			...settings,
			prices: [
				{
					...settings.prices[0],
					region: "region2",
					effectiveDate: "2026-12-18",
					price: 23000,
				},
				{
					...settings.prices[0],
					region: "region2",
					fuelType: "Xăng E5 RON 92",
					price: 15000,
				},
				...settings.prices,
			],
		};
		expect(preview(trip, priced, cache)).toMatchObject({
			ready: false,
			result: null,
			fuelPrice: null,
		});
		expect(
			preview({ ...trip, date: "2026-12-18" }, priced, cache).result,
		).toMatchObject({ region: "region2", fuelPrice: 23000, totalFee: 5750 });
		expect(preview(day, priced, cache).result).toMatchObject({
			region: "region1",
			fuelPrice: 20000,
			totalFee: 5000,
		});
	});
	it("đọc đúng giờ Excel, không nối các ngày hoặc nhân viên khác nhau", () => {
		const days = initDays(sampleDays(), settings);
		expect(days).toHaveLength(3);
		expect(days[0].visits[0].time).toBe("08:00:00");
		expect(days.map((d) => route(d).map((l) => [l.from, l.to]))).toEqual([
			[["A", "B"]],
			[],
			[],
		]);
		expect(days[0]).not.toHaveProperty("home");
		expect(preview(days[1], settings, new Map())).toMatchObject({
			ready: false,
			result: null,
		});
	});
	it("bảy điểm tạo sáu chặng, kết thúc ở lần check-in cuối cùng", () => {
		const [day] = initDays(sampleDays(), settings);
		day.visits = Array.from({ length: 7 }, (_, i) => ({
			address: String(i + 1),
			time: String(10 + i) + ":00:00",
		}));
		const legs = route(day);
		expect(legs).toHaveLength(6);
		expect(legs[0]).toMatchObject({ from: "1", to: "2" });
		expect(legs[5]).toMatchObject({ from: "6", to: "7" });
		const result = preview(
			day,
			settings,
			new Map(legs.map((l) => [l.key, 1])),
		).result;
		if (!result) throw new Error("Thiếu kết quả");
		const saved = { ...result, id: 1, createdAt: "" };
		expect(savedStops(saved).map((v) => v.km)).toEqual([
			undefined,
			1,
			1,
			1,
			1,
			1,
			1,
		]);
		expect(
			savedStops({ ...saved, distances: [3, ...saved.distances, 5] }).map(
				(v) => v.km,
			),
		).toEqual([undefined, 3, 1, 1, 1, 1, 1, 1, 5]);
	});
	it("mỗi chiều có km riêng, không lấy km CRM, đổi xe hoặc địa chỉ phải tra lại", () => {
		const day = initDays(sampleDays(), settings)[0];
		day.visits.push({ time: "12:00:00", address: "A" });
		const [out, back] = route(day);
		const cache = new Map([[out.key, 4]]);
		expect(preview(day, settings, cache).result).toBeNull();
		const pending = preview(day, settings, cache);
		const issues = distanceIssues([pending], new Map([[back.key, "lỗi"]]));
		expect([...issues]).toEqual([[pending.legs[1].id, "lỗi"]]);
		expect(cache.has(back.key)).toBe(false);
		expect(pending.result).toBeNull();
		cache.set(back.key, 5.2);
		expect(preview(day, settings, cache).result).toMatchObject({
			distanceKm: 9.2,
			totalFee: 4600,
		});
		expect(
			preview({ ...day, vehicle: "truck" }, settings, cache).result,
		).toBeNull();
		expect(
			preview(
				{
					...day,
					visits: day.visits.map((v, i) =>
						i === 0 ? { ...v, address: "Điểm mới" } : v,
					),
				},
				settings,
				cache,
			).result,
		).toBeNull();
		expect(preview({ ...day, date: "2026-12-16" }, settings, cache).ready).toBe(
			false,
		);
	});
	it("địa chỉ trùng liên tiếp bằng 0, không bỏ lượt quay lại", () => {
		const day = initDays(sampleDays(), settings)[0];
		day.visits.push(day.visits[1], day.visits[0]);
		expect(route(day).map((l) => l.kind)).toEqual(["route", "same", "route"]);
		expect(preview(day, settings, new Map()).legs[1].value).toBe(0);
	});
	it.each([
		"Không tìm thấy vị trí",
		"Không tìm thấy vị tríKhông tìm thấy vị trí",
		" KHÔNG TÌM THẤY VỊ TRÍ.  ",
		"Chưa xác định vị trí",
		"Không xác định được vị trí",
		"KHONG XAC DINH VI TRI",
		"Chưa xác định được vị tríKhông tìm thấy vị trí",
		"—",
	])("không gán 0 km hoặc dùng km lưu đệm cho hai ô %s", (address) => {
		const [day] = initDays(sampleDays(), settings);
		day.visits = day.visits.map((v) => ({ ...v, address }));
		const [leg] = route(day);
		const cache = new Map([[leg.key, 0]]);
		const item = preview(day, settings, cache);
		expect(item.legs[0].kind).toBe("unresolved");
		expect(item.legs[0].value).toBeUndefined();
		expect(item.result).toBeNull();
		expect(distanceTasks([item]).size).toBe(0);
		const input = new Map([[item.legs[0].id, "4,5"]]);
		expect(preview(day, settings, cache, input).result).toMatchObject({
			distances: [4.5],
			totalFee: 2250,
		});
		input.set(item.legs[0].id, "0");
		const manual = preview(day, settings, cache, input).result;
		if (!manual) throw new Error("Chưa nhận km nhập tay");
		const row = { ...manual, id: 1, createdAt: "" };
		expect(row.manualZeroLegs).toEqual([0]);
		expect(savedInputs(row)).toEqual(input);
		expect(savedInputs({ ...row, manualZeroLegs: undefined }).size).toBe(0);
	});
	it("chỉ tra chặng đủ địa chỉ và giữ nguyên chiều sau khi bỏ qua hai điểm liên tiếp", () => {
		const [day] = initDays(sampleDays(), settings);
		day.visits = [
			"A",
			"B",
			"Không tìm thấy vị trí",
			"Không tìm thấy vị trí",
			"C",
			"D",
		].map((address, i) => ({ address, time: i + 10 + ":00:00" }));
		const pairs = () =>
			Array.from(
				distanceTasks([preview(day, settings, new Map())]).values(),
				({ leg }) => leg.from + leg.to,
			);
		expect(pairs()).toEqual(["AB", "CD"]);
		day.visits[2].skipped = true;
		day.visits[3].skipped = true;
		expect(pairs()).toEqual(["AB", "BC", "CD"]);
	});
	it("ưu tiên xe mặc định đúng mã CRM kể cả khi tên trùng nhau", () => {
		const [day] = sampleDays();
		const days = initDays([day, { ...day, code: "NV3" }], {
			...settings,
			employees: [{ name: day.name, code: "NV3", vehicle: "truck" }],
		});
		expect(days.map((d) => d.vehicle)).toEqual(["motorcycle", "truck"]);
		expect(
			initDays([day], {
				...settings,
				employees: [{ code: day.code, vehicle: "truck" }],
				defaults: [{ code: day.code, name: day.name, vehicle: "motorcycle" }],
			})[0].vehicle,
		).toBe("motorcycle");
	});
	it("giữ cả lượt thiếu địa chỉ check-in để tra check-out hoặc sửa tay", () => {
		const rows = parseCrmRows([
			header,
			["A (1)", "17/12/2026 08:00", "", "Kho A"],
			["A (1)", "17/12/2026 09:00", "", ""],
		]);
		expect(rows).toMatchObject([
			{ time: "08:00:00", address: "", checkoutAddress: "Kho A" },
			{ time: "09:00:00", address: "", checkoutAddress: "" },
		]);
	});
	it("vẫn báo đúng dòng nếu thiếu giờ check-in", () => {
		expect(() => parseCrmRows([header, ["A (1)", "", "", "Kho A"]])).toThrow(
			/dòng 2/,
		);
	});
});
