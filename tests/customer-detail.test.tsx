import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toCustomerInput } from "../src/domain/customers/customer.model";
import { customerRepository } from "../src/domain/customers/customer.repository";
import { CustomersPage } from "../src/features/customers/CustomersPage";

const customer = {
	id: 12,
	customerName: "Phòng khám A",
	customerCode: "KH012",
	address: "12 Đường A",
	carrier: "An Bình",
	createdAt: "",
	updatedAt: "",
};
let root: Root;
let container: HTMLDivElement;

const click = async (selector: string) => {
	const button = container.querySelector<HTMLButtonElement>(selector);
	if (!button) throw new Error(`Thiếu nút ${selector}`);
	await act(async () => button.click());
};

beforeEach(async () => {
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	vi.spyOn(customerRepository, "list").mockResolvedValue({
		items: [customer],
		count: 1,
		resultCount: 1,
		carrierCount: 1,
		addressCount: 1,
		page: 1,
		pageSize: 50,
		pageCount: 1,
	});
	await act(async () => root.render(<CustomersPage />));
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	vi.restoreAllMocks();
});

it("một nút mở chi tiết, chuyển sang sửa trong ngăn phải và lưu đúng khách hàng", async () => {
	const update = vi
		.spyOn(customerRepository, "update")
		.mockResolvedValue(customer);
	expect(container.querySelectorAll("td.customer-actions button")).toHaveLength(
		1,
	);
	await click('button[aria-label="Xem chi tiết Phòng khám A"]');
	const detail = container.querySelector(".dialog-drawer");
	for (const value of Object.values(toCustomerInput(customer))) {
		expect(detail?.textContent).toContain(value);
	}
	expect(detail?.querySelector("input")).toBeNull();
	await click(".dialog-drawer .primary");
	const address = container.querySelector(".dialog-drawer textarea");
	if (!(address instanceof HTMLTextAreaElement))
		throw new Error("Thiếu ô địa chỉ");
	expect(address.value).toBe(customer.address);
	await act(async () => {
		Object.getOwnPropertyDescriptor(
			HTMLTextAreaElement.prototype,
			"value",
		)?.set?.call(address, "Địa chỉ mới");
		address.dispatchEvent(new Event("input", { bubbles: true }));
	});
	await click('.dialog-drawer button[type="submit"]');
	expect(update).toHaveBeenCalledWith(customer.id, {
		...toCustomerInput(customer),
		address: "Địa chỉ mới",
	});
	expect(container.querySelector(".dialog")).toBeNull();
});

it("hủy xác nhận xóa quay về chi tiết, chỉ xóa khi đã xác nhận", async () => {
	const remove = vi
		.spyOn(customerRepository, "remove")
		.mockResolvedValue({ ok: true });
	await click("td.customer-actions button");
	await click(".dialog-drawer .danger");
	await click(".dialog:not(.dialog-drawer) .secondary");
	expect(remove).not.toHaveBeenCalled();
	expect(container.querySelector(".dialog-drawer")?.textContent).toContain(
		customer.customerName,
	);
	await click(".dialog-drawer .danger");
	await click('.dialog:not(.dialog-drawer) button[type="submit"]');
	expect(remove).toHaveBeenCalledWith(customer.id);
	expect(container.querySelector(".dialog")).toBeNull();
});
