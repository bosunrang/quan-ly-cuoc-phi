import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagedUser } from "../src/domain/users/user.model";
import { userRepository } from "../src/domain/users/user.repository";
import { UsersPage } from "../src/features/users/UsersPage";

const admin: ManagedUser = {
	id: 1,
	fullName: "Quản trị viên",
	username: "admin",
	isAdmin: true,
	isActive: true,
	mustChangePassword: false,
	pages: [],
	createdAt: "",
};
const staff: ManagedUser = {
	...admin,
	id: 2,
	fullName: "Đỗ Hồng",
	username: "do.hong",
	isAdmin: false,
	pages: ["entries", "fuel"],
};

describe("Người dùng và phân quyền", () => {
	let root: Root;
	let container: HTMLDivElement;
	const rename = vi.fn();

	beforeEach(() => {
		container = document.createElement("div");
		document.body.append(container);
		root = createRoot(container);
		vi.spyOn(userRepository, "grantablePages").mockResolvedValue([
			{ key: "entries", label: "Nhập chi phí gửi hàng", description: "" },
			{ key: "fuel", label: "Tính xăng giao hàng", description: "" },
			{
				key: "sales_fuel",
				label: "Tính xăng kinh doanh",
				description: "",
				members: [
					{ code: "KD01", name: "Hồng" },
					{ code: "KD02", name: "An" },
				],
			},
		]);
	});

	afterEach(() => {
		act(() => root.unmount());
		container.remove();
		vi.restoreAllMocks();
		rename.mockClear();
	});

	async function render(users: ManagedUser[]) {
		vi.spyOn(userRepository, "list").mockResolvedValue(users);
		await act(async () =>
			root.render(<UsersPage currentUser={admin} onRenameSelf={rename} />),
		);
	}
	function click(selector: string) {
		const button = container.querySelector<HTMLButtonElement>(selector);
		if (!button) throw new Error(selector);
		act(() => button.click());
	}
	function fill(selector: string, value: string) {
		const input = container.querySelector<HTMLInputElement>(selector);
		if (!input) throw new Error(selector);
		act(() => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(input, value);
			input.dispatchEvent(new Event("input", { bubbles: true }));
		});
	}

	it("phân trang, tìm không dấu, lọc trạng thái và xóa tìm kiếm", async () => {
		const others = Array.from({ length: 24 }, (_, i) => ({
			...staff,
			id: i + 3,
			fullName: "Nhân viên " + i,
			username: "nv" + i,
		}));
		await render([
			admin,
			staff,
			...others.map((u, i) => ({ ...u, isActive: i !== 0 })),
		]);
		expect(container.querySelectorAll("thead th")).toHaveLength(6);
		expect(container.querySelectorAll("tbody tr")).toHaveLength(25);
		click('[aria-label="Trang sau"]');
		expect(container.textContent).toContain("26–26 / 26 người dùng");
		fill('input[type="search"]', "DO HONG");
		expect(container.textContent).toContain("1–1 / 1 người dùng");
		expect(container.textContent).toContain(
			"Nhập chi phí gửi hàng, Tính xăng giao hàng",
		);
		const filter = container.querySelector("select");
		if (!filter) throw new Error("Thiếu bộ lọc");
		act(() => {
			filter.value = "locked";
			filter.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(container.textContent).toContain("Không có người dùng phù hợp");
		click('[aria-label="Xóa tìm kiếm"]');
		expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
		expect(container.querySelector("tbody")?.textContent).toContain("nv0");
		expect(
			container.querySelector('[title="Mở khóa người dùng"]'),
		).toBeTruthy();
	});

	it("chỉ sửa tên quản trị viên và không cho tự khóa hoặc xóa", async () => {
		const update = vi
			.spyOn(userRepository, "update")
			.mockResolvedValue({ ...admin, fullName: "Minh" });
		await render([admin]);
		expect(container.textContent).toContain("Đang đăng nhập");
		expect(container.querySelectorAll("tbody button")).toHaveLength(2);
		click('[title="Sửa người dùng"]');
		expect(container.querySelector('form input[type="checkbox"]')).toBeNull();
		fill('form input[type="text"]', "Minh");
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('form button[type="submit"]')
				?.click(),
		);
		expect(update).toHaveBeenCalledWith(1, { fullName: "Minh" });
		expect(rename).toHaveBeenCalledWith("Minh");
	});

	it("tạo tài khoản nhân viên với riêng thẻ xăng kinh doanh và mã CRM", async () => {
		const create = vi.spyOn(userRepository, "create").mockResolvedValue(staff);
		await render([admin]);
		click(".user-intro .primary");
		const group = container.querySelector("form fieldset");
		expect(group?.querySelector("legend")?.textContent).toBe(
			"Tính xăng nhân viên",
		);
		expect(
			Array.from(
				group?.querySelectorAll("strong") ?? [],
				(item) => item.textContent,
			),
		).toEqual(["Tính xăng giao hàng", "Tính xăng kinh doanh"]);
		fill('form input[type="text"]', "Đỗ Hồng");
		fill('form input[autocomplete="off"]', "do.hong");
		fill('form input[type="password"]', "MatKhau123");
		fill('form .field:last-child input[type="password"]', "MatKhau123");
		expect(container.querySelector('option[value="KD01"]')).toBeNull();
		click('[aria-label="Tính xăng kinh doanh"]');
		expect(
			container.querySelectorAll('form input[type="checkbox"]'),
		).toHaveLength(1);
		expect(container.textContent).not.toContain("Các thẻ khác");
		const select = container.querySelector(
			'option[value="KD01"]',
		)?.parentElement;
		if (!(select instanceof HTMLSelectElement)) throw new Error("Thiếu mã CRM");
		act(() => {
			select.value = "KD01";
			select.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('form button[type="submit"]')
				?.click(),
		);
		expect(create).toHaveBeenCalledWith({
			username: "do.hong",
			fullName: "Đỗ Hồng",
			password: "MatKhau123",
			isAdmin: false,
			pages: ["sales_fuel"],
			crmCode: "KD01",
		});
	});

	it("chọn sẵn mã CRM từ hồ sơ nhân viên khi cấp thẻ kinh doanh", async () => {
		await render([{ ...staff, profileCrmCode: "KD01" }]);
		click('[title="Sửa người dùng"]');
		expect(
			container.querySelectorAll('form input[type="checkbox"]'),
		).toHaveLength(1);
		expect(
			container.querySelector('form [aria-label="Tính xăng giao hàng"]'),
		).toBeNull();
		click('[aria-label="Tính xăng kinh doanh"]');
		const select = container.querySelector(
			'option[value="KD01"]',
		)?.parentElement;
		expect(select).toMatchObject({ value: "KD01", disabled: true });
	});

	it("cấp thẻ kinh doanh kèm mã CRM chưa liên kết", async () => {
		const update = vi.spyOn(userRepository, "update").mockResolvedValue(staff);
		await render([
			staff,
			{ ...staff, id: 3, crmCode: "KD02", pages: ["sales_fuel"] },
		]);
		click('[title="Sửa người dùng"]');
		click('[aria-label="Tính xăng kinh doanh"]');
		const select = container.querySelector<HTMLOptionElement>(
			'option[value="KD01"]',
		)?.parentElement;
		if (!(select instanceof HTMLSelectElement)) throw new Error("Thiếu mã CRM");
		expect(select.querySelector('option[value="KD02"]:disabled')).toBeTruthy();
		act(() => {
			select.value = "KD01";
			select.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('form button[type="submit"]')
				?.click(),
		);
		expect(update).toHaveBeenCalledWith(2, {
			fullName: staff.fullName,
			pages: ["sales_fuel"],
			crmCode: "KD01",
		});
	});

	it("không khóa tài khoản khi hủy xác nhận", async () => {
		const update = vi.spyOn(userRepository, "update");
		await render([admin, staff]);
		click('[title="Khóa người dùng"]');
		expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
			"Đỗ Hồng",
		);
		click('form [aria-label="Đóng"]');
		expect(update).not.toHaveBeenCalled();
	});
});
