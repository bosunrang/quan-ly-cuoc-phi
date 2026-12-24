import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type EntryFormOptions,
	emptyEntryInput,
} from "../src/domain/entries/entry.model";
import { entryRepository } from "../src/domain/entries/entry.repository";
import { EntryDialog } from "../src/features/entries/components/EntryDialog";
import { EntriesPage } from "../src/features/entries/EntriesPage";
import { ApiError } from "../src/shared/api/client";

const options: EntryFormOptions = {
	currentUserId: 1,
	currentUserName: "Admin",
	isAdmin: true,
	customers: [
		{ id: 1, name: "Trạm y tế A", customerCode: "A", provinceCity: "Hà Nội" },
	],
	carriers: [],
	employees: [{ id: 1, name: "Nhân viên A", userId: 1 }],
};
let root: Root;
let container: HTMLDivElement;
const button = (text: string) => {
	const found = [...container.querySelectorAll("button")].find(
		(item) => item.textContent?.trim() === text,
	);
	if (!found) throw new Error(`Không tìm thấy nút ${text}`);
	return found;
};
const labels = () =>
	[...container.querySelectorAll("label")].map((item) => item.textContent);

beforeEach(() => {
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	vi.spyOn(entryRepository, "list").mockResolvedValue({
		items: [],
		count: 0,
		total: 0,
		scope: "all",
	});
	vi.spyOn(entryRepository, "formOptions").mockResolvedValue(options);
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	vi.restoreAllMocks();
});

describe("chi tiết chênh lệch cước", () => {
	const base = {
		...emptyEntryInput("2026-10-26"),
		customer: "Trạm y tế A",
		carrier: "Anh Dũng",
		spec: "Thùng lớn",
		quantity: 2,
		standardTransportFee: 50_000,
		transportFee: 100_000,
		totalFee: 100_000,
		createdBy: 1,
		createdByName: "Admin",
		canEdit: false,
		canDelete: false,
		createdAt: "",
		updatedAt: "",
		generalNote: "Ghi chú khác",
	};
	it("đổi nhãn khi mở bảng đầy đủ và giữ chi tiết phiếu khi thu gọn", async () => {
		vi.mocked(entryRepository.list).mockResolvedValue({
			items: [{ ...base, id: 1 }],
			count: 1,
			total: base.totalFee,
			scope: "all",
		});
		await act(async () => root.render(createElement(EntriesPage)));
		const cards = container.querySelector<HTMLElement>(
			".mobile-record-results",
		);
		const details = cards?.querySelector("details");
		const toggle = button("Bảng đầy đủ");
		const table = document.getElementById(
			toggle.getAttribute("aria-controls") ?? "",
		);
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(cards?.hidden).toBe(false);
		await act(async () => details?.querySelector("summary")?.click());
		await act(async () => toggle.click());
		expect(button("Bảng thu gọn").getAttribute("aria-expanded")).toBe("true");
		expect(cards?.hidden).toBe(true);
		expect(table?.classList.contains("is-mobile-visible")).toBe(true);
		await act(async () => button("Bảng thu gọn").click());
		expect(button("Bảng đầy đủ").getAttribute("aria-expanded")).toBe("false");
		expect(table?.classList.contains("is-mobile-visible")).toBe(false);
		expect(cards?.hidden).toBe(false);
		expect(details?.open).toBe(true);
	});
	it("đối chiếu cước và phí cổng, giữ phí cũ trong chi tiết phiếu", async () => {
		vi.mocked(entryRepository.list).mockResolvedValue({
			items: [
				{ ...base, id: 1, gateFee: 5000, otherFee: 9000, totalFee: 114000 },
			],
			count: 1,
			total: 114000,
			shippingTotal: 105000,
			scope: "all",
		});
		await act(async () => root.render(createElement(EntriesPage)));
		expect(
			container.querySelector(".entry-overview article:nth-child(2) strong")
				?.textContent,
		).toBe("105.000");
		expect(
			container.querySelector(".mobile-record-card summary > strong")
				?.textContent,
		).toMatch(/105\.000$/);
		expect(
			Array.from(
				container.querySelectorAll(".mobile-record-detail .entry-money"),
				(cell) => cell.textContent,
			),
		).toEqual(["100.000", "5.000", "9.000"]);
	});
	it("xóa phiếu duy nhất trên trang 2 thì trở lại trang 1 và giữ bộ lọc nhân viên", async () => {
		const first = { ...base, id: 1, customer: "Khách trang đầu" };
		const last = { ...base, id: 26, customer: "Khách trang cuối" };
		let count = 26;
		const list = vi
			.mocked(entryRepository.list)
			.mockImplementation(async (filters = {}) => ({
				items: filters.offset === "25" ? (count === 26 ? [last] : []) : [first],
				count,
				total: 100000,
				scope: "all",
			}));
		vi.spyOn(entryRepository, "remove").mockImplementation(async () => {
			count--;
			return { ok: true };
		});
		await act(async () => root.render(createElement(EntriesPage)));
		const filter = container.querySelector("select");
		if (!filter) throw new Error("Thiếu bộ lọc nhân viên");
		await act(async () => {
			filter.value = "1";
			filter.dispatchEvent(new Event("change", { bubbles: true }));
		});
		const click = (selector: string) =>
			act(async () =>
				container.querySelector<HTMLButtonElement>(selector)?.click(),
			);
		await click('button[aria-label="Trang sau"]');
		expect(container.textContent).toContain(last.customer);
		await click('table button[aria-label="Xóa phiếu"]');
		await act(async () => button("Xóa").click());
		expect(list).toHaveBeenLastCalledWith(
			expect.objectContaining({ offset: "0", employeeId: "1" }),
		);
		expect(container.textContent).toContain(first.customer);
		expect(container.textContent).not.toContain(last.customer);
	});
	it.each([
		["all", 2, true],
		["own", 1, true],
		["own", 2, false],
	] as const)(
		"quyền sửa lý do với phạm vi %s và người tạo %s",
		async (scope, createdBy, allowed) => {
			const entry = {
				...base,
				id: 9,
				createdBy,
				transportFee: 120_000,
				rateVarianceNote: "Lý do cũ",
			};
			vi.mocked(entryRepository.list).mockResolvedValue({
				items: [entry],
				count: 1,
				total: 120_000,
				scope,
			});
			const update = vi
				.spyOn(entryRepository, "updateVarianceNote")
				.mockResolvedValue({
					rateVarianceNote: "Lý do mới",
					updatedAt: "2026-12-13T09:00:00Z",
				});
			await act(async () => root.render(createElement(EntriesPage)));
			await act(async () =>
				container
					.querySelector<HTMLButtonElement>("table .entry-money button")
					?.click(),
			);
			expect(container.textContent).toContain("Lý do cũ");
			if (!allowed) {
				expect(container.textContent).not.toContain("Sửa lý do");
				return;
			}
			await act(async () => button("Sửa lý do").click());
			expect(button("Lưu lý do").disabled).toBe(true);
			const input = container.querySelector("textarea");
			expect(input?.value).toBe("Lý do cũ");
			const typeNote = async (text: string) =>
				act(async () => {
					Object.getOwnPropertyDescriptor(
						HTMLTextAreaElement.prototype,
						"value",
					)?.set?.call(input, text);
					input?.dispatchEvent(new Event("input", { bubbles: true }));
				});
			await typeNote("   ");
			expect(button("Lưu lý do").disabled).toBe(true);
			await typeNote(" Lý do mới ");
			await act(async () => button("Lưu lý do").click());
			expect(update).toHaveBeenCalledWith(entry, "Lý do mới");
			expect(
				container.querySelector(".entry-rate-reason")?.textContent,
			).toContain("Lý do mới");
			expect(document.activeElement).toBe(button("Sửa lý do"));
		},
	);
	it("mở đúng lý do từng phiếu, tính theo số lượng và bỏ qua cước bằng giá hoặc chưa có giá", async () => {
		vi.mocked(entryRepository.list).mockResolvedValue({
			items: [
				{
					...base,
					id: 1,
					transportFee: 120_000,
					totalFee: 120_000,
					rateVarianceNote: "Thùng cồng kềnh",
				},
				{ ...base, id: 2, transportFee: 95_000, totalFee: 95_000 },
				{ ...base, id: 3 },
				{ ...base, id: 4, standardTransportFee: null },
			],
			count: 4,
			total: 415_000,
			scope: "all",
		});
		await act(async () => root.render(createElement(EntriesPage)));
		const links = container.querySelectorAll<HTMLButtonElement>(
			"table .entry-money button",
		);
		expect(links).toHaveLength(2);
		expect(
			container.querySelectorAll(".mobile-record-detail .entry-money button"),
		).toHaveLength(2);
		const drawer = () =>
			container.querySelector('.dialog-drawer [role="dialog"]');
		await act(async () => links[0].click());
		expect(drawer()?.textContent).toContain("Thùng cồng kềnh");
		expect(
			Array.from(
				drawer()?.querySelectorAll(".entry-rate-details dd") ?? [],
				(cell) => cell.textContent,
			).slice(-3),
		).toEqual(["50.000 × 2", "100.000", "120.000"]);
		expect(
			drawer()?.querySelector(".entry-rate-summary strong")?.textContent,
		).toBe("+20.000");
		expect(drawer()?.textContent).not.toContain("Ghi chú khác");
		await act(async () =>
			document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
		);
		expect(drawer()).toBeNull();
		await act(async () => links[1].click());
		expect(
			drawer()?.querySelector(".entry-rate-summary strong")?.textContent,
		).toBe("−5.000");
		expect(drawer()?.textContent).toContain("Chưa ghi lý do.");
		await act(async () => button("Đóng").click());
		expect(drawer()).toBeNull();
	});
});

describe("hai hình thức giao hàng", () => {
	it("giới hạn gợi ý khách theo thân phiếu giao trực tiếp và chỉ đóng gợi ý khi bấm Esc", async () => {
		await act(async () => root.render(createElement(EntriesPage)));
		await act(async () => button("Giao trực tiếp").click());
		const input = container.querySelector<HTMLInputElement>(
			".entry-customer-picker input",
		);
		const body = container.querySelector(".entry-dialog .dialog-body");
		if (!input || !body) throw new Error("Thiếu ô khách hàng trên phiếu");
		vi.spyOn(body, "getBoundingClientRect").mockReturnValue(
			new DOMRect(0, 100, 900, 320),
		);
		const anchor = vi
			.spyOn(input, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(24, 216, 840, 36));
		await act(async () => input.focus());
		const menu = container.querySelector<HTMLElement>(
			".entry-customer-options",
		);
		if (!menu) throw new Error("Thiếu danh sách gợi ý");
		expect(menu.style.width).toBe("840px");
		expect(menu.style.top).toBe("252px");
		expect(menu.style.maxHeight).toContain("168px");
		Object.defineProperty(menu, "offsetHeight", { value: 168 });
		anchor.mockReturnValue(new DOMRect(24, 330, 840, 36));
		await act(async () => {
			body.dispatchEvent(new Event("scroll"));
		});
		expect(menu.style.top).toBe("auto");
		expect(menu.style.bottom).toBe(`${window.innerHeight - 330}px`);
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(menu.isConnected).toBe(false);
		expect(document.activeElement).toBe(input);
	});

	it("chọn hết tên khi tìm lại khách hàng, giữ khách đã chọn cho đến khi gõ đè", async () => {
		vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({ items: [] });
		vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
			customer: { id: 1, name: "Trạm y tế A", recipient: "", address: "" },
			carriers: [],
			recipients: [],
			defaultCarrierId: null,
		});
		await act(async () => root.render(createElement(EntriesPage)));
		await act(async () => button("Gửi nhà xe").click());
		const input = container.querySelector<HTMLInputElement>(
			".entry-customer-picker input",
		);
		if (!input) throw new Error("Thiếu ô tìm khách hàng");
		const selected = () =>
			input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);
		await act(async () => input.focus());
		const option = container.querySelector<HTMLButtonElement>(
			".entry-customer-option",
		);
		if (!option) throw new Error("Thiếu gợi ý khách hàng");
		await act(async () => option.click());
		await act(async () => input.click());
		expect(selected()).toBe("Trạm y tế A · Hà Nội");
		expect(container.querySelector(".entry-customer-option")).not.toBeNull();
		expect(container.querySelector(".entry-misa-orders")).not.toBeNull();
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(input, "sai tên");
			input.dispatchEvent(new Event("input", { bubbles: true }));
		});
		expect(container.querySelector(".entry-misa-orders")).toBeNull();
		expect(container.querySelector(".entry-customer-empty")).not.toBeNull();
		await act(async () => input.click());
		expect(selected()).toBe("sai tên");
		await act(async () => input.blur());
		input.setSelectionRange(0, 0);
		await act(async () => input.focus());
		expect(selected()).toBe("sai tên");
	});
	it("phiếu đã đổi thì tải lại danh sách, giữ ô đang nhập và không báo trùng", async () => {
		const entry = {
			...emptyEntryInput("2026-11-18", "direct"),
			id: 7,
			customerId: 1,
			customer: "Trạm y tế A",
			employeeId: 1,
			note: "Hàng cũ",
			canEdit: true,
			canDelete: true,
			standardTransportFee: null,
			totalFee: 0,
			createdBy: 1,
			createdByName: "Admin",
			createdAt: "2026-11-18T08:00:00.000Z",
			updatedAt: "2026-11-18T08:01:00.000Z",
		};
		const list = { items: [entry], count: 1, total: 0, scope: "all" as const };
		vi.mocked(entryRepository.list)
			.mockResolvedValueOnce(list)
			.mockResolvedValue({
				...list,
				items: [
					{
						...entry,
						note: "Hàng đã cập nhật",
						updatedAt: "2026-11-18T08:02:00.000Z",
					},
				],
			});
		vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
			customer: { id: 1, name: "Trạm y tế A", recipient: "", address: "" },
			carriers: [],
			recipients: [],
			defaultCarrierId: null,
		});
		vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({ items: [] });
		const write = vi
			.spyOn(entryRepository, "update")
			.mockRejectedValue(
				new ApiError("Phiếu đã thay đổi.", 409, "ENTRY_CHANGED"),
			);
		await act(async () => root.render(createElement(EntriesPage)));
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'table button[aria-label="Sửa phiếu"]',
				)
				?.click(),
		);
		const product = container.querySelector<HTMLTextAreaElement>(
			".entry-product-textarea",
		);
		if (!product) throw new Error("Thiếu ô sản phẩm");
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLTextAreaElement.prototype,
				"value",
			)?.set?.call(product, "Hàng đang nhập");
			product.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await act(async () => {
			container
				.querySelector("form")
				?.dispatchEvent(
					new Event("submit", { bubbles: true, cancelable: true }),
				);
		});
		expect(write).toHaveBeenCalledWith(
			entry,
			expect.objectContaining({ note: "Hàng đang nhập" }),
		);
		expect(container.querySelector("table")?.textContent).toContain(
			"Hàng đã cập nhật",
		);
		expect(container.querySelector("form")?.textContent).toContain(
			"Phiếu đã thay đổi.",
		);
		expect(container.textContent).not.toContain("Lý do nhập trùng");
		expect(product.value).toBe("Hàng đang nhập");
	});
	it("khi người khác vừa dùng đơn MISA, tải lại đơn đã khóa và cho chọn đơn khác", async () => {
		vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({
			items: [
				{
					documentDate: "2026-11-16",
					documentCode: "",
					used: true,
					usedOn: "2026-11-18",
					items: [],
					totalQuantity: 10,
					note: "Hàng đã dùng",
				},
				{
					documentDate: "2026-11-15",
					documentCode: "",
					used: false,
					usedOn: null,
					items: [],
					totalQuantity: 20,
					note: "Hàng chưa dùng",
				},
			],
		});
		vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
			customer: { id: 1, name: "Trạm y tế A", recipient: "", address: "" },
			carriers: [],
			recipients: [],
			defaultCarrierId: null,
		});
		const save = vi
			.fn()
			.mockRejectedValueOnce(
				new ApiError(
					"Đơn MISA đã được dùng. Vui lòng chọn đơn khác.",
					409,
					"MISA_ORDER_USED",
				),
			)
			.mockResolvedValue(undefined);
		await act(async () =>
			root.render(
				createElement(EntryDialog, {
					editingId: 7,
					formOptions: options,
					onSave: save,
					onClose: vi.fn(),
					initial: {
						...emptyEntryInput("2026-11-18"),
						deliveryMethod: "direct",
						customerId: 1,
						customer: "Trạm y tế A",
						employeeId: 1,
						note: "Hàng đã dùng",
						misaDocumentDate: "2026-11-16",
					},
				}),
			),
		);
		const submit = async () =>
			act(async () => {
				container
					.querySelector("form")
					?.dispatchEvent(
						new Event("submit", { bubbles: true, cancelable: true }),
					);
			});
		await submit();
		expect(container.textContent).toContain("Đơn MISA đã được dùng.");
		expect(
			container.querySelector<HTMLTextAreaElement>(".entry-product-textarea")
				?.value,
		).toBe("");
		const choices = container.querySelectorAll<HTMLButtonElement>(
			".entry-misa-orders button",
		);
		expect(choices[0].disabled).toBe(true);
		expect(labels().some((label) => label?.includes("Lý do nhập trùng"))).toBe(
			false,
		);
		await act(async () => choices[1].click());
		await submit();
		expect(save).toHaveBeenCalledTimes(2);
		expect(save).toHaveBeenLastCalledWith(
			expect.objectContaining({ misaDocumentDate: "2026-11-15" }),
		);
	});
	it.each(["carrier", "direct"] as const)(
		"khóa đơn MISA đã dùng, ghi ngày gửi và chỉ cho chọn đơn chưa dùng khi giao %s",
		async (deliveryMethod) => {
			const orders = vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({
				items: [
					{
						documentDate: "2026-11-16",
						documentCode: "",
						used: true,
						usedOn: "2026-11-17",
						items: [{ productName: "Hàng đã gửi", quantity: 10 }],
						totalQuantity: 10,
						note: "10 Hàng đã gửi",
					},
					{
						documentDate: "2026-11-15",
						documentCode: "",
						used: false,
						usedOn: null,
						items: [{ productName: "Hàng chưa gửi", quantity: 20 }],
						totalQuantity: 20,
						note: "20 Hàng chưa gửi",
					},
				],
			});
			vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
				customer: { id: 1, name: "Trạm y tế A", recipient: "", address: "" },
				carriers: [],
				recipients: [],
				defaultCarrierId: null,
			});
			const save = vi.fn().mockResolvedValue(undefined);
			await act(async () =>
				root.render(
					createElement(EntryDialog, {
						editingId: 7,
						formOptions: options,
						onSave: save,
						onClose: vi.fn(),
						initial: {
							...emptyEntryInput("2026-11-18"),
							deliveryMethod,
							customerId: 1,
							customer: "Trạm y tế A",
							employeeId: 1,
							carrier: "Nhà xe A",
							spec: "Tất cả",
							billStatus: "Không bill",
							note: "Hàng nhập tay",
						},
					}),
				),
			);
			expect(orders).toHaveBeenCalledWith(1, "2026-11-18", 7);
			const choices = container.querySelectorAll<HTMLButtonElement>(
				".entry-misa-orders button",
			);
			expect(choices).toHaveLength(2);
			expect(choices[0].disabled).toBe(true);
			expect(choices[0].textContent).toContain(
				"Đã được dùng · gửi ngày 17/11/2026",
			);
			expect(choices[1].disabled).toBe(false);
			await act(async () => choices[0].click());
			expect(
				container.querySelector<HTMLTextAreaElement>(".entry-product-textarea")
					?.value,
			).toBe("Hàng nhập tay");
			await act(async () => choices[1].click());
			expect(
				container.querySelector<HTMLTextAreaElement>(".entry-product-textarea")
					?.value,
			).toBe("20 Hàng chưa gửi");
			await act(async () => {
				container
					.querySelector("form")
					?.dispatchEvent(
						new Event("submit", { bubbles: true, cancelable: true }),
					);
			});
			expect(save).toHaveBeenCalledWith(
				expect.objectContaining({
					misaDocumentDate: "2026-11-15",
					note: "20 Hàng chưa gửi",
				}),
			);
		},
	);
	it.each([
		{ unitFee: 40_000, direction: "thấp hơn", note: "Nhà xe giảm giá" },
		{ unitFee: 60_000, direction: "cao hơn", note: "Giao hàng gấp" },
		{ unitFee: 0, direction: "thấp hơn", note: "Nhà xe miễn cước" },
		{ unitFee: 50_000, direction: "", note: "" },
	])(
		"yêu cầu lý do khi đơn giá $unitFee chênh lệch với giá chuẩn theo số lượng",
		async ({ unitFee, direction, note }) => {
			vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({ items: [] });
			vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
				customer: { id: 1, name: "Trạm y tế A", recipient: "", address: "" },
				carriers: [{ id: 2, name: "Nhà xe A" }],
				recipients: [],
				defaultCarrierId: 2,
			});
			vi.spyOn(entryRepository, "rates").mockResolvedValue({
				items: [
					{
						id: 1,
						spec: "Thùng nhỏ",
						isDefault: false,
						transportFee: 50_000,
						gateFee: 0,
						note: "",
					},
				],
			});
			const save = vi.fn().mockResolvedValue(undefined);
			await act(async () =>
				root.render(
					createElement(EntryDialog, {
						editingId: 7,
						standardTransportFee: 50_000,
						formOptions: options,
						onSave: save,
						onClose: vi.fn(),
						initial: {
							...emptyEntryInput("2026-12-12"),
							customerId: 1,
							customer: "Trạm y tế A",
							employeeId: 1,
							carrierId: 2,
							carrier: "Nhà xe A",
							spec: "Thùng nhỏ",
							billStatus: "Có bill",
							note: "Hàng",
							quantity: 2,
							transportUnitFee: unitFee,
							transportFee: unitFee * 2,
						},
					}),
				),
			);
			expect(container.querySelector(".entry-rate-standard")?.textContent).toBe(
				"Cước chuẩn: 100.000 · Phí cổng chuẩn: 0",
			);
			const total = container.querySelector(
				".entry-fee-fields + .entry-rate-standard",
			);
			expect(total?.textContent).toBe(
				`Thành tiền cước: ${(unitFee * 2).toLocaleString("vi-VN")}`,
			);
			const submit = async () =>
				act(async () =>
					container
						.querySelector("form")
						?.dispatchEvent(
							new Event("submit", { bubbles: true, cancelable: true }),
						),
				);
			if (!direction) {
				expect(labels()).not.toContain("Lý do chênh lệch cước");
				await submit();
				expect(save).toHaveBeenCalledOnce();
				return;
			}
			expect(labels()).toContain("Lý do chênh lệch cước");
			expect(container.textContent).toContain(direction);
			if (unitFee !== 0)
				expect(container.textContent).toContain(
					"20.000. Vui lòng ghi rõ lý do.",
				);
			await submit();
			expect(save).not.toHaveBeenCalled();
			expect(container.textContent).toContain(
				"Vui lòng nhập lý do chênh lệch cước.",
			);
			const label = [...container.querySelectorAll("label")].find(
				(item) => item.textContent === "Lý do chênh lệch cước",
			);
			const textarea = container.querySelector<HTMLTextAreaElement>(
				`textarea[id="${label?.htmlFor}"]`,
			);
			if (!textarea) throw new Error("Không có ô lý do");
			await act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLTextAreaElement.prototype,
					"value",
				)?.set?.call(textarea, note);
				textarea.dispatchEvent(new Event("input", { bubbles: true }));
			});
			await submit();
			expect(save).toHaveBeenCalledWith(
				expect.objectContaining({
					rateVarianceNote: note,
					transportFee: unitFee * 2,
				}),
			);
		},
	);
	it("chuyển phiếu cũ sang giao trực tiếp và bỏ cước, nhà xe, Bill khi lưu", async () => {
		vi.spyOn(entryRepository, "misaOrders").mockResolvedValue({ items: [] });
		vi.spyOn(entryRepository, "customerContext").mockResolvedValue({
			customer: {
				id: 1,
				name: "Trạm y tế A",
				recipient: "",
				address: "Hà Nội",
			},
			carriers: [{ id: 2, name: "Giao hàng trực tiếp" }],
			recipients: [],
			defaultCarrierId: 2,
		});
		vi.spyOn(entryRepository, "rates").mockResolvedValue({ items: [] });
		const save = vi.fn().mockResolvedValue(undefined);
		await act(async () =>
			root.render(
				createElement(EntryDialog, {
					editingId: 7,
					formOptions: {
						...options,
						carriers: [{ id: 2, name: "Giao hàng trực tiếp" }],
					},
					onSave: save,
					onClose: vi.fn(),
					initial: {
						...emptyEntryInput("2026-12-12"),
						customerId: 1,
						customer: "Trạm y tế A",
						employeeId: 1,
						carrierId: 2,
						carrier: "Giao hàng trực tiếp",
						spec: "Thùng nhỏ",
						note: "Đơn cũ",
						billStatus: "Không bill",
						transportUnitFee: 50_000,
						transportFee: 50_000,
					},
				}),
			),
		);
		const method = container.querySelector<HTMLSelectElement>("select");
		expect(method).not.toBeNull();
		await act(async () => {
			if (!method) return;
			method.value = "direct";
			method.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(container.textContent).toContain("Sửa phiếu giao trực tiếp");
		expect(labels()).not.toContain("Nhà xe *");
		expect(labels()).not.toContainEqual(expect.stringMatching(/^Quy cách/));
		await act(async () =>
			container
				.querySelector("form")
				?.dispatchEvent(
					new Event("submit", { bubbles: true, cancelable: true }),
				),
		);
		expect(save).toHaveBeenCalledWith(
			expect.objectContaining({
				deliveryMethod: "direct",
				carrierId: undefined,
				spec: "Tất cả",
				carrier: "",
				transportUnitFee: 0,
				transportFee: 0,
				billStatus: "",
				note: "Đơn cũ",
			}),
		);
	});
	it("chỉ phiếu gửi nhà xe hiển thị quy cách, nhà xe, Bill và cước", async () => {
		await act(async () => root.render(createElement(EntriesPage)));
		expect(container.textContent).not.toContain("Thêm chi phí");
		await act(async () => button("Gửi nhà xe").click());
		expect(labels()).toContain("Nhà xe *");
		expect(labels()).toContain("Quy cách *");
		expect(labels()).toContain("Bill *");
		expect(labels()).toContain("Số lượng");
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('button[aria-label="Đóng"]')
				?.click(),
		);
		await act(async () => button("Giao trực tiếp").click());
		expect(container.textContent).toContain("Thêm phiếu giao trực tiếp");
		expect(labels()).not.toContainEqual(expect.stringMatching(/^Quy cách/));
		expect(labels()).not.toContain("Số lượng");
		expect(container.textContent).not.toContain(
			"Giao trực tiếp không tính cước.",
		);
		expect(labels()).not.toContain("Nhà xe *");
		expect(labels()).not.toContain("Bill *");
		expect(labels()).not.toContain("Đơn giá vận chuyển *");
		expect(container.querySelector('form input[value="Tất cả"]')).toBeNull();
		expect(container.querySelector('input[type="number"]')).toBeNull();
		expect(
			container.querySelector('.entry-delivery-options[role="listbox"]'),
		).toBeNull();
	});

	it("lưu giao trực tiếp bỏ nhà xe và các khoản phí, không cần Bill hoặc bảng giá", async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		const close = vi.fn();
		await act(async () =>
			root.render(
				createElement(EntryDialog, {
					editingId: null,
					formOptions: options,
					onSave: save,
					onClose: close,
					initial: {
						...emptyEntryInput("2026-12-12", "direct"),
						customerId: 1,
						customer: "Trạm y tế A",
						employeeId: 1,
						spec: "Thùng nhỏ",
						note: "Sản phẩm giao trực tiếp",
						quantity: 3,
					},
				}),
			),
		);
		await act(async () =>
			container
				.querySelector("form")
				?.dispatchEvent(
					new Event("submit", { bubbles: true, cancelable: true }),
				),
		);
		expect(save).toHaveBeenCalledWith(
			expect.objectContaining({
				deliveryMethod: "direct",
				spec: "Tất cả",
				customerId: 1,
				carrier: "",
				carrierId: undefined,
				billStatus: "",
				quantity: 3,
				transportFee: 0,
				transportUnitFee: 0,
				gateFee: 0,
				ticketFee: 0,
				otherFee: 0,
				saveCarrierRate: false,
			}),
		);
		expect(close).toHaveBeenCalledOnce();
	});
});
