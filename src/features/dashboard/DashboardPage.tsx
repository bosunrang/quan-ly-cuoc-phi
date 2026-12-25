import {
	Fuel,
	LayoutGrid,
	ReceiptText,
	Truck,
	WalletCards,
} from "lucide-react";
import { useCallback, useState } from "react";
import type {
	DashboardData,
	DashboardFilters,
} from "../../domain/dashboard/dashboard.model";
import { dashboardRepository } from "../../domain/dashboard/dashboard.repository";
import {
	formatDate,
	formatMoney,
	formatPercent,
	todayIso,
} from "../../shared/lib/format";
import { useQuery } from "../../shared/lib/useQuery";
import { formatVariance, varianceTone } from "../../shared/lib/variance";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { EmptyState, LoadingState, PanelHeader } from "../../shared/ui/Panel";
import { QueryStatus } from "../../shared/ui/QueryStatus";
import { StatCard } from "../../shared/ui/StatCard";

const parts = [
	["transport", "Cước vận chuyển", "transport"],
	["gate", "Phí vào cổng", "gate"],
	["other", "Chi phí khác", "other"],
	["fuel", "Tiền xăng", "fuel"],
] as const;
const DASHBOARD_FROM_DRAFT_KEY = "cuocphi.dashboard-from-draft";
const DASHBOARD_TO_DRAFT_KEY = "cuocphi.dashboard-to-draft";

function savedDashboardDate(key: string) {
	const value = sessionStorage.getItem(key) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIso();
}

function defaults(): DashboardFilters {
	return {
		from: savedDashboardDate(DASHBOARD_FROM_DRAFT_KEY),
		to: savedDashboardDate(DASHBOARD_TO_DRAFT_KEY),
	};
}
function Bar({
	transport,
	gate,
	other,
	fuel,
}: Pick<
	DashboardData["daily"][number],
	"transport" | "gate" | "other" | "fuel"
>) {
	const total = transport + gate + other + fuel;
	return (
		<span className="dash-bar">
			{parts.map(([key, , tone]) => {
				const value = { transport, gate, other, fuel }[key];
				return value ? (
					<i key={key} className={tone} style={{ flex: value / total }} />
				) : null;
			})}
		</span>
	);
}

export function DashboardPage() {
	const [filters, setFilters] = useState(defaults);
	const query = useCallback(() => dashboardRepository.get(filters), [filters]);
	const {
		data: catalog,
		current,
		error,
		refreshing,
		reload,
	} = useQuery(
		query,
		"Không tải được tổng quan.",
		filters.employeeId
			? undefined
			: "dashboard:" + filters.from + "/" + filters.to,
	);
	const rememberDate = (key: string, field: "from" | "to", value: string) => {
		sessionStorage.setItem(key, value);
		setFilters((current) => ({ ...current, [field]: value }));
	};
	return (
		<div className="dashboard-page">
			<section className="panel dashboard-intro">
				<span className="dashboard-icon">
					<LayoutGrid data-icon="xl" />
				</span>
				<div>
					<h2>Tổng quan chi phí</h2>
					<p>Tình hình cước phí, nhiên liệu và giao hàng trong kỳ đã chọn.</p>
				</div>
				<div className="dashboard-filters">
					{catalog?.scope === "all" && (
						<label className="dashboard-filter-field dashboard-employee-filter">
							Nhân viên
							<select
								value={filters.employeeId ?? ""}
								onChange={(event) =>
									setFilters((current) => ({
										...current,
										employeeId: event.target.value || undefined,
									}))
								}
							>
								<option value="">Tất cả nhân viên</option>
								{catalog.employees.map((item) => (
									<option key={item.id} value={item.id}>
										{item.name}
									</option>
								))}
							</select>
						</label>
					)}
					<div className="dashboard-filter-field">
						Từ ngày
						<DateInput
							value={filters.from}
							ariaLabel="Từ ngày tổng quan"
							onChange={(from) =>
								rememberDate(DASHBOARD_FROM_DRAFT_KEY, "from", from)
							}
						/>
					</div>
					<div className="dashboard-filter-field">
						Đến ngày
						<DateInput
							value={filters.to}
							ariaLabel="Đến ngày tổng quan"
							onChange={(to) => rememberDate(DASHBOARD_TO_DRAFT_KEY, "to", to)}
						/>
					</div>
				</div>
			</section>
			<QueryStatus error={error} reload={reload} refreshing={refreshing} />
			{current ? (
				<DashboardResults data={current} />
			) : (
				!error && <LoadingState />
			)}
		</div>
	);
}
function DashboardResults({ data }: { data: DashboardData }) {
	const maxDaily = Math.max(...data.daily.map((item) => item.total), 1);
	// Dữ liệu tháng luôn giữ dấu, kể cả khi máy chủ cũ còn trả tổng trị tuyệt đối.
	const netVariance = data.monthlyVariance.reduce(
		(sum, item) => sum + item.difference,
		0,
	);
	const maxMonthlyVariance = Math.max(
		...data.monthlyVariance.flatMap((item) => [
			item.standardFee,
			item.actualFee,
		]),
		1,
	);
	const costTotal = Math.max(
		data.summary.transport +
			data.summary.gate +
			data.summary.other +
			data.summary.fuel,
		1,
	);
	const costShares = parts.map(([key, label, tone]) => ({
		key,
		label,
		tone,
		amount: data.summary[key],
		share: (data.summary[key] / costTotal) * 100,
	}));
	// Chưa có chi phí: vòng trống, không tô kín màu của mục cuối (tiền xăng).
	const hasCost = costShares.some((item) => item.amount > 0);
	// Phần trong suốt để lộ đúng họa tiết tiền xăng dùng trên cột và chú giải.
	const [transport, gate, other] = costShares;
	const gateEnd = transport.share + gate.share;
	const fuelStart = Math.min(100, gateEnd + other.share);
	const costGradient = !hasCost
		? "var(--surface-muted)"
		: `conic-gradient(var(--chart-transport) 0 ${transport.share}%, var(--chart-gate) 0 ${gateEnd}%, var(--chart-other) 0 ${fuelStart}%, transparent 0), var(--chart-fuel-pattern)`;

	return (
		<>
			<section className="stat-overview">
				<StatCard
					icon={<Truck data-icon="lg" />}
					tone="success"
					label="Tổng thanh toán"
					value={formatMoney(data.summary.total)}
				/>
				<StatCard
					icon={<ReceiptText data-icon="lg" />}
					tone="neutral"
					label="Phiếu cước"
					value={String(data.summary.entries)}
				/>
				<StatCard
					icon={<Fuel data-icon="lg" />}
					tone="info"
					label="Tiền xăng"
					value={formatMoney(data.summary.fuel)}
				/>
				<StatCard
					icon={<WalletCards data-icon="lg" />}
					tone={varianceTone(netVariance)}
					highlight
					label="Chênh lệch ròng"
					value={formatVariance(netVariance)}
				/>
			</section>
			<section className="dashboard-grid">
				<section className="panel dashboard-panel">
					<PanelHeader
						title="Chi phí theo ngày"
						description="Cước vận chuyển, phí vào cổng, chi phí khác và tiền xăng."
					/>
					{data.daily.length ? (
						<div className="dash-daily" data-dense={data.daily.length > 14}>
							{data.daily.map((item) => (
								<div key={item.day}>
									<span
										className="dash-day-track"
										role="img"
										aria-label={`${formatDate(item.day)} · ${formatMoney(item.total)}`}
										title={[
											formatDate(item.day),
											formatMoney(item.total),
											...parts.map(
												([key, label]) =>
													`${label} · ${formatMoney(item[key])}`,
											),
										].join("\n")}
									>
										<span
											style={{
												height: `${Math.max((item.total / maxDaily) * 100, 3)}%`,
											}}
										>
											<Bar {...item} />
										</span>
									</span>
									<small aria-hidden="true">
										{formatDate(item.day).slice(0, 5)}
									</small>
								</div>
							))}
						</div>
					) : (
						<EmptyState>Chưa có chi phí trong kỳ.</EmptyState>
					)}
				</section>
				<section className="panel dashboard-panel dash-cost-panel">
					<PanelHeader
						title="Cơ cấu tổng chi phí"
						description="Tỷ trọng cước vận chuyển, phí cổng, chi phí khác và tiền xăng."
					/>
					<div className="dash-cost-overview">
						<div className="dash-donut" style={{ background: costGradient }}>
							<div>
								<small>Tổng chi phí</small>
								<strong>{formatMoney(data.summary.total)}</strong>
							</div>
						</div>
						<div className="dash-costs">
							{costShares.map((item) => (
								<div key={item.key}>
									<span>
										<i className={item.tone} />
										{item.label}
									</span>
									<small>{formatPercent(item.share)}</small>
									<b>{formatMoney(item.amount)}</b>
								</div>
							))}
						</div>
					</div>
				</section>
			</section>
			<section className="panel dashboard-panel dash-variance">
				<PanelHeader
					title="Chênh lệch cước theo tháng"
					description="Đối chiếu tổng cước thực tế với mức cước thiết lập trên các phiếu chênh lệch."
				/>
				{data.monthlyVariance.length ? (
					<div className="dash-variance-chart">
						<div className="dash-variance-legend">
							<span>
								<i className="standard" /> Cước thiết lập
							</span>
							<span>
								<i className="actual" /> Cước thực tế
							</span>
						</div>
						<div className="dash-monthly-variance">
							{data.monthlyVariance.map((item) => (
								<div key={item.month}>
									<div className="dash-monthly-bars">
										<span
											className="standard"
											style={{
												height: `${Math.max((item.standardFee / maxMonthlyVariance) * 100, 3)}%`,
											}}
										/>
										<span
											className="actual"
											style={{
												height: `${Math.max((item.actualFee / maxMonthlyVariance) * 100, 3)}%`,
											}}
										/>
									</div>
									<strong
										className="tone-text"
										data-tone={varianceTone(item.difference)}
									>
										{formatVariance(item.difference)}
									</strong>
									<small>{item.month.split("-").reverse().join("/")}</small>
								</div>
							))}
						</div>
					</div>
				) : (
					<EmptyState>Chưa có chênh lệch cước trong kỳ.</EmptyState>
				)}
			</section>
		</>
	);
}
