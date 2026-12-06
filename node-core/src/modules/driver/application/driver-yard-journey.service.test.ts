import { DriverRouteService } from "./driver-route.service";
import { SmartRouteService } from "./smart-route.service";
import {
  DriverRouteRepository,
  DriverRouteRow,
  routeDestinationKey,
} from "../infrastructure/driver-route.repository";
import { yardMapSchema } from "../domain/smart-route";

// Journey unit tests must not connect to the real message broker.
jest.mock("../../../infrastructure/clients/rabbitmq", () => ({
  RabbitMQClient: {
    getInstance: () => ({ publish: jest.fn().mockResolvedValue(undefined) }),
  },
}));

const map = yardMapSchema.parse({
  version: "journey-1",
  nodes: [
    { id: "in", label: "Cổng vào", x: 0, y: 0, gateCode: "GATE-02" },
    {
      id: "service",
      label: "Điểm giao nhận A-S1",
      x: 100,
      y: 0,
      location: "A-S1",
    },
    {
      id: "service2",
      label: "Điểm giao nhận A-S2",
      x: 100,
      y: 100,
      location: "A-S2",
    },
    { id: "out", label: "Cổng ra", x: 0, y: 100, gateCode: "GATE-03" },
  ],
  edges: [
    {
      id: "in-service",
      from: "in",
      to: "service",
      distanceMeters: 100,
      travelSeconds: 30,
    },
    {
      id: "s1-s2",
      from: "service",
      to: "service2",
      distanceMeters: 100,
      travelSeconds: 30,
    },
    {
      id: "service-out",
      from: "service",
      to: "out",
      distanceMeters: 100,
      travelSeconds: 30,
    },
    {
      id: "service2-out",
      from: "service2",
      to: "out",
      distanceMeters: 100,
      travelSeconds: 30,
    },
  ],
});
const row: DriverRouteRow = {
  containerId: "11111111-1111-4111-8111-111111111111",
  containerNumber: "TEST1234567",
  bookingId: "22222222-2222-4222-8222-222222222222",
  bookingStatus: "checked_in",
  bookingType: "pickup",
  gateTransactionId: "33333333-3333-4333-8333-333333333333",
  gateStatus: "completed",
  gateCode: "GATE-02",
  slotId: null,
  zone: null,
  blockCode: null,
  bay: null,
  row: null,
  tier: null,
  instructionId: null,
  fromGate: null,
  routeDetail: null,
  mapData: null,
  operationId: "44444444-4444-4444-8444-444444444444",
  targetLocation: "A-S1",
  exitGateCode: "GATE-03",
  gateInAt: "2026-10-17T10:00:00Z",
};
const navigation = new SmartRouteService({ load: async () => ({ map }) });
const serviceFor = (value: DriverRouteRow, routeService = navigation) => {
  const repository = {
    findForDriverAndContainer: jest.fn().mockResolvedValue(value),
    arrive: jest.fn(),
    confirm: jest.fn(),
  } as unknown as DriverRouteRepository;
  return {
    repository,
    service: new DriverRouteService(repository, routeService),
  };
};

describe("Gate In to yard handover to physical Gate Out", () => {
  it("starts at the real entry and enables arrival only on an available route", async () => {
    const { service } = serviceFor(row);
    const result = await service.get("driver", row.containerId);
    expect(result.navigation?.waypoints.map((n) => n.id)).toEqual([
      "in",
      "service",
    ]);
    expect(result.journey).toMatchObject({
      phase: "to_yard",
      canArrive: true,
      canConfirmContainer: false,
    });
  });
  it("arrival is scoped to booking, container, destination and persists the destination node", async () => {
    const { service, repository } = serviceFor(row);
    await service.arrive("driver", row.containerId, {
      bookingId: row.bookingId,
      action: "arrive",
    });
    expect(repository.arrive).toHaveBeenCalledWith(
      "driver",
      row.containerId,
      row.bookingId,
      "service",
      routeDestinationKey(row),
    );
    await expect(
      service.arrive("driver", row.containerId, {
        bookingId: row.bookingId,
        action: "arrive",
        currentNodeId: "out",
      }),
    ).rejects.toMatchObject({ statusCode: 422 });
  });
  it("waits for actual yard completion before container confirmation", async () => {
    const atYard = {
      ...row,
      arrivedAt: "2026-10-17T10:10:00Z",
      currentNodeId: "service",
      destinationKey: routeDestinationKey(row),
    };
    expect(
      (await serviceFor(atYard).service.get("driver", row.containerId)).journey,
    ).toMatchObject({ phase: "at_yard", canConfirmContainer: false });
    expect(
      (
        await serviceFor({
          ...atYard,
          yardCompletedAt: "2026-10-17T10:11:00Z",
        }).service.get("driver", row.containerId)
      ).journey?.canConfirmContainer,
    ).toBe(true);
  });
  it("returns the same vehicle deadline in the journey and preserves a waived fee", async () => {
    const vehicleDwell = { deadlineAt: "2026-10-17T11:40:00Z", exitedAt: null, feeVnd: null };
    const active = await serviceFor({ ...row, vehicleDwell }).service.get("driver", row.containerId);
    expect(active.journey?.vehicleDwell).toEqual(vehicleDwell);

    const gateOutAt = "2026-10-17T12:05:00Z";
    const reviewed = { ...vehicleDwell, exitedAt: gateOutAt, feeVnd: 0 };
    const closed = await serviceFor({ ...row, gateOutAt, vehicleDwell: reviewed }).service.get("driver", row.containerId);
    expect(closed.journey?.vehicleDwell).toEqual(reviewed);
  });
  it("a changed destination resets arrival and reroutes from the last reported position", async () => {
    const changed = {
      ...row,
      targetLocation: "A-S2",
      arrivedAt: "2026-10-17T10:10:00Z",
      currentNodeId: "service",
      destinationKey: routeDestinationKey(row),
    };
    const route = await serviceFor(changed).service.get(
      "driver",
      row.containerId,
    );
    expect(route.journey).toMatchObject({
      phase: "to_yard",
      arrivedAt: null,
      canConfirmContainer: false,
    });
    expect(route.navigation?.waypoints.map((n) => n.id)).toEqual([
      "service",
      "service2",
    ]);
  });
  it("preserves a reported arrival when the same slot adopts the dotted address", async () => {
    const arrivedAt = "2026-10-17T10:10:00Z";
    const route = await serviceFor({
      ...row,
      slotId: "slot",
      blockCode: "A01",
      bay: 2,
      row: 1,
      tier: 1,
      targetLocation: "A01.02.01.1",
      destinationKey: `${row.operationId}|A01-2-01-1`,
      arrivedAt,
    }).service.get("driver", row.containerId);

    expect(route.target?.location).toBe("A01.02.01.1");
    expect(route.journey).toMatchObject({ arrivedAt, phase: "at_yard" });
  });
  it("after all container confirmations routes to exit; exit status comes only from the gate record", async () => {
    const confirmed = {
      ...row,
      bookingStatus: "completed",
      containerConfirmedAt: "2026-10-17T10:12:00Z",
      currentNodeId: "service",
    };
    const route = await serviceFor(confirmed).service.get(
      "driver",
      row.containerId,
    );
    expect(route.journey?.phase).toBe("ready_for_gate_out");
    expect(route.navigation?.waypoints.map((n) => n.id)).toEqual([
      "service",
      "out",
    ]);
    expect(route.target).toMatchObject({ location: "GATE-03", source: "gate" });
    const load = jest.fn(async () => ({ map }));
    const exited = await serviceFor({
      ...confirmed,
      gateOutAt: "2026-10-17T10:20:00Z",
    }, new SmartRouteService({ load })).service.get("driver", row.containerId);
    expect(exited.journey?.phase).toBe("exited");
    expect(exited.navigation?.origin?.gateCode).toBe("GATE-03");
    expect(exited.navigation?.segments).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("does not direct a truck to the exit while another container is unconfirmed", async () => {
    const route = await serviceFor({
      ...row,
      containerConfirmedAt: "2026-10-17T10:12:00Z",
      arrivedAt: "2026-10-17T10:10:00Z",
      destinationKey: routeDestinationKey(row),
    }).service.get("driver", row.containerId);
    expect(route.journey?.phase).toBe("at_yard");
    expect(route.target?.location).toBe("A-S1");
    expect(route.journey?.canConfirmContainer).toBe(false);
  });
  it("rejects driver supplied gate mutations and invalid confirmation conditions", async () => {
    const { service, repository } = serviceFor(row);
    await expect(
      service.arrive("driver", row.containerId, {
        bookingId: row.bookingId,
        action: "gate-out",
      }),
    ).rejects.toMatchObject({ statusCode: 422 });
    await expect(
      service.confirm("driver", row.containerId, {
        bookingId: row.bookingId,
        condition: "APPROVED",
      }),
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(repository.confirm).not.toHaveBeenCalled();
  });
});
