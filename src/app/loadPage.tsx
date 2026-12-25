import { type ComponentType, useEffect, useState } from "react";
import { LoadingState } from "../shared/ui/Panel";

// Chỉ dùng chung mô-đun, không giữ dữ liệu hay quyền của phiên trước.
// Hiển thị trang ngay khi tải xong thay vì chờ Suspense chuyển fallback.
export function loadPage<P extends object>(
	importPage: () => Promise<ComponentType<P>>,
) {
	let component: ComponentType<P> | undefined;
	let pending: Promise<ComponentType<P>> | undefined;
	function load() {
		pending ??= importPage().then(
			(loaded) => {
				component = loaded;
				return component;
			},
			(error) => {
				pending = undefined;
				throw error;
			},
		);
		return pending;
	}
	function Page(props: P) {
		const [Content, setContent] = useState(() => component);
		const [failure, setFailure] = useState<Error | null>(null);
		useEffect(() => {
			if (Content) return;
			let active = true;
			load().then(
				(loaded) => {
					if (active) setContent(() => loaded);
				},
				(error) => {
					if (active) setFailure(error);
				},
			);
			return () => {
				active = false;
			};
		}, [Content]);
		if (failure) throw failure;
		return Content ? <Content {...props} /> : <LoadingState />;
	}
	Page.preload = () => {
		if (!component) void load().catch(() => {});
	};
	return Page;
}
