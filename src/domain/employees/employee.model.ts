export interface Employee extends EmployeeInput {
	id: number;
	linkedUsername: string;
	createdAt: string;
	updatedAt: string;
}

export interface EmployeeInput {
	department: "delivery" | "sales";
	crmCode: string;
	fullName: string;
	address: string;
	userId: number | null;
	isActive: boolean;
}

export interface EmployeeListResult {
	crmMembers: { code: string; name: string }[];
	items: Employee[];
	count: number;
	activeCount: number;
	linkedUserCount: number;
	addressCount: number;
}

export const emptyEmployeeInput = (): EmployeeInput => ({
	department: "delivery",
	crmCode: "",
	fullName: "",
	address: "",
	userId: null,
	isActive: true,
});

export const toEmployeeInput = (employee: Employee): EmployeeInput => ({
	department: employee.department ?? "delivery",
	crmCode: employee.crmCode ?? "",
	fullName: employee.fullName,
	address: employee.address,
	userId: employee.userId,
	isActive: employee.isActive,
});

export function validateEmployee(input: EmployeeInput): string | null {
	if (input.department === "sales" && !input.crmCode.trim())
		return "Vui lòng nhập mã CRM của nhân viên kinh doanh.";
	if (!input.fullName.trim()) return "Vui lòng nhập họ tên nhân viên.";
	return null;
}

export function employeeDepartment(employee: EmployeeInput) {
	if (employee.department !== "sales") return "Giao hàng";
	return employee.crmCode ? `Kinh doanh · ${employee.crmCode}` : "Kinh doanh";
}
