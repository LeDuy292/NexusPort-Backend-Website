using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using NexusPort.Modules.ServiceCatalog.Domain;

namespace NexusPort.Modules.ServiceCatalog.Application;

public sealed partial class ServiceOrderService
{
    private static readonly HttpClient CustomsOcrHttp = new() { Timeout = TimeSpan.FromSeconds(30) };

    private static readonly Dictionary<char, int> Iso6346CharValues = new()
    {
        ['A'] = 10, ['B'] = 12, ['C'] = 13, ['D'] = 14, ['E'] = 15, ['F'] = 16, ['G'] = 17, ['H'] = 18,
        ['I'] = 19, ['J'] = 20, ['K'] = 21, ['L'] = 23, ['M'] = 24, ['N'] = 25, ['O'] = 26, ['P'] = 27,
        ['Q'] = 28, ['R'] = 29, ['S'] = 30, ['T'] = 31, ['U'] = 32, ['V'] = 34, ['W'] = 35, ['X'] = 36,
        ['Y'] = 37, ['Z'] = 38
    };

    private static readonly Dictionary<char, char> OcrDigitFix = new()
    {
        ['O'] = '0', ['Q'] = '0', ['D'] = '0', ['I'] = '1', ['L'] = '1', ['Z'] = '2', ['S'] = '5', ['G'] = '6', ['B'] = '8'
    };

    private static readonly Dictionary<char, char> OcrLetterFix = new()
    {
        ['0'] = 'O', ['1'] = 'I', ['2'] = 'Z', ['5'] = 'S', ['6'] = 'G', ['8'] = 'B'
    };

    private (string Endpoint, string Key) GetAzureVisionConfig()
    {
        var endpoint = (configuration["AZURE_VISION_ENDPOINT"]
            ?? Environment.GetEnvironmentVariable("AZURE_VISION_ENDPOINT")
            ?? "").Trim().TrimEnd('/');
        var key = (configuration["AZURE_VISION_KEY"]
            ?? Environment.GetEnvironmentVariable("AZURE_VISION_KEY")
            ?? "").Trim();
        return (endpoint, key);
    }

    private async Task NotifyCarrierCustomsAsync(Guid carrierId, string title, string message, CancellationToken ct)
    {
        try
        {
            await Exec("""
                INSERT INTO notifications(id, receiver_user_id, receiver_carrier_id, channel, title, message, is_read, created_at)
                SELECT gen_random_uuid(), u.id, @p0, 'app', @p1, @p2, false, now()
                FROM users u
                JOIN carrier_users cu ON cu.user_id = u.id
                WHERE u.is_active = true AND cu.carrier_id = @p0
                """, ct, carrierId, title.Length > 200 ? title[..200] : title, message);
        }
        catch { /* Không làm gián đoạn giao dịch duyệt Hải quan nếu gửi thông báo phụ gặp lỗi */ }
    }

    private static JsonArray ExtractOrderDocuments(JsonObject order)
    {
        var docs = order["content"]?["delivery"]?["documents"] as JsonArray;
        return docs != null ? docs.DeepClone().AsArray() : new JsonArray();
    }

    private static List<string> ExtractExpectedContainers(JsonObject order)
    {
        var list = new List<string>();
        if (order["containers"] is JsonArray arr)
        {
            foreach (var item in arr)
            {
                var num = (item?["containerNumber"]?.GetValue<string>()
                    ?? item?["containerNo"]?.GetValue<string>() ?? "").Trim().ToUpperInvariant();
                if (!string.IsNullOrWhiteSpace(num) && !list.Contains(num))
                    list.Add(num);
            }
        }
        return list;
    }

    private static JsonObject? FindPrimaryCustomsDoc(JsonArray docs)
    {
        foreach (var node in docs)
        {
            if (node is not JsonObject obj) continue;
            var dt = (obj["documentType"]?.GetValue<string>() ?? "").Trim();
            if (dt.Equals("CustomsDeclaration", StringComparison.OrdinalIgnoreCase)
                || dt.Equals("CustomsBarcodeList", StringComparison.OrdinalIgnoreCase)
                || dt.Contains("customs", StringComparison.OrdinalIgnoreCase))
                return obj;
        }
        return null;
    }

    private async Task<JsonObject?> LoadCustomsVerificationRow(Guid orderId, CancellationToken ct)
    {
        var rows = await Rows("""
            SELECT cv.id, cv.draft_id AS "orderId", cv.flow,
                   cv.document_type AS "documentType",
                   cv.document_file_name AS "documentFileName",
                   cv.document_file_url AS "documentFileUrl",
                   cv.ocr_provider AS "ocrProvider",
                   cv.ocr_raw_text AS "ocrRawText",
                   cv.ocr_extracted_json AS "ocrExtracted",
                   cv.ocr_confidence AS "ocrConfidence",
                   cv.ai_checks_json AS "aiChecks",
                   cv.ai_verdict AS "aiVerdict",
                   cv.customs_status AS "status",
                   cv.declaration_number AS "declarationNumber",
                   cv.customs_channel AS "customsChannel",
                   cv.clearance_status AS "clearanceStatus",
                   cv.tax_code AS "taxCode",
                   cv.verified_by AS "verifiedBy",
                   COALESCE(NULLIF(to_jsonb(u)->>'full_name',''), NULLIF(to_jsonb(u)->>'username',''), '') AS "verifiedByName",
                   cv.verified_at AS "verifiedAt",
                   cv.dispatcher_note AS "dispatcherNote",
                   cv.reject_reason AS "rejectReason",
                   cv.scanned_at AS "scannedAt",
                   cv.created_at AS "createdAt",
                   cv.updated_at AS "updatedAt"
            FROM eport_customs_verifications cv
            LEFT JOIN users u ON u.id = cv.verified_by
            WHERE cv.draft_id = @p0
            LIMIT 1
            """, ct, orderId);
        return rows.FirstOrDefault();
    }

    public async Task<object> GetCustomsReview(Guid orderId, CancellationToken ct)
    {
        var company = await OrderAccess(ct);
        var order = await OrderRow(orderId, company, ct);
        var allDocs = ExtractOrderDocuments(order);
        var customsDocs = new JsonArray();
        foreach (var node in allDocs)
        {
            if (node is not JsonObject obj) continue;
            var dt = (obj["documentType"]?.GetValue<string>() ?? "").Trim();
            if (dt.Contains("customs", StringComparison.OrdinalIgnoreCase)
                || dt.Equals("CustomsDeclaration", StringComparison.OrdinalIgnoreCase)
                || dt.Equals("CustomsBarcodeList", StringComparison.OrdinalIgnoreCase))
            {
                customsDocs.Add(obj.DeepClone());
            }
        }

        var verification = await LoadCustomsVerificationRow(orderId, ct);
        var verUrl = verification?["documentFileUrl"]?.GetValue<string>() ?? "";
        var verName = verification?["documentFileName"]?.GetValue<string>() ?? "";
        if (!string.IsNullOrWhiteSpace(verUrl))
        {
            var latestCustomsDoc = new JsonObject
            {
                ["documentType"] = "CustomsDeclaration",
                ["title"] = S(order, "flow") == "EXPORT"
                    ? "Tờ Khai Hải Quan Xuất Khẩu (Bản mới nhất)"
                    : "Tờ Khai Hải Quan Nhập Khẩu (Bản mới nhất)",
                ["fileName"] = string.IsNullOrWhiteSpace(verName) ? "to-khai-hai-quan.pdf" : verName,
                ["fileUrl"] = verUrl,
                ["contentType"] = verName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) || verUrl.StartsWith("data:application/pdf", StringComparison.OrdinalIgnoreCase)
                    ? "application/pdf"
                    : "image/jpeg",
                ["uploadedAt"] = verification?["updatedAt"]?.DeepClone()
            };
            var mergedCustoms = new JsonArray { latestCustomsDoc };
            foreach (var existing in customsDocs)
            {
                var exUrl = existing?["fileUrl"]?.GetValue<string>() ?? "";
                if (!string.Equals(exUrl, verUrl, StringComparison.Ordinal))
                    mergedCustoms.Add(existing?.DeepClone());
            }
            customsDocs = mergedCustoms;
        }

        return new
        {
            orderId,
            orderNumber = S(order, "number"),
            flow = S(order, "flow"),
            orderStatus = S(order, "status"),
            companyName = S(order, "companyName"),
            sourceLabel = S(order, "sourceLabel"),
            expectedContainers = ExtractExpectedContainers(order),
            customsDocuments = customsDocs,
            allDocuments = allDocs,
            verification,
            canApprove = !company.HasValue
        };
    }

    private async Task<(byte[] Bytes, bool IsPdf, string FileName, string FileUrl)> ResolveCustomsDocumentBytes(
        JsonObject order, ServiceCustomsScanInput? input, CancellationToken ct)
    {
        var allDocs = ExtractOrderDocuments(order);
        var primaryDoc = FindPrimaryCustomsDoc(allDocs);

        var fileName = (input?.DocumentFileName ?? primaryDoc?["fileName"]?.GetValue<string>() ?? "customs-document.jpg").Trim();
        var fileUrl = (input?.DocumentFileUrl ?? primaryDoc?["fileUrl"]?.GetValue<string>() ?? "").Trim();

        // 1. Ưu tiên FileBase64 gửi trực tiếp nếu có
        if (!string.IsNullOrWhiteSpace(input?.FileBase64))
        {
            var (buf, isPdf) = DecodeBase64Payload(input.FileBase64);
            return (buf, isPdf || fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase), fileName, fileUrl);
        }

        Require(!string.IsNullOrWhiteSpace(fileUrl),
            "Đơn dịch vụ chưa có tệp Tờ khai Hải quan để phân tích OCR. Vui lòng yêu cầu doanh nghiệp tải lên giấy tờ Hải quan.",
            422, "CUSTOMS_DOCUMENT_MISSING");

        // 2. Data URL (base64 lưu trực tiếp trong JSON)
        if (fileUrl.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
        {
            var (buf, isPdf) = DecodeBase64Payload(fileUrl);
            return (buf, isPdf || fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase), fileName, fileUrl);
        }

        // 3. Đường dẫn local /uploads/...
        if (fileUrl.StartsWith("/", StringComparison.Ordinal))
        {
            var relPath = fileUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            var candidates = new[]
            {
                Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", relPath),
                Path.Combine(AppContext.BaseDirectory, "wwwroot", relPath)
            };
            foreach (var candidate in candidates)
            {
                if (File.Exists(candidate))
                {
                    var bytes = await File.ReadAllBytesAsync(candidate, ct);
                    var isPdf = IsPdfBuffer(bytes) || candidate.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
                    return (bytes, isPdf, fileName, fileUrl);
                }
            }
            // Fallback tải qua chính C# API local
            fileUrl = "http://localhost:5000" + fileUrl;
        }

        // 4. URL HTTP/HTTPS (AWS S3 hoặc static host)
        if (Uri.TryCreate(fileUrl, UriKind.Absolute, out var uri) && (uri.Scheme == "http" || uri.Scheme == "https"))
        {
            using var res = await CustomsOcrHttp.GetAsync(uri, ct);
            Require(res.IsSuccessStatusCode,
                $"Không thể tải tệp giấy tờ Hải quan từ máy chủ lưu trữ (HTTP {(int)res.StatusCode}).",
                502, "CUSTOMS_FILE_DOWNLOAD_FAILED");
            var bytes = await res.Content.ReadAsByteArrayAsync(ct);
            Require(bytes.Length >= 64, "Tệp giấy tờ Hải quan quá nhỏ hoặc bị hỏng.", 422, "CUSTOMS_FILE_INVALID");
            Require(bytes.Length <= 10 * 1024 * 1024, "Tệp giấy tờ Hải quan vượt quá 10MB.", 413, "CUSTOMS_FILE_TOO_LARGE");
            var contentType = res.Content.Headers.ContentType?.MediaType ?? "";
            var isPdf = IsPdfBuffer(bytes)
                || contentType.Contains("pdf", StringComparison.OrdinalIgnoreCase)
                || fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)
                || uri.AbsolutePath.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
            return (bytes, isPdf, fileName, fileUrl);
        }

        throw new CatalogException("Đường dẫn tệp giấy tờ Hải quan không hợp lệ.", 422, "CUSTOMS_FILE_URL_INVALID");
    }

    private static (byte[] Bytes, bool IsPdf) DecodeBase64Payload(string raw)
    {
        var trimmed = raw.Trim();
        var isPdfHeader = trimmed.StartsWith("data:application/pdf", StringComparison.OrdinalIgnoreCase);
        var base64Part = trimmed.Contains(',') ? trimmed[(trimmed.LastIndexOf(',') + 1)..] : trimmed;
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64Part); }
        catch { throw new CatalogException("Dữ liệu tệp Base64 không hợp lệ.", 400, "INVALID_BASE64"); }
        Require(bytes.Length >= 64, "Tệp giấy tờ quá nhỏ hoặc không hợp lệ.", 400, "INVALID_FILE");
        Require(bytes.Length <= 10 * 1024 * 1024, "Tệp vượt quá giới hạn 10MB.", 413, "FILE_TOO_LARGE");
        return (bytes, isPdfHeader || IsPdfBuffer(bytes));
    }

    private static bool IsPdfBuffer(byte[] bytes)
        => bytes.Length >= 5 && bytes[0] == (byte)'%' && bytes[1] == (byte)'P' && bytes[2] == (byte)'D' && bytes[3] == (byte)'F' && bytes[4] == (byte)'-';

    private async Task<(string RawText, List<string> Lines, decimal Confidence, int WordCount, string ImageCaption, List<string> ImageTags)> RunAzureOcrAsync(byte[] bytes, bool isPdf, CancellationToken ct)
    {
        var (endpoint, key) = GetAzureVisionConfig();
        Require(!string.IsNullOrWhiteSpace(endpoint) && !string.IsNullOrWhiteSpace(key),
            "Chưa cấu hình Azure AI Vision OCR (AZURE_VISION_ENDPOINT / AZURE_VISION_KEY).",
            503, "AZURE_VISION_NOT_CONFIGURED");

        if (isPdf)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{endpoint}/vision/v3.2/read/analyze?pages=1-5");
            req.Headers.Add("Ocp-Apim-Subscription-Key", key);
            req.Content = new ByteArrayContent(bytes);
            req.Content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");

            using var submitRes = await CustomsOcrHttp.SendAsync(req, ct);
            Require(submitRes.IsSuccessStatusCode,
                $"Azure AI Vision không thể đọc tệp PDF (HTTP {(int)submitRes.StatusCode}).",
                502, "AZURE_OCR_PDF_FAILED");

            var opLocation = submitRes.Headers.TryGetValues("Operation-Location", out var vals)
                ? vals.FirstOrDefault()
                : null;
            Require(!string.IsNullOrWhiteSpace(opLocation), "Azure AI Vision không trả về Operation-Location cho tệp PDF.", 502, "AZURE_OCR_NO_OP");

            JsonNode? pollJson = null;
            for (var i = 0; i < 18; i++)
            {
                await Task.Delay(i == 0 ? 500 : 750, ct);
                using var pollReq = new HttpRequestMessage(HttpMethod.Get, opLocation);
                pollReq.Headers.Add("Ocp-Apim-Subscription-Key", key);
                using var pollRes = await CustomsOcrHttp.SendAsync(pollReq, ct);
                var body = await pollRes.Content.ReadAsStringAsync(ct);
                pollJson = JsonNode.Parse(body);
                var status = pollJson?["status"]?.GetValue<string>() ?? "";
                if (status.Equals("succeeded", StringComparison.OrdinalIgnoreCase)) break;
                if (status.Equals("failed", StringComparison.OrdinalIgnoreCase))
                    throw new CatalogException("Azure AI Vision không thể nhận diện nội dung tệp PDF. Vui lòng tải bản rõ nét hơn.", 502, "AZURE_OCR_PDF_FAILED");
            }

            var lines = new List<string>();
            var confs = new List<double>();
            if (pollJson?["analyzeResult"]?["readResults"] is JsonArray pages)
            {
                foreach (var page in pages)
                {
                    if (page?["lines"] is not JsonArray pageLines) continue;
                    foreach (var line in pageLines)
                    {
                        var text = (line?["text"]?.GetValue<string>() ?? "").Trim();
                        if (!string.IsNullOrWhiteSpace(text)) lines.Add(text);
                        if (line?["words"] is JsonArray words)
                        {
                            foreach (var w in words)
                            {
                                var c = w?["confidence"]?.GetValue<double>();
                                if (c.HasValue) confs.Add(c.Value);
                            }
                        }
                    }
                }
            }
            var avg = confs.Count > 0 ? Math.Round((decimal)confs.Average(), 4) : 0m;
            return (string.Join('\n', lines), lines, avg, confs.Count, "", new List<string>());
        }
        else
        {
            async Task<(bool Ok, int Status, string Body)> CallAnalyze(string features)
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, $"{endpoint}/computervision/imageanalysis:analyze?api-version=2024-02-01&features={features}&language=en");
                req.Headers.Add("Ocp-Apim-Subscription-Key", key);
                req.Content = new ByteArrayContent(bytes);
                req.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                using var res = await CustomsOcrHttp.SendAsync(req, ct);
                return (res.IsSuccessStatusCode, (int)res.StatusCode, await res.Content.ReadAsStringAsync(ct));
            }

            var resp = await CallAnalyze("read,caption,tags");
            if (!resp.Ok && resp.Status == 400)
                resp = await CallAnalyze("read");

            Require(resp.Ok,
                $"Azure AI Vision không thể phân tích ảnh chứng từ (HTTP {resp.Status}).",
                502, "AZURE_OCR_IMAGE_FAILED");

            var json = JsonNode.Parse(resp.Body);
            var lines = new List<string>();
            var confs = new List<double>();
            if (json?["readResult"]?["blocks"] is JsonArray blocks)
            {
                foreach (var block in blocks)
                {
                    if (block?["lines"] is not JsonArray blockLines) continue;
                    foreach (var line in blockLines)
                    {
                        var text = (line?["text"]?.GetValue<string>() ?? "").Trim();
                        if (!string.IsNullOrWhiteSpace(text)) lines.Add(text);
                        if (line?["words"] is JsonArray words)
                        {
                            foreach (var w in words)
                            {
                                var c = w?["confidence"]?.GetValue<double>();
                                if (c.HasValue) confs.Add(c.Value);
                            }
                        }
                    }
                }
            }
            var caption = (json?["captionResult"]?["text"]?.GetValue<string>() ?? "").Trim();
            var tags = new List<string>();
            if (json?["tagsResult"]?["values"] is JsonArray tagArr)
            {
                foreach (var t in tagArr)
                {
                    var name = (t?["name"]?.GetValue<string>() ?? "").Trim();
                    var conf = t?["confidence"]?.GetValue<double>() ?? 0;
                    if (!string.IsNullOrWhiteSpace(name) && conf >= 0.55) tags.Add(name);
                }
            }
            var avg = confs.Count > 0 ? Math.Round((decimal)confs.Average(), 4) : 0m;
            return (string.Join('\n', lines), lines, avg, confs.Count, caption, tags);
        }
    }

    private static string RemoveDiacriticsUpper(string input)
    {
        var normalized = (input ?? "").Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var ch in normalized)
        {
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(ch) != System.Globalization.UnicodeCategory.NonSpacingMark)
                sb.Append(ch);
        }
        return sb.ToString().Replace('Đ', 'D').Replace('đ', 'd').ToUpperInvariant();
    }

    private static (string Code, bool Valid, bool AutoCorrected) ValidateIso6346Container(string raw)
    {
        var clean = Regex.Replace((raw ?? "").ToUpperInvariant(), "[^A-Z0-9]", "");
        if (clean.Length != 11) return (clean, false, false);

        var sb = new StringBuilder(11);
        var changed = false;
        for (var i = 0; i < 4; i++)
        {
            var ch = clean[i];
            if (ch is >= 'A' and <= 'Z') sb.Append(ch);
            else if (OcrLetterFix.TryGetValue(ch, out var fixedCh)) { sb.Append(fixedCh); changed = true; }
            else return (clean, false, false);
        }
        for (var i = 4; i < 11; i++)
        {
            var ch = clean[i];
            if (ch is >= '0' and <= '9') sb.Append(ch);
            else if (OcrDigitFix.TryGetValue(ch, out var fixedCh)) { sb.Append(fixedCh); changed = true; }
            else return (clean, false, false);
        }

        var code = sb.ToString();
        var sum = 0;
        for (var i = 0; i < 10; i++)
        {
            var ch = code[i];
            var val = ch is >= '0' and <= '9' ? ch - '0' : Iso6346CharValues[ch];
            sum += val * (1 << i);
        }
        var expected = sum % 11 == 10 ? 0 : sum % 11;
        var actual = code[10] - '0';
        return (code, expected == actual, changed && expected == actual);
    }

    private static List<JsonObject> ExtractIsoContainers(string rawText)
    {
        var result = new List<JsonObject>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var matches = Regex.Matches(rawText.ToUpperInvariant(), @"\b([A-Z0-9]{4}[\s\-]?[0-9A-Z]{6}[\s\-]?[0-9A-Z])\b");
        foreach (Match m in matches)
        {
            var (code, valid, autoCorrected) = ValidateIso6346Container(m.Groups[1].Value);
            if (code.Length != 11) continue;
            // Chỉ giữ các mã hợp lệ ISO 6346 hoặc đúng pattern 4 chữ + 7 số
            if (!valid && !Regex.IsMatch(code, @"^[A-Z]{4}\d{7}$")) continue;
            if (!seen.Add(code)) continue;
            result.Add(new JsonObject
            {
                ["code"] = code,
                ["valid"] = valid,
                ["autoCorrected"] = autoCorrected
            });
        }
        return result;
    }

    private static (JsonObject Extracted, JsonArray Checks, string Verdict, string? DeclarationNo, string? Channel, string? ClearanceStatus, string? TaxCode)
        AnalyzeCustomsOcr(string rawText, decimal confidence, int wordCount, string imageCaption, List<string> imageTags, string expectedFlow, List<string> expectedContainers, string expectedSource)
    {
        var ascii = RemoveDiacriticsUpper(rawText ?? "");

        // 1. Số tờ khai Hải quan (VNACCS 12 số: 10xxxxxxxxxx Nhập / 30xxxxxxxxxx Xuất)
        var declMatch = Regex.Match(ascii, @"(?:SO\s*TO\s*KHAI|TO\s*KHAI|DECLARATION\s*(?:NO|NUMBER|#)?|CUSTOMS\s*(?:NO|#)?|SO\s*TK)\s*[:.#\-]?\s*(\d{10,14})");
        if (!declMatch.Success)
            declMatch = Regex.Match(ascii, @"\b([13]0\d{10})\b");
        var declarationNo = declMatch.Success ? declMatch.Groups[1].Value.Trim() : null;

        // 2. Phân loại chiều tờ khai theo đầu số VNACCS
        var detectedFlow = declarationNo != null
            ? declarationNo.StartsWith("10") ? "IMPORT"
              : declarationNo.StartsWith("30") ? "EXPORT"
              : null
            : (ascii.Contains("TO KHAI HANG HOA NHAP KHAU") ? "IMPORT"
              : ascii.Contains("TO KHAI HANG HOA XUAT KHAU") ? "EXPORT" : null);

        // 3. Phân luồng (Xanh / Vàng / Đỏ) — hỗ trợ cả "Luồng Xanh" và "8. Luồng: Vàng" trên phiếu KVGS thật
        string? channel = null;
        if (Regex.IsMatch(ascii, @"LUONG\s*[:\-]?\s*XANH|GREEN\s*CHANNEL|PHAN\s*LUONG\s*[:\-]?\s*1\b|MA\s*PHAN\s*LOAI\s*KIEM\s*TRA\s*[:\-]?\s*1\b")) channel = "GREEN";
        else if (Regex.IsMatch(ascii, @"LUONG\s*[:\-]?\s*VANG|YELLOW\s*CHANNEL|PHAN\s*LUONG\s*[:\-]?\s*2\b|MA\s*PHAN\s*LOAI\s*KIEM\s*TRA\s*[:\-]?\s*2\b")) channel = "YELLOW";
        else if (Regex.IsMatch(ascii, @"LUONG\s*[:\-]?\s*DO\b|RED\s*CHANNEL|PHAN\s*LUONG\s*[:\-]?\s*3\b|MA\s*PHAN\s*LOAI\s*KIEM\s*TRA\s*[:\-]?\s*3\b")) channel = "RED";

        // 4. Trạng thái thông quan — hỗ trợ cả "Đã thông quan" và "5. Trạng thái tờ khai: Thông quan"
        string clearanceStatus = "UNKNOWN";
        if (Regex.IsMatch(ascii, @"CHO\s*KIEM\s*HOA|KIEM\s*TRA\s*THUC\s*TE|PENDING\s*INSPECTION"))
            clearanceStatus = "PENDING_INSPECTION";
        else if (Regex.IsMatch(ascii, @"DA\s*THONG\s*QUAN|TRANG\s*THAI\s*TO\s*KHAI\s*[:\-]?\s*THONG\s*QUAN|THONG\s*QUAN\s*THANH\s*CONG|CUSTOMS\s*CLEARED|CLEARANCE\s*COMPLETED"))
            clearanceStatus = "CLEARED";
        else if (Regex.IsMatch(ascii, @"DU\s*DIEU\s*KIEN\s*QUA\s*KHU\s*VUC\s*GIAM\s*SAT|QUA\s*KVGS|ELIGIBLE\s*FOR\s*SUPERVISION"))
            clearanceStatus = "ELIGIBLE_SUPERVISION";
        else if (Regex.IsMatch(ascii, @"GIAI\s*PHONG\s*HANG|RELEASED"))
            clearanceStatus = "RELEASED";

        // 5. Mã số thuế (MST)
        var taxMatch = Regex.Match(ascii, @"(?:MA\s*SO\s*THUE|MST|TAX\s*(?:CODE|ID))\s*[:.#\-]?\s*(\d{10}(?:\-\d{3})?)");
        var taxCode = taxMatch.Success ? taxMatch.Groups[1].Value.Trim() : null;

        // 6. Chi cục Hải quan
        var officeMatch = Regex.Match(rawText ?? "", @"(Chi\s+cục\s+Hải\s+quan[^\r\n]{2,60})", RegexOptions.IgnoreCase);
        var customsOffice = officeMatch.Success ? officeMatch.Groups[1].Value.Trim() : null;

        // 7. Vận đơn (B/L) & Booking
        var blMatch = Regex.Match(ascii, @"(?:B\/L\s*(?:NO|NUMBER|#)?|BILL\s*OF\s*LADING|SO\s*VAN\s*DON)\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\-\/]{4,24})");
        var blNumber = blMatch.Success ? blMatch.Groups[1].Value.Trim() : null;
        var bkMatch = Regex.Match(ascii, @"(?:BOOKING\s*(?:NO|NUMBER|REF|#)?|BK\s*NO)\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\-\/]{4,24})");
        var bookingNumber = bkMatch.Success ? bkMatch.Groups[1].Value.Trim() : null;

        // 8. Container ISO 6346
        var detectedContainers = ExtractIsoContainers(rawText ?? "");
        var detectedCodes = detectedContainers
            .Select(c => c["code"]?.GetValue<string>() ?? "")
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .ToList();

        var isCustomsDoc = declarationNo != null
            || ascii.Contains("HAI QUAN")
            || ascii.Contains("TO KHAI")
            || ascii.Contains("CUSTOMS")
            || ascii.Contains("VNACCS")
            || ascii.Contains("KHU VUC GIAM SAT");

        var nonDocTags = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "truck", "vehicle", "car", "transport", "outdoor", "sky", "road", "wheel",
            "person", "portrait", "selfie", "animal", "food", "landscape", "tree", "ship", "building"
        };
        var docTags = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "text", "document", "receipt", "screenshot", "paper", "handwriting", "font"
        };
        var hasNonDocTag = imageTags.Any(t => nonDocTags.Contains(t));
        var hasDocTag = imageTags.Any(t => docTags.Contains(t));
        var isNonDocumentPhoto = !isCustomsDoc && (wordCount < 12 || (hasNonDocTag && !hasDocTag));

        var previewRaw = Regex.Replace((rawText ?? "").Trim(), @"\s+", " ");
        if (previewRaw.Length > 100) previewRaw = previewRaw[..100] + "…";

        // Sinh danh sách đối chiếu tự động & danh sách lỗi chi tiết cho Dispatcher
        var checks = new JsonArray();
        var issues = new JsonArray();
        void AddCheck(string key, string label, string status, string ocrValue, string expectedValue, string note)
        {
            checks.Add(new JsonObject
            {
                ["key"] = key,
                ["label"] = label,
                ["status"] = status, // PASS | WARN | FAIL
                ["ocrValue"] = ocrValue,
                ["expectedValue"] = expectedValue,
                ["note"] = note
            });
            if (status is "FAIL" or "WARN")
            {
                issues.Add(new JsonObject
                {
                    ["severity"] = status,
                    ["title"] = label,
                    ["detail"] = note
                });
            }
        }

        // Check 1: Nhận diện đúng loại chứng từ Hải quan & Chất lượng OCR
        var confPct = Math.Round(confidence * 100m, 1);
        if (isNonDocumentPhoto)
        {
            var visualDesc = !string.IsNullOrWhiteSpace(imageCaption)
                ? $"AI nhận diện nội dung ảnh là \"{imageCaption}\""
                : "Ảnh tải lên không phải văn bản chứng từ";
            var textSnippet = string.IsNullOrWhiteSpace(previewRaw)
                ? "Không có văn bản tờ khai"
                : $"Chỉ đọc được {wordCount} từ: \"{previewRaw}\"";
            AddCheck("docType", "Loại tệp & Nội dung ảnh", "FAIL",
                !string.IsNullOrWhiteSpace(imageCaption) ? $"Ảnh chụp ({imageCaption})" : $"Không phải chứng từ ({wordCount} từ)",
                "Văn bản Tờ khai HQ / Phiếu mã vạch KVGS",
                $"{visualDesc} — KHÔNG PHẢI giấy tờ Hải quan hợp lệ. {textSnippet}.");
        }
        else if (!isCustomsDoc)
        {
            AddCheck("docType", "Nhận diện chứng từ Hải quan", "FAIL",
                string.IsNullOrWhiteSpace(previewRaw) ? "Không đọc được chữ" : $"\"{previewRaw}\"",
                "Tờ khai HQ / Phiếu mã vạch KVGS",
                "Không tìm thấy từ khóa Tờ khai Hải quan / VNACCS / Khu vực giám sát trên tệp tải lên.");
        }
        else if (confidence >= 0.70m)
        {
            AddCheck("docType", "Chất lượng ảnh & Nhận diện HQ", "PASS", $"Độ rõ OCR {confPct}% ({wordCount} từ)", "≥ 70%", "Nhận diện rõ nét văn bản chứng từ Hải quan.");
        }
        else
        {
            AddCheck("docType", "Chất lượng ảnh & Nhận diện HQ", "WARN", $"Độ rõ OCR {confPct}% ({wordCount} từ)", "≥ 70%", "Tệp hơi mờ hoặc thiếu sáng, Dispatcher nên đối chiếu trực tiếp ảnh gốc bên trái.");
        }

        // Check 2: Số tờ khai & đúng chiều Xuất/Nhập
        var expectedDeclHint = expectedFlow == "IMPORT" ? "12 số đầu 10xxxxxxxxxx (Hàng Nhập)" : "12 số đầu 30xxxxxxxxxx (Hàng Xuất)";
        if (string.IsNullOrWhiteSpace(declarationNo))
        {
            AddCheck("declarationNo", "Số tờ khai Hải quan (12 số)", isCustomsDoc ? "WARN" : "FAIL",
                "Không tìm thấy số tờ khai", expectedDeclHint,
                isCustomsDoc
                    ? "Không trích xuất được chuỗi số tờ khai 12 chữ số trên trang này; Dispatcher kiểm tra trực tiếp bản gốc."
                    : $"Thiếu hoàn toàn số tờ khai Hải quan 12 chữ số (yêu cầu {expectedDeclHint}).");
        }
        else if (!string.IsNullOrWhiteSpace(detectedFlow) && !detectedFlow.Equals(expectedFlow, StringComparison.OrdinalIgnoreCase))
        {
            AddCheck("declarationNo", "Số tờ khai & Chiều hàng", "FAIL", $"{declarationNo} ({detectedFlow})", expectedFlow,
                $"Sai chiều tờ khai: số {declarationNo} là tờ khai chiều {detectedFlow}, không khớp với đơn chiều {expectedFlow}!");
        }
        else
        {
            AddCheck("declarationNo", "Số tờ khai & Chiều hàng", "PASS", declarationNo, expectedDeclHint, "Số tờ khai đúng chuẩn VNACCS và khớp chiều hàng.");
        }

        // Check 3: Phân luồng & Trạng thái thông quan
        var clearanceLabel = clearanceStatus switch
        {
            "CLEARED" => "Đã thông quan",
            "ELIGIBLE_SUPERVISION" => "Đủ ĐK qua KVGS",
            "RELEASED" => "Giải phóng hàng",
            "PENDING_INSPECTION" => "Chờ kiểm hóa",
            _ => "Không tìm thấy"
        };
        var channelLabel = channel switch
        {
            "GREEN" => "Luồng Xanh",
            "YELLOW" => "Luồng Vàng",
            "RED" => "Luồng Đỏ",
            _ => "Chưa rõ luồng"
        };
        if (clearanceStatus is "CLEARED" or "ELIGIBLE_SUPERVISION" or "RELEASED")
            AddCheck("clearance", "Trạng thái thông quan & Phân luồng", "PASS", $"{clearanceLabel} · {channelLabel}", "Đã thông quan / Qua KVGS", "Chứng từ thể hiện trạng thái đủ điều kiện thông quan.");
        else if (clearanceStatus == "PENDING_INSPECTION")
            AddCheck("clearance", "Trạng thái thông quan & Phân luồng", "FAIL", $"{clearanceLabel} · {channelLabel}", "Đã thông quan", "Hàng đang ở trạng thái Chờ kiểm hóa, chưa đủ điều kiện thông quan.");
        else
            AddCheck("clearance", "Trạng thái thông quan & Phân luồng", isCustomsDoc ? "WARN" : "FAIL", $"{clearanceLabel} · {channelLabel}", "Đã thông quan / Qua KVGS",
                isCustomsDoc
                    ? "OCR chưa đọc rõ dòng xác nhận thông quan/luồng; Dispatcher kiểm tra trực tiếp trên tờ khai."
                    : "Không có thông tin phân luồng (Xanh/Vàng/Đỏ) và trạng thái thông quan trên tệp tải lên.");

        // Check 4: Đối chiếu Container
        if (expectedContainers.Count > 0)
        {
            var matched = expectedContainers.Where(ec => detectedCodes.Contains(ec, StringComparer.OrdinalIgnoreCase)).ToList();
            if (matched.Count == expectedContainers.Count)
                AddCheck("containers", "Đối chiếu mã Container (ISO 6346)", "PASS", string.Join(", ", matched), string.Join(", ", expectedContainers), $"Khớp {matched.Count}/{expectedContainers.Count} container.");
            else if (matched.Count > 0)
                AddCheck("containers", "Đối chiếu mã Container (ISO 6346)", "WARN", string.Join(", ", detectedCodes), string.Join(", ", expectedContainers), $"Mới khớp {matched.Count}/{expectedContainers.Count} container. Kiểm tra trang phụ lục/phiếu mã vạch nếu có nhiều cont.");
            else if (detectedCodes.Count > 0)
                AddCheck("containers", "Đối chiếu mã Container (ISO 6346)", "FAIL", string.Join(", ", detectedCodes), string.Join(", ", expectedContainers),
                    $"Sai mã container: trên chứng từ ghi {string.Join(", ", detectedCodes)}, KHÔNG KHỚP với đơn ePort ({string.Join(", ", expectedContainers)})!");
            else
                AddCheck("containers", "Đối chiếu mã Container (ISO 6346)", isCustomsDoc ? "WARN" : "FAIL", "Không tìm thấy mã container", string.Join(", ", expectedContainers),
                    isCustomsDoc
                        ? "Chưa thấy mã container trên trang này (có thể nằm ở trang phụ lục/phiếu mã vạch)."
                        : $"Không tìm thấy mã container {string.Join(", ", expectedContainers)} trên hình ảnh tải lên.");
        }

        // Check 5: B/L hoặc Booking
        var expectedSourceText = string.IsNullOrWhiteSpace(expectedSource) ? "—" : expectedSource;
        var expectedNorm = Regex.Replace(expectedSourceText.ToUpperInvariant(), "[^A-Z0-9]", "");
        var ocrRef = expectedFlow == "IMPORT" ? (blNumber ?? bookingNumber) : (bookingNumber ?? blNumber);
        var ocrRefNorm = Regex.Replace((ocrRef ?? "").ToUpperInvariant(), "[^A-Z0-9]", "");
        var refLabel = expectedFlow == "IMPORT" ? "Đối chiếu số Vận đơn (B/L)" : "Đối chiếu số Booking / B/L";
        if (!string.IsNullOrWhiteSpace(expectedNorm) && !string.IsNullOrWhiteSpace(ocrRefNorm))
        {
            var refMatch = ocrRefNorm.Contains(expectedNorm, StringComparison.OrdinalIgnoreCase)
                || expectedNorm.Contains(ocrRefNorm, StringComparison.OrdinalIgnoreCase)
                || ascii.Replace("-", "").Replace(" ", "").Contains(expectedNorm, StringComparison.OrdinalIgnoreCase);
            AddCheck("sourceRef", refLabel,
                refMatch ? "PASS" : "FAIL", ocrRef ?? "—", expectedSourceText,
                refMatch ? "Khớp chứng từ nguồn của đơn ePort." : $"Sai số chứng từ: OCR đọc được {ocrRef}, không khớp với {expectedSourceText}.");
        }
        else if (!string.IsNullOrWhiteSpace(expectedNorm) && ascii.Replace("-", "").Replace(" ", "").Contains(expectedNorm, StringComparison.OrdinalIgnoreCase))
        {
            AddCheck("sourceRef", refLabel, "PASS", expectedSourceText, expectedSourceText, "Tìm thấy mã chứng từ khớp trong nội dung tờ khai.");
        }
        else
        {
            AddCheck("sourceRef", refLabel, isCustomsDoc ? "WARN" : "FAIL", ocrRef ?? "Không tìm thấy", expectedSourceText,
                isCustomsDoc
                    ? $"Chưa thấy rõ mã {expectedSourceText} trên bản chụp; Dispatcher kiểm tra đối chiếu trực tiếp."
                    : $"Không tìm thấy mã chứng từ nguồn ({expectedSourceText}) trên tệp tải lên.");
        }

        var totalChecks = checks.Count;
        var passCount = checks.Count(c => c?["status"]?.GetValue<string>() == "PASS");
        var failCount = checks.Count(c => c?["status"]?.GetValue<string>() == "FAIL");
        var warnCount = checks.Count(c => c?["status"]?.GetValue<string>() == "WARN");
        var verdict = failCount > 0 ? "AI_FAILED" : warnCount > 0 ? "AI_WARNING" : "AI_PASSED";
        var matchScore = totalChecks > 0 ? (int)Math.Round(passCount * 100.0 / totalChecks) : 0;

        var summaryText = verdict switch
        {
            "AI_PASSED" => $"Hồ sơ Hải quan HỢP LỆ ({passCount}/{totalChecks} tiêu chí khớp với đơn ePort). Dispatcher có thể xác nhận hợp lệ.",
            "AI_WARNING" => $"Phát hiện {warnCount} điểm cần kiểm tra thủ công ({passCount}/{totalChecks} tiêu chí khớp tự động). Vui lòng đối chiếu trực tiếp ảnh gốc bên trái.",
            _ => isNonDocumentPhoto
                ? $"KHÔNG HỢP LỆ: Tệp tải lên là ảnh chụp thông thường ({(string.IsNullOrWhiteSpace(imageCaption) ? "không phải văn bản" : imageCaption)}), KHÔNG PHẢI Tờ khai Hải quan ({passCount}/{totalChecks} tiêu chí đạt)."
                : $"KHÔNG HỢP LỆ: Phát hiện {failCount} sai lệch nghiêm trọng ({passCount}/{totalChecks} tiêu chí đạt). Xem chi tiết các điểm sai bên dưới."
        };

        var extracted = new JsonObject
        {
            ["isCustomsDocument"] = isCustomsDoc,
            ["isNonDocumentPhoto"] = isNonDocumentPhoto,
            ["imageCaption"] = imageCaption,
            ["imageTags"] = new JsonArray(imageTags.Select(t => (JsonNode?)JsonValue.Create(t)).ToArray()),
            ["wordCount"] = wordCount,
            ["detectedTextPreview"] = previewRaw,
            ["passCount"] = passCount,
            ["failCount"] = failCount,
            ["warnCount"] = warnCount,
            ["totalChecks"] = totalChecks,
            ["matchScore"] = matchScore,
            ["summaryText"] = summaryText,
            ["issues"] = issues,
            ["declarationNumber"] = declarationNo,
            ["detectedFlow"] = detectedFlow,
            ["customsChannel"] = channel,
            ["clearanceStatus"] = clearanceStatus,
            ["taxCode"] = taxCode,
            ["customsOffice"] = customsOffice,
            ["blNumber"] = blNumber,
            ["bookingNumber"] = bookingNumber,
            ["containerNumbers"] = new JsonArray(detectedContainers.Select(x => (JsonNode?)x).ToArray())
        };

        return (extracted, checks, verdict, declarationNo, channel, clearanceStatus, taxCode);
    }

    public async Task<object> ScanCustomsWithOcr(Guid orderId, ServiceCustomsScanInput? input, CancellationToken ct)
    {
        var company = await OrderAccess(ct);
        var order = await OrderRow(orderId, company, ct);
        var flow = S(order, "flow");
        var expectedContainers = ExtractExpectedContainers(order);
        var sourceLabel = S(order, "sourceLabel");

        var (bytes, isPdf, fileName, fileUrl) = await ResolveCustomsDocumentBytes(order, input, ct);
        var (rawText, _, confidence, wordCount, imageCaption, imageTags) = await RunAzureOcrAsync(bytes, isPdf, ct);
        var (extracted, checks, verdict, declarationNo, channel, clearanceStatus, taxCode) =
            AnalyzeCustomsOcr(rawText, confidence, wordCount, imageCaption, imageTags, flow, expectedContainers, sourceLabel);

        var docType = string.IsNullOrWhiteSpace(input?.DocumentType) ? "CustomsDeclaration" : input!.DocumentType!.Trim();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockOrder(orderId, ct);

        await Exec("""
            INSERT INTO eport_customs_verifications(
                id, draft_id, flow, document_type, document_file_name, document_file_url,
                ocr_provider, ocr_raw_text, ocr_extracted_json, ocr_confidence,
                ai_checks_json, ai_verdict, customs_status,
                declaration_number, customs_channel, clearance_status, tax_code,
                scanned_at, created_at, updated_at
            )
            VALUES(
                @p0, @p1, @p2, @p3, @p4, @p5,
                'AZURE_AI_VISION', @p6, CAST(@p7 AS jsonb), @p8,
                CAST(@p9 AS jsonb), @p10, 'PENDING_REVIEW',
                @p11, @p12, @p13, @p14,
                NOW(), NOW(), NOW()
            )
            ON CONFLICT (draft_id) DO UPDATE SET
                document_type = EXCLUDED.document_type,
                document_file_name = EXCLUDED.document_file_name,
                document_file_url = EXCLUDED.document_file_url,
                ocr_raw_text = EXCLUDED.ocr_raw_text,
                ocr_extracted_json = EXCLUDED.ocr_extracted_json,
                ocr_confidence = EXCLUDED.ocr_confidence,
                ai_checks_json = EXCLUDED.ai_checks_json,
                ai_verdict = EXCLUDED.ai_verdict,
                customs_status = CASE WHEN eport_customs_verifications.customs_status = 'CUSTOMS_APPROVED' THEN 'CUSTOMS_APPROVED' ELSE 'PENDING_REVIEW' END,
                declaration_number = COALESCE(EXCLUDED.declaration_number, eport_customs_verifications.declaration_number),
                customs_channel = COALESCE(EXCLUDED.customs_channel, eport_customs_verifications.customs_channel),
                clearance_status = EXCLUDED.clearance_status,
                tax_code = COALESCE(EXCLUDED.tax_code, eport_customs_verifications.tax_code),
                scanned_at = NOW(),
                updated_at = NOW()
            """, ct,
            Guid.NewGuid(), orderId, flow, docType, fileName, fileUrl,
            rawText, extracted.ToJsonString(), confidence,
            checks.ToJsonString(), verdict,
            declarationNo, channel, clearanceStatus, taxCode);

        await AddEvent(orderId, "CUSTOMS_OCR_SCANNED", null, verdict,
            $"Azure AI Vision OCR phân tích giấy tờ Hải quan ({Math.Round(confidence * 100m, 1)}% tin cậy, kết quả: {verdict}).",
            ct, data: new JsonObject
            {
                ["verdict"] = verdict,
                ["ocrConfidence"] = confidence,
                ["declarationNumber"] = declarationNo,
                ["customsChannel"] = channel,
                ["clearanceStatus"] = clearanceStatus
            });

        await tx.CommitAsync(ct);
        return await GetCustomsReview(orderId, ct);
    }

    public async Task<object> ApproveCustomsVerification(Guid orderId, ServiceCustomsApproveInput? input, CancellationToken ct)
    {
        var company = await OrderAccess(ct);
        Require(!company.HasValue, "Chỉ Dispatcher hoặc Quản trị viên mới được xác nhận hợp lệ giấy tờ Hải quan.", 403, "FORBIDDEN");

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockOrder(orderId, ct);

        var order = await OrderRow(orderId, null, ct);
        var flow = S(order, "flow");
        var carrierId = G(order, "carrierId");
        var orderNumber = S(order, "number");
        var primaryDoc = FindPrimaryCustomsDoc(ExtractOrderDocuments(order));

        var declNo = string.IsNullOrWhiteSpace(input?.DeclarationNumber) ? null : input!.DeclarationNumber!.Trim();
        var channel = string.IsNullOrWhiteSpace(input?.CustomsChannel) ? null : input!.CustomsChannel!.Trim().ToUpperInvariant();
        var clearance = string.IsNullOrWhiteSpace(input?.ClearanceStatus) ? "CLEARED" : input!.ClearanceStatus!.Trim().ToUpperInvariant();
        var taxCode = string.IsNullOrWhiteSpace(input?.TaxCode) ? null : input!.TaxCode!.Trim();
        var note = (input?.DispatcherNote ?? "").Trim();

        await Exec("""
            INSERT INTO eport_customs_verifications(
                id, draft_id, flow, document_type, document_file_name, document_file_url,
                customs_status, declaration_number, customs_channel, clearance_status, tax_code,
                verified_by, verified_at, dispatcher_note, reject_reason, created_at, updated_at
            )
            VALUES(
                @p0, @p1, @p2, 'CustomsDeclaration', @p3, @p4,
                'CUSTOMS_APPROVED', @p5, @p6, @p7, @p8,
                @p9, NOW(), @p10, NULL, NOW(), NOW()
            )
            ON CONFLICT (draft_id) DO UPDATE SET
                customs_status = 'CUSTOMS_APPROVED',
                declaration_number = COALESCE(@p5, eport_customs_verifications.declaration_number),
                customs_channel = COALESCE(@p6, eport_customs_verifications.customs_channel),
                clearance_status = COALESCE(@p7, eport_customs_verifications.clearance_status),
                tax_code = COALESCE(@p8, eport_customs_verifications.tax_code),
                verified_by = @p9,
                verified_at = NOW(),
                dispatcher_note = @p10,
                reject_reason = NULL,
                updated_at = NOW()
            """, ct,
            Guid.NewGuid(), orderId, flow,
            primaryDoc?["fileName"]?.GetValue<string>(),
            primaryDoc?["fileUrl"]?.GetValue<string>(),
            declNo, channel, clearance, taxCode,
            Actor, string.IsNullOrWhiteSpace(note) ? null : note);

        await AddEvent(orderId, "CUSTOMS_APPROVED", "PENDING_REVIEW", "CUSTOMS_APPROVED",
            string.IsNullOrWhiteSpace(note) ? "Dispatcher đã kiểm tra và xác nhận giấy tờ Hải quan hợp lệ." : note,
            ct, data: new JsonObject
            {
                ["declarationNumber"] = declNo,
                ["customsChannel"] = channel,
                ["clearanceStatus"] = clearance
            });

        await NotifyCarrierCustomsAsync(carrierId,
            $"Hải quan đơn {orderNumber} đã được xác nhận hợp lệ",
            $"Điều độ cảng (Dispatcher) đã kiểm tra và xác nhận bộ giấy tờ Hải quan của đơn {orderNumber} hợp lệ" +
            (string.IsNullOrWhiteSpace(declNo) ? "." : $" (Số tờ khai: {declNo})."),
            ct);

        await tx.CommitAsync(ct);
        return await GetCustomsReview(orderId, ct);
    }

    public async Task<object> RejectCustomsVerification(Guid orderId, ServiceCustomsRejectInput input, CancellationToken ct)
    {
        var company = await OrderAccess(ct);
        Require(!company.HasValue, "Chỉ Dispatcher hoặc Quản trị viên mới được từ chối giấy tờ Hải quan.", 403, "FORBIDDEN");

        var reason = (input?.Reason ?? "").Trim();
        Require(reason.Length >= 3, "Vui lòng nhập lý do từ chối / yêu cầu bổ sung giấy tờ Hải quan (ít nhất 3 ký tự).");
        var note = (input?.DispatcherNote ?? "").Trim();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockOrder(orderId, ct);

        var order = await OrderRow(orderId, null, ct);
        var flow = S(order, "flow");
        var carrierId = G(order, "carrierId");
        var orderNumber = S(order, "number");
        var primaryDoc = FindPrimaryCustomsDoc(ExtractOrderDocuments(order));

        await Exec("""
            INSERT INTO eport_customs_verifications(
                id, draft_id, flow, document_type, document_file_name, document_file_url,
                customs_status, verified_by, verified_at, dispatcher_note, reject_reason, created_at, updated_at
            )
            VALUES(
                @p0, @p1, @p2, 'CustomsDeclaration', @p3, @p4,
                'CUSTOMS_REJECTED', @p5, NOW(), @p6, @p7, NOW(), NOW()
            )
            ON CONFLICT (draft_id) DO UPDATE SET
                customs_status = 'CUSTOMS_REJECTED',
                verified_by = @p5,
                verified_at = NOW(),
                dispatcher_note = @p6,
                reject_reason = @p7,
                updated_at = NOW()
            """, ct,
            Guid.NewGuid(), orderId, flow,
            primaryDoc?["fileName"]?.GetValue<string>(),
            primaryDoc?["fileUrl"]?.GetValue<string>(),
            Actor, string.IsNullOrWhiteSpace(note) ? null : note, reason);

        await AddEvent(orderId, "CUSTOMS_REJECTED", "PENDING_REVIEW", "CUSTOMS_REJECTED", reason, ct);

        await NotifyCarrierCustomsAsync(carrierId,
            $"Yêu cầu bổ sung giấy tờ Hải quan — Đơn {orderNumber}",
            $"Điều độ cảng (Dispatcher) yêu cầu kiểm tra/bổ sung giấy tờ Hải quan cho đơn {orderNumber}. Lý do: {reason}",
            ct);

        await tx.CommitAsync(ct);
        return await GetCustomsReview(orderId, ct);
    }

    private Task NotifyDispatchersCustomsAsync(string title, string message, CancellationToken ct)
        => Exec("""
            INSERT INTO notifications(id, receiver_user_id, receiver_carrier_id, channel, title, message, is_read, created_at)
            SELECT gen_random_uuid(), u.id, NULL, 'app', @p0, @p1, false, now()
            FROM users u
            WHERE u.is_active = true AND u.role IN ('Dispatcher', 'Administrator', 'Admin')
            """, ct, title.Length > 200 ? title[..200] : title, message);

    public async Task<object> ResubmitCustomsDocument(Guid orderId, ServiceCustomsResubmitInput input, CancellationToken ct)
    {
        var company = await OrderAccess(ct);
        Require(company.HasValue, "Chỉ doanh nghiệp vận tải chủ đơn mới được gửi bổ sung giấy tờ Hải quan.", 403, "FORBIDDEN");

        var fileName = (input?.DocumentFileName ?? "").Trim();
        var fileUrl = (input?.DocumentFileUrl ?? "").Trim();
        var fileBase64 = (input?.FileBase64 ?? "").Trim();
        Require(!string.IsNullOrWhiteSpace(fileUrl) || !string.IsNullOrWhiteSpace(fileBase64),
            "Vui lòng chọn tệp giấy tờ Hải quan (PDF/Ảnh) mới để gửi lại cho Dispatcher.");
        if (string.IsNullOrWhiteSpace(fileName)) fileName = "to-khai-hai-quan-bo-sung.pdf";
        var persistedUrl = !string.IsNullOrWhiteSpace(fileUrl) ? fileUrl : fileBase64;
        var note = (input?.Note ?? "").Trim();

        var orderBefore = await OrderRow(orderId, company, ct);
        var flow = S(orderBefore, "flow");
        var orderNumber = S(orderBefore, "number");
        var expectedContainers = ExtractExpectedContainers(orderBefore);
        var sourceLabel = S(orderBefore, "sourceLabel");

        // Chạy Azure AI Vision OCR trực tiếp trên tệp mới trước khi mở transaction DB
        var scanInput = new ServiceCustomsScanInput
        {
            DocumentFileUrl = persistedUrl,
            DocumentFileName = fileName,
            DocumentType = "CustomsDeclaration",
            FileBase64 = string.IsNullOrWhiteSpace(fileBase64) ? null : fileBase64
        };
        var (bytes, isPdf, resolvedName, resolvedUrl) = await ResolveCustomsDocumentBytes(orderBefore, scanInput, ct);
        var (rawText, _, confidence, wordCount, imageCaption, imageTags) = await RunAzureOcrAsync(bytes, isPdf, ct);
        var (extracted, checks, verdict, declarationNo, channel, clearanceStatus, taxCode) =
            AnalyzeCustomsOcr(rawText, confidence, wordCount, imageCaption, imageTags, flow, expectedContainers, sourceLabel);

        var newDocObj = new JsonObject
        {
            ["documentType"] = "CustomsDeclaration",
            ["title"] = flow == "EXPORT" ? "Tờ Khai Hải Quan Xuất Khẩu (Bổ sung)" : "Tờ Khai Hải Quan Nhập Khẩu (Bổ sung)",
            ["fileName"] = resolvedName,
            ["fileUrl"] = persistedUrl,
            ["fileSizeBytes"] = input?.FileSizeBytes ?? bytes.Length,
            ["contentType"] = !string.IsNullOrWhiteSpace(input?.ContentType) ? input!.ContentType : (isPdf ? "application/pdf" : "image/jpeg"),
            ["uploadedAt"] = DateTime.UtcNow.ToString("O")
        };

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockOrder(orderId, ct);

        // Lưu tệp mới + kết quả OCR mới vào bảng eport_customs_verifications (không sửa bản ghi bất biến eport_service_drafts)
        // và chuyển trạng thái về PENDING_REVIEW để Dispatcher kiểm duyệt lại.
        await Exec("""
            INSERT INTO eport_customs_verifications(
                id, draft_id, flow, document_type, document_file_name, document_file_url,
                ocr_provider, ocr_raw_text, ocr_extracted_json, ocr_confidence,
                ai_checks_json, ai_verdict, customs_status,
                declaration_number, customs_channel, clearance_status, tax_code,
                reject_reason, dispatcher_note, scanned_at, created_at, updated_at
            )
            VALUES(
                @p0, @p1, @p2, 'CustomsDeclaration', @p3, @p4,
                'AZURE_AI_VISION', @p5, CAST(@p6 AS jsonb), @p7,
                CAST(@p8 AS jsonb), @p9, 'PENDING_REVIEW',
                @p10, @p11, @p12, @p13,
                NULL, @p14, NOW(), NOW(), NOW()
            )
            ON CONFLICT (draft_id) DO UPDATE SET
                document_type = 'CustomsDeclaration',
                document_file_name = EXCLUDED.document_file_name,
                document_file_url = EXCLUDED.document_file_url,
                ocr_raw_text = EXCLUDED.ocr_raw_text,
                ocr_extracted_json = EXCLUDED.ocr_extracted_json,
                ocr_confidence = EXCLUDED.ocr_confidence,
                ai_checks_json = EXCLUDED.ai_checks_json,
                ai_verdict = EXCLUDED.ai_verdict,
                customs_status = 'PENDING_REVIEW',
                declaration_number = EXCLUDED.declaration_number,
                customs_channel = EXCLUDED.customs_channel,
                clearance_status = EXCLUDED.clearance_status,
                tax_code = EXCLUDED.tax_code,
                reject_reason = NULL,
                scanned_at = NOW(),
                updated_at = NOW()
            """, ct,
            Guid.NewGuid(), orderId, flow, resolvedName, persistedUrl,
            rawText, extracted.ToJsonString(), confidence,
            checks.ToJsonString(), verdict,
            declarationNo, channel, clearanceStatus, taxCode,
            string.IsNullOrWhiteSpace(note) ? null : note);

        await Exec("UPDATE eport_service_order_states SET updated_at = NOW() WHERE draft_id = @p0", ct, orderId);

        await AddEvent(orderId, "CUSTOMS_RESUBMITTED", "CUSTOMS_REJECTED", "PENDING_REVIEW",
            string.IsNullOrWhiteSpace(note)
                ? $"Doanh nghiệp đã tải lên giấy tờ Hải quan bổ sung ({resolvedName}) và gửi lại Dispatcher kiểm duyệt."
                : note,
            ct, data: new JsonObject
            {
                ["fileName"] = resolvedName,
                ["aiVerdict"] = verdict,
                ["declarationNumber"] = declarationNo
            });

        await NotifyDispatchersCustomsAsync(
            $"Bổ sung giấy tờ Hải quan — Đơn {orderNumber}",
            $"Doanh nghiệp vừa tải lại giấy tờ Hải quan ({resolvedName}) cho đơn {orderNumber}. Kết quả OCR AI: {verdict}. Vui lòng kiểm duyệt lại.",
            ct);

        await tx.CommitAsync(ct);
        return await GetCustomsReview(orderId, ct);
    }
}
