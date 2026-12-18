import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { entryRepository } from "../src/domain/entries/entry.repository";
import { EntriesPage } from "../src/features/entries/EntriesPage";
import { LocationInput } from "../src/features/fuel/FuelLocationInput";
import { SalesEmployeePicker } from "../src/features/sales-fuel/SalesEmployeePicker";

vi.mock("../src/shared/ui/MobileSearchField", async (original) => ({
	...(await original<typeof import("../src/shared/ui/MobileSearchField")>()),
	useMobileSearch: () => true,
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
	// jsdom chưa có hai phương thức hộp thoại gốc của trình duyệt.
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
	Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
	vi.restoreAllMocks();
});

function find(selector: string) {
	const node = container.querySelector<HTMLElement>(selector);
	if (!node) throw new Error(selector);
	return node;
}
const tap = (selector: string) => act(async () => find(selector).click());
async function search(value: string) {
	await tap(".mobile-search-trigger");
	const input = find(".mobile-search input");
	expect(document.activeElement).toBe(input);
	await act(async () => {
		Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
	return input;
}

it("tìm nhân viên kinh doanh bằng tên và mã CRM trên điện thoại", async () => {
	const change = vi.fn();
	await act(async () =>
		root.render(
			<SalesEmployeePicker
				id="picker"
				code="KD01"
				disabled={false}
				members={[
					{ name: "An", code: "KD01" },
					{ name: "Đỗ Minh", code: "NV03" },
				]}
				onChange={change}
			/>,
		),
	);
	await search("do nv03");
	expect(find(".mobile-search-results").textContent).toContain("Đỗ Minh");
	await tap(".mobile-search-results button");
	expect(change).toHaveBeenCalledWith("NV03");
	await search("abc");
	expect(find(".mobile-search-results").textContent).toContain(
		"Không tìm thấy nhân viên",
	);
	await tap(".mobile-search-head button");
	await search("");
	expect(find(".mobile-search-footer").textContent).toContain(
		"Bỏ chọn nhân viên",
	);
	await tap(".mobile-search-footer button");
	expect(change).toHaveBeenLastCalledWith("");
});

it("chỉ đổi điểm khi chọn gợi ý hoặc xác nhận địa chỉ nhập tay", async () => {
	const point = {
		id: 2,
		type: "customer" as const,
		name: "Bệnh viện A",
		address: "12 Đường Láng",
		deliveryPoint: "",
	};
	const change = vi.fn();
	await act(async () =>
		root.render(
			<LocationInput
				point="B"
				value="Điểm cũ"
				placeholder=""
				locations={[point]}
				onChange={change}
			/>,
		),
	);
	await search("benh lang");
	await tap('[aria-label="Hủy tìm kiếm"]');
	expect(change).not.toHaveBeenCalled();
	await search("benh lang");
	await tap(".mobile-search-results button");
	expect(change).toHaveBeenCalledWith(
		"Bệnh viện A, 12 Đường Láng",
		true,
		point,
	);
	await search("25 Hàng Đào");
	await tap(".mobile-search-footer button");
	expect(change).toHaveBeenLastCalledWith("25 Hàng Đào", false, undefined);
});

it("tìm khách bằng mã và tỉnh không dấu, hủy tìm lại vẫn giữ khách và đơn MISA", async () => {
	const customer = {
		id: 1,
		name: "Trạm y tế A",
		customerCode: "KH123",
		provinceCity: "Hà Nội",
	};
	vi.spyOn(entryRepository, "list").mockResolvedValue({
		items: [],
		count: 0,
		total: 0,
		scope: "all",
	});
	vi.spyOn(entryRepository, "formOptions").mockResolvedValue({
		currentUserId: 1,
		currentUserName: "Admin",
		isAdmin: true,
		customers: [customer],
		carriers: [],
		employees: [],
	});
	vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({ items: [] });
	const context = vi
		.spyOn(entryRepository, "customerContext")
		.mockResolvedValue({
			customer: { ...customer, address: "", recipient: "" },
			carriers: [],
			recipients: [],
			defaultCarrierId: null,
		});
	await act(async () => root.render(<EntriesPage />));
	await tap(".entry-create-actions button");
	await search("noi kh123");
	await tap(".mobile-search-results button");
	expect(context).toHaveBeenCalledWith(1);
	const input = await search("khác");
	await act(async () => {
		input.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(container.querySelector(".mobile-search")).toBeNull();
	expect(find(".mobile-search-trigger").textContent).toContain(customer.name);
	expect(find(".entry-misa-orders").textContent).toContain(customer.name);
	expect(context).toHaveBeenCalledTimes(1);
});
