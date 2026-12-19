namespace NexusPort.Modules.ServiceCatalog.Domain;

public sealed record ServiceOrderActionInput
{
    public int ExpectedVersion { get; init; }
    public Guid RequestId { get; init; }
    public string Action { get; init; } = "";
    public string Reason { get; init; } = "";
    public bool SourceDocumentsChecked { get; init; }
    public string SourceEvidenceReference { get; init; } = "";
}

public sealed record ServiceRefundApproveCancelInput
{
    public bool Approve { get; init; }
    public string? AdminNote { get; init; }
}

public sealed record ServiceRefundBankInfoInput
{
    public string BankName { get; init; } = "";
    public string BankAccountNumber { get; init; } = "";
    public string BankAccountHolder { get; init; } = "";
    public string? RecipientEmail { get; init; }
}

public sealed record ServiceRefundProcessInput
{
    public string Status { get; init; } = "";
    public string? BankTransferRef { get; init; }
    public string? AdminNote { get; init; }
}

public sealed record ServiceRefundPayOsSyncInput
{
    public long OrderCode { get; init; }
    public string? AdminNote { get; init; }
}
