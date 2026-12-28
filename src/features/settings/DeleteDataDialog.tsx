import { Check } from "lucide-react";
import { useState } from "react";
import type { DataGroup } from "../../domain/settings/settings.model";
import { settingsRepository } from "../../domain/settings/settings.repository";
import { Dialog } from "../../shared/ui/Dialog";

const groups = [
	["entries", "Phiếu cước", "Các phiếu giao hàng đã lập"],
	["misa", "Dữ liệu MISA", "Các dòng đã nhập từ MISA"],
	["crm", "Dữ liệu CRM", "Các lượt check-in đã nhập, giữ lịch sử tính xăng"],
	["customers", "Khách hàng", "Danh mục và liên kết khách hàng"],
	["carriers", "Nhà xe & bảng cước", "Nhà xe, liên kết và bảng cước"],
	["employees", "Nhân viên", "Danh sách nhân viên phụ trách"],
	[
		"salesFuel",
		"Xăng kinh doanh",
		"Lịch sử lộ trình và km VietMap đã ghi nhớ cho kinh doanh",
	],
	[
		"fuel",
		"Xăng giao hàng",
		"Xóa lịch sử tính xăng giao hàng, giữ nguyên mốc giá và quãng đường",
	],
] as const;
export function DeleteDataDialog({
	onClose,
	onDeleted,
}: {
	onClose: () => void;
	onDeleted: () => void;
}) {
	const [deleteGroups, setDeleteGroups] = useState<DataGroup[]>([]);
	const allSelected = deleteGroups.length === groups.length;
	const toggleDeleteGroup = (group: DataGroup) => {
		setDeleteGroups((current) =>
			current.includes(group)
				? current.filter((item) => item !== group)
				: [...current, group],
		);
	};
	return (
		<Dialog
			title="Xóa dữ liệu"
			subtitle="Chọn phạm vi cần xóa. Thao tác này không thể hoàn tác nếu chưa xuất backup."
			confirmLabel={allSelected ? "Xóa tất cả dữ liệu" : "Xóa dữ liệu đã chọn"}
			confirmClassName="danger"
			confirmDisabled={deleteGroups.length === 0}
			className="settings-delete-dialog"
			onClose={onClose}
			onConfirm={async () => {
				await settingsRepository.deleteData(
					allSelected ? ["all"] : deleteGroups,
				);
				onClose();
				onDeleted();
			}}
		>
			<div className="settings-delete-options">
				<button
					type="button"
					className={`settings-delete-option settings-delete-all ${allSelected ? "is-selected" : ""}`}
					aria-pressed={allSelected}
					onClick={() =>
						setDeleteGroups(allSelected ? [] : groups.map(([group]) => group))
					}
				>
					<span className="settings-delete-check">
						{allSelected && <Check data-icon="sm" />}
					</span>
					<strong>Tất cả dữ liệu nghiệp vụ</strong>
					<span>
						Phiếu, MISA, CRM, khách hàng, nhà xe, nhân viên và tính xăng
					</span>
				</button>
				{groups.map(([group, title, description]) => (
					<button
						key={group}
						type="button"
						className={`settings-delete-option ${deleteGroups.includes(group) ? "is-selected" : ""}`}
						aria-pressed={deleteGroups.includes(group)}
						onClick={() => toggleDeleteGroup(group)}
					>
						<span className="settings-delete-check">
							{deleteGroups.includes(group) && <Check data-icon="sm" />}
						</span>
						<strong>{title}</strong>
						<span>{description}</span>
					</button>
				))}
			</div>
			<p className="settings-delete-note">
				Tài khoản và phân quyền luôn được giữ lại.
			</p>
		</Dialog>
	);
}
