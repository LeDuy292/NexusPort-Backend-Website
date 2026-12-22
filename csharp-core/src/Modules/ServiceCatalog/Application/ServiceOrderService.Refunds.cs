using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Text.Json.Nodes;
using NexusPort.Modules.ServiceCatalog.Domain;

namespace NexusPort.Modules.ServiceCatalog.Application;

public sealed partial class ServiceOrderService
{
    private async Task EnsureAdminAccess(CancellationToken ct)
    {
        var locked = db.Database.CurrentTransaction != null;
        var accounts = await Rows("SELECT role FROM users WHERE id=@p0 AND is_active" + (locked ? " FOR SHARE" : ""), ct, Actor);
        var role = accounts.FirstOrDefault()?["role"]?.GetValue<string>();
        Require(role is "Administrator" or "Admin", "Chỉ Quản trị viên (Admin) được quyền xử lý hoàn tiền chuyển khoản.", 403, "FORBIDDEN");
    }

    private async Task<string?> ResolveRefundRecipientEmail(Guid draftId, Guid requestedBy, string? explicitEmail, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(explicitEmail) && MailAddress.TryCreate(explicitEmail.Trim(), out _))
            return explicitEmail.Trim();

        var rows = await Rows("""
            SELECT COALESCE(
                (SELECT recipient FROM eport_service_mail_queue WHERE draft_id=@p0 AND kind='PAYMENT_NOTICE' ORDER BY created_at DESC LIMIT 1),
                (SELECT email FROM users WHERE id=@p1),
                ''
            ) AS email
            """, ct, draftId, requestedBy);
        var email = S(rows.FirstOrDefault(), "email").Trim();
        return MailAddress.TryCreate(email, out _) ? email : null;
    }

    private Task NotifyUserAsync(Guid userId, Guid? carrierId, string title, string message, CancellationToken ct)
        => Exec("""
            INSERT INTO notifications(id, receiver_user_id, receiver_carrier_id, channel, title, message, is_read, created_at)
            VALUES(@p0, @p1, @p2, 'app', @p3, @p4, false, now())
            """, ct, Guid.NewGuid(), userId, carrierId, title.Length > 200 ? title[..200] : title, message);

    private Task NotifyAdminsAsync(string title, string message, CancellationToken ct)
        => Exec("""
            INSERT INTO notifications(id, receiver_user_id, receiver_carrier_id, channel, title, message, is_read, created_at)
            SELECT gen_random_uuid(), u.id, NULL, 'app', @p0, @p1, false, now()
            FROM users u
            WHERE u.is_active = true AND u.role IN ('Administrator', 'Admin')
            """, ct, title.Length > 200 ? title[..200] : title, message);

    private async Task QueueRefundMail(Guid draftId, string kind, string? recipientEmail, string subject, string htmlBody, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(recipientEmail) || !MailAddress.TryCreate(recipientEmail, out _)) return;
        var payload = new JsonObject
        {
            ["subject"] = subject,
            ["body"] = htmlBody,
            ["isHtml"] = true
        };
        await Exec("DELETE FROM eport_service_mail_queue WHERE draft_id=@p0 AND kind=@p1", ct, draftId, kind);
        await Exec("""
            INSERT INTO eport_service_mail_queue(id, draft_id, kind, recipient, payload)
            VALUES(@p0, @p1, @p2, @p3, CAST(@p4 AS jsonb))
            ON CONFLICT(draft_id, kind) DO NOTHING
            """, ct, Guid.NewGuid(), draftId, kind, recipientEmail, payload.ToJsonString());
        ServiceMailWorker.NotifyQueued();
    }

    public async Task<object> ListServiceRefunds(string? status, CancellationToken ct)
    {
        await EnsureAdminAccess(ct);
        var filterStatus = (status ?? "").Trim().ToUpperInvariant();
        Require(filterStatus is "" or "CANCEL_REQUESTED" or "AWAITING_BANK_INFO" or "PENDING_TRANSFER" or "COMPLETED" or "REJECTED",
            "Trạng thái hoàn tiền không hợp lệ.");

        var items = await Rows("""
            SELECT rf.id,
                   rf.draft_id AS "draftId",
                   rf.payment_id AS "paymentId",
                   COALESCE(r.number, d.number) AS "orderNumber",
                   d.flow,
                   COALESCE(to_jsonb(c)->>'company_name', to_jsonb(c)->>'name', 'Doanh nghiệp') AS "companyName",
                   rf.amount,
                   rf.currency,
                   rf.status,
                   rf.reason,
                   rf.bank_name AS "bankName",
                   rf.bank_account_number AS "bankAccountNumber",
                   rf.bank_account_holder AS "bankAccountHolder",
                   rf.recipient_email AS "recipientEmail",
                   rf.bank_transfer_ref AS "bankTransferRef",
                   rf.admin_note AS "adminNote",
                   COALESCE(NULLIF(to_jsonb(req)->>'full_name',''), NULLIF(to_jsonb(req)->>'username',''), 'Khách hàng') AS "requestedByName",
                   rf.requested_at AS "requestedAt",
                   rf.cancel_approved_at AS "cancelApprovedAt",
                   rf.bank_submitted_at AS "bankSubmittedAt",
                   COALESCE(NULLIF(to_jsonb(proc)->>'full_name',''), NULLIF(to_jsonb(proc)->>'username',''), '') AS "processedByName",
                   rf.processed_at AS "processedAt"
            FROM eport_service_refunds rf
            JOIN eport_service_drafts d ON d.id = rf.draft_id
            JOIN carriers c ON c.id = rf.carrier_id
            LEFT JOIN eport_service_registrations r ON r.draft_id = rf.draft_id
            LEFT JOIN users req ON req.id = rf.requested_by
            LEFT JOIN users proc ON proc.id = rf.processed_by
            WHERE (@p0 = '' OR rf.status = @p0)
            ORDER BY CASE rf.status
                WHEN 'CANCEL_REQUESTED' THEN 0
                WHEN 'PENDING_TRANSFER' THEN 1
                WHEN 'AWAITING_BANK_INFO' THEN 2
                WHEN 'COMPLETED' THEN 3
                ELSE 4 END, rf.requested_at DESC
            LIMIT 200
            """, ct, filterStatus);

        var summaryRows = await Rows("""
            SELECT
                COUNT(*) FILTER (WHERE status = 'CANCEL_REQUESTED') AS "cancelRequestedCount",
                COUNT(*) FILTER (WHERE status = 'AWAITING_BANK_INFO') AS "awaitingBankCount",
                COUNT(*) FILTER (WHERE status = 'PENDING_TRANSFER') AS "pendingTransferCount",
                COALESCE(SUM(amount) FILTER (WHERE status IN ('CANCEL_REQUESTED','AWAITING_BANK_INFO','PENDING_TRANSFER')), 0) AS "pendingAmount",
                COUNT(*) FILTER (WHERE status = 'COMPLETED') AS "completedCount",
                COALESCE(SUM(amount) FILTER (WHERE status = 'COMPLETED'), 0) AS "completedAmount",
                COUNT(*) FILTER (WHERE status = 'REJECTED') AS "rejectedCount"
            FROM eport_service_refunds
            """, ct);

        return new
        {
            items,
            summary = summaryRows.FirstOrDefault() ?? new JsonObject
            {
                ["cancelRequestedCount"] = 0,
                ["awaitingBankCount"] = 0,
                ["pendingTransferCount"] = 0,
                ["pendingAmount"] = 0,
                ["completedCount"] = 0,
                ["completedAmount"] = 0,
                ["rejectedCount"] = 0
            }
        };
    }

    /// <summary>
    /// Giải phóng toàn bộ lịch hẹn (bookings), lệnh vào cổng (gate_entry_orders), chuyến vận tải (transport_trips),
    /// tài xế (drivers) và phương tiện (trucks) liên quan đến đơn dịch vụ khi đơn thực sự bị hủy (CANCELLED).
    /// </summary>
    private async Task ReleaseOrderResourcesOnCancel(Guid draftId, JsonObject orderRow, CancellationToken ct)
    {
        var carrierId = G(orderRow, "carrierId");
        var containers = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (orderRow["containers"] is JsonArray cArr)
        {
            foreach (var item in cArr)
            {
                var cn = (item?["containerNumber"]?.GetValue<string>() ?? item?["containerNo"]?.GetValue<string>() ?? "").Trim().ToUpperInvariant();
                if (cn != "") containers.Add(cn);
            }
        }
        if (orderRow["content"]?["lines"] is JsonArray lines)
        {
            foreach (var line in lines)
            {
                var cn = (line?["declaration"]?["containerNumber"]?.GetValue<string>() ?? line?["containerNumber"]?.GetValue<string>() ?? "").Trim().ToUpperInvariant();
                if (cn != "") containers.Add(cn);
            }
        }
        if (containers.Count == 0) return;

        var containerCsv = string.Join(",", containers);

        // 1. Tìm các bookings & transport_trips đang mở (chưa hoàn tất / chưa hủy / chưa gate-in) của container thuộc carrier này
        var affectedDrivers = new HashSet<Guid>();
        var affectedTrucks = new HashSet<Guid>();
        var affectedBookingIds = new HashSet<Guid>();

        var bookingRows = await Rows("""
            SELECT DISTINCT b.id, b.driver_id AS "driverId", COALESCE(b.truck_id, b.vehicle_id) AS "truckId"
            FROM bookings b
            JOIN booking_containers bc ON bc.booking_id = b.id
            JOIN containers ct ON ct.id = bc.container_id
            WHERE b.carrier_id = @p0
              AND upper(ct.container_no) = ANY(string_to_array(@p1, ','))
              AND lower(COALESCE(b.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed', 'rejected')
            """, ct, carrierId, containerCsv);

        foreach (var b in bookingRows)
        {
            affectedBookingIds.Add(G(b, "id"));
            if (S(b, "driverId") != "") affectedDrivers.Add(G(b, "driverId"));
            if (S(b, "truckId") != "") affectedTrucks.Add(G(b, "truckId"));
        }

        var tripRows = await Rows("""
            SELECT id, driver_id AS "driverId", truck_id AS "truckId", booking_id AS "bookingId"
            FROM transport_trips
            WHERE upper(container_no) = ANY(string_to_array(@p0, ','))
              AND gate_in_at IS NULL
              AND lower(COALESCE(status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
            """, ct, containerCsv);

        foreach (var t in tripRows)
        {
            if (S(t, "driverId") != "") affectedDrivers.Add(G(t, "driverId"));
            if (S(t, "truckId") != "") affectedTrucks.Add(G(t, "truckId"));
            if (S(t, "bookingId") != "") affectedBookingIds.Add(G(t, "bookingId"));
        }

        // 2. Hủy lịch hẹn (bookings) & gỡ gắn tài xế / phương tiện
        if (affectedBookingIds.Count > 0)
        {
            var bookingIdsCsv = string.Join(",", affectedBookingIds);
            await Exec("""
                UPDATE bookings
                SET status = 'canceled',
                    trip_status = 'cancelled',
                    canceled_at = now(),
                    driver_id = NULL,
                    truck_id = NULL,
                    vehicle_id = NULL,
                    vehicle_plate = NULL,
                    driver_name = NULL,
                    rejected_reason = COALESCE(NULLIF(rejected_reason, ''), 'Đơn dịch vụ ePort đã bị hủy'),
                    updated_at = now()
                WHERE id = ANY(string_to_array(@p0, ',')::uuid[])
                """, ct, bookingIdsCsv);

            // 3. Thu hồi lệnh vào cổng (gate_entry_orders) chưa sử dụng & dọn trạng thái điều phối cũ
            await Exec("""
                UPDATE gate_entry_orders
                SET status = 'cancelled'
                WHERE booking_id = ANY(string_to_array(@p0, ',')::uuid[])
                  AND consumed_at IS NULL
                  AND lower(COALESCE(status::text, '')) NOT IN ('cancelled', 'canceled', 'revoked', 'consumed')
                """, ct, bookingIdsCsv);

            await Exec("""
                DELETE FROM booking_dispatch_state
                WHERE booking_id = ANY(string_to_array(@p0, ',')::uuid[])
                """, ct, bookingIdsCsv);
        }

        // 4. Hủy chuyến vận tải (transport_trips) chưa Gate-In
        await Exec("""
            UPDATE transport_trips
            SET status = 'cancelled',
                note = COALESCE(NULLIF(note, ''), 'Đơn dịch vụ ePort đã bị hủy'),
                updated_at = now()
            WHERE upper(container_no) = ANY(string_to_array(@p0, ','))
              AND gate_in_at IS NULL
              AND lower(COALESCE(status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
            """, ct, containerCsv);

        // 4b. Trả lại trạng thái container trên eBooking (export_booking_containers) & containers về trạng thái sẵn sàng để booking lại hợp lệ
        await Exec("""
            UPDATE export_booking_containers
            SET status = 'Expected',
                active = true
            WHERE upper(container_no) = ANY(string_to_array(@p0, ','))
              AND loaded_at IS NULL
              AND status NOT IN ('Excluded', 'Rolled')
            """, ct, containerCsv);

        await Exec("""
            UPDATE containers
            SET status = 'expected'
            WHERE upper(container_no) = ANY(string_to_array(@p0, ','))
              AND status::text = 'reserved'
            """, ct, containerCsv);

        // 4c. Giải phóng vị trí đặt trước trên sơ đồ bãi (nếu container chưa vào bãi vật lý và không còn booking hoạt động)
        await Exec("""
            WITH freed_ysr AS (
                UPDATE yard_slot_reservations r
                SET reserved_to = now()
                FROM containers ct
                WHERE r.container_id = ct.id
                  AND upper(ct.container_no) = ANY(string_to_array(@p0, ','))
                  AND r.reserved_to IS NULL
                  AND lower(COALESCE(ct.status::text, '')) <> 'in_yard'
                  AND NOT EXISTS (
                      SELECT 1 FROM container_positions cp
                      WHERE cp.container_id = ct.id AND cp.is_current = true
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM booking_containers bc
                      JOIN bookings b ON b.id = bc.booking_id
                      WHERE bc.container_id = ct.id
                        AND lower(COALESCE(b.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed', 'rejected')
                  )
                RETURNING r.slot_id
            ),
            freed_pyr AS (
                DELETE FROM persistent_yard_reservations pyr
                WHERE upper(COALESCE(pyr.container_no, pyr.id, '')) = ANY(string_to_array(@p0, ','))
                  AND NOT EXISTS (
                      SELECT 1 FROM containers ct
                      WHERE upper(ct.container_no) = upper(COALESCE(pyr.container_no, pyr.id, ''))
                        AND (
                            lower(COALESCE(ct.status::text, '')) = 'in_yard'
                            OR EXISTS (
                                SELECT 1 FROM container_positions cp
                                WHERE cp.container_id = ct.id AND cp.is_current = true
                            )
                            OR EXISTS (
                                SELECT 1 FROM booking_containers bc
                                JOIN bookings b ON b.id = bc.booking_id
                                WHERE bc.container_id = ct.id
                                  AND lower(COALESCE(b.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed', 'rejected')
                            )
                        )
                  )
                RETURNING pyr.block_code, pyr.bay, pyr.row_no, pyr.tier
            )
            UPDATE yard_slots ys
            SET status = 'empty'::yard_slot_status
            FROM yard_blocks yb
            WHERE ys.block_id = yb.id
              AND ys.status::text = 'reserved'
              AND (
                  ys.id IN (SELECT slot_id FROM freed_ysr)
                  OR EXISTS (
                      SELECT 1 FROM freed_pyr fp
                      WHERE upper(yb.code) = upper(regexp_replace(fp.block_code, '^Block\s*', '', 'i'))
                        AND ys.bay = fp.bay
                        AND ys.row_no = fp.row_no
                        AND ys.tier = fp.tier
                  )
              )
              AND NOT EXISTS (SELECT 1 FROM container_positions cp WHERE cp.slot_id = ys.id AND cp.is_current = true)
              AND NOT EXISTS (SELECT 1 FROM yard_slot_reservations r2 WHERE r2.slot_id = ys.id AND r2.reserved_to IS NULL)
            """, ct, containerCsv);

        await Exec("""
            UPDATE yard_tasks yt
            SET "Status" = 'Cancelled',
                "Notes" = COALESCE(NULLIF(yt."Notes", ''), 'Đơn dịch vụ ePort đã bị hủy'),
                "UpdatedAt" = now()
            WHERE upper(yt."ContainerNo") = ANY(string_to_array(@p0, ','))
              AND lower(COALESCE(yt."Status", '')) IN ('assigned', 'pending', 'queued')
              AND NOT EXISTS (
                  SELECT 1 FROM containers ct
                  WHERE upper(ct.container_no) = upper(yt."ContainerNo")
                    AND (
                        lower(COALESCE(ct.status::text, '')) = 'in_yard'
                        OR EXISTS (SELECT 1 FROM container_positions cp WHERE cp.container_id = ct.id AND cp.is_current = true)
                    )
              )
            """, ct, containerCsv);

        // 5. Giải phóng trạng thái Tài xế (drivers) nếu không còn chuyến/lịch hoạt động nào khác
        if (affectedDrivers.Count > 0)
        {
            var driverIdsCsv = string.Join(",", affectedDrivers);
            await Exec("""
                UPDATE drivers d
                SET status = 'active'
                WHERE d.id = ANY(string_to_array(@p0, ',')::uuid[])
                  AND lower(COALESCE(d.status::text, '')) NOT IN ('inactive', 'banned')
                  AND NOT EXISTS (
                      SELECT 1 FROM transport_trips t
                      WHERE t.driver_id = d.id AND lower(COALESCE(t.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
                  )
                """, ct, driverIdsCsv);
        }

        // 6. Giải phóng trạng thái Phương tiện (trucks) nếu không còn chuyến/lịch hoạt động nào khác
        if (affectedTrucks.Count > 0)
        {
            var truckIdsCsv = string.Join(",", affectedTrucks);
            await Exec("""
                UPDATE trucks tr
                SET status = 'active'
                WHERE tr.id = ANY(string_to_array(@p0, ',')::uuid[])
                  AND lower(COALESCE(tr.status::text, '')) NOT IN ('maintenance', 'inactive')
                  AND NOT EXISTS (
                      SELECT 1 FROM transport_trips t
                      WHERE t.truck_id = tr.id AND lower(COALESCE(t.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
                  )
                """, ct, truckIdsCsv);
        }
    }

    // Bước 2: Admin duyệt (hoặc từ chối) yêu cầu hủy đơn -> nếu duyệt: hủy đơn, giải phóng lịch/xe/tài xế, chuyển AWAITING_BANK_INFO & gửi email mời Transport điền STK
    public async Task<JsonObject> ApproveServiceRefundCancel(Guid refundId, ServiceRefundApproveCancelInput input, CancellationToken ct)
    {
        var adminNote = (input.AdminNote ?? "").Trim();
        Require(adminNote.Length <= 1000 && !adminNote.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')), "Ghi chú tối đa 1.000 ký tự.");
        if (!input.Approve)
            Require(adminNote.Length >= 3, "Vui lòng nhập lý do từ chối yêu cầu hủy (ít nhất 3 ký tự).");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EnsureAdminAccess(ct);

        var rows = await Rows("""
            SELECT rf.id, rf.draft_id AS "draftId", rf.carrier_id AS "carrierId", rf.status, rf.amount, rf.currency, rf.requested_by AS "requestedBy",
                   rf.recipient_email AS "recipientEmail",
                   COALESCE(r.number, d.number) AS "orderNumber",
                   COALESCE(to_jsonb(c)->>'company_name', to_jsonb(c)->>'name', 'Doanh nghiệp') AS "companyName"
            FROM eport_service_refunds rf
            JOIN eport_service_drafts d ON d.id = rf.draft_id
            JOIN carriers c ON c.id = rf.carrier_id
            LEFT JOIN eport_service_registrations r ON r.draft_id = rf.draft_id
            WHERE rf.id = @p0
            FOR UPDATE OF rf
            """, ct, refundId);
        Require(rows.Count == 1, "Không tìm thấy yêu cầu hoàn tiền.", 404, "SERVICE_REFUND_NOT_FOUND");
        var current = rows[0];
        Require(S(current, "status") == "CANCEL_REQUESTED", "Yêu cầu này không ở trạng thái chờ duyệt hủy.", 409, "SERVICE_REFUND_INVALID_STATE");

        var draftId = G(current, "draftId");
        await LockOrder(draftId, ct);
        var orderRow = await OrderRow(draftId, null, ct, true);

        if (input.Approve)
        {
            Require(orderRow["hasGateIn"]?.GetValue<bool>() != true && orderRow["isCompleted"]?.GetValue<bool>() != true,
                "Đơn dịch vụ đã có container vào cổng (Gate-In) hoặc đã hoàn tất nên không thể duyệt hủy.", 409, "SERVICE_ORDER_ALREADY_GATE_IN");

            await Exec("UPDATE eport_service_order_states SET status='CANCELLED', version=version+1, updated_at=now() WHERE draft_id=@p0", ct, draftId);
            await ReleaseOrderResourcesOnCancel(draftId, orderRow, ct);
            await Exec("""
                UPDATE eport_service_refunds
                SET status = 'AWAITING_BANK_INFO',
                    cancel_approved_by = @p1,
                    cancel_approved_at = now(),
                    admin_note = NULLIF(@p2, ''),
                    updated_at = now()
                WHERE id = @p0
                """, ct, refundId, Actor, adminNote);

            await AddEvent(draftId, "CANCEL_APPROVED", S(orderRow, "status"), "CANCELLED",
                "Admin đã duyệt yêu cầu hủy đơn và gửi thông báo yêu cầu cung cấp STK hoàn tiền." + (adminNote != "" ? $" ({adminNote})" : ""),
                ct, data: new JsonObject { ["refundId"] = refundId.ToString(), ["status"] = "AWAITING_BANK_INFO" });

            var recipient = await ResolveRefundRecipientEmail(draftId, G(current, "requestedBy"), S(current, "recipientEmail"), ct);
            var amtStr = (current["amount"]?.GetValue<decimal>() ?? 0m).ToString("N0", CultureInfo.GetCultureInfo("vi-VN"));
            var orderNo = WebUtility.HtmlEncode(S(current, "orderNumber"));
            var companyName = WebUtility.HtmlEncode(S(current, "companyName"));
            var html = $@"<!doctype html><html lang='vi'><body style='font-family:Segoe UI,Arial,sans-serif;color:#1e293b;background:#f8fafc;padding:24px;'>
                <div style='max-width:600px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;'>
                  <h2 style='margin:0 0 12px;color:#0369a1;'>NexusPort ePort — Đã duyệt yêu cầu hủy đơn {orderNo}</h2>
                  <p>Kính gửi <strong>{companyName}</strong>,</p>
                  <p>Quản trị viên Cảng đã <strong>duyệt yêu cầu hủy</strong> cho đơn dịch vụ <strong>{orderNo}</strong> (số tiền dự kiến hoàn trả: <strong>{amtStr} VNĐ</strong>).</p>
                  <p>Vui lòng đăng nhập vào Cổng Dịch vụ ePort, mở chi tiết đơn <strong>{orderNo}</strong> và điền đầy đủ <strong>Thông tin tài khoản ngân hàng nhận tiền hoàn</strong> (Tên ngân hàng, Số tài khoản, Chủ tài khoản) để Cảng tiến hành chuyển khoản hoàn tiền.</p>
                  {(adminNote != "" ? $"<p style='background:#f1f5f9;padding:10px 12px;border-radius:8px;'><strong>Ghi chú từ Admin:</strong> {WebUtility.HtmlEncode(adminNote)}</p>" : "")}
                  <p style='font-size:12px;color:#64748b;margin-top:20px;'>Trân trọng,<br/>Hệ thống Cảng điện tử NexusPort</p>
                </div></body></html>";
            await QueueRefundMail(draftId, "REFUND_BANK_REQ", recipient,
                $"NexusPort — Đã duyệt hủy đơn {S(current, "orderNumber")} · Vui lòng cung cấp STK hoàn tiền", html, ct);
            await NotifyUserAsync(G(current, "requestedBy"), G(current, "carrierId"),
                $"Đã duyệt hủy đơn {S(current, "orderNumber")} — Vui lòng cung cấp STK",
                $"Admin đã duyệt yêu cầu hủy đơn {S(current, "orderNumber")} (số tiền hoàn dự kiến: {amtStr} VNĐ). Vui lòng mở chi tiết đơn để nhập thông tin tài khoản ngân hàng nhận tiền hoàn.",
                ct);
        }
        else
        {
            await Exec("""
                UPDATE eport_service_refunds
                SET status = 'REJECTED',
                    processed_by = @p1,
                    processed_at = now(),
                    admin_note = @p2,
                    updated_at = now()
                WHERE id = @p0
                """, ct, refundId, Actor, adminNote);

            await AddEvent(draftId, "CANCEL_REJECTED", S(orderRow, "status"), S(orderRow, "status"),
                $"Admin từ chối yêu cầu hủy đơn: {adminNote}", ct,
                data: new JsonObject { ["refundId"] = refundId.ToString(), ["status"] = "REJECTED", ["adminNote"] = adminNote });
            await NotifyUserAsync(G(current, "requestedBy"), G(current, "carrierId"),
                $"Từ chối yêu cầu hủy đơn {S(current, "orderNumber")}",
                $"Admin đã từ chối yêu cầu hủy đơn {S(current, "orderNumber")}. Lý do: {adminNote}",
                ct);
        }

        var updated = (await Rows("SELECT id, draft_id AS \"draftId\", status, admin_note AS \"adminNote\", cancel_approved_at AS \"cancelApprovedAt\", processed_at AS \"processedAt\" FROM eport_service_refunds WHERE id=@p0", ct, refundId))[0];
        await tx.CommitAsync(ct);
        return updated;
    }

    // Bước 3: Transport (xác thực qua JWT) điền thông tin tài khoản ngân hàng + email nhận chứng từ hoàn tiền
    public async Task<JsonObject> SubmitServiceRefundBankInfo(Guid draftId, ServiceRefundBankInfoInput input, CancellationToken ct)
    {
        var bankName = (input.BankName ?? "").Trim();
        var bankAccountNumber = (input.BankAccountNumber ?? "").Trim();
        var bankAccountHolder = (input.BankAccountHolder ?? "").Trim();
        var recipientEmail = (input.RecipientEmail ?? "").Trim();

        Require(bankName.Length is >= 2 and <= 120 && !bankName.Any(char.IsControl), "Vui lòng nhập tên ngân hàng nhận tiền hoàn (2-120 ký tự).");
        Require(bankAccountNumber.Length is >= 4 and <= 60 && !bankAccountNumber.Any(char.IsControl), "Vui lòng nhập số tài khoản ngân hàng hợp lệ (4-60 ký tự).");
        Require(bankAccountHolder.Length is >= 2 and <= 160 && !bankAccountHolder.Any(char.IsControl), "Vui lòng nhập tên chủ tài khoản nhận tiền hoàn (2-160 ký tự).");
        if (recipientEmail != "")
            Require(MailAddress.TryCreate(recipientEmail, out _) && recipientEmail.Length <= 200, "Địa chỉ email nhận chứng từ hoàn tiền không hợp lệ.");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var company = await OrderAccess(ct);
        Require(company.HasValue, "Chỉ doanh nghiệp vận tải sở hữu đơn mới được cung cấp tài khoản ngân hàng nhận tiền hoàn.", 403, "FORBIDDEN");

        await LockOrder(draftId, ct);
        await OrderRow(draftId, company, ct, true);

        var rows = await Rows("""
            SELECT id, status, requested_by AS "requestedBy"
            FROM eport_service_refunds
            WHERE draft_id = @p0 AND carrier_id = @p1
            ORDER BY requested_at DESC
            LIMIT 1
            FOR UPDATE
            """, ct, draftId, company.Value);
        Require(rows.Count == 1, "Không tìm thấy yêu cầu hoàn tiền cho đơn này.", 404, "SERVICE_REFUND_NOT_FOUND");
        var refund = rows[0];
        Require(S(refund, "status") == "AWAITING_BANK_INFO", "Đơn chưa được Admin duyệt hủy hoặc đã cung cấp thông tin ngân hàng trước đó.", 409, "SERVICE_REFUND_INVALID_STATE");

        var resolvedEmail = await ResolveRefundRecipientEmail(draftId, G(refund, "requestedBy"), recipientEmail, ct);
        var refundId = G(refund, "id");

        await Exec("""
            UPDATE eport_service_refunds
            SET status = 'PENDING_TRANSFER',
                bank_name = @p1,
                bank_account_number = @p2,
                bank_account_holder = @p3,
                recipient_email = NULLIF(@p4, ''),
                bank_submitted_at = now(),
                updated_at = now()
            WHERE id = @p0
            """, ct, refundId, bankName, bankAccountNumber, bankAccountHolder, resolvedEmail ?? "");

        await AddEvent(draftId, "REFUND_BANK_SUBMITTED", "CANCELLED", "CANCELLED",
            $"Khách hàng đã cung cấp STK nhận hoàn tiền ({bankName} - {bankAccountNumber} - {bankAccountHolder}).", ct,
            data: new JsonObject
            {
                ["refundId"] = refundId.ToString(),
                ["bankName"] = bankName,
                ["bankAccountNumber"] = bankAccountNumber,
                ["bankAccountHolder"] = bankAccountHolder,
                ["recipientEmail"] = resolvedEmail ?? ""
            });

        var saved = OrderView(await OrderRow(draftId, company, ct), company);
        await NotifyAdminsAsync(
            $"Đã nhận STK hoàn tiền đơn {S(saved, "number")}",
            $"Doanh nghiệp {S(saved, "companyName")} đã cung cấp STK nhận hoàn tiền ({bankName} - {bankAccountNumber} - {bankAccountHolder}) cho đơn {S(saved, "number")}. Vào Billing & Thanh Toán -> Yêu cầu hoàn tiền để chuyển khoản.",
            ct);
        await tx.CommitAsync(ct);
        return saved;
    }

    // Bước 4: Admin xác nhận đã chuyển khoản hoàn tiền (hoặc từ chối) -> gửi email xác nhận + thông tin hóa đơn hoàn tiền về cho Transport
    public async Task<JsonObject> ProcessServiceRefund(Guid refundId, ServiceRefundProcessInput input, CancellationToken ct)
    {
        var nextStatus = (input.Status ?? "").Trim().ToUpperInvariant();
        var transferRef = (input.BankTransferRef ?? "").Trim();
        var adminNote = (input.AdminNote ?? "").Trim();

        Require(nextStatus is "COMPLETED" or "REJECTED", "Trạng thái xử lý hoàn tiền phải là COMPLETED hoặc REJECTED.");
        Require(transferRef.Length <= 120 && !transferRef.Any(char.IsControl), "Mã giao dịch chuyển khoản tối đa 120 ký tự.");
        Require(adminNote.Length <= 1000 && !adminNote.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\r' or '\t')), "Ghi chú tối đa 1.000 ký tự.");
        if (nextStatus == "COMPLETED")
            Require(transferRef.Length >= 3, "Vui lòng nhập mã giao dịch chuyển khoản ngân hàng (ít nhất 3 ký tự).");
        else
            Require(adminNote.Length >= 3, "Vui lòng nhập lý do từ chối hoàn tiền (ít nhất 3 ký tự).");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await EnsureAdminAccess(ct);

        var rows = await Rows("""
            SELECT rf.id, rf.draft_id AS "draftId", rf.carrier_id AS "carrierId", rf.status, rf.amount, rf.currency,
                   rf.bank_name AS "bankName", rf.bank_account_number AS "bankAccountNumber", rf.bank_account_holder AS "bankAccountHolder",
                   rf.recipient_email AS "recipientEmail", rf.requested_by AS "requestedBy",
                   COALESCE(r.number, d.number) AS "orderNumber",
                   COALESCE(to_jsonb(c)->>'company_name', to_jsonb(c)->>'name', 'Doanh nghiệp') AS "companyName"
            FROM eport_service_refunds rf
            JOIN eport_service_drafts d ON d.id = rf.draft_id
            JOIN carriers c ON c.id = rf.carrier_id
            LEFT JOIN eport_service_registrations r ON r.draft_id = rf.draft_id
            WHERE rf.id = @p0
            FOR UPDATE OF rf
            """, ct, refundId);
        Require(rows.Count == 1, "Không tìm thấy yêu cầu hoàn tiền.", 404, "SERVICE_REFUND_NOT_FOUND");
        var current = rows[0];
        Require(S(current, "status") == "PENDING_TRANSFER", "Yêu cầu hoàn tiền chưa có thông tin tài khoản ngân hàng hoặc đã được xử lý.", 409, "SERVICE_REFUND_ALREADY_PROCESSED");

        var draftId = G(current, "draftId");
        await LockOrder(draftId, ct);

        await Exec("""
            UPDATE eport_service_refunds
            SET status = @p1,
                bank_transfer_ref = NULLIF(@p2, ''),
                admin_note = NULLIF(@p3, ''),
                processed_by = @p4,
                processed_at = now(),
                updated_at = now()
            WHERE id = @p0
            """, ct, refundId, nextStatus, transferRef, adminNote, Actor);

        var eventAction = nextStatus == "COMPLETED" ? "REFUND_COMPLETED" : "REFUND_REJECTED";
        var eventReason = nextStatus == "COMPLETED"
            ? $"Đã chuyển khoản hoàn tiền (Mã GD: {transferRef})" + (adminNote != "" ? $" · {adminNote}" : "")
            : $"Từ chối hoàn tiền: {adminNote}";

        await AddEvent(draftId, eventAction, "CANCELLED", "CANCELLED", eventReason, ct, data: new JsonObject
        {
            ["refundId"] = refundId.ToString(),
            ["status"] = nextStatus,
            ["amount"] = current["amount"]?.DeepClone(),
            ["bankName"] = S(current, "bankName"),
            ["bankAccountNumber"] = S(current, "bankAccountNumber"),
            ["bankAccountHolder"] = S(current, "bankAccountHolder"),
            ["bankTransferRef"] = transferRef,
            ["adminNote"] = adminNote
        });

        if (nextStatus == "COMPLETED")
        {
            var recipient = await ResolveRefundRecipientEmail(draftId, G(current, "requestedBy"), S(current, "recipientEmail"), ct);
            var orderNo = S(current, "orderNumber");
            var numSuffix = orderNo.Replace("DV-", "").Replace("DR-", "");
            if (numSuffix.Length > 10) numSuffix = numSuffix[..10];
            var invoiceNo = "HĐ-EPORT-" + numSuffix;
            var amtStr = (current["amount"]?.GetValue<decimal>() ?? 0m).ToString("N0", CultureInfo.GetCultureInfo("vi-VN"));
            var nowStr = DateTime.Now.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);

            var html = $@"<!doctype html><html lang='vi'><body style='font-family:Segoe UI,Arial,sans-serif;color:#1e293b;background:#f8fafc;padding:24px;'>
                <div style='max-width:620px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;'>
                  <h2 style='margin:0 0 12px;color:#047857;'>NexusPort ePort — Xác nhận hoàn tiền &amp; Chứng từ hóa đơn</h2>
                  <p>Kính gửi <strong>{WebUtility.HtmlEncode(S(current, "companyName"))}</strong>,</p>
                  <p>Cảng đã hoàn tất chuyển khoản hoàn tiền cho đơn dịch vụ đã hủy. Thông tin đối soát hóa đơn như sau:</p>
                  <table style='width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;'>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Mã đơn dịch vụ</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;'>{WebUtility.HtmlEncode(orderNo)}</td></tr>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Số hóa đơn gốc điều chỉnh/hủy</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;'>{WebUtility.HtmlEncode(invoiceNo)}</td></tr>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Số tiền đã hoàn trả</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#047857;'>{amtStr} VNĐ</td></tr>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Ngân hàng nhận</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;'>{WebUtility.HtmlEncode(S(current, "bankName"))}</td></tr>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Số tài khoản / Chủ TK</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;'>{WebUtility.HtmlEncode(S(current, "bankAccountNumber"))} — {WebUtility.HtmlEncode(S(current, "bankAccountHolder"))}</td></tr>
                    <tr><td style='padding:8px;border-bottom:1px solid #e2e8f0;color:#64748b;'>Mã giao dịch chuyển khoản (UNC/FT)</td><td style='padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;'>{WebUtility.HtmlEncode(transferRef)}</td></tr>
                    <tr><td style='padding:8px;color:#64748b;'>Thời gian hoàn tất</td><td style='padding:8px;'>{nowStr}</td></tr>
                  </table>
                  {(adminNote != "" ? $"<p style='background:#f1f5f9;padding:10px 12px;border-radius:8px;'><strong>Ghi chú đối soát:</strong> {WebUtility.HtmlEncode(adminNote)}</p>" : "")}
                  <p style='font-size:12px;color:#64748b;margin-top:20px;'>Trân trọng,<br/>Hệ thống Cảng điện tử NexusPort</p>
                </div></body></html>";
            await QueueRefundMail(draftId, "REFUND_RECEIPT", recipient,
                $"NexusPort — Xác nhận đã hoàn tiền & Thông tin hóa đơn {orderNo}", html, ct);
            await NotifyUserAsync(G(current, "requestedBy"), G(current, "carrierId"),
                $"Đã hoàn tiền {amtStr} VNĐ cho đơn {orderNo}",
                $"Cảng đã chuyển khoản hoàn tiền {amtStr} VNĐ vào {S(current, "bankName")} - {S(current, "bankAccountNumber")} (Mã GD: {transferRef}). Hóa đơn điều chỉnh {invoiceNo} đã được gửi qua email.",
                ct);
        }
        else
        {
            await NotifyUserAsync(G(current, "requestedBy"), G(current, "carrierId"),
                $"Từ chối hoàn tiền đơn {S(current, "orderNumber")}",
                $"Yêu cầu hoàn tiền đơn {S(current, "orderNumber")} đã bị từ chối. Lý do: {adminNote}",
                ct);
        }

        var updated = (await Rows("""
            SELECT id, draft_id AS "draftId", status, amount, currency,
                   bank_name AS "bankName", bank_account_number AS "bankAccountNumber", bank_account_holder AS "bankAccountHolder",
                   recipient_email AS "recipientEmail", bank_transfer_ref AS "bankTransferRef", admin_note AS "adminNote",
                   requested_at AS "requestedAt", processed_at AS "processedAt"
            FROM eport_service_refunds
            WHERE id = @p0
            """, ct, refundId))[0];

        await tx.CommitAsync(ct);
        return updated;
    }

    // Bước 4 (PayOS QR 2.000đ): Tạo mã QR PayOS để Admin quét chuyển khoản hoàn tiền và đối soát tự động
    public async Task<object> CreateRefundPayOsQr(Guid refundId, CancellationToken ct)
    {
        await EnsureAdminAccess(ct);
        var rows = await Rows("""
            SELECT rf.id, rf.draft_id AS "draftId", rf.status, rf.amount, rf.currency,
                   rf.bank_name AS "bankName", rf.bank_account_number AS "bankAccountNumber", rf.bank_account_holder AS "bankAccountHolder",
                   COALESCE(r.number, d.number) AS "orderNumber"
            FROM eport_service_refunds rf
            JOIN eport_service_drafts d ON d.id = rf.draft_id
            LEFT JOIN eport_service_registrations r ON r.draft_id = rf.draft_id
            WHERE rf.id = @p0
            """, ct, refundId);
        Require(rows.Count == 1, "Không tìm thấy yêu cầu hoàn tiền.", 404, "SERVICE_REFUND_NOT_FOUND");
        var current = rows[0];
        Require(S(current, "status") == "PENDING_TRANSFER", "Yêu cầu hoàn tiền không ở trạng thái chờ chuyển khoản.", 409, "SERVICE_REFUND_INVALID_STATE");

        var draftId = G(current, "draftId");
        var orderCode = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        const long demoPayOsAmount = 2000;
        var link = await gateway.CreateAsync(orderCode, demoPayOsAmount, draftId, ct);

        return new
        {
            orderCode = link.OrderCode,
            transferAmount = demoPayOsAmount,
            displayAmount = current["amount"]?.GetValue<decimal>() ?? 0m,
            qrCode = link.QrCode,
            checkoutUrl = link.CheckoutUrl,
            paymentLinkId = link.PaymentLinkId,
            orderNumber = S(current, "orderNumber"),
            bankName = S(current, "bankName"),
            bankAccountNumber = S(current, "bankAccountNumber"),
            bankAccountHolder = S(current, "bankAccountHolder")
        };
    }

    // Bước 4 (PayOS Sync): Kiểm tra giao dịch PayOS -> nếu đã thanh toán 2.000đ thì tự động hoàn tất hoàn tiền + gửi email & notification
    public async Task<object> SyncRefundPayOs(Guid refundId, ServiceRefundPayOsSyncInput input, CancellationToken ct)
    {
        await EnsureAdminAccess(ct);
        Require(input.OrderCode > 0, "Thiếu mã giao dịch PayOS (orderCode).");
        var link = await gateway.GetAsync(input.OrderCode, ct);
        var paid = link != null && (string.Equals(link.Status, "PAID", StringComparison.OrdinalIgnoreCase) || link.AmountPaid >= 2000);
        if (!paid)
        {
            return new { paid = false, payOsStatus = link?.Status ?? "PENDING", orderCode = input.OrderCode };
        }

        var txRef = link!.Transactions?.FirstOrDefault()?["reference"]?.GetValue<string>()?.Trim();
        var transferRef = !string.IsNullOrWhiteSpace(txRef) ? txRef : $"PAYOS-RF-{input.OrderCode}";
        var result = await ProcessServiceRefund(refundId, new ServiceRefundProcessInput
        {
            Status = "COMPLETED",
            BankTransferRef = transferRef,
            AdminNote = string.IsNullOrWhiteSpace(input.AdminNote)
                ? $"Xác nhận hoàn tiền qua PayOS (orderCode: {input.OrderCode}, chuyển khoản đối soát 2.000 VNĐ)"
                : input.AdminNote
        }, ct);

        return new { paid = true, status = "COMPLETED", bankTransferRef = transferRef, refund = result };
    }

    private static string ResolveVietnamBankBin(string? bankName, string? accountNumber)
    {
        var name = (bankName ?? "").Trim().ToLowerInvariant();
        if (name.Contains("viettel") || name.Contains("mb")) return "970422";
        if (name.Contains("vietcombank") || name.Contains("vcb")) return "970436";
        if (name.Contains("bidv")) return "970418";
        if (name.Contains("vietinbank") || name.Contains("ctg")) return "970415";
        if (name.Contains("techcombank") || name.Contains("tcb")) return "970407";
        if (name.Contains("acb")) return "970416";
        if (name.Contains("vpbank") || name.Contains("vpb")) return "970432";
        if (name.Contains("tpbank") || name.Contains("tpb")) return "970423";
        if (name.Contains("sacombank") || name.Contains("stb")) return "970403";
        if (name.Contains("agribank")) return "970405";
        if (name.Contains("hdbank")) return "970437";
        if (name.Contains("shb")) return "970443";
        if (name.Contains("vib")) return "970441";
        if (name.Contains("ocb")) return "970448";
        if (name.Contains("msb") || name.Contains("maritime")) return "970426";
        if (name.Contains("eximbank")) return "970431";
        if (name.Contains("seabank")) return "970440";
        if (name.Contains("lpbank") || name.Contains("lienviet")) return "970449";
        var digits = new string((accountNumber ?? "").Where(char.IsDigit).ToArray());
        if (digits.StartsWith("9704") && digits.Length >= 6) return digits[..6];
        return "970422";
    }

    // Bước 4 (PayOS Payout API): Chi hộ tự động từ tài khoản Cảng -> STK bất kỳ của Transport Company (demo 2.000đ)
    public async Task<object> ExecuteRefundPayOsPayout(Guid refundId, string? adminNote, CancellationToken ct)
    {
        await EnsureAdminAccess(ct);
        var rows = await Rows("""
            SELECT rf.id, rf.draft_id AS "draftId", rf.status, rf.amount, rf.currency,
                   rf.bank_name AS "bankName", rf.bank_account_number AS "bankAccountNumber", rf.bank_account_holder AS "bankAccountHolder",
                   COALESCE(r.number, d.number) AS "orderNumber"
            FROM eport_service_refunds rf
            JOIN eport_service_drafts d ON d.id = rf.draft_id
            LEFT JOIN eport_service_registrations r ON r.draft_id = rf.draft_id
            WHERE rf.id = @p0
            """, ct, refundId);
        Require(rows.Count == 1, "Không tìm thấy yêu cầu hoàn tiền.", 404, "SERVICE_REFUND_NOT_FOUND");
        var current = rows[0];
        Require(S(current, "status") == "PENDING_TRANSFER", "Yêu cầu hoàn tiền không ở trạng thái chờ chuyển khoản.", 409, "SERVICE_REFUND_INVALID_STATE");

        var clientId = (configuration["PAYOS_PAYOUT_CLIENT_ID"] ?? configuration["PAYOS_CLIENT_ID"] ?? Environment.GetEnvironmentVariable("PAYOS_CLIENT_ID") ?? "").Trim();
        var apiKey = (configuration["PAYOS_PAYOUT_API_KEY"] ?? configuration["PAYOS_API_KEY"] ?? Environment.GetEnvironmentVariable("PAYOS_API_KEY") ?? "").Trim();
        var checksumKey = (configuration["PAYOS_PAYOUT_CHECKSUM_KEY"] ?? configuration["PAYOS_CHECKSUM_KEY"] ?? Environment.GetEnvironmentVariable("PAYOS_CHECKSUM_KEY") ?? "").Trim();
        Require(clientId != "" && apiKey != "" && checksumKey != "", "Chưa cấu hình PAYOS_CLIENT_ID / PAYOS_API_KEY / PAYOS_CHECKSUM_KEY cho PayOS Payout.", 422, "PAYOS_PAYOUT_NOT_CONFIGURED");

        var toBin = ResolveVietnamBankBin(S(current, "bankName"), S(current, "bankAccountNumber"));
        var toAccountNumber = S(current, "bankAccountNumber").Trim();
        var referenceId = $"RF{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
        var shortOrder = S(current, "orderNumber").Replace("DV-", "").Replace("DR-", "");
        if (shortOrder.Length > 10) shortOrder = shortOrder[..10];
        var description = $"HOAN TIEN {shortOrder}";
        const long demoAmount = 2000;

        var signData = $"amount={demoAmount}&description={description}&referenceId={referenceId}&toAccountNumber={toAccountNumber}&toBin={toBin}";
        using var hmac = new System.Security.Cryptography.HMACSHA256(System.Text.Encoding.UTF8.GetBytes(checksumKey));
        var signature = Convert.ToHexString(hmac.ComputeHash(System.Text.Encoding.UTF8.GetBytes(signData))).ToLowerInvariant();

        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        using var req = new HttpRequestMessage(HttpMethod.Post, "https://api-merchant.payos.vn/v1/payouts");
        req.Headers.Add("x-client-id", clientId);
        req.Headers.Add("x-api-key", apiKey);
        req.Headers.Add("x-idempotency-key", referenceId);
        req.Headers.Add("x-signature", signature);
        req.Content = new StringContent(System.Text.Json.JsonSerializer.Serialize(new
        {
            referenceId,
            amount = demoAmount,
            description,
            toBin,
            toAccountNumber
        }), System.Text.Encoding.UTF8, "application/json");

        using var resp = await http.SendAsync(req, ct);
        var respText = await resp.Content.ReadAsStringAsync(ct);
        JsonObject? respJson = null;
        try { respJson = JsonNode.Parse(respText)?.AsObject(); } catch { }
        var code = respJson?["code"]?.GetValue<string>() ?? "";
        if (!resp.IsSuccessStatusCode || (code != "00" && code != ""))
        {
            var desc = respJson?["desc"]?.GetValue<string>() ?? respText;
            throw new CatalogException($"PayOS Payout từ chối ({(int)resp.StatusCode} {code}): {desc}. Kiểm tra lại gói Chi hộ (Payout) trên tài khoản PayOS hoặc dùng VietQR bên cạnh.", 502, "PAYOS_PAYOUT_FAILED");
        }

        var payoutRef = respJson?["data"]?["id"]?.GetValue<string>() ?? referenceId;
        var result = await ProcessServiceRefund(refundId, new ServiceRefundProcessInput
        {
            Status = "COMPLETED",
            BankTransferRef = payoutRef,
            AdminNote = string.IsNullOrWhiteSpace(adminNote)
                ? $"Chi hộ tự động qua PayOS Payout (BIN: {toBin}, STK: {toAccountNumber}, Ref: {payoutRef})"
                : adminNote
        }, ct);

        return new { paid = true, status = "COMPLETED", bankTransferRef = payoutRef, refund = result };
    }
}
