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
	const members = [{ code: "TK002", name: "Nguyễn An" }];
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
		expect(host.querySelector("input[list]")).toBeNull();
		change("select", "sales");
		expect(
			host.querySelector('datalist option[value="TK002"]')?.textContent,
		).toBe("Nguyễn An");
		await submit();
		expect(onSave).not.toHaveBeenCalled();
		expect(host.textContent).toContain("Vui lòng nhập mã CRM");
		change("input[list]", "tk002");
		expect(host.querySelector<HTMLInputElement>("input[list]")?.value).toBe(
			"TK002",
		);
		await submit();
		expect(onSave).toHaveBeenCalledWith({
			...initial,
			department: "sales",
			crmCode: "TK002",
			fullName: "Nguyễn An",
		});
		change("select", "delivery");
		expect(host.querySelector("input[list]")).toBeNull();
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
