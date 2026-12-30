import { ArrowDown, Route } from "lucide-react";
import type { ReactNode } from "react";
import { formatMoney } from "../../shared/lib/format";
import { pointLabel } from "./fuelRoute";

interface ItineraryProps {
	stops: {
		address: string;
		note?: ReactNode;
		nextLeg: number | null;
		time?: string;
		pointIndex?: number;
	}[];
	legs: { km: number }[];
	fees: number[];
	distanceKm: number;
	extraCosts?: { legIndex?: number; name: string; amount: number }[];
}

export function FuelRecordItinerary({
	stops,
	legs,
	fees,
	distanceKm,
	extraCosts = [],
}: ItineraryProps) {
	return (
		<section className="fuel-record-itinerary">
			<header>
				<h4>
					<Route /> Lộ trình{" "}
					{legs.length > 0 && <span>· {legs.length} chặng</span>}
				</h4>
				<strong>{formatMoney(distanceKm)} km</strong>
			</header>
			{stops.length ? (
				<ol className="fuel-record-route">
					{stops.map(({ address, note, nextLeg, time, pointIndex }, index) => {
						const marker = pointLabel(pointIndex ?? index);
						const split = address.indexOf(",");
						const leg = nextLeg === null ? null : legs[nextLeg];
						return (
							<li key={marker} className={leg ? "has-leg" : ""}>
								<span className="fuel-record-marker">{marker}</span>
								<div className="fuel-record-place">
									{time && <time dateTime={time}>{time}</time>}
									<strong>
										{split > 0 ? address.slice(0, split) : address}
									</strong>
									{split > 0 && <span>{address.slice(split + 1).trim()}</span>}
									{note}
								</div>
								{leg && nextLeg !== null && (
									<div className="fuel-record-leg">
										<div className="fuel-record-distance">
											<ArrowDown data-icon="sm" /> {formatMoney(leg.km)} km
										</div>
										<dl>
											<div>
												<dt>Tiền xăng</dt>
												<dd>{formatMoney(fees[nextLeg])}</dd>
											</div>
											{extraCosts
												.filter((item) => (item.legIndex ?? 0) === nextLeg)
												.map((item, costIndex) => (
													// biome-ignore lint/suspicious/noArrayIndexKey: Các khoản chi của chặng đã lưu chỉ hiển thị theo thứ tự ghi nhận.
													<div key={costIndex}>
														<dt>{item.name}</dt>
														<dd>{formatMoney(item.amount)}</dd>
													</div>
												))}
										</dl>
									</div>
								)}
							</li>
						);
					})}
				</ol>
			) : (
				<p>Chưa lưu chi tiết lộ trình</p>
			)}
		</section>
	);
}
