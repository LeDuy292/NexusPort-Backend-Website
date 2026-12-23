using System.Reflection;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NexusPort.Modules.Yard.Application.DTOs;
using NexusPort.Modules.Yard.Application.Interfaces;
using NexusPort.Modules.Yard.Presentation.Controllers;
using Xunit;

namespace PreparationPlannerChecks;

public class RelocationCreatorTests
{
    [Fact]
    public async Task Relocation_UsesAuthenticatedCreatorInsteadOfSubmittedOperator()
    {
        var id = Guid.NewGuid();
        var service = DispatchProxy.Create<IYardTaskService, CreatorServiceProxy>();
        var controller = new YardTaskController(service)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] {
                    new Claim(ClaimTypes.NameIdentifier, id.ToString()), new Claim(ClaimTypes.Name, "yard02") }, "test")) }
            }
        };
        var submitted = new CreateRelocationTaskDto { ContainerNo = "TEST", OperatorId = Guid.NewGuid(), OperatorName = "forged" };
        var response = await controller.CreateRelocationTask(submitted, default);
        Assert.IsType<OkObjectResult>(response.Result);
        var proxy = (CreatorServiceProxy)(object)service;
        Assert.Equal(id, proxy.Captured?.OperatorId);
        Assert.Equal("yard02", proxy.Captured?.OperatorName);
        Assert.Equal("yard02", proxy.CreatedBy);
    }

    [Fact]
    public async Task Relocation_MissingAccountDoesNotCreateAPlaceholderOperator()
    {
        var service = DispatchProxy.Create<IYardTaskService, CreatorServiceProxy>();
        var controller = new YardTaskController(service) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        var response = await controller.CreateRelocationTask(new CreateRelocationTaskDto { OperatorName = "forged" }, default);
        Assert.IsType<UnauthorizedObjectResult>(response.Result);
        Assert.Null(((CreatorServiceProxy)(object)service).Captured);
    }
}

public class CreatorServiceProxy : DispatchProxy
{
    public CreateRelocationTaskDto? Captured { get; private set; }
    public string? CreatedBy { get; private set; }
    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
    {
        if (targetMethod?.Name != nameof(IYardTaskService.CreateRelocationTaskAsync)) throw new NotSupportedException();
        Captured = (CreateRelocationTaskDto)args![0]!;
        CreatedBy = (string)args[1]!;
        return Task.FromResult(new YardTaskDto());
    }
}
