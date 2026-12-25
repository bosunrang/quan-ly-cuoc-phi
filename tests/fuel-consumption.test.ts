import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type FuelData,
	fuelRepository,
} from "../src/domain/fuel/fuel.repository";
import { FuelPage } from "../src/features/fuel/FuelPage";
import { useFuelData } from "../src/features/fuel/useFuelData";
import { ApiError } from "../src/shared/api/client";

const data: FuelData = {
	prices: [
		{
			id: 1,
			effectiveDate: "2020-01-01",
			fuelType: "Xăng E10",
			region: "region1",
			price: 20000,
			source: "Petrolimex",
		},
	],
	employees: [{ id: 1, name: "Nhân viên A" }],
	currentEmployee: { id: 1, name: "Nhân viên A" },
	locations: [
		{
			id: 1,
			type: "carrier",
			name: "Nhà xe",
			address: "Bến xe",
			deliveryPoint: "",
		},
		{
			id: 1,
			type: "employee",
			name: "Nhân viên A",
			address: "12 Phố A",
			deliveryPoint: "",
		},
	],
	distances: [],
	records: [],
	recordsTotal: 0,
	fuelTypes: ["Xăng E10"],
	consumptionProfiles: {
		motorcycle: { consumptionLiters: 1, consumptionBaseKm: 40 },
		truck: { consumptionLiters: 7.5, consumptionBaseKm: 100 },
	},
	isAdmin: false,
};
let root: Root;
let container: HTMLDivElement;
const click = async (text: string) => {
	const button = [...container.querySelectorAll("button")].find(
		(item) =>
			item.textContent?.trim() === text ||
			item.getAttribute("aria-label") === text,
	);
	if (!button) throw new Error(`Không thấy nút ${text}`);
	await act(async () => button.click());
};
const fill = async (selector: string, value: string) => {
	const input = container.querySelector<HTMLInputElement>(selector);
	if (!input) throw new Error(`Không thấy ô ${selector}`);
	await act(async () => {
		Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
};
beforeEach(() => {
	const storage = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	vi.spyOn(fuelRepository, "list").mockResolvedValue(data);
	vi.spyOn(fuelRepository, "history").mockResolvedValue({
		records: [],
		recordsTotal: 0,
	});
	vi.spyOn(fuelRepository, "saveConsumption").mockResolvedValue(
		data.consumptionProfiles,
	);
	vi.spyOn(fuelRepository, "saveRecord").mockResolvedValue({
		id: 1,
		updatedAt: "2026-12-13T08:00:00Z",
		totalFee: 10000,
	});
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it.each(["success", "error"])(
	"không để lượt mở cũ ghi đè danh mục mới khi trả về %s",
	async (outcome) => {
		let current!: ReturnType<typeof useFuelData>;
		function Probe() {
			current = useFuelData();
			return null;
		}
		let finish!: () => void;
		vi.mocked(fuelRepository.list).mockReturnValueOnce(
			new Promise((resolve, reject) => {
				finish = () =>
					outcome === "success"
						? resolve({ ...data, prices: [] })
						: reject(new Error("Lỗi yêu cầu cũ"));
			}),
		);
		await act(async () => root.render(createElement(Probe)));
		await act(async () => current.load());
		await act(async () => finish());
		expect(current.data?.prices).toEqual(data.prices);
		expect(current.error).toBeNull();
		expect(current.refreshing).toBe(false);
	},
);

it("ngừng chờ đồng bộ giá cũ khi nhận danh mục mới", async () => {
	let current!: ReturnType<typeof useFuelData>;
	function Probe() {
		current = useFuelData();
		return null;
	}
	let finish!: () => void;
	const sync = vi.spyOn(fuelRepository, "syncedPrices").mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = () => resolve({ prices: [] });
			}),
	);
	vi.mocked(fuelRepository.list).mockResolvedValueOnce({
		...data,
		priceSyncPending: true,
	});
	await act(async () => root.render(createElement(Probe)));
	const [page, signal] = sync.mock.calls[0];
	expect(page).toBe("fuel");
	expect(signal.aborted).toBe(false);
	await act(async () => current.load());
	expect(signal.aborted).toBe(true);
	await act(async () => finish());
	expect(current.data?.prices).toEqual(data.prices);
});

const pointA = () =>
	container.querySelector<HTMLInputElement>('input[aria-label="Điểm A"]');
const firstKm = () =>
	container.querySelector<HTMLInputElement>(
		'.fuel-leg input[inputmode="decimal"]',
	)?.value;
const getSelect = (selector: string) => {
	const select = container.querySelector<HTMLSelectElement>(selector);
	if (!select) throw new Error(`Thiếu ô ${selector}`);
	return select;
};
const selectValue = async (selector: string, value: string) => {
	const select = getSelect(selector);
	await act(async () => {
		select.value = value;
		select.dispatchEvent(new Event("change", { bubbles: true }));
	});
};
const selectEmployee = (id: string) =>
	selectValue(".fuel-period-fields select", id);
const priceSelector = ".fuel-price-field select";
const priceSelect = () => getSelect(priceSelector);
const changeEndDate = async (date: string) => {
	const selector = 'input[aria-label="Đến ngày"]';
	await fill(selector, date);
	await act(async () => {
		container
			.querySelector(selector)
			?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
	});
};
const adminData: FuelData = {
	...data,
	isAdmin: true,
	currentEmployee: null,
	employees: [
		...data.employees,
		{ id: 2, name: "Nhân viên B" },
		{ id: 3, name: "Chưa có địa chỉ" },
	],
	locations: [
		...data.locations,
		{
			id: 2,
			type: "employee",
			name: "Nhân viên B",
			address: "24 Phố B",
			deliveryPoint: "",
		},
	],
};

it("mặc định lấy giá theo ngày, giữ lựa chọn xe công ty khi đổi ngày và phương tiện", async () => {
	localStorage.setItem("fuel-period-to", "2026-10-26");
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...data,
		prices: [
			{ ...data.prices[0], id: 2, effectiveDate: "2026-10-27", price: 18730 },
			...data.prices,
		],
	});
	await act(async () => root.render(createElement(FuelPage)));
	const totals = () =>
		Array.from(
			container.querySelectorAll(".fuel-footer-metric strong"),
			(el) => el.textContent,
		);
	expect(totals()).toEqual(["—", "—"]);
	expect(priceSelect().value).toBe("auto");
	expect(
		Array.from(priceSelect().options, (option) => option.textContent),
	).toEqual(["Tự động: 20.000", "Xe công ty: 0"]);
	await fill('input[aria-label="Điểm B"]', "Kho");
	await fill('.fuel-leg input[inputmode="decimal"]', "40");
	const fee = () =>
		container.querySelector(".fuel-leg-fee strong")?.textContent;
	expect(fee()).toBe("20.000");
	await changeEndDate("27/10/2026");
	expect(fee()).toBe("18.730");
	await click("Ô tô: 7.5L / 100km");
	expect(fee()).toBe("56.190");
	await selectValue(priceSelector, "company");
	await changeEndDate("26/10/2026");
	await click("Xe máy: 1L / 40km");
	expect(fee()).toBe("0");
	expect(totals()).toEqual(["40 km", "0"]);
	await selectValue(priceSelector, "auto");
	expect(fee()).toBe("20.000");
	await fill('.fuel-leg input[inputmode="decimal"]', "");
	expect(totals()).toEqual(["—", "—"]);
});

it("thiếu mốc giá thì chỉ lưu được xe công ty, vẫn tính phí khác và lượt sau trở về tự động", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({ ...data, prices: [] });
	await act(async () => root.render(createElement(FuelPage)));
	await fill('input[aria-label="Điểm B"]', "Kho");
	await fill('.fuel-leg input[inputmode="decimal"]', "10");
	await click("Lưu tính xăng");
	expect(fuelRepository.saveRecord).not.toHaveBeenCalled();
	expect(priceSelect().selectedOptions[0].textContent).toContain("Chưa có giá");
	await selectValue(priceSelector, "company");
	await click("Thêm chi phí khác");
	await fill(".fuel-extra-cost label input", "Gửi xe");
	await fill(".fuel-extra-cost-field input", "5000");
	expect(
		Array.from(
			container.querySelectorAll(".fuel-footer-metric strong"),
			(item) => item.textContent,
		),
	).toEqual(["10 km", "0", "5.000", "5.000"]);
	await click("Lưu tính xăng");
	expect(fuelRepository.saveRecord).toHaveBeenCalledWith(
		expect.objectContaining({
			fuelPrice: 0,
			extraCosts: [{ name: "Gửi xe", amount: 5000, legIndex: 0 }],
		}),
	);
	expect(priceSelect().value).toBe("auto");
});

it("hiển thị tiền từng chặng khớp tổng và không khôi phục lộ trình chưa lưu khi mở lại", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...data,
		prices: [{ ...data.prices[0], price: 24910 }],
	});
	await act(async () => root.render(createElement(FuelPage)));
	await fill('input[aria-label="Điểm A"]', "Kho tạm");
	await fill('input[aria-label="Điểm B"]', "Bến xe");
	await fill('.fuel-leg input[inputmode="decimal"]', "38");
	await click("Thêm điểm giao");
	await fill('input[aria-label="Điểm C"]', "Kho tạm");
	await fill('.fuel-leg:nth-child(2) input[inputmode="decimal"]', "38");
	await click("Thêm chi phí khác");
	await fill(".fuel-extra-cost label input", "Gửi xe");
	await fill(".fuel-extra-cost-field input", "5000");
	expect(
		[...container.querySelectorAll(".fuel-leg-fee strong")].map(
			(item) => item.textContent,
		),
	).toEqual(["23.665", "23.664"]);
	expect(
		[...container.querySelectorAll(".fuel-footer-metric strong")].map(
			(item) => item.textContent,
		),
	).toEqual(["76 km", "47.329", "5.000", "52.329"]);
	await act(async () => root.render(null));
	await act(async () => root.render(createElement(FuelPage)));
	expect(pointA()?.value).toBe("12 Phố A");
	expect(firstKm()).toBe("");
	expect(container.querySelectorAll(".fuel-leg")).toHaveLength(1);
	expect(container.querySelector(".fuel-extra-cost")).toBeNull();
	expect(fuelRepository.saveRecord).not.toHaveBeenCalled();
});

it("đổi nhân viên thì thay điểm A tùy chỉnh bằng địa chỉ hồ sơ và tính lại km", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...adminData,
		distances: [{ id: 1, from: "24 Phố B", to: "Kho", km: 9 }],
	});
	await act(async () => root.render(createElement(FuelPage)));
	expect(pointA()?.readOnly).toBe(true);
	expect(pointA()?.value).toBe("");
	await selectEmployee("1");
	expect(pointA()?.value).toBe("12 Phố A");
	expect(pointA()?.readOnly).toBe(false);
	await fill('input[aria-label="Điểm A"]', "Kho phụ");
	await fill('input[aria-label="Điểm B"]', "Kho");
	await fill('.fuel-leg input[inputmode="decimal"]', "20");
	await selectEmployee("2");
	expect(pointA()?.value).toBe("24 Phố B");
	expect(firstKm()).toBe("9");
	await selectEmployee("3");
	expect(pointA()?.value).toBe("");
	expect(firstKm()).toBe("");
	expect(pointA()?.readOnly).toBe(false);
	await fill('input[aria-label="Điểm A"]', "Trạm giao hàng");
	expect(pointA()?.value).toBe("Trạm giao hàng");
	await selectEmployee("1");
	expect(pointA()?.value).toBe("12 Phố A");
	expect(firstKm()).toBe("");
	await selectEmployee("");
	expect(pointA()?.value).toBe("");
});

it("chọn điểm B khác thì thay km, tiền xăng và điểm đến theo tuyến đã lưu", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...data,
		locations: [
			...data.locations,
			{
				id: 2,
				type: "carrier",
				name: "An Bình",
				address: "",
				deliveryPoint: "Bến mới",
			},
		],
		distances: [
			{ id: 1, from: "12 Phố A", to: "Nhà xe, Bến xe", km: 8 },
			{ id: 2, from: "12 Phố A", to: "Bến mới", km: 15 },
		],
	});
	await act(async () => root.render(createElement(FuelPage)));
	const destination = 'input[aria-label="Điểm B"]';
	await fill(destination, "Nhà xe");
	expect(firstKm()).toBe("8");
	await fill(destination, "An B");
	expect(firstKm()).toBe("");
	const option = document.querySelector<HTMLButtonElement>(
		'[role="listbox"][aria-label="Điểm B"] button',
	);
	if (!option) throw new Error("Thiếu gợi ý điểm B");
	await act(async () => option.click());
	expect(firstKm()).toBe("15");
	expect(container.querySelector(".fuel-leg-fee")?.textContent).toContain(
		"7.500",
	);
	await click("Lưu tính xăng");
	expect(fuelRepository.saveRecord).toHaveBeenCalledWith(
		expect.objectContaining({
			legs: [{ from: "12 Phố A", to: "Bến mới", km: 15, toCarrierId: 2 }],
		}),
	);
});

it("đổi điểm B cập nhật cả hai chặng liền kề, bỏ km khi chưa biết tuyến", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...data,
		distances: [
			{ id: 1, from: "12 Phố A", to: "Kho cũ", km: 8 },
			{ id: 2, from: "Kho mới", to: "12 Phố A", km: 13 },
		],
	});
	await act(async () => root.render(createElement(FuelPage)));
	const destination = 'input[aria-label="Điểm B"]';
	const distances = () =>
		Array.from(
			container.querySelectorAll<HTMLInputElement>(
				'.fuel-leg input[inputmode="decimal"]',
			),
			(input) => input.value,
		);
	await fill(destination, "Kho cũ");
	await click("Thêm điểm giao");
	await fill('input[aria-label="Điểm C"]', "12 Phố A");
	expect(distances()).toEqual(["8", "8"]);
	await fill(destination, "Kho mới");
	expect(distances()).toEqual(["13", "13"]);
	await fill('.fuel-leg input[inputmode="decimal"]', "16");
	await fill(destination, "KHO MỚI");
	expect(firstKm()).toBe("16");
	await fill(destination, "Kho chưa lưu");
	expect(distances()).toEqual(["", ""]);
});

it.each(["Điểm B", "Điểm C"])(
	"bấm mở %s chọn cả địa chỉ, bấm tiếp giữ con trỏ",
	async (label) => {
		await act(async () => root.render(createElement(FuelPage)));
		await click("Thêm điểm giao");
		const selector = `input[aria-label="${label}"]:not([readonly])`;
		const input = container.querySelector<HTMLInputElement>(selector);
		if (!input) throw new Error(`Thiếu ${label}`);
		await act(async () => input.focus());
		await fill(selector, "Địa chỉ giao hàng");
		await act(async () => input.blur());
		await act(async () => input.focus());
		await act(async () => input.click());
		expect([input.selectionStart, input.selectionEnd]).toEqual([
			0,
			input.value.length,
		]);
		input.setSelectionRange(4, 4);
		await act(async () => input.click());
		expect([input.selectionStart, input.selectionEnd]).toEqual([4, 4]);
	},
);

it("bấm mở Điểm A chọn hết địa chỉ, bấm tiếp cho phép đặt con trỏ để sửa", async () => {
	await act(async () => root.render(createElement(FuelPage)));
	const input = pointA();
	if (!input) throw new Error("Thiếu Điểm A");
	await act(async () => input.focus());
	await act(async () => input.click());
	expect(input.value).toBe("12 Phố A");
	expect([input.selectionStart, input.selectionEnd]).toEqual([
		0,
		input.value.length,
	]);
	input.setSelectionRange(3, 3);
	await act(async () => input.click());
	expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
	await fill('input[aria-label="Điểm A"]', "Kho chính");
	await act(async () => input.blur());
	await act(async () => input.focus());
	await act(async () => input.click());
	expect(input.value).toBe("Kho chính");
	expect([input.selectionStart, input.selectionEnd]).toEqual([
		0,
		input.value.length,
	]);
});

it("điểm A nhập tay chỉ áp dụng cho lần tính hiện tại, không đổi địa chỉ nhân viên", async () => {
	await act(async () => root.render(createElement(FuelPage)));
	await fill('input[aria-label="Điểm B"]', "Điểm giao");
	await fill('.fuel-leg input[inputmode="decimal"]', "20");
	await fill('input[aria-label="Điểm A"]', "");
	expect(pointA()?.value).toBe("");
	expect(firstKm()).toBe("");
	await fill('input[aria-label="Điểm A"]', "Kho chính");
	await fill('.fuel-leg input[inputmode="decimal"]', "12");
	await click("Lưu tính xăng");
	expect(fuelRepository.saveRecord).toHaveBeenCalledWith(
		expect.objectContaining({
			employeeId: "1",
			legs: [{ from: "Kho chính", to: "Điểm giao", km: 12 }],
		}),
	);
	expect(pointA()?.value).toBe("12 Phố A");
});

it("bỏ qua km VietMap trả về sau khi đổi nhân viên", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue(adminData);
	let finish = () => {};
	vi.spyOn(fuelRepository, "estimateRoute").mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = () => resolve({ km: 18, source: "VietMap", estimated: true });
			}),
	);
	await act(async () => root.render(createElement(FuelPage)));
	await selectEmployee("1");
	await fill('input[aria-label="Điểm B"]', "Kho");
	await click("Cập nhật km còn thiếu (VietMap)");
	expect(fuelRepository.estimateRoute).toHaveBeenCalledWith(
		"12 Phố A",
		"Kho",
		true,
	);
	await selectEmployee("2");
	await act(async () => finish());
	expect(firstKm()).toBe("");
});

const historyData: FuelData = {
	...adminData,
	recordsTotal: 1,
	records: [
		{
			id: 1,
			entryDate: "2026-10-26",
			periodFrom: "2026-10-26",
			periodTo: "2026-10-26",
			employeeId: 1,
			employeeName: "Nhân viên A",
			distanceKm: 20,
			consumptionLiters: 1,
			consumptionBaseKm: 40,
			vehicleType: "motorcycle",
			fuelType: "Xăng E10",
			region: "region1",
			fuelPrice: 20000,
			totalFee: 10000,
			extraCosts: [],
			status: "active",
			voidReason: "",
			updatedAt: "2026-12-13T09:00:00Z",
			finalizedAt: null,
			legs: [{ from: "Địa chỉ cũ", to: "Kho", km: 20 }],
			canEdit: true,
			canDelete: true,
		},
	],
};

function fuelUser() {
	return {
		id: 1,
		username: "admin",
		fullName: "Admin",
		isAdmin: true,
		mustChangePassword: false,
	};
}

it("quay lại hiện ngay trang đầu, làm mới giá ngầm và giữ lộ trình đang nhập", async () => {
	const user = fuelUser();
	const open = () =>
		act(async () =>
			root.render(
				createElement(StrictMode, null, createElement(FuelPage, { user })),
			),
		);
	vi.mocked(fuelRepository.list).mockResolvedValue(historyData);
	await open();
	expect(fuelRepository.list).toHaveBeenCalledTimes(1);
	expect(fuelRepository.history).not.toHaveBeenCalled();
	await selectValue(".fuel-history-filter select", "2");
	expect(container.querySelector(".fuel-history-main")).toBeNull();
	await act(async () => root.render(null));

	let finish!: (value: FuelData) => void;
	vi.mocked(fuelRepository.list).mockReturnValueOnce(
		new Promise((resolve) => {
			finish = resolve;
		}),
	);
	await open();
	expect(fuelRepository.list).toHaveBeenCalledTimes(2);
	expect(container.textContent).not.toContain("Đang tải");
	expect(container.querySelector(".fuel-history-main")?.textContent).toContain(
		"Nhân viên A",
	);
	expect(priceSelect().textContent).toContain("20.000");
	await selectEmployee("1");
	await fill('input[aria-label="Điểm B"]', "Kho mới");
	await fill('.fuel-leg input[inputmode="decimal"]', "22");
	const save = () =>
		container.querySelector<HTMLButtonElement>(
			".fuel-calculator-footer .primary",
		);
	expect(save()?.disabled).toBe(true);
	await act(async () =>
		finish({ ...adminData, prices: [{ ...data.prices[0], price: 23000 }] }),
	);
	expect(priceSelect().textContent).toContain("23.000");
	expect(container.querySelector(".fuel-history-main")).toBeNull();
	expect(firstKm()).toBe("22");
	expect(save()?.disabled).toBe(false);
});

it("không dùng lại dữ liệu khi đăng nhập lại hoặc bị thu hồi quyền", async () => {
	const user = fuelUser();
	vi.mocked(fuelRepository.list).mockResolvedValue(historyData);
	await act(async () => root.render(createElement(FuelPage, { user })));
	await act(async () => root.render(null));
	vi.mocked(fuelRepository.list).mockReturnValueOnce(new Promise(() => {}));
	await act(async () =>
		root.render(createElement(FuelPage, { user: fuelUser() })),
	);
	expect(container.textContent).toContain("Đang tải");
	await act(async () => root.render(null));
	vi.mocked(fuelRepository.list).mockRejectedValueOnce(
		new ApiError("Không có quyền", 403),
	);
	await act(async () => root.render(createElement(FuelPage, { user })));
	expect(container.textContent).toContain("Không có quyền");
	expect(container.querySelector(".fuel-layout")).toBeNull();
	await act(async () => root.render(null));
	vi.mocked(fuelRepository.list).mockReturnValueOnce(new Promise(() => {}));
	await act(async () => root.render(createElement(FuelPage, { user })));
	expect(container.textContent).toContain("Đang tải");
});

it("nhân viên mở trang chỉ tải một lần, lịch sử đã được máy chủ lọc", async () => {
	await act(async () =>
		root.render(createElement(StrictMode, null, createElement(FuelPage))),
	);
	expect(fuelRepository.list).toHaveBeenCalledTimes(1);
	expect(fuelRepository.history).not.toHaveBeenCalled();
	expect(getSelect(".fuel-history-filter select").value).toBe("1");
});

it.each([0, 24910])(
	"sửa lịch sử giữ giá đã lưu %i, hủy sửa trở về tự động",
	async (price) => {
		vi.mocked(fuelRepository.list).mockResolvedValue({
			...historyData,
			records: [
				{ ...historyData.records[0], fuelPrice: price, totalFee: price / 2 },
			],
		});
		await act(async () => root.render(createElement(FuelPage)));
		await click("Xem chi tiết");
		await click("Sửa lần tính");
		expect(priceSelect().value).toBe(price === 0 ? "company" : "saved");
		expect(container.querySelector(".fuel-leg-fee strong")?.textContent).toBe(
			price === 0 ? "0" : "12.455",
		);
		await click("Hủy sửa");
		expect(priceSelect().value).toBe("auto");
	},
);

it("lọc ngày lịch sử độc lập với kỳ tính xăng, xóa lọc ngày vẫn giữ nhân viên", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue(adminData);
	await act(async () => root.render(createElement(FuelPage)));
	const period = () =>
		container.querySelector<HTMLInputElement>('[aria-label="Từ ngày"]')?.value;
	const original = period();
	const setDate = async (label: string, value: string) => {
		const selector = `[aria-label="${label}"]`;
		await fill(selector, value);
		await act(async () => {
			container
				.querySelector(selector)
				?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
		});
	};
	await setDate("Lịch sử từ ngày", "01/12/2026");
	await setDate("Lịch sử đến ngày", "12/12/2026");
	await selectValue(".fuel-history-filter select", "2");
	expect(fuelRepository.history).toHaveBeenLastCalledWith(
		expect.objectContaining({
			employeeId: "2",
			offset: 0,
			from: "2026-12-01",
			to: "2026-12-12",
		}),
	);
	await setDate("Lịch sử từ ngày", "15/12/2026");
	expect(fuelRepository.history).toHaveBeenLastCalledWith(
		expect.objectContaining({ from: "2026-12-15", to: "2026-12-15" }),
	);
	await click("Xóa lọc ngày");
	expect(fuelRepository.history).toHaveBeenLastCalledWith(
		expect.objectContaining({ employeeId: "2", from: "", to: "" }),
	);
	expect(period()).toBe(original);
});

it("xóa lần tính cuối trang 2 thì tự tải lại trang 1", async () => {
	const first = historyData.records[0];
	const last = { ...first, id: 11, employeeName: "Nhân viên cuối trang" };
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...historyData,
		recordsTotal: 11,
	});
	vi.mocked(fuelRepository.history)
		.mockResolvedValueOnce({ records: [last], recordsTotal: 11 })
		.mockResolvedValueOnce({ records: [], recordsTotal: 10 })
		.mockResolvedValue({ records: [first], recordsTotal: 10 });
	const remove = vi
		.spyOn(fuelRepository, "deleteRecord")
		.mockResolvedValue({ ok: true });
	await act(async () => root.render(createElement(FuelPage)));
	const range = () =>
		container.querySelector(".fuel-history-panel .pagination [role=status]")
			?.textContent;
	expect(range()).toBe("1–10 / 11 lần tính");
	await click("Trang sau");
	expect(range()).toBe("11–11 / 11 lần tính");
	expect(container.textContent).toContain(last.employeeName);
	await click("Xem chi tiết");
	await click("Xóa lần tính");
	await click("Xóa lần tính");
	expect(remove).toHaveBeenCalledWith(last);
	expect(range()).toBe("1–10 / 10 lần tính");
	expect(fuelRepository.history).toHaveBeenLastCalledWith(
		expect.objectContaining({ offset: 0 }),
	);
	expect(container.querySelector(".fuel-history-main")?.textContent).toContain(
		first.employeeName,
	);
});

it("lần tính đã thay đổi thì tải lịch sử mới và giữ km đang sửa", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue(historyData);
	const original = historyData.records[0];
	const updated = {
		...original,
		distanceKm: 14,
		updatedAt: "2026-12-13T11:00:00Z",
	};
	vi.mocked(fuelRepository.history).mockResolvedValue({
		records: [updated],
		recordsTotal: 1,
	});
	const update = vi
		.spyOn(fuelRepository, "updateRecord")
		.mockRejectedValue(
			new ApiError("Lần tính xăng đã thay đổi.", 409, "FUEL_RECORD_CHANGED"),
		);
	await act(async () => root.render(createElement(FuelPage)));
	await click("Xem chi tiết");
	await click("Sửa lần tính");
	await fill('.fuel-leg input[inputmode="decimal"]', "22");
	await click("Cập nhật tính xăng");
	expect(update).toHaveBeenCalledWith(
		original,
		expect.objectContaining({ legs: [expect.objectContaining({ km: 22 })] }),
	);
	expect(firstKm()).toBe("22");
	expect(container.textContent).toContain("Lần tính xăng đã thay đổi.");
	expect(
		container.querySelector(".fuel-history-metric strong")?.textContent,
	).toBe("14 km");
});

it("chi tiết lịch sử khớp tiền từng chặng và tách riêng phí gửi xe", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue({
		...historyData,
		records: [
			{
				...historyData.records[0],
				distanceKm: 76,
				fuelPrice: 24910,
				totalFee: 52329,
				legs: [
					{ from: "Kho", to: "Bến", km: 38 },
					{ from: "Bến", to: "Kho", km: 38 },
				],
				extraCosts: [{ name: "Gửi xe", amount: 5000, legIndex: 1 }],
			},
		],
	});
	await act(async () => root.render(createElement(FuelPage)));
	expect(
		container.querySelector(".fuel-history-metric span")?.textContent,
	).toBe("Quãng đường");
	expect(
		[...container.querySelectorAll(".fuel-history-metric strong")].map(
			(item) => item.textContent,
		),
	).toEqual(["76 km", "24.910", "52.329"]);
	await click("Xem chi tiết");
	expect(
		[...container.querySelectorAll(".fuel-record-leg dd")].map(
			(item) => item.textContent,
		),
	).toEqual(["23.665", "23.664", "5.000"]);
	expect(
		[...container.querySelectorAll(".fuel-record-amounts :is(strong, dd)")].map(
			(item) => item.textContent,
		),
	).toEqual(["52.329", "47.329", "5.000"]);
	expect(
		container.querySelector(".fuel-record-specs span:nth-child(2)")
			?.textContent,
	).toBe("Giá xăng (đ/lít) 24.910");
});

it("giữ địa chỉ cũ khi sửa lịch sử và trở về địa chỉ hồ sơ khi hủy sửa", async () => {
	vi.mocked(fuelRepository.list).mockResolvedValue(historyData);
	await act(async () => root.render(createElement(FuelPage)));
	await click("Xem chi tiết");
	await click("Sửa lần tính");
	expect(pointA()?.value).toBe("Địa chỉ cũ");
	expect(firstKm()).toBe("20");
	await fill('input[aria-label="Điểm A"]', "Kho mới");
	expect(pointA()?.value).toBe("Kho mới");
	expect(firstKm()).toBe("");
	await click("Hủy sửa");
	expect(pointA()?.value).toBe("12 Phố A");
});

it.each(["Điểm A", "Điểm B"])(
	"gợi ý %s nằm ngoài khung tính xăng, chọn được và đóng bằng Escape",
	async (label) => {
		vi.mocked(fuelRepository.list).mockResolvedValue({
			...data,
			locations: [
				{
					id: 1,
					type: "carrier",
					name: "An Bình",
					address: "Hà Nội",
					deliveryPoint: "Bến xe A",
				},
			],
		});
		await act(async () => root.render(createElement(FuelPage)));
		const input = container.querySelector<HTMLInputElement>(
			`input[aria-label="${label}"]`,
		);
		if (!input) throw new Error(`Thiếu ${label}`);
		await act(async () => input.focus());
		const menu = () =>
			document.querySelector(`[role="listbox"][aria-label="${label}"]`);
		expect(menu()?.parentElement).toBe(document.body);
		expect(menu()?.textContent).toContain("An Bình");
		await act(async () => menu()?.querySelector("button")?.click());
		expect(input.value).toBe("Bến xe A");
		expect(menu()).toBeNull();
		await act(async () => input.click());
		expect(menu()).not.toBeNull();
		await act(async () =>
			input.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
			),
		);
		expect(menu()).toBeNull();
	},
);

describe("định mức nhân viên tự nhập", () => {
	it("Admin vẫn lưu được mức mặc định dùng chung", async () => {
		vi.mocked(fuelRepository.list).mockResolvedValue({
			...data,
			isAdmin: true,
			currentEmployee: null,
		});
		vi.mocked(fuelRepository.saveConsumption).mockResolvedValue({
			...data.consumptionProfiles,
			motorcycle: { consumptionLiters: 2, consumptionBaseKm: 50 },
		});
		await act(async () => root.render(createElement(FuelPage)));
		await click("Thiết lập định mức xe máy");
		await fill(".fuel-consumption-fields label:first-child input", "2");
		await fill(".fuel-consumption-fields label:last-child input", "50");
		await click("Lưu định mức");
		expect(fuelRepository.saveConsumption).toHaveBeenCalledWith({
			vehicleType: "motorcycle",
			consumptionLiters: 2,
			consumptionBaseKm: 50,
		});
		expect(container.textContent).toContain("Xe máy: 2L / 50km");
	});
	it.each(["20000", "0"])(
		"lưu đúng định mức riêng và giá xăng %s, không cập nhật cấu hình chung",
		async (price) => {
			await act(async () => root.render(createElement(FuelPage)));
			expect(
				container.querySelector('[aria-label="Thiết lập định mức ô tô"]'),
			).not.toBeNull();
			await click("Thiết lập định mức xe máy");
			await fill(
				".fuel-consumption-dialog input[autofocus], .fuel-consumption-fields label:first-child input",
				"1.5",
			);
			await fill(".fuel-consumption-fields label:last-child input", "60");
			await click("Lưu định mức");
			expect(container.textContent).toContain("Xe máy: 1.5L / 60km");
			expect(fuelRepository.saveConsumption).not.toHaveBeenCalled();
			await click("Ô tô: 7.5L / 100km");
			await click("Xe máy: 1.5L / 60km");
			expect(container.textContent).toContain("Xe máy: 1.5L / 60km");
			expect(pointA()?.value).toBe("12 Phố A");
			expect(pointA()?.readOnly).toBe(false);
			await fill('input[aria-label="Điểm B"]', "Đơn vị");
			await fill('.fuel-leg input[inputmode="decimal"]', "20");
			if (price === "0") await selectValue(priceSelector, "company");
			await click("Lưu tính xăng");
			expect(fuelRepository.saveRecord).toHaveBeenCalledWith(
				expect.objectContaining({
					consumptionLiters: 1.5,
					consumptionBaseKm: 60,
					fuelPrice: Number(price),
					employeeId: "1",
					legs: [{ from: "12 Phố A", to: "Đơn vị", km: 20 }],
				}),
			);
			expect(pointA()?.value).toBe("12 Phố A");
			expect(container.textContent).toContain("Xe máy: 1.5L / 60km");
			expect(fuelRepository.saveConsumption).not.toHaveBeenCalled();
		},
	);
});
