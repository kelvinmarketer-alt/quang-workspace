-- 25/12/2026: khoá chặt thêm hàm của QWS + Văn phòng (không đổi dữ liệu, không đổi kết quả hàm). Chạy lại nhiều lần được.
-- 1) Ghim search_path cho 14 hàm còn thiếu (hàm không bị trỏ nhầm sang bảng/hàm cùng tên ở schema khác)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'office_member_brand_ok','office_member_can_agent','office_member_flag','office_staff_can','office_staff_perms','office_touch','office_vn_fold',
      'qws_ical_touch','qws_lib_touch','qws_member_acc','qws_member_merge','qws_member_view','qws_scope_arr','qws_touch_updated_at')
  loop execute format('alter function %s set search_path = public', f); end loop;
end $$;
-- 2) Việc nhân viên: chỉ người đã đăng nhập mới gọi được (trong hàm vẫn tự kiểm email như cũ)
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('office_staff_item_assign','office_staff_item_delete','office_staff_item_save','office_staff_item_tick','office_staff_plan')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
