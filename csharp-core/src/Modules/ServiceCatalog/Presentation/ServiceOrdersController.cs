using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using NexusPort.Modules.ServiceCatalog.Application;
using NexusPort.Modules.ServiceCatalog.Domain;
using NexusPort.Shared.Exceptions;

namespace NexusPort.Modules.ServiceCatalog.Presentation;

[ApiController]
[Route("api/v1/ServiceOrders")]
[Authorize(Roles = "Transport Company,Carrier,Carrier Staff,Administrator,Admin,Dispatcher")]
public sealed class ServiceOrdersController(ServiceOrderService service) : ControllerBase
{
    private static bool IsTransientDatabaseError(Exception error)
        => error is NpgsqlException pg && pg.IsTransient
            || error is InvalidOperationException { InnerException: NpgsqlException inner } && inner.IsTransient;

    private async Task<IActionResult> Run(Func<Task<object>> action)
    {
        try
        {
            for (var attempt = 0; ; attempt++)
            {
                try { return Ok(await action()); }
                catch (Exception error) when (HttpMethods.IsGet(Request.Method) && attempt < 2 && IsTransientDatabaseError(error))
                { await Task.Delay(400 * (attempt + 1), HttpContext.RequestAborted); }
            }
        }
        catch (AppException error) { return StatusCode(error.StatusCode, new { message = error.Message, errorCode = error.ErrorCode }); }
        catch (PostgresException error) when (error.SqlState is "42P01" or "42703")
        { return StatusCode(503, new { message = "Chức năng quản lý đơn dịch vụ chưa sẵn sàng. Vui lòng liên hệ quản trị viên.", errorCode = "SERVICE_ORDER_SCHEMA_REQUIRED" }); }
        catch (PostgresException error) when (error.SqlState is "23505" or "23503" or "23514" or "40001" or "40P01")
        { return Conflict(new { message = "Dữ liệu vừa thay đổi hoặc yêu cầu đã được xử lý. Tải lại đơn và kiểm tra trạng thái trước khi thao tác.", errorCode = "SERVICE_ORDER_CONFLICT" }); }
        catch (Exception error) when (IsTransientDatabaseError(error))
        { return StatusCode(503, new { message = "Hệ thống đang kết nối lại cơ sở dữ liệu. Vui lòng tải lại hồ sơ sau vài giây.", errorCode = "DATABASE_TRANSIENT_RETRY" }); }
    }

    [HttpGet]
    public Task<IActionResult> List([FromQuery] string? search = null, [FromQuery] string? status = null,
        [FromQuery] string? paymentStatus = null, [FromQuery] string? flow = null,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
        => Run(() => service.OrdersList(search, status, paymentStatus, flow, page, pageSize, ct));
    [HttpGet("{id:guid}")]
    public Task<IActionResult> Detail(Guid id, CancellationToken ct) => Run(async () => await service.GetOrder(id, ct));
    [HttpGet("{id:guid}/receipt")]
    public Task<IActionResult> Receipt(Guid id, [FromQuery] Guid? sourceContainerId, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store, private";
        return Run(async () => await service.RegistrationReceipt(id, ct, sourceContainerId: sourceContainerId));
    }
    [HttpGet("{id:guid}/history")]
    public Task<IActionResult> History(Guid id, CancellationToken ct) => Run(() => service.OrderHistory(id, ct));
    [HttpPost("{id:guid}/billing-result")]
    [Authorize(Roles="Dispatcher,Administrator,Admin,Transport Company,Carrier,Carrier Staff")]
    [RequestSizeLimit(256*1024)]
    public Task<IActionResult> BillingResult(Guid id,ServiceBillingResultInput input,CancellationToken ct)=>Run(async()=>await service.ReceiveBillingResult(id,input,ct));
    [HttpPost("{id:guid}/actions")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> Action(Guid id, ServiceOrderActionInput input, CancellationToken ct)
        => Run(async () => await service.OrderAction(id, input, ct));
    [HttpGet("{id:guid}/payments")]
    public Task<IActionResult> Payments(Guid id, CancellationToken ct) => Run(() => service.ListServicePayments(id, ct));
    [HttpGet("payments/return/{orderCode:long}")]
    public Task<IActionResult> PaymentReturn(long orderCode, CancellationToken ct) => Run(() => service.ResolvePaymentReturn(orderCode, ct));
    [HttpPost("{id:guid}/payments")]
    public Task<IActionResult> CreatePayment(Guid id, ServicePaymentCreateInput input, CancellationToken ct)
        => Run(() => service.CreateServicePayment(id, input, ct));
    [HttpPost("{id:guid}/payments/{paymentId:guid}/sync")]
    public Task<IActionResult> SyncPayment(Guid id, Guid paymentId, ServicePaymentSyncInput input, CancellationToken ct)
        => Run(() => service.SyncServicePayment(id, paymentId, input, ct));
    [HttpPost("{id:guid}/payments/{paymentId:guid}/cancel")]
    public Task<IActionResult> CancelPayment(Guid id, Guid paymentId, ServicePaymentCancelInput input, CancellationToken ct)
        => Run(() => service.CancelServicePayment(id, paymentId, input, ct));
    [AllowAnonymous]
    [HttpPost("{id:guid}/resend-receipt")]
    public Task<IActionResult> ResendReceipt(Guid id, CancellationToken ct)
        => Run(async () => {
            await service.ResendPaymentReceipt(id, ct);
            return new { success = true, message = "Đã gửi lại biên lai PDF qua email thành công!" };
        });
    [HttpGet("refunds")]
    [Authorize(Roles = "Administrator,Admin")]
    public Task<IActionResult> Refunds([FromQuery] string? status = null, CancellationToken ct = default)
        => Run(() => service.ListServiceRefunds(status, ct));
    [HttpPost("refunds/{refundId:guid}/approve-cancel")]
    [Authorize(Roles = "Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> ApproveRefundCancel(Guid refundId, ServiceRefundApproveCancelInput input, CancellationToken ct)
        => Run(async () => await service.ApproveServiceRefundCancel(refundId, input, ct));
    [HttpPost("{id:guid}/refund-bank-info")]
    [Authorize(Roles = "Transport Company,Carrier,Carrier Staff")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> SubmitRefundBankInfo(Guid id, ServiceRefundBankInfoInput input, CancellationToken ct)
        => Run(async () => await service.SubmitServiceRefundBankInfo(id, input, ct));
    [HttpPost("refunds/{refundId:guid}/process")]
    [Authorize(Roles = "Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> ProcessRefund(Guid refundId, ServiceRefundProcessInput input, CancellationToken ct)
        => Run(async () => await service.ProcessServiceRefund(refundId, input, ct));
    [HttpPost("refunds/{refundId:guid}/payos-qr")]
    [Authorize(Roles = "Administrator,Admin")]
    public Task<IActionResult> CreateRefundPayOsQr(Guid refundId, CancellationToken ct)
        => Run(() => service.CreateRefundPayOsQr(refundId, ct));
    [HttpPost("refunds/{refundId:guid}/payos-sync")]
    [Authorize(Roles = "Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> SyncRefundPayOs(Guid refundId, ServiceRefundPayOsSyncInput input, CancellationToken ct)
        => Run(() => service.SyncRefundPayOs(refundId, input, ct));
    [HttpPost("refunds/{refundId:guid}/payout")]
    [Authorize(Roles = "Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> ExecuteRefundPayout(Guid refundId, [FromBody] ServiceRefundApproveCancelInput? input, CancellationToken ct)
        => Run(() => service.ExecuteRefundPayOsPayout(refundId, input?.AdminNote, ct));
    [AllowAnonymous]
    [HttpPost("payments/payos/webhook")]
    [RequestSizeLimit(32 * 1024)]
    public Task<IActionResult> Webhook(JsonObject input, CancellationToken ct)
        => Run(() => service.HandlePayOsWebhook(input, ct));

    [HttpGet("{id:guid}/customs-review")]
    public Task<IActionResult> CustomsReview(Guid id, CancellationToken ct)
        => Run(() => service.GetCustomsReview(id, ct));

    [HttpPost("{id:guid}/customs-review/scan")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public Task<IActionResult> ScanCustoms(Guid id, [FromBody] ServiceCustomsScanInput? input, CancellationToken ct)
        => Run(() => service.ScanCustomsWithOcr(id, input, ct));

    [HttpPost("{id:guid}/customs-review/approve")]
    [Authorize(Roles = "Dispatcher,Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> ApproveCustoms(Guid id, [FromBody] ServiceCustomsApproveInput? input, CancellationToken ct)
        => Run(() => service.ApproveCustomsVerification(id, input, ct));

    [HttpPost("{id:guid}/customs-review/reject")]
    [Authorize(Roles = "Dispatcher,Administrator,Admin")]
    [RequestSizeLimit(16 * 1024)]
    public Task<IActionResult> RejectCustoms(Guid id, [FromBody] ServiceCustomsRejectInput input, CancellationToken ct)
        => Run(() => service.RejectCustomsVerification(id, input, ct));

    [HttpPost("{id:guid}/customs-review/resubmit")]
    [Authorize(Roles = "Transport Company,Carrier,Carrier Staff")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public Task<IActionResult> ResubmitCustoms(Guid id, [FromBody] ServiceCustomsResubmitInput input, CancellationToken ct)
        => Run(() => service.ResubmitCustomsDocument(id, input, ct));
}
