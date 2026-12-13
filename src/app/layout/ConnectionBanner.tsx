import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import {
	checkServerConnection,
	getServerConnectionStatus,
	subscribeServerConnection,
} from "../../shared/api/client";
import { Alert } from "../../shared/ui/Alert";

export function ConnectionBanner() {
	const [status, setStatus] = useState(getServerConnectionStatus);

	useEffect(() => subscribeServerConnection(setStatus), []);

	useEffect(() => {
		if (status !== "unreachable") return;
		const timer = window.setTimeout(() => void checkServerConnection(), 10_000);
		return () => window.clearTimeout(timer);
	}, [status]);

	if (status === "online") return null;

	const message =
		status === "offline"
			? "Thiết bị đang mất mạng. Hãy giữ nguyên trang và thử lại khi có kết nối."
			: status === "checking"
				? "Đang kiểm tra lại kết nối máy chủ…"
				: "Không kết nối được máy chủ. Kiểm tra máy chính và mạng nội bộ.";

	return (
		<div className="connection-banner" role="status">
			<Alert
				tone={status === "checking" ? "info" : "warning"}
				action={
					<button
						type="button"
						disabled={status === "checking"}
						onClick={() => void checkServerConnection()}
					>
						<RefreshCw size={15} />
						Thử lại
					</button>
				}
			>
				{message}
			</Alert>
		</div>
	);
}
