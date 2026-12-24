import {
	CheckCircle2,
	CircleSlash2,
	CopyCheck,
	FileSpreadsheet,
	RefreshCw,
} from "lucide-react";
import type { ReactNode } from "react";
import type {
	ImportCounts,
	ImportFilter,
	ImportRowStatus,
} from "../lib/importPreview";
import { StatusPill } from "./StatusPill";

const groups = [
	["all", "Tổng dòng", FileSpreadsheet],
	["ready", "Sẵn sàng nhập", CheckCircle2],
	["duplicate", "Dòng trùng", CopyCheck],
	["skipped", "Bỏ qua", CircleSlash2],
] as const;

const statusLabels = {
	ready: ["success", "Sẵn sàng", CheckCircle2],
	update: ["info", "Cập nhật", RefreshCw],
	duplicate: ["warning", "Trùng", CopyCheck],
	skipped: ["neutral", "Bỏ qua", CircleSlash2],
} as const;

export function ImportFile({
	name,
	children,
}: {
	name: string;
	children: ReactNode;
}) {
	return (
		<div className="import-file">
			<FileSpreadsheet data-icon="xl" aria-hidden="true" />
			<div>
				<strong title={name}>{name}</strong>
				<span>{children}</span>
			</div>
		</div>
	);
}

export function ImportPreviewLimit({
	visible,
	total,
	ready,
	filtered = false,
}: {
	visible: number;
	total: number;
	ready: number;
	filtered?: boolean;
}) {
	if (!filtered && visible >= total) return null;
	return (
		<p className="import-limit">
			Hiển thị {visible.toLocaleString("vi-VN")}/{total.toLocaleString("vi-VN")}{" "}
			dòng{filtered ? " trong nhóm này" : ""}. Khi xác nhận, hệ thống sẽ xử lý{" "}
			{ready.toLocaleString("vi-VN")} dòng sẵn sàng trong toàn bộ tệp.
		</p>
	);
}

export function ImportRowReason({
	status,
	children,
}: {
	status: ImportRowStatus;
	children: ReactNode;
}) {
	return (
		<small
			className="import-row-reason tone-text"
			data-tone={statusLabels[status][0]}
		>
			{children}
		</small>
	);
}

export function ImportRowBadge({
	status,
	showIcon = false,
}: {
	status: ImportRowStatus;
	showIcon?: boolean;
}) {
	const [tone, label, Icon] = statusLabels[status];
	return (
		<StatusPill
			tone={tone}
			icon={showIcon ? <Icon data-icon="sm" /> : undefined}
		>
			{label}
		</StatusPill>
	);
}

type Props = { counts: ImportCounts } & (
	| { filter: ImportFilter; onFilter: (value: ImportFilter) => void }
	| { filter?: never; onFilter?: never }
);

export function ImportSummary({ counts, filter, onFilter }: Props) {
	return (
		<div className="import-summary">
			{groups.map(([key, label, Icon]) => {
				const content = (
					<>
						<span className="import-summary-icon">
							<Icon aria-hidden="true" />
						</span>
						<span>{label}</span>
						<strong>{counts[key].toLocaleString("vi-VN")}</strong>
					</>
				);
				return onFilter ? (
					<button
						key={key}
						type="button"
						className={`is-${key}`}
						aria-pressed={filter === key}
						onClick={() => onFilter(key)}
					>
						{content}
					</button>
				) : (
					<article key={key} className={`is-${key}`}>
						{content}
					</article>
				);
			})}
		</div>
	);
}
