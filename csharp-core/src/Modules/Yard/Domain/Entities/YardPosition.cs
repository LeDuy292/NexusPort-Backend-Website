using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text.RegularExpressions;

namespace NexusPort.Modules.Yard.Domain.Entities;

public static class YardPosition
{
    private static readonly Regex Pattern = new(
        @"^([A-Z][A-Z0-9]*)[._-]B?(\d+)[._-]R?(\d+)[._-]T?(\d+)$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    public static (string Block, int Bay, int Row, int Tier)? Parse(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var match = Pattern.Match(value.Trim());
        if (!match.Success ||
            !int.TryParse(match.Groups[2].Value, out var bay) || bay < 1 ||
            !int.TryParse(match.Groups[3].Value, out var row) || row < 1 ||
            !int.TryParse(match.Groups[4].Value, out var tier) || tier < 1)
            return null;

        return (match.Groups[1].Value.ToUpperInvariant(), bay, row, tier);
    }

    public static string Format(string block, int bay, int row, int tier) =>
        string.Create(CultureInfo.InvariantCulture, $"{block.ToUpperInvariant()}.{bay:D2}.{row:D2}.{tier}");

    [return: NotNullIfNotNull(nameof(value))]
    public static string? Normalize(string? value)
    {
        var slot = Parse(value);
        return slot is { } position
            ? Format(position.Block, position.Bay, position.Row, position.Tier)
            : value;
    }

    public static bool Same(string? first, string? second) =>
        string.Equals(Normalize(first), Normalize(second), StringComparison.OrdinalIgnoreCase);
}
