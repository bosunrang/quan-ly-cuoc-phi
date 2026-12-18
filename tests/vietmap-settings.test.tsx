import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { settingsRepository } from "../src/domain/settings/settings.repository";
import { VietMapSettings } from "../src/features/settings/VietMapSettings";

it("thử khóa đang dùng hoặc khóa mới mà không lưu, xóa kết quả khi sửa", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	vi.spyOn(settingsRepository, "vietMapStatus").mockResolvedValue({
		source: "saved",
	});
	const save = vi.spyOn(settingsRepository, "saveVietMapKey");
	let finish: () => void = () => {};
	const testKey = vi
		.spyOn(settingsRepository, "checkVietMapKey")
		.mockResolvedValueOnce({
			ok: false,
			message: "VietMap từ chối khóa (401).",
		})
		.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve({ ok: true });
				}),
		);
	try {
		await act(async () =>
			root.render(<VietMapSettings showNotice={() => {}} />),
		);
		const input = host.querySelector("input");
		const check = host.querySelector<HTMLButtonElement>(
			'button[type="button"]',
		);
		const submit = host.querySelector<HTMLButtonElement>(
			'button[type="submit"]',
		);
		if (!input || !check || !submit) throw new Error("Thiếu nút VietMap");
		const type = (value: string) =>
			act(async () => {
				Object.getOwnPropertyDescriptor(
					HTMLInputElement.prototype,
					"value",
				)?.set?.call(input, value);
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
		expect(testKey).not.toHaveBeenCalled();
		expect(check.textContent).toContain("Kiểm tra kết nối");
		await act(async () => check.click());
		expect(testKey).toHaveBeenCalledWith(undefined);
		expect(host.textContent).toContain("401");
		await type("  new-key  ");
		expect(host.textContent).not.toContain("401");
		await act(async () => check.click());
		expect(testKey).toHaveBeenLastCalledWith("new-key");
		expect(input.disabled && check.disabled && submit.disabled).toBe(true);
		await act(async () => finish());
		expect(input.value.trim()).toBe("new-key");
		expect(host.textContent).toContain("Kết nối thành công");
		expect(submit.disabled).toBe(false);
		await type("");
		expect(host.textContent).not.toContain("Kết nối thành công");
		expect(save).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
		host.remove();
		vi.restoreAllMocks();
	}
});

it("che khóa, cho thử lại khi lỗi và xóa nội dung ô nhập sau khi lưu", async () => {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const showNotice = vi.fn();
	vi.spyOn(settingsRepository, "vietMapStatus").mockResolvedValue({
		source: "environment",
	});
	const save = vi
		.spyOn(settingsRepository, "saveVietMapKey")
		.mockRejectedValueOnce(new Error("offline"))
		.mockResolvedValue({ source: "saved" });
	try {
		await act(async () =>
			root.render(<VietMapSettings showNotice={showNotice} />),
		);
		const input = host.querySelector("input");
		const button = host.querySelector<HTMLButtonElement>(
			'button[type="submit"]',
		);
		if (!input || !button) throw new Error("Thiếu ô nhập khóa");
		expect(input.type).toBe("password");
		expect(input.value).toBe("");
		expect(host.textContent).toContain("Dùng khóa máy chủ");
		expect(button.disabled).toBe(true);
		await act(async () => {
			Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set?.call(input, " test-vietmap ");
			input.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await act(async () => button.click());
		expect(save).toHaveBeenCalledWith("test-vietmap");
		expect(host.textContent).toContain("Không lưu được");
		expect(input.value.trim()).toBe("test-vietmap");
		await act(async () => button.click());
		expect(input.value).toBe("");
		expect(button.disabled).toBe(true);
		expect(host.textContent).toContain("Đã lưu khóa");
		expect(host.textContent).not.toContain("test-vietmap");
		expect(showNotice).toHaveBeenCalledOnce();
	} finally {
		await act(async () => root.unmount());
		host.remove();
		vi.restoreAllMocks();
	}
});
