import { afterEach, expect, it, vi } from "vitest";
import {
	api,
	checkServerConnection,
	getServerConnectionStatus,
	setToken,
} from "../src/shared/api/client";
import { pageCache } from "../src/shared/lib/pageCache";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	setToken(null);
});

it("hủy xem trước không làm hiện cảnh báo lỗi mạng hay mất bộ nhớ trang", async () => {
	const status = getServerConnectionStatus();
	const previous = pageCache();
	vi.stubGlobal(
		"fetch",
		(_url: string, { signal }: RequestInit) =>
			new Promise((_, reject) => {
				signal?.addEventListener("abort", () => reject(signal.reason));
			}),
	);
	const task = new AbortController();
	const pending = api("POST", "/api/misa/preview", {}, { signal: task.signal });
	task.abort();
	await expect(pending).rejects.toBe(task.signal.reason);
	expect(getServerConnectionStatus()).toBe(status);
	expect(pageCache()).toBe(previous);
});

it("tự điền km giữ bộ nhớ các thẻ, lưu lộ trình thì làm mới dữ liệu", async () => {
	const previous = pageCache();
	vi.stubGlobal("fetch", async () => Response.json([]));
	await api("POST", "/api/sales-fuel/known-distances", { legs: [] });
	expect(pageCache()).toBe(previous);
	await api("POST", "/api/sales-fuel", { rows: [] });
	expect(pageCache()).not.toBe(previous);
});

it("lỗi quyền trả về từ phiên cũ không xóa dữ liệu phiên mới", async () => {
	setToken("old");
	vi.stubGlobal("fetch", async () => Response.json({}, { status: 403 }));
	const pending = api("GET", "/api/crm");
	setToken("new");
	const current = pageCache();
	await expect(pending).rejects.toMatchObject({ status: 403 });
	expect(pageCache()).toBe(current);
	await expect(api("GET", "/api/crm")).rejects.toMatchObject({ status: 403 });
	expect(pageCache()).not.toBe(current);
});

it("không báo thành công khi phản hồi ghi dữ liệu bị đứt giữa chừng", async () => {
	const previous = pageCache();
	vi.stubGlobal("fetch", async () => new Response('{"ok":'));
	await expect(api("PATCH", "/api/customers/1", {})).rejects.toMatchObject({
		code: "INVALID_RESPONSE",
	});
	expect(pageCache()).not.toBe(previous);
});

it("hết thời gian tải nội dung thì kết thúc kiểm tra và cho phép thử lại", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("fetch", async (_url: string, { signal }: RequestInit) => ({
		ok: true,
		json: () =>
			new Promise((_, reject) => {
				signal?.addEventListener("abort", () => reject(signal.reason));
			}),
	}));
	const pending = checkServerConnection();
	expect(getServerConnectionStatus()).toBe("checking");
	await vi.advanceTimersByTimeAsync(5000);
	expect(await pending).toBe(false);
	expect(getServerConnectionStatus()).toBe("unreachable");
	vi.stubGlobal("fetch", async () => Response.json({ status: "ok" }));
	expect(await checkServerConnection()).toBe(true);
	expect(getServerConnectionStatus()).toBe("online");
});
