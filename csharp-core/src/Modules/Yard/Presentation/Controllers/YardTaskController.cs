using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using NexusPort.Modules.Yard.Application.DTOs;
using NexusPort.Modules.Yard.Application.Interfaces;
using System.Security.Claims;

namespace NexusPort.Modules.Yard.Presentation.Controllers;

[ApiController]
[Route("api/v1/[controller]")]
public class YardTaskController : ControllerBase
{
    private readonly IYardTaskService _taskService;

    public YardTaskController(IYardTaskService taskService)
    {
        _taskService = taskService;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<YardTaskDto>>> GetAll(
        [FromQuery] string? block,
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        var tasks = await _taskService.GetAllAsync(block, status, cancellationToken);
        return Ok(tasks);
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<YardTaskDto>> GetById(Guid id, CancellationToken cancellationToken)
    {
        var task = await _taskService.GetByIdAsync(id, cancellationToken);
        if (task == null) return NotFound(new { message = "Không tìm thấy nhiệm vụ tác nghiệp bãi" });
        return Ok(task);
    }

    [HttpPost("{id:guid}/assign-equipment")]
    public async Task<ActionResult<YardTaskDto>> AssignEquipment(
        Guid id,
        [FromBody] AssignEquipmentRequestDto dto,
        CancellationToken cancellationToken)
    {
        var assignedBy = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue("username") ?? "Yard Staff";
        var result = await _taskService.AssignEquipmentAsync(id, dto, assignedBy, cancellationToken);
        return Ok(new
        {
            success = true,
            message = $"Gán thiết bị {result.EquipmentCode} và cần thủ {result.OperatorName} thành công!",
            data = result
        });
    }

    /// <summary>NXP-060: Bắt đầu cẩu container (Ready -> In_Progress)</summary>
    [HttpPost("{id:guid}/start-lift")]
    public async Task<ActionResult<YardTaskDto>> StartLift(
        Guid id,
        [FromBody] StartLiftDto dto,
        CancellationToken cancellationToken)
    {
        var operatorName = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue("username") ?? "Yard Operator";
        var result = await _taskService.StartLiftAsync(id, dto, operatorName, cancellationToken);
        return Ok(new
        {
            success = true,
            message = $"Bắt đầu cẩu container {result.ContainerNo} thành công!",
            data = result
        });
    }

    /// <summary>NXP-060: Hoàn thành cẩu container (In_Progress -> Completed)</summary>
    [HttpPost("{id:guid}/complete-lift")]
    public async Task<ActionResult<YardTaskDto>> CompleteLift(
        Guid id,
        [FromBody] CompleteLiftDto dto,
        CancellationToken cancellationToken)
    {
        var operatorName = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue("username") ?? "Yard Operator";
        var result = await _taskService.CompleteLiftAsync(id, dto, operatorName, cancellationToken);
        return Ok(new
        {
            success = true,
            message = $"Hoàn thành cẩu container {result.ContainerNo}, hạ bãi an toàn tại {result.CompletedLocation}!",
            data = result
        });
    }

    /// <summary>NXP-055: Tiếp nhận & Kiểm tra đối soát container tại bãi</summary>
    [HttpPost("receiving-inspect")]
    public async Task<ActionResult<YardTaskDto>> ReceiveContainerAtYard(
        [FromBody] YardReceivingInspectionDto dto,
        CancellationToken cancellationToken)
    {
        var userId = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue("username") ?? "Yard Staff";
        var result = await _taskService.ReceiveContainerAtYardAsync(dto, userId, cancellationToken);
        return Ok(new
        {
            success = true,
            message = $"Tiếp nhận & kiểm tra đối soát container {result.ContainerNo} thành công!",
            data = result
        });
    }

    [HttpGet("operators/available")]
    public async Task<ActionResult<IReadOnlyList<YardOperatorDto>>> GetAvailableOperators(CancellationToken cancellationToken)
    {
        var operators = await _taskService.GetAvailableOperatorsAsync(cancellationToken);
        return Ok(operators);
    }

    [HttpPost]
    public async Task<ActionResult<YardTaskDto>> CreateTask(
        [FromBody] CreateYardTaskDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _taskService.CreateTaskAsync(dto, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    /// <summary>NXP-119: Tạo lệnh chuyển container giữa các Block</summary>
    [HttpPost("relocate")]
    [Authorize(Roles = "Yard Operator,Yard Staff,Dispatcher,Administrator,Admin")]
    public async Task<ActionResult<YardTaskDto>> CreateRelocationTask(
        [FromBody] CreateRelocationTaskDto dto,
        CancellationToken cancellationToken)
    {
        var createdBy = User.FindFirstValue(ClaimTypes.Name) ?? User.FindFirstValue("username") ?? User.FindFirstValue("name");
        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub") ?? User.FindFirstValue("id");
        if (string.IsNullOrWhiteSpace(createdBy) || !Guid.TryParse(actorId, out var userId))
            return Unauthorized(new { message = "Không xác định được tài khoản tạo lệnh. Vui lòng đăng nhập lại." });
        // Operator identity belongs to the authenticated creator, never the form.
        dto.OperatorId = userId;
        dto.OperatorName = createdBy;
        var result = await _taskService.CreateRelocationTaskAsync(dto, createdBy, cancellationToken);
        return Ok(new
        {
            success = true,
            message = $"Tạo lệnh chuyển container {result.ContainerNo} từ {result.FromLocation} sang {result.ToLocation} thành công!",
            data = result
        });
    }

    /// <summary>NXP-119: Kiểm tra Slot đích (Trọng lực, Sức chứa, Trạng thái)</summary>
    [HttpPost("validate-slot")]
    public async Task<ActionResult<ValidateSlotResponseDto>> ValidateSlot(
        [FromBody] ValidateSlotRequestDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _taskService.ValidateTargetSlotAsync(dto, cancellationToken);
        return Ok(result);
    }

    /// <summary>NXP-119: Tính chi phí di chuyển nội bộ nếu có</summary>
    [HttpPost("calculate-fee")]
    public async Task<ActionResult<CalculateShiftingFeeResponseDto>> CalculateShiftingFee(
        [FromBody] CalculateShiftingFeeRequestDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _taskService.CalculateShiftingFeeAsync(dto, cancellationToken);
        return Ok(result);
    }

    /// <summary>NXP-119: Lấy danh sách lệnh di chuyển container giữa các Block</summary>
    [HttpGet("relocate-tasks")]
    public async Task<ActionResult<IReadOnlyList<YardTaskDto>>> GetRelocationTasks(
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        var tasks = await _taskService.GetRelocationTasksAsync(status, cancellationToken);
        return Ok(tasks);
    }

    /// <summary>NXP-119: Lấy danh sách container thực tế đang nằm trong bãi từ database</summary>
    [HttpGet("active-containers")]
    public async Task<ActionResult<IReadOnlyList<ActiveYardContainerDto>>> GetActiveContainers(CancellationToken cancellationToken)
    {
        var containers = await _taskService.GetActiveYardContainersAsync(cancellationToken);
        return Ok(containers);
    }

    [HttpPost("seed")]
    public async Task<ActionResult> SeedTasks(CancellationToken cancellationToken)
    {
        await _taskService.EnsureSeedTasksAsync(cancellationToken);
        return Ok(new { message = "Khởi tạo dữ liệu mẫu Yard Tasks thành công!" });
    }
}
