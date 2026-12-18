export interface AppSettings {
	companyName: string;
	companyAddress: string;
	displayName: string;
	tagline: string;
	logoDataUrl: string | null;
}

export const defaultSettings: AppSettings = {
	companyName: "",
	companyAddress: "",
	displayName: "NAVIVA GROUP",
	tagline: "Quản lý giao hàng",
	logoDataUrl: "/icon.png",
};

export type DataGroup =
	| "entries"
	| "misa"
	| "crm"
	| "customers"
	| "carriers"
	| "employees"
	| "fuel"
	| "salesFuel";

export interface SettingsBackup {
	format: "cuocphi-backup";
	version: 1;
	createdAt: string;
	data: Record<string, unknown[]>;
}

/** Bản sao lưu SQLite máy chủ tự tạo. */
export interface AutomaticBackup {
	fileName: string;
	/** daily: bản hằng ngày; before-restore: bản chụp ngay trước một lần khôi phục. */
	kind: "daily" | "before-restore";
	date: string;
	time: string | null;
	sizeBytes: number;
	modifiedAt: string;
}

export interface AutomaticBackupList {
	enabled: boolean;
	verification?: {
		status: "checking" | "ok" | "error";
		fileName?: string;
		modifiedAt?: string;
	};
	items: AutomaticBackup[];
}
