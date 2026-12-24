import { ChevronDown } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { useMobileLayout } from "../lib/useMobileLayout";

interface Summary {
	title: string;
	subtitle?: string;
	value?: ReactNode;
	fields: Record<string, ReactNode>;
	actions?: ReactNode;
}

// Chỉ dựng một cách xem, giữ nguyên thứ tự, phân trang và thao tác từ bảng.
export function ResponsiveTable<T extends { id: number }>({
	children,
	rows,
	describe,
	label,
	locked,
}: {
	children: ReactNode;
	rows: T[];
	describe: (row: T) => Summary;
	label: string;
	locked?: boolean;
}) {
	const mobile = useMobileLayout();
	const [full, setFull] = useState(false);
	if (!mobile) return children;
	return (
		<>
			<div className="mobile-record-table-toggle">
				<button
					type="button"
					className="button secondary"
					aria-pressed={full}
					onClick={() => setFull(!full)}
				>
					{full ? "Bảng thu gọn" : "Bảng đầy đủ"}
				</button>
			</div>
			{full ? (
				children
			) : (
				<section className="mobile-record-results" aria-label={label}>
					{rows.map((row) => {
						const { title, subtitle, value, fields, actions } = describe(row);
						return (
							<details key={row.id} className="mobile-record-card">
								<summary>
									<span className="mobile-record-summary-copy">
										<strong>{title}</strong>
										{subtitle && <span>{subtitle}</span>}
									</span>
									<strong>{value}</strong>
									<ChevronDown aria-hidden="true" />
								</summary>
								<div className="mobile-record-detail">
									<dl>
										{Object.entries(fields).map(([name, field]) => (
											<Fragment key={name}>
												<dt>{name}</dt>
												<dd>{field}</dd>
											</Fragment>
										))}
									</dl>
									{actions && (
										<div className="mobile-record-actions" inert={locked}>
											{actions}
										</div>
									)}
								</div>
							</details>
						);
					})}
				</section>
			)}
		</>
	);
}
