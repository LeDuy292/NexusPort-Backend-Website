import { ReeferRepository } from '../infrastructure/reefer.repository';
import {
  ReeferPlug,
  ReeferPowerRequest,
  ReeferPowerSession,
  ReeferTemperatureRecord,
  ReeferAlert,
  ReeferOverviewStats,
  SocketUsageStatus,
  SocketTechnicalStatus,
  PowerSessionStatus,
  ReeferRequestStatus,
  AlertSeverity,
  ReeferAlertStatus
} from '../domain/reefer.types';
import { AppError } from '../../../shared/errors/app-error';

export class ReeferService {
  private repository = new ReeferRepository();

  async getOverviewStats(): Promise<ReeferOverviewStats> {
    return this.repository.getOverviewStats();
  }

  async getEligibleContainers(): Promise<any[]> {
    return this.repository.getEligibleContainers();
  }

  async getPlugs(filters?: {
    usage_status?: SocketUsageStatus;
    technical_status?: SocketTechnicalStatus;
    search?: string;
  }): Promise<ReeferPlug[]> {
    return this.repository.getPlugs(filters);
  }

  async getPlugById(id: string): Promise<ReeferPlug> {
    const plug = await this.repository.getPlugById(id);
    if (!plug) throw new AppError('Không tìm thấy thông tin ổ cắm điện.', 404);
    return plug;
  }

  async updatePlugStatus(id: string, technical_status: SocketTechnicalStatus): Promise<ReeferPlug> {
    return this.repository.updatePlugTechnicalStatus(id, technical_status);
  }

  async createPlug(data: {
    plug_code: string;
    slot_id?: string | null;
    voltage_type?: string;
    max_power_kw?: number;
  }): Promise<ReeferPlug> {
    return this.repository.createPlug(data);
  }

  async togglePlugPower(id: string, is_power_on: boolean): Promise<ReeferPlug> {
    return this.repository.togglePlugPower(id, is_power_on);
  }

  async getRequests(filters?: {
    status?: ReeferRequestStatus;
    container_id?: string;
    search?: string;
  }): Promise<ReeferPowerRequest[]> {
    return this.repository.getRequests(filters);
  }

  async getRequestById(id: string): Promise<ReeferPowerRequest> {
    const req = await this.repository.getRequestById(id);
    if (!req) throw new AppError('Không tìm thấy yêu cầu cấp điện.', 404);
    return req;
  }

  async createRequest(data: {
    container_id: string;
    target_temperature: number;
    temperature_unit?: 'C' | 'F';
    temp_tolerance?: number;
    cargo_description?: string;
    special_instructions?: string;
    requested_by?: string;
    booking_id?: string;
    booking_code?: string;
  }): Promise<ReeferPowerRequest> {
    return this.repository.createRequest(data);
  }

  async cancelRequest(id: string, reason: string): Promise<ReeferPowerRequest> {
    const req = await this.repository.getRequestById(id);
    if (!req) throw new AppError('Không tìm thấy yêu cầu cấp điện.', 404);
    if (['COMPLETED', 'CANCELLED'].includes(req.status)) {
      throw new AppError(`Không thể hủy yêu cầu đang ở trạng thái ${req.status}.`, 400);
    }
    return this.repository.updateRequestStatus(id, 'CANCELLED', reason);
  }

  async getSessions(filters?: {
    session_status?: PowerSessionStatus;
    container_id?: string;
    plug_id?: string;
    search?: string;
  }): Promise<ReeferPowerSession[]> {
    return this.repository.getSessions(filters);
  }

  async getSessionById(id: string): Promise<ReeferPowerSession> {
    const session = await this.repository.getSessionById(id);
    if (!session) throw new AppError('Không tìm thấy phiên cấp điện.', 404);
    return session;
  }

  async assignPlug(data: {
    container_id: string;
    plug_id: string;
    request_id?: string;
    target_temperature?: number;
    temp_tolerance?: number;
    cargo_description?: string;
    assigned_by: string;
    note?: string;
    booking_id?: string;
    booking_code?: string;
  }): Promise<ReeferPowerSession> {
    try {
      return await this.repository.assignPlugToContainer(data);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async autoAllocatePlug(data: {
    container_id: string;
    plug_id?: string;
    target_temperature?: number;
    temp_tolerance?: number;
    cargo_description?: string;
    preferred_block?: string;
    assigned_by: string;
    note?: string;
    booking_id?: string;
    booking_code?: string;
  }): Promise<ReeferPowerSession> {
    try {
      let plugId = data.plug_id;
      if (!plugId) {
        // Ổ cắm gắn cố định với ô bãi: dùng ổ của ô container đang nằm
        const eligible = (await this.repository.getEligibleContainers()).find((c: any) => c.id === data.container_id);
        if (!eligible) {
          throw new AppError('Container chưa được hạ vào bãi hoặc đã có phiên cấp điện. Hãy hạ container vào ô có ổ cắm điện trước.', 400);
        }
        if (!eligible.slot_plug_id) {
          throw new AppError(`Ô ${eligible.slot_code} không có ổ cắm điện. Hãy dời container sang khu cont lạnh.`, 400);
        }
        if (eligible.slot_plug_usage_status !== 'AVAILABLE') {
          throw new AppError(`Ổ cắm ${eligible.slot_plug_code} của ô ${eligible.slot_code} đang được dùng hoặc giữ chỗ.`, 400);
        }
        plugId = String(eligible.slot_plug_id);
      }
      return await this.repository.assignPlugToContainer({
        ...data,
        plug_id: plugId as string
      });
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async confirmPower(sessionId: string, confirmedBy: string, initialReturnTemp?: number): Promise<ReeferPowerSession> {
    try {
      return await this.repository.confirmPowerOn(sessionId, confirmedBy, initialReturnTemp);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async terminateSession(sessionId: string, reason: string): Promise<ReeferPowerSession> {
    try {
      return await this.repository.terminateSession(sessionId, reason);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async cancelReservation(sessionId: string, reason: string): Promise<ReeferPowerSession> {
    try {
      return await this.repository.cancelReservation(sessionId, reason);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async transferPlug(sessionId: string, newPlugId: string, reason: string, userId: string): Promise<ReeferPowerSession> {
    try {
      return await this.repository.transferPlug(sessionId, newPlugId, reason, userId);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async recordTemperature(data: {
    session_id: string;
    supply_temperature?: number;
    return_temperature: number;
    temperature_unit?: 'C' | 'F';
    ambient_temperature?: number;
    data_source?: any;
    recorded_by?: string;
    device_id?: string;
    notes?: string;
  }): Promise<ReeferTemperatureRecord> {
    try {
      return await this.repository.recordTemperature(data);
    } catch (err: any) {
      throw new AppError(err.message, 400);
    }
  }

  async getTemperatureHistory(sessionId: string): Promise<ReeferTemperatureRecord[]> {
    return this.repository.getTemperatureHistory(sessionId);
  }

  async getAlerts(filters?: {
    status?: ReeferAlertStatus;
    severity?: AlertSeverity;
    session_id?: string;
  }): Promise<ReeferAlert[]> {
    return this.repository.getAlerts(filters);
  }

  async acknowledgeAlert(id: string, userId: string): Promise<ReeferAlert> {
    return this.repository.acknowledgeAlert(id, userId);
  }

  async resolveAlert(id: string, userId: string, notes: string): Promise<ReeferAlert> {
    return this.repository.resolveAlert(id, userId, notes);
  }
}
