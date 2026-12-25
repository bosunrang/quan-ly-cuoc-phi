import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog } from "../src/shared/ui/Dialog";

let root: Root;
let container: HTMLDivElement;
const close = vi.fn();
const save = vi.fn(async () => {});
function Editor({ initial = "Cũ" }: { initial?: string }) {
	const [text, setText] = useState<string | null>(null);
	return (
		<Dialog
			title="Sửa nhà xe"
			className="dialog-drawer"
			onClose={close}
			onConfirm={save}
		>
			<input
				aria-label="Tên"
				value={text ?? initial}
				onChange={(event) => setText(event.target.value)}
			/>
			<input type="checkbox" aria-label="Hoạt động" />
			<select aria-label="Vai trò" defaultValue="1">
				<option value="1">Một</option>
				<option value="2">Hai</option>
			</select>
			<button type="button" onClick={() => setText("Đã chọn")}>
				Chọn tên
			</button>
		</Dialog>
	);
}

function get<T extends HTMLElement>(selector: string) {
	const element = container.querySelector<T>(selector);
	if (!element) throw new Error(`Thiếu ${selector}`);
	return element;
}
const prompt = () => container.querySelector(".discard-dialog");
const click = (selector: string) => act(async () => get(selector).click());
const backdrop = () =>
	act(async () => {
		get(".overlay").dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true }),
		);
	});
const pressEscape = () =>
	act(async () => {
		document.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
		);
	});
const type = (value: string) =>
	act(async () => {
		const input = get<HTMLInputElement>("input");
		Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});

beforeEach(async () => {
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () => root.render(<Editor />));
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
	vi.clearAllMocks();
});

it("bấm ra nền, Tiếp tục sửa giữ nội dung, Bỏ thay đổi đóng mà không lưu", async () => {
	const input = get<HTMLInputElement>("input");
	input.focus();
	await type("Nhà xe mới");
	await backdrop();
	expect(prompt()?.textContent).toContain("Bỏ thay đổi chưa lưu?");
	expect(document.activeElement?.textContent).toBe("Tiếp tục sửa");
	const description = get(".discard-dialog form").getAttribute(
		"aria-describedby",
	);
	expect(document.getElementById(description ?? "")?.textContent).toContain(
		"bạn sẽ mất những thay đổi",
	);
	await click(".discard-dialog .secondary");
	expect(prompt()).toBeNull();
	expect(input.value).toBe("Nhà xe mới");
	expect(document.activeElement).toBe(input);
	expect(close).not.toHaveBeenCalled();
	await backdrop();
	await click(".discard-dialog .danger");
	expect(close).toHaveBeenCalledTimes(1);
	expect(save).not.toHaveBeenCalled();
});

it("bấm ra nền của cảnh báo chỉ quay về biểu mẫu, không bỏ dữ liệu", async () => {
	await type("Đang nhập");
	await backdrop();
	await act(async () => {
		prompt()?.parentElement?.dispatchEvent(
			new MouseEvent("mousedown", { bubbles: true }),
		);
	});
	expect(prompt()).toBeNull();
	expect(get<HTMLInputElement>("input").value).toBe("Đang nhập");
	expect(close).not.toHaveBeenCalled();
});

it("chỉ hộp thoại trên cùng nhận Escape, nút đóng cảnh báo giữ thay đổi", async () => {
	await click('input[type="checkbox"]');
	await pressEscape();
	expect(prompt()).not.toBeNull();
	await pressEscape();
	expect(prompt()).toBeNull();
	await click(".dialog-close");
	await click(".discard-dialog .dialog-close");
	expect(close).not.toHaveBeenCalled();
	expect(get<HTMLInputElement>('input[type="checkbox"]').checked).toBe(true);
});

it("không hỏi khi dữ liệu tải muộn hoặc người dùng trả lại giá trị ban đầu", async () => {
	await act(async () => root.render(<Editor initial="Tên đã tải" />));
	await type("Tên sửa");
	await type("Tên đã tải");
	await backdrop();
	expect(close).toHaveBeenCalledTimes(1);
	expect(prompt()).toBeNull();
});

it("nhận thay đổi từ nút chọn dữ liệu, kể cả khi không gõ", async () => {
	await click(".dialog-body button");
	await backdrop();
	expect(prompt()).not.toBeNull();
});

it("chặn đóng lúc đang lưu và tiếp tục bảo vệ lựa chọn nếu lưu lỗi", async () => {
	let fail = () => {};
	save.mockImplementationOnce(
		() =>
			new Promise<void>((_, reject) => {
				fail = () => reject(new Error("Lỗi lưu"));
			}),
	);
	await act(async () => {
		const select = get<HTMLSelectElement>("select");
		select.value = "2";
		select.dispatchEvent(new Event("change", { bubbles: true }));
	});
	await click('button[type="submit"]');
	await backdrop();
	await pressEscape();
	expect(close).not.toHaveBeenCalled();
	expect(prompt()).toBeNull();
	await act(async () => fail());
	await pressEscape();
	expect(prompt()).not.toBeNull();
	expect(container.textContent).toContain("Lỗi lưu");
});
