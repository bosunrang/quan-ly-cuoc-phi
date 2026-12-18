import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";

// Đo theo vùng màn hình còn thấy được khi mở bàn phím hoặc cuộn hộp thoại.
export function useInputMenuPosition<
	T extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement,
>(open: boolean) {
	const inputRef = useRef<T>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const [position, setPosition] = useState<CSSProperties>({});

	useLayoutEffect(() => {
		const input = inputRef.current;
		const menu = menuRef.current;
		if (!open || !input || !menu) return;
		const body = input.closest(".dialog-body");
		const viewport = window.visualViewport;
		let inputVisible = true;
		const placeMenu = () => {
			const rect = input.getBoundingClientRect();
			const top = viewport?.offsetTop ?? 0;
			const bottom = top + (viewport?.height ?? window.innerHeight);
			const clip = body?.getBoundingClientRect();
			const visibleTop = Math.max(top, clip?.top ?? top);
			const visibleBottom = Math.min(bottom, clip?.bottom ?? bottom);
			const style = getComputedStyle(menu);
			const gap = Number.parseFloat(style.marginTop) || 0;
			const below = visibleBottom - rect.bottom;
			let above = rect.top - visibleTop;
			// Nếu thân phiếu quá thấp, dùng cả khoảng trên tiêu đề để tránh che nút lưu.
			const cramped = body && Math.max(above, below) < 2 * rect.height;
			if (cramped) above = rect.top - top;
			const upwards =
				above > below && (cramped || below < menu.offsetHeight + 2 * gap);
			let room = Math.max(0, (upwards ? above : below) - 2 * gap);
			// Giữ hàng cuối nguyên vẹn và chừa chỗ cho các nút ở chân phiếu.
			const option = body && menu.querySelector('[role="option"]');
			if (option) {
				const row = option.getBoundingClientRect().height;
				const frame =
					2 *
					(Number.parseFloat(style.paddingTop) +
						Number.parseFloat(style.borderTopWidth));
				if (row && room >= frame + row)
					room = frame + Math.floor((room - frame) / row) * row;
			}
			setPosition({
				visibility:
					!inputVisible ||
					rect.bottom <= visibleTop ||
					rect.top >= visibleBottom
						? "hidden"
						: "visible",
				left: rect.left,
				width: rect.width,
				top: upwards ? "auto" : rect.bottom,
				bottom: upwards ? window.innerHeight - rect.top : "auto",
				maxHeight: `min(var(--location-menu-height), ${room}px)`,
			});
		};
		placeMenu();
		const observer = window.ResizeObserver && new ResizeObserver(placeMenu);
		observer?.observe(input);
		observer?.observe(menu);
		if (body) observer?.observe(body);
		// Menu nằm ngoài vùng cuộn nên cần ẩn khi ô nhập bị cuộn khuất.
		const visibilityObserver =
			window.IntersectionObserver &&
			new IntersectionObserver(([entry]) => {
				if (entry.isIntersecting === inputVisible) return;
				inputVisible = entry.isIntersecting;
				placeMenu();
			});
		visibilityObserver?.observe(input);
		const onScroll = (event: Event) => {
			if (event.target !== menu) placeMenu();
		};
		window.addEventListener("scroll", onScroll, true);
		window.addEventListener("resize", placeMenu);
		viewport?.addEventListener("resize", placeMenu);
		viewport?.addEventListener("scroll", placeMenu);
		return () => {
			observer?.disconnect();
			visibilityObserver?.disconnect();
			window.removeEventListener("scroll", onScroll, true);
			window.removeEventListener("resize", placeMenu);
			viewport?.removeEventListener("resize", placeMenu);
			viewport?.removeEventListener("scroll", placeMenu);
		};
	}, [open]);

	return { inputRef, menuRef, position };
}
