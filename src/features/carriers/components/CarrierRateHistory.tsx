import {
	ArrowRight,
	ChevronDown,
	CornerDownRight,
	FileText,
	History,
} from "lucide-react";
import { useCallback, useState } from "react";
import type { CarrierRateChange } from "../../../domain/carriers/carrier.model";
import { carrierRepository } from "../../../domain/carriers/carrier.repository";
import { ApiError } from "../../../shared/api/client";
import { formatDateTime, formatMoney } from "../../../shared/lib/format";
import { useQuery } from "../../../shared/lib/useQuery";
import { Alert } from "../../../shared/ui/Alert";
import { Pagination } from "../../../shared/ui/Pagination";
import { LoadingState } from "../../../shared/ui/Panel";
import { StatusPill } from "../../../shared/ui/StatusPill";

const sources = {
	rates: "Bảng cước đơn vị",
	entry: "Phiếu gửi hàng",
	excel: "Nhập Excel",
};

function RateValues({ from, to }: { from?: string; to?: string }) {
	const compare = from !== undefined && to !== undefined && from !== to;
	return (
		<span className="rate-values">
			{compare && (
				<>
					<span>
						<span className="visually-hidden">Trước </span>
						{from || "—"}
					</span>
					<ArrowRight size={15} aria-hidden="true" />
				</>
			)}
			<strong>
				{compare && <span className="visually-hidden">Sau </span>}
				{(to ?? from) || "—"}
			</strong>
		</span>
	);
}

function ChangeRow({ change }: { change: CarrierRateChange }) {
	const { before, after, at, username, source } = change;
	const [time, date] = formatDateTime(at).split(" ");
	const oldTotal = before && before.transportFee + before.gateFee;
	const newTotal = after && after.transportFee + after.gateFee;
	const delta =
		oldTotal !== null && newTotal !== null ? newTotal - oldTotal : null;
	const rows: [string, string | undefined, string | undefined][] = [];
	if (before && after) {
		if (before.spec !== after.spec)
			rows.push(["Quy cách", before.spec, after.spec]);
		if (before.isDefault !== after.isDefault)
			rows.push([
				"Áp dụng mặc định",
				before.isDefault ? "Có" : "Không",
				after.isDefault ? "Có" : "Không",
			]);
	}
	for (const [key, label] of [
		["transportFee", "Cước vận chuyển"],
		["gateFee", "Phí vào cổng"],
	] as const) {
		if (before?.[key] !== after?.[key])
			rows.push([
				label,
				before ? formatMoney(before[key]) : undefined,
				after ? formatMoney(after[key]) : undefined,
			]);
	}
	if ((before?.note ?? "") !== (after?.note ?? ""))
		rows.push(["Ghi chú", before?.note, after?.note]);
	return (
		<details className="rate-change">
			<summary className="rate-history-row">
				<span className="rate-spec">
					<strong>{after?.spec ?? before?.spec}</strong>
					<StatusPill tone={!after ? "danger" : before ? "info" : "success"}>
						{!after ? "Xóa" : before ? "Sửa" : "Thêm"}
					</StatusPill>
				</span>
				<span className="rate-total">
					<span className="visually-hidden">Tổng chuẩn </span>
					<RateValues
						from={oldTotal === null ? undefined : formatMoney(oldTotal)}
						to={newTotal === null ? undefined : formatMoney(newTotal)}
					/>
				</span>
				<span
					className={`rate-delta${delta ? (delta > 0 ? " is-up" : " is-down") : ""}`}
				>
					<span className="visually-hidden">Chênh lệch </span>
					{delta === null
						? "—"
						: delta === 0
							? "Không đổi"
							: `${delta > 0 ? "+" : ""}${formatMoney(delta)}`}
				</span>
				<span className="rate-actor">
					<span>{username || "Hệ thống"}</span>
					<time dateTime={at}>
						{time} · {date}
					</time>
				</span>
				<ChevronDown aria-hidden="true" size={16} />
			</summary>
			<div className="rate-change-detail">
				<dl>
					{rows.map(([label, from, to]) => (
						<div key={label} className="rate-history-row">
							<dt>
								<CornerDownRight size={15} aria-hidden="true" />
								{label}
							</dt>
							<dd>
								<RateValues from={from} to={to} />
							</dd>
						</div>
					))}
				</dl>
				<small title="Nguồn thay đổi">
					<FileText size={14} aria-hidden="true" />
					<span className="visually-hidden">Nguồn thay đổi </span>
					{sources[source]}
				</small>
			</div>
		</details>
	);
}

export function CarrierRateHistory({
	carrierId,
	customerId,
}: {
	carrierId: number;
	customerId: number;
}) {
	const [page, setPage] = useState(1);
	const query = useCallback(async () => {
		try {
			return await carrierRepository.rateHistory(carrierId, customerId, page);
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 405)
				throw new Error(
					"Máy chủ đang dùng phiên bản cũ. Cần cập nhật máy chủ để xem lịch sử thay đổi cước.",
				);
			throw cause;
		}
	}, [carrierId, customerId, page]);
	const { current, error, reload } = useQuery(
		query,
		"Không tải được lịch sử thay đổi cước.",
	);
	if (error)
		return (
			<Alert
				tone="error"
				action={
					<button
						className="button secondary"
						type="button"
						onClick={() => void reload()}
					>
						Thử lại
					</button>
				}
			>
				{error}
			</Alert>
		);
	if (!current) return <LoadingState />;
	if (!current.total)
		return (
			<div className="rate-history-empty">
				<History size={24} aria-hidden="true" />
				Chưa có thay đổi cước nào được ghi nhận.
			</div>
		);
	return (
		<section className="rate-history" aria-label="Lịch sử thay đổi cước">
			<div className="rate-history-row rate-history-heading" aria-hidden="true">
				<span>Quy cách</span>
				<span>Tổng chuẩn (đ)</span>
				<span>Chênh lệch</span>
				<span>Người thực hiện</span>
			</div>
			{current.items.map((change) => (
				<ChangeRow key={change.id} change={change} />
			))}
			<Pagination
				page={current.page}
				pageCount={current.pageCount}
				onPageChange={setPage}
				range={{
					total: current.total,
					size: current.pageSize,
					itemLabel: "thay đổi",
				}}
				label="Phân trang lịch sử thay đổi cước"
			/>
		</section>
	);
}
