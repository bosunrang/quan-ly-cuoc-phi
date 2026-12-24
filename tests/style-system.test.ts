import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tokens = readFileSync(
	resolve("src/styles/foundation/tokens.css"),
	"utf8",
);
const components = readFileSync(
	resolve("src/styles/shared/components.css"),
	"utf8",
);

function resolveToken(name: string): string {
	const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();
	if (!value) throw new Error(`Thiếu token ${name}`);
	const alias = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
	return alias ? resolveToken(alias) : value;
}

function luminance(color: string): number {
	if (color.length === 4) color = color.replace(/[\da-f]/gi, "$&$&");
	const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
	if (!channels) throw new Error(`Mã màu không hợp lệ: ${color}`);
	return channels
		.slice(1)
		.map((channel) => Number.parseInt(channel, 16) / 255)
		.map((value) =>
			value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
		)
		.reduce(
			(sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index],
			0,
		);
}

describe("hệ thống giao diện dùng chung", () => {
	it("CSS màn nhập cước lấy màu và chữ từ token", () => {
		const folder = resolve("src/features/entries");
		const files = readdirSync(folder).filter((file) => file.endsWith(".css"));
		expect(files.length).toBeGreaterThan(0);
		for (const file of files) {
			const css = readFileSync(resolve(folder, file), "utf8").replace(
				/\/\*[\s\S]*?\*\//g,
				"",
			);
			expect(css, file).not.toMatch(
				/#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\(|!important/i,
			);
			expect(css, file).not.toMatch(/\bfont-(?:size|weight):\s*\d/i);
		}
	});

	it("giữ cỡ chữ theo vai trò và tôn trọng cỡ chữ gốc", () => {
		const sizes = {
			overline: 10.5,
			"nav-section": 11,
			caption: 12,
			note: 13,
			table: 13.5,
			"body-sm": 13.5,
			subhead: 14.5,
			"field-label": 13.5,
			"input-value": 14,
			button: 14,
			"heading-sm": 16,
			"dialog-title": 18,
			"page-title": 24,
			kpi: 30,
		};

		for (const [name, size] of Object.entries(sizes)) {
			const value = resolveToken(`type-${name}`);
			expect(value).toMatch(/rem$/);
			expect(Number.parseFloat(value) * 16).toBe(size);
		}
	});

	it("giữ màu tiêu đề, focus, dòng đang trỏ và dòng đang chọn", () => {
		expect(resolveToken("ink")).toBe("#14242e");
		expect(resolveToken("muted")).toBe("#566a77");
		expect(resolveToken("focus-color")).toBe("#0b747d");
		expect(resolveToken("focus-border-soft")).toBe("#97c8c6");
		expect(resolveToken("line-hover")).toBe("#68aeab");
		expect(resolveToken("table-row-hover")).toBe("#f5f8fa");
		expect(resolveToken("table-row-selected")).toBe("#e8f2f5");
		expect(resolveToken("table-row-divider")).toBe("#dde4e8");
	});

	it("giữ màu ngữ nghĩa trên ô bảng và không làm mờ bản ghi đã hủy", () => {
		expect(components).toMatch(
			/\[data-tone\]\.tone-text[^{]*\{[^}]*color:\s*var\(--tone-text\)/,
		);
		const css = readFileSync(
			resolve("src/features/fuel/fuel-history.css"),
			"utf8",
		);
		expect(css).not.toMatch(/article\.is-voided\s*\{[^}]*opacity:/);
		expect(css).toMatch(
			/\.fuel-history-main \.fuel-history-status\s*\{[^}]*color:\s*var\(--status-danger-text\)/,
		);
	});

	it("phân biệt tiêu đề biểu mẫu, dải tên bảng và hàng tên cột", () => {
		expect(resolveToken("panel")).toBe("#fff");
		expect(resolveToken("panel-subtle-bg")).toBe("#fbfcfd");
		const header = resolveToken("header-bg");
		expect(header).toBe("#fbfcfd");
		expect(resolveToken("panel-head-bg")).toBe(header);
		expect(resolveToken("table-title-bg")).toBe("#fff");
		expect(resolveToken("table-head-bg")).toBe("#edf2f4");
		const pages = readFileSync(
			resolve("src/styles/shared/data-pages.css"),
			"utf8",
		);
		expect(pages).toMatch(
			/\.form-title\s*\{[^}]*background:\s*var\(--panel-head-bg\)/,
		);
		expect(pages).toMatch(
			/\.table-title,[^{]*:has\(\+ \.table-scroll\)\s*\{[^}]*background:\s*var\(--table-title-bg\)/,
		);
	});

	it("giữ đầu hộp thoại xám nhạt, phần nội dung và chân trắng", () => {
		expect(resolveToken("surface-subtle")).toBe("#f5f8fa");
		expect(resolveToken("panel")).toBe("#fff");
		expect(resolveToken("footer-bg")).toBe("#fff");
	});

	it("dùng chung nền trắng cho thanh lọc và khung tìm kiếm trên bảng", () => {
		const filter = resolveToken("filter-bg");
		expect(filter).toBe("#fff");
		expect(resolveToken("table-filter-bg")).toBe(filter);
		expect(resolveToken("table-search-bg")).toBe(filter);
	});

	it("dùng chung nền trắng cho chân bảng và thanh phân trang", () => {
		const footer = resolveToken("footer-bg");
		expect(footer).toBe("#fff");
		expect(resolveToken("table-footer-bg")).toBe(footer);
		expect(resolveToken("pagination-footer-bg")).toBe(footer);
		expect(components).toMatch(
			/\.pagination-footer\s*\{[^}]*background:\s*var\(--pagination-footer-bg\)/,
		);
	});

	it.each([
		...[
			"teal",
			"teal-dark",
			"accent-pressed",
			"danger-action",
			"danger-action-hover",
			"danger-action-pressed",
		].map((bg) => ["on-accent", bg, 4.5] as const),
		...[
			"ink",
			"text-body",
			"muted",
			"text-faint",
			"text-accent",
			"teal",
			"status-danger-text",
		].flatMap((fg) =>
			["panel", "surface-subtle", "table-row-selected", "panel-head-bg"].map(
				(bg) => [fg, bg, 4.5] as const,
			),
		),
		...[
			"sidebar-text",
			"sidebar-text-muted",
			"sidebar-section",
			"sidebar-footer",
			"sidebar-footer-strong",
		].map((fg) => [fg, "sidebar", 4.5] as const),
		["nav-active-icon", "nav-active-bg", 3],
		["focus-color", "panel", 3],
		["focus-color", "surface-subtle", 3],
		["focus-color", "table-row-selected", 3],
		["chart-fuel", "chart-fuel-stripe", 3],
		["teal", "table-row-hover", 4.5],
		["chart-gate", "panel", 3],
		["chart-fuel", "panel", 3],
		["chart-transport", "panel", 3],
		["chart-other", "panel", 3],
		["text-body", "surface-subtle", 4.5],

		["status-success-text", "table-row-selected", 4.5],
		...["success", "warning", "info", "neutral", "danger"].flatMap((tone) =>
			["panel", "table-row-hover", `status-${tone}-bg`].map(
				(bg) => [`status-${tone}-text`, bg, 4.5] as const,
			),
		),
		["table-head-text", "table-head-bg", 4.5],
		["text-faint", "table-row-bg", 4.5],
		["scrollbar-thumb", "scrollbar-track", 3],
		["sidebar-scroll", "sidebar", 3],
	] as const)(
		"giữ độ tương phản của %s trên %s",
		(foreground, background, minimum) => {
			const a = luminance(resolveToken(foreground));
			const b = luminance(resolveToken(background));
			expect(
				(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
			).toBeGreaterThanOrEqual(minimum);
		},
	);

	it.each(["success", "warning", "info", "neutral", "danger"])(
		"có đủ nền, viền và chữ cho trạng thái %s",
		(tone) => {
			expect(tokens).toContain(`--status-${tone}-bg:`);
			expect(tokens).toContain(`--status-${tone}-border:`);
			expect(tokens).toContain(`--status-${tone}-text:`);
			expect(components).toContain(`.status-pill-${tone}`);
		},
	);
});
