import type { Server } from "node:http";
import { createRequire } from "node:module";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

// Menu, phân quyền và nghiệp vụ phải chạy cùng bản API của dự án.
// Chỉ dùng tệp desktop khi máy chính đã cấu hình LOCAL_CARRIER_DB.
function localDesktopApi(dbFile: string): Plugin {
	return {
		name: "local-desktop-api",
		apply: "serve",
		configureServer(vite) {
			if (vite.config.server.host !== "127.0.0.1")
				throw new Error("API nội bộ chỉ chạy trên 127.0.0.1.");
			const require = createRequire(import.meta.url);
			const {
				DatabaseSync,
			}: typeof import("node:sqlite") = require("node:sqlite");
			// Không tạo tệp trống khi cấu hình sai đường dẫn.
			const check = new DatabaseSync(dbFile, { readOnly: true });
			try {
				if (!check.prepare("SELECT 1 FROM users LIMIT 1").get())
					throw new Error("Dữ liệu máy chủ không khớp phiên bản.");
			} finally {
				check.close();
			}
			const { createApp } = require("./server/index.cjs");
			const api: { server: Server; close(): Promise<void> } = createApp({
				dbFile,
				staticRoot: null,
				sharedDesktop: true,
			});
			vite.httpServer?.once("close", () => void api.close());
			vite.middlewares.use((req, res, next) => {
				if (req.url?.startsWith("/api/")) {
					api.server.emit("request", req, res);
					return;
				}
				next();
			});
		},
	};
}

export default defineConfig(({ mode, command, isPreview }) => {
	const dbFile =
		command === "serve" && !isPreview && !process.env.API_SERVER_URL
			? loadEnv(mode, process.cwd(), "LOCAL_CARRIER_DB").LOCAL_CARRIER_DB
			: undefined;
	return {
		plugins: [react(), dbFile ? localDesktopApi(dbFile) : undefined],
		server: {
			host: dbFile ? "127.0.0.1" : "0.0.0.0",
			port: 5173,
			watch: {
				ignored: [
					"**/release*/**",
					"**/build/**",
					"**/data/**",
					"**/outputs/**",
				],
			},
			// Khi chạy dev, gọi API sang server nội bộ đang chạy ở cổng 3100.
			proxy: {
				"/api": process.env.API_SERVER_URL ?? "http://127.0.0.1:3100",
			},
		},
	};
});
