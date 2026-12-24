import { formatMoney } from "./format";

// Chênh lệch có dấu = cước thực tế trừ cước thiết lập.
export function varianceTone(value: number) {
	return value > 0 ? "danger" : value < 0 ? "success" : "neutral";
}

export function formatVariance(value: number) {
	return (value > 0 ? "+" : "") + formatMoney(value);
}
