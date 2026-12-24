import { useEffect, useState } from "react";
import {
	type HistoryPage,
	salesRepository,
} from "../../domain/sales-fuel/repository";
import { userSnapshots } from "../../shared/lib/pageCache";
import type { CurrentUser } from "../../types";

const firstPages = userSnapshots<CurrentUser, HistoryPage>();

// Tải lịch sử cùng lúc với danh mục, không cần đợi đồng bộ giá xăng.
export function useSalesHistory(user?: CurrentUser) {
	const [data, setData] = useState<HistoryPage | null>(() =>
		user?.isAdmin ? (firstPages().get(user) ?? null) : null,
	);
	const [query, setQuery] = useState({
		page: 1,
		filter: "",
		range: { from: "", to: "" },
	});
	const [displayed, setDisplayed] = useState(query);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		let active = true;
		setLoading(true);
		setError("");
		queueMicrotask(async () => {
			if (!active) return;
			const { page, filter, range } = query;
			try {
				const result = await salesRepository.history(page, filter, range);
				if (!active) return;
				setDisplayed(query);
				setData(result);
				if (user?.isAdmin && page === 1 && !filter && !range.from && !range.to)
					firstPages().set(user, result);
				if (filter && !result.members.some((person) => person.code === filter))
					setQuery({ ...query, page: 1, filter: "" });
			} catch (e) {
				if (!active) return;
				if (user) firstPages().delete(user);
				setData(null);
				setError(e instanceof Error ? e.message : "Không tải được lịch sử.");
			} finally {
				if (active) setLoading(false);
			}
		});
		return () => {
			active = false;
		};
	}, [query, user]);

	function reload() {
		if (user) firstPages().delete(user);
		setQuery((current) => ({ ...current }));
	}

	return {
		data,
		matches: displayed === query,
		query,
		setQuery,
		error,
		loading,
		reload,
	};
}
