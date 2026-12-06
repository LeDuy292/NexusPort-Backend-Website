import {
  buildTienSaMap,
  isTienSaBlock,
  isTienSaHandover,
  tienSaDestination,
  returnsToMainRoad,
} from "../../../shared/yard/tien-sa-map";
import { createHash } from "crypto";
import tienSaPlan from "../../../shared/yard/tien-sa-plan.json";
import { normalizeYardPosition } from "../../../shared/yard/yard-position";
import {
  RouteNode,
  RouteTarget,
  SmartRoute,
  shortestRoute,
  turnByTurn,
  SIM_SPEED_MPS,
} from "../domain/smart-route";
import { DriverRouteRow } from "../infrastructure/driver-route.repository";
import {
  ConfiguredYardMapProvider,
  YardMapProvider,
} from "../infrastructure/yard-map.provider";

const reasons: Record<string, string> = {
  YARD_LOCATION_NOT_ASSIGNED:
    "Chưa có điểm đến được phân công. Vui lòng chờ điều phối.",
  YARD_LOCATION_INVALID:
    "Vị trí trong Operation không khớp với Slot hiện có trong bãi. Vui lòng liên hệ điều phối.",
  YARD_MAP_NOT_CONFIGURED:
    "Chưa có bản đồ đường nội bộ được xác nhận. Vui lòng liên hệ điều phối để được hướng dẫn.",
  YARD_MAP_INVALID:
    "Bản đồ đường nội bộ không hợp lệ hoặc tạm thời không đọc được. Vui lòng liên hệ điều phối.",
  YARD_MAP_EXPIRED:
    "Dữ liệu điều kiện di chuyển đã hết hạn. Vui lòng chờ bản đồ được cập nhật.",
  ORIGIN_NOT_MAPPED: "Chưa xác định được cổng Gate In trên bản đồ bãi.",
  CURRENT_POSITION_NOT_MAPPED:
    "Vị trí hiện tại không còn trên bản đồ. Vui lòng xác nhận lại vị trí.",
  DESTINATION_NOT_MAPPED:
    "Điểm đến được phân công chưa được ánh xạ trên bản đồ bãi.",
  DESTINATION_RESTRICTED:
    "Vị trí được phân công đang bảo trì hoặc bị hạn chế. Vui lòng liên hệ điều phối.",
  NO_SAFE_ROUTE:
    "Không tìm được tuyến khả dụng đến điểm đích. Vui lòng dừng tại nơi an toàn và liên hệ điều phối.",
};

export class SmartRouteService {
  constructor(
    private readonly maps: YardMapProvider = new ConfiguredYardMapProvider(),
  ) {}

  async create(
    row: DriverRouteRow,
    target: RouteTarget | null,
    currentNodeId?: string,
    exited = false,
  ): Promise<SmartRoute> {
    const result: SmartRoute = {
      map: null,
      status: target ? "unavailable" : "pending_destination",
      reasonCode: null,
      message: "",
      revision: "",
      generatedAt: new Date().toISOString(),
      refreshAfterSeconds: 15,
      mapVersion: null,
      origin: null,
      destinationNode: null,
      waypoints: [],
      segments: [],
      directions: [],
      distanceMeters: null,
      estimatedSeconds: null,
      rerouted: false,
    };
    const finish = (reasonCode?: string): SmartRoute => {
      if (reasonCode) {
        result.reasonCode = reasonCode;
        result.message = reasons[reasonCode];
      }
      result.revision = createHash("sha256")
        .update(
          JSON.stringify({
            gateTransactionId: row.gateTransactionId,
            operationId: row.operationId,
            target,
            ...result,
            generatedAt: undefined,
            revision: undefined,
          }),
        )
        .digest("hex")
        .slice(0, 24);
      return result;
    };
    const snapshot = await this.maps.load(row.mapData);
    const assignedBlock =
      target?.source === "gate"
        ? isTienSaBlock(row.blockCode)
          ? row.blockCode
          : row.targetLocation
        : target?.block || target?.location;
    const simple = row.gateCode === "GATE-01" &&
      (isTienSaBlock(assignedBlock) || isTienSaHandover(assignedBlock));
    if (
      simple &&
      snapshot.errorCode &&
      snapshot.errorCode !== "YARD_MAP_NOT_CONFIGURED"
    )
      return finish(snapshot.errorCode);
    if (!simple && !snapshot.map)
      return finish(
        !target
          ? "YARD_LOCATION_NOT_ASSIGNED"
          : (snapshot.errorCode ?? "YARD_MAP_NOT_CONFIGURED"),
      );
    const configured = simple ? buildTienSaMap() : snapshot.map!;
    // Bản đồ cấu hình trong DB cùng phiên bản mặt bằng Tiên Sa vẫn phải mang nhãn terminalPlan để web / app chịu vẽ đường đi lên mặt bằng.
    const map =
      !configured.terminalPlan && configured.version === tienSaPlan.version
        ? { ...configured, terminalPlan: { version: tienSaPlan.version } }
        : configured;
    if (simple && snapshot.map) {
      const same = snapshot.map.version === map.version;
      if (
        !same &&
        (snapshot.map.nodes.some((n) => n.restricted) ||
          snapshot.map.edges.some((e) => e.restricted || e.congestion > 0))
      )
        return finish("NO_SAFE_ROUTE");
      if (same) {
        for (const node of map.nodes)
          node.restricted = !!snapshot.map.nodes.find((n) => n.id === node.id)
            ?.restricted;
        for (const edge of map.edges) {
          const condition = snapshot.map.edges.find((e) => e.id === edge.id);
          edge.restricted = !!condition?.restricted;
          edge.congestion = condition?.congestion ?? 0;
        }
      }
    }
    result.map = map;
    result.mapVersion = map.version;
    const unique = (nodes: RouteNode[]) =>
      nodes.length === 1 ? nodes[0] : null;
    const originGate = exited && target?.source === "gate" ? target.location : row.gateCode;
    result.origin = currentNodeId
      ? (map.nodes.find((node) => node.id === currentNodeId) ?? null)
      : unique(map.nodes.filter((node) => node.gateCode === originGate));
    if (!target) return finish("YARD_LOCATION_NOT_ASSIGNED");
    if (
      target.type === "area" &&
      /^[A-Z][A-Z0-9]*[.-]\d+[.-]\d+[.-]\d+$/i.test(target.location)
    )
      return finish("YARD_LOCATION_INVALID");
    if (target.source !== "gate" && row.slotStatus === "maintenance")
      return finish("DESTINATION_RESTRICTED");
    if (!result.origin)
      return finish(
        currentNodeId ? "CURRENT_POSITION_NOT_MAPPED" : "ORIGIN_NOT_MAPPED",
      );
    const targetLocation = normalizeYardPosition(target.location);
    result.destinationNode =
      (simple && target.source !== "gate"
        ? tienSaDestination(target, map)
        : null) ??
      (target.source === "gate"
        ? unique(map.nodes.filter((node) => node.gateCode === target.location))
        : null) ??
      (target.slotId
        ? unique(map.nodes.filter((node) => node.slotId === target.slotId))
        : null) ??
      unique(map.nodes.filter((node) => node.location && normalizeYardPosition(node.location) === targetLocation)) ??
      (target.type === "area"
        ? unique(
            map.nodes.filter(
              (node) =>
                node.blockCode === target.location &&
                !node.slotId &&
                !node.location,
            ),
          )
        : null) ??
      (target.type === "slot"
        ? unique(
            map.nodes.filter(
              (node) =>
                node.blockCode === target.block &&
                !node.slotId &&
                !node.location,
            ),
          )
        : null);
    if (!result.destinationNode) return finish("DESTINATION_NOT_MAPPED");
    if (result.destinationNode.restricted)
      return finish("DESTINATION_RESTRICTED");
    const path = shortestRoute(
      map,
      result.origin.id,
      result.destinationNode.id,
    );
    if (!path) return finish("NO_SAFE_ROUTE");
    if (
      simple &&
      target.source !== "gate" &&
      !shortestRoute(map, result.destinationNode.id, "gate:GATE-02")
    )
      return finish("NO_SAFE_ROUTE");
    const normal = shortestRoute(
      map,
      result.origin.id,
      result.destinationNode.id,
      true,
    );
    const signature = (edges: typeof path.segments) =>
      edges.map((edge) => `${edge.id}:${edge.from}:${edge.to}`).join("|");
    result.status = "available";
    result.rerouted =
      normal !== null &&
      signature(normal.segments) !== signature(path.segments);
    result.message = result.rerouted
      ? "Đã chọn tuyến thay thế để tránh đường bị hạn chế hoặc ùn tắc."
      : "Đã tìm được tuyến đến điểm được phân công.";
    Object.assign(result, path);
    if (simple) {
      result.distanceMeters = null;
      result.estimatedSeconds = null;
      result.message = returnsToMainRoad(assignedBlock)
        ? target.source === "gate"
          ? "Quay đầu theo hướng dẫn tại bãi, trở lại đường chính và đi đến cổng ra."
          : "Đi từ đường chính vào làn giao nhận. Sau khi làm hàng, quay đầu theo hướng dẫn tại bãi và trở lại đường chính; không có đường thoát phía sau."
        : target.source === "gate"
          ? "Đi tiếp ra đường sau và theo đường nội bộ đến cổng ra."
          : "Đi từ đường chính vào làn giao nhận; sau khi làm hàng, đi tiếp ra đường sau để ra cổng.";
    }
    // Sơ đồ mô phỏng (mỗi đoạn chỉ 1 m): chỉ đường rẽ trái/phải theo toạ độ và quy đổi khoảng cách mô phỏng.
    const placeholder = !simple && path.segments.every((edge) => edge.distanceMeters <= 1);
    const guide = placeholder ? turnByTurn(path.waypoints, path.segments) : null;
    if (guide) {
      result.distanceMeters = guide.meters;
      result.estimatedSeconds = Math.max(1, Math.ceil(guide.meters / SIM_SPEED_MPS));
    }
    result.directions = [
      ...(simple && target.source === "gate" && returnsToMainRoad(assignedBlock)
        ? [
            "Quay đầu theo hướng dẫn của nhân viên bãi, sau đó trở lại đường chính.",
          ]
        : []),
      `Xuất phát từ ${result.origin.label}.`,
      ...(guide ? guide.steps : path.segments
        .map((edge, index) => ({ edge, index }))
        .filter(({ index }) => {
          if (!simple || index === path.segments.length - 1) return true;
          const a = path.waypoints[index],
            b = path.waypoints[index + 1],
            c = path.waypoints[index + 2];
          return (
            Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) >
            0.01
          );
        })
        .map(
          ({ edge, index }) =>
            edge.instruction ??
            (simple
              ? `Tiếp tục theo đường nội bộ đến ${path.waypoints[index + 1].label}.`
              : `Đi ${edge.distanceMeters} m đến ${path.waypoints[index + 1].label}.`),
        )),
      target.type === "slot"
        ? `Đến vị trí ${targetLocation}.`
        : `Dừng tại khu vực được phân công: ${target.location}.`,
    ];
    return finish();
  }
}
