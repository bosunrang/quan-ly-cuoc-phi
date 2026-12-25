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

function fullHex(color: string) {
	return color.length === 4 ? color.replace(/[\da-f]/gi, "$&$&") : color;
}

function resolveToken(name: string): string {
	const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();
	if (!value) throw new Error(`Thiếu token ${name}`);
	const alias = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
	const mix =
		/^color-mix\(in srgb, var\(--([\w-]+)\) ([\d.]+)%, var\(--([\w-]+)\)\)$/.exec(
			value,
		);
	if (mix) {
		const left = fullHex(resolveToken(mix[1]));
		const right = fullHex(resolveToken(mix[3]));
		const ratio = Number(mix[2]) / 100;
		return left.replace(/[\da-f]{2}/gi, (channel, offset) =>
			Math.round(
				Number.parseInt(channel, 16) * ratio +
					Number.parseInt(right.slice(offset, offset + 2), 16) * (1 - ratio),
			)
				.toString(16)
				.padStart(2, "0"),
		);
	}
	return alias ? resolveToken(alias) : value;
}

function luminance(color: string): number {
	// Lớp sáng của mục điều hướng được pha trên nền navy khi ảnh chưa tải.
	const overlay =
		/^color-mix\(in srgb, var\(--color-white\) (\d+)%, transparent\)$/.exec(
			color,
		);
	if (overlay) {
		const alpha = Number(overlay[1]) / 100;
		color = resolveToken("sidebar").replace(/[\da-f]{2}/gi, (hex) =>
			Math.round(Number.parseInt(hex, 16) * (1 - alpha) + 255 * alpha)
				.toString(16)
				.padStart(2, "0"),
		);
	}
	const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(
		fullHex(color),
	);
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
	});

	it("giữ bảng màu QC Lab cho tiêu đề và các trạng thái dòng", () => {
		expect(resolveToken("table-head-text")).toBe("#536a76");
		expect(resolveToken("table-head-border")).toBe("#d9e4e8");
		expect(resolveToken("table-body-text")).toBe("#344b55");
		expect(resolveToken("table-row-hover")).toBe("#eff8f7");
		expect(resolveToken("table-row-selected")).toBe("#e2f1f0");
		expect(resolveToken("table-row-divider")).toBe("#dce5e9");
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
		expect(resolveToken("table-title-bg")).toBe("#fbfcfd");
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

	it("dùng nền tiêu đề QC Lab cho hộp thoại, giữ nội dung và chân trắng", () => {
		expect(resolveToken("panel-head-bg")).toBe("#fbfcfd");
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
		["on-accent", "nav-active-bg", 4.5],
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
		["table-body-text", "table-row-bg", 4.5],
		["table-body-text", "table-row-hover", 4.5],
		["table-body-text", "table-row-selected", 4.5],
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
