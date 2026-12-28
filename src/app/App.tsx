import { useCallback, useEffect, useState } from "react";
import { authRepository } from "../domain/auth/auth.repository";
import { InitialPasswordPage, LoginPage } from "../features/auth/LoginPage";
import { useAppSettings } from "../features/settings/useAppSettings";
import { hasToken, setUnauthorizedHandler } from "../shared/api/client";
import { ErrorBoundary } from "../shared/ui/ErrorBoundary";
import { EmptyState, LoadingState } from "../shared/ui/Panel";
import type { PageId, Profile } from "../types";
import { ConnectionBanner } from "./layout/ConnectionBanner";
import { Header } from "./layout/Header";
import { Sidebar } from "./layout/Sidebar";
import { loadPage } from "./loadPage";
import { pageConfig } from "./pageConfig";
import { hashForPage, pageFromHash } from "./pageLocation";

// Mỗi màn hình là một chunk riêng: lần mở đầu chỉ tải màn đăng nhập, còn bộ
// đọc Excel và các trang nặng chỉ tải khi người dùng mở đúng thẻ đó.
const CarriersPage = loadPage(
	async () => (await import("../features/carriers/CarriersPage")).CarriersPage,
);
const CustomersPage = loadPage(
	async () =>
		(await import("../features/customers/CustomersPage")).CustomersPage,
);
const DashboardPage = loadPage(
	async () =>
		(await import("../features/dashboard/DashboardPage")).DashboardPage,
);
const EmployeesPage = loadPage(
	async () =>
		(await import("../features/employees/EmployeesPage")).EmployeesPage,
);
const EntriesPage = loadPage(
	async () => (await import("../features/entries/EntriesPage")).EntriesPage,
);
const FuelPage = loadPage(
	async () => (await import("../features/fuel/FuelPage")).FuelPage,
);
const SalesFuelPage = loadPage(
	async () => (await import("../features/sales-fuel/SalesFuelPage")).default,
);
const CrmPage = loadPage(
	async () => (await import("../features/crm/CrmPage")).default,
);
const MisaPage = loadPage(
	async () => (await import("../features/misa/MisaPage")).MisaPage,
);
const ReportsPage = loadPage(
	async () => (await import("../features/reports/ReportsPage")).ReportsPage,
);
const SettingsPage = loadPage(
	async () => (await import("../features/settings/SettingsPage")).SettingsPage,
);
const UsersPage = loadPage(
	async () => (await import("../features/users/UsersPage")).UsersPage,
);

const modules = {
	dashboard: DashboardPage,
	entries: EntriesPage,
	fuel: FuelPage,
	sales_fuel: SalesFuelPage,
	reports_employee: ReportsPage,
	reports_carrier: ReportsPage,
	reports_sales_fuel: ReportsPage,
	customers: CustomersPage,
	carriers: CarriersPage,
	employees: EmployeesPage,
	crm: CrmPage,
	misa: MisaPage,
	users: UsersPage,
	settings: SettingsPage,
} satisfies Record<PageId, { preload: () => void }>;

type Status = "checking" | "guest" | "ready";

export function App() {
	const [status, setStatus] = useState<Status>("checking");
	const [profile, setProfile] = useState<Profile | null>(null);
	const [page, setPage] = useState<PageId | null>(null);
	const [collapsed, setCollapsed] = useState(false);
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const { settings, schemaVersion, saveSettings } = useAppSettings(
		status === "ready",
	);

	const accept = useCallback((next: Profile) => {
		const allowed = next.menu.map((item) => item.key);
		// Tải lại trang thì mở lại đúng thẻ trên địa chỉ, nếu vẫn được cấp thẻ đó.
		const initial =
			pageFromHash(window.location.hash, allowed) ?? allowed[0] ?? null;
		if (initial) window.history.replaceState(null, "", hashForPage(initial));
		if (initial && !next.user.mustChangePassword) modules[initial].preload();
		setProfile(next);
		setPage(initial);
		setStatus("ready");
		setNotice(null);
	}, []);

	// Nút Back/Forward hoặc sửa tay phần # trên địa chỉ.
	const menu = profile?.menu;
	useEffect(() => {
		if (!menu) return;
		const allowed = menu.map((item) => item.key);
		const sync = () => {
			const next = pageFromHash(window.location.hash, allowed);
			if (!next) return;
			setPage(next);
			setMobileNavOpen(false);
		};
		window.addEventListener("popstate", sync);
		return () => window.removeEventListener("popstate", sync);
	}, [menu]);

	// Máy chủ báo hết phiên ở bất kỳ yêu cầu nào thì quay về màn đăng nhập.
	useEffect(() => {
		setUnauthorizedHandler(() => {
			setProfile(null);
			setStatus("guest");
			setNotice("Phiên làm việc đã kết thúc. Vui lòng đăng nhập lại.");
		});
	}, []);

	// Có token thì phục hồi phiên. Không có token, server phát triển có thể cấp
	// phiên Admin tự động; server bảo mật từ chối và app hiện màn đăng nhập.
	useEffect(() => {
		if (status !== "checking") return;
		const session = hasToken()
			? authRepository.me()
			: authRepository.devLogin();
		session.then(accept).catch(() => setStatus("guest"));
	}, [status, accept]);

	if (status === "checking") return <LoadingState />;

	if (status === "guest" || !profile) {
		return <LoginPage notice={notice} onSuccess={accept} />;
	}
	if (profile.user.mustChangePassword) {
		return <InitialPasswordPage profile={profile} onSuccess={accept} />;
	}

	const meta = page ? pageConfig[page] : null;
	const changePage = (nextPage: PageId) => {
		if (nextPage !== page) {
			window.history.pushState(null, "", hashForPage(nextPage));
		}
		setPage(nextPage);
		// Chọn thẻ xong thì trả lại toàn bộ màn hình cho nội dung trên điện thoại.
		setMobileNavOpen(false);
	};
	const content = (() => {
		switch (page) {
			case "dashboard":
				return <DashboardPage />;
			case "entries":
				return <EntriesPage />;
			case "misa":
				return <MisaPage />;
			case "crm":
				return <CrmPage />;
			case "employees":
				return <EmployeesPage />;
			case "customers":
				return <CustomersPage />;
			case "carriers":
				return <CarriersPage />;
			case "fuel":
				return <FuelPage user={profile.user} />;
			case "sales_fuel":
				return <SalesFuelPage user={profile.user} />;
			case "reports_employee":
				return <ReportsPage section="employee" />;
			case "reports_carrier":
				return <ReportsPage section="carrier" />;
			case "reports_sales_fuel":
				return <ReportsPage section="sales-fuel" />;
			case "users":
				return (
					<UsersPage
						currentUser={profile.user}
						onRenameSelf={(fullName) =>
							setProfile((current) =>
								current
									? { ...current, user: { ...current.user, fullName } }
									: null,
							)
						}
					/>
				);
			case "settings":
				return (
					<SettingsPage
						settings={settings}
						schemaVersion={schemaVersion}
						onSave={saveSettings}
					/>
				);
			default:
				return (
					<EmptyState>
						Bạn chưa được cấp thẻ nào. Liên hệ quản trị viên.
					</EmptyState>
				);
		}
	})();

	return (
		<div
			className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${mobileNavOpen ? "mobile-nav-open" : ""}`}
		>
			<Sidebar
				activePage={page}
				pages={profile.pages}
				collapsed={collapsed}
				settings={settings}
				onChange={changePage}
				onPrepare={(id) => modules[id].preload()}
				onToggle={() => setCollapsed((current) => !current)}
			/>
			{mobileNavOpen && (
				<button
					type="button"
					className="mobile-nav-backdrop"
					onClick={() => setMobileNavOpen(false)}
					aria-label="Đóng điều hướng"
				/>
			)}
			<div className="app-main">
				<Header
					title={meta?.title ?? "Quản lý cước phí"}
					subtitle={meta?.subtitle ?? ""}
					user={profile.user}
					onAvatarChange={(avatarDataUrl) =>
						setProfile((current) =>
							current?.user.id === profile.user.id
								? { ...current, user: { ...current.user, avatarDataUrl } }
								: current,
						)
					}
					onMenuClick={() => setMobileNavOpen((current) => !current)}
					menuOpen={mobileNavOpen}
					onLogout={async () => {
						await authRepository.logout();
						setProfile(null);
						setStatus("guest");
					}}
				/>
				<ConnectionBanner />
				<div className="page-content">
					<div className="page-stack">
						<ErrorBoundary key={page ?? "none"}>{content}</ErrorBoundary>
					</div>
				</div>
			</div>
		</div>
	);
}
