import type { Dispatch, SetStateAction } from "react";
import type {
	EntryFormOptions,
	EntryInput,
} from "../../../domain/entries/entry.model";

export interface EntryDialogProps {
	initial: EntryInput;
	editingId: number | null;
	/** Tên nhân viên của phiếu đang sửa, để hiện đúng cả người đã nghỉ. */
	employeeName?: string | null;
	standardTransportFee?: number | null;
	formOptions?: EntryFormOptions | null;
	onEntryDateChange?: (entryDate: string) => void;
	onSave: (input: EntryInput) => Promise<void>;
	onClose: () => void;
}
export interface EntryFields {
	form: EntryInput;
	setForm: Dispatch<SetStateAction<EntryInput>>;
	fieldError: (invalid: boolean, message: string) => string | undefined;
}
export const ENTRY_EMPLOYEE_DRAFT_KEY = "cuocphi.entry-employee-draft";

export function savedEmployeeId(
	employees: EntryFormOptions["employees"],
): number | undefined {
	const value = Number(sessionStorage.getItem(ENTRY_EMPLOYEE_DRAFT_KEY));
	return employees.some((employee) => employee.id === value)
		? value
		: undefined;
}
