export function salesRouteKey(
	vehicle: string,
	from: string,
	to: string,
	fromRef?: string,
	toRef?: string,
): string;
export interface Visit {
	time: string;
	address: string;
	activity?: string;
	refId?: string;
	skipped?: boolean;
}

interface SavedRoute {
	visits: Visit[];
	distances: number[];
}

export function isLegacyRoute(day: SavedRoute): boolean;
export function savedRoutePoints(
	day: SavedRoute,
): (Visit & { pointIndex?: number })[];
export function isMissingLocation(address: string): boolean;
export function segmentKind(
	from: string,
	to: string,
	fromRef?: string,
	toRef?: string,
): "empty" | "unresolved" | "same" | "route";
