using Npgsql;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using NexusPort.Shared.Exceptions;

namespace NexusPort.Api.Middleware;

public class GlobalExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;

    private static readonly Dictionary<string, string> FieldLabelsVi = new(StringComparer.OrdinalIgnoreCase)
    {
        ["code"] = "mã số",
        ["shipping_line_code"] = "mã hãng tàu",
        ["carrier_code"] = "mã đơn vị vận tải",
        ["company_code"] = "mã doanh nghiệp",
        ["tax_code"] = "mã số thuế",
        ["gate_code"] = "mã cổng",
        ["lane_code"] = "mã làn",
        ["equipment_code"] = "mã thiết bị",
        ["service_code"] = "mã dịch vụ",
        ["booking_code"] = "mã booking",
        ["vessel_code"] = "mã tàu",
        ["voyage_code"] = "mã chuyến tàu",
        ["voyage_number"] = "số chuyến tàu",
        ["block_code"] = "mã block bãi",
        ["slot_code"] = "mã vị trí bãi",
        ["plug_code"] = "mã ổ cắm container lạnh",
        ["container_no"] = "số container",
        ["container_number"] = "số container",
        ["plate_number"] = "biển số xe",
        ["vehicle_plate"] = "biển số xe",
        ["license_plate"] = "biển số xe",
        ["username"] = "tên đăng nhập",
        ["email"] = "email",
        ["phone"] = "số điện thoại",
        ["license_number"] = "số giấy phép lái xe",
        ["bl_number"] = "số vận đơn (B/L)",
        ["edo_code"] = "mã lệnh e-DO",
        ["manifest_number"] = "số manifest",
        ["declaration_number"] = "số tờ khai",
        ["seal_number"] = "số seal",
        ["eir_number"] = "số phiếu e-EIR",
        ["order_code"] = "mã đơn hàng",
        ["invoice_number"] = "số hóa đơn",
        ["visit_reference"] = "mã lượt bãi",
        ["pickup_code"] = "mã lấy hàng",
    };

    private static string GetFieldLabel(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "mã số";
        var norm = raw.Trim().Trim('"', '`').ToLowerInvariant();
        if (FieldLabelsVi.TryGetValue(norm, out var label)) return label;
        if (norm.EndsWith("_code") || norm.EndsWith("_number") || norm.EndsWith("_no")) return "mã số";
        return norm;
    }

    private static string FormatDuplicateMessage(string? detail, string? constraint)
    {
        if (!string.IsNullOrWhiteSpace(detail))
        {
            var match = Regex.Match(detail, @"Key \(([^)]+)\)=\(([^)]+)\)", RegexOptions.IgnoreCase);
            if (match.Success)
            {
                var labels = match.Groups[1].Value.Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Select(c => GetFieldLabel(c));
                var vals = match.Groups[2].Value.Split(',', StringSplitOptions.RemoveEmptyEntries)
                    .Select(v => v.Trim());
                return $"Lỗi trùng {string.Join(" / ", labels)} \"{string.Join(" - ", vals)}\": dữ liệu này đã tồn tại trong hệ thống.";
            }
        }
        if (!string.IsNullOrWhiteSpace(constraint))
        {
            var lower = constraint.ToLowerInvariant();
            foreach (var kv in FieldLabelsVi)
            {
                if (lower.Contains(kv.Key))
                    return $"Lỗi trùng {kv.Value}: dữ liệu này đã tồn tại trong hệ thống.";
            }
        }
        return "Lỗi trùng mã số hoặc dữ liệu duy nhất đã tồn tại trong hệ thống.";
    }

    public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An unhandled exception occurred: {Message}", ex.Message);
            await HandleExceptionAsync(context, ex);
        }
    }

    private static async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        context.Response.ContentType = "application/json";

        var statusCode = (int)HttpStatusCode.InternalServerError;
        var errorCode = "INTERNAL_SERVER_ERROR";
        var message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
        object? errors = null;

        var databaseError = exception as PostgresException
            ?? exception.InnerException as PostgresException
            ?? exception.InnerException?.InnerException as PostgresException;

        if (databaseError != null)
        {
            switch (databaseError.SqlState)
            {
                case "23505":
                    statusCode = 409;
                    errorCode = "DUPLICATE_ENTRY";
                    message = FormatDuplicateMessage(databaseError.Detail, databaseError.ConstraintName);
                    break;
                case "23503":
                    var inUse = databaseError.Detail?.Contains("still referenced", StringComparison.OrdinalIgnoreCase) == true;
                    statusCode = inUse ? 409 : 400;
                    errorCode = inUse ? "FOREIGN_KEY_IN_USE" : "FOREIGN_KEY_VIOLATION";
                    message = inUse
                        ? "Không thể xóa vì dữ liệu này đang được sử dụng bởi bản ghi khác trong hệ thống."
                        : "Dữ liệu liên kết không tồn tại hoặc không hợp lệ. Vui lòng kiểm tra lại.";
                    break;
                case "23502":
                    statusCode = 400;
                    errorCode = "MISSING_REQUIRED_FIELD";
                    message = !string.IsNullOrWhiteSpace(databaseError.ColumnName)
                        ? $"Thiếu thông tin bắt buộc ({GetFieldLabel(databaseError.ColumnName)}). Vui lòng nhập đầy đủ."
                        : "Thiếu thông tin bắt buộc. Vui lòng kiểm tra và nhập đầy đủ các trường.";
                    break;
                case "23514":
                    statusCode = 422;
                    errorCode = "JOURNEY_CONFLICT";
                    message = string.IsNullOrWhiteSpace(databaseError.MessageText)
                        ? "Giá trị nhập vào không thỏa mãn điều kiện nghiệp vụ hợp lệ."
                        : databaseError.MessageText;
                    break;
                case "P0001":
                    statusCode = 409;
                    errorCode = "BUSINESS_RULE_VIOLATION";
                    message = string.IsNullOrWhiteSpace(databaseError.MessageText)
                        ? "Thao tác vi phạm quy tắc nghiệp vụ."
                        : databaseError.MessageText;
                    break;
                case "22P02":
                    statusCode = 400;
                    errorCode = "INVALID_INPUT_FORMAT";
                    message = "Định dạng dữ liệu không hợp lệ (mã định danh, số hoặc ngày giờ). Vui lòng kiểm tra lại.";
                    break;
                case "22001":
                    statusCode = 400;
                    errorCode = "VALUE_TOO_LONG";
                    message = "Nội dung nhập vào vượt quá độ dài cho phép. Vui lòng rút ngắn lại.";
                    break;
                case "22003":
                    statusCode = 400;
                    errorCode = "NUMBER_OUT_OF_RANGE";
                    message = "Giá trị số vượt quá giới hạn cho phép.";
                    break;
                case "40001":
                case "40P01":
                    statusCode = 409;
                    errorCode = "CONCURRENCY_CONFLICT";
                    message = "Dữ liệu đang được cập nhật đồng thời bởi thao tác khác. Vui lòng thử lại.";
                    break;
                default:
                    message = databaseError.MessageText;
                    break;
            }
        }
        else if (exception is ValidationException valEx)
        {
            statusCode = valEx.StatusCode;
            errorCode = valEx.ErrorCode;
            message = valEx.Message;
            errors = valEx.Errors;
        }
        else if (exception is AppException appEx)
        {
            statusCode = appEx.StatusCode;
            errorCode = appEx.ErrorCode;
            message = appEx.Message;
        }
        else
        {
            message = exception.Message;
        }

        context.Response.StatusCode = statusCode;

        var response = new
        {
            StatusCode = statusCode,
            ErrorCode = errorCode,
            Message = message,
            Errors = errors,

            Timestamp = DateTime.UtcNow
        };

        await context.Response.WriteAsync(JsonSerializer.Serialize(response));
    }
}

public class RequestLoggingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<RequestLoggingMiddleware> _logger;

    public RequestLoggingMiddleware(RequestDelegate next, ILogger<RequestLoggingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var startTime = DateTime.UtcNow;
        _logger.LogInformation("HTTP {Method} {Path} started", context.Request.Method, context.Request.Path);

        await _next(context);

        var duration = DateTime.UtcNow - startTime;
        _logger.LogInformation("HTTP {Method} {Path} responded {StatusCode} in {ElapsedMilliseconds}ms",
            context.Request.Method, context.Request.Path, context.Response.StatusCode, duration.TotalMilliseconds);
    }
}
