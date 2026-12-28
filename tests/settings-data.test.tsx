import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { settingsRepository } from "../src/domain/settings/settings.repository";
import { SettingsDataPanel } from "../src/features/settings/SettingsDataPanel";

it("chỉ tải sao lưu khi mở, hủy đóng hộp thoại không khôi phục hoặc xóa dữ liệu", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const list = vi
		.spyOn(settingsRepository, "automaticBackups")
		.mockResolvedValue({
			enabled: true,
			items: [
				{
					fileName: "auto.sqlite",
					date: "2026-12-13",
					kind: "daily",
					time: null,
					sizeBytes: 1024,
					modifiedAt: "",
				},
			],
		});
	const restore = vi
		.spyOn(settingsRepository, "restoreAutomaticBackup")
		.mockResolvedValue({ restored: true });
	const remove = vi
		.spyOn(settingsRepository, "deleteData")
		.mockResolvedValue({ deleted: [] });
	const button = (label: string) => {
		const result = [...container.querySelectorAll("button")].find((item) =>
			item.textContent?.includes(label),
		);
		if (!result) throw new Error(label);
		return result;
	};
	const click = (label: string) => act(async () => button(label).click());
	try {
		await act(async () =>
			root.render(
				<SettingsDataPanel schemaVersion={47} showNotice={vi.fn()} />,
			),
		);
		expect(list).not.toHaveBeenCalled();
		await click("Chọn bản sao lưu");
		expect(button("Khôi phục bản này").disabled).toBe(true);
		await click("13/12/2026");
		expect(button("Khôi phục bản này").disabled).toBe(false);
		await click("Hủy");
		expect(restore).not.toHaveBeenCalled();
		await click("Xóa sạch dữ liệu");
		expect(button("Xóa dữ liệu đã chọn").disabled).toBe(true);
		await click("Tất cả dữ liệu nghiệp vụ");
		expect(button("Xóa tất cả dữ liệu").disabled).toBe(false);
		await click("Hủy");
		expect(remove).not.toHaveBeenCalled();
		await click("Xóa sạch dữ liệu");
		expect(button("Xóa dữ liệu đã chọn").disabled).toBe(true);
		await click("Xăng giao hàng");
		await click("Xóa dữ liệu đã chọn");
		expect(remove).toHaveBeenCalledWith(["fuel"]);
		await click("Xóa sạch dữ liệu");
		await click("Xăng kinh doanh");
		await click("Xóa dữ liệu đã chọn");
		expect(remove).toHaveBeenLastCalledWith(["salesFuel"]);
	} finally {
		act(() => root.unmount());
		container.remove();
		vi.restoreAllMocks();
	}
});
