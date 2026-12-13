import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { emptyCarrierInput } from "../src/domain/carriers/carrier.model";
import { carrierRepository } from "../src/domain/carriers/carrier.repository";
import { customerRepository } from "../src/domain/customers/customer.repository";
import { CarriersPage } from "../src/features/carriers/CarriersPage";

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
