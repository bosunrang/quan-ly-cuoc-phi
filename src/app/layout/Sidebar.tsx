import { ChevronLeft, ShieldCheck } from "lucide-react";
import { version as appVersion } from "../../../package.json";
import type { AppSettings } from "../../domain/settings/settings.model";
import { BrandMark } from "../../shared/ui/BrandMark";
import type { PageId } from "../../types";
import { visibleGroups } from "../navigation";

interface SidebarProps {
	activePage: PageId | null;
	pages: PageId[];
	collapsed: boolean;
	settings: AppSettings;
	onChange: (page: PageId) => void;
	onPrepare?: (page: PageId) => void;
	onToggle: () => void;
}

export function Sidebar({
	activePage,
	pages,
	collapsed,
	settings,
	onChange,
	onPrepare,
	onToggle,
}: SidebarProps) {
	const groups = visibleGroups(pages);

	return (
		<aside
			id="app-navigation"
			className={`sidebar ${collapsed ? "is-collapsed" : ""}`}
			aria-label="Điều hướng ứng dụng"
		>
			<div className="brand">
				<BrandMark logo={settings.logoDataUrl} alt="Logo phần mềm" />
				{!collapsed && (
					<div className="brand-copy">
						<strong>{settings.displayName || "NAVIVA GROUP"}</strong>
						<span>{settings.tagline || "Quản lý giao hàng"}</span>
					</div>
				)}
				<button
					className="sidebar-toggle"
					type="button"
					onClick={onToggle}
					aria-label={
						collapsed ? "Mở thanh điều hướng" : "Thu gọn thanh điều hướng"
					}
				>
					<ChevronLeft />
				</button>
			</div>
			<nav className="nav-groups" aria-label="Điều hướng chính">
				{groups.map((group) => (
					<div className="nav-group" key={group.label ?? group.items[0].id}>
						{!collapsed && group.label && (
							<div className="nav-group-label">{group.label}</div>
						)}
						<div className="nav-group-items">
							{group.items.map((item) => {
								const Icon = item.icon;
								const active = item.id === activePage;
								return (
									<button
										type="button"
										className={`nav-item ${active ? "is-active" : ""}`}
										key={item.id}
										onPointerEnter={() => onPrepare?.(item.id)}
										onFocus={() => onPrepare?.(item.id)}
										onClick={() => onChange(item.id)}
										title={item.label}
										aria-label={item.label}
										aria-current={active ? "page" : undefined}
									>
										<Icon data-icon="lg" strokeWidth={1.9} />
										{!collapsed && <span>{item.label}</span>}
									</button>
								);
							})}
						</div>
					</div>
				))}
			</nav>

			<div className="sidebar-footer">
				<div className="security-mark">
					<ShieldCheck data-icon="lg" />
				</div>
				{!collapsed && (
					<div>
						<strong>Phiên bản nội bộ</strong>
						<span>Khung giao diện V{appVersion}</span>
					</div>
				)}
			</div>
		</aside>
	);
}
