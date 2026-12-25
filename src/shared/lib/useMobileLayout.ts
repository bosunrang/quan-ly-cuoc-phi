import { useSyncExternalStore } from "react";

const mobileScreen =
	typeof window === "undefined"
		? undefined
		: window.matchMedia?.("(max-width: 640px)");
const narrowTable =
	typeof window === "undefined"
		? undefined
		: window.matchMedia?.("(max-width: 900px)");
function subscribeTo(query: MediaQueryList | undefined) {
	return (notify: () => void) => {
		query?.addEventListener("change", notify);
		return () => query?.removeEventListener("change", notify);
	};
}
const subscribe = subscribeTo(mobileScreen);
const subscribeTable = subscribeTo(narrowTable);
export function useNarrowTable() {
	return useSyncExternalStore(
		subscribeTable,
		() => Boolean(narrowTable?.matches),
		() => false,
	);
}
export function useMobileLayout() {
	return useSyncExternalStore(
		subscribe,
		() => Boolean(mobileScreen?.matches),
		() => false,
	);
}
