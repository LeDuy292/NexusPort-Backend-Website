using System.Reflection;
using System.Text.Json.Nodes;
using NexusPort.Modules.ServiceCatalog.Application;

var payment = typeof(ServiceOrderService).GetMethod("PaymentOrderEligible", BindingFlags.NonPublic | BindingFlags.Static)!;
var actions = typeof(ServiceOrderService).GetMethod("AllowedActions", BindingFlags.NonPublic | BindingFlags.Static)!;
JsonObject Order(string status, bool fullFees = false, string paid = "UNPAID", string approval = "APPROVED") => new()
{
    ["status"] = status, ["fullRegistrationFeeDue"] = fullFees,
    ["paymentStatus"] = paid, ["approvalStatus"] = approval,
    ["registrationId"] = Guid.NewGuid().ToString(), ["total"] = 120000m,
    ["pricingStatus"] = "PUBLISHED", ["isCompleted"] = false, ["hasGateIn"] = false,
};
bool Eligible(JsonObject row) => (bool)payment.Invoke(null, [row])!;
string[] Actions(JsonObject row) => (string[])actions.Invoke(null, [row, (Guid?)Guid.NewGuid()])!;
void Check(bool passed, string message) { if (!passed) throw new Exception(message); }
var canceled = Order("CANCELLED", true);
Check(Eligible(canceled), "A registered canceled no-show with retained full fees must remain payable.");
Check(Actions(canceled).Contains("CREATE_PAYMENT"), "Carrier must be able to create payment for retained registration fees.");
Check(!Actions(canceled).Contains("CANCEL"), "No-show cancellation cannot start the ordinary cancellation/refund flow.");
Check(!Eligible(Order("CANCELLED")), "Ordinary cancellation without a retained fee obligation stays ineligible.");
Check(!Eligible(Order("CANCELLED", true, approval: "PENDING")), "An unpublished/unapproved price is not charged prematurely.");
Check(Eligible(Order("APPROVED")), "Existing approved orders remain payable.");
Check(!Actions(Order("CANCELLED", true, "PAID")).Contains("CREATE_PAYMENT"), "Paid orders must not be charged twice.");
Console.WriteLine("PASS: 7 departure fee/payment policy checks; no database or payment gateway used.");
