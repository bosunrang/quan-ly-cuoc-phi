import {
	ArchiveRestore,
	DatabaseBackup,
	FileDown,
	FileUp,
	KeyRound,
	Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import type { SettingsBackup } from "../../domain/settings/settings.model";
import { settingsRepository } from "../../domain/settings/settings.repository";
import { downloadBlob } from "../../shared/lib/downloadBlob";
import { errorMessage } from "../../shared/lib/useQuery";
import type { AlertTone } from "../../shared/ui/Alert";
import { Dialog } from "../../shared/ui/Dialog";
import { StatusPill } from "../../shared/ui/StatusPill";
import { AutomaticRestoreDialog } from "./AutomaticRestoreDialog";
import { DeleteDataDialog } from "./DeleteDataDialog";

interface Props {
	schemaVersion: number | null;
	showNotice: (tone: AlertTone, message: string) => void;
}
export function SettingsDataPanel({ schemaVersion, showNotice }: Props) {
	const backupInput = useRef<HTMLInputElement>(null);
	const [backupFile, setBackupFile] = useState<SettingsBackup | null>(null);
	const [backupName, setBackupName] = useState("Chưa chọn tệp backup");
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);
	const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
	const [showAutomaticRestore, setShowAutomaticRestore] = useState(false);
	const exportBackup = async () => {
		try {
			const backup = await settingsRepository.backup();
			// Không thụt lề: backup có thể chứa hàng trăm nghìn dòng MISA, thụt lề
			// làm tệp lớn thêm khoảng một phần ba mà không đem lại lợi ích gì.
			const blob = new Blob([JSON.stringify(backup)], {
				type: "application/json",
			});
			downloadBlob(
				`backup-cuoc-phi-${backup.createdAt.slice(0, 10)}.json`,
				blob,
			);
			showNotice("success", "Đã xuất tệp backup.");
		} catch (error) {
			showNotice("error", errorMessage(error, "Không thể xuất backup."));
		}
	};

	const chooseBackup = (file: File | undefined) => {
		if (!file) return;
		setBackupName(file.name);
		const reader = new FileReader();
		reader.onload = () => {
			try {
				const parsed = JSON.parse(String(reader.result)) as SettingsBackup;
				if (parsed.format !== "cuocphi-backup" || parsed.version !== 1) {
					throw new Error("Tệp không đúng định dạng backup của Cước phí.");
				}
				setBackupFile(parsed);
			} catch (error) {
				setBackupFile(null);
				showNotice("error", errorMessage(error, "Không đọc được tệp backup."));
			}
		};
		reader.onerror = () => showNotice("error", "Không đọc được tệp backup.");
		reader.readAsText(file);
	};
	return (
		<>
			<section className="panel settings-data-panel">
				<div className="settings-data-head form-title">
					<DatabaseBackup data-icon="lg" />
					<h2>Quản trị dữ liệu</h2>
					<div className="settings-database-status">
						<StatusPill tone={schemaVersion ? "success" : "neutral"}>
							{schemaVersion
								? `SQLite · schema ${schemaVersion}`
								: "Đang kiểm tra SQLite"}
						</StatusPill>
					</div>
				</div>
				<div className="settings-data-grid">
					<article className="settings-data-card">
						<div>
							<h3>Xuất backup</h3>
							<p>
								Lưu toàn bộ dữ liệu hiện tại ra tệp sao lưu để sử dụng khi cần.
							</p>
						</div>
						<button
							className="button secondary"
							type="button"
							onClick={() => void exportBackup()}
						>
							<FileDown /> Xuất backup
						</button>
					</article>
					<article className="settings-data-card">
						<div>
							<h3>Nhập backup</h3>
							<p>Khôi phục dữ liệu từ tệp backup đã xuất trước đó.</p>
						</div>
						<input
							ref={backupInput}
							type="file"
							accept="application/json,.json"
							hidden
							onChange={(event) => {
								chooseBackup(event.target.files?.[0]);
								event.target.value = "";
							}}
						/>
						<button
							className="button secondary"
							type="button"
							onClick={() => backupInput.current?.click()}
						>
							<FileUp /> Chọn file backup
						</button>
					</article>
					<article className="settings-data-card">
						<div>
							<h3>Bản sao lưu tự động</h3>
							<p>
								Máy chủ tự sao lưu mỗi ngày. Chọn một bản để đưa dữ liệu về thời
								điểm đó.
							</p>
						</div>
						<button
							className="button secondary"
							type="button"
							onClick={() => setShowAutomaticRestore(true)}
						>
							<ArchiveRestore /> Chọn bản sao lưu
						</button>
					</article>
					<article className="settings-data-card">
						<div>
							<h3>Mã khôi phục quản trị viên</h3>
							<p>
								Tạo mã dùng một lần để đặt lại mật khẩu Admin ngay trên máy
								chính.
							</p>
						</div>
						<button
							className="button secondary"
							type="button"
							onClick={() => {
								void settingsRepository
									.generateRecoveryCode()
									.then(({ code }) => setRecoveryCode(code))
									.catch((error) =>
										showNotice(
											"error",
											errorMessage(error, "Không thể tạo mã khôi phục."),
										),
									);
							}}
						>
							<KeyRound /> Tạo mã khôi phục
						</button>
					</article>
					<article className="settings-data-card settings-data-danger">
						<div>
							<h3>Xóa sạch dữ liệu</h3>
							<p>
								Chọn từng nhóm dữ liệu cần xóa; tài khoản và quyền luôn được giữ
								lại.
							</p>
						</div>
						<button
							className="button danger"
							type="button"
							onClick={() => setShowDeleteDialog(true)}
						>
							<Trash2 /> Xóa sạch dữ liệu
						</button>
					</article>
				</div>
			</section>

			{recoveryCode && (
				<Dialog
					title="Lưu mã khôi phục"
					notice="info"
					subtitle="Mã này chỉ hiển thị một lần và sẽ bị vô hiệu sau khi dùng."
					footer={
						<button
							type="button"
							className="button primary"
							onClick={() => setRecoveryCode(null)}
						>
							Đã lưu mã
						</button>
					}
					onClose={() => setRecoveryCode(null)}
					onConfirm={async () => {}}
				>
					<p className="confirm-message">
						Cất mã này ở nơi riêng tư. Người có mã có thể đặt lại mật khẩu quản
						trị viên trên máy chính.
					</p>
					<code className="recovery-code">{recoveryCode}</code>
				</Dialog>
			)}

			{backupFile && (
				<Dialog
					title="Nhập backup"
					notice="warning"
					confirmClassName="danger"
					subtitle="Dữ liệu nghiệp vụ hiện tại sẽ được thay thế bằng dữ liệu trong tệp backup."
					confirmLabel="Nhập backup"
					onClose={() => setBackupFile(null)}
					onConfirm={async () => {
						await settingsRepository.restore(backupFile);
						setBackupFile(null);
						showNotice("success", `Đã nhập backup: ${backupName}.`);
						window.location.reload();
					}}
				>
					<p className="confirm-message">
						Tệp <strong>{backupName}</strong> sẽ khôi phục phiếu cước, MISA,
						CRM, danh mục, nhân viên, lịch sử tính xăng, km đã ghi nhớ và nhận
						diện doanh nghiệp. Tài khoản và phân quyền không bị thay đổi.
					</p>
				</Dialog>
			)}
			{showAutomaticRestore && (
				<AutomaticRestoreDialog
					onClose={() => setShowAutomaticRestore(false)}
					onRestored={() => showNotice("success", "Đã khôi phục bản sao lưu.")}
				/>
			)}
			{showDeleteDialog && (
				<DeleteDataDialog
					onClose={() => setShowDeleteDialog(false)}
					onDeleted={() => showNotice("success", "Đã xóa dữ liệu đã chọn.")}
				/>
			)}
		</>
	);
}
