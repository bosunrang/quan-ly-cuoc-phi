import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { emptyEmployeeInput } from "../src/domain/employees/employee.model";
import { EmployeeDialog } from "../src/features/employees/components/EmployeeDialog";

it("thêm nhân viên theo bộ phận, gợi ý mã CRM và điền tên kinh doanh", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const onSave = vi.fn(async () => {});
	const initial = emptyEmployeeInput();
	const members = [
		{ code: "KD01", name: "Trần Bình" },
		{ code: "TK002", name: "Nguyễn An" },
	];
	const change = (selector: string, value: string) => {
		const field = host.querySelector<HTMLInputElement | HTMLSelectElement>(
			selector,
		);
		if (!field) throw new Error(selector);
		act(() => {
			const input = field instanceof HTMLInputElement;
			Object.getOwnPropertyDescriptor(
				input ? HTMLInputElement.prototype : HTMLSelectElement.prototype,
				"value",
			)?.set?.call(field, value);
			field.dispatchEvent(
				new Event(input ? "input" : "change", { bubbles: true }),
			);
		});
	};
	const submit = () =>
		act(async () =>
			host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
		);
	try {
		await act(async () =>
			root.render(
				<EmployeeDialog
					initial={initial}
					editingId={null}
					users={[]}
					crmMembers={members}
					onSave={onSave}
					onClose={() => {}}
				/>,
			),
		);
		expect(host.querySelector("select")?.value).toBe("delivery");
		const picker = 'input[role="combobox"]';
		expect(host.querySelector(picker)).toBeNull();
		change("select", "sales");
		await submit();
		expect(onSave).not.toHaveBeenCalled();
		expect(host.textContent).toContain("Vui lòng nhập mã CRM");
		const input = host.querySelector<HTMLInputElement>(picker);
		if (!input) throw new Error("Thiếu ô chọn mã CRM");
		const key = (key: string) =>
			act(() => {
				input.dispatchEvent(
					new KeyboardEvent("keydown", {
						key,
						bubbles: true,
						cancelable: true,
					}),
				);
			});
		const rows = () =>
			host.querySelectorAll<HTMLButtonElement>(
				'[role="listbox"] [role="option"]',
			);
		act(() => input.focus());
		expect(rows()).toHaveLength(2);
		change(picker, "nguyen an");
		expect(rows()).toHaveLength(1);
		expect(Array.from(rows()[0].children, (cell) => cell.textContent)).toEqual([
			"TK002",
			"Nguyễn An",
		]);
		act(() => rows()[0].click());
		expect(input.value).toBe("TK002");
		expect(input.getAttribute("aria-expanded")).toBe("false");
		change(picker, "kd0");
		key("Escape");
		expect(input.value).toBe("TK002");
		expect(onSave).not.toHaveBeenCalled();
		change(picker, "tk00");
		key("ArrowDown");
		expect(input.getAttribute("aria-activedescendant")).toBe(rows()[0].id);
		key("Enter");
		expect(onSave).not.toHaveBeenCalled();
		await submit();
		expect(onSave).toHaveBeenCalledWith({
			...initial,
			department: "sales",
			crmCode: "TK002",
			fullName: "Nguyễn An",
		});
		change(picker, "nv999");
		expect(rows()[0].textContent).toContain("Dùng mã mới");
		key("Enter");
		expect(input.value).toBe("NV999");
		change(picker, "tk002");
		act(() => input.blur());
		expect(input.value).toBe("TK002");
		change("select", "delivery");
		expect(host.querySelector(picker)).toBeNull();
		await submit();
		expect(onSave).toHaveBeenLastCalledWith({
			...initial,
			fullName: "Nguyễn An",
		});
	} finally {
		act(() => root.unmount());
		host.remove();
	}
});
