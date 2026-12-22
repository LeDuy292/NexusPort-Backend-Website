import { AppError } from '../../../shared/errors/app-error';
import { DriverRouteRepository, DriverRouteRow, routeDestinationKey } from '../infrastructure/driver-route.repository';
import { formatYardPosition, normalizeDestinationKey, normalizeYardPosition } from '../../../shared/yard/yard-position';
import { isTienSaBlock } from '../../../shared/yard/tien-sa-map';
import { ValidationError, ConflictError } from '../../../shared/errors/app-error';
import { z } from 'zod';
import { RouteTarget, SmartRoute } from '../domain/smart-route';
import { SmartRouteService } from './smart-route.service';
import { RabbitMQClient } from '../../../infrastructure/clients/rabbitmq';
import { logger } from '../../../shared/utils/logger';
import { randomUUID } from 'crypto';

const publishProgress = (driverId: string, bookingId: string, containerId: string, status: string) => {
  void RabbitMQClient.getInstance().publish('dispatcher.status.updated', {
    eventId: randomUUID(), domain: 'driver', entityId: containerId, status,
    occurredAt: new Date().toISOString(), bookingId, driverId,
  }).catch(error => logger.warn('[Driver journey] Progress committed; realtime update unavailable.', error));
};

export interface DriverRoute {
  driverId?: string; driverName?: string; truckPlate?: string; bookingCode?: string; bookingType?: string;
  journey?: {
    phase: 'to_yard' | 'at_yard' | 'ready_for_gate_out' | 'exited';
    gateInAt: string | null; arrivedAt: string | null; containerConfirmedAt: string | null;
    gateOutAt: string | null; currentNodeId: string | null; canArrive: boolean;
    exitGateCode: string | null;
    vehicleDwell?: DriverRouteRow['vehicleDwell'];
  };
  containerId: string;
  containerNumber: string;
  bookingId: string;
  gateTransactionId: string;
  gateStatus: string;
  gateCode: string;
  operation?: { id: string; taskCode: string | null; type: string | null; status: string | null } | null;
  target?: RouteTarget | null;
  navigation?: SmartRoute;
  destination: { slotId: string; zone: string; block: string; bay: number; row: number; tier: number } | null;
  route: {
    instructionId: string | null;
    fromGate: string;
    directions: string[];
    detail: string | null;
    mapData: unknown | null;
  } | null;
}

export const toDriverRoute = (row: DriverRouteRow): DriverRoute => {
  const destination = row.slotId && row.blockCode && row.bay != null && row.row != null && row.tier != null
    ? {
        slotId: row.slotId,
        zone: row.zone ?? '',
        block: row.blockCode,
        bay: Number(row.bay),
        row: Number(row.row),
        tier: Number(row.tier),
      }
    : null;
  const fromGate = row.gateCode;
  const directions = destination ? [
    `Xuất phát từ cổng ${fromGate}.`,
    ...(destination.zone ? [`Đi đến khu ${destination.zone}.`] : []),
    `Đi đến Block ${destination.block}.`,
    `Tiếp tục đến Bay ${destination.bay}, Row ${destination.row}.`,
    `Dừng tại vị trí Tier ${destination.tier} theo hướng dẫn của nhân viên Yard.`,
  ] : [];

  return {
    containerId: row.containerId,
    containerNumber: row.containerNumber,
    bookingId: row.bookingId,
    gateTransactionId: row.gateTransactionId,
    gateStatus: row.gateStatus,
    gateCode: row.gateCode,
    driverId: row.driverId, driverName: row.driverName, truckPlate: row.truckPlate,
    bookingCode: row.bookingCode, bookingType: row.bookingType,
    destination,
    route: destination ? {
      instructionId: row.instructionId,
      fromGate,
      directions,
      detail: row.routeDetail,
      mapData: row.mapData,
    } : null,
  };
};

export class DriverRouteService {
  constructor(
    private readonly repository = new DriverRouteRepository(),
    private readonly navigation = new SmartRouteService(),
  ) {}

  private async enrich(row: DriverRouteRow, currentNodeId?: string): Promise<DriverRoute> {
    const result = toDriverRoute(row);
    const slot = result.destination;
    result.operation = row.operationId ? {
      id: row.operationId, taskCode: row.taskCode ?? null,
      type: row.operationType ?? null, status: row.operationStatus ?? null,
    } : null;
    result.target = slot ? {
      type: 'slot', location: formatYardPosition(slot.block, slot.bay, slot.row, slot.tier),
      ...slot, source: row.destinationSource === 'reservation_record' || row.destinationSource === 'booking' ? 'reservation' : row.destinationSource ?? 'reservation',
    } : row.destinationSource === 'reservation_record' && row.reservationBlock ? {
      // Vị trí do điều độ đặt trong yêu cầu booking cổng (persistent_yard_reservations): đi đến đúng block / bay đã đặt.
      type: 'area', location: row.reservationBlock, slotId: null, block: row.reservationBlock, zone: null,
      bay: row.reservationBay != null ? Number(row.reservationBay) : null,
      row: row.reservationRow != null ? Number(row.reservationRow) : null,
      tier: row.reservationTier != null ? Number(row.reservationTier) : null, source: 'reservation',
    } : row.targetLocation?.trim() && (row.operationId || row.destinationSource === 'demo_admission' || row.destinationSource === 'booking') ? (() => {
      // Vị trí dạng BLOCK.bay.row.tier (ví dụ A01.02.06.1) không có slot khớp: tách ra block/bay/row/tier để vẫn vẽ được đường đi trên mặt bằng.
      const location = normalizeYardPosition(row.targetLocation!.trim());
      const parts = /^([A-Z][A-Z0-9]*)\.(\d+)\.(\d+)\.(\d+)$/i.exec(location);
      const source = row.destinationSource === 'demo_admission' ? 'demo_admission'
        : row.destinationSource === 'booking' ? 'reservation' : 'operation';
      return parts && isTienSaBlock(parts[1].toUpperCase()) ? {
        type: 'slot' as const, location, slotId: null, block: parts[1].toUpperCase(), zone: null,
        bay: Number(parts[2]), row: Number(parts[3]), tier: Number(parts[4]), source,
      } : {
        type: 'area' as const, location, slotId: null,
        block: null, zone: null, bay: null, row: null, tier: null, source,
      };
    })() : null;
    // Pickup completion removes the current yard placement. The resolved target
    // may therefore disappear/change even though this gate visit has finished its
    // handover. A completed exchange is stronger evidence than a live target key.
    const handoverCompleted = !!row.yardCompletedAt && (row.yardOpenTasks ?? 0) === 0;
    const arrived = normalizeDestinationKey(row.destinationKey) === routeDestinationKey(row) || handoverCompleted
      ? row.arrivedAt ?? null : null;
    // Cargo completion never substitutes for physical Gate Out. Keep routing to
    // the exit until the gate records that this vehicle actually left.
    const readyForExit = handoverCompleted;
    const phase = row.gateOutAt ? 'exited' : readyForExit ? 'ready_for_gate_out' : arrived ? 'at_yard' : 'to_yard';
    const position = currentNodeId ?? row.currentNodeId ?? undefined;
    if (readyForExit || row.gateOutAt) {
      const exitTarget: RouteTarget | null = row.exitGateCode ? {
        type: 'area', location: row.exitGateCode, slotId: null, block: null, zone: null,
        bay: null, row: null, tier: null, source: 'gate',
      } : null;
      if (row.gateOutAt) {
        result.navigation = await this.navigation.create(row, exitTarget, undefined, true);
        if (result.navigation.destinationNode) result.navigation.message = 'Xe đã được cổng xác nhận ra khỏi bãi.';
      } else {
        const pickupRoute = !position && result.target ? await this.navigation.create(row, result.target) : null;
        result.navigation = await this.navigation.create(row, exitTarget, position ?? pickupRoute?.destinationNode?.id);
      }
      result.target = exitTarget;
    } else result.navigation = await this.navigation.create(row, result.target, position);
    result.journey = {
      phase, gateInAt: row.gateInAt ?? null, arrivedAt: arrived,
      containerConfirmedAt: row.containerConfirmedAt ?? null, gateOutAt: row.gateOutAt ?? null,
      currentNodeId: result.navigation.origin?.id ?? null,
      canArrive: phase === 'to_yard' && result.navigation.status === 'available',
      exitGateCode: row.exitGateCode ?? null,
      vehicleDwell: row.vehicleDwell ?? null,
    };
    return result;
  }

  async list(driverId: string): Promise<DriverRoute[]> {
    return Promise.all((await this.repository.findForDriver(driverId)).map(row => this.enrich(row)));
  }

  async get(driverId: string, containerId: string, currentNodeId?: string, bookingId?: string): Promise<DriverRoute> {
    const row = bookingId ? await this.repository.findForDriverAndContainer(driverId, containerId, bookingId)
      : await this.repository.findForDriverAndContainer(driverId, containerId);
    if (!row) throw new AppError('Không tìm thấy Container đã qua Gate-In của Driver này.', 404, 'DRIVER_ROUTE_NOT_FOUND');
    const result = await this.enrich(row, currentNodeId);
    return result;
  }

  async monitor(bookingId: string): Promise<{ routes: DriverRoute[]; generatedAt: string }> {
    return { routes: await Promise.all((await this.repository.findForDispatcher(bookingId)).map(row => this.enrich(row))), generatedAt: new Date().toISOString() };
  }

  async arrive(driverId: string, containerId: string, input: unknown): Promise<DriverRoute> {
    const parsed = z.object({ bookingId: z.string().uuid(), action: z.literal('arrive'), currentNodeId: z.string().min(1).max(120).optional() }).strict().safeParse(input);
    if (!parsed.success) throw new ValidationError('Thông tin xác nhận đến điểm giao nhận không hợp lệ.');
    const { bookingId, currentNodeId } = parsed.data;
    const row = await this.repository.findForDriverAndContainer(driverId, containerId, bookingId);
    if (!row) throw new AppError('Không tìm thấy lượt xe của Driver.', 404, 'DRIVER_ROUTE_NOT_FOUND');
    const route = await this.enrich(row);
    if (route.journey?.phase === 'at_yard') return route;
    if (!route.journey?.canArrive || !route.navigation?.destinationNode) throw new ConflictError('Chưa có tuyến khả dụng để xác nhận đến điểm giao nhận.');
    if (currentNodeId && currentNodeId !== route.navigation.destinationNode.id) throw new ValidationError('Chỉ xác nhận tại điểm giao nhận được phân công.');
    await this.repository.arrive(driverId, containerId, bookingId, route.navigation.destinationNode.id, routeDestinationKey(row));
    publishProgress(driverId, bookingId, containerId, 'arrived');
    return this.get(driverId, containerId, undefined, bookingId);
  }
}
