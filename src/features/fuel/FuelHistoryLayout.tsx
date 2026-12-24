import { ClipboardList } from "lucide-react";
import type { ReactNode } from "react";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Field } from "../../shared/ui/Field";

type Range = { from: string; to: string };

interface Props {
	label: string;
	range: Range;
	onRangeChange: (range: Range) => void;
	employee: string;
	onEmployeeChange: (value: string) => void;
	employeeOptions: ReactNode;
	employeeLocked?: boolean;
	children: ReactNode;
}

export function FuelHistoryLayout({
	label,
	range,
	onRangeChange,
	employee,
	onEmployeeChange,
	employeeOptions,
	employeeLocked,
	children,
}: Props) {
	const changeDate = (key: keyof Range, value: string) => {
		if (range[key] === value) return;
		const next = { ...range, [key]: value };
		if (next.from && next.to && next.from > next.to) {
			next[key === "from" ? "to" : "from"] = value;
		}
		onRangeChange(next);
	};
	return (
		<section className="panel fuel-history-panel" aria-label={label}>
			<div className="fuel-section-head">
				<div className="fuel-section-title">
					<span className="fuel-section-icon history">
						<ClipboardList data-icon="lg" />
					</span>
					<strong>Lịch sử</strong>
				</div>
				{(range.from || range.to) && (
					<button
						type="button"
						className="button secondary"
						onClick={() => onRangeChange({ from: "", to: "" })}
					>
						Xóa lọc ngày
					</button>
				)}
			</div>
			<div className="fuel-history-content">
				<div className="fuel-history-filter">
					<Field label="Nhân viên">
						{(id) => (
							<select
								id={id}
								aria-label="Lọc lịch sử theo nhân viên"
								value={employee}
								disabled={employeeLocked}
								onChange={(event) => onEmployeeChange(event.target.value)}
							>
								{employeeOptions}
							</select>
						)}
					</Field>
					<div className="fuel-history-dates">
						<Field label="Từ ngày">
							{(id) => (
								<DateInput
									id={id}
									ariaLabel="Lịch sử từ ngày"
									value={range.from}
									onChange={(value) => changeDate("from", value)}
								/>
							)}
						</Field>
						<Field label="Đến ngày">
							{(id) => (
								<DateInput
									id={id}
									ariaLabel="Lịch sử đến ngày"
									value={range.to}
									onChange={(value) => changeDate("to", value)}
								/>
							)}
						</Field>
					</div>
				</div>
				{children}
			</div>
		</section>
	);
}
