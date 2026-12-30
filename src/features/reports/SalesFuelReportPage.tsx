import { Fuel, MapPin, Route, Users } from "lucide-react";
import { useCallback, useState } from "react";
import { reportRepository } from "../../domain/reports/report.repository";
import {
	formatDate,
	formatMoney,
	monthStartIso,
	todayIso,
} from "../../shared/lib/format";
import { useQuery } from "../../shared/lib/useQuery";
import { Alert } from "../../shared/ui/Alert";
import { DateInput } from "../../shared/ui/DateInput/DateInput";
import { Pagination } from "../../shared/ui/Pagination";
import { EmptyState, LoadingState } from "../../shared/ui/Panel";
import { ResponsiveTable } from "../../shared/ui/ResponsiveTable";
import { StatCard } from "../../shared/ui/StatCard";
import { ReportActions } from "./ReportActions";
import { ReportIntro } from "./ReportIntro";

const km = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

export function SalesFuelReportPage() {
	const [filter, setFilter] = useState(() => ({
		from: monthStartIso(),
		to: todayIso(),
		code: "",
		page: 1,
	}));
	const { from, to, code, page } = filter;
	const [error, setError] = useState<string | null>(null);
	const change = (next: Partial<typeof filter>) => {
		setError(null);
		setFilter((current) => ({ ...current, page: 1, ...next }));
	};
	const query = useCallback(
		() => reportRepository.salesFuel(from, to, code, page),
		[from, to, code, page],
	);
	const {
		data,
		current,
		loading,
		error: loadError,
		reload,
	} = useQuery(query, "Không tải được báo cáo xăng kinh doanh.");
	const stats = current?.summary;
	const ownCode = data?.ownCode;
	return (
		<>
			{(loadError || error) && <Alert tone="error">{loadError ?? error}</Alert>}
			<ReportIntro section="sales-fuel" personal={!!ownCode}>
				<ReportActions
					filters={{ type: "sales-fuel", from, to, code: ownCode ?? code }}
					disabled={!stats?.routes}
					setError={setError}
				/>
			</ReportIntro>
			<section
				className="stat-overview stat-overview-compact"
				aria-busy={loading}
			>
				<StatCard
					icon={<Users data-icon="lg" />}
					tone="neutral"
					label="Nhân viên"
					value={String(stats?.employees ?? "—")}
				/>
				<StatCard
					icon={<MapPin data-icon="lg" />}
					tone="info"
					label="Lộ trình đã lưu"
					value={String(stats?.routes ?? "—")}
				/>
				<StatCard
					icon={<Route data-icon="lg" />}
					tone="neutral"
					label="Tổng quãng đường"
					value={stats ? `${km.format(stats.distanceKm)} km` : "—"}
				/>
				<StatCard
					icon={<Fuel data-icon="lg" />}
					tone="success"
					highlight
					label="Tổng tiền xăng (đ)"
					value={stats ? formatMoney(stats.totalFee) : "—"}
				/>
			</section>
			<section className="panel catalog-panel">
				<div className="report-variance-filters sales-report-filters">
					<label className="field">
						<span>Nhân viên</span>
						<select
							value={ownCode ?? code}
							disabled={!!ownCode || !data}
							onChange={(e) => change({ code: e.target.value })}
						>
							{data && !ownCode && (
								<option value="">Tất cả nhân viên kinh doanh</option>
							)}
							{data?.employees.map((e) => (
								<option key={e.code} value={e.code}>
									{e.name} · {e.code}
								</option>
							))}
						</select>
					</label>
					<div className="field">
						<span>Từ ngày</span>
						<DateInput
							ariaLabel="Từ ngày báo cáo xăng"
							value={from}
							onChange={(from) => change({ from })}
						/>
					</div>
					<div className="field">
						<span>Đến ngày</span>
						<DateInput
							ariaLabel="Đến ngày báo cáo xăng"
							value={to}
							onChange={(to) => change({ to })}
						/>
					</div>
				</div>
				{loading ? (
					<LoadingState />
				) : loadError ? (
					<EmptyState>
						<button
							className="button secondary"
							type="button"
							onClick={() => void reload()}
						>
							Thử lại
						</button>
					</EmptyState>
				) : current?.items.length ? (
					<ResponsiveTable
						label="Bảng kê xăng kinh doanh"
						rows={current.items}
						describe={(day) => ({
							title: day.name,
							subtitle: `${formatDate(day.date)} · ${day.code} · ${km.format(day.distanceKm)} km`,
							value: formatMoney(day.totalFee),
							fields: {
								"Phương tiện": day.vehicle,
								"Giá xăng (đ/lít)": formatMoney(day.fuelPrice),
								...Object.fromEntries(
									day.legs.map((leg) => [
										`Chặng ${leg.order}`,
										<>
											{`${leg.from} → ${leg.to} · ${km.format(leg.km)} km`}
											{leg.activity && (
												<div>
													<strong>Hoạt động</strong> · {leg.activity}
												</div>
											)}
										</>,
									]),
								),
							},
						})}
					>
						<section
							className="table-scroll sales-report-table"
							aria-label="Bảng kê xăng kinh doanh"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: đặt focus để cuộn bảng bằng phím mũi tên.
							tabIndex={0}
						>
							<table className="data-table is-grouped">
								<thead>
									<tr>
										<th scope="col" className="table-order">
											STT
										</th>
										{[
											"Ngày",
											"Nhân viên",
											"Điểm đi",
											"Điểm đến",
											"Hoạt động",
											"Phương tiện",
											"Km",
											"Tổng km",
											"Giá xăng",
											"Tiền xăng",
										].map((label) => (
											<th key={label} scope="col">
												{label}
											</th>
										))}
									</tr>
								</thead>
								{current.items.map((day, i) => {
									const span = day.legs.length;
									return (
										<tbody key={day.id}>
											{day.legs.map((leg, j) => (
												<tr key={leg.order}>
													{j === 0 && (
														<>
															<td rowSpan={span} className="table-order">
																{(current.page - 1) * current.pageSize + i + 1}
															</td>
															<td rowSpan={span}>{formatDate(day.date)}</td>
															<td rowSpan={span}>
																<strong>{day.name}</strong>
																{day.code}
															</td>
														</>
													)}
													<td className="sales-report-address">{leg.from}</td>
													<td className="sales-report-address">{leg.to}</td>
													<td className="sales-report-activity">
														{leg.activity || "—"}
													</td>
													{j === 0 && <td rowSpan={span}>{day.vehicle}</td>}
													<td className="table-number">{km.format(leg.km)}</td>
													{j === 0 && (
														<>
															<td
																className="table-number strong-number"
																rowSpan={span}
															>
																{km.format(day.distanceKm)}
															</td>
															<td className="table-number" rowSpan={span}>
																{formatMoney(day.fuelPrice)}
															</td>
															<td
																className="table-number strong-number"
																rowSpan={span}
															>
																{formatMoney(day.totalFee)}
															</td>
														</>
													)}
												</tr>
											))}
										</tbody>
									);
								})}
							</table>
						</section>
					</ResponsiveTable>
				) : (
					<EmptyState>
						Không có lộ trình kinh doanh đã lưu trong khoảng ngày đã chọn.
					</EmptyState>
				)}
				{current && (
					<Pagination
						label="Phân trang báo cáo xăng"
						page={current.page}
						pageCount={current.pageCount}
						range={{
							total: current.summary.routes,
							size: current.pageSize,
							itemLabel: "lộ trình",
						}}
						onPageChange={(page) => change({ page })}
					/>
				)}
			</section>
		</>
	);
}
