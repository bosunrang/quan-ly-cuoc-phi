import { AlertCircle } from "lucide-react";
import type { EntryRate } from "../../../domain/entries/entry.model";
import type { entryPricing } from "../../../domain/entries/entry.pricing";
import { formatMoney } from "../../../shared/lib/format";
import { Field } from "../../../shared/ui/Field";
import { MoneyInput } from "../../../shared/ui/MoneyInput";
import type { EntryFields } from "./entryForm";

interface Props extends EntryFields {
	pricing: ReturnType<typeof entryPricing>;
	rate: EntryRate | null;
}
export function EntryFeeFields({
	form,
	setForm,
	fieldError,
	pricing,
	rate,
}: Props) {
	const {
		standardUnitFee,
		standardTotal,
		transportTotal,
		difference,
		requiresVarianceReason,
	} = pricing;
	return (
		<>
			{standardUnitFee != null && (
				<div className="entry-rate-standard">
					Cước chuẩn: {formatMoney(standardUnitFee)} đ × {form.quantity ?? 1}
					{" = "}
					<strong>{formatMoney(standardTotal ?? 0)} đ</strong>
					{rate && (
						<>
							{" "}
							· Phí cổng chuẩn: <strong>{formatMoney(rate.gateFee)} đ</strong>
						</>
					)}
				</div>
			)}
			<div className="field-grid entry-fee-fields">
				<Field
					label={
						form.transportUnitFee == null
							? "Tổng cước vận chuyển *"
							: "Đơn giá vận chuyển *"
					}
					error={fieldError(
						transportTotal < 0 ||
							!Number.isSafeInteger(transportTotal) ||
							transportTotal > 1_000_000_000_000,
						transportTotal < 0
							? "Cước vận chuyển không được âm."
							: "Thành tiền cước vượt quá giới hạn hợp lệ.",
					)}
				>
					{(id) => (
						<MoneyInput
							id={id}
							value={form.transportUnitFee ?? form.transportFee}
							placeholder="Nhập cước vận chuyển"
							onValueChange={(value) =>
								setForm((current) =>
									current.transportUnitFee == null
										? { ...current, transportFee: value }
										: { ...current, transportUnitFee: value },
								)
							}
						/>
					)}
				</Field>
				<Field label="Phí vào cổng">
					{(id) => (
						<MoneyInput
							id={id}
							value={form.gateFee}
							placeholder="Để trống nếu không có phí"
							onValueChange={(gateFee) =>
								setForm((current) => ({ ...current, gateFee }))
							}
						/>
					)}
				</Field>
				<Field label="Ghi chú">
					{(id) => (
						<input
							id={id}
							value={form.generalNote}
							placeholder="Nhập ghi chú nếu cần"
							onChange={(event) =>
								setForm((current) => ({
									...current,
									generalNote: event.target.value,
								}))
							}
						/>
					)}
				</Field>
			</div>
			<div className="entry-rate-standard">
				Thành tiền cước:{" "}
				{form.transportUnitFee != null && (
					<>
						{formatMoney(form.transportUnitFee)} đ × {form.quantity ?? 1}
						{" = "}
					</>
				)}
				<strong>{formatMoney(transportTotal)} đ</strong>
			</div>
			{requiresVarianceReason && (
				<div className="entry-rate-warning">
					<AlertCircle size={17} />
					<span>
						Cước vận chuyển {difference > 0 ? "cao hơn" : "thấp hơn"} giá thiết
						lập {formatMoney(Math.abs(difference))} đ. Vui lòng ghi rõ lý do.
					</span>
				</div>
			)}
			{requiresVarianceReason && (
				<Field
					label="Lý do chênh lệch cước"
					error={fieldError(
						!form.rateVarianceNote.trim(),
						"Vui lòng nhập lý do chênh lệch cước.",
					)}
				>
					{(id) => (
						<textarea
							id={id}
							value={form.rateVarianceNote}
							onChange={(event) =>
								setForm((current) => ({
									...current,
									rateVarianceNote: event.target.value,
								}))
							}
							placeholder={
								difference < 0
									? "Ví dụ: Nhà xe giảm giá, áp dụng ưu đãi..."
									: "Ví dụ: Khách yêu cầu giao gấp, thay đổi địa điểm giao..."
							}
						/>
					)}
				</Field>
			)}
		</>
	);
}
