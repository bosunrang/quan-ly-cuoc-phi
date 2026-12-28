import { resetPageCache } from "../lib/pageCache";

/**
 * Lớp gọi máy chủ duy nhất.
 *
 * Quy tắc: feature và domain không được tự gọi `fetch`. Mọi yêu cầu đi qua
 * đây để token và việc xử lý hết phiên chỉ nằm ở một chỗ.
 */

const TOKEN_KEY = "cuocphi.token";
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

export interface ApiRequestOptions {
	/** Tăng cho các thao tác nhập/xuất hoặc khôi phục dữ liệu lớn. */
	timeoutMs?: number;
	signal?: AbortSignal;
}

let token: string | null = sessionStorage.getItem(TOKEN_KEY);
let onUnauthorized: () => void = () => {};

export type ServerConnectionStatus =
	| "online"
	| "offline"
	| "checking"
	| "unreachable";

let connectionStatus: ServerConnectionStatus =
	typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "online";
const connectionListeners = new Set<(status: ServerConnectionStatus) => void>();

function setConnectionStatus(status: ServerConnectionStatus): void {
	if (connectionStatus === status) return;
	connectionStatus = status;
	for (const listener of connectionListeners) listener(status);
}

if (typeof window !== "undefined") {
	window.addEventListener("offline", () => setConnectionStatus("offline"));
	window.addEventListener("online", () => void checkServerConnection());
}

export function getServerConnectionStatus(): ServerConnectionStatus {
	return connectionStatus;
}

export function subscribeServerConnection(
	listener: (status: ServerConnectionStatus) => void,
): () => void {
	connectionListeners.add(listener);
	return () => connectionListeners.delete(listener);
}

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string,
	) {
		super(message);
	}
}

export function setToken(value: string | null): void {
	resetPageCache();
	token = value;
	if (value) sessionStorage.setItem(TOKEN_KEY, value);
	else sessionStorage.removeItem(TOKEN_KEY);
}

export const hasToken = (): boolean => Boolean(token);

/** Đăng ký việc cần làm khi máy chủ báo phiên không còn hiệu lực. */
export function setUnauthorizedHandler(handler: () => void): void {
	onUnauthorized = handler;
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

export async function api<T>(
	method: Method,
	path: string,
	body?: unknown,
	options: ApiRequestOptions = {},
): Promise<T> {
	let response: Response;
	let data: { error?: string; code?: string } | null | undefined;
	const sentToken = token;
	const controller = new AbortController();
	const cancel = () => controller.abort();
	options.signal?.throwIfAborted();
	options.signal?.addEventListener("abort", cancel, { once: true });
	const timeout = window.setTimeout(
		() => controller.abort(),
		options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
	);
	try {
		response = await fetch(path, {
			method,
			signal: controller.signal,
			headers: {
				...(sentToken ? { authorization: `Bearer ${sentToken}` } : {}),
				...(body ? { "content-type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
		// fetch hoàn tất khi nhận header. Giữ giới hạn chờ đến khi đọc xong nội dung.
		data = await response.json().catch(() => undefined);
		controller.signal.throwIfAborted();
		if (sentToken === token && path !== "/api/health")
			setConnectionStatus("online");
	} catch {
		options.signal?.throwIfAborted();
		// Hết thời gian chờ nghĩa là máy chủ đang bận xử lý (ví dụ xuất báo cáo
		// lớn), không phải mất kết nối; không bật dải báo "không kết nối được".
		if (sentToken === token && !controller.signal.aborted) {
			setConnectionStatus(
				typeof navigator !== "undefined" && !navigator.onLine
					? "offline"
					: "unreachable",
			);
		}
		if (controller.signal.aborted) {
			throw new ApiError(
				"Máy chủ đang xử lý lâu hơn dự kiến. Yêu cầu có thể vẫn đang hoàn tất; hãy tải lại trang trước khi thử lại.",
				0,
			);
		}
		throw new ApiError(
			"Không kết nối được máy chủ. Kiểm tra máy chính đã bật chưa.",
			0,
		);
	} finally {
		options.signal?.removeEventListener("abort", cancel);
		window.clearTimeout(timeout);
	}

	if (!response.ok) {
		// Chỉ coi là "hết phiên" khi yêu cầu có gửi token. Sai mã khôi phục hay
		// sai mật khẩu ở màn đăng nhập không được làm hiện thông báo hết phiên.
		if (
			response.status === 401 &&
			sentToken &&
			sentToken === token &&
			path !== "/api/login"
		) {
			setToken(null);
			onUnauthorized();
		}
		if (response.status === 403 && sentToken === token) resetPageCache();
		throw new ApiError(
			data?.error ?? "Máy chủ không xử lý được yêu cầu.",
			response.status,
			data?.code,
		);
	}
	if (
		method !== "GET" &&
		sentToken === token &&
		!/\/(preview|suggestions|distance|known-distances|route-estimate|check)$/.test(
			path,
		)
	)
		resetPageCache();
	if (data === undefined)
		throw new ApiError(
			"Phản hồi máy chủ không đầy đủ. Hãy tải lại dữ liệu trước khi thử lại.",
			response.status,
			"INVALID_RESPONSE",
		);
	return data as T;
}

/** Chỉ kiểm tra kết nối; không tự gửi lại thao tác ghi để tránh tạo dữ liệu trùng. */
export async function checkServerConnection(): Promise<boolean> {
	if (typeof navigator !== "undefined" && !navigator.onLine) {
		setConnectionStatus("offline");
		return false;
	}
	setConnectionStatus("checking");
	try {
		await api("GET", "/api/health", undefined, { timeoutMs: 5_000 });
		if (connectionStatus === "checking") setConnectionStatus("online");
		return true;
	} catch {
		if (connectionStatus === "checking") setConnectionStatus("unreachable");
		return false;
	}
}
