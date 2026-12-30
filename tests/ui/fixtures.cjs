'use strict';
const { localIsoDate } = require('../../server/http.cjs');
// Chỉ chạy trên cơ sở dữ liệu thử nghiệm trong bộ nhớ.
module.exports = function seed(db) {
  const ts = new Date().toISOString(),
    today = localIsoDate();
  const add = (table, fields) =>
    db
      .prepare(
        'INSERT INTO ' +
          table +
          ' (' +
          Object.keys(fields).join(',') +
          ') VALUES (' +
          Object.keys(fields)
            .map(() => '?')
            .join(',') +
          ')',
      )
      .run(...Object.values(fields));
  const timestamps = { created_at: ts, updated_at: ts };
  db.exec('UPDATE users SET must_change_password=0');
  add('fuel_prices', {
    effective_date: '2020-01-01',
    fuel_type: 'Xăng E10',
    price: 24910,
    created_by: 1,
    ...timestamps,
  });
  for (let i = 1; i <= 26; i++) {
    const customer =
      (i % 4 === 0
        ? 'Công ty TNHH Thiết bị và Vật tư Y tế Miền Trung – Chi nhánh Thành phố Hồ Chí Minh'
        : 'Bệnh viện Đa khoa Hòa Bình') +
      ' ' +
      i;
    const carrier = 'Nhà xe Minh Phát ' + String(i).padStart(2, '0');
    const address = '123 Đường Nguyễn Thị Minh Khai, Phường Bến Thành, Thành phố Hồ Chí Minh';
    const name = 'Nguyễn Minh An ' + i,
      code = 'KD' + i;
    add('customers', {
      customer_name: customer,
      customer_key: 'kh' + i,
      customer_code: 'KH-' + i,
      address,
      search_text: customer,
      ...timestamps,
    });
    if (i <= 6)
      add('carriers', {
        name: carrier,
        carrier_key: 'nx' + i,
        contact: name,
        address,
        phone: '0900000000',
        schedule: '08:00, 16:30',
        ...timestamps,
      });
    add('carrier_customers', { carrier_id: 1, customer_id: i, assigned_at: ts });
    add('carrier_customer_rates', {
      carrier_id: 1,
      customer_id: i,
      spec: 'Thùng lớn',
      spec_key: 'thung lon',
      transport_fee: 70000,
      gate_fee: 15000,
      ...timestamps,
    });
    if (i <= 6)
      db.prepare(
        'INSERT INTO users (username,password_hash,password_salt,full_name,created_at,updated_at) SELECT ?,password_hash,password_salt,?,created_at,updated_at FROM users WHERE id=1',
      ).run('nv' + i, name);
    add('employees', {
      full_name: name,
      user_id: i <= 6 ? i + 1 : null,
      search_text: name,
      address,
      ...timestamps,
    });
    const visits = [
      { time: '08:00:00', address: 'Kho trung chuyển Bình An' },
      { time: '11:00:00', address },
    ];
    if (i === 1) visits.push({ time: '15:00:00', address: 'Kho trung chuyển Bình An' });
    for (const v of visits)
      add('crm_visits', {
        crm_code: code,
        full_name: name,
        visit_date: today,
        visit_time: v.time,
        address: v.address,
        activity: 'Ghé thăm - ' + customer,
        checkout_at: '',
        checkout_address: '',
        source_file: 'Mau CRM.xlsx',
        imported_at: ts,
        imported_by: 1,
      });
    add('misa_rows', {
      document_date: today,
      customer_name: customer,
      customer_code: 'KH-' + i,
      document_code: 'BH-' + i,
      product_name: 'Vật tư y tế dùng một lần',
      address,
      quantity_sold: i * 3,
      province_city: 'TP Hồ Chí Minh',
      source_key: 'misa' + i,
      source_file: 'Mau MISA.xlsx',
      imported_by: 1,
      imported_at: ts,
      dedupe_key: 'misa' + i,
    });
    const fee = i % 2 ? 78000 : 65000;
    add('entries', {
      entry_date: today,
      customer,
      carrier: 'Nhà xe Minh Phát 01',
      recipient: name,
      address,
      spec: 'Thùng lớn',
      customer_id: i,
      carrier_id: 1,
      employee_id: i,
      created_by: 1,
      standard_transport_fee: 70000,
      quantity: 1,
      transport_unit_fee: fee,
      transport_fee: fee,
      gate_fee: 15000,
      other_fee: 5000,
      other_fee_name: 'Bốc xếp',
      rate_variance_note: 'Điều chỉnh theo chuyến',
      ...timestamps,
    });
    if (i <= 6) {
      const costs = {
        consumptionLiters: 1,
        consumptionBaseKm: 40,
        distanceKm: 76,
        region: 'region1',
        fuelPrice: 24910,
        totalFee: 47329,
      };
      add('sales_fuel', {
        entry_date: today,
        crm_code: code,
        full_name: name,
        home: '',
        vehicle: 'motorcycle',
        detail: JSON.stringify({ ...costs, visits, distances: i === 1 ? [38, 38] : [76] }),
        created_by: 1,
        created_at: ts,
      });
      add('fuel_records', {
        entry_date: today,
        period_from: today,
        period_to: today,
        employee_id: i,
        distance_km: 76,
        consumption_liters: 1,
        consumption_base_km: 40,
        fuel_type: 'Xăng E10',
        fuel_price: 24910,
        total_fee: 47329,
        created_by: 1,
        vehicle_type: 'motorcycle',
        ...timestamps,
      });
      for (let n = 0; n < 2; n++)
        add('fuel_record_legs', {
          fuel_record_id: i,
          sequence_no: n + 1,
          from_name: n ? customer : address,
          to_name: n ? address : customer,
          distance_km: 38,
        });
    }
  }
  db.exec(
    "UPDATE fuel_records SET status='voided',void_reason='Nhập trùng' WHERE id IN (1,6); UPDATE users SET is_active=0 WHERE username='nv1'",
  );
};
