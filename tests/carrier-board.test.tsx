import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { emptyCarrierInput } from "../src/domain/carriers/carrier.model";
import { carrierRepository } from "../src/domain/carriers/carrier.repository";
import { customerRepository } from "../src/domain/customers/customer.repository";
import { CarriersPage } from "../src/features/carriers/CarriersPage";
import { CarrierCustomerRatesDialog } from "../src/features/carriers/components/CarrierCustomerRatesDialog";
import { CarrierRateHistory } from "../src/features/carriers/components/CarrierRateHistory";

it("xem lịch sử theo đơn vị, so sánh từng khoản và giữ quy cách đang sửa khi đổi thẻ", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const carrier = {
		...emptyCarrierInput(),
		id: 5,
		name: "Nhà xe A",
		createdAt: "",
		updatedAt: "",
		assignedCustomerIds: [9],
	};
	const customer = {
		id: 9,
		customerName: "Kho B",
		customerCode: "",
		carrier: "",
		address: "",
		createdAt: "",
		updatedAt: "",
	};
	const rate = {
		id: 7,
		spec: "Thùng lớn",
		transportFee: 50000,
		gateFee: 10000,
		isDefault: false,
		note: "",
		createdAt: "",
		updatedAt: "",
	};
	vi.spyOn(carrierRepository, "listCustomerRates").mockResolvedValue({
		items: [rate],
	});
	const history = vi.spyOn(carrierRepository, "rateHistory").mockResolvedValue({
		items: [
			{
				id: 1,
				at: "2026-12-14T05:00:00Z",
				username: "admin",
				source: "entry",
				before: { ...rate, transportFee: 40000, gateFee: 0 },
				after: rate,
			},
		],
		page: 1,
		pageSize: 10,
		pageCount: 1,
		total: 1,
	});
	const click = async (selector: string) => {
		const target = container.querySelector<HTMLElement>(selector);
		if (!target) throw new Error(selector);
		await act(async () => target.click());
	};
	try {
		await act(async () =>
			root.render(
				<CarrierCustomerRatesDialog
					carrier={carrier}
					customer={customer}
					onClose={() => {}}
				/>,
			),
		);
		expect(history).not.toHaveBeenCalled();
		expect(
			container.querySelector(".carrier-rate-list > .table-title")?.textContent,
		).toBe("Bảng cước đã thiết lập");
		expect(
			container.querySelector(".carrier-rate-form > .form-title")?.textContent,
		).toBe("Thêm quy cách");
		await click('[title="Sửa mức cước"]');
		expect(
			container.querySelector(".carrier-rate-form > .form-title")?.textContent,
		).toContain(rate.spec);
		await click('[role="tab"]:last-child');
		expect(history).toHaveBeenCalledWith(5, 9, 1);
		expect(container.querySelector('button[type="submit"]')).toBeNull();
		expect(container.querySelector("summary")?.textContent).toContain("60.000");
		expect(container.querySelector(".rate-delta")?.textContent).toContain(
			"+20.000",
		);
		await click("summary");
		const detail = container.querySelector("details[open] .rate-change-detail");
		expect(
			Array.from(
				detail?.querySelectorAll("dt") ?? [],
				(cell) => cell.textContent,
			),
		).toEqual(["Cước vận chuyển", "Phí vào cổng"]);
		expect(detail?.textContent).toContain("Trước 40.000Sau 50.000");
		expect(detail?.textContent).toContain("Trước 0Sau 10.000");
		expect(detail?.textContent).toContain("Phiếu gửi hàng");
		await click('[role="tab"]:first-child');
		expect(
			container.querySelector<HTMLInputElement>(".carrier-rate-inputs input")
				?.value,
		).toBe(rate.spec);
		expect(container.querySelector('button[type="submit"]')?.textContent).toBe(
			"Cập nhật mức cước",
		);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		vi.restoreAllMocks();
	}
});

it("phân biệt giảm cước, đổi ghi chú, thêm và xóa mà không lặp trường giữ nguyên", async () => {
	const container = document.createElement("div");
	const root = createRoot(container);
	const rate = {
		spec: "Thùng lớn",
		transportFee: 70000,
		gateFee: 10000,
		isDefault: false,
		note: "",
	};
	const change = {
		at: "2026-12-14T06:44:00Z",
		username: "admin",
		source: "rates" as const,
		before: rate,
		after: rate,
	};
	vi.spyOn(carrierRepository, "rateHistory").mockResolvedValue({
		items: [
			{ ...change, id: 4, after: { ...rate, transportFee: 50000 } },
			{ ...change, id: 3, after: { ...rate, note: "Giao tận nơi" } },
			{ ...change, id: 2, before: null, source: "excel" },
			{ ...change, id: 1, after: null },
		],
		page: 1,
		pageSize: 10,
		pageCount: 1,
		total: 4,
	});
	try {
		await act(async () =>
			root.render(<CarrierRateHistory carrierId={5} customerId={9} />),
		);
		const rows = Array.from(container.querySelectorAll("details"));
		expect(
			rows.map((row) => row.querySelector(".rate-delta")?.textContent),
		).toEqual([
			"Chênh lệch -20.000",
			"Chênh lệch Không đổi",
			"Chênh lệch —",
			"Chênh lệch —",
		]);
		expect(rows[0].querySelector("dl")?.textContent).toBe(
			"Cước vận chuyểnTrước 70.000Sau 50.000",
		);
		expect(rows[1].querySelector("dl")?.textContent).toBe(
			"Ghi chúTrước —Sau Giao tận nơi",
		);
		expect(rows[2].textContent).toContain("Nhập Excel");
		expect(rows[3].textContent).toContain("Xóa");
		for (const row of rows.slice(2)) {
			expect(row.querySelector("dl")?.textContent).toBe(
				"Cước vận chuyển70.000Phí vào cổng10.000",
			);
		}
	} finally {
		await act(async () => root.unmount());
		vi.restoreAllMocks();
	}
});

it("chuyển nhà xe xóa lựa chọn cũ và bỏ qua danh sách khách trả về muộn", async () => {
	const container = document.createElement("div");
	const root = createRoot(container);
	const customer = {
		id: 1,
		customerName: "Kho A",
		customerCode: "KH1",
		carrier: "",
		address: "",
		createdAt: "",
		updatedAt: "",
	};
	const carrier = (id: number) => ({
		...emptyCarrierInput(),
		id,
		name: "Nhà xe " + id,
		createdAt: "",
		updatedAt: "",
		assignedCustomerIds: [],
	});
	const first = carrier(1),
		second = carrier(2);
	const list = {
		items: [first, second],
		activeCount: 2,
		linkCount: 0,
		unassignedCustomerCount: 1,
	};
	vi.spyOn(carrierRepository, "list")
		.mockResolvedValueOnce(list)
		.mockResolvedValue({
			...list,
			items: [{ ...second, assignedCustomerIds: [1] }, first],
		});
	vi.spyOn(customerRepository, "list").mockResolvedValue({
		items: [customer],
		count: 1,
		resultCount: 1,
		carrierCount: 0,
		addressCount: 1,
		page: 1,
		pageSize: 50,
		pageCount: 1,
	});
	let completeFirst!: () => void;
	vi.spyOn(carrierRepository, "listAssignedCustomers")
		.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					completeFirst = () =>
						resolve({ items: [{ ...customer, customerName: "Khách cũ" }] });
				}),
		)
		.mockResolvedValueOnce({ items: [] })
		.mockResolvedValue({ items: [customer] });
	const assign = vi
		.spyOn(carrierRepository, "assignCustomers")
		.mockResolvedValue({ ok: true });
	const click = (selector: string) =>
		act(async () => {
			const control = container.querySelector<HTMLElement>(selector);
			if (!control) throw new Error(selector);
			control.click();
		});
	try {
		await act(async () => root.render(<CarriersPage />));
		await click(".carrier-customer-choice input");
		await click(".carrier-choice:nth-child(2) .carrier-choice-select");
		await act(async () => completeFirst());
		expect(
			container.querySelector(".carrier-assigned-panel")?.textContent,
		).not.toContain("Khách cũ");
		expect(
			container.querySelector<HTMLInputElement>(
				".carrier-customer-choice input",
			)?.checked,
		).toBe(false);
		await click(".carrier-customer-choice input");
		await click(".carrier-selection-bar button");
		expect(assign).toHaveBeenCalledWith(2, [1]);
		expect(
			container.querySelector(".carrier-assigned-panel")?.textContent,
		).toContain("Kho A");
		expect(
			container.querySelector(".carrier-choice.is-selected")?.textContent,
		).toContain("Nhà xe 2");
		expect(
			container.querySelector<HTMLInputElement>(
				".carrier-customer-choice input",
			)?.disabled,
		).toBe(true);
	} finally {
		act(() => root.unmount());
		vi.restoreAllMocks();
	}
});
