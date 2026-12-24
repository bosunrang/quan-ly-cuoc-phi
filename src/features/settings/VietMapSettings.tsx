import { KeyRound, PlugZap, Save } from "lucide-react";
import { useState } from "react";
import {
	settingsRepository,
	type VietMapStatus,
} from "../../domain/settings/settings.repository";
import { ApiError } from "../../shared/api/client";
import { useQuery } from "../../shared/lib/useQuery";
import { Alert, type AlertTone } from "../../shared/ui/Alert";
import { StatusPill } from "../../shared/ui/StatusPill";

const labels = {
	none: "Chưa cấu hình",
	environment: "Dùng khóa máy chủ",
	saved: "Đã lưu khóa",
	unreadable: "Không đọc được khóa",
};

interface Props {
	showNotice: (tone: AlertTone, message: string) => void;
}

export function VietMapSettings({ showNotice }: Props) {
	const {
		current,
		error: statusError,
		refreshing,
	} = useQuery(
		settingsRepository.vietMapStatus,
		"Không tải được trạng thái VietMap.",
		"vietmap-status",
	);
	const [saved, setSource] = useState<VietMapStatus["source"] | null>(null);
	const source =
		saved ?? current?.source ?? (statusError ? "unreadable" : null);
	const [key, setKey] = useState("");
	const [pending, setPending] = useState<"save" | "check" | null>(null);
	const [feedback, setFeedback] = useState<{
		tone: AlertTone;
		message: string;
	} | null>(null);
	const configured = source === "saved" || source === "environment";
	const disabled = refreshing || !source || pending !== null;
	const draft = key.trim();

	const check = async () => {
		if (disabled || (!draft && !configured)) return;
		setPending("check");
		setFeedback(null);
		try {
			const result = await settingsRepository.checkVietMapKey(
				draft || undefined,
			);
			setFeedback(
				result.ok
					? {
							tone: "success",
							message: draft
								? "Kết nối thành công với khóa vừa nhập. Bấm Lưu khóa để áp dụng."
								: "Kết nối thành công. Khóa hiện tại dùng được cho tra địa chỉ và tính km.",
						}
					: { tone: "error", message: result.message },
			);
		} catch (cause) {
			setFeedback({
				tone: "error",
				message:
					cause instanceof ApiError && cause.status === 400
						? cause.message
						: "Chưa kiểm tra được kết nối VietMap. Vui lòng thử lại.",
			});
		} finally {
			setPending(null);
		}
	};

	const save = async () => {
		if (disabled || !draft) return;
		setPending("save");
		setFeedback(null);
		try {
			const status = await settingsRepository.saveVietMapKey(draft);
			setSource(status.source);
			setKey("");
			showNotice("success", "Đã lưu khóa VietMap cho cả hai thẻ tính xăng.");
		} catch (cause) {
			setFeedback({
				tone: "error",
				message:
					cause instanceof ApiError
						? cause.message
						: "Không lưu được khóa VietMap. Vui lòng thử lại.",
			});
		} finally {
			setPending(null);
		}
	};
	return (
		<form
			className="panel settings-form-card"
			onSubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<div className="settings-data-head form-title">
				<KeyRound data-icon="lg" />
				<h2>Kết nối VietMap</h2>
				<div className="settings-database-status">
					<StatusPill
						tone={
							source === "unreadable"
								? "warning"
								: configured
									? "info"
									: "neutral"
						}
					>
						{source ? labels[source] : "Đang tải…"}
					</StatusPill>
				</div>
			</div>
			<div className="settings-form-body">
				<div className="settings-vietmap-row">
					<label>
						Khóa API VietMap
						<input
							type="password"
							autoComplete="new-password"
							spellCheck={false}
							placeholder={
								configured
									? "Nhập khóa mới để thay khóa hiện tại"
									: "Nhập khóa API VietMap"
							}
							value={key}
							disabled={disabled}
							onChange={(e) => {
								setKey(e.target.value);
								setFeedback(null);
							}}
						/>
					</label>
					<div className="settings-brand-actions">
						<button
							className="button secondary"
							type="button"
							onClick={() => void check()}
							disabled={disabled || (!draft && !configured)}
							title={
								draft
									? "Kiểm tra khóa vừa nhập, chưa lưu thay đổi"
									: "Kiểm tra khóa đang dùng"
							}
						>
							<PlugZap />{" "}
							{pending === "check" ? "Đang kiểm tra…" : "Kiểm tra kết nối"}
						</button>
						<button
							className="button primary"
							type="submit"
							disabled={disabled || !draft}
						>
							<Save /> {pending === "save" ? "Đang lưu…" : "Lưu khóa"}
						</button>
					</div>
				</div>
				{feedback && (
					<div role="status">
						<Alert tone={feedback.tone}>{feedback.message}</Alert>
					</div>
				)}
			</div>
		</form>
	);
}
