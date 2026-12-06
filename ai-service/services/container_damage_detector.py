import base64
import logging
import os
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import onnxruntime as ort

logger = logging.getLogger(__name__)

# 5 lớp hư hại container đã huấn luyện bằng YOLOv8n từ dataset Roboflow container-exygr-dq9md v1
DAMAGE_CLASS_META: Dict[int, Dict[str, str]] = {
    0: {
        "rawClass": "DAMAGE - DEFRAME",
        "damageType": "Biến dạng cấu trúc",
        "labelVi": "Biến dạng khung",
        "severity": "severe",
    },
    1: {
        "rawClass": "DAMAGE - HOLE",
        "damageType": "Thủng",
        "labelVi": "Thủng vỏ",
        "severity": "severe",
    },
    2: {
        "rawClass": "DAMAGE - MAJOR DENT",
        "damageType": "Móp",
        "labelVi": "Móp nặng",
        "severity": "severe",
    },
    3: {
        "rawClass": "DAMAGE - MINOR DENT",
        "damageType": "Móp",
        "labelVi": "Móp nhẹ",
        "severity": "light",
    },
    4: {
        "rawClass": "DAMAGE - RUST",
        "damageType": "Rỉ sét",
        "labelVi": "Rỉ sét",
        "severity": "medium",
    },
}

SEVERITY_RANK = {"severe": 3, "medium": 2, "light": 1}


def _letterbox(
    img: np.ndarray, new_shape: int = 640
) -> Tuple[np.ndarray, float, Tuple[float, float]]:
    h, w = img.shape[:2]
    r = min(new_shape / h, new_shape / w)
    new_unpad = (int(round(w * r)), int(round(h * r)))
    dw = (new_shape - new_unpad[0]) / 2.0
    dh = (new_shape - new_unpad[1]) / 2.0

    if (w, h) != new_unpad:
        img = cv2.resize(img, new_unpad, interpolation=cv2.INTER_LINEAR)

    top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
    left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
    padded = cv2.copyMakeBorder(
        img, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114)
    )
    return padded, r, (dw, dh)


class ContainerDamageDetector:
    """
    Detector ONNX thuần (không cần PyTorch) cho model YOLOv8n giám định vỏ container.
    Input: (1, 3, 640, 640) RGB float32 [0..1]
    Output: (1, 9, 8400) -> [cx, cy, w, h, cls0..cls4]
    """

    def __init__(self, model_path: Optional[str] = None):
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.model_path = model_path or os.path.join(
            base_dir, "models", "container_damage.onnx"
        )
        self.imgsz = 640
        self.session: Optional[ort.InferenceSession] = None
        self.input_name: Optional[str] = None
        self._load_model()

    def _load_model(self) -> None:
        if not os.path.exists(self.model_path):
            logger.warning(
                "[ContainerDamageDetector] Model not found at %s", self.model_path
            )
            return
        try:
            self.session = ort.InferenceSession(
                self.model_path, providers=["CPUExecutionProvider"]
            )
            self.input_name = self.session.get_inputs()[0].name
            logger.info(
                "[ContainerDamageDetector] Loaded ONNX model successfully: %s",
                self.model_path,
            )
        except Exception as exc:
            logger.error("[ContainerDamageDetector] Failed to load ONNX: %s", exc)
            self.session = None

    @property
    def available(self) -> bool:
        return self.session is not None

    def detect_from_base64(
        self, image_base64: str, conf_threshold: float = 0.25, iou_threshold: float = 0.45
    ) -> Dict[str, Any]:
        if not image_base64:
            raise ValueError("Thiếu dữ liệu ảnh đầu vào (image_base64).")
        raw_b64 = (
            image_base64.split(",", 1)[1] if "," in image_base64 else image_base64
        )
        img_bytes = base64.b64decode(raw_b64)
        np_arr = np.frombuffer(img_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if bgr is None:
            raise ValueError("Không thể giải mã ảnh đầu vào.")
        return self.detect(bgr, conf_threshold=conf_threshold, iou_threshold=iou_threshold)

    def detect(
        self, bgr_img: np.ndarray, conf_threshold: float = 0.25, iou_threshold: float = 0.45
    ) -> Dict[str, Any]:
        if not self.available:
            return {
                "available": False,
                "model": "yolov8n-container-damage-v1",
                "detections": [],
                "primaryDamage": None,
            }

        orig_h, orig_w = bgr_img.shape[:2]
        padded, ratio, (dw, dh) = _letterbox(bgr_img, self.imgsz)
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
        blob = rgb.astype(np.float32) / 255.0
        blob = np.transpose(blob, (2, 0, 1))[np.newaxis, ...]  # (1, 3, 640, 640)

        outputs = self.session.run(None, {self.input_name: blob})
        preds = np.squeeze(outputs[0], axis=0).T  # (8400, 9)

        boxes_xywh = preds[:, :4]
        class_scores = preds[:, 4:]
        class_ids = np.argmax(class_scores, axis=1)
        confidences = class_scores[np.arange(len(class_scores)), class_ids]

        mask = confidences >= conf_threshold
        boxes_xywh = boxes_xywh[mask]
        class_ids = class_ids[mask]
        confidences = confidences[mask]

        detections: List[Dict[str, Any]] = []
        if len(boxes_xywh) > 0:
            # Chuyển từ (cx, cy, w, h) trên ảnh letterbox sang (x1, y1, w, h) cho cv2.dnn.NMSBoxes
            x1 = (boxes_xywh[:, 0] - boxes_xywh[:, 2] / 2.0 - dw) / ratio
            y1 = (boxes_xywh[:, 1] - boxes_xywh[:, 3] / 2.0 - dh) / ratio
            bw = boxes_xywh[:, 2] / ratio
            bh = boxes_xywh[:, 3] / ratio

            nms_boxes = [
                [float(x1[i]), float(y1[i]), float(bw[i]), float(bh[i])]
                for i in range(len(boxes_xywh))
            ]
            indices = cv2.dnn.NMSBoxes(
                nms_boxes, confidences.tolist(), conf_threshold, iou_threshold
            )
            if len(indices) > 0:
                flat_indices = np.array(indices).flatten().tolist()
                for idx in flat_indices:
                    bx1 = max(0.0, min(1.0, float(x1[idx]) / orig_w))
                    by1 = max(0.0, min(1.0, float(y1[idx]) / orig_h))
                    bx2 = max(0.0, min(1.0, float(x1[idx] + bw[idx]) / orig_w))
                    by2 = max(0.0, min(1.0, float(y1[idx] + bh[idx]) / orig_h))
                    if bx2 <= bx1 or by2 <= by1:
                        continue
                    cid = int(class_ids[idx])
                    meta = DAMAGE_CLASS_META.get(
                        cid,
                        {
                            "rawClass": f"CLASS_{cid}",
                            "damageType": "Móp",
                            "labelVi": "Hư hại vỏ",
                            "severity": "medium",
                        },
                    )
                    detections.append(
                        {
                            "classId": cid,
                            "rawClass": meta["rawClass"],
                            "damageType": meta["damageType"],
                            "labelVi": meta["labelVi"],
                            "severity": meta["severity"],
                            "confidence": round(float(confidences[idx]), 3),
                            "bbox": {
                                "x1": round(bx1, 4),
                                "y1": round(by1, 4),
                                "x2": round(bx2, 4),
                                "y2": round(by2, 4),
                            },
                        }
                    )

        # Sắp xếp ưu tiên mức độ nghiêm trọng cao nhất rồi đến độ tin cậy cao nhất
        detections.sort(
            key=lambda d: (SEVERITY_RANK.get(d["severity"], 0), d["confidence"]),
            reverse=True,
        )

        return {
            "available": True,
            "model": "yolov8n-container-damage-v1",
            "imageSize": {"width": int(orig_w), "height": int(orig_h)},
            "detections": detections[:12],
            "primaryDamage": detections[0] if detections else None,
        }
