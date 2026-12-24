import { AtSign, LogOut, Menu } from "lucide-react";
import { useState } from "react";
import { AvatarDialog } from "../../features/auth/AvatarDialog";
import { InstallAppButton } from "../../features/pwa/InstallAppButton";
import { initials } from "../../shared/lib/format";
import type { CurrentUser } from "../../types";

interface HeaderProps {
	title: string;
	subtitle: string;
	user: CurrentUser;
	onAvatarChange: (avatarDataUrl: string | null) => void;
	onMenuClick: () => void;
	menuOpen: boolean;
	onLogout: () => void;
}

export function Header({
	title,
	subtitle,
	user,
	onAvatarChange,
	onMenuClick,
	menuOpen,
	onLogout,
}: HeaderProps) {
	const [avatarOpen, setAvatarOpen] = useState(false);
	return (
		<>
			<header className="topbar">
				<div className="topbar-title-wrap">
					<button
						className="mobile-menu"
						type="button"
						onClick={onMenuClick}
						aria-label={menuOpen ? "Đóng điều hướng" : "Mở điều hướng"}
						aria-expanded={menuOpen}
						aria-controls="app-navigation"
					>
						<Menu data-icon="lg" />
					</button>
					<div>
						<h1>{title}</h1>
						<p>{subtitle}</p>
					</div>
				</div>

				<div className="topbar-actions">
					<InstallAppButton />
					<div className="profile-menu">
						<button
							className="avatar"
							type="button"
							title="Đổi ảnh đại diện"
							aria-label="Đổi ảnh đại diện"
							aria-haspopup="dialog"
							onClick={() => setAvatarOpen(true)}
						>
							{user.avatarDataUrl ? (
								<img src={user.avatarDataUrl} alt="" />
							) : (
								initials(user.fullName)
							)}
						</button>
						<div className="profile-copy">
							<strong>{user.fullName}</strong>
							<span>
								<AtSign data-icon="xs" />
								{user.username}
							</span>
						</div>
						<button
							className="profile-logout"
							type="button"
							onClick={onLogout}
							title="Đăng xuất"
							aria-label="Đăng xuất"
						>
							<LogOut />
						</button>
					</div>
				</div>
			</header>
			{avatarOpen && (
				<AvatarDialog
					user={user}
					onChange={onAvatarChange}
					onClose={() => setAvatarOpen(false)}
				/>
			)}
		</>
	);
}
