import { Alert } from "./Alert";
export function QueryStatus({
	error,
	reload,
	refreshing,
}: {
	error?: string | null;
	reload: () => void;
	refreshing?: boolean;
}) {
	if (error)
		return (
			<Alert
				tone="error"
				action={
					<button
						type="button"
						className="button secondary"
						onClick={() => void reload()}
					>
						Thử lại
					</button>
				}
			>
				{error}
			</Alert>
		);
	return refreshing ? (
		<div className="query-refresh" role="status">
			Đang cập nhật…
		</div>
	) : null;
}
