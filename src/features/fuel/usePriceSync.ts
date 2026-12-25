import { type Dispatch, type SetStateAction, useEffect } from "react";
import {
	type FuelRates,
	fuelRepository,
} from "../../domain/fuel/fuel.repository";

// Kết quả đồng bộ chỉ được thay bảng giá của đúng lần tải, không thay bản nháp.
export function usePriceSync<T extends FuelRates>(
	page: "fuel" | "sales-fuel",
	data: T | null,
	setData: Dispatch<SetStateAction<T | null>>,
) {
	const pending = data?.priceSyncPending;
	const prices = data?.prices;
	useEffect(() => {
		if (!pending || !prices) return;
		const task = new AbortController();
		const finish = ({ prices: next, priceSyncFailed }: FuelRates) => {
			if (!task.signal.aborted)
				setData((current) =>
					current?.prices === prices
						? {
								...current,
								prices: next,
								priceSyncFailed,
								priceSyncPending: false,
							}
						: current,
				);
		};
		void fuelRepository
			.syncedPrices(page, task.signal)
			.then(finish, () => finish({ prices, priceSyncFailed: true }));
		return () => task.abort();
	}, [page, pending, prices, setData]);
}
