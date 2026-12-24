import {
	Building2,
	History,
	Pencil,
	TableProperties,
	Trash2,
	Truck,
} from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import {
	type Carrier,
	type CarrierCustomerRate,
	type CarrierCustomerRateInput,
	emptyCarrierCustomerRateInput,
} from "../../../domain/carriers/carrier.model";
import { carrierRepository } from "../../../domain/carriers/carrier.repository";
import type { Customer } from "../../../domain/customers/customer.model";
import { formatMoney } from "../../../shared/lib/format";
import { Alert } from "../../../shared/ui/Alert";
import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import { Dialog } from "../../../shared/ui/Dialog";
import { MoneyInput } from "../../../shared/ui/MoneyInput";
import { ResponsiveTable } from "../../../shared/ui/ResponsiveTable";
import { CarrierRateHistory } from "./CarrierRateHistory";

interface Props {
	carrier: Carrier;
	customer: Customer;
	onClose: () => void;
}

const toInput = (rate: CarrierCustomerRate): CarrierCustomerRateInput => ({
	spec: rate.isDefault ? "" : rate.spec,
	isDefault: rate.isDefault,
	transportFee: rate.transportFee,
	gateFee: rate.gateFee,
	note: rate.note,
});

export function CarrierCustomerRatesDialog({
	carrier,
	customer,
	onClose,
}: Props) {
	const transportFeeId = useId();
	const gateFeeId = useId();
	const tabId = useId();
	const [tab, setTab] = useState<"current" | "history">("current");
	const [rates, setRates] = useState<CarrierCustomerRate[]>([]);
	const [form, setForm] = useState<CarrierCustomerRateInput>(
		emptyCarrierCustomerRateInput,
	);
	const [editing, setEditing] = useState<CarrierCustomerRate | null>(null);
	const [removing, setRemoving] = useState<CarrierCustomerRate | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			setLoading(true);
			setRates(
				(await carrierRepository.listCustomerRates(carrier.id, customer.id))
					.items,
			);
			setError(null);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Không tải được bảng cước.",
			);
		} finally {
			setLoading(false);
		}
	}, [carrier.id, customer.id]);

	useEffect(() => {
		void load();
	}, [load]);

	const save = async () => {
		if (tab !== "current") return;
		if (!form.isDefault && !form.spec.trim()) {
			throw new Error("Vui lòng nhập quy cách gửi hàng.");
		}
		if (editing) {
			await carrierRepository.updateCustomerRate(
				carrier.id,
				customer.id,
				editing.id,
				form,
			);
		} else {
			await carrierRepository.createCustomerRate(carrier.id, customer.id, form);
		}
		await load();
		setEditing(null);
		setForm(emptyCarrierCustomerRateInput());
	};

	const startEdit = (rate: CarrierCustomerRate) => {
		setEditing(rate);
		setForm(toInput(rate));
	};

	const remove = async () => {
		if (!removing) return;
		await carrierRepository.removeCustomerRate(
			carrier.id,
			customer.id,
			removing.id,
		);
		if (editing?.id === removing.id) {
			setEditing(null);
			setForm(emptyCarrierCustomerRateInput());
		}
		setRemoving(null);
		await load();
	};

	const renderActions = (rate: CarrierCustomerRate) => (
		<div className="inline-actions">
			<button
				className="row-action"
				type="button"
				title="Sửa mức cước"
				aria-label={`Sửa mức cước ${rate.spec}`}
				onClick={() => startEdit(rate)}
			>
				<Pencil data-icon="sm" />
			</button>
			<button
				className="row-action is-danger"
				type="button"
				title="Xóa mức cước"
				aria-label={`Xóa mức cước ${rate.spec}`}
				onClick={() => setRemoving(rate)}
			>
				<Trash2 data-icon="sm" />
			</button>
		</div>
	);
	const total = form.transportFee + form.gateFee;
	const original = editing ? toInput(editing) : emptyCarrierCustomerRateInput();
	return (
		<>
			<Dialog
				title="Bảng cước đơn vị"
				hasUnsavedChanges={
					form.spec !== original.spec ||
					form.isDefault !== original.isDefault ||
					form.transportFee !== original.transportFee ||
					form.gateFee !== original.gateFee
				}
				subtitle={`Thiết lập quy cách và chi phí khi gửi qua ${carrier.name}`}
				confirmLabel={editing ? "Cập nhật mức cước" : "Lưu quy cách"}
				onConfirm={save}
				footer={
					tab === "history" && (
						<button
							type="button"
							className="button secondary"
							onClick={() => setTab("current")}
						>
							Quay lại bảng cước
						</button>
					)
				}
				onClose={onClose}
				className="dialog-drawer carrier-rates-dialog"
			>
				<section className="carrier-rate-context">
					<div className="carrier-rate-provider">
						<span>
							<Truck data-icon="lg" />
						</span>
						<strong>{carrier.name}</strong>
					</div>
					<div className="carrier-rate-customer">
						<Building2 />
						<span>{customer.customerName}</span>
					</div>
				</section>
				<div
					role="tablist"
					aria-label="Bảng cước đơn vị"
					className="carrier-rate-tabs"
				>
					{(["current", "history"] as const).map((key) => {
						const Icon = key === "current" ? TableProperties : History;
						return (
							<button
								type="button"
								key={key}
								id={`${tabId}-${key}`}
								role="tab"
								aria-selected={tab === key}
								tabIndex={tab === key ? 0 : -1}
								aria-controls={`${tabId}-${key}-panel`}
								onClick={() => setTab(key)}
								onKeyDown={(event) => {
									if (
										!["ArrowLeft", "ArrowRight", "Home", "End"].includes(
											event.key,
										)
									)
										return;
									event.preventDefault();
									const next =
										event.key === "Home"
											? "current"
											: event.key === "End" || key === "current"
												? "history"
												: "current";
									setTab(next);
									document.getElementById(`${tabId}-${next}`)?.focus();
								}}
							>
								<Icon aria-hidden="true" />
								{key === "current"
									? "Bảng cước hiện tại"
									: "Lịch sử thay đổi cước"}
							</button>
						);
					})}
				</div>
				<div
					role="tabpanel"
					id={`${tabId}-history-panel`}
					aria-labelledby={`${tabId}-history`}
					hidden={tab !== "history"}
				>
					{tab === "history" && (
						<CarrierRateHistory
							carrierId={carrier.id}
							customerId={customer.id}
						/>
					)}
				</div>
				<div
					role="tabpanel"
					id={`${tabId}-current-panel`}
					aria-labelledby={`${tabId}-current`}
					className="carrier-current-rates"
					hidden={tab !== "current"}
				>
					{error && <Alert tone="error">{error}</Alert>}
					<section
						className="carrier-rate-list"
						aria-label="Các mức cước đã thiết lập"
					>
						<header className="table-title">
							<strong>Bảng cước đã thiết lập</strong>
						</header>
						{loading ? (
							<p className="carrier-rate-empty">Đang tải bảng cước…</p>
						) : rates.length ? (
							<ResponsiveTable
								label="Bảng cước khách hàng"
								rows={rates}
								describe={(row) => ({
									title: row.spec,
									value: formatMoney(row.transportFee + row.gateFee),
									fields: {
										"Cước vận chuyển": formatMoney(row.transportFee),
										"Phí vào cổng": formatMoney(row.gateFee),
									},
									actions: renderActions(row),
								})}
							>
								<section
									aria-label="Bảng cước khách hàng"
									// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
									tabIndex={0}
									className="table-scroll"
								>
									<table className="data-table">
										<thead>
											<tr>
												<th scope="col">Quy cách</th>
												<th scope="col" className="table-number">
													Cước vận chuyển
												</th>
												<th scope="col" className="table-number">
													Phí vào cổng
												</th>
												<th scope="col" className="table-number">
													Tổng chuẩn
												</th>
												<th scope="col" aria-label="Thao tác" />
											</tr>
										</thead>
										<tbody>
											{rates.map((rate) => (
												<tr key={rate.id}>
													<td>
														<strong>{rate.spec}</strong>
													</td>
													<td className="table-number">
														{formatMoney(rate.transportFee)}
													</td>
													<td className="table-number">
														{formatMoney(rate.gateFee)}
													</td>
													<td className="table-number strong-number">
														{formatMoney(rate.transportFee + rate.gateFee)}
													</td>
													<td>{renderActions(rate)}</td>
												</tr>
											))}
										</tbody>
									</table>
								</section>
							</ResponsiveTable>
						) : (
							<p className="carrier-rate-empty">
								Chưa có quy cách nào. Thêm dòng đầu tiên ở phần bên dưới.
							</p>
						)}
					</section>
					<section className="carrier-rate-form">
						<header className="form-title">
							<strong>
								{editing ? `Chỉnh sửa: ${editing.spec}` : "Thêm quy cách"}
							</strong>
							{editing && (
								<button
									type="button"
									onClick={() => {
										setEditing(null);
										setForm(emptyCarrierCustomerRateInput());
									}}
								>
									Thêm mới
								</button>
							)}
						</header>
						<label className="carrier-rate-default">
							<input
								type="checkbox"
								checked={form.isDefault}
								onChange={(event) =>
									setForm((current) => ({
										...current,
										isDefault: event.target.checked,
									}))
								}
							/>
							<span>
								Áp dụng mặc định cho mọi quy cách chưa có giá riêng (Tất cả)
							</span>
						</label>
						<div className="carrier-rate-inputs">
							<label>
								Quy cách
								<input
									disabled={form.isDefault}
									value={form.isDefault ? "Tất cả" : form.spec}
									onChange={(event) =>
										setForm((current) => ({
											...current,
											spec: event.target.value,
										}))
									}
									placeholder="Ví dụ: 01 thùng nhỏ"
								/>
							</label>
							<label htmlFor={transportFeeId}>
								Cước vận chuyển
								<MoneyInput
									id={transportFeeId}
									value={form.transportFee}
									onValueChange={(transportFee) =>
										setForm((current) => ({
											...current,
											transportFee,
										}))
									}
								/>
							</label>
							<label htmlFor={gateFeeId}>
								Phí vào cổng
								<MoneyInput
									id={gateFeeId}
									value={form.gateFee}
									onValueChange={(gateFee) =>
										setForm((current) => ({
											...current,
											gateFee,
										}))
									}
								/>
							</label>
							<label>
								Tổng chuẩn
								<input value={formatMoney(total)} disabled />
							</label>
						</div>
					</section>
				</div>
			</Dialog>
			{removing && (
				<ConfirmDialog
					title="Xóa mức cước"
					message={`Xóa mức cước “${removing.spec}” của ${customer.customerName}? Việc này không hoàn tác được.`}
					onConfirm={remove}
					onClose={() => setRemoving(null)}
				/>
			)}
		</>
	);
}
