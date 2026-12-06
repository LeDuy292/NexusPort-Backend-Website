'use strict';

/**
 * Adapter tách biệt cho AI OCR nội bộ (DocumentAiClient) và tra cứu dữ liệu THẬT
 * trong NexusPort PostgreSQL (ShippingLineClient / CustomsClient).
 * - KHÔNG có mock data, KHÔNG gửi chứng từ ra API AI bên ngoài.
 */

const DEFAULT_AI_URL = (
  process.env.AI_SERVICE_URL ||
  process.env.AI_GATE_SERVICE_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '');

class DocumentAiClient {
  constructor({ baseUrl = DEFAULT_AI_URL, timeoutMs = 8000 } = {}) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
  }

  async extractDocument(doc) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await fetch(`${this.baseUrl}/internal/ai/document-extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderDocumentId: doc.id,
          fileUrl: doc.file_url || doc.fileUrl || '',
          fileBase64: doc.file_data_base64 || null,
          mimeType: doc.mime_type || doc.mimeType || 'application/pdf',
          expectedType: doc.document_type || doc.documentType,
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        return {
          technicalError: `AI_HTTP_${resp.status}`,
          modelVersion: 'self-hosted-doc-ocr-v1',
        };
      }
      return await resp.json();
    } catch (err) {
      return {
        technicalError:
          err.name === 'AbortError'
            ? 'AI_SERVICE_TIMEOUT'
            : (err.message || 'AI_SERVICE_UNAVAILABLE'),
        modelVersion: 'self-hosted-doc-ocr-v1',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Tra cứu chứng từ gốc THẬT trong NexusPort PostgreSQL:
 * - Chiều Nhập: delivery_orders + bills_of_lading + eport_document_usages
 * - Chiều Xuất: export_bookings + eport_document_usages
 */
class ShippingLineClient {
  async lookupEdo(pool, { doNumber, orderId }) {
    if (!doNumber) {
      return { found: false };
    }

    // Kiểm tra đã dùng ở đơn đang hiệu lực khác chưa (DOC-12)
    let usedByOrderCode = null;
    const u = await pool.query(
      `SELECT o.order_code FROM eport_document_usages u
       JOIN eport_doc_orders o ON o.id = u.order_id
       WHERE UPPER(u.document_no) = UPPER($1) AND u.document_type = 'E_DO'
         AND u.active = TRUE AND u.order_id <> $2
       LIMIT 1`,
      [doNumber, orderId]
    );
    if (u.rows[0]) usedByOrderCode = u.rows[0].order_code;

    const r = await pool.query(
      `SELECT d.id, d.do_number, d.bl_number, d.consignee_name, d.valid_until,
              d.containers, d.status, d.hold_reason, d.cancelled_at,
              bl.is_carrier_hold, bl.liner_hold, bl.liner_hold_reason
       FROM delivery_orders d
       LEFT JOIN bills_of_lading bl ON UPPER(bl.bl_number) = UPPER(d.bl_number)
       WHERE UPPER(d.do_number) = UPPER($1)
       LIMIT 1`,
      [doNumber]
    );

    if (!r.rows[0]) {
      return { found: false };
    }

    const row = r.rows[0];
    const conts = Array.isArray(row.containers)
      ? row.containers
          .map((c) => (typeof c === 'string' ? c : (c?.containerNo || c?.container_no)))
          .filter(Boolean)
      : [];

    const hasHold = Boolean(
      row.hold_reason ||
      row.is_carrier_hold ||
      row.liner_hold ||
      String(row.status || '').toLowerCase() === 'hold'
    );

    return {
      found: true,
      usedByOrderCode,
      expired: row.valid_until ? new Date(row.valid_until) < new Date() : false,
      cancelled: Boolean(
        row.cancelled_at || String(row.status || '').toLowerCase() === 'cancelled'
      ),
      hold: hasHold,
      holdReason: row.hold_reason || row.liner_hold_reason || null,
      data: {
        doNumber: row.do_number,
        blNumber: row.bl_number,
        consigneeName: row.consignee_name,
        validUntil: row.valid_until,
        containerNos: conts,
      },
    };
  }

  async lookupBooking(pool, { bookingNo, orderId }) {
    if (!bookingNo) {
      return { found: false };
    }

    let usedByOrderCode = null;
    const u = await pool.query(
      `SELECT o.order_code FROM eport_document_usages u
       JOIN eport_doc_orders o ON o.id = u.order_id
       WHERE UPPER(u.document_no) = UPPER($1) AND u.document_type = 'BOOKING'
         AND u.active = TRUE AND u.order_id <> $2
       LIMIT 1`,
      [bookingNo, orderId]
    );
    if (u.rows[0]) usedByOrderCode = u.rows[0].order_code;

    const r = await pool.query(
      `SELECT id, booking_no, status, booking_valid_until, shipper_name,
              port_of_discharge, equipment_size_type, commodity_description
       FROM export_bookings
       WHERE UPPER(booking_no) = UPPER($1)
       LIMIT 1`,
      [bookingNo]
    );

    if (!r.rows[0]) {
      return { found: false };
    }

    const row = r.rows[0];
    const isDG = /danger|imdg|\bdg\b|nguy hiem|flammable/i.test(
      String(row.commodity_description || '')
    );

    return {
      found: true,
      usedByOrderCode,
      expired: row.booking_valid_until
        ? new Date(row.booking_valid_until) < new Date()
        : false,
      cancelled: String(row.status || '').toLowerCase() === 'cancelled',
      hold: String(row.status || '').toLowerCase() === 'hold',
      holdReason: null,
      data: {
        bookingNo: row.booking_no,
        cutoffTime: row.booking_valid_until,
        maxGrossWeightKg: 32500,
        isDangerousGoods: isDG,
      },
    };
  }
}

/**
 * Tra cứu tình trạng thông quan & hải quan giữ THẬT từ DB NexusPort:
 * - Chiều Nhập: bills_of_lading (is_customs_cleared, is_customs_hold) & preparation_tasks
 * - Chiều Xuất: export_booking_containers (customs_cleared) & booking_operations (customs_declaration_number)
 */
class CustomsClient {
  async lookupDeclaration(pool, { declarationNo, containerNos = [], serviceType, blNumber }) {
    const cleanConts = (containerNos || []).map((c) => String(c).trim().toUpperCase()).filter(Boolean);

    // 1. Chiều Nhập: tra cứu trạng thái hải quan trên bills_of_lading / preparation_tasks
    if (serviceType === 'PICKUP_IMPORT_FULL') {
      if (blNumber) {
        const blRes = await pool.query(
          `SELECT is_customs_cleared, is_customs_hold
           FROM bills_of_lading
           WHERE UPPER(bl_number) = UPPER($1)
           LIMIT 1`,
          [blNumber]
        );
        if (blRes.rows[0]) {
          const row = blRes.rows[0];
          return {
            found: true,
            cleared: Boolean(row.is_customs_cleared),
            hold: Boolean(row.is_customs_hold),
            holdReason: row.is_customs_hold ? 'Container đang bị hải quan giữ (Customs Hold)' : null,
            declarationNo,
            containerNos: cleanConts,
          };
        }
      }

      if (cleanConts.length > 0) {
        const ptRes = await pool.query(
          `SELECT pt.is_customs_cleared, pt.has_hold_flag
           FROM preparation_tasks pt
           JOIN containers c ON c.id = pt.container_id
           WHERE UPPER(c.container_no) = ANY($1::text[])
           ORDER BY pt.updated_at DESC
           LIMIT 1`,
          [cleanConts]
        );
        if (ptRes.rows[0]) {
          const row = ptRes.rows[0];
          return {
            found: true,
            cleared: Boolean(row.is_customs_cleared),
            hold: Boolean(row.has_hold_flag),
            holdReason: row.has_hold_flag ? 'Container đang bị giữ kiểm tra' : null,
            declarationNo,
            containerNos: cleanConts,
          };
        }
      }
    }

    // 2. Chiều Xuất: tra cứu export_booking_containers & booking_operations
    if (serviceType === 'DROPOFF_EXPORT_FULL' && cleanConts.length > 0) {
      const expRes = await pool.query(
        `SELECT ebc.customs_cleared
         FROM export_booking_containers ebc
         JOIN containers c ON c.id = ebc.container_id
         WHERE UPPER(c.container_no) = ANY($1::text[])
         ORDER BY ebc.updated_at DESC
         LIMIT 1`,
        [cleanConts]
      );
      if (expRes.rows[0]) {
        return {
          found: true,
          cleared: Boolean(expRes.rows[0].customs_cleared),
          hold: false,
          holdReason: expRes.rows[0].customs_cleared ? null : 'Container xuất khẩu chưa thông quan',
          declarationNo,
          containerNos: cleanConts,
        };
      }
    }

    // 3. Tra cứu theo số tờ khai trong booking_operations nếu có
    if (declarationNo) {
      const boRes = await pool.query(
        `SELECT customs_declaration_number
         FROM booking_operations
         WHERE UPPER(customs_declaration_number) = UPPER($1)
         LIMIT 1`,
        [declarationNo]
      );
      if (boRes.rows[0]) {
        return {
          found: true,
          cleared: true,
          hold: false,
          declarationNo,
          containerNos: cleanConts,
        };
      }
    }

    // Nếu không tìm thấy bản ghi hải quan trên DB → trả null để rule engine kiểm tra trực tiếp trạng thái OCR
    return null;
  }
}

module.exports = {
  DocumentAiClient,
  ShippingLineClient,
  CustomsClient,
};
