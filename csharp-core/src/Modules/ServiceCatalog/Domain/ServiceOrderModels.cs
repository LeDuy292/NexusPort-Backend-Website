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

public sealed record ServiceCustomsScanInput
{
    public string? DocumentFileUrl { get; init; }
    public string? DocumentFileName { get; init; }
    public string? DocumentType { get; init; }
    public string? FileBase64 { get; init; }
}

public sealed record ServiceCustomsApproveInput
{
    public string? DeclarationNumber { get; init; }
    public string? CustomsChannel { get; init; }
    public string? ClearanceStatus { get; init; }
    public string? TaxCode { get; init; }
    public string? DispatcherNote { get; init; }
}

public sealed record ServiceCustomsRejectInput
{
    public string Reason { get; init; } = "";
    public string? DispatcherNote { get; init; }
}

public sealed record ServiceCustomsResubmitInput
{
    public string DocumentFileName { get; init; } = "";
    public string DocumentFileUrl { get; init; } = "";
    public string? ContentType { get; init; }
    public long? FileSizeBytes { get; init; }
    public string? FileBase64 { get; init; }
    public string? Note { get; init; }
}
