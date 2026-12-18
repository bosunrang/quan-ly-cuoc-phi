import { ImagePlus, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AppSettings } from "../../domain/settings/settings.model";
import { Alert, type AlertTone } from "../../shared/ui/Alert";
import { SettingsDataPanel } from "./SettingsDataPanel";
import { VietMapSettings } from "./VietMapSettings";

interface SettingsPageProps {
	settings: AppSettings;
	schemaVersion: number | null;
	onSave: (settings: AppSettings) => Promise<boolean>;
}

export function SettingsPage({
	settings,
	schemaVersion,
	onSave,
}: SettingsPageProps) {
	const fileInput = useRef<HTMLInputElement>(null);
	const [fileName, setFileName] = useState("Chưa chọn tệp");
	const [notice, setNotice] = useState<{
		tone: AlertTone;
		message: string;
	} | null>(null);
	const [companyName, setCompanyName] = useState(settings.companyName);
	const [companyAddress, setCompanyAddress] = useState(settings.companyAddress);
	const [displayName, setDisplayName] = useState(settings.displayName);
	const [tagline, setTagline] = useState(settings.tagline);
	const [logoDataUrl, setLogoDataUrl] = useState<string | null>(
		settings.logoDataUrl,
	);
	const noticeTimer = useRef<number | null>(null);

	useEffect(() => {
		setCompanyName(settings.companyName);
		setCompanyAddress(settings.companyAddress);
		setDisplayName(settings.displayName);
		setTagline(settings.tagline);
		setLogoDataUrl(settings.logoDataUrl);
	}, [settings]);

	const showNotice = (tone: AlertTone, message: string) => {
		if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
		setNotice({ tone, message });
		noticeTimer.current = window.setTimeout(() => {
			setNotice(null);
			noticeTimer.current = null;
		}, 2200);
	};

	useEffect(
		() => () => {
			if (noticeTimer.current !== null)
				window.clearTimeout(noticeTimer.current);
		},
		[],
	);

	const save = async (next: AppSettings, successMessage: string) => {
		if (await onSave(next)) showNotice("success", successMessage);
		else showNotice("error", "Không lưu được cài đặt. Vui lòng thử lại.");
	};

	return (
		<div className="settings-page">
			{notice && (
				<div className="settings-toast" role="status">
					<Alert tone={notice.tone}>{notice.message}</Alert>
				</div>
			)}

			<section className="settings-profile-grid">
				<form
					className="panel settings-form-card"
					onSubmit={(event) => {
						event.preventDefault();
						void save(
							{
								...settings,
								companyName: companyName.trim(),
								companyAddress: companyAddress.trim(),
							},
							"Đã lưu thông tin doanh nghiệp.",
						);
					}}
				>
					<div className="settings-form-head form-title">
						<h2>Thông tin doanh nghiệp</h2>
					</div>
					<div className="settings-form-body">
						<label>
							Tên doanh nghiệp
							<input
								placeholder="Nhập tên doanh nghiệp"
								value={companyName}
								onChange={(event) => setCompanyName(event.target.value)}
							/>
						</label>
						<label>
							Địa chỉ
							<input
								placeholder="Nhập địa chỉ doanh nghiệp"
								value={companyAddress}
								onChange={(event) => setCompanyAddress(event.target.value)}
							/>
						</label>
						<button className="button primary" type="submit">
							<Save size={16} /> Lưu thông tin
						</button>
					</div>
				</form>

				<form
					className="panel settings-form-card"
					onSubmit={(event) => {
						event.preventDefault();
						void save(
							{
								...settings,
								displayName: displayName.trim(),
								tagline: tagline.trim(),
								logoDataUrl,
							},
							"Đã lưu tên và nhận diện phần mềm.",
						);
					}}
				>
					<div className="settings-form-head form-title">
						<h2>Logo &amp; tên phần mềm</h2>
					</div>
					<div className="settings-brand-body">
						<div className="settings-brand-fields">
							<label>
								Tên hiển thị
								<input
									value={displayName}
									onChange={(event) => setDisplayName(event.target.value)}
								/>
							</label>
							<label>
								Dòng phụ
								<input
									value={tagline}
									onChange={(event) => setTagline(event.target.value)}
								/>
							</label>
							<div className="settings-brand-actions">
								<button className="button primary" type="submit">
									<Save size={16} /> Lưu logo
								</button>
								<button
									className="button secondary"
									type="button"
									onClick={() => {
										setLogoDataUrl(null);
										setFileName("Chưa chọn tệp");
										if (fileInput.current) fileInput.current.value = "";
										showNotice(
											"info",
											"Đã bỏ ảnh logo. Bấm Lưu logo để xác nhận.",
										);
									}}
								>
									Bỏ ảnh logo
								</button>
							</div>
						</div>

						<div className="settings-logo-tools">
							<span className="settings-field-label">Logo hiện tại</span>
							<div className="settings-logo-preview">
								<div className="settings-logo-mark">
									{logoDataUrl ? (
										<img src={logoDataUrl} alt="Logo đang chọn" />
									) : (
										"CP"
									)}
								</div>
								<div>
									<strong>{displayName || "Tên phần mềm"}</strong>
									<small>{tagline || "Dòng phụ"}</small>
								</div>
							</div>
							<span className="settings-field-label">Chọn ảnh logo</span>
							<div className="settings-file-row">
								<input
									ref={fileInput}
									type="file"
									accept="image/png,image/jpeg,image/webp"
									hidden
									onChange={(event) => {
										const file = event.target.files?.[0];
										setFileName(file?.name || "Chưa chọn tệp");
										if (!file) return;
										if (file.size > 1_000_000) {
											showNotice("warning", "Logo phải nhỏ hơn 1 MB.");
											return;
										}
										const reader = new FileReader();
										reader.onload = () =>
											setLogoDataUrl(
												typeof reader.result === "string"
													? reader.result
													: null,
											);
										reader.readAsDataURL(file);
									}}
								/>
								<button
									className="button secondary"
									type="button"
									onClick={() => fileInput.current?.click()}
								>
									<ImagePlus size={16} /> Chọn tệp
								</button>
								<span>{fileName}</span>
							</div>
							<p>Nên dùng ảnh vuông PNG/JPG, dung lượng nhỏ.</p>
						</div>
					</div>
				</form>
			</section>
			<VietMapSettings showNotice={showNotice} />
			<SettingsDataPanel
				schemaVersion={schemaVersion}
				showNotice={showNotice}
			/>
		</div>
	);
}
