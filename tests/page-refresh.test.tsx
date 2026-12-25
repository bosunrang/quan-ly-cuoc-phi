import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { DashboardData } from "../src/domain/dashboard/dashboard.model";
import { dashboardRepository } from "../src/domain/dashboard/dashboard.repository";
import { fuelRepository } from "../src/domain/fuel/fuel.repository";
import { misaRepository } from "../src/domain/misa/misa.repository";
import { DashboardPage } from "../src/features/dashboard/DashboardPage";
import { MisaPage } from "../src/features/misa/MisaPage";
import { api, setToken } from "../src/shared/api/client";
import { pageCache, resetPageCache } from "../src/shared/lib/pageCache";

function sample(total: number): DashboardData {
	return {
		scope: "all",
		period: { from: "2026-12-21", to: "2026-12-21" },
		employees: [
			{ id: 1, name: "An" },
			{ id: 10, name: "Bình" },
		],
		summary: {
			entries: 1,
			customers: 1,
			transport: total,
			gate: 0,
			other: 0,
			fuel: 0,
			total,
			varianceEntries: 0,
			varianceAmount: 0,
		},
		daily: [],
		monthlyVariance: [],
	};
}
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	setToken(null);
	resetPageCache();
});

it("chỉ dùng lại địa điểm trong cùng phiên và phiên bản danh mục", async () => {
	const full = {
		catalogVersion: "v1",
		locations: [{ name: "Kho" }],
		distances: [],
	};
	const request = vi
		.fn()
		.mockResolvedValueOnce(Response.json(full))
		.mockResolvedValueOnce(
			Response.json({ catalogVersion: "v1", recordsTotal: 3 }),
		)
		.mockResolvedValueOnce(
			Response.json({ ...full, catalogVersion: "v2", locations: [] }),
		)
		.mockResolvedValueOnce(Response.json(full))
		.mockResolvedValueOnce(Response.json({}))
		.mockResolvedValueOnce(Response.json(full));
	vi.stubGlobal("fetch", request);
	setToken("session-a");
	const initial = await fuelRepository.list();
	const second = await fuelRepository.list();
	expect(request.mock.calls[1][0]).toContain("catalogVersion=v1");
	expect(second.locations).toBe(initial.locations);
	expect(second.recordsTotal).toBe(3);
	expect((await fuelRepository.list()).locations).toEqual([]);
	setToken("session-b");
	await fuelRepository.list();
	expect(request.mock.calls[3][0]).not.toContain("catalogVersion");
	await api("PATCH", "/api/customers/1", {});
	await fuelRepository.list();
	expect(request.mock.calls[5][0]).not.toContain("catalogVersion");
});

it.each([7, 31])(
	"biểu đồ giữ đủ dữ liệu và ngày cho từng cột trong kỳ %i ngày",
	async (days) => {
		const host = document.createElement("div");
		const root = createRoot(host);
		const data = sample(days * 1000);
		data.daily = Array.from({ length: days }, (_, i) => ({
			day: `2026-12-${String(i + 1).padStart(2, "0")}`,
			transport: 1000,
			gate: 0,
			other: 0,
			fuel: 0,
			total: 1000,
		}));
		vi.spyOn(dashboardRepository, "get").mockResolvedValue(data);
		try {
			await act(async () => root.render(<DashboardPage />));
			expect(
				host.querySelector(".dash-daily")?.getAttribute("data-dense"),
			).toBe(String(days === 31));
			const tracks = host.querySelectorAll(".dash-day-track");
			expect(tracks).toHaveLength(days);
			tracks.forEach((track, i) => {
				const date = `${String(i + 1).padStart(2, "0")}/12/2026`;
				expect(track.getAttribute("title")).toContain(date);
				expect(track.getAttribute("aria-label")).toContain(date);
			});
		} finally {
			await act(async () => root.unmount());
		}
	},
);

it("đổi nhân viên không để số tiền và biểu đồ cũ dưới bộ lọc mới khi lỗi", async () => {
	const host = document.createElement("div"),
		root = createRoot(host);
	const get = vi
		.spyOn(dashboardRepository, "get")
		.mockResolvedValueOnce(sample(140329))
		.mockRejectedValueOnce(new Error("Lỗi kết nối"))
		.mockResolvedValueOnce(sample(127329));
	try {
		await act(async () => root.render(<DashboardPage />));
		expect(host.textContent).toContain("140.329");
		const field = host.querySelector("select");
		if (!field) throw new Error("Thiếu bộ lọc nhân viên");
		await act(async () => {
			field.value = "10";
			field.dispatchEvent(new Event("change", { bubbles: true }));
		});
		expect(host.textContent).not.toContain("140.329");
		expect(host.querySelector(".dashboard-grid")).toBeNull();
		expect(host.textContent).toContain("Lỗi kết nối");
		await act(async () =>
			host.querySelector<HTMLButtonElement>(".form-alert button")?.click(),
		);
		expect(get).toHaveBeenLastCalledWith(
			expect.objectContaining({ employeeId: "10" }),
		);
		expect(host.textContent).toContain("127.329");
	} finally {
		await act(async () => root.unmount());
	}
});

it("mở lại hiện đúng bản lưu, thay bằng dữ liệu mới và bỏ bộ nhớ sau ghi hoặc đổi phiên", async () => {
	const host = document.createElement("div"),
		root = createRoot(host);
	let resolve!: (d: DashboardData) => void;
	const pending = new Promise<DashboardData>((r) => {
		resolve = r;
	});
	vi.spyOn(dashboardRepository, "get")
		.mockResolvedValueOnce(sample(140329))
		.mockReturnValueOnce(pending)
		.mockImplementation(() => new Promise(() => {}));
	try {
		setToken("session-1");
		await act(async () => root.render(<DashboardPage key="a" />));
		await act(async () => root.render(<DashboardPage key="b" />));
		expect(host.textContent).toContain("140.329");
		expect(host.textContent).toContain("Đang cập nhật");
		await act(async () => resolve(sample(127329)));
		expect(host.textContent).toContain("127.329");
		expect(host.textContent).not.toContain("Đang cập nhật");
		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
		await api("PATCH", "/api/entries/1", {});
		await act(async () => root.render(<DashboardPage key="c" />));
		expect(host.textContent).not.toContain("127.329");
		expect(host.textContent).toContain("Đang tải");
		const old = pageCache();
		old.set("users", ["a"]);
		setToken("session-2");
		old.set("users", ["b"]);
		expect(pageCache().has("users")).toBe(false);
	} finally {
		await act(async () => root.unmount());
	}
});

it("MISA dừng báo đang tải và cho thử lại khi danh sách lỗi", async () => {
	const host = document.createElement("div"),
		root = createRoot(host);
	const list = vi
		.spyOn(misaRepository, "list")
		.mockRejectedValue(new Error("Lỗi MISA"));
	try {
		await act(async () => root.render(<MisaPage />));
		expect(host.textContent).toContain("Lỗi MISA");
		expect(host.textContent).not.toContain("Đang tải");
		await act(async () =>
			host.querySelector<HTMLButtonElement>(".form-alert button")?.click(),
		);
		expect(list).toHaveBeenCalledTimes(2);
	} finally {
		await act(async () => root.unmount());
	}
});
