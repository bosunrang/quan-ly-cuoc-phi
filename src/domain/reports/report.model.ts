interface ReportEmployee {
	id: number;
	fullName: string;
}

export interface ReportData {
	employees: ReportEmployee[];
	/** Admin được tổng hợp toàn bộ; máy trạm chỉ có hồ sơ nhân viên của mình. */
	canReportAll: boolean;
}

export interface ReportExport {
	fileName: string;
	contentBase64: string;
}

export interface PrintableReport {
	type: "daily" | "sales-fuel";
	sheets: Array<{
		name: string;
		columnWidths: number[];
		rows: Array<{
			number: number;
			cells: Array<{
				address: string;
				value: string;
				rowSpan: number;
				colSpan: number;
				align: string;
				bold: boolean;
				italic: boolean;
				color: string;
				border: boolean;
			}>;
		}>;
	}>;
}

export interface SalesFuelReport {
	ownCode?: string;
	employees: { code: string; name: string }[];
	summary: {
		employees: number;
		routes: number;
		distanceKm: number;
		totalFee: number;
	};
	items: Array<{
		id: number;
		code: string;
		name: string;
		date: string;
		vehicle: string;
		distanceKm: number;
		fuelPrice: number;
		totalFee: number;
		legs: Array<{
			order: number;
			from: string;
			to: string;
			activity?: string;
			km: number;
		}>;
	}>;
	page: number;
	pageCount: number;
	pageSize: number;
}

export interface CarrierVarianceReport {
	employees: ReportEmployee[];
	items: Array<{
		id: number;
		entryDate: string;
		employeeName: string;
		carrier: string;
		customer: string;
		spec: string;
		actualFee: number;
		standardFee: number;
		difference: number;
		varianceNote: string;
	}>;
	/** Tính trên toàn bộ kết quả lọc, không chỉ trang đang xem. */
	summary: {
		entries: number;
		difference: number;
		overEntries: number;
		overAmount: number;
		underEntries: number;
		underAmount: number;
	};
	page: number;
	pageCount: number;
	pageSize: number;
}
