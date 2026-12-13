import { describe, expect, it } from "vitest";
import { hashForPage, pageFromHash } from "../src/app/pageLocation";
import type { PageId } from "../src/types";

const allowed: PageId[] = ["dashboard", "entries", "fuel"];

describe("pageFromHash", () => {
	it("đọc lại thẻ đã ghi trên địa chỉ", () => {
		expect(pageFromHash(hashForPage("entries"), allowed)).toBe("entries");
		expect(hashForPage("fuel")).toBe("#/fuel");
	});

	it("bỏ qua thẻ không được cấp, thẻ lạ và địa chỉ hỏng", () => {
		expect(pageFromHash("#/users", allowed)).toBeNull();
		expect(pageFromHash("#/khong-co", allowed)).toBeNull();
		expect(pageFromHash("#/%E0%A4%A", allowed)).toBeNull();
		expect(pageFromHash("#entries", allowed)).toBeNull();
		expect(pageFromHash("", allowed)).toBeNull();
	});
});
