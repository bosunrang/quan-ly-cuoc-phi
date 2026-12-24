import { useSyncExternalStore } from "react";

const mobileScreen =
	typeof window === "undefined"
		? undefined
		: window.matchMedia?.("(max-width: 640px)");
function subscribe(notify: () => void) {
	mobileScreen?.addEventListener("change", notify);
	return () => mobileScreen?.removeEventListener("change", notify);
}
export function useMobileLayout() {
	return useSyncExternalStore(
		subscribe,
		() => Boolean(mobileScreen?.matches),
		() => false,
	);
}
