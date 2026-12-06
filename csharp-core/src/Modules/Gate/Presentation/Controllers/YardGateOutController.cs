using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexusPort.Infrastructure.Authentication;
using NexusPort.Infrastructure.Database;
using NexusPort.Shared.Exceptions;

namespace NexusPort.Modules.Gate.Presentation.Controllers;

// Writes the canonical gate_transactions table. Its DB trigger closes exactly
// the linked Pickup stay and issues the immutable outgoing cargo snapshot.
[ApiController]
[Authorize(Roles = "Administrator,Admin,Gate Officer,Gate")]
[Route("api/v1/Gate/complete-out")]
public class YardGateOutController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ICurrentUser _user;
    public YardGateOutController(AppDbContext context, ICurrentUser user) { _context = context; _user = user; }

    [HttpPost]
    public async Task<IActionResult> Complete([FromBody] CompleteYardGateOut request, CancellationToken cancellationToken)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync(cancellationToken);
        var booking = await _context.Database.SqlQueryRaw<GateOutBooking>(
            "SELECT id AS \"Id\",status::text AS \"Status\",booking_type::text AS \"Type\" FROM bookings WHERE id={0} FOR UPDATE", request.BookingId).FirstOrDefaultAsync(cancellationToken);
        if (booking == null) throw new NotFoundException("Booking", request.BookingId);
        var bookingEntity = await _context.Set<Booking.Domain.Entities.Booking>()
            .Include(b => b.BookingOperations)
            .FirstOrDefaultAsync(b => b.Id == request.BookingId, cancellationToken);
        if (bookingEntity == null) throw new NotFoundException("Booking", request.BookingId);

        var previous = await _context.Database.SqlQueryRaw<Guid>(
            "SELECT id AS \"Value\" FROM gate_transactions WHERE booking_id={0} AND gate_type='gate_out' AND status='completed'", request.BookingId).ToListAsync(cancellationToken);
        if (previous.Count > 0) { await transaction.CommitAsync(cancellationToken); return Ok(new { id = previous[0] }); }

        // Find relevant GateOut operation
        var gateOutOp = bookingEntity.BookingOperations
            .FirstOrDefault(o => string.Equals(o.ExpectedGateDirection, "GateOut", StringComparison.OrdinalIgnoreCase));

        var isLegacyPickup = booking.Type == "pickup";
        if (gateOutOp == null && !isLegacyPickup && booking.Type != "dropoff")
        {
            throw new ValidationException("Booking", "Lịch hẹn không có tác nghiệp ra cổng (Gate Out) hợp lệ.");
        }

        var validGate = await _context.Database.SqlQueryRaw<Guid>("SELECT id AS \"Value\" FROM gates WHERE id={0} AND is_active", request.GateId).ToListAsync(cancellationToken);
        if (validGate.Count != 1) throw new ValidationException("Gate", "Cổng không hợp lệ hoặc đã ngừng hoạt động.");
        var ready = await _context.Database.SqlQueryRaw<int>("""
            SELECT count(*)::int AS "Value" FROM bookings b WHERE b.id={0} AND b.status::text IN ('checked_in','completed')
              AND EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=b.id AND g.gate_type='gate_in' AND g.status='completed')
              AND EXISTS(SELECT 1 FROM booking_containers bc WHERE bc.booking_id=b.id)
              AND NOT EXISTS(SELECT 1 FROM booking_containers bc
                LEFT JOIN container_visits v ON v.id=bc.container_visit_id
                WHERE bc.booking_id=b.id AND yard_booking_direction(b.id,bc.container_id)='pickup' AND v.visit_status IS DISTINCT FROM 'active')
              AND NOT EXISTS(SELECT 1 FROM yard_tasks y WHERE y.booking_id=b.id AND y."IsDeleted"=false
                AND lower(y."Status") NOT IN ('completed','cancelled','canceled'))
            """,request.BookingId).SingleAsync(cancellationToken);
        if (ready != 1) throw new ValidationException("Booking", "Cần hoàn tất giao/nhận container tại bãi trước khi ra cổng.");

        var id = Guid.NewGuid();
        var opId = gateOutOp?.Id;
        var contNo = gateOutOp?.ContainerNumber;

        await _context.Database.ExecuteSqlInterpolatedAsync($@"INSERT INTO gate_transactions(
            id, booking_id, gate_id, driver_id, truck_id, checked_by, gate_type, status, plate_number_detected, 
            checked_at, completed_at, booking_operation_id, container_number)
          SELECT {id}, id, {request.GateId}, driver_id, truck_id, {_user.UserId}, 'gate_out', 'completed', vehicle_plate, 
                 now(), now(), {opId}, {contNo} 
          FROM bookings WHERE id={request.BookingId}", cancellationToken);

        // Xe ra cổng thì booking tự hoàn tất: ghi nhận container đã giao nhận (trước đây do tài xế xác nhận trên app)
        await _context.Database.ExecuteSqlInterpolatedAsync($@"INSERT INTO container_confirmation_audits(
            id, booking_id, container_id, driver_id, condition, notes, container_status_after, confirmed_at, created_at)
          SELECT gen_random_uuid(), bc.booking_id, bc.container_id, b.driver_id, 'OK', 'Tự động xác nhận khi xe ra cổng',
                 CASE WHEN b.booking_type::text='dropoff' THEN 'in_yard' ELSE 'moving' END, now(), now()
          FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
          WHERE bc.booking_id={request.BookingId} AND b.driver_id IS NOT NULL
          ON CONFLICT(booking_id, container_id) DO NOTHING", cancellationToken);

        // Update booking operation and trip status
        if (gateOutOp != null)
        {
            gateOutOp.Complete($"EIR-OUT-{DateTime.UtcNow:yyyyMMdd}-{id.ToString().Substring(0, 8).ToUpper()}");
        }

        bookingEntity.UpdateDerivedStatus();
        bookingEntity.Status = Booking.Domain.Enums.BookingStatus.Completed;
        bookingEntity.TripStatus = "Completed";

        // Release yard slot if container was assigned in yard
        await _context.Database.ExecuteSqlInterpolatedAsync($@"
          UPDATE container_positions p SET is_current=false,removed_at=now() FROM booking_containers bc
          WHERE p.container_id=bc.container_id AND p.is_current AND bc.booking_id={request.BookingId}
            AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup';
          UPDATE yard_slot_reservations r SET reserved_to=now() FROM booking_containers bc
          WHERE r.container_id=bc.container_id AND bc.booking_id={request.BookingId} AND r.reserved_to IS NULL
            AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup';
          UPDATE yard_slots s SET status='empty'::yard_slot_status WHERE s.status IN ('occupied','reserved') AND s.id IN (
            SELECT p.slot_id FROM container_positions p JOIN booking_containers bc ON bc.container_id=p.container_id
              WHERE bc.booking_id={request.BookingId} AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup'
            UNION SELECT r.slot_id FROM yard_slot_reservations r JOIN booking_containers bc ON bc.container_id=r.container_id
              WHERE bc.booking_id={request.BookingId} AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup')
            AND NOT EXISTS(SELECT 1 FROM container_positions p WHERE p.slot_id=s.id AND p.is_current)
            AND NOT EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=s.id AND r.reserved_to IS NULL)", cancellationToken);

        // Reset container back to initial state for future cycles while recording left_at timestamp
        await _context.Database.ExecuteSqlInterpolatedAsync($@"UPDATE containers c
          SET status = 'expected'::container_status,
              seal_no = NULL,
              gross_weight_kg = NULL,
              arrived_at = NULL,
              left_at = now(),
              updated_at = now()
          FROM booking_containers bc
          WHERE c.id = bc.container_id AND bc.booking_id = {request.BookingId}
            AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup'", cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Ok(new { id, message = "Xác nhận Gate Out và hoàn tất chuyến xe thành công." });
    }
}
public class CompleteYardGateOut
{
    public Guid BookingId { get; set; }
    public Guid GateId { get; set; }
}
public class GateOutBooking
{
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
}
