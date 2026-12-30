'use strict';

// Dùng chung cho lịch sử và bảng kê. Địa chỉ có thể đã sửa hoặc lấy từ check-out.
function activityReader(db) {
  const query = db.prepare(`SELECT visit_time AS time, activity FROM crm_visits
    WHERE crm_code=? AND visit_date=? ORDER BY visit_time, id`);
  return (code, date, visits) => {
    const source = query.all(code, date);
    // Đối chiếu cả những điểm đã bỏ qua trước khi ghép các chặng.
    if (source.length !== visits.length || source.some((v, i) => v.time !== visits[i].time)) return;
    source.forEach(({ activity }, i) => {
      if (activity) visits[i].activity = activity;
    });
  };
}

module.exports = { activityReader };
