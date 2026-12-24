import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { settingsRepository } from "../../domain/settings/settings.repository";
import { formatDate } from "../../shared/lib/format";
import { useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { Dialog } from "../../shared/ui/Dialog";

function formatFileSize(bytes: number): string {
	if (bytes >= 1024 * 1024)
		return `${(bytes / (1024 * 1024)).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
	return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("vi-VN")} KB`;
}
export function AutomaticRestoreDialog({
	onClose,
	onRestored,
}: {
	onClose: () => void;
	onRestored: () => void;
}) {
	const [selectedAutomaticBackup, setSelectedAutomaticBackup] = useState<
		string | null
	>(null);
	const {
		data: automaticBackups,
		error: automaticBackupsError,
		reload,
		loading,
	} = useQuery(
		settingsRepository.automaticBackups,
		"Không đọc được danh sách bản sao lưu.",
	);
	const verification = automaticBackups?.verification;
	useEffect(() => {
		if (verification?.status !== "checking" || loading || automaticBackupsError)
			return;
		const timer = window.setTimeout(() => void reload(), 3000);
		return () => window.clearTimeout(timer);
	}, [verification, loading, automaticBackupsError, reload]);
	return (
		<Dialog
			title="Khôi phục bản sao lưu tự động"
			subtitle="Dữ liệu nghiệp vụ hiện tại sẽ được thay bằng dữ liệu của bản đã chọn. Ứng dụng tự chụp lại dữ liệu hiện tại trước khi khôi phục."
			confirmLabel="Khôi phục bản này"
			confirmClassName="danger"
			confirmDisabled={!selectedAutomaticBackup}
			className="settings-delete-dialog"
			onClose={onClose}
			onConfirm={async () => {
				if (!selectedAutomaticBackup) return;
				await settingsRepository.restoreAutomaticBackup(
					selectedAutomaticBackup,
				);
				onClose();
				onRestored();
				window.location.reload();
			}}
		>
			{automaticBackupsError && (
				<Alert tone="error">{automaticBackupsError}</Alert>
			)}
			{verification?.status === "error" && (
				<Alert tone="error">
					Máy chủ chưa sao lưu hoặc kiểm tra khôi phục thành công. Hãy kiểm tra
					nhật ký trên máy chủ.
				</Alert>
			)}
			{verification?.status === "checking" && (
				<p className="confirm-message">Đang thử khôi phục trên bản sao tạm…</p>
			)}
			{!automaticBackups && !automaticBackupsError && (
				<p className="confirm-message">Đang đọc danh sách bản sao lưu…</p>
			)}
			{automaticBackups && !automaticBackups.enabled && (
				<p className="confirm-message">
					Máy chủ này không bật sao lưu tự động.
				</p>
			)}
			{automaticBackups?.enabled && automaticBackups.items.length === 0 && (
				<p className="confirm-message">Chưa có bản sao lưu nào.</p>
			)}
			{automaticBackups && automaticBackups.items.length > 0 && (
				<div className="settings-delete-options settings-backup-options">
					{automaticBackups.items.map((item) => {
						const selected = selectedAutomaticBackup === item.fileName;
						return (
							<button
								key={item.fileName}
								type="button"
								className={`settings-delete-option ${selected ? "is-selected" : ""}`}
								aria-pressed={selected}
								onClick={() => setSelectedAutomaticBackup(item.fileName)}
							>
								<span className="settings-delete-check">
									{selected && <Check data-icon="sm" />}
								</span>
								<strong>
									{item.kind === "daily"
										? `Ngày ${formatDate(item.date)}`
										: `Trước khi khôi phục · ${formatDate(item.date)} ${item.time ?? ""}`}
								</strong>
								<span>
									{item.kind === "daily"
										? "Sao lưu hằng ngày"
										: "Dữ liệu ngay trước một lần khôi phục"}{" "}
									· {formatFileSize(item.sizeBytes)}
									{verification?.status === "ok" &&
										verification.fileName === item.fileName &&
										verification.modifiedAt === item.modifiedAt &&
										" · Đã thử khôi phục"}
								</span>
							</button>
						);
					})}
				</div>
			)}
			<p className="settings-delete-note">
				Tài khoản và phân quyền không bị thay đổi. Các máy khác đang mở ứng dụng
				nên tải lại trang sau khi khôi phục.
			</p>
		</Dialog>
	);
}
