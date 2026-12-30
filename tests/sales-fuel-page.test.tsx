import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { crmRepository } from "../src/domain/crm/repository";
import { fuelRepository } from "../src/domain/fuel/fuel.repository";
import {
	type HistoryPage,
	salesRepository as repo,
} from "../src/domain/sales-fuel/repository";
import type { Saved, Settings } from "../src/domain/sales-fuel/sales";
import CrmPage from "../src/features/crm/CrmPage";
import { PriceDialog } from "../src/features/fuel/FuelDialogs";
import { History } from "../src/features/sales-fuel/History";
import { SalesEmployeePicker } from "../src/features/sales-fuel/SalesEmployeePicker";
import SalesFuelPage from "../src/features/sales-fuel/SalesFuelPage";
import { useSalesHistory } from "../src/features/sales-fuel/useSalesHistory";
import { VietMapAddress } from "../src/features/sales-fuel/VietMapAddress";

vi.mock("read-excel-file/browser", () => ({
	readSheet: async () => [
		[
			"Người thực hiện",
			"Tên hoạt động",
			"Thời gian check in",
			"Địa chỉ check in",
		],
		["An (KD01)", "Thăm khách hàng", "17/12/2026 10:00", "B"],
		["An (KD01)", "Giao hàng", "17/12/2026 08:00", "A"],
		["Bình (KD02)", "", "17/12/2026 10:00", "C"],
	],
}));

beforeEach(() => {
	// Các bài không kiểm tra tự điền vẫn cần chặn lượt tra nền từ giao diện.
	vi.spyOn(repo, "known").mockImplementation(async (legs) =>
		legs.map(() => null),
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("kinh doanh tự nhận tuyến, chỉ sửa hoặc bỏ điểm CRM lỗi, lưu km VietMap", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const user = {
		id: 10,
		username: "an",
		fullName: "An",
		isAdmin: false,
		mustChangePassword: false,
	};
	const date = "2026-12-17";
	const member = { code: "KD01", name: "An" };
	const missing = "Không tìm thấy vị trí".repeat(2);
	const visits = ["Nhà A", missing, "Chưa xác định vị trí", "Nhà B"].map(
		(address, i) => ({
			address,
			activity: ["Bắt đầu đi tuyến", "Thăm bệnh viện", "Giao hàng", ""][i],
			time: `1${i}:00:00`,
		}),
	);
	const settings = vi.spyOn(repo, "settings").mockResolvedValue({
		ownCode: member.code,
		from: date,
		to: date,
		members: [member],
		days: [{ ...member, date, visits }],
		configured: true,
		employees: [],
		defaults: [],
		existing: [],
		profiles: {
			motorcycle: { consumptionBaseKm: 40, consumptionLiters: 1 },
			truck: { consumptionBaseKm: 100, consumptionLiters: 7 },
		},
		prices: [
			{
				id: 1,
				fuelType: "Xăng E10",
				region: "region1",
				effectiveDate: date,
				price: 20000,
				source: "",
			},
		],
	});
	const history = vi.spyOn(repo, "history").mockResolvedValue({
		page: 1,
		pageSize: 20,
		count: 0,
		items: [],
		members: [],
	});
	const estimate = vi
		.spyOn(repo, "estimate")
		.mockResolvedValueOnce({ km: 2, proof: "p1" })
		.mockResolvedValueOnce({ km: 3, proof: "p2" });
	const save = vi.spyOn(repo, "save").mockImplementation(async ([day]) => {
		history.mockResolvedValue({
			page: 1,
			pageSize: 20,
			count: 1,
			items: [{ ...day, id: 1, createdAt: "" }],
			members: [],
		});
		return { saved: 1 };
	});
	const click = async (selector: string) => {
		const button = host.querySelector<HTMLButtonElement>(selector);
		if (!button) throw new Error(selector);
		await act(async () => button.click());
	};
	try {
		await act(async () => root.render(<SalesFuelPage user={user} />));
		expect(settings).toHaveBeenCalledWith("", "", "");
		expect(
			host.querySelector<HTMLInputElement>(
				".fuel-period-fields .field input:disabled",
			)?.value,
		).toBe("An · KD01");
		expect(
			host.querySelector(".fuel-price-action, .fuel-consumption-edit"),
		).toBeNull();
		expect(
			host.querySelector(".fuel-history-filter select:disabled"),
		).toBeTruthy();
		expect(host.querySelectorAll(".sales-skip")).toHaveLength(2);
		expect(host.querySelectorAll(".sales-address:disabled")).toHaveLength(2);
		const notes = () =>
			Array.from(
				host.querySelectorAll(".sales-leg .sales-address"),
				(address) => address.nextElementSibling?.textContent ?? null,
			);
		const initialNotes = [
			"Bắt đầu đi tuyến",
			"Thăm bệnh viện",
			null,
			"Giao hàng",
			null,
			null,
		];
		expect(notes()).toEqual(initialNotes);
		expect(host.querySelectorAll(".sales-leg input[readonly]")).toHaveLength(3);
		expect(
			host.querySelector(".fuel-calculator-footer .primary:disabled"),
		).toBeTruthy();
		const input = host.querySelector<HTMLTextAreaElement>(
			"textarea.sales-address:enabled",
		);
		if (!input) throw new Error("Thiếu ô sửa địa chỉ");
		for (const value of ["Đ", "Địa chỉ mới"]) {
			await act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLTextAreaElement.prototype,
					"value",
				)?.set?.call(input, value);
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
		}
		expect(
			host.querySelectorAll<HTMLTextAreaElement>(".sales-address")[2].value,
		).toBe("Địa chỉ mới");
		await click('[aria-label^="Bỏ qua điểm C"]');
		expect(notes()).toEqual(["Bắt đầu đi tuyến", "Thăm bệnh viện", null, null]);
		expect(
			host.querySelector(".sales-skipped-point [role=note]")?.textContent,
		).toBe("Giao hàng");
		await click('[aria-label^="Khôi phục điểm C"]');
		expect(notes()).toEqual(initialNotes);
		await click('[aria-label^="Bỏ qua điểm C"]');
		expect(host.querySelectorAll(".fuel-update-distance")).toHaveLength(1);
		expect(
			host.querySelector(
				".sales-leg + .fuel-route-actions:last-child .fuel-update-distance",
			),
		).toBeTruthy();
		await click(".fuel-update-distance");
		expect(estimate).toHaveBeenCalledTimes(2);
		expect(estimate.mock.calls[1][0]).toMatchObject({
			fromIndex: 1,
			toIndex: 3,
			date,
			from: "Địa chỉ mới",
			to: "Nhà B",
		});
		expect(
			host.querySelector(".fuel-calculator-footer")?.textContent,
		).toContain("2.500");
		await click(".fuel-calculator-footer .primary");
		expect(save.mock.calls[0][0][0]).toMatchObject({
			code: "KD01",
			distances: [2, 3],
			proofs: ["p1", "p2"],
			totalFee: 2500,
		});
		expect(visits[1].address).toBe(missing);
		await click(".fuel-history-actions button");
		expect(host.textContent).toContain("Chi tiết lần tính xăng");
		expect(host.textContent).not.toMatch(/Xóa lộ trình|Sửa lộ trình/);
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

it("tải song song và hiện ngay danh mục, lịch sử chưa lọc khi quay lại cùng phiên", async () => {
	vi.stubGlobal("localStorage", { getItem: () => "2026-12-17/2026-12-17" });
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const user = {
		id: 1,
		username: "admin",
		fullName: "Admin",
		isAdmin: true,
		mustChangePassword: false,
	};
	const open = (session = user) =>
		act(async () =>
			root.render(
				<StrictMode>
					<SalesFuelPage user={session} />
				</StrictMode>,
			),
		);
	const result: Settings = {
		members: [{ code: "KD01", name: "An" }],
		configured: true,
		employees: [],
		defaults: [],
		existing: [],
		profiles: {
			motorcycle: { consumptionBaseKm: 40, consumptionLiters: 1 },
			truck: { consumptionBaseKm: 100, consumptionLiters: 7.5 },
		},
		prices: [
			{
				id: 1,
				fuelType: "Xăng E10",
				region: "region1",
				effectiveDate: "2020-01-01",
				price: 20000,
				source: "",
			},
		],
	};
	const page: HistoryPage = {
		page: 1,
		pageSize: 20,
		count: 1,
		members: result.members ?? [],
		items: [
			{
				id: 1,
				createdAt: "",
				name: "An",
				code: "KD01",
				date: "2026-12-17",
				vehicle: "motorcycle",
				visits: [],
				distances: [],
				distanceKm: 10,
				consumptionLiters: 1,
				consumptionBaseKm: 40,
				fuelPrice: 20000,
				totalFee: 5000,
			},
		],
	};
	let finish!: (value: Settings) => void;
	const settings = vi.spyOn(repo, "settings").mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const history = vi.spyOn(repo, "history").mockResolvedValue(page);
	try {
		await open();
		expect(settings).toHaveBeenCalledTimes(1);
		expect(history).toHaveBeenCalledTimes(1);
		expect(host.textContent).toContain("Đang tải");
		await act(async () => finish(result));
		history.mockResolvedValueOnce({ ...page, count: 0, items: [] });
		await choose(host, ".fuel-history-filter select", "KD01");
		expect(host.querySelector(".fuel-history-main")).toBeNull();
		await act(async () => root.render(null));

		let finishHistory!: (value: HistoryPage) => void;
		history.mockReturnValueOnce(
			new Promise((resolve) => {
				finishHistory = resolve;
			}),
		);
		await open();
		expect(host.textContent).not.toContain("Đang tải");
		expect(host.querySelector(".fuel-history-main")?.textContent).toContain(
			"KD01",
		);
		expect(host.querySelector(".fuel-price-field")?.textContent).toContain(
			"20.000",
		);
		expect(host.querySelector(".fuel-price-action:disabled")).not.toBeNull();
		expect(
			host.querySelector(".fuel-history-actions button:disabled"),
		).not.toBeNull();
		await act(async () => finishHistory({ ...page, count: 0, items: [] }));
		expect(host.querySelector(".fuel-history-main")).toBeNull();
		await act(async () =>
			finish({ ...result, prices: [{ ...result.prices[0], price: 22000 }] }),
		);
		expect(host.querySelector(".fuel-price-field")?.textContent).toContain(
			"22.000",
		);
		expect(host.querySelector(".fuel-price-action:disabled")).toBeNull();
		await act(async () => root.render(null));
		await open();
		const previous = finish;
		await chooseEmployee(host, "KD01");
		expect(settings).toHaveBeenLastCalledWith(
			"2026-12-17",
			"2026-12-17",
			"KD01",
		);
		await act(async () =>
			finish({ ...result, prices: [{ ...result.prices[0], price: 23000 }] }),
		);
		await act(async () => previous(result));
		expect(host.querySelector(".fuel-price-field")?.textContent).toContain(
			"23.000",
		);
		await act(async () => root.render(null));
		await open({ ...user });
		expect(host.textContent).toContain("Đang tải");
		expect(host.querySelector(".fuel-layout")).toBeNull();
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

it("lịch sử lọc theo ngày và nhân viên, giữ bộ lọc khi phân trang", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const rows = Array.from({ length: 21 }, (_, i) => ({
		id: i + 1,
		createdAt: "",
		code: "KD" + (i + 1),
		name: "Nhân viên " + (i + 1),
		date: i === 20 ? "2026-11-30" : "2026-12-17",
		vehicle: "motorcycle" as const,
		visits: [
			{ time: "08:00:00", address: "Điểm A" },
			{ time: "09:00:00", address: "Điểm B" },
			{ time: "10:00:00", address: "Điểm C" },
		],
		distances: [4, 6],
		distanceKm: 10,
		consumptionLiters: 1,
		consumptionBaseKm: 40,
		fuelPrice: 20000,
		totalFee: 5000,
	}));
	const history = vi
		.spyOn(repo, "history")
		.mockImplementation(async (page, code) => {
			const shown = rows.filter((row) => !code || row.code === code);
			return {
				page,
				pageSize: 20,
				count: shown.length,
				members: rows,
				items: shown.slice((page - 1) * 20, page * 20),
			};
		});
	const click = (selector: string) =>
		act(async () => {
			const button = host.querySelector<HTMLButtonElement>(selector);
			if (!button) throw new Error(selector);
			button.click();
		});
	function TestHistory() {
		const [detail, setDetail] = useState<Saved | null>(null);
		const list = useSalesHistory();
		return (
			<History
				list={list}
				detail={detail}
				setDetail={setDetail}
				locked={false}
				onEdit={() => {}}
				onDelete={() => {}}
			/>
		);
	}
	try {
		await act(async () => root.render(<TestHistory />));
		expect(
			Array.from(
				host.querySelectorAll(".fuel-history-filter label"),
				(el) => el.textContent,
			),
		).toEqual(["Nhân viên", "Từ ngày", "Đến ngày"]);
		expect(host.textContent).not.toContain("Xuất Excel");
		expect(history).toHaveBeenCalledWith(1, "", { from: "", to: "" });
		expect(host.querySelectorAll(".fuel-history-list article")).toHaveLength(
			20,
		);
		await click('[aria-label="Trang sau"]');
		expect(host.querySelectorAll(".fuel-history-list article")).toHaveLength(1);
		expect(host.querySelector(".fuel-history-list")?.textContent).toContain(
			"KD21",
		);
		expect(host.textContent).toContain("30/11/2026");
		await enterDate(host, "Lịch sử từ ngày", "01/12/2026");
		expect(history).toHaveBeenLastCalledWith(1, "", {
			from: "2026-12-01",
			to: "",
		});
		await enterDate(host, "Lịch sử đến ngày", "17/12/2026");
		const range = { from: "2026-12-01", to: "2026-12-17" };
		await click('[aria-label="Trang sau"]');
		expect(history).toHaveBeenLastCalledWith(2, "", range);
		await choose(host, ".fuel-history-filter select", "KD18");
		expect(host.querySelector(".fuel-history-list")?.textContent).toContain(
			"KD18",
		);
		expect(
			host.querySelector(".fuel-history-metric.is-total strong")?.textContent,
		).toBe("5.000");
		expect(history).toHaveBeenLastCalledWith(1, "KD18", range);
		await click('[aria-label^="Xem lộ trình"]');
		const drawer = host.querySelector(".dialog-drawer.fuel-record-drawer");
		expect(drawer?.querySelector(".dialog-header")?.textContent).toContain(
			"KD18",
		);
		expect(
			drawer?.querySelector(".fuel-record-amounts strong")?.textContent,
		).toBe("5.000");
		expect(
			Array.from(
				drawer?.querySelectorAll(".fuel-record-place time") ?? [],
				(el) => el.textContent,
			),
		).toEqual(["08:00:00", "09:00:00", "10:00:00"]);
		expect(
			Array.from(
				drawer?.querySelectorAll(".fuel-record-leg dd") ?? [],
				(el) => el.textContent,
			),
		).toEqual(["2.000", "3.000"]);
		await click(".dialog-drawer .dialog-close");
		expect(host.querySelector(".dialog-drawer")).toBeNull();
		expect(history).toHaveBeenLastCalledWith(1, "KD18", range);
		await click(".fuel-history-panel .fuel-section-head button");
		expect(history).toHaveBeenLastCalledWith(1, "KD18", { from: "", to: "" });
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

async function enterDate(host: HTMLElement, label: string, value: string) {
	const input = host.querySelector<HTMLInputElement>(
		'[aria-label="' + label + '"]',
	);
	if (!input) throw new Error(label);
	await act(async () => {
		Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
	await act(async () => {
		input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
	});
}

it("chỉ đổi ngày hiệu lực khi chọn giá online và không lưu giá trống", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	vi.spyOn(fuelRepository, "online").mockResolvedValue({
		priceDate: "2026-12-17",
		source: "Petrolimex",
		items: [{ name: "Xăng E10 RON 95-III", region1: 18040, region2: 18400 }],
	});
	const save = vi
		.spyOn(fuelRepository, "savePrice")
		.mockImplementation(async (input) => ({ ...input, id: 1 }));
	const click = (label: string) =>
		act(async () => {
			const node = [...host.querySelectorAll("button")].find((b) =>
				b.textContent?.includes(label),
			);
			if (!node) throw new Error(label);
			node.click();
		});
	try {
		await act(async () =>
			root.render(
				<PriceDialog
					defaultPrice=""
					defaultDate="2026-12-03"
					prices={[]}
					fuelTypes={["Xăng E10"]}
					close={() => {}}
					saved={async () => {}}
				/>,
			),
		);
		await click("Lưu mốc giá");
		expect(save).not.toHaveBeenCalled();
		expect(host.textContent).toContain("lớn hơn 0");
		await click("Lấy giá online");
		const date = host.querySelector<HTMLInputElement>(
			'[aria-label="Ngày hiệu lực"]',
		);
		expect(date?.value).toBe("03/12/2026");
		await click("Vùng 2:");
		expect(date?.value).toBe("17/12/2026");
		await click("Lưu mốc giá");
		expect(save).toHaveBeenCalledWith({
			effectiveDate: "2026-12-17",
			fuelType: "Xăng E10",
			region: "region2",
			price: 18400,
			source: "Petrolimex",
		});
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

it("chọn từ ngày đến ngày, chỉ tính từ điểm đầu đến điểm cuối từng ngày và thử lại riêng chặng lỗi", async () => {
	const suggest = vi.spyOn(repo, "suggest").mockResolvedValue([
		{ address: "B khác", refId: "auto:1" },
		{ address: "B mới", refId: "auto:2" },
	]);
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const history = vi.spyOn(repo, "history").mockResolvedValue({
		page: 1,
		pageSize: 20,
		count: 0,
		items: [],
		members: [],
	});
	const storage = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
	});
	const settings = vi
		.spyOn(repo, "settings")
		.mockImplementation(async (from, to, code) => ({
			members: [{ code: "KD01", name: "An" }],
			days: code
				? [
						{
							code,
							name: "An",
							date: "2026-12-17",
							visits: [
								{ address: "A", time: "08:00:00" },
								{ address: "B", time: "10:00:00" },
								{ address: "C", time: "11:00:00" },
								{ address: "D", time: "12:00:00" },
							],
						},
						{
							code,
							name: "An",
							date: "2026-12-18",
							visits: [
								{ address: "E", time: "09:00:00" },
								{ address: "F", time: "10:00:00" },
								{ address: "G", time: "11:00:00" },
							],
						},
						{
							code,
							name: "An",
							date: "2026-12-19",
							visits: [{ address: "H", time: "12:00:00" }],
						},
					].filter((d) => d.date >= from && d.date <= to)
				: [],
			configured: true,
			priceSyncFailed: true,
			employees: [{ code: "KD01", name: "Tên trong danh mục" }],
			defaults: [],
			existing: [],
			profiles: {
				motorcycle: { consumptionBaseKm: 40, consumptionLiters: 1 },
				truck: { consumptionBaseKm: 100, consumptionLiters: 7.5 },
			},
			prices: [
				{
					id: 3,
					fuelType: "Xăng E10",
					region: "region2",
					effectiveDate: "2026-12-17",
					price: 21000,
					source: "",
				},
				{
					id: 2,
					fuelType: "Xăng E10",
					region: "region1",
					effectiveDate: "2026-12-18",
					price: 22000,
					source: "",
				},
				{
					id: 1,
					fuelType: "Xăng E10",
					region: "region1",
					effectiveDate: "2026-12-16",
					price: 20000,
					source: "",
				},
			],
		}));
	const estimate = vi
		.spyOn(repo, "estimate")
		.mockResolvedValueOnce({ km: 2 })
		.mockResolvedValueOnce({ km: 3 })
		.mockRejectedValueOnce(new Error("Lỗi"))
		.mockResolvedValue({ km: 5 });
	const save = vi.spyOn(repo, "save").mockImplementation(async (trips) => {
		const saved = { ...trips[0], id: 1, createdAt: "2026-12-17T12:00:00Z" };
		history.mockResolvedValue({
			page: 1,
			pageSize: 20,
			count: 1,
			members: [saved],
			items: [saved],
		});
		return { saved: trips.length };
	});
	const button = (label: string) => {
		const node = Array.from(host.querySelectorAll("button")).find((b) =>
			b.textContent?.includes(label),
		);
		if (!node) throw new Error(label);
		return node;
	};
	try {
		await act(async () => root.render(<SalesFuelPage />));
		const totals = () =>
			Array.from(
				host.querySelectorAll(".fuel-footer-metric strong"),
				(el) => el.textContent,
			);
		expect(totals()).toEqual(["—", "—"]);
		expect(host.querySelector("input[type=file]")).toBeNull();
		expect(host.querySelector(".fuel-route")).toBeNull();
		expect(host.querySelector(".fuel-update-distance")).toBeNull();
		const first = settings.mock.calls[0];
		expect(first[0]).toBe(first[1]);
		await enterDate(host, "Từ ngày", "17/12/2026");
		await enterDate(host, "Đến ngày", "17/12/2026");
		await chooseEmployee(host, "KD01");
		expect(settings).toHaveBeenLastCalledWith(
			"2026-12-17",
			"2026-12-17",
			"KD01",
		);
		expect(host.querySelectorAll(".fuel-leg")).toHaveLength(3);
		expect(totals()).toEqual(["—", "—"]);
		expect(host.textContent).toContain("đang dùng giá E10 đã lưu");
		expect(host.querySelector('[aria-label="Địa chỉ nhà"]')).toBeNull();
		const addresses = () =>
			host.querySelectorAll<HTMLTextAreaElement>("textarea.sales-address");
		const changeAddress = async (index: number, value: string) => {
			const field = addresses()[index];
			await act(async () => {
				field.focus();
				Object.getOwnPropertyDescriptor(
					HTMLTextAreaElement.prototype,
					"value",
				)?.set?.call(field, value);
				field.dispatchEvent(new Event("input", { bubbles: true }));
			});
			expect(addresses()[index]).toBe(field);
			expect(document.activeElement).toBe(field);
		};
		expect(
			Array.from(host.querySelectorAll(".fuel-leg"), (row) =>
				Array.from(
					row.querySelectorAll<HTMLTextAreaElement>(".sales-address"),
					(node) => node.value,
				),
			),
		).toEqual([
			["A", "B"],
			["B", "C"],
			["C", "D"],
		]);
		expect(
			Array.from(host.querySelectorAll(".sales-day + .fuel-leg time"), (node) =>
				node.getAttribute("datetime"),
			),
		).toEqual(["08:00:00", "10:00:00"]);
		expect(host.querySelector(".sales-day")?.textContent).toContain("3 chặng");
		expect(host.querySelector(".fuel-update-distance")).not.toBeNull();
		expect(estimate).not.toHaveBeenCalled();
		await changeAddress(0, "A mới");
		await changeAddress(5, "D mới");
		expect(addresses()[0].value).toBe("A mới");
		expect(addresses()[5].value).toBe("D mới");
		await changeAddress(0, "A");
		await changeAddress(5, "D");
		await act(async () => button("Cập nhật km").click());
		expect(estimate.mock.calls.map(([leg]) => [leg.from, leg.to])).toEqual([
			["A", "B"],
			["B", "C"],
			["C", "D"],
		]);
		expect(button("Lưu tính xăng").disabled).toBe(true);
		await act(async () => button("Cập nhật km").click());
		expect(estimate).toHaveBeenCalledTimes(4);
		expect(
			Array.from(
				host.querySelectorAll(".fuel-price-field option"),
				(o) => o.textContent,
			),
		).toEqual(["Vùng 1 · 20.000", "Vùng 2 · 21.000"]);
		expect(host.textContent).not.toContain("Xe công ty");
		await choose(host, ".fuel-price-field select", "region2");
		expect(totals()).toEqual(["10 km", "5.250"]);
		expect(estimate).toHaveBeenCalledTimes(4);
		await act(async () => button("Cập nhật giá xăng").click());
		const dialog = document.querySelector(".fuel-price-dialog");
		expect(
			dialog?.querySelector('option[value="region2"]')?.closest("select")
				?.value,
		).toBe("region2");
		expect(dialog?.textContent).not.toContain("E5");
		await act(async () => {
			document.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
			);
		});
		await act(async () => button("Lưu tính xăng").click());
		expect(save).toHaveBeenCalledWith([
			expect.objectContaining({
				code: "KD01",
				distanceKm: 10,
				totalFee: 5250,
				region: "region2",
				fuelPrice: 21000,
				distances: [2, 3, 5],
			}),
		]);
		expect(save.mock.calls[0][0][0]).not.toHaveProperty("home");
		expect(host.querySelector(".sales-saved")?.textContent).toContain(
			"Đã lưu lộ trình ngày 17/12/2026",
		);
		expect(host.querySelector(".fuel-update-distance")).toBeNull();
		expect(host.querySelector(".fuel-calculator-footer")).toBeNull();
		const savedOn = vi.spyOn(repo, "savedOn").mockResolvedValue({
			...save.mock.calls[0][0][0],
			id: 1,
			createdAt: "2026-12-17T12:00:00Z",
		});
		await act(async () => button("Xem lộ trình").click());
		expect(savedOn).toHaveBeenCalledWith("KD01", "2026-12-17");
		expect(
			host.querySelector(".dialog-drawer .fuel-record-amounts strong")
				?.textContent,
		).toBe("5.250");
		await act(async () =>
			host.querySelector<HTMLButtonElement>(".dialog-close")?.click(),
		);
		await choose(host, ".fuel-price-field select", "region1");
		await enterDate(host, "Đến ngày", "16/12/2026");
		expect(host.textContent).toContain("Từ ngày không được sau Đến ngày");
		expect(button("Lưu tính xăng").disabled).toBe(true);
		await enterDate(host, "Đến ngày", "18/12/2026");
		expect(settings).toHaveBeenLastCalledWith(
			"2026-12-17",
			"2026-12-18",
			"KD01",
		);
		expect(host.querySelectorAll(".sales-day")).toHaveLength(2);
		expect(host.textContent).not.toContain("Về nhà");
		await enterDate(host, "Đến ngày", "19/12/2026");
		expect(host.textContent).toContain("Bỏ qua 19/12/2026");
		expect(host.querySelectorAll(".sales-day")).toHaveLength(2);
		expect(host.querySelectorAll(".fuel-leg")).toHaveLength(5);
		const km = () =>
			host.querySelector<HTMLInputElement>(
				'.fuel-leg input[inputmode="decimal"]',
			);
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(km(), "2,5");
			km()?.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await choose(host, ".fuel-history-filter select", "KD01");
		const openEdit = async () => {
			await act(async () =>
				host
					.querySelector<HTMLButtonElement>('[aria-label^="Xem lộ trình"]')
					?.click(),
			);
			await act(async () => button("Sửa lộ trình").click());
		};
		const region = () =>
			host.querySelector<HTMLSelectElement>(".fuel-price-field select")?.value;
		await openEdit();
		expect(region()).toBe("region2");
		expect(km()?.value).toBe("2");
		await changeAddress(1, "B sửa thử");
		expect(addresses()[2].value).toBe("B sửa thử");
		await act(async () => button("Hủy sửa").click());
		expect(addresses()[1].value).toBe("B");
		expect(km()?.value).toBe("2,5");
		expect(region()).toBe("region1");
		expect(host.querySelectorAll(".fuel-leg")).toHaveLength(5);
		const update = vi.spyOn(repo, "update").mockResolvedValue({ saved: 1 });
		await openEdit();
		await changeAddress(2, " ");
		expect(button("Cập nhật tính xăng").disabled).toBe(true);
		expect(host.querySelector(".sales-distance-warnings")).toBeNull();
		await act(async () => button("Cập nhật km").click());
		expect(host.querySelectorAll(".sales-issue-link")).toHaveLength(2);
		expect(host.querySelector(".sales-issue-link")?.textContent).toContain(
			"Thiếu địa chỉ tại điểm B",
		);
		vi.useFakeTimers();
		await changeAddress(2, "B mới");
		expect(host.querySelector(".sales-distance-warnings")).toBeNull();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(400);
		});
		expect(suggest).toHaveBeenCalledOnce();
		expect(suggest).toHaveBeenCalledWith("B mới");
		expect(document.querySelectorAll(".fuel-location-menu")).toHaveLength(1);
		for (const key of ["ArrowDown", "ArrowDown", "Enter"]) {
			await act(async () => {
				addresses()[2].dispatchEvent(
					new KeyboardEvent("keydown", { key, bubbles: true }),
				);
			});
		}
		await act(async () => {
			await vi.advanceTimersByTimeAsync(400);
		});
		vi.useRealTimers();
		expect(document.querySelector(".fuel-location-menu")).toBeNull();
		expect(suggest).toHaveBeenCalledOnce();
		expect(addresses()[1].value).toBe("B mới");
		expect(
			Array.from(
				host.querySelectorAll<HTMLInputElement>(".fuel-leg input"),
				(el) => el.value,
			),
		).toEqual(["", "", "5"]);
		await act(async () => button("Cập nhật km").click());
		expect(
			estimate.mock.calls.slice(-2).map(([leg]) => [leg.from, leg.to]),
		).toEqual([
			["A", "B mới"],
			["B mới", "C"],
		]);
		expect(estimate.mock.calls.at(-2)?.[0].toRef).toBe("auto:2");
		expect(estimate.mock.calls.at(-1)?.[0].fromRef).toBe("auto:2");
		await act(async () => button("Cập nhật tính xăng").click());
		expect(update).toHaveBeenCalledOnce();
		const [original, changed] = update.mock.calls[0];
		expect(original.visits[1].address).toBe("B");
		expect(changed.visits[1]).toEqual({
			address: "B mới",
			time: "10:00:00",
			refId: "auto:2",
		});
		expect(addresses()[1].value).toBe("B");
		expect(history).toHaveBeenLastCalledWith(1, "KD01", { from: "", to: "" });
		expect(km()?.value).toBe("2,5");
		expect(region()).toBe("region1");
		expect(host.querySelectorAll(".fuel-leg")).toHaveLength(5);
		await act(async () => button("Cập nhật km").click());
		expect(
			estimate.mock.calls.slice(-2).map(([leg]) => [leg.from, leg.to]),
		).toEqual([
			["E", "F"],
			["F", "G"],
		]);
		await act(async () => button("Lưu tính xăng").click());
		expect(save).toHaveBeenLastCalledWith([
			expect.objectContaining({ date: "2026-12-17", totalFee: 5250 }),
			expect.objectContaining({ date: "2026-12-18", totalFee: 5500 }),
		]);
		expect(host.querySelector(".sales-saved")?.textContent).toContain(
			"Đã lưu 2 lộ trình",
		);
		expect(host.querySelector(".fuel-calculator-footer")).toBeNull();
		expect(window.localStorage.getItem("sales-fuel-period")).toBe(
			"2026-12-17/2026-12-19",
		);
		await chooseEmployee(host, "");
		expect(host.querySelector(".fuel-route")).toBeNull();
		expect(host.querySelector(".fuel-update-distance")).toBeNull();
	} finally {
		vi.useRealTimers();
		await act(async () => root.unmount());
		host.remove();
	}
});
it("bỏ D nối C đến E, lưu lịch sử và khôi phục D đúng chỗ mà không sửa CRM", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	vi.stubGlobal("localStorage", { getItem: () => "2026-12-17/2026-12-17" });
	const member = { name: "An", code: "KD01" };
	const visits = ["A", "B", "C", "Không tìm thấy vị trí", "E", "F"].map(
		(address, i) => ({ address, time: 10 + i + ":00:00" }),
	);
	const original = structuredClone(visits);
	vi.spyOn(repo, "settings").mockImplementation(async (from, _to, code) => ({
		members: [member],
		days: code ? [{ ...member, date: from, visits }] : [],
		configured: true,
		employees: [],
		defaults: [],
		existing: [],
		profiles: {
			motorcycle: { consumptionLiters: 1, consumptionBaseKm: 40 },
			truck: { consumptionLiters: 7, consumptionBaseKm: 100 },
		},
		prices: [
			{
				id: 1,
				effectiveDate: "2026-12-17",
				fuelType: "Xăng E10",
				region: "region1",
				price: 20000,
				source: "",
			},
		],
	}));
	const items: Saved[] = [];
	vi.spyOn(repo, "history").mockImplementation(async () => ({
		page: 1,
		pageSize: 20,
		count: items.length,
		items,
		members: [member],
	}));
	vi.spyOn(repo, "save").mockImplementation(async ([result]) => {
		items.push({ ...result, id: 1, createdAt: "2026-12-17" });
		return { saved: 1 };
	});
	const update = vi.spyOn(repo, "update").mockResolvedValue({ saved: 1 });
	const estimate = vi.spyOn(repo, "estimate").mockResolvedValue({ km: 3 });
	const click = (label: string) =>
		act(async () => {
			const node = Array.from(host.querySelectorAll("button")).find((b) =>
				(b.getAttribute("aria-label") || b.textContent?.trim())?.startsWith(
					label,
				),
			);
			if (!node || node.disabled) throw new Error(label);
			node.click();
		});
	const kms = () =>
		Array.from(
			host.querySelectorAll<HTMLInputElement>(".sales-leg input"),
			(el) => el.value,
		);
	try {
		await act(async () => root.render(<SalesFuelPage />));
		await chooseEmployee(host, member.code);
		const pointC = host.querySelector<HTMLTextAreaElement>(
			'[aria-label^="Điểm C"]',
		);
		const legCD =
			host.querySelectorAll<HTMLInputElement>(".sales-leg input")[2];
		if (!pointC || !legCD) throw new Error("Thiếu chặng C đến D");
		const setPointC = (value: string) =>
			act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLTextAreaElement.prototype,
					"value",
				)?.set?.call(pointC, value);
				pointC.dispatchEvent(new Event("input", { bubbles: true }));
			});
		await setPointC(original[3].address);
		expect(legCD.value).toBe("");
		expect(legCD.disabled).toBe(false);
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(legCD, "4,5");
			legCD.dispatchEvent(new Event("input", { bubbles: true }));
		});
		expect(kms()[2]).toBe("4,5");
		await setPointC("C");
		expect(kms()[2]).toBe("");
		const last = host.querySelectorAll<HTMLInputElement>(".sales-leg input")[4];
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(last, "8");
			last.dispatchEvent(new Event("input", { bubbles: true }));
		});
		const skipD = host.querySelector<HTMLButtonElement>(
			'.sales-skip[aria-label^="Bỏ qua điểm D"]',
		);
		expect(skipD?.textContent).toBe("Bỏ qua");
		expect(skipD?.querySelector("svg")).toBeNull();
		expect(skipD?.title).toContain("Bỏ qua điểm D");
		await click("Bỏ qua điểm D");
		expect(host.querySelector(".sales-skipped-point")?.textContent).toContain(
			"Điểm D · 13:00:00",
		);
		expect(kms()).toEqual(["", "", "", "8"]);
		await click("Bỏ qua điểm C");
		await click("Bỏ qua điểm A");
		await click("Bỏ qua điểm F");
		expect(kms()).toEqual([""]);
		expect(host.querySelectorAll(".sales-skip:disabled")).toHaveLength(2);
		for (const point of ["C", "F", "A"]) await click("Khôi phục điểm " + point);
		expect(kms()).toEqual(["", "", "", "8"]);
		expect(estimate).not.toHaveBeenCalled();
		await click("Cập nhật km");
		expect(estimate.mock.calls.map(([leg]) => [leg.from, leg.to])).toEqual([
			["A", "B"],
			["B", "C"],
			["C", "E"],
		]);
		await click("Lưu tính xăng");
		expect(items[0]).toMatchObject({
			distances: [3, 3, 3, 8],
			distanceKm: 17,
			totalFee: 8500,
		});
		expect(items[0].visits[3]).toEqual({ ...original[3], skipped: true });
		await click("Xem lộ trình An");
		expect(
			host.querySelector(".dialog-drawer .sales-skipped-point")?.textContent,
		).toContain("Không tìm thấy vị trí");
		expect(
			Array.from(
				host.querySelectorAll(".fuel-record-marker"),
				(e) => e.textContent,
			),
		).toEqual(["A", "B", "C", "E", "F"]);
		await click("Sửa lộ trình");
		await click("Khôi phục điểm D");
		expect(kms()).toEqual(["3", "3", "", "", "8"]);
		const restored = host.querySelector<HTMLTextAreaElement>(
			'[aria-label^="Điểm D"]',
		);
		if (!restored) throw new Error("Thiếu điểm D");
		expect(restored.value).toBe(original[3].address);
		expect(host.querySelector(".sales-day")?.textContent).toContain("Chờ tính");
		expect(host.querySelector(".sales-distance-warnings")).toBeNull();
		await click("Cập nhật km");
		const warnings =
			host.querySelectorAll<HTMLButtonElement>(".sales-issue-link");
		expect(warnings).toHaveLength(2);
		expect(warnings[0].textContent).toContain("17/12/2026 · Chặng 3 (C → D)");
		expect(warnings[1].textContent).toContain("Chặng 4 (D → E)");
		expect(warnings[1].textContent).toContain("tại điểm D");
		await act(async () => warnings[1].click());
		expect(document.activeElement).toBe(host.querySelectorAll(".sales-leg")[3]);
		expect(estimate).toHaveBeenCalledTimes(3);
		expect(
			host.querySelector<HTMLButtonElement>(".fuel-calculator-footer .primary")
				?.disabled,
		).toBe(true);
		expect(warnings[0].textContent).toContain("nhập km");
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLTextAreaElement.prototype,
				"value",
			)?.set?.call(restored, "D");
			restored.dispatchEvent(new Event("input", { bubbles: true }));
		});
		expect(host.querySelector(".sales-distance-warnings")).toBeNull();
		await click("Cập nhật km");
		expect(
			estimate.mock.calls.slice(3).map(([leg]) => [leg.fromIndex, leg.toIndex]),
		).toEqual([
			[2, 3],
			[3, 4],
		]);
		await click("Cập nhật tính xăng");
		expect(update.mock.calls[0][1].distances).toEqual([3, 3, 3, 3, 8]);
		expect(update.mock.calls[0][1].visits.some((v) => v.skipped)).toBe(false);
		expect(visits).toEqual(original);
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

it("gợi ý khi nhập, bỏ kết quả đến muộn và vẫn cho sửa tay nếu VietMap lỗi", async () => {
	vi.useFakeTimers();
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const item = { address: "Chợ Bến Thành", refId: "auto:cho" };
	let resolveOld: (items: (typeof item)[]) => void = () => {};
	const suggest = vi
		.spyOn(repo, "suggest")
		.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveOld = resolve;
				}),
		)
		.mockResolvedValueOnce([item])
		.mockRejectedValueOnce(new Error("offline"));
	const record = vi.fn();
	function Field({ configured = true }) {
		const [value, setValue] = useState("Địa chỉ CRM");
		return (
			<VietMapAddress
				label="Điểm A"
				configured={configured}
				disabled={false}
				value={value}
				onChange={(address, ref) => {
					record(address, ref);
					setValue(address);
				}}
			/>
		);
	}
	const tick = () =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(400);
		});
	const menu = () => document.querySelector(".fuel-location-menu");
	try {
		await act(async () => root.render(<Field />));
		const input = host.querySelector("textarea");
		if (!input) throw new Error("Thiếu ô địa chỉ");
		const type = (value: string) =>
			act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLTextAreaElement.prototype,
					"value",
				)?.set?.call(input, value);
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
		input.focus();
		await tick();
		await type(" Ch ");
		await tick();
		expect(suggest).not.toHaveBeenCalled();
		await type("Chợ");
		await tick();
		await type("Chợ B");
		await type("Chợ Bến");
		await tick();
		await act(async () => resolveOld([{ address: "Cũ", refId: "auto:old" }]));
		expect(suggest.mock.calls).toEqual([["Chợ"], ["Chợ Bến"]]);
		expect(menu()?.textContent).toBe(item.address);
		await act(async () => menu()?.querySelector("button")?.click());
		expect(menu()).toBeNull();
		expect(record).toHaveBeenLastCalledWith(item.address, item.refId);
		await type("Địa chỉ khác");
		await tick();
		expect(menu()?.textContent).toContain("vẫn có thể nhập");
		expect(record).toHaveBeenLastCalledWith("Địa chỉ khác", undefined);
		await act(async () => input.blur());
		expect(menu()).toBeNull();
		await act(async () => root.render(<Field configured={false} />));
		await type("Tự nhập");
		await tick();
		expect(suggest).toHaveBeenCalledTimes(3);
	} finally {
		await act(async () => root.unmount());
		host.remove();
		vi.useRealTimers();
	}
});

it.each([true, false])(
	"tự điền chặng trùng và lưu riêng 22/23 ngày (tài khoản cá nhân %s)",
	async (personal) => {
		const host = document.createElement("div");
		document.body.appendChild(host);
		const root = createRoot(host);
		const user = {
			id: 10,
			username: "an",
			fullName: "An",
			isAdmin: false,
			mustChangePassword: false,
		};
		const member = { code: "KD01", name: "An" };
		const days = Array.from({ length: 23 }, (_, i) => ({
			...member,
			date: "2026-12-" + String(i + 1).padStart(2, "0"),
			visits: [
				{ time: "08:00:00", address: "Kho A" },
				{ time: "09:00:00", address: i === 1 ? "Kho C" : "Kho B" },
			],
		}));
		vi.spyOn(repo, "settings").mockResolvedValue({
			...(personal ? { ownCode: member.code } : {}),
			from: days[0].date,
			to: days[22].date,
			members: [member],
			employees: [],
			defaults: [],
			existing: [],
			days,
			configured: true,
			profiles: {
				motorcycle: { consumptionBaseKm: 40, consumptionLiters: 1 },
				truck: { consumptionBaseKm: 100, consumptionLiters: 7 },
			},
			prices: [22000, 20000].map((price, i) => ({
				id: i + 1,
				fuelType: "Xăng E10",
				region: "region1" as const,
				effectiveDate: days[i === 0 ? 10 : 0].date,
				price,
				source: "",
			})),
		});
		vi.spyOn(repo, "history").mockResolvedValue({
			page: 1,
			pageSize: 20,
			count: 0,
			items: [],
			members: [],
		});
		const known = vi
			.spyOn(repo, "known")
			.mockImplementation(async (legs) =>
				legs.map((leg) =>
					leg.to === "Kho B" ? { km: 2, proof: "pAB" } : null,
				),
			);
		const estimate = vi
			.spyOn(repo, "estimate")
			.mockResolvedValue({ km: 3, proof: "pAC" });
		const save = vi
			.spyOn(repo, "save")
			.mockImplementation(async (rows) => ({ saved: rows.length }));
		const button = (selector: string) =>
			host.querySelector<HTMLButtonElement>(selector);
		const submit = () => button(".fuel-calculator-footer .primary");
		vi.stubGlobal("localStorage", { getItem: () => "2026-12-01/2026-12-23" });
		vi.useFakeTimers();
		try {
			await act(async () =>
				root.render(<SalesFuelPage user={personal ? user : undefined} />),
			);
			if (!personal) await chooseEmployee(host, member.code);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(250);
			});
			expect(known).toHaveBeenCalledTimes(1);
			expect(known.mock.calls[0][0]).toHaveLength(2);
			expect(estimate).not.toHaveBeenCalled();
			expect(submit()?.disabled).toBe(false);
			expect(submit()?.textContent).toContain("Lưu 22 ngày đã tính");
			expect(host.querySelector(".sales-distance-warnings")).toBeNull();
			expect(host.textContent).toContain("Chờ tính");
			const refresh = button('[aria-label^="Tra lại km"]');
			if (personal) {
				expect(refresh).toBeNull();
				expect(
					host.querySelectorAll(".sales-leg input[readonly]"),
				).toHaveLength(23);
				estimate.mockRejectedValueOnce(new Error("VietMap phản hồi quá lâu."));
				await act(async () => button(".fuel-update-distance")?.click());
				expect(host.querySelectorAll(".sales-issue-link")).toHaveLength(1);
				expect(submit()?.disabled).toBe(false);
			} else {
				estimate.mockRejectedValueOnce(new Error("Lỗi kết nối."));
				await act(async () => refresh?.click());
				expect(host.textContent).toContain(
					"01/12/2026 · Chặng 1 (A → B) · Lỗi kết nối. Vẫn giữ số km cũ.",
				);
				await act(async () => refresh?.click());
				expect(estimate).toHaveBeenCalledWith(
					expect.objectContaining({ to: "Kho B" }),
					true,
				);
			}
			await act(async () => submit()?.click());
			const rows = save.mock.calls[0][0];
			expect(rows.map((row) => row.date)).toEqual(
				days.filter((_, i) => i !== 1).map((d) => d.date),
			);
			expect(rows.every((row) => row.distanceKm === (personal ? 2 : 3))).toBe(
				true,
			);
			if (personal) {
				expect(rows.every((row) => row.proofs?.[0] === "pAB")).toBe(true);
				expect(rows[0].totalFee).toBe(1000);
				expect(rows[21].totalFee).toBe(1100);
			}
			expect(submit()?.disabled).toBe(true);
			expect(host.querySelectorAll(".sales-leg")).toHaveLength(1);
			if (!personal) {
				expect(host.querySelector(".sales-distance-warnings")).toBeNull();
				estimate.mockRejectedValueOnce(new Error("VietMap phản hồi quá lâu."));
				await act(async () => button(".fuel-update-distance")?.click());
			}
			expect(host.querySelector(".sales-issue-link")?.textContent).toContain(
				"02/12/2026 · Chặng 1 (A → B) · VietMap phản hồi quá lâu.",
			);
			await act(async () => button(".fuel-update-distance")?.click());
			expect(host.querySelector(".sales-distance-warnings")).toBeNull();
			await act(async () => submit()?.click());
			expect(save.mock.calls[1][0]).toHaveLength(1);
			expect(save.mock.calls[1][0][0].date).toBe(days[1].date);
			if (personal) expect(save.mock.calls[1][0][0].proofs).toEqual(["pAC"]);
		} finally {
			await act(async () => root.unmount());
			host.remove();
			vi.useRealTimers();
		}
	},
);

async function chooseEmployee(host: HTMLElement, code: string) {
	const input = host.querySelector<HTMLInputElement>(
		'.fuel-period-fields [role="combobox"]',
	);
	if (!input) throw new Error("Thiếu ô tìm nhân viên");
	await act(async () => input.click());
	const option = Array.from(
		document.querySelectorAll<HTMLButtonElement>(
			'[aria-label="Nhân viên kinh doanh"] [role="option"]',
		),
	).find((row) => row.querySelector("small")?.textContent === code);
	if (!option) throw new Error("Thiếu lựa chọn nhân viên");
	await act(async () => option.click());
}

it("tìm theo tên không dấu và mã CRM, chỉ đổi nhân viên sau khi xác nhận", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const change = vi.fn();
	const members = [
		{ name: "Đỗ Văn An", code: "KD01" },
		{ name: "Đỗ Văn An", code: "KD02" },
		{ name: "Trần Minh", code: "NV03" },
	];
	try {
		await act(async () =>
			root.render(
				<SalesEmployeePicker
					id="picker"
					members={members}
					code="NV03"
					disabled={false}
					onChange={change}
				/>,
			),
		);
		const input = host.querySelector("input");
		if (!input) throw new Error("Thiếu ô tìm nhân viên");
		const type = (text: string) =>
			act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLInputElement.prototype,
					"value",
				)?.set?.call(input, text);
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
		const key = (key: string) =>
			act(async () => {
				input.dispatchEvent(
					new KeyboardEvent("keydown", { key, bubbles: true }),
				);
			});
		await act(async () => input.focus());
		await type("không khớp");
		expect(document.querySelector('[role="listbox"]')?.textContent).toContain(
			"Không tìm thấy nhân viên",
		);
		await key("Escape");
		expect(input.value).toBe("Trần Minh · NV03");
		await type("kd02");
		expect(document.querySelectorAll('[role="option"]')).toHaveLength(1);
		await act(async () => input.blur());
		expect(input.value).toBe("Trần Minh · NV03");
		expect(change).not.toHaveBeenCalled();
		await act(async () => input.focus());
		await type("an DO kd");
		expect(document.querySelectorAll('[role="option"]')).toHaveLength(2);
		await key("ArrowDown");
		await key("Enter");
		expect(change).toHaveBeenCalledExactlyOnceWith("KD02");
		expect(input.getAttribute("aria-expanded")).toBe("false");
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

async function choose(host: HTMLElement, selector: string, value: string) {
	const select = host.querySelector<HTMLSelectElement>(selector);
	if (!select) throw new Error(selector);
	await act(async () => {
		select.value = value;
		select.dispatchEvent(new Event("change", { bubbles: true }));
	});
}
it("xem trước file trên thẻ CRM và chỉ nhập sau khi xác nhận", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const list = vi.spyOn(crmRepository, "list").mockResolvedValue({
		count: 0,
		page: 1,
		pageSize: 50,
		items: [],
		members: [],
		lastImport: null,
	});
	vi.spyOn(crmRepository, "preview").mockImplementation(
		async (fileName, rows) => ({
			fileName,
			rows: rows.map((r, i) => ({
				...r,
				status: i === 1 ? "duplicate" : "ready",
			})),
		}),
	);
	const save = vi
		.spyOn(crmRepository, "import")
		.mockResolvedValue({ added: 2, duplicates: 1 });
	try {
		await act(async () => root.render(<CrmPage />));
		const file = host.querySelector("input[type=file]");
		if (!file) throw new Error("input file");
		Object.defineProperty(file, "files", { value: [new File([], "CRM.xlsx")] });
		await act(async () => {
			file.dispatchEvent(new Event("change", { bubbles: true }));
		});
		const preview = document.querySelector(".crm-preview-table");
		expect(preview?.querySelectorAll("tbody tr")).toHaveLength(3);
		expect(
			Array.from(
				preview?.querySelectorAll("th") ?? [],
				(cell) => cell.textContent,
			),
		).toEqual([
			"Dòng",
			"Ngày",
			"Mã CRM",
			"Nhân viên",
			"Tên hoạt động",
			"Check-in",
			"Địa chỉ check-in",
			"Trạng thái",
		]);
		expect(preview?.querySelector("td.crm-activity")?.textContent).toBe(
			"Thăm khách hàng",
		);
		expect(preview?.querySelector("td.crm-time")?.textContent).toBe("10:00:00");
		expect(preview?.querySelector("td.crm-address")?.textContent).toBe("B");
		expect(save).not.toHaveBeenCalled();
		const button = Array.from(document.querySelectorAll("button")).find((b) =>
			b.textContent?.includes("Xác nhận nhập 2 dòng"),
		);
		expect(button).toBeDefined();
		list.mockImplementation(async () => {
			const items = save.mock.calls[0][0].rows
				.filter((row) => row.status === "ready")
				.map((row, i) => ({ ...row, id: i + 1 }));
			return {
				items,
				count: items.length,
				page: 1,
				pageSize: 50,
				members: [],
				lastImport: null,
			};
		});
		await act(async () => button?.click());
		expect(save).toHaveBeenCalledOnce();
		expect(host.textContent).toContain("Đã nhập 2");
		const table = host.querySelector<HTMLTableElement>(".crm-table");
		expect(table?.rows[0].cells[3].textContent).toBe("Tên hoạt động");
		expect(table?.rows[1].cells[3].textContent).toBe("Thăm khách hàng");
		expect(table?.rows[2].cells[3].textContent).toBe("—");
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
