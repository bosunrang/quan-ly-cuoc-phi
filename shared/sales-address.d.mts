export function isMissingLocation(address: string): boolean;
export function segmentKind(
	from: string,
	to: string,
	fromRef?: string,
	toRef?: string,
): "empty" | "unresolved" | "same" | "route";
